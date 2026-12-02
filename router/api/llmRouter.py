from fastapi import APIRouter, Depends, HTTPException
from router.api.authRouter import get_current_member
from sqlalchemy.orm import Session
from google.genai import errors as genai_errors
from config.database import get_db
from models import Members
from schemas.MessageRequest import MessageRequest
from schemas.travelPlan import ScheduleRequest
from service.llmService import LLMService

router = APIRouter(prefix="/api", tags=["message"])


def get_llm_service(db: Session = Depends(get_db)) -> LLMService:
    return LLMService(db)

def _raise_llm_error(e: Exception, fallback: str):
    if isinstance(e, genai_errors.ClientError) and e.code == 429:
        raise HTTPException(status_code=429, detail="AI 사용량 한도를 초과했어요. 잠시 후 다시 시도해 주세요.")
    print(f"{fallback}: {e}")
    raise HTTPException(status_code=502, detail=fallback) # 실제 에러 내용을 보여주는 것이다. api서버에서 내려오는
@router.post("/messages")
def messages(request: MessageRequest, member= Depends(get_current_member), service: LLMService = Depends(get_llm_service)):
    # 메시지는 대화(Conversation)에 묶어 저장한다 - 새 대화면 서버가 만들고 conversationId로 알려 준다
    return service.answerSave(memberId=member.id, conversationId=request.conversationId, text=request.text,
                              origin=request.origin, conditions=request.conditions,
                              destination=request.destination)


@router.post("/messages/schedule")
def schedule(request: ScheduleRequest, member=Depends(get_current_member),service: LLMService = Depends(get_llm_service)):
    # 'AI 추천 결과' 페이지의 '일정 확정하기' - 고른 조합으로 날짜별 일정을 다시 짠다
    # (로그인 확인용으로만 member를 받는다. schedule()은 회원 정보를 쓰지 않음)
    try:
        return service.schedule(request)
    except Exception as e:
        _raise_llm_error(e, "일정을 만들지 못했어요")
