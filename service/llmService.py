import uuid
from datetime import datetime

from google import genai
from google.genai import types
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from config.config import GEMINI_API_KEY
from models.conversation import Conversation
from models.message import Message
from models.messageType import MessageType
from models.room_type import RoomType
from models.stay_listing import StayListing
from schemas.MessageRequest import TripConditions
from schemas.travelPlan import TravelPlan, ScheduleRequest, ScheduleResult
from service.conversationService import to_chat_message

_MODEL ="gemini-3.5-flash-lite"
_SYSTEM_PROMPT = "너는 국내 여행 일정을 짜주는 플래너야. 숙소, 일정, 교통을 친절하고 간결하게 한국어로 안내해줘."
_client: genai.Client | None = None
# Gemini가 늦게 응답해도 요청이 무한정 붙잡히지 않게 하고(60초), 답변 길이(=비용)에 상한을 둔다
_TIMEOUT_MS = 60_000
_MAX_OUTPUT_TOKENS = 8192
# 추론(thinking)을 쓰지 않는다 - Gemini 3.5부터 thinking_budget=0은 오류라서 가장 낮은 단계(MINIMAL)로 둔다
_THINKING = types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL)
_TITLE_MAX = 50  # Conversation.title 은 String(100)
# "둘째 날만 바꿔줘"처럼 앞 대화를 가리키는 질문에 답할 수 있게 최근 메시지를 함께 보낸다. 입력 비용이 늘지 않게 개수와 길이를 제한한다
_HISTORY_LIMIT = 10
_HISTORY_TEXT_MAX = 2000
_FAIL_ANSWER = "지금은 답변이 불가능해요. 잠시후 다시 시도해 주세요."

def _get_client() -> genai.Client:
    #요청마다 새로 만들지 않고 한 번만 만 들어서 재사용
    # 전역변수에 값을 넣겠다.
    global _client
    if _client is None:
        _client = genai.Client(api_key=GEMINI_API_KEY, http_options=types.HttpOptions(timeout=_TIMEOUT_MS))
    return _client


def _conversation_title(text: str) -> str:
    # 프론트가 붙이는 "[여행 조건]" 부분은 빼고 첫 줄만 제목으로 쓴다
    first_line = text.split("\n\n[여행 조건]")[0].strip().split("\n")[0]
    return first_line[:_TITLE_MAX] or "새 대화"


def _history_text(msg: Message) -> str:
    # 일정 카드는 JSON 원문으로 저장돼 있어 길다 → 이어서 고칠 때 필요한 소개 문장과 날짜별 일정만 남긴다
    chat = to_chat_message(msg)
    if not chat["plan"]:
        return chat["text"][:_HISTORY_TEXT_MAX]
    days = [f"{d['day']}일차({d['theme']}): " + ", ".join(f"{i['time']} {i['activity']}" for i in d["items"])
            for d in chat["plan"]["days"]]
    return "\n".join([chat["text"], *days])[:_HISTORY_TEXT_MAX]


# 조건이 있을 때 Gemini에게 주는 추가 지시 - 카드로 그릴 JSON(TravelPlan) 형식에 맞춰 채우게 한다
# 후보는 'AI 추천 결과' 페이지에서 사용자가 골라서 바꿀 수 있게 여러 개씩 받는다
_PLAN_INSTRUCTION = ("summary에는 일정을 소개하는 한 문장(이모지 하나 포함)을 넣어줘. "
                     "후보 목록은 조건에 가장 잘 맞는 순서로, 첫 번째가 가장 추천하는 것이야. "
                     "stays에는 숙소 후보 5개(tag는 '오션뷰 · 조용함'처럼 특징 2개, price는 1박 가격 '142,000원' 형식), "
                     "transports에는 여행지 안에서 쓸 교통 후보 4개(desc는 '공항 픽업 · 24시간'처럼 짧게, "
                     "price는 '65,000원/일', '기본 4,800원~' 형식), "
                     "cafes에는 카페 후보 5개(hours는 '09:00~21:00' 형식), "
                     "spots에는 관광지 후보 5개(distance는 '숙소에서 도보 5분', '차로 40분'처럼 첫 번째 숙소 기준), "
                     "days에는 각 후보 목록의 첫 번째 항목으로 짠 날짜별 일정을 'HH:MM' 시간순으로 넣고 "
                     "theme에는 '도착', '탐방', '여유 · 출발'처럼 그날의 성격을 짧게 적어줘. "
                     "교통 수단과 카페·관광지 취향을 일정에 반영해줘.")


