from typing import Literal

from pydantic import BaseModel, Field

from schemas.travelPlan import PlanCafe, PlanDay, PlanSpot, PlanTransport, StaySelection

TripStatus = Literal["CONFIRMED", "WISHLIST"]


class SaveTripRequest(BaseModel):
    # 길이 제한: Trip.title(100)·Trip.region(20) 컬럼 길이, snapshot(JSON)이 지나치게 커지는 것 방지
    title: str = Field(min_length=1, max_length=100)          # "제주 오션뷰 2박3일"
    destination: str = Field(min_length=1, max_length=20)     # "제주"
    duration: str = Field(max_length=20)                      # "2박3일"
    stays: list[StaySelection] = Field(max_length=10)         # name, tag, price, nights
    transport: PlanTransport | None = None  # 프론트에서 null일 수 있어서 Optional
    cafes: list[PlanCafe] = Field(max_length=20)
    spots: list[PlanSpot] = Field(max_length=20)
    days: list[PlanDay] = Field(min_length=1, max_length=31)
    status : TripStatus = "CONFIRMED"


class UpdateTripRequest(BaseModel):
    title : str | None = Field(default=None, min_length=1, max_length=100)
    days: list[PlanDay] | None = Field(default = None, min_length=1, max_length=31)