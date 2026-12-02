from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from config.database import get_db
from config.security import decode_token
from models.role import Role
from schemas.auth import RegisterRequest, MemberOut, TokenPair, RefreshRequest
from repository.memberRepository import MemberRepository
from repository.tokenRepository import TokenRepository
from service.authService import AuthService
from config.oauth import oauth
import os

router = APIRouter(prefix="/auth", tags=["auth"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
# 로그아웃처럼 토큰이 없어도 되는 요청용 (없으면 401 대신 None)
oauth2_scheme_optional = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)

# 이미 받은 DB 세션을 리포지토리에 넣어서 AuthService를 조립하는 함수
def get_auth_service(db: Session = Depends(get_db)) -> AuthService:
    return AuthService(MemberRepository(db), TokenRepository(db))


def get_current_member(token: str = Depends(oauth2_scheme), service: AuthService = Depends(get_auth_service)):
    return service.get_current_member(token)


def require_admin(member=Depends(get_current_member)):
    # 데이터 적재·엑셀 임포트 같은 관리자 API는 ADMIN 회원만 호출할 수 있다
    if member.role != Role.ADMIN:
        raise HTTPException(status_code=403, detail="관리자만 사용할 수 있어요.")
    return member

# MemberOut은 보통 회원 정보를 응답으로 내보낼때 쓰는 Pydantic 응답 스키마 이름입니다.
@router.post("/register", response_model=MemberOut, status_code=201)
def register(payload: RegisterRequest, service: AuthService = Depends(get_auth_service)):
    return service.register(payload)

@router.post("/login", response_model=TokenPair)
def login(form: OAuth2PasswordRequestForm = Depends(), service: AuthService = Depends(get_auth_service)):
    return service.login(form.username, form.password)

@router.post("/refresh",response_model=TokenPair)
def refresh(payload: RefreshRequest, service: AuthService = Depends(get_auth_service)):
    return service.refresh(payload.refresh_token)


@router.post("/logout")
def logout(payload: RefreshRequest, token: str | None = Depends(oauth2_scheme_optional),
           service: AuthService = Depends(get_auth_service)):
    # access 토큰도 같이 오면 Redis 활성 목록에서 지워 남은 유효시간(최대 30분) 동안 쓰지 못하게 한다
    data = decode_token(token) if token else None
    service.logout(payload.refresh_token, data.get("jti") if data else None)
    return {"message": "Logout successful"}

@router.get("/google/login")
async def google_login(request: Request):
    return await oauth.google.authorize_redirect(request, os.getenv("GOOGLE_REDIRECT_URI"))

@router.get("/google/callback")
async def google_callback(request: Request, service: AuthService = Depends(get_auth_service)):
    return RedirectResponse(await service.handle_google_callback(request))

@router.get("/me", response_model=MemberOut)
def me(member=Depends(get_current_member)):
    return member