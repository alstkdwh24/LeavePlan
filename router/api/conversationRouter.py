from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from config.database import get_db
from router.api.authRouter import get_current_member
from service.conversationService import ConversationService

router = APIRouter(prefix="/api", tags=["conversation"])


def get_conversation_service(db: Session = Depends(get_db)) -> ConversationService:
    return ConversationService(db)


@router.get("/conversations")
def list_conversations(member=Depends(get_current_member),
                       service: ConversationService = Depends(get_conversation_service)):
    """채팅 화면 사이드바의 '최근 대화' - 로그인한 회원의 대화만, 최근 순"""
    return service.list_conversations(member.id)


@router.get("/conversations/{conversation_id}/messages")
def conversation_messages(conversation_id: str, member=Depends(get_current_member),
                          service: ConversationService = Depends(get_conversation_service)):
    """대화를 열었을 때 이전 메시지 - 본인 대화가 아니면 404"""
    return service.get_messages(member.id, conversation_id)
