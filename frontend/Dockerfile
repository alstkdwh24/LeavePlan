# LeavePlanner 프론트(React, CRA) 이미지: 빌드한 정적 파일을 nginx로 내보낸다.
# 빌드 단계는 정적 파일이라 CPU 구조와 무관하므로 빌드하는 기계의 플랫폼에서 돌린다(arm64 이미지를 x86 CI에서 만들 때 에뮬레이션하지 않는다)
# 로컬(Node 24·npm 11)과 같은 버전이어야 package-lock.json 그대로 npm ci가 된다(npm 10은 lock이 맞지 않는다고 거부)
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# REACT_APP_* 값은 빌드할 때 JS에 박힌다. API는 같은 도메인의 /backend로 부른다(공유 proxy가 백엔드로 넘긴다)
ARG REACT_APP_PYTHON_BACKEND=/backend
ARG REACT_APP_PORTONE_STORE_ID=
ARG REACT_APP_PORTONE_CHANNEL_KEY=
ENV REACT_APP_PYTHON_BACKEND=$REACT_APP_PYTHON_BACKEND \
    REACT_APP_PORTONE_STORE_ID=$REACT_APP_PORTONE_STORE_ID \
    REACT_APP_PORTONE_CHANNEL_KEY=$REACT_APP_PORTONE_CHANNEL_KEY \
    GENERATE_SOURCEMAP=false
RUN npm run build

# 실행 단계: root가 아닌 nginx(8080)로 정적 파일만 내보낸다. RUN이 없어 arm64 이미지도 에뮬레이션 없이 만들어진다
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/build /usr/share/nginx/html
EXPOSE 8080
