import React, {useEffect, useState} from 'react';
import {BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate} from 'react-router-dom';
import './App.css';
import Navbar from './components/layout/Navbar';
import MapSchedulePage from './page/map/MapSchedulePage';
import SignupPage from './page/signup/SignupPage';
import LoginPage from './page/login/LoginPage';
import WishlistPage from "./page/wishlist/WishlistPage";
import AiSchedulePage from "./page/aiPlanner/AiSchedulePage";
import ConfirmedSchedulePage from "./page/confirmSchedule/ConfirmedSchedulePage";
import StayDetailPage from "./page/stayDetail/StayDetailPage";
import {AppMenuKey} from "./components/layout/AppSidebar";
import MyPageDashboard from "./page/myPage/MyPageDashboard";
import CafeDetailPage from "./page/placeDetail/CafeDetailPage";
import TouristSpotDetailPage from "./page/placeDetail/TouristSpotDetailPage";
import AppSettingsPage from "./page/setting/AppSettingsPage";
import EditProfilePage from "./page/myPage/EditProfilePage";
import TripResultPage from "./page/tripResult/TripResultPage";
import TripConfirmPage from "./page/tripResult/TripConfirmPage";
import {API_BASE_URL} from "./config/api";
import {authFetch, clearTokens, getAccessToken, logout} from "./config/auth";

// Figma 리디자인이 적용된 페이지들의 새 사이드바(AppSidebar) 메뉴 키 → URL 경로 매핑
const APP_MENU_PATHS: Record<AppMenuKey, string | null> = {
    myPage: '/mypage',
    confirmedSchedule: '/confirmed-schedule',
    wishlist: '/wishlist',
    appSettings: '/settings',
};

// 로그인이 필요한 화면 - 토큰이 없으면 바로 로그인 화면으로 보내고, 로그인하면 원래 화면으로 돌아온다
function RequireAuth({children}: {children: React.ReactElement}) {
    const location = useLocation();
    if (getAccessToken()) return children;
    return <Navigate to="/login" replace state={{from: location.pathname + location.search}}/>;
}

