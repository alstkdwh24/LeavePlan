import React, {useEffect, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import './WishlistPage.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';
import AppBottomNav from '../../components/layout/AppBottomNav';
import {API_BASE_URL} from '../../config/api';
import {authFetch, getAccessToken} from '../../config/auth';
import {SavedTripSummary} from '../../types/travelPlan';

interface WishlistPageProps {
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
}

// 찜한 일정 목록 - 상세는 /trip/confirm/:tripId (TripConfirmPage)에서 보고 확정한다
const WishlistPage: React.FC<WishlistPageProps> = ({onLogoClick, onNewChat, onOpenChat, onNavigateMenu}) => {
    const navigate = useNavigate();
    const [trips, setTrips] = useState<SavedTripSummary[]>([]);
    const [status, setStatus] = useState<'login' | 'loading' | 'done' | 'error'>(
        () => getAccessToken() ? 'loading' : 'login');

    // 확정 일정 화면에서 '♡ 찜하기'로 저장한 일정 (POST /api/trips, status=WISHLIST)
    useEffect(() => {
        if (!getAccessToken()) return;
        authFetch(`${API_BASE_URL}/api/trips?status=WISHLIST`)
            .then(res => res.ok ? res.json() : Promise.reject(res))
            .then((list: SavedTripSummary[]) => {
                setTrips(list);
                setStatus('done');
            })
            .catch(() => setStatus('error'));
    }, []);

    return (
        <div className="wl-page">
            <AppSidebar
                variant="both"
                activeMenu="wishlist"
                onLogoClick={onLogoClick}
                onNewChat={onNewChat}
                onOpenChat={onOpenChat}
                onNavigateMenu={onNavigateMenu}
            />

            <div className="wl-main">
                <div className="wl-list-header">
                    <h1>찜한 여행 일정</h1>
                    {status === 'done' && <span className="wl-count">{trips.length}개</span>}
                </div>
                {status === 'login' && <div className="wl-empty">로그인하면 찜한 일정이 보여요</div>}
                {status === 'loading' && <div className="wl-empty">불러오는 중...</div>}
                {status === 'error' && <div className="wl-empty">찜한 일정을 불러오지 못했어요</div>}
                {status === 'done' && trips.length === 0 && (
                    <div className="wl-empty">아직 찜한 일정이 없어요. AI 채팅에서 일정을 만들고 ♡ 찜하기를 눌러 보세요.</div>
                )}
                {trips.length > 0 && (
                    <div className="wl-grid">
                        {trips.map(trip => (
                            <div className="wl-card" key={trip.id}>
                                <div className="wl-card-photo">
                                    <span className="wl-heart">♥</span>
                                </div>
                                <div className="wl-card-info">
                                    <div className="wl-card-title">{trip.title || '제목 없는 일정'}</div>
                                    <div className="wl-card-meta">
                                        {[trip.destination, trip.duration].filter(Boolean).join(' · ')}
                                    </div>
                                    <button className="wl-detail-btn" onClick={() => navigate(`/trip/confirm/${trip.id}`)}>
                                        상세보기
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <AppBottomNav active="wishlist" onNavigate={key => onNavigateMenu?.(key)}/>
        </div>
    );
};

export default WishlistPage;