# 예약·결제를 하려면 추천 숙소가 DB 숙소여야 해서, 객실 가격이 있는 숙소만 후보로 Gemini에 넘긴다
_STAY_CANDIDATE_LIMIT = 30


def _stay_candidates_prompt(candidates: list[dict]) -> str:
    lines = "\n".join(f"- id={c['id']} | {c['name']} | 1박 {c['price']:,}원~" for c in candidates)
    return ("\n\nstays는 반드시 아래 숙소 후보 목록에서만 골라서 id를 그대로 넣어줘. "
            "이름과 가격은 목록 그대로 쓰고, 목록에 없는 숙소는 넣지 마.\n" + lines)


def _ground_stays(plan: dict, candidates: list[dict]) -> None:
    # Gemini가 고른 숙소를 DB 값(이름·최저 객실가)으로 덮어쓰고, 후보에 없는 id는 뺀다
    # 하나도 맞지 않으면 원래 답을 두되 id를 지워서 예약할 수 없는 숙소로 표시한다
    by_id = {c["id"]: c for c in candidates}
    grounded = [{**s, "name": by_id[s["id"]]["name"], "price": f"{by_id[s['id']]['price']:,}원~"}
                for s in plan["stays"] if s.get("id") in by_id]
    plan["stays"] = grounded or [{**s, "id": None} for s in plan["stays"]]


def _schedule_prompt(req: ScheduleRequest) -> str:
    stays = ", ".join(f"{s.name}({s.nights}박)" for s in req.stays)
    cafes = ", ".join(c.name for c in req.cafes)
    spots = ", ".join(s.name for s in req.spots)
    return (f"{req.destination} {req.duration} 여행 일정을 짜줘.\n"
            f"- 숙소(적힌 순서대로 묵음): {stays}\n- 교통: {req.transport.name}\n"
            f"- 꼭 들를 카페: {cafes}\n- 꼭 갈 관광지: {spots}\n"
            "여기 적힌 숙소·카페·관광지를 모두 일정에 넣고, 체크인/체크아웃과 식사도 포함해서 "
            "날짜별로 'HH:MM' 시간순으로 짜줘. theme에는 '도착', '탐방', '여유 · 출발'처럼 그날의 성격을 짧게 적어줘.")


