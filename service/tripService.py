import re
import uuid
from datetime import datetime, time

from fastapi import HTTPException
from sqlalchemy.orm import Session

from models import Trip
from models.booking import Booking
from models.bookingStatus import BookingStatus
from models.dailyPlan import DailyPlan
from models.planItem import PlanItem
from models.trip import Trip
from schemas.travelPlan import PlanDay
from schemas.tripSave import SaveTripRequest, TripStatus, UpdateTripRequest
from service.bookingService import _CHECKOUT_TTL

_LIST_LIMIT = 50
_TIME_PATTERN = re.compile(r"^(\d{1,2}):(\d{2})")


def _parse_time(value: str) -> time | None:
    # Gemini가 주는 "14:00" 형식만 시간으로 저장하고, 그 외("오후", "저녁")는 None (원문은 memo에 남는다)
    m = _TIME_PATTERN.match(value.strip())
    if not m:
        return None
    hour, minute = int(m.group(1)), int(m.group(2))
    return time(hour, minute) if hour < 24 and minute < 60 else None


def _require_payment_for_stays(status: str, stays: list[dict]) -> None:
    # 확정 = 숙소 결제 완료 - 예약할 DB 숙소가 있는 일정은 POST /api/bookings/complete 로만 확정된다
    if status == "CONFIRMED" and any(s.get("id") for s in stays):
        raise HTTPException(status_code=400, detail="숙소가 있는 일정은 결제를 마쳐야 확정돼요.")


class TripService:
    def __init__(self, db: Session):
        self.db = db
    # 저장 기능
    def save(self, member_id: str, req: SaveTripRequest) -> dict:
        _require_payment_for_stays(req.status, [s.model_dump() for s in req.stays])
        trip = Trip(id=str(uuid.uuid4()), member_key=member_id, title=req.title, region=req.destination,
                    status=req.status, snapshot=req.model_dump(exclude={"status"}))  # snapshot: 확정 화면을 그대로 복원하는 원본
        self.db.add(trip)
        self._insert_daily_plans(trip, req.days)
        self.db.commit()
        return {"id": trip.id}
    # 로그인한 사용자가 상태로 걸러서 여행지 목록을 보여준다.
    # status : TripStatus = Literal["CONFIRMED", "WISHLIST"]입니다. 확정된 일정과 찜해둔 일정중 무엇을 볼지 정함
    def list_mine(self, member_id: str, status: TripStatus) -> list[dict]:
        rows = (self.db.query(Trip.id, Trip.title, Trip.region, Trip.created_at, Trip.snapshot)
                .filter(Trip.member_key == member_id, Trip.status == status)
                .order_by(Trip.created_at.desc())
                .limit(_LIST_LIMIT)
                .all())
        return [{"id": r.id, "title": r.title, "destination": r.region,
                 "duration": (r.snapshot or {}).get("duration"), "createdAt": r.created_at} for r in rows]

