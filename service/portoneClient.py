import logging
from urllib.parse import quote

import httpx
from fastapi import HTTPException

from config.config import PORTONE_API_SECRET

# 포트원 V2 REST API - 결제 결과는 브라우저가 알려 준 값을 믿지 않고 서버가 직접 조회해서 확인한다
_BASE_URL = "https://api.portone.io"
_TIMEOUT = httpx.Timeout(10.0)
log = logging.getLogger(__name__)


def _headers() -> dict:
    if not PORTONE_API_SECRET:
        raise HTTPException(status_code=503, detail="결제 설정이 아직 없어요. 관리자에게 문의해 주세요.")
    return {"Authorization": f"PortOne {PORTONE_API_SECRET}"}


def get_payment(payment_id: str) -> dict:
    try:
        res = httpx.get(f"{_BASE_URL}/payments/{quote(payment_id, safe='')}", headers=_headers(), timeout=_TIMEOUT)
    except httpx.HTTPError as e:
        log.error("포트원 결제 조회 실패 %s: %s", payment_id, e)
        raise HTTPException(status_code=502, detail="결제 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.")
    if res.status_code == 404:
        raise HTTPException(status_code=404, detail="결제 내역을 찾을 수 없어요.")
    if res.status_code != 200:
        log.error("포트원 결제 조회 응답 %s %s: %s", payment_id, res.status_code, res.text[:300])
        raise HTTPException(status_code=502, detail="결제 정보를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.")
    return res.json()


def cancel_payment(payment_id: str, reason: str) -> bool:
    # 예약을 확정할 수 없는 결제(금액 불일치 등)는 바로 취소한다
    # 취소가 실패하면 돈이 빠져나간 채로 남으므로 ERROR 로그로 남기고 False를 돌려 호출한 쪽이 안내 문구를 바꾼다
    try:
        res = httpx.post(f"{_BASE_URL}/payments/{quote(payment_id, safe='')}/cancel", headers=_headers(),
                         json={"reason": reason}, timeout=_TIMEOUT)
    except httpx.HTTPError as e:
        log.error("포트원 결제 취소 실패(수동 환불 필요) %s: %s", payment_id, e)
        return False
    if res.status_code != 200:
        log.error("포트원 결제 취소 응답(수동 환불 필요) %s %s: %s", payment_id, res.status_code, res.text[:300])
        return False
    return True
