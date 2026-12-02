# LeavePlanner 서버 배포 (leaveplanner.agentcloudllm.me)

영화관(`movie.agentcloudllm.me`)이 올라가 있는 OCI 서버(`129.154.200.67`, ubuntu, **arm64**)에 하위 도메인으로 올립니다.
80·443은 이미 `ai-office-server`의 proxy(nginx 컨테이너)가 쓰고 있어서, 영화관과 같이 **ai-office·영화관 저장소 파일은 고치지 않고** 덮어쓰기 파일만 더해 그 proxy에 붙입니다.

```
인터넷 ─ 80·443 ─ ai-office proxy ─┬─ edge 네트워크 ──────────── ai-office app        (그대로)
                                     ├─ movie-edge 네트워크 ────── movie-app           (그대로)
                                     └─ leaveplanner-edge 네트워크 ┬ leaveplanner-frontend (React 정적 파일)
                                                                   └ leaveplanner-backend  (FastAPI, /backend/*)
leaveplanner-backend ─ movie_project_default 네트워크 ─ 영화관 MySQL(db)의 leaveplanner DB
leaveplanner-backend ─ leaveplanner_default 네트워크 ─ redis (LeavePlanner 전용)
```
- 한 도메인에서 `/backend/*`는 백엔드로(`/backend`를 떼고 `/api/...`, `/auth/...`로), 나머지는 프론트로 보냅니다. 같은 출처라 CORS·쿠키 설정을 따로 하지 않아도 됩니다.
- proxy 설정은 영화관과 같이 `resolver` + 변수로 컨테이너를 찾습니다. LeavePlanner가 꺼져 있어도 proxy는 정상 시작합니다(LeavePlanner 주소만 502).
- nginx zone·변수 이름은 `leaveplanner_`로 시작해 영화관(`movie_`)과 겹치지 않습니다.

| 파일 | 쓰는 곳 |
|---|---|
| `../Dockerfile` | 백엔드 이미지 (`alstkdwh24/leaveplanner-backend`) |
| `../frontend/Dockerfile`, `../frontend/nginx.conf` | 프론트 이미지 (`alstkdwh24/leaveplanner-frontend`) |
| `../.github/workflows/docker-publish.yml` | 스모크 테스트(MySQL·Redis service) 통과 뒤, `LeavePlan` 브랜치 푸시 때 arm64 이미지 2개를 Docker Hub에 올린다 |
| `../tests/`, `../requirements-dev.txt` | 스모크 테스트: 앱 기동·`/openapi.json`·`/docs`·`/listings/stay`(DB 테이블 생성까지) |
| `docker-compose.yml` | 서버에서 backend·frontend·redis를 띄운다 |
| `docker-compose.local.yml` | 로컬 PC에서 MySQL·proxy까지 붙여 서버와 같은 구성으로 띄워 본다(서버에서는 쓰지 않음) |
| `env.template` | 서버 `deploy/.env`에 넣을 환경변수 이름 |
| `shared-proxy/ai-office-proxy.override.yml` | ai-office proxy에 `leaveplanner-edge`와 nginx 설정을 더한다 |
| `shared-proxy/leaveplanner-http.conf` / `-https.conf` | 인증서 받기 전 / 받은 뒤 nginx 설정 |

---

## 0. 서버에 가기 전 (로컬·GitHub)

### 0-0. 로컬에서 확인 (선택)
서버에 올릴 것과 같은 Dockerfile·nginx 설정으로 로컬에서 띄웁니다. 영화관 MySQL·ai-office proxy 대신 `docker-compose.local.yml`의 `db`(MySQL 8)·`proxy`(nginx, `shared-proxy/leaveplanner-http.conf` 그대로)를 씁니다.
```powershell
cd deploy
# deploy/keys/에 JWT 키 두 개(private.pem, public.pem)를 만든다. 1단계 "JWT 서명 키"와 같은 방법
# 값은 로컬 확인용으로 아무 문자열이나 넣는다(셸 환경변수 또는 deploy/.env)
$env:DB_USER='leaveplanner'; $env:DB_PASSWORD='여기에_값'; $env:JWT_ISSUER='leaveplanner-local'; $env:JWT_AUDIENCE='leaveplanner-local'; $env:SESSION_SECRET='여기에_값'
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.local.yml ps          # backend·db·redis healthy
curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: leaveplanner.agentcloudllm.me" http://127.0.0.1:18080/                       # 200 (화면)
curl.exe -s -o NUL -w "%{http_code}`n" -H "Host: leaveplanner.agentcloudllm.me" http://127.0.0.1:18080/backend/listings/stay  # 200
docker compose -f docker-compose.yml -f docker-compose.local.yml down
```
테이블은 백엔드가 시작할 때 `create_all`로 만듭니다. 로컬 DB 데이터는 `leaveplanner_db-data` 볼륨에 남습니다.

스모크 테스트는 CI가 MySQL·Redis를 띄워 `pytest`로 돌립니다(`DB_*`, `REDIS_URL` 환경변수만 있으면 로컬에서도 같다. JWT 키·세션 값은 `tests/conftest.py`가 임시로 만든다). 로컬 `.env`를 읽지 않게 컨테이너 안에서 돌리는 것을 권합니다.

### 0-1. 코드 올리기
지금 GitHub(`alstkdwh24/LeavePlan`)에는 예전 백엔드 코드만 있고, 프론트는 GitHub에 없습니다. CI는 GitHub에 있는 코드로 이미지를 만듭니다.
1. 백엔드 작업 중인 변경을 커밋합니다(`.env`·`keys/`는 `.gitignore`에 있어 올라가지 않습니다).
2. 프론트 코드를 이 저장소의 `frontend/`에 복사합니다. 이 브랜치의 `frontend/Dockerfile`·`nginx.conf`·`.dockerignore`는 그대로 둡니다.
   ```powershell
   robocopy C:\courage3\pythonProject\portfolio_project\frontend\leaveplan <LeavePlan 저장소>\frontend /E /XD node_modules build .git .idea .claude /XF .env .env.* *.iml
   ```
3. 커밋하고 `LeavePlan` 브랜치에 푸시합니다.

### 0-2. GitHub 저장소 설정 (`alstkdwh24/LeavePlan` → Settings → Secrets and variables → Actions)
| 종류 | 이름 | 값 |
|---|---|---|
| Secret | `DOCKERHUB_USERNAME` | 영화관 저장소와 같은 Docker Hub 계정 |
| Secret | `DOCKERHUB_TOKEN` | Docker Hub 액세스 토큰(Read & Write) |
| Variable | `PORTONE_STORE_ID` | 프론트 `.env`의 `REACT_APP_PORTONE_STORE_ID` 값 |
| Variable | `PORTONE_CHANNEL_KEY` | 프론트 `.env`의 `REACT_APP_PORTONE_CHANNEL_KEY` 값 |

포트원 상점 ID·채널 키는 브라우저 JS에 그대로 들어가는 값이라 Variable에 둡니다. 시크릿 키(`PORTONE_API_SECRET`)는 여기 넣지 않고 서버 `deploy/.env`에만 둡니다.

푸시 뒤 Actions의 **Docker images**가 초록이면 Docker Hub에 `leaveplanner-backend`·`leaveplanner-frontend`의 `latest`와 커밋 SHA 태그가 생깁니다.

### 0-3. DNS
도메인 DNS에 A 레코드를 추가합니다.

| 종류 | 이름 | 값 |
|---|---|---|
| A | `leaveplanner` | `129.154.200.67` |

### 0-4. Google 로그인을 쓴다면
Google Cloud 콘솔 → OAuth 클라이언트 → 승인된 리디렉션 URI에 `https://leaveplanner.agentcloudllm.me/backend/auth/google/callback`을 더합니다.

---

## 1. 서버: 받아 두기 (서버 홈 폴더에 `ai-office-server`, `Movie_Project`, `LeavePlan`이 나란히 있다고 가정)
```bash
cd ~ && git clone https://github.com/alstkdwh24/LeavePlan.git && cd LeavePlan/deploy
cp env.template .env && chmod 600 .env     # 값 채우기(아래 표)
docker network create leaveplanner-edge     # 처음 한 번만. 어느 compose도 소유하지 않게 따로 만든다
docker network ls | grep movie              # 영화관 DB 네트워크 이름 확인(보통 movie_project_default)
```

### 환경변수 (`deploy/.env`)
| 이름 | 필수 | 설명 |
|---|---|---|
| `DB_USER`, `DB_PASSWORD` | 예 | 2단계에서 만드는 leaveplanner 전용 MySQL 계정 |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | 아니오 | 기본 `db`, `3306`, `leaveplanner` |
| `MOVIE_DB_NETWORK` | 아니오 | 영화관 compose 기본 네트워크. 기본 `movie_project_default` |
| `JWT_ISSUER`, `JWT_AUDIENCE` | 예 | 로컬 `.env`와 같은 값이면 된다 |
| `SESSION_SECRET` | 예 | 긴 임의 문자열 (`openssl rand -hex 32`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google 로그인 시 | |
| `GEMINI_API_KEY` | AI 추천 시 | |
| `KAKAO_REST_API_KEY` | 위치 검색 시 | |
| `PORTONE_API_SECRET` | 결제 시 | 포트원 V2 **테스트 모드** 시크릿 |
| `FRONTEND_URL`, `GOOGLE_REDIRECT_URI` | 아니오 | 기본 `https://leaveplanner.agentcloudllm.me`(…`/backend/auth/google/callback`) |
| `BACKEND_TAG`, `FRONTEND_TAG` | 아니오 | 기본 `latest`. 되돌릴 때 이전 커밋 SHA |
| `BACKEND_PORT`, `FRONTEND_PORT` | 아니오 | 서버 안 확인용 포트. 기본 `18000`, `13000` (127.0.0.1에만 열림) |

`REDIS_URL`과 키 경로(`SECRET_*_KEY_PATH`)는 compose가 정하므로 넣지 않습니다.

### JWT 서명 키
이미지에 키를 넣지 않고 `deploy/keys/`를 읽기 전용으로 붙입니다(`keys/`는 `.gitignore`에 있음). 서버에서 새로 만들면 기존 로컬 토큰과 섞이지 않습니다.
```bash
mkdir -p keys
openssl genrsa -out keys/private.pem 2048
openssl rsa -in keys/private.pem -pubout -out keys/public.pem
sudo chown -R 1001:1001 keys && chmod 600 keys/private.pem   # 컨테이너가 uid 1001로 읽는다
```

## 2. 서버: 영화관 MySQL에 LeavePlanner DB 만들기 (처음 한 번)
영화관 DB 컨테이너 안에 **새 DB와 전용 계정만** 만듭니다. 영화관 `movie` DB의 데이터·권한은 건드리지 않습니다.
```bash
cd ~/Movie_Project
docker compose exec db mysql -uroot -p          # 영화관 .env의 DB_ROOT_PASSWORD 입력
```
```sql
CREATE DATABASE leaveplanner CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'leaveplanner'@'%' IDENTIFIED BY '여기에_비밀번호';
GRANT ALL PRIVILEGES ON leaveplanner.* TO 'leaveplanner'@'%';
```
영향: DB 1개·계정 1개가 새로 생깁니다(기존 행 변경 0건). 여기 쓴 계정·비밀번호를 `deploy/.env`의 `DB_USER`·`DB_PASSWORD`에 넣습니다.
테이블은 백엔드가 처음 시작할 때 `Base.metadata.create_all`로 만듭니다.

### 숙소·관광지 데이터
새 DB는 비어 있어 지도·숙소 목록이 비어 보입니다. 시드 스크립트(`scripts/import_*`, `seed_*`)는 로컬 CSV 경로와 공공데이터 API 키를 써서 서버에서 그대로 돌리기 어렵습니다. 로컬 DB에서 LeavePlanner 테이블을 내보내 서버 DB에 넣는 방법을 권합니다(회원·예약 등 개인 데이터 테이블은 빼고, 목록 데이터 테이블만).

## 3. 서버: LeavePlanner 띄우기
```bash
cd ~/LeavePlan/deploy
docker compose config --quiet && echo OK                 # 필수 변수가 빠지면 여기서 이름을 알려 준다
docker compose pull                                       # CI가 올린 arm64 이미지를 받는다. 서버에서 빌드하지 않는다
docker compose up -d --no-build
docker compose ps                                         # backend가 healthy인지
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18000/openapi.json   # 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18000/listings/stay   # 200이면 DB까지 연결됨(빈 DB면 [])
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:13000/map             # 200 (React 화면)
```
`/listings/stay`가 500이면 `docker compose logs backend --tail 50`에서 DB 접속 오류(네트워크 이름·계정)를 봅니다.

## 4. 서버: ai-office proxy에 붙이기 (HTTP)
`~/ai-office-server/.env`의 `COMPOSE_FILE` 끝(영화관 덮어쓰기 뒤)에 이어 붙이고 모드를 정합니다.
```
COMPOSE_FILE=docker-compose.yml:docker-compose.vm.yml:../Movie_Project/docker/shared-proxy/ai-office-proxy.override.yml:../LeavePlan/deploy/shared-proxy/ai-office-proxy.override.yml
LEAVEPLANNER_NGINX_MODE=http
```
```bash
cd ~/ai-office-server
docker compose config --quiet && echo OK
docker compose up -d --no-deps --force-recreate proxy        # proxy만 다시 만든다(ai-office·영화관이 몇 초 끊김)
docker compose exec proxy nginx -t                            # 설정 문법
curl -sI https://agentcloudllm.me | head -1                   # ai-office 그대로인지
curl -sI https://movie.agentcloudllm.me/auth/login | head -1  # 영화관 그대로인지
curl -sI http://leaveplanner.agentcloudllm.me/ | head -1      # 200
curl -s -o /dev/null -w '%{http_code}\n' http://leaveplanner.agentcloudllm.me/backend/openapi.json   # 200
```

## 5. 서버: 인증서 받기 (ai-office의 certbot 사용)
```bash
cd ~/ai-office-server
docker compose run --rm --no-deps --entrypoint certbot certbot certonly --webroot -w /var/www/certbot \
  -d leaveplanner.agentcloudllm.me --email 이메일 --agree-tos --no-eff-email --non-interactive --dry-run
```
`--dry-run`이 성공하면 `--dry-run`을 빼고 한 번 더 실행해 실제 인증서를 받습니다.

## 6. 서버: HTTPS로 바꾸기
`~/ai-office-server/.env`에서 `LEAVEPLANNER_NGINX_MODE=https`로 바꿉니다.
```bash
docker compose up -d --no-deps --force-recreate proxy
curl -sI https://leaveplanner.agentcloudllm.me/ | head -1
curl -s -o /dev/null -w '%{http_code}\n' https://leaveplanner.agentcloudllm.me/backend/listings/stay
curl -sI https://movie.agentcloudllm.me/auth/login | head -1
curl -sI https://agentcloudllm.me | head -1
```
**인증서를 받기 전에 https로 바꾸면 proxy가 시작하지 못해 ai-office·영화관도 멈춥니다.** 반드시 5단계 뒤에 합니다.
브라우저에서 회원가입 → 로그인 → 지도 → 일정 추천 순서로 눌러 봅니다.

### 갱신
ai-office의 certbot 컨테이너가 서버의 모든 인증서를 갱신하고 proxy가 주기적으로 다시 읽습니다. 따로 할 일은 없습니다.

## 새 버전 배포
`LeavePlan` 브랜치에 푸시 → Actions가 이미지를 올린 뒤 서버에서:
```bash
cd ~/LeavePlan/deploy && git pull && docker compose pull && docker compose up -d --no-build
```
되돌리기: `deploy/.env`에 `BACKEND_TAG=<이전 커밋 SHA>`(프론트는 `FRONTEND_TAG`)를 넣고 같은 명령을 실행합니다.

### nginx 설정(`leaveplanner-*.conf`)을 바꾼 뒤
`git pull` 뒤에 **반드시 `--force-recreate`**로 proxy를 다시 만듭니다. 파일 하나만 붙인 마운트는 `git pull`이 파일을 새로 바꿔 끼워도 컨테이너가 예전 파일을 계속 봅니다(영화관에서 2026-12-01 확인).
```bash
cd ~/LeavePlan && git pull
cd ~/ai-office-server && docker compose up -d --no-deps --force-recreate proxy
docker compose exec proxy cat /etc/nginx/conf.d/leaveplanner.conf | head -3
```

## 되돌리기
`~/ai-office-server/.env`의 `COMPOSE_FILE`에서 덧붙인 LeavePlanner 경로를 지우고 `docker compose up -d --no-deps --force-recreate proxy`를 실행하면 원래 proxy로 돌아갑니다. LeavePlanner는 `cd ~/LeavePlan/deploy && docker compose down`(redis 볼륨과 `leaveplanner-edge` 네트워크는 남습니다).

## 주의
- ai-office 쪽 `COMPOSE_FILE`을 바꾼 뒤에는 ai-office를 배포할 때도 이 덮어쓰기가 함께 읽힙니다. **`LeavePlan` 폴더를 옮기거나 지우거나 `leaveplanner-edge` 네트워크를 지우면 ai-office proxy가 다시 시작하지 못하므로**, 그 전에 위 되돌리기를 합니다.
- LeavePlanner 백엔드는 영화관 기본 네트워크(`movie_project_default`)에 붙어 있습니다. 영화관을 `docker compose down`하면 이 네트워크를 지우려다 "active endpoints" 오류가 납니다. 영화관을 내리기 전에 `cd ~/LeavePlan/deploy && docker compose stop backend`를 하고, 영화관을 다시 올린 뒤 `docker compose up -d --no-build backend`로 다시 붙입니다.
- 같은 네트워크라 LeavePlanner 백엔드에서 영화관 앱(8080)에도 닿습니다. DB 계정은 `leaveplanner` DB에만 권한이 있습니다.
- ai-office의 `nginx/init-letsencrypt.sh`가 `certbot/` 폴더를 지우라고 안내할 때 지웠다면, 영화관과 LeavePlanner 인증서도 5단계를 다시 합니다.
- 메모리: OCI A1에 ai-office·영화관(MySQL·JVM)·LeavePlanner(uvicorn·redis·nginx)가 함께 돕니다. 띄운 뒤 `free -h`, `docker stats --no-stream`으로 여유를 확인합니다.
- Swagger 화면(`/backend/docs`)은 `/openapi.json`을 도메인 루트에서 불러서 proxy 뒤에서는 비어 보입니다. API 확인은 `/backend/openapi.json`이나 서버 안 `http://127.0.0.1:18000/docs`로 합니다.
