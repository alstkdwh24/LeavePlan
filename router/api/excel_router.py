from fastapi import APIRouter, Depends

from router.api.authRouter import require_admin
from service.generalRestaurantExcelService import import_excel

# DB에 대량으로 쓰는 임포트라 ADMIN 회원만 호출할 수 있게 막는다
router = APIRouter(prefix="/excel", tags=["excel"], dependencies=[Depends(require_admin)])


@router.post("/import")
def import_excel_endpoint():
    count = import_excel()
    return {"message": f"{count}건 저장 완료"}
