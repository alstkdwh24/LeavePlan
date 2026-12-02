import {API_BASE_URL} from './api';

const ACCESS_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';

export const getAccessToken = () => localStorage.getItem(ACCESS_KEY);

// 로그인했을 때만 Authorization 헤더를 붙인다
export const authHeaders = (): Record<string, string> => {
    const token = getAccessToken();
    return token ? {Authorization: `Bearer ${token}`} : {};
};

export const saveTokens = (accessToken: string, refreshToken: string) => {
    localStorage.setItem(ACCESS_KEY, accessToken);
    localStorage.setItem(REFRESH_KEY, refreshToken);
};

export const clearTokens = () => {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
};

// 진행 중인 재발급 - 여러 요청이 동시에 401을 받아도 /auth/refresh는 한 번만 부른다.
// 서버가 refresh 토큰을 회전시키고 같은 토큰을 두 번 쓰면 재사용으로 보고 세션 전체를 끊기 때문이다.
let refreshing: Promise<boolean> | null = null;

const refreshTokens = (): Promise<boolean> => {
    refreshing ??= (async () => {
        const refreshToken = localStorage.getItem(REFRESH_KEY);
        if (!refreshToken) return false;
        try {
            const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({refresh_token: refreshToken}),
            });
            if (!res.ok) {
                clearTokens();
                return false;
            }
            const data: { access_token: string; refresh_token: string } = await res.json();
            saveTokens(data.access_token, data.refresh_token);
            return true;
        } catch {
            return false; // 서버에 못 닿았을 때는 토큰을 지우지 않는다
        }
    })().finally(() => {
        refreshing = null;
    });
    return refreshing;
};

// Authorization 헤더를 붙여 요청하고, 401이면 토큰을 재발급받아 한 번만 다시 보낸다.
// 재발급도 실패하면 첫 401 응답을 그대로 돌려줘 화면별 로그인 처리를 그대로 쓴다.
export const authFetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const send = () => {
        const headers = new Headers(init.headers);
        const token = getAccessToken();
        if (token) headers.set('Authorization', `Bearer ${token}`);
        return fetch(url, {...init, headers});
    };
    const usedToken = getAccessToken();
    const res = await send();
    if (res.status !== 401 || !usedToken) return res;
    // 이 요청이 나간 사이 다른 요청이 이미 재발급했으면 새 토큰으로 바로 다시 보낸다
    const current = getAccessToken();
    if (current && current !== usedToken) return send();
    return await refreshTokens() ? send() : res;
};

// 서버에서도 refresh 토큰(재발급 계열)과 access 토큰을 무효화한 뒤 브라우저 토큰을 지운다.
// 서버 호출이 실패해도 브라우저에서는 로그아웃되게 한다.
export const logout = async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    const headers = {'Content-Type': 'application/json', ...authHeaders()};
    clearTokens();
    if (!refreshToken) return;
    try {
        await fetch(`${API_BASE_URL}/auth/logout`, {
            method: 'POST',
            headers,
            body: JSON.stringify({refresh_token: refreshToken}),
        });
    } catch {
        // 서버에 못 닿아도 브라우저 로그아웃은 끝난 상태
    }
};
