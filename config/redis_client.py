import redis

from config import config  # .env(load_dotenv)를 먼저 읽게 해서 import 순서와 상관없이 REDIS_URL이 채워진다

if not config.REDIS_URL:
    raise RuntimeError("REDIS_URL 환경변수가 없습니다. .env에 추가해 주세요.")

# Redis가 멈춰도 요청이 무한정 붙잡히지 않게 연결·응답 타임아웃을 둔다(초)
redis_client = redis.Redis.from_url(
    config.REDIS_URL,
    decode_responses=True,
    socket_connect_timeout=2,
    socket_timeout=2,
    health_check_interval=30,
)
