# LeavePlanner 백엔드(FastAPI) 이미지. 서버(OCI A1)는 arm64라 CI가 arm64 러너에서 빌드해 Docker Hub에 올린다(.github/workflows/docker-publish.yml).
# 로컬 venv와 같은 Python 3.12를 쓴다
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TZ=Asia/Seoul
WORKDIR /app

# 의존성 설치를 소스 변경과 분리해 레이어 캐시를 살린다
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
# root가 아닌 사용자(uid 1001)로 실행한다. 로그 파일(config/logging_config.py → logs/)만 쓸 수 있게 한다.
# RSA 키(keys/)는 이미지에 넣지 않고 서버에서 읽기 전용으로 붙인다(deploy/docker-compose.yml)
RUN useradd --uid 1001 --no-create-home --shell /usr/sbin/nologin app \
    && mkdir -p logs && chown 1001:1001 logs
USER 1001:1001
EXPOSE 8000
# 공유 proxy(nginx)를 거쳐 들어오므로 X-Forwarded-* 헤더를 믿는다. 앱 포트는 서버 127.0.0.1과 proxy 네트워크에만 열린다
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips=*"]
