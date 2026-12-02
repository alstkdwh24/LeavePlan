from fastapi import APIRouter, Depends
from fastapi import Response
from sqlalchemy.orm import Session

from config.database import get_db
from router.api.authRouter import get_current_member
from schemas.tripSave import SaveTripRequest, TripStatus, UpdateTripRequest
from service.tripService import TripService

# prefix="/api" -> 이 라우터의 모든 경로 앞에 /api가 붙음
# (예전 /api/plan, /api/plans 임시 경로는 모든 회원의 일정을 그대로 내보내서 삭제하고 /api/trips 로 대체)
router = APIRouter(prefix="/api", tags=["trip"])


def get_trip_service(db: Session = Depends(get_db)) -> TripService:
    return TripService(db)


@router.post("/trips", status_code=201)
def save_trip(request: SaveTripRequest, member=Depends(get_current_member),
              service: TripService = Depends(get_trip_service)):
    """확정 일정 저장 - 실제 경로: POST /api/trips"""
    return service.save(member.id, request)


@router.get("/trips")
def list_trips(status: TripStatus = "CONFIRMED", member=Depends(get_current_member), service: TripService = Depends(get_trip_service)):
    """내가 저장한 여행 일정 목록 (최근 순) - ?status=WISHLIST 면 찜한 일정"""
    return service.list_mine(member.id, status)


@router.get("/trips/{trip_id}")
def get_trip(trip_id: str, member=Depends(get_current_member), service: TripService = Depends(get_trip_service)):
    """저장한 일정 하나 - 본인 일정이 아니면 404"""
    return service.get_mine(member.id, trip_id)

@router.patch("/trips/{trip_id}")
def update_trip(trip_id: str, request: UpdateTripRequest, member=Depends(get_current_member),
                service: TripService = Depends(get_trip_service)):
    """제목·일정 수정 - 본인 일정이 아니면 404"""
    return service.update(member.id, trip_id, request)

@router.patch("/trips/{trip_id}/confirm")
def confirm_trip(trip_id: str, member=Depends(get_current_member), service : TripService = Depends(get_trip_service)):
    """찜한 일정을 확정 - 본인 일정이 아니면 404"""
    return service.confirm(member.id, trip_id)

@router.delete("/trips/{trip_id}", status_code=204)
def delete_trip(trip_id: str, member=Depends(get_current_member), service: TripService = Depends(get_trip_service)):
    """찜 학정 일정 삭제 - 본인 일정이 아니면 404"""
    service.delete(member.id, trip_id)
    return Response(status_code=204)