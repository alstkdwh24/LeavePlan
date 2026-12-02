import {authFetch, getAccessToken, saveTokens} from './auth';

// jest 27(jsdom)에는 fetch·Headers가 없어서 authFetch가 쓰는 만큼만 흉내 낸다
class FakeHeaders {
    private map = new Map<string, string>();

    constructor(init?: Record<string, string>) {
        Object.entries(init ?? {}).forEach(([k, v]) => this.set(k, v));
    }

    set(k: string, v: string) {
        this.map.set(k.toLowerCase(), v);
    }

    get(k: string) {
        return this.map.get(k.toLowerCase()) ?? null;
    }
}

const res = (status: number, body: unknown = {}) => ({status, ok: status < 400, json: async () => body});
const NEW_TOKENS = {access_token: 'new-access', refresh_token: 'new-refresh'};

beforeEach(() => {
    (global as any).Headers = FakeHeaders;
    localStorage.clear();
    saveTokens('old-access', 'old-refresh');
});

test('401이면 재발급 후 새 토큰으로 한 번 다시 보낸다', async () => {
    const fetchMock = jest.fn()
        .mockResolvedValueOnce(res(401))              // 원래 요청
        .mockResolvedValueOnce(res(200, NEW_TOKENS))  // /auth/refresh
        .mockResolvedValueOnce(res(200));             // 다시 보낸 요청
    (global as any).fetch = fetchMock;

    const r = await authFetch('/api/trips');

    expect(r.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][1].headers.get('Authorization')).toBe('Bearer new-access');
    expect(getAccessToken()).toBe('new-access');
});

test('동시에 401을 받아도 재발급은 한 번만 부른다', async () => {
    // 서버는 같은 refresh 토큰이 두 번 오면 재사용으로 보고 세션을 끊기 때문에 한 번이어야 한다
    const fetchMock = jest.fn((url: string) => Promise.resolve(
        url.endsWith('/auth/refresh') ? res(200, NEW_TOKENS)
            : getAccessToken() === 'new-access' ? res(200) : res(401)));
    (global as any).fetch = fetchMock;

    const results = await Promise.all([authFetch('/a'), authFetch('/b')]);

    expect(results.map(r => r.status)).toEqual([200, 200]);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/auth/refresh'))).toHaveLength(1);
});

test('재발급도 실패하면 첫 401을 돌려주고 토큰을 지운다', async () => {
    (global as any).fetch = jest.fn()
        .mockResolvedValueOnce(res(401))   // 원래 요청
        .mockResolvedValueOnce(res(401));  // /auth/refresh 실패

    const r = await authFetch('/api/trips');

    expect(r.status).toBe(401);
    expect(getAccessToken()).toBeNull();
});
