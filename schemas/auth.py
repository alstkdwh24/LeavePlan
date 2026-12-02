from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    # 길이 제한: DB 컬럼 길이(memberId 50, name 50, phone 20)를 넘거나 너무 긴 비밀번호로 해시 비용을 키우는 요청을 막는다
    member_id: str = Field(min_length=4, max_length=50)
    name: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=8, max_length=128)  # 프론트 회원가입도 8자 이상을 요구한다
    phone: str | None = Field(default=None, max_length=20)
    gender: str | None = Field(default=None, max_length=10)
    age: int | None = Field(default=None, ge=0, le=150)

class MemberOut(BaseModel):
    id: str
    member_id: str
    name: str
    role: str
    phone: str | None = None
    gender: str | None = None
    age: int | None = None
    class Config:
        from_attributes = True

class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"

class RefreshRequest(BaseModel):
    refresh_token: str