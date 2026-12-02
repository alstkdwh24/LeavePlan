import json
import uuid
from datetime import date, datetime, time, timedelta

from fastapi import HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from config.redis_client import redis_client
from models.booking import Booking
from models.bookingStatus import BookingStatus
from models.payment import Payment
from models.paymentMethod import PaymentMethod
from models.paymentStatus import PaymentStatus
from models.room_type import RoomType
from models.trip import Trip
from schemas.booking import CheckoutRequest
from service import portoneClient

# 결제창을 띄운 뒤 이 시간 안에 결제를 끝내야 한다 - 지나면 PENDING 예약은 재고 계산에서 빠진다
_CHECKOUT_TTL = timedelta(minutes=30)
# 결제 정보를 Redis에 넣을 때 쓰는 키 이름 틀입니다.
_CHECKOUT_KEY = "checkout:{}"
# 0원은 결제할 수 없어서 객실 가격이 0원이면 1박 이 금액으로 결제한다 (프론트 BookingModal과 같은 값)
_MIN_NIGHTLY_PRICE = 1000

# 포트원 간편결제 provider → 우리 결제수단 (지금은 카카오페이만 받는다)
_EASY_PAY_METHOD = {
    "KAKAOPAY": PaymentMethod.KAKAO_PAY,
}


def _payment_method(payment: dict) -> PaymentMethod | None:
    # 받지 않는 결제수단이면 None - complete에서 예약을 풀고 환불한다
    method = payment.get("method") or {}
    if method.get("type") == "PaymentMethodEasyPay":
        return _EASY_PAY_METHOD.get(method.get("provider"))
    return None


class BookingService:
    def __init__(self, db: Session):
        self.db = db

    def checkout(self, member_id: str, req: CheckoutRequest) -> dict:
        # 1단계: 찜한 일정의 숙소마다 PENDING 예약을 만들고, 결제창에 넘길 paymentId·금액을 돌려준다
        # .with_for_update()는 SQLAIchemy에서 조회한 행에 잠금을 거는 옵션입니다.
        trip = (self.db.query(Trip).filter(Trip.id == req.tripId, Trip.member_key == member_id)
                .with_for_update().first())
        if not trip or not trip.snapshot:
            raise HTTPException(status_code=404, detail="일정을 찾을 수가 없어요.")
        if trip.status == "CONFIRMED":
            raise HTTPException(status_code=409, detail="이미 확정된 일정이에요.")

        # 여행 스냅샷에 저장된 숙소 목록에서 id가 있는 숙소만 골라 새 리스트를 만드는 리스트 컴프리헨션
        stays = [s for s in trip.snapshot.get("stays", []) if s.get("id")]
        if not stays:
            raise HTTPException(status_code=400, detail="이 일정에는 예약할 수 있는 숙소가 없어요.")
        if [r.stayId for r in req.rooms] != [s["id"] for s in stays]:
            raise HTTPException(status_code=400, detail="숙소 정보가 일정과 달라요. 화면을 새로고침해 주세요.")
        if req.checkIn < date.today():
            raise HTTPException(status_code=400, detail="체크인 날짜는 오늘 이후로 골라 주세요.")

        now = datetime.now()
        # 결제창을 닫고 다시 시도한 경우 - 이 회원이 전에 만든 PENDING 예약은 일정과 상관없이 취소해서 재고를 돌려놓는다
        # (다른 일정의 PENDING이 같은 객실을 30분 동안 잡아 409가 나는 것을 막는다. 그 결제가 늦게 끝나면 complete가 환불한다)
        (self.db.query(Booking)
         .filter(Booking.member_id == member_id, Booking.status == BookingStatus.PENDING)
         .update({Booking.status: BookingStatus.CANCELLED, Booking.cancelled_at: now,
                  Booking.cancel_reason: "결제 미완료"}, synchronize_session=False))

        # 같은 객실을 동시에 결제하려는 요청은 여기서 줄을 세운다 (교착을 피하려고 id 순서로 잠근다)
        rooms = {r.id: r for r in (self.db.query(RoomType)
                                   .filter(RoomType.id.in_([c.roomTypeId for c in req.rooms]))
                                   .order_by(RoomType.id).with_for_update().all())}

        # 숙소별 체크인/체크아웃 - 일정의 숙소 순서대로 이어서 묵는다
        ranges, check_in = [], req.checkIn
        for choice, stay in zip(req.rooms, stays):
            room = rooms.get(choice.roomTypeId)
            nights = int(stay.get("nights") or 0)
            if not room or room.stay_id != stay["id"] or room.price is None or nights < 1:
                raise HTTPException(status_code=400, detail=f"{stay['name']}의 선택한 객실은 예약할 수 없어요.")
            if room.max_capacity and req.guestCount > room.max_capacity:
                raise HTTPException(status_code=400, detail=f"{room.room_name}은 최대 {room.max_capacity}명까지예요.")
            ranges.append((stay, room, check_in, check_in + timedelta(days=nights), nights))
            check_in += timedelta(days=nights)

        self._check_stock(ranges, now)

        payment_id = f"lp-{uuid.uuid4().hex}"
        bookings = [Booking(id=str(uuid.uuid4()), member_id=member_id, trip_id=trip.id, stay_id=stay["id"],
                            room_type_id=room.id, book_name=stay["name"][:100],
                            check_in=datetime.combine(start, time()), check_out=datetime.combine(end, time()),
                            guest_count=req.guestCount, price=(room.price or _MIN_NIGHTLY_PRICE) * nights,
                            status=BookingStatus.PENDING, created_at=now, portone_payment_id=payment_id)
                    for stay, room, start, end, nights in ranges]
        self.db.add_all(bookings)

        amount = sum(b.price for b in bookings)
        order_name = stays[0]["name"] if len(stays) == 1 else f"{stays[0]['name']} 외 {len(stays) - 1}곳"
        # 결제 완료 때 '어떤 예약을 얼마에' 확정할지는 브라우저가 아니라 여기 저장한 값으로 판단한다
        # Redis 저장이 실패하면 commit 전에 예외가 나서 PENDING 예약도 남지 않는다
        redis_client.set(_CHECKOUT_KEY.format(payment_id), json.dumps({
            "memberId": member_id, "tripId": trip.id, "bookingIds": [b.id for b in bookings],
            "amount": amount, "guestCount": req.guestCount,
            "start": req.checkIn.isoformat(), "end": ranges[-1][3].isoformat(),
        }), ex=int(_CHECKOUT_TTL.total_seconds()))
        self.db.commit()
        return {"paymentId": payment_id, "orderName": order_name[:100], "totalAmount": amount}

    def _check_stock(self, ranges: list, now: datetime) -> None:
        # 객실 종류별로 날짜가 겹치는 예약 수가 재고(stock) 이상이면 막는다 - 겹치는 예약은 한 번에 가져와서 센다
        # (재고는 '하루 기준 방 개수'로 보고, 겹치는 예약 건수로 단순하게 판단한다)
        first, last = ranges[0][2], ranges[-1][3]
        taken = (self.db.query(Booking.room_type_id, Booking.check_in, Booking.check_out)
                 .filter(Booking.room_type_id.in_([r[1].id for r in ranges]),
                         Booking.check_in < datetime.combine(last, time()),
                         Booking.check_out > datetime.combine(first, time()),
                         or_(Booking.status == BookingStatus.CONFIRMED,
                             (Booking.status == BookingStatus.PENDING) & (Booking.created_at > now - _CHECKOUT_TTL)))
                 .all())
        for stay, room, start, end, _ in ranges:
            s, e = datetime.combine(start, time()), datetime.combine(end, time())
            overlapping = sum(1 for t in taken if t.room_type_id == room.id and t.check_in < e and t.check_out > s)
            if overlapping >= (room.stock or 1):
                raise HTTPException(status_code=409, detail=f"{stay['name']}에 그 날짜로 남은 객실이 없어요.")

    def complete(self, member_id: str, payment_id: str) -> dict:
        # 2단계: 포트원에서 결제를 직접 조회해 금액이 맞으면 예약 확정 + 결제 기록 + 일정 확정을 한 트랜잭션으로 처리한다
        key = _CHECKOUT_KEY.format(payment_id)
        raw = redis_client.get(key)
        if not raw:
            return self._already_completed(member_id, payment_id)
        checkout = json.loads(raw)
        if checkout["memberId"] != member_id:
            raise HTTPException(status_code=404, detail="결제 정보를 찾을 수 없어요.")

        payment = portoneClient.get_payment(payment_id)
        if payment.get("status") != "PAID":
            raise HTTPException(status_code=400, detail="결제가 끝나지 않았어요. 다시 시도해 주세요.")

        # 잠금은 checkout·일정 삭제와 같은 Trip -> Booking 순서 (반대로 잡으면 서로 기다리다 교착된다)
        # tripId는 예약이 아니라 Redis 기록에서 읽는다 - 일정이 삭제돼 예약의 tripId가 NULL이 돼도 순서가 같다
        trip = (self.db.query(Trip).filter(Trip.id == checkout["tripId"], Trip.member_key == member_id)
                .with_for_update().first())
        bookings = (self.db.query(Booking).filter(Booking.id.in_(checkout["bookingIds"]))
                    .order_by(Booking.id).with_for_update().all())
        paid = (payment.get("amount") or {}).get("total")
        method = _payment_method(payment)
        problem = None
        if paid != checkout["amount"] or payment.get("currency") != "KRW":
            problem = "결제 금액이 예약 금액과 달라요"
        elif method is None:
            problem = "지원하지 않는 결제수단이에요"
        elif len(bookings) != len(checkout["bookingIds"]) or any(b.status != BookingStatus.PENDING for b in bookings):
            # 같은 결제로 이미 확정됐으면(중복 요청) 그대로 성공을 돌려준다
            if bookings and all(b.status == BookingStatus.CONFIRMED for b in bookings):
                redis_client.delete(key)
                return {"tripId": checkout["tripId"]}
            problem = "결제 시간이 지나 예약이 취소됐어요"
        if problem:
            self._fail(bookings, key, problem)
            refunded = portoneClient.cancel_payment(payment_id, problem)
            raise HTTPException(status_code=409, detail=f"{problem}. " + (
                "결제는 자동으로 취소했어요." if refunded else "결제 취소가 늦어질 수 있어요. 문의해 주세요."))

        now = datetime.now()
        for b in bookings:
            b.status = BookingStatus.CONFIRMED
        self.db.add_all([Payment(id=str(uuid.uuid4()), member_id=member_id, booking_id=b.id, price=b.price,
                                 payment_type=method, status=PaymentStatus.SUCCESS, created_at=now,
                                 portone_payment_id=payment_id) for b in bookings])
        if trip:
            trip.status = "CONFIRMED"
            trip.start_date = date.fromisoformat(checkout["start"])
            trip.end_date = date.fromisoformat(checkout["end"])
            trip.people = checkout["guestCount"]
        self.db.commit()
        redis_client.delete(key)
        return {"tripId": checkout["tripId"]}

    def _fail(self, bookings: list[Booking], key: str, reason: str) -> None:
        now = datetime.now()
        for b in bookings:
            if b.status == BookingStatus.PENDING:
                b.status, b.cancelled_at, b.cancel_reason = BookingStatus.CANCELLED, now, reason[:200]
        self.db.commit()
        redis_client.delete(key)
    # 결제 완료 요청이 또 왔는데, 이미 처리된 결제인가?
    def _already_completed(self, member_id: str, payment_id: str) -> dict:
        # Redis 기록이 없으면 이미 처리됐거나 시간이 지난 결제 - 처리된 결제면 그 일정을 돌려준다
        row = (self.db.query(Booking.trip_id).join(Payment, Payment.booking_id == Booking.id)
               .filter(Payment.portone_payment_id == payment_id, Payment.member_id == member_id,
                       Payment.status == PaymentStatus.SUCCESS)
               .first())
        if row:
            return {"tripId": row.trip_id}

        # 결제창에서 30분을 넘겨 결제한 경우 - 예약은 이미 풀렸으니 내 결제가 맞으면 돈을 돌려준다
        # 내 결제인지는 checkout 때 예약에 저장한 paymentId로 본다 (일정이 삭제돼 tripId가 NULL이 돼도 남는다)
        mine = (self.db.query(Booking.id)
                .filter(Booking.portone_payment_id == payment_id, Booking.member_id == member_id)
                .first())
        payment = portoneClient.get_payment(payment_id)
        if not mine:
            # 컬럼을 넣기 전에 만든 예약 - 예전처럼 customData의 tripId(프론트가 결제창을 열 때 넣는다)로 본다
            try:
                trip_id = json.loads(payment.get("customData") or "{}").get("tripId")
            except (ValueError, AttributeError):
                trip_id = None
            mine = trip_id and self.db.query(Trip.id).filter(Trip.id == trip_id, Trip.member_key == member_id).first()
        if payment.get("status") == "PAID" and mine:
            refunded = portoneClient.cancel_payment(payment_id, "결제 시간 초과")
            raise HTTPException(status_code=409, detail="결제 시간이 지나 예약이 취소됐어요. " + (
                "결제는 자동으로 취소했어요." if refunded else "결제 취소가 늦어질 수 있어요. 문의해 주세요."))
        raise HTTPException(status_code=404, detail="결제 정보를 찾을 수 없어요. 처음부터 다시 시도해 주세요.")
