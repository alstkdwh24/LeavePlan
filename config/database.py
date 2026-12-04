import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base

# PyCharm Run Configuration 없이 일반 터미널(PowerShell 등)에서 스크립트를 직접 실행해도
# .env의 값을 읽어오도록 명시적으로 로드한다. (PyCharm 실행 시 이미 주입된 OS 환경변수가
# 있으면 그걸 덮어쓰지 않도록 override=False가 기본값)
load_dotenv()

DB_USER = os.getenv("DB_USER")
DB_PASSWORD = os.getenv("DB_PASSWORD")
DB_HOST = os.getenv("DB_HOST", "localhost")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_NAME = os.getenv("DB_NAME")

DATABASE_URL = f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}"
# 서버는 영화관 MySQL을 함께 쓴다. 그 DB가 재시작되거나 wait_timeout(기본 8시간)이 지나면 풀에 남은 연결이 끊겨
# "MySQL server has gone away"(2006)로 500이 난다. 꺼낼 때 ping으로 확인하고, 1시간 넘은 연결은 새로 맺는다
engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=3600)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
