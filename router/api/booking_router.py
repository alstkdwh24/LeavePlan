from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from config.database import get_db
from router.api.authRouter import get_current_member
from schemas.booking import CheckoutRequest, CompleteRequest
from service.bookingService import BookingService

router = APIRouter(prefix="/api", tags=["booking"])


def get_booking_service(db: Session = Depends(get_db)) -> BookingService:
    return BookingService(db)


@router.post("/bookings/checkout")
def checkout(request: CheckoutRequest, member=Depends(get_current_member),
             service: BookingService = Depends(get_booking_service)):
    """찜한 일정의 숙소 예약을 PENDING으로 만들고 결제창에 넘길 paymentId·금액을 돌려준다"""
    return service.checkout(member.id, request)


@router.post("/bookings/complete")
def complete(request: CompleteRequest, member=Depends(get_current_member),
             service: BookingService = Depends(get_booking_service)):
    """포트원 결제를 서버에서 조회해 확인한 뒤 예약·결제·일정을 확정한다"""
    return service.complete(member.id, request.paymentId)
