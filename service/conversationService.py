import json
import uuid

from fastapi import HTTPException
from sqlalchemy.orm import Session

from models.conversation import Conversation
from models.message import Message
from models.messageType import MessageType
from schemas.travelPlan import TravelPlan

# 50개의 채팅 리스트만 보여주기
_LIST_LIMIT = 50
# 대화내역은 200개만
_MESSAGE_LIMIT = 200


def _to_chat_message(msg: Message) -> dict:
    # LLM 답변 중 일정 카드는 TravelPlan JSON 원문으로 저장돼 있다 → 다시 plan으로 바꿔 카드로 그릴 수 있게 준다
    plan = None
    text = msg.content or ""
    # text.lstrip() 문자 앞쪽 공백, 줄바꿈을 지웁니다.
    if msg.type == MessageType.LLM and text.lstrip().startswith("{"):
        try:
            # TravelPlan.model_validate(...) 은 그 dict가 TranvelPlan에 정의된 필드 타입과 맞는지 검사합니다. 필드가 빠졌거나 타입이 다르면 예외가 납니다.
            # 검사를 통과한 객체를 다시 dict로 바꿉니다.
            plan = TravelPlan.model_validate(json.loads(text)).model_dump()
            text = plan["summary"]
        except ValueError:  # JSON이 아니거나 모양이 다르면 그냥 말풍선 텍스트
            plan = None
    return {"id": msg.id, "type": msg.type.value if msg.type else None, "text": text, "plan": plan}


class ConversationService:
    def __init__(self, db: Session):
        self.db = db

    def list_conversations(self, member_id: str) -> list[dict]:
        rows = (self.db.query(Conversation.id, Conversation.title, Conversation.updated_at)
                .filter(Conversation.member_id == member_id)
                .order_by(Conversation.updated_at.desc())
                .limit(_LIST_LIMIT)
                .all())
        return [{"id": r.id, "title": r.title, "updatedAt": r.updated_at} for r in rows]

    def get_messages(self, member_id: str, conversation_id: str) -> list[dict]:
        # 내 대화가 아니면 존재 여부도 알려 주지 않도록 똑같이 404
        try:
            uuid.UUID(conversation_id)
        except ValueError:
            raise HTTPException(status_code=404, detail="대화를 찾을 수 없어요.")
        owned = self.db.query(Conversation.id).filter(
            Conversation.id == conversation_id, Conversation.member_id == member_id).first()
        if not owned:
            raise HTTPException(status_code=404, detail="대화를 찾을 수 없어요.")

        messages = (self.db.query(Message)
                    .filter(Message.conversation_id == conversation_id)
                    .order_by(Message.created_at.asc())
                    .limit(_MESSAGE_LIMIT)
                    .all())
        return [_to_chat_message(m) for m in messages]
