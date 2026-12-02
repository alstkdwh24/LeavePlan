from datetime import date

from pydantic import BaseModel, Field


class RoomChoice(BaseModel):
    stayId: str = Field(max_length=64)
    roomTypeId: str = Field(max_length=64)


class CheckoutRequest(BaseModel):
    # 가격·박수는 받지 않는다 - 서버가 일정(snapshot)의 박수와 RoomType.price로 계산한다
    tripId: str = Field(max_length=64)
    checkIn: date
    guestCount: int = Field(ge=1, le=20)
    rooms: list[RoomChoice] = Field(min_length=1, max_length=10)  # 일정의 숙소 순서대로


class CompleteRequest(BaseModel):
    paymentId: str = Field(min_length=1, max_length=64)