function AppRoutes() {
    const navigate = useNavigate();
    const location = useLocation();
    const [isLoggedIn, setIsLoggedIn] = useState(!!getAccessToken());

    // 저장된 토큰이 실제로 유효한지 서버에 확인 (만료 / 무효 토큰이면 정리)
    // 처음 한 번만 확인한다 - 의존성 배열이 없으면 렌더링될 때마다 /auth/me 를 다시 부른다
    useEffect(() => {
        if (!getAccessToken()) return;
        authFetch(`${API_BASE_URL}/auth/me`)
            .then(res => {
                if (res.status === 401) {
                    clearTokens();
                    setIsLoggedIn(false);
                }
            }).catch(() => {
        }); // 서버 연결 실패시에는 상태 유지
    }, []);
    const handleLogout = async () => {
        await logout();
        setIsLoggedIn(false);
        navigate('/');
    };

    const navbar = (
        <Navbar onLoginClick={() => navigate('/login')} onLogoClick={() => navigate('/')}
                onJoinClick={() => navigate('/signup')} onMyPageClick={() => navigate('/mypage')}
                onSupportClick={() => navigate('/')}
                onWishlistClick={() => navigate('/wishlist')}
                onAiScheduleClick={() => navigate('/')}
                onConfirmedScheduleClick={() => navigate('/confirmed-schedule')}
                onStayCategoryClick={() => navigate('/map')}
                onCafeCategoryClick={() => navigate('/map')}
                onTransportCategoryClick={() => navigate('/map')}
                onTouristSpotCategoryClick={() => navigate('/map')}
                onTravelProductsClick={() => navigate('/map')}
                isLoggedIn={isLoggedIn} onLogout={handleLogout}/>
    );

    const appPageNavProps = {
        onLogoClick: () => navigate('/'),
        onNewChat: () => navigate('/'),
        // 다른 페이지 사이드바에서 대화를 누르면 채팅 화면으로 가서 그 대화를 연다
        onOpenChat: (conversationId: string) => navigate('/', {state: {conversationId}}),
        onNavigateMenu: (key: AppMenuKey) => {
            const path = APP_MENU_PATHS[key];
            if (path) navigate(path);
        },
    };

    return (
        <div className="app">
            <Routes>
                <Route path="/map" element={
                    <>
                        {navbar}
                        {/* MapSchedulePage의 일정은 아직 실제 숙소 id를 갖고 있지 않은 데모 목업이라,
                            숙소 클릭 시 실제 데이터가 있는 숙소 상세 페이지(데모 id)로 보낸다. */}
                        <MapSchedulePage onBack={() => navigate('/')} onStayClick={() => navigate('/stay/1')}/>
                    </>
                }/>
                <Route path="/stay/:id" element={
                    <StayDetailPage onBack={() => navigate('/map')} {...appPageNavProps} />
                }/>
                <Route path="/cafe/:id" element={
                    <CafeDetailPage onBack={() => navigate('/map')} {...appPageNavProps} />
                }/>
                <Route path="/spot/:id" element={
                    <TouristSpotDetailPage onBack={() => navigate('/map')} {...appPageNavProps} />
                }/>
                <Route path="/login" element={
                    <>
                        {navbar}
                        <LoginPage
                            onSignupClick={() => navigate('/signup')}
                            onLoginSuccess={() => {
                                setIsLoggedIn(true);
                                // RequireAuth가 보낸 경우 원래 가려던 화면으로 (앱 안의 경로만 받는다)
                                const from = (location.state as {from?: unknown} | null)?.from;
                                navigate(typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/',
                                    {replace: true});
                            }}
                        />
                    </>
                }/>
                <Route path="/signup" element={
                    <>
                        {navbar}
                        <SignupPage onLoginClick={() => navigate('/login')}/>
                    </>
                }/>
                <Route path="/mypage" element={<RequireAuth>
                    <MyPageDashboard {...appPageNavProps} onEditProfile={() => navigate('/mypage/edit')}/>
                </RequireAuth>}/>
                <Route path="/mypage/edit" element={<RequireAuth>
                    <EditProfilePage {...appPageNavProps} onBack={() => navigate('/mypage')}/>
                </RequireAuth>}/>
                <Route path="/wishlist" element={<RequireAuth><WishlistPage {...appPageNavProps} /></RequireAuth>}/>
                <Route path="/confirmed-schedule" element={<RequireAuth>
                    <ConfirmedSchedulePage {...appPageNavProps} onBack={() => navigate('/mypage')}/>
                </RequireAuth>}/>
                <Route path="/settings" element={<AppSettingsPage {...appPageNavProps} />}/>
                {/* 채팅의 AI 답변을 누르면 → 후보를 골라 수정(추천 결과) → 확정 일정 */}
                <Route path="/trip/result" element={<TripResultPage/>}/>
                <Route path="/trip/confirm" element={<TripConfirmPage/>}/>
                <Route path="/" element={
                    <AiSchedulePage
                        isLoggedIn={isLoggedIn}
                        onLoginClick={() => navigate('/login')}
                        onSignupClick={() => navigate('/signup')}
                        onLogoClick={() => navigate('/')}
                        onMyPageClick={() => navigate('/mypage')}
                        onLogout={handleLogout}
                        onNavigateMenu={appPageNavProps.onNavigateMenu}
                    />
                }/>
                <Route path="*" element={<Navigate to="/" replace/>}/>
                <Route path="/trip/confirm/:tripId" element={<RequireAuth><TripConfirmPage/></RequireAuth>}/>
            </Routes>
        </div>
    );
}

function App() {
    return (
        <BrowserRouter>
            <AppRoutes/>
        </BrowserRouter>
    );
}

export default App;
