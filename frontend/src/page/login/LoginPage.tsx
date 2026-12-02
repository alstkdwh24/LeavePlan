import React, {useEffect, useState} from 'react';
import './LoginPage.css';
import {API_BASE_URL} from '../../config/api';
import {saveTokens} from '../../config/auth';

interface LoginPageProps {
    onSignupClick?: () => void;
    onLoginSuccess?: () => void;   //
}

const MapIllustration: React.FC = () => (
    <div className="login-map-box">
        <svg viewBox="0 0 340 210" xmlns="http://www.w3.org/2000/svg" className="login-map-svg">
            {/* 지도 배경 블록들 */}
            <rect x="30" y="30" width="120" height="24" rx="6" fill="#E8DDD0"/>
            <rect x="30" y="65" width="80" height="16" rx="4" fill="#EDE5DA"/>
            <rect x="200" y="50" width="110" height="40" rx="8" fill="#E8DDD0"/>
            <rect x="50" y="120" width="90" height="30" rx="6" fill="#EDE5DA"/>
            <rect x="180" y="130" width="130" height="50" rx="8" fill="#E8DDD0"/>
            <rect x="100" y="160" width="60" height="20" rx="5" fill="#EDE5DA"/>

            {/* 경로 선 */}
            <polyline
                points="75,145 140,110 210,90 265,70"
                fill="none"
                stroke="#FF6B35"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />

            {/* 핀 1 */}
            <circle cx="75" cy="145" r="10" fill="#FF6B35"/>
            <text x="75" y="149" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="bold">1</text>

            {/* 핀 2 */}
            <circle cx="140" cy="110" r="10" fill="#FF6B35"/>
            <text x="140" y="114" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="bold">2</text>

            {/* 핀 3 */}
            <circle cx="210" cy="90" r="10" fill="#FF6B35"/>
            <text x="210" y="94" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="bold">3</text>

            {/* 핀 4 */}
            <circle cx="265" cy="70" r="10" fill="#FF6B35"/>
            <text x="265" y="74" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="bold">4</text>
        </svg>
    </div>
);

const LoginPage: React.FC<LoginPageProps> = ({onSignupClick, onLoginSuccess}) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [rememberMe, setRememberMe] = useState(false);

    // 구글 로그인 콜백: 서버가 /login#access_token=...&refresh_token=... 으로 보낸다.
    // 토큰을 저장한 뒤 주소창·방문 기록에서 바로 지운다.
    useEffect(() => {
        const params = new URLSearchParams(window.location.hash.slice(1));
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');
        if (!accessToken || !refreshToken) return;
        saveTokens(accessToken, refreshToken);
        window.history.replaceState(null, '', window.location.pathname);
        onLoginSuccess?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();

        try {
            const formBody = new URLSearchParams();
            formBody.append("username", email);   // 백엔드는 "username"이라는 이름으로 받음 (email이 아니라 member_id를 넣어야 함)
            formBody.append("password", password);

            const res = await fetch(`${API_BASE_URL}/auth/login`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded",
                },
                body: formBody,
            });
            if (!res.ok) {
                const err = await res.json();
                throw new Error(err.detail || "로그인 실패");
            }

            const data = await res.json()
            saveTokens(data.access_token, data.refresh_token);
            onLoginSuccess?.()
        } catch (err) {
            alert(err);
        }
    };

    return (
        <div className="login-page">
            <div className="login-content">
                {/* 왼쪽: 히어로 영역 */}
                <div className="login-hero">
                    <h1 className="login-hero-title">
                        여행을 더 쉽게,<br/>
                        LeavePlanner와 함께
                    </h1>
                    <p className="login-hero-sub">
                        AI가 숙소부터 동선까지 하루 코스로 정리해드려요.
                    </p>
                    <MapIllustration/>
                </div>

                {/* 오른쪽: 로그인 카드 */}
                <div className="login-card">
                    <h2 className="login-card-title">다시 만나서 반가워요</h2>
                    <p className="login-card-sub">여행 일정을 이어서 확인하려면 로그인하세요.</p>

                    <form onSubmit={handleLogin} className="login-form">
                        <div className="login-field">
                            <label className="login-label">이메일</label>
                            <input
                                type="email"
                                className="login-input"
                                placeholder="travel@example.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>

                        <div className="login-field">
                            <label className="login-label">비밀번호</label>
                            <input
                                type="password"
                                className="login-input"
                                placeholder="비밀번호를 입력하세요"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                            />
                        </div>

                        <div className="login-options">
                            <label className="login-remember">
                                <input
                                    type="checkbox"
                                    checked={rememberMe}
                                    onChange={(e) => setRememberMe(e.target.checked)}
                                />
                                <span>로그인 상태 유지</span>
                            </label>
                            <button type="button" className="login-forgot">비밀번호 찾기</button>
                        </div>

                        <button type="submit" className="login-btn-primary">로그인</button>
                    </form>

                    <button className="login-btn-google">
                        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg"
                             style={{marginRight: '8px'}}>
                            <path
                                d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
                                fill="#4285F4"/>
                            <path
                                d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
                                fill="#34A853"/>
                            <path
                                d="M3.964 10.707A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.707V4.961H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.039l3.007-2.332z"
                                fill="#FBBC05"/>
                            <path
                                d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.96L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z"
                                fill="#EA4335"/>
                        </svg>
                        Google로 계속하기
                    </button>

                    <p className="login-signup-text">
                        아직 계정이 없나요?{' '}
                        <button type="button" className="login-signup-link" onClick={onSignupClick}>
                            회원가입
                        </button>
                    </p>
                </div>
            </div>
        </div>
    );
};

export default LoginPage;