# 여행 하나의 상세 내용을 돌려주는 것.
    def get_mine(self, member_id: str, trip_id: str) -> dict:
        trip = self._find_mine(member_id, trip_id)

        return {"id": trip.id,"status": trip.status, **trip.snapshot}

    # 남의 일정이면 존재 여부도 알려 주지 않도록 똑같이 404
    def _find_mine(self, member_id, trip_id: str, lock: bool = False) -> type[Trip]:
        try:
            uuid.UUID(trip_id)
        except ValueError:
            raise HTTPException(status_code=404, detail="일정을 찾을 수가 없어요.")
        query = self.db.query(Trip).filter(Trip.id == trip_id, Trip.member_key == member_id)
        trip = (query.with_for_update() if lock else query).first()
        if not trip or not trip.snapshot:
            raise HTTPException(status_code=404, detail="일정을 찾을 수가 없어요.")
        return trip

    #찜한 일정을 확정 일정으로 바꾼다
    def confirm(self, member_id: str, trip_id: str) -> dict:
        # 잠그고 읽어야 그 사이 삭제가 커밋돼도 0행 UPDATE(StaleDataError → 500) 대신 404가 난다
        trip = self._find_mine(member_id, trip_id, lock=True)
        _require_payment_for_stays("CONFIRMED", trip.snapshot.get("stays", []))
        trip.status = "CONFIRMED"
        self.db.commit()
        return {"id": trip.id, "status": trip.status}

    def update(self, member_id: str, trip_id: str, req: UpdateTripRequest) -> dict:
        # 제목 날짜별 일정 수정 - 일정을 바꾸면  DailyPlan / PlanItem을 지우고 다시 만든다 (한 트랜잭션)
        # 잠금은 delete와 같은 Trip -> DailyPlan 순서 (Trip을 나중에 잠그면 삭제와 서로 기다리다 교착된다)
        trip = self._find_mine(member_id, trip_id, lock=True)
        snapshot = dict(trip.snapshot)
        if req.title is not None:
            trip.title = snapshot["title"] = req.title
        if req.days is not None:
            snapshot["days"] = [d.model_dump() for d in req.days]
            self._delete_daily_plans(trip.id)
            self._insert_daily_plans(trip, req.days) # save()의 DailyPlan/PlanItem 생성 부분을 이 함수로 분리
        trip.snapshot = snapshot # JSON 컬럼은 새 dict로 바꿔야 변경이 감지된다.
        self.db.commit()
        return {"id": trip.id, "status": trip.status, **snapshot}

    def delete(self, member_id: str, trip_id: str) -> None:
        # 잠금은 checkout과 같은 Trip -> Booking 순서 (그 사이 새 PENDING 예약이 생기지 못한다)
        # FK 순서대로 Booking 연결 끊기 -> PlanItem -> DailyPlan -> Trip, 반복 조회 없이 한 번씩만 지운다.
        trip = self._find_mine(member_id, trip_id, lock=True)
        self._detach_bookings(trip.id)
        self._delete_daily_plans(trip.id)
        self.db.delete(trip)
        self.db.commit()

    def _detach_bookings(self, trip_id: str) -> None:
        # Booking.tripId FK가 일정을 가리키면 삭제가 막힌다(IntegrityError 1451 → 500).
        # 결제한 예약·결제 중인 예약이 있으면 막고, 나머지(취소·만료)는 예약 기록은 남기고 연결만 끊는다.
        # 잠그고 읽어야 complete가 검사와 UPDATE 사이에 확정하지 못한다.
        now = datetime.now()
        rows = (self.db.query(Booking.status, Booking.created_at).filter(Booking.trip_id == trip_id)
                .order_by(Booking.id).with_for_update().all())
        if any(r.status in (BookingStatus.CONFIRMED, BookingStatus.COMPLETED) for r in rows):
            raise HTTPException(status_code=409, detail="결제한 일정은 삭제할 수 없어요.")
        if any(r.status == BookingStatus.PENDING and r.created_at and r.created_at > now - _CHECKOUT_TTL
               for r in rows):
            raise HTTPException(status_code=409, detail="결제가 진행 중이에요. 잠시 뒤 다시 시도해 주세요.")
        if rows:
            # 만료된 PENDING을 그대로 두면 늦게 온 complete가 확정해 버린다 - CANCELLED면 complete가 환불한다
            (self.db.query(Booking)
             .filter(Booking.trip_id == trip_id, Booking.status == BookingStatus.PENDING)
             .update({Booking.status: BookingStatus.CANCELLED, Booking.cancelled_at: now,
                      Booking.cancel_reason: "일정 삭제"}, synchronize_session=False))
            self.db.query(Booking).filter(Booking.trip_id == trip_id).update(
                {Booking.trip_id: None}, synchronize_session=False)

    def _delete_daily_plans(self, trip_id: str) -> None:
        daily_ids = self.db.query(DailyPlan.id).filter(DailyPlan.trip_id == trip_id)
        self.db.query(PlanItem).filter(PlanItem.daily_plan_id.in_(daily_ids)).delete(synchronize_session=False)
        self.db.query(DailyPlan).filter(DailyPlan.trip_id == trip_id).delete(synchronize_session=False)

    def _insert_daily_plans(self, trip: Trip, days: list[PlanDay]) -> None:
        # 날짜별 일정은 조회·통계용으로 DailyPlan / PlanItem 에도 나눠 저장한다 (한 번에 모아 add_all)
        # 각 모델의 relationship() 덕분에 commit 시 Trip → DailyPlan → PlanItem 순서로 INSERT 된다
        daily_plans, plan_items = [], []
        for day in days:
            daily = DailyPlan(id=str(uuid.uuid4()), trip_id=trip.id, region=trip.region,
                              day_number=day.day, theme=(day.theme or "")[:100] or None)  # theme: String(100)
            daily_plans.append(daily)
            for order, item in enumerate(day.items, start=1):
                plan_items.append(PlanItem(id=str(uuid.uuid4()), daily_plan_id=daily.id, region=trip.region,
                                           visit_order=order, start_time=_parse_time(item.time),
                                           memo=f"{item.time} {item.activity}"))
        self.db.add_all(daily_plans)
        self.db.add_all(plan_items)