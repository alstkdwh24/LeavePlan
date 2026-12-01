# LeavePlanner — AI 여행 플래너 (백엔드)

> 여행 조건에 맞는 일정을 Gemini가 JSON으로 짜고, 공공데이터로 숙소·음식점·카페를 채우는 AI 여행 플래너
> **Python · FastAPI · SQLAlchemy · Redis** | 개인 프로젝트 · 2026.06 ~ 2026.10

```mermaid
flowchart LR
    FE["프론트엔드 React<br/>(별도 저장소)"] --> R["FastAPI 라우터<br/>auth · llm · listings · admin"]
    R --> LLM["LLM 일정 생성<br/>response_schema JSON"]
    R --> AUTH["인증<br/>JWT RS256 · argon2"]
    R --> DATA["공공데이터 적재·보강<br/>CSV · TourAPI · pyproj"]
    LLM --> ORM["SQLAlchemy"]
    AUTH --> ORM
    DATA --> ORM
    ORM --> DB[("MySQL")]
    AUTH --> RD[("Redis<br/>Access Token jti")]
    LLM -.-> GEM["Gemini API"]
    DATA -.-> PUB["TourAPI · 카카오 로컬 · 네이버 지역 검색"]
    AUTH -.-> GG["Google OAuth"]
```

**문제 해결**
- **숙소가 일부만 수집됨** → 키워드 검색 대신 `areaCode2`로 전국 시군구를 순회하며 `areaBasedList2` 조회 → 강릉시 기준 15건 → 156건 ([코드](scripts/enrich_by_area_tour_api.py))
- **숙소 좌표가 지도에 안 뜸** → 공공데이터 좌표가 TM 중부원점(EPSG:5174)이라 `pyproj`로 WGS84(EPSG:4326) 변환 후 저장 ([코드](scripts/import_stay_listings_from_csv.py))
- **탈취된 JWT를 막을 수 없음** → Refresh Token을 쓸 때마다 교체하고 이미 쓴 토큰이 다시 오면 같은 `family_id` 전체 폐기, Access Token `jti`는 Redis에 등록하고 로그아웃 때 삭제 → 재사용된 토큰과 로그아웃한 토큰은 즉시 401 ([코드](service/authService.py), [코드](config/security.py))

---

> 개인 프로젝트 · 진행 중

여행 조건과 출발지를 입력하면 Gemini가 숙소와 DAY별 일정을 추천하고, 사용자가 고른 숙소·교통·카페·관광지 조합으로 일정을 다시 짜 주는 여행 플래너의 백엔드입니다.
Java/Spring으로 만들어 온 LLM·인증 백엔드 설계를 Python/FastAPI로 다시 구현하고 있습니다.

## 기술 스택

| 구분 | 사용 기술 |
|---|---|
| Backend | Python 3.14, FastAPI, SQLAlchemy 2.0, Uvicorn |
| AI | Gemini API (`google-genai`, 구조화 출력 `response_schema`) |
| DB / Cache | MySQL (PyMySQL), Redis |
| Auth | JWT RS256 (`python-jose`), argon2 (`passlib`), Google OAuth (`authlib`) |
| 외부 API | 한국관광공사 TourAPI, 카카오 로컬 API, 네이버 지역 검색 API |
| 데이터 처리 | 공공데이터 CSV·엑셀 적재, `pyproj` 좌표 변환, `httpx` |

프론트엔드(React, TypeScript)는 이 저장소에 포함되어 있지 않습니다.

## 주요 기능

### 1. AI 여행 일정 생성
- `POST /api/messages`: 여행 조건과 출발지를 받아 Gemini 구조화 출력으로 일정 JSON(`TravelPlan`)을 생성합니다. 프론트는 이 JSON으로 숙소 카드와 DAY별 일정 카드를 그립니다.
- `POST /api/messages/schedule`: "AI 추천 결과"에서 사용자가 고른 조합으로 날짜별 일정(`ScheduleResult`)을 다시 생성합니다.
- 사용자 메시지와 AI 답변을 DB에 저장합니다. Gemini 호출이 실패하면 안내 문구("지금은 답변이 불가능해요…")로 대체합니다.

### 2. 인증
- 회원가입·로그인을 구현했고, 비밀번호는 argon2로 해싱합니다.
- JWT는 RS256으로 서명합니다. 비밀키로 서명하고 공개키로 검증합니다.
- **로그아웃 즉시 무효화:** Access Token의 `jti`를 Redis에 "활성 토큰"으로 등록하고, 로그아웃하면 그 키를 지웁니다.
- **Refresh Token 회전과 재사용 감지:** 재발급할 때마다 Refresh Token을 교체합니다. 이미 쓴 토큰이 다시 들어오면 탈취로 보고 같은 토큰 계열(`family_id`)을 모두 폐기합니다.
- Google OAuth 로그인을 지원합니다.

### 3. 데이터 적재·보강 파이프라인
- 공공데이터(전국 관광지·카페·숙박업·일반음식점) CSV·엑셀을 정제해 MySQL에 적재합니다.
- TourAPI로 숙소의 객실 정보를 보강하고, 카카오 로컬 API로 카페·음식점 정보를 보강합니다.
- 오래 걸리는 적재·보강 작업은 FastAPI `BackgroundTasks`로 실행합니다(`/admin/*`).
- 재실행 안전: 이미 있는 데이터는 건너뛰거나 갱신합니다. 진행 상태 파일로 중단한 지점부터 이어서 실행할 수 있습니다.

### 4. 조회 API
- 숙소(객실 포함)·음식점·카페 목록과 메뉴 조회
- 카카오 로컬 API로 현재 위치 좌표를 주소로 변환

## 문제 해결

### TourAPI 키워드 검색으로는 숙소가 적게 조회됨
- **문제:** 키워드 검색(`searchKeyword2`)은 상호에 지역명이 들어간 숙소만 찾습니다.
- **해결:** 지역코드 기반 목록 조회(`areaBasedList2`)로 바꾸고, `areaCode2`로 전국 광역 → 시군구 목록을 만들어 순회했습니다.
- **결과:** 강릉시 테스트에서 조회 대상이 15건에서 156건으로 약 10배 늘었습니다.
- **한도 대비:** 완료한 시군구를 상태 파일에 기록해 다음 실행 때 이어서 처리합니다. 429는 점점 길게 기다리며 재시도하고, 연속으로 실패하면 자동으로 멈춥니다.
- 코드: [`scripts/enrich_by_area_tour_api.py`](scripts/enrich_by_area_tour_api.py), [`scripts/enrich_stay_rooms.py`](scripts/enrich_stay_rooms.py)

### CSV 적재 시 값이 전부 NULL로 들어감
- **문제:** 행 수는 맞는데 모든 컬럼 값이 NULL이었습니다.
- **원인:** 모델은 `spot_name = Column("spotName", ...)`처럼 속성명(snake_case)과 DB 컬럼명(camelCase)이 다릅니다. 그런데 SQLAlchemy Core의 `table.insert()`에 속성명 키로 된 dict를 넘겨서, 컬럼과 매칭되지 않았습니다.
- **해결:** ORM 생성자(`TouristSpot(**row)`)와 `bulk_save_objects`로 저장해 속성명 기준으로 매핑했습니다. 숙박업 적재에서는 매핑을 손으로 옮겨 적지 않고 모델 정의(`Stay.__mapper__.column_attrs`)에서 자동으로 만들었습니다.
- 코드: [`scripts/import_tourist_spot.py`](scripts/import_tourist_spot.py), [`scripts/import_stay.py`](scripts/import_stay.py)

### 숙박업 공공데이터 좌표가 위경도가 아님
- **문제:** CSV의 `좌표정보(X/Y)`는 위경도가 아니라 TM 중부원점(EPSG:5174) 좌표여서 지도에 그대로 표시할 수 없었습니다.
- **해결:** `pyproj`로 WGS84(EPSG:4326) 위경도로 변환해 저장했습니다. `always_xy=True`로 축 순서가 뒤바뀌지 않게 했고, 서울 종로구 샘플 좌표로 위치를 검증했습니다.
- 코드: [`scripts/import_stay_listings_from_csv.py`](scripts/import_stay_listings_from_csv.py)

### 공공데이터 API 인증 실패
- **원인:** Encoding 인증키를 `httpx`의 `params=`에 넣으면 한 번 더 URL 인코딩되어(이중 인코딩) 인증에 실패합니다.
- **해결:** 키가 이미 인코딩됐는지 확인한 뒤 `serviceKey`만 URL에 직접 붙였습니다.

### 서버 에러의 스택 트레이스가 로그에서 사라짐
- **원인:** 직접 만든 로그 포매터가 message만 반환해서, `exc_info`(트레이스백)가 출력되지 않았습니다.
- **해결:** 표준 `logging.Formatter`처럼 예외 정보와 스택 정보를 이어 붙였습니다.
- 코드: [`config/logging_config.py`](config/logging_config.py)

## API

| Method | Path | 설명 |
|---|---|---|
| POST | `/auth/register` | 회원가입 |
| POST | `/auth/login` | 로그인 (Access·Refresh Token 발급) |
| POST | `/auth/refresh` | 토큰 재발급 (Refresh Token 회전) |
| POST | `/auth/logout` | 로그아웃 (토큰 즉시 무효화) |
| GET | `/auth/google/login`, `/auth/google/callback` | Google OAuth 로그인 |
| GET | `/auth/me` | 내 정보 |
| POST | `/api/messages` | AI 여행 일정 생성 |
| POST | `/api/messages/schedule` | 고른 조합으로 일정 확정 |
| GET | `/listings/stay`, `/listings/stay/{id}`, `/listings/stay/{id}/rooms` | 숙소 목록·상세·객실 |
| GET | `/listings/restaurant`, `/listings/restaurant/{id}/menu` | 음식점 목록·메뉴 |
| GET | `/listings/cafe`, `/listings/cafe/{id}/menu` | 카페 목록·메뉴 |
| GET | `/api/location/address` | 좌표 → 주소 변환 |
| POST | `/admin/import/*`, `/admin/enrich/*` | 데이터 적재·보강 (로컬 관리용) |

서버를 실행한 뒤 `http://localhost:8000/docs`에서 Swagger 문서를 볼 수 있습니다.

## 프로젝트 구조

```
├── main.py              # FastAPI 앱, 라우터 등록, CORS·세션 미들웨어
├── config/              # DB, Redis, JWT·비밀번호, OAuth, 로그 설정
├── router/api/          # 라우터 묶음
├── restcontroller/      # 엔드포인트 (auth, llm, admin, location 등)
├── service/             # 비즈니스 로직 (인증, LLM, 위치, 엑셀 적재)
├── repository/          # 회원·토큰 저장소
├── models/              # SQLAlchemy 모델
├── schemas/             # Pydantic 요청·응답 스키마
├── scripts/             # 공공데이터 적재·보강·시드 스크립트
└── generate_keys.py     # RS256 키 쌍 생성
```

## 실행 방법

### 1. 준비
- Python 3.14 이상
- MySQL, Redis

### 2. 설치
```bash
pip install -r requirements.txt
```

### 3. RS256 키 생성
```bash
mkdir keys
python generate_keys.py
```
`keys/private.pem`, `keys/public.pem`이 만들어집니다.

### 4. 환경변수 (`.env`)
| 변수 | 설명 |
|---|---|
| `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`, `DB_NAME` | MySQL 접속 정보 |
| `REDIS_URL` | Redis 주소 |
| `SECRET_PRIVATE_KEY_PATH`, `SECRET_PUBLIC_KEY_PATH` | RS256 키 경로 |
| `JWT_ISSUER`, `JWT_AUDIENCE` | JWT 발급자·대상 |
| `SESSION_SECRET` | 세션 미들웨어 비밀값 |
| `FRONTEND_URL` | CORS 허용 주소 (기본 `http://localhost:3000`) |
| `GEMINI_API_KEY` | Gemini API 키 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google OAuth |
| `TOUR_API_KEY` | 한국관광공사 TourAPI 키 |
| `KAKAO_REST_API_KEY` | 카카오 로컬 API 키 |
| `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` | 네이버 지역 검색 API (카페·음식점 교차검증용) |

### 5. 서버 실행
```bash
uvicorn main:app --reload
```

## 현재 상태와 한계
- 진행 중인 프로젝트입니다.
- `/admin/*` 엔드포인트는 로컬에서 데이터를 관리하려고 만든 것이라 인증이 없습니다. 배포하려면 관리자 권한 검사를 추가해야 합니다.
- 자동화 테스트 코드는 아직 없습니다. 기능마다 로그를 넣어 동작을 확인하고, DB에 정상적으로 저장되는지 직접 확인하며 테스트했습니다.
- DB 마이그레이션 도구(Alembic)를 쓰지 않습니다. 기존 테이블에 컬럼을 추가할 때는 별도 마이그레이션 스크립트를 실행합니다.
