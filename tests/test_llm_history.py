# 이어지는 질문에 최근 대화가 Gemini로 함께 가는지 확인한다. Gemini와 MySQL 없이 가짜 클라이언트와 메모리 SQLite로 돈다
import json
import uuid
from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import models  # noqa: F401  관계로 연결된 테이블을 모두 등록
from config.database import Base
from models.conversation import Conversation
from models.message import Message
from models.messageType import MessageType
from schemas.MessageRequest import TripConditions
from service import llmService
from service.llmService import LLMService

ME, OTHER = str(uuid.uuid4()), str(uuid.uuid4())
PLAN = {"summary": "제주 바다 위주로 짜봤어요", "stays": [{"id": None, "name": "바다숙소", "tag": "오션뷰", "price": "100,000원"}],
        "transports": [], "cafes": [], "spots": [],
        "days": [{"day": 1, "theme": "도착", "items": [{"time": "14:00", "activity": "체크인"}]},
                 {"day": 2, "theme": "탐방", "items": [{"time": "10:00", "activity": "협재해수욕장"}]}]}


@pytest.fixture
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine, tables=[Base.metadata.tables[t] for t in ("Conversation", "Message")])
    # config.database의 SessionLocal과 같은 설정
    session = sessionmaker(bind=engine, autoflush=False)()
    yield session
    session.close()


@pytest.fixture
def gemini(monkeypatch):
    """보낸 요청을 calls에 모으고 reply를 답으로 준다. reply가 예외면 호출 실패를 흉내 낸다"""
    fake = SimpleNamespace(calls=[], reply="네, 바꿔 드릴게요")

    def generate_content(**kwargs):
        fake.calls.append(kwargs)
        if isinstance(fake.reply, Exception):
            raise fake.reply
        return SimpleNamespace(text=fake.reply)

    client = SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))
    monkeypatch.setattr(llmService, "_get_client", lambda: client)
    return fake


def sent(call) -> list[tuple[str, str]]:
    return [(c.role, c.parts[0].text) for c in call["contents"]]


def add_messages(db, count: int) -> str:
    conv_id = str(uuid.uuid4())
    db.add(Conversation(id=conv_id, member_id=ME, title="t"))
    start = datetime(2026, 1, 1)
    for i in range(count):
        db.add(Message(member_id=ME, conversation_id=conv_id, content=f"m{i}", created_at=start + timedelta(minutes=i),
                       type=MessageType.USER if i % 2 == 0 else MessageType.LLM))
    db.commit()
    return conv_id


def test_new_conversation_sends_only_the_question(db, gemini):
    LLMService(db).answerSave(ME, None, "안녕")

    assert sent(gemini.calls[0]) == [("user", "안녕")]


def test_follow_up_sends_previous_plan_as_short_text(db, gemini):
    service = LLMService(db)
    gemini.reply = json.dumps(PLAN, ensure_ascii=False)
    first = service.answerSave(ME, None, "제주 2박 3일 짜줘", conditions=TripConditions(duration="2박 3일"))
    assert first["plan"] is not None

    gemini.reply = "둘째 날을 바꿨어요"
    second = service.answerSave(ME, first["conversationId"], "둘째 날만 바꿔줘")

    assert second["conversationId"] == first["conversationId"]
    assert sent(gemini.calls[1]) == [
        ("user", "제주 2박 3일 짜줘"),
        ("model", "제주 바다 위주로 짜봤어요\n1일차(도착): 14:00 체크인\n2일차(탐방): 10:00 협재해수욕장"),
        ("user", "둘째 날만 바꿔줘"),
    ]


def test_conditions_request_also_gets_history_and_instruction(db, gemini):
    conv_id = add_messages(db, 2)
    gemini.reply = json.dumps(PLAN, ensure_ascii=False)

    LLMService(db).answerSave(ME, conv_id, "다시 짜줘", conditions=TripConditions(duration="1박 2일"))

    messages = sent(gemini.calls[0])
    assert messages[:2] == [("user", "m0"), ("model", "m1")]
    assert messages[2][1] == f"다시 짜줘\n\n{llmService._PLAN_INSTRUCTION}"


def test_history_is_limited_and_starts_with_user(db, gemini):
    conv_id = add_messages(db, 13)  # 최근 10개는 m3(AI 답변)부터라 m3을 빼고 m4부터 보낸다

    LLMService(db).answerSave(ME, conv_id, "질문")

    assert [t for _, t in sent(gemini.calls[0])] == [f"m{i}" for i in range(4, 13)] + ["질문"]
    assert sent(gemini.calls[0])[0][0] == "user"


def test_long_message_is_cut(db, gemini):
    service = LLMService(db)
    gemini.reply = "가" * 5000
    first = service.answerSave(ME, None, "길게 답해줘")

    service.answerSave(ME, first["conversationId"], "이어서")

    assert len(sent(gemini.calls[1])[1][1]) == llmService._HISTORY_TEXT_MAX


def test_failed_answer_is_not_sent_back(db, gemini):
    service = LLMService(db)
    gemini.reply = RuntimeError("timeout")
    first = service.answerSave(ME, None, "제주 추천해줘")
    assert first["answer"] == llmService._FAIL_ANSWER

    gemini.reply = "네"
    service.answerSave(ME, first["conversationId"], "다시 해줘")

    assert sent(gemini.calls[1]) == [("user", "제주 추천해줘"), ("user", "다시 해줘")]


def test_other_members_conversation_is_never_sent(db, gemini):
    conv_id = add_messages(db, 2)

    result = LLMService(db).answerSave(OTHER, conv_id, "앞에서 뭐라고 했지?")

    assert result["conversationId"] != conv_id
    assert sent(gemini.calls[0]) == [("user", "앞에서 뭐라고 했지?")]


def test_question_comes_before_answer_saved_in_same_second(db, gemini):
    conv_id = str(uuid.uuid4())
    same = datetime(2026, 1, 1)
    db.add(Conversation(id=conv_id, member_id=ME, title="t"))
    db.add(Message(member_id=ME, conversation_id=conv_id, content="답", created_at=same, type=MessageType.LLM))
    db.add(Message(member_id=ME, conversation_id=conv_id, content="질문", created_at=same, type=MessageType.USER))
    db.commit()

    LLMService(db).answerSave(ME, conv_id, "이어서")

    assert sent(gemini.calls[0]) == [("user", "질문"), ("model", "답"), ("user", "이어서")]