class LLMService:
    def __init__(self, db: Session):
        self.db = db

    def _resolve_conversation(self, member_id: str, conversation_id: str | None, text: str) -> Conversation:
        # 내 대화면 이어서 쓰고, 없거나(새 대화·예전 더미 id) 남의 대화면 새로 만든다 - 남의 대화 존재 여부는 알려 주지 않는다
        if conversation_id:
            try:
                uuid.UUID(conversation_id)
                conv = self.db.query(Conversation).filter(
                    Conversation.id == conversation_id, Conversation.member_id == member_id).first()
                if conv:
                    return conv
            except ValueError:
                pass
        conv = Conversation(id=str(uuid.uuid4()), member_id=member_id, title=_conversation_title(text))
        self.db.add(conv)  # Message.conversation relationship 덕분에 Message보다 먼저 INSERT 된다
        return conv

    def _history(self, conversation_id: str) -> list[types.Content]:
        rows = (self.db.query(Message)
                .filter(Message.conversation_id == conversation_id)
                .order_by(Message.created_at.desc())
                .limit(_HISTORY_LIMIT)
                .all())
        # createdAt은 MySQL에서 초 단위라 질문과 답이 같은 시각일 수 있다 → 그때는 질문을 앞에 둔다
        rows.sort(key=lambda m: (m.created_at, m.type != MessageType.USER))
        messages = [m for m in rows if m.content and m.content != _FAIL_ANSWER]
        # 개수로 자르면 AI 답변부터 시작할 수 있는데, Gemini 대화는 사용자 말로 시작해야 한다
        while messages and messages[0].type != MessageType.USER:
            messages.pop(0)
        return [types.Content(role="user" if m.type == MessageType.USER else "model",
                              parts=[types.Part.from_text(text=_history_text(m))]) for m in messages]

    def _stay_candidates(self, destination: str | None) -> list[dict]:
        # 지역 컬럼은 '제주'·'해운대구'처럼 제각각이라 주소에 여행지 이름이 들어간 숙소도 함께 찾는다
        keyword = (destination or "").strip()
        if not keyword:
            return []
        like = keyword.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        rows = (self.db.query(StayListing.id, StayListing.stayName, func.min(RoomType.price).label("price"))
                .join(RoomType, RoomType.stay_id == StayListing.id)
                .filter(RoomType.price.isnot(None),
                        or_(StayListing.region == keyword, StayListing.address.like(f"%{like}%", escape="\\")))
                .group_by(StayListing.id, StayListing.stayName, StayListing.rating)
                .order_by(StayListing.rating.desc(), StayListing.id)
                .limit(_STAY_CANDIDATE_LIMIT)
                .all())
        return [{"id": r.id, "name": r.stayName, "price": int(r.price)} for r in rows]

    def answerSave(self, memberId: str, conversationId: str | None, text: str, origin: str | None = None,
                   conditions: TripConditions | None = None, destination: str | None = None) -> dict:
        conv = self._resolve_conversation(memberId, conversationId, text)
        conv.updated_at = datetime.utcnow()  # 최근 대화 목록 정렬 기준

        history = self._history(conv.id)  # 이번 질문이 섞이지 않게 저장하기 전에 읽는다

        # 1. 사용자 메시지 저장
        user_msg = Message(id=str(uuid.uuid4()), member_id=memberId, conversation_id=conv.id, content=text,
                           type=MessageType.USER, created_at=datetime.now())
        self.db.add(user_msg)

        # 2. LLM 답변 (일단 고정 문구, 나중에 Gemini 호출로 교체)

        # 출발지가 있으면 system prompt에 추가 - 출발지 기준으로 이동 시간/교통을 고려하게 함
        system_prompt = _SYSTEM_PROMPT
        if origin:
            system_prompt += (f"\n사용자의 출발지는 '{origin}'이야. 일정은 이 출발지에서 출발하는 것으로 짜고, "
                              f"여행지까지의 이동 수단과 대략적인 소요 시간도 함께 안내해줘.")

        plan: dict | None = None
        # DB 조회 오류는 아래 Gemini 실패 처리에 섞이지 않게 try 밖에서 한다
        candidates = self._stay_candidates(destination) if conditions else []
        prompt = text
        if conditions:
            prompt += f"\n\n{_PLAN_INSTRUCTION}" + (_stay_candidates_prompt(candidates) if candidates else "")
        contents = [*history, types.Content(role="user", parts=[types.Part.from_text(text=prompt)])]
        try:
            if conditions:
                # 여행 조건이 있으면 숙소 카드 / DAY 일정 카드로 그릴 수 있게 JSON(TravelPlan)으로 받는다
                # (text에는 프론트가 모달에서 고른 조건을 이미 붙여서 보낸다)
                response = _get_client().models.generate_content(model=_MODEL, contents=contents,
                    config=types.GenerateContentConfig(system_instruction=system_prompt,
                                                       response_mime_type="application/json",
                                                       response_schema=TravelPlan,
                                                       max_output_tokens=_MAX_OUTPUT_TOKENS,
                                                       thinking_config=_THINKING),)
                plan = TravelPlan.model_validate_json(response.text).model_dump()
                _ground_stays(plan, candidates)
                answer = response.text  # DB에는 JSON 원문 그대로 저장
            else:
                response = _get_client().models.generate_content(model=_MODEL, contents=contents,
                    config=types.GenerateContentConfig(system_instruction=system_prompt,
                                                       max_output_tokens=_MAX_OUTPUT_TOKENS,
                                                       thinking_config=_THINKING),)
                answer = response.text
        except Exception as e:
            print("제미나이 호출 실패:", e)
            answer = _FAIL_ANSWER
            plan = None

        # 3. LLM 답변 저장
        llm_msg = Message(id=str(uuid.uuid4()), member_id=memberId, conversation_id=conv.id, content=answer,
                          type=MessageType.LLM, created_at=datetime.now())
        self.db.add(llm_msg)
        self.db.commit()

        # plan이 있으면 프론트는 카드로, 없으면 answer를 말풍선으로 보여준다
        return {"id": user_msg.id, "conversationId": conv.id, "conversationTitle": conv.title,
                "text": text, "answer": plan["summary"] if plan else answer, "plan": plan}

    def schedule(self, req: ScheduleRequest) -> dict:
        # 'AI 추천 결과' 페이지에서 고른 숙소·교통·카페·관광지로 날짜별 일정을 다시 짠다
        response = _get_client().models.generate_content(model=_MODEL, contents=_schedule_prompt(req),
            config=types.GenerateContentConfig(system_instruction=_SYSTEM_PROMPT,
                                               response_mime_type="application/json",
                                               response_schema=ScheduleResult,
                                               max_output_tokens=_MAX_OUTPUT_TOKENS,
                                               thinking_config=_THINKING),)
        return ScheduleResult.model_validate_json(response.text).model_dump()
