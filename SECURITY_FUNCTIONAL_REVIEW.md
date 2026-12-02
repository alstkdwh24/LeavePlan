# LeavePlanner 보안·기능 검토

검토 기준일: 2026-10-30  
검토 범위: `backend/LeavePlnner` (`router`, `service`, `repository`, `models`, `config`) 정적 코드 및 컴파일 검토  
상태: 코드 수정·DB 변경·실제 결제 호출은 수행하지 않음 (`python -m compileall` 통과 확인)

---

## 1. 최우선 보안 문제

### 1.1 [High] 관리자 API의 서버 로컬 파일 경로 임의 지정 (Path Traversal) 및 하드코딩 경로

- 위치: `router/api/admin_router.py:34-82`
- 관리자 CSV/엑셀 적재 API들이 요청 파라미터로 `csv_path: str`을 직접 받아 서버 파일시스템을 그대로 읽음
- 기본값으로 개발자 로컬 PC 절대경로(`C:\Users\JOMINSANG\OneDrive\...`)가 하드코딩되어 있어 Linux/Docker 배포 환경에서 즉시 `FileNotFoundError`가 발생하며, 조작된 경로 입력 시 서버 내부 파일 접근 위험이 있음

개선:

- 요청 파라미터로 임의 파일 경로를 받지 않고, 허용된 데이터 디렉터리 내 파일명 화이트리스트만 허용하거나 `UploadFile`로 업로드받아 처리

### 1.2 [High] Refresh Token 탈취 감지 시 활성 Access Token 미폐기 및 동시 요청 경쟁 조건

- 위치:
  - `service/authService.py:65-83`
  - `repository/tokenRepository.py:25-49`
- 토큰 재사용(탈취) 감지 시 `revoke_family()`로 DB의 `RefreshTokens`는 폐기하지만, 이미 발급되어 Redis 화이트리스트(`access:{jti}`)에 살아 있는 Access Token은 삭제하지 않아 만료(30분) 전까지 API 호출이 가능함
- 또한 `token_repo.find()` 조회 시 `with_for_update()` 행 잠금이 없어, 프론트엔드에서 만료 시점에 동시 요청이 2개 들어오면 두 번째 요청이 `used == True`를 보고 탈취로 오인해 정상 세션을 강제 종료함

개선:

- `find_for_update()`(SELECT ... FOR UPDATE) 또는 짧은 유예기간(Grace Period)을 적용해 동시 갱신 오탐 방지
- 탈취 감지 시 해당 회원(`member_id`)의 활성 Access Token 키도 함께 무효화

### 1.3 [Medium] 포트원 결제 웹훅(Webhook) 부재 및 환불 실패 시 상태 불일치

- 위치:
  - `router/api/booking_router.py:23-28`
  - `service/bookingService.py:163-189`
- 결제 확정이 클라이언트 브라우저의 `POST /api/bookings/complete` 호출에만 의존함 (결제 직후 브라우저 종료·네트워크 단절 시 결제는 완료되었으나 예약은 미확정 상태로 남음)
- `complete()` 검증 실패 시 `self._fail()`로 DB 상태를 먼저 `CANCELLED`로 바꾼 뒤 `portoneClient.cancel_payment()`를 호출하여, 포트원 취소 API가 일시 실패(`False`)할 경우 출금은 되었으나 DB에는 취소로만 기록되어 대사(Reconciliation)가 누락됨

개선:

- 포트원 V2 웹훅 수신 엔드포인트(`POST /api/bookings/webhook`) 및 서명 검증(`Webhook.verify`) 추가
- `cancel_payment()` 성공 여부를 먼저 확인한 뒤 DB 상태를 기록하고, 환불 실패 시 별도 상태(`REFUND_FAILED` 등)로 남겨 수동/배치 재시도가 가능하도록 분리

---

## 2. 기능적으로 고쳐야 할 부분

### 2.1 [높음] 대량 엑셀/CSV 적재 시 전체 행 메모리 누적으로 인한 OOM 위험

- 위치: `service/generalRestaurantExcelService.py:15-53`
- 약 229만 건의 CSV 데이터를 읽으면서 `records: list[Restaurant]` 리스트 하나에 ORM 객체를 전부 담은 뒤 한 번에 `db.bulk_save_objects(records)`를 호출함
- 수 GB의 메모리를 단일 요청에서 점유하여 프로세스가 OOM으로 종료될 위험이 있음

개선:

```python
BATCH_SIZE = 5000
batch: list[dict] = []
for row in reader:
    batch.append(data)
    if len(batch) >= BATCH_SIZE:
        db.bulk_insert_mappings(Restaurant, batch)
        db.commit()
        batch.clear()
if batch:
    db.bulk_insert_mappings(Restaurant, batch)
    db.commit()
```

### 2.2 [높음] OAuth 콜백(`async def`) 내부의 동기 DB·Redis 블로킹 호출

- 위치:
  - `router/api/authRouter.py:63-65`
  - `service/authService.py:93-107`
- `google_callback`과 `handle_google_callback`이 `async def`로 선언되어 이벤트 루프 스레드에서 직접 실행되는데, 내부에서 동기 SQLAlchemy(`member_repo`, `token_repo`)와 동기 Redis(`redis_client.setex`)를 호출하여 이벤트 루프 전체를 블로킹함

개선:

- OAuth 토큰 교환(`await oauth.google.authorize_access_token(request)`) 이후의 동기 DB/Redis 작업은 `starlette.concurrency.run_in_threadpool`로 실행

### 2.3 [높음] 구글 소셜 로그인 시 동일 이메일 일반 가입자와 충돌 (500 IntegrityError)

- 위치:
  - `service/authService.py:99-102`
  - `repository/memberRepository.py:40-47`
- 일반 회원가입으로 같은 이메일(`member_id`)이 이미 존재하는 상태에서 구글 로그인을 시도하면, `get_by_provider_id()`가 `None`을 반환해 `create_google_member()`를 호출하고 `Members.member_id` 유니크 제약 충돌로 500 에러가 발생함

개선:

- `get_by_provider_id()` 결과가 없을 때 `get_by_login_id(email)`로 기존 가입 여부를 먼저 확인하고, 있으면 소셜 프로바이더(`AuthProviders`)를 연결하거나 안내 메시지를 반환

### 2.4 [중간/낮음] 페이지네이션 정렬 누락 및 기타 코드 품질

- `router/api/listing_router.py:64-68, 86-90, 100-104`: `offset().limit()` 조회에 `order_by(StayListing.id)`가 없어 페이지 이동 시 순서가 흔들릴 수 있음
- `service/authService.py:104`: `os.getenv("FRONTEND_URL")` 기본값이 없어 환경변수 누락 시 `"None/login#..."`으로 리다이렉트됨
- `config/security.py:5`: 비공개 모듈 `from _pydatetime import timedelta, datetime` 대신 표준 `from datetime import datetime, timedelta` 사용 필요
- `router/api/llmRouter.py:22`: 외부 Gemini API 호출 실패(429 쿼터 초과 등)에 대한 예외 변환 처리 보완 필요

---

## 3. 정상 동작·안전 확인 항목

- **결제 금액·소유권 서버 재검증**: `bookingService.py:129-167`에서 포트원 단건 조회 API(`portoneClient.get_payment`)로 실제 결제 상태(`PAID`)와 서버 계산 금액, Redis 예약 초안(`booking:pending:{paymentId}`)을 대조함
- **예약·일정 삭제 동시성 제어**: `Trip` → `Booking` 순서로 `with_for_update()` 잠금을 통일해 데드락을 방지하고, 결제 완료 또는 30분 내 `PENDING` 예약이 있는 일정 삭제 시 409를 반환함
- **관리자 권한 검증**: `admin_router.py:32`에서 라우터 단위로 `Depends(require_admin)`이 적용되어 있음

---

## 4. 추천 수정 순서

1. `generalRestaurantExcelService.py` 배치(Chunk) 단위 커밋 적용 및 `admin_router.py` 로컬 경로 파라미터 제거
2. `authService.py` 리프레시 토큰 조회 `with_for_update()` 적용 및 구글 로그인 이메일 중복 처리
3. `bookingService.py` 환불 실패 상태 분리 및 포트원 웹훅 수신 엔드포인트 추가
4. `authRouter.py` / `authService.py` 비동기 이벤트 루프 내 동기 DB·Redis 호출 분리
5. `listing_router.py` 페이지네이션 `order_by` 추가 및 `security.py` 표준 `datetime` import 수정

---

## 5. 검토 한계

- `python -m compileall`을 통한 구문·컴파일 확인만 수행했으며, 실제 DB 연동 및 포트원 실결제 호출은 수행하지 않음
- `.env`, `keys/*.pem`, `docker-compose.yml` 등 비밀 설정 파일은 열지 않음
