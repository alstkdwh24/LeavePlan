import logging
import logging.config

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from redis.exceptions import RedisError
from starlette.middleware.sessions import SessionMiddleware
from fastapi.middleware.cors import CORSMiddleware
import os

from config.logging_config import LOGGING_CONFIG

# uvicorn이 어떤 방식으로 실행되든(PyCharm FastAPI 실행 설정, CLI --reload 등)
# 여기서 강제로 Spring Boot 스타일 로그 포맷을 적용한다.
# --log-config CLI 옵션에 의존하지 않으므로 실행 방식과 무관하게 항상 적용됨.
logging.config.dictConfig(LOGGING_CONFIG)

from config.database import Base, engine
from router.api.authRouter import router as auth_router
from router.api.admin_router import router as admin_router
from router.api.excel_router import router as excel_router
from router.api.listing_router import router as listing_router
from router.api.llmRouter import router as llm_router
from router.api.locationRouter import router as location_router
from router.api.conversationRouter import router as conversation_router
from router.api.plan_router import router as trip_router
from router.api.booking_router import router as booking_router

Base.metadata.create_all(bind=engine)

app = FastAPI(title="LeavePlanner Security")
app.add_middleware(SessionMiddleware, secret_key=os.getenv("SESSION_SECRET"))  # noqa
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("FRONTEND_URL", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Redis(토큰 화이트리스트·로그인 실패 횟수)가 죽으면 인증을 판단할 수 없으므로 막고, 500 대신 503으로 알린다
@app.exception_handler(RedisError)
async def redis_unavailable(request: Request, exc: RedisError):
    logging.getLogger(__name__).error("Redis 오류 %s %s: %s", request.method, request.url.path, exc)
    return JSONResponse(status_code=503, content={"detail": "잠시 서비스를 이용할 수 없어요. 잠시 후 다시 시도해 주세요."})


app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(excel_router)
app.include_router(listing_router)
app.include_router(llm_router)
app.include_router(location_router)
app.include_router(conversation_router)
app.include_router(trip_router)
app.include_router(booking_router)