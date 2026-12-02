# 배포 전 최소 확인: 앱이 뜨고(import·라우터 등록), DB 테이블이 만들어져 목록 API가 응답하는지 본다.
# 기능 테스트가 아니라 "이미지로 만들어 올려도 되는 상태인가"를 CI에서 걸러내는 용도다.


def test_openapi_lists_main_routes(client):
    res = client.get("/openapi.json")

    assert res.status_code == 200
    paths = res.json()["paths"]
    assert "/listings/stay" in paths


def test_docs_page_for_container_healthcheck(client):
    # deploy/docker-compose.yml의 healthcheck가 /docs를 부른다
    assert client.get("/docs").status_code == 200


def test_listing_query_reaches_db(client):
    # 빈 DB여도 create_all로 테이블이 생겼으면 200과 빈 목록이 온다. DB 접속·스키마가 틀리면 500
    res = client.get("/listings/stay")

    assert res.status_code == 200
    assert isinstance(res.json(), list)
