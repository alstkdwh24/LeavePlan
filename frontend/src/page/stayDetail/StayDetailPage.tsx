import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import './StayDetailPage.css';
import { API_BASE_URL } from '../../config/api';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';

interface Props {
    onBack: () => void;
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
}

interface StayDetail {
    id: string;
    name: string;
    region: string | null;
    address: string | null;
    price: number | null;
    rating: number | null;
    description: string | null;
    image_url: string | null;
}

interface RoomTypeItem {
    id: string;
    room_name: string;
    bed_type: string | null;
    base_capacity: number | null;
    max_capacity: number | null;
    price: number | null;
    stock: number | null;
    description: string | null;
}

// 실데이터에 없는 항목(체크인/아웃 시간, 취소 정책 등) — 아직 DB에 없어 일반적인 문구로 대체
const genericPolicies = ['즉시 예약 가능', '체크인 15:00 · 체크아웃 11:00', '취소 정책: 균형(Balance)'];

const formatPrice = (price: number | null): string =>
    price != null ? `${price.toLocaleString()}원` : '가격 문의';

const StayDetailPage: React.FC<Props> = ({ onBack, onLogoClick, onNewChat, onOpenChat, onNavigateMenu }) => {
    const { id } = useParams<{ id: string }>();
    const [stay, setStay] = useState<StayDetail | null>(null);
    const [rooms, setRooms] = useState<RoomTypeItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        if (!id) return;
        let cancelled = false;
        setLoading(true);
        setError(false);

        Promise.all([
            fetch(`${API_BASE_URL}/listings/stay/${id}`).then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            }),
            fetch(`${API_BASE_URL}/listings/stay/${id}/rooms`).then(res => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json();
            }),
        ])
            .then(([stayData, roomData]: [StayDetail, RoomTypeItem[]]) => {
                if (cancelled) return;
                setStay(stayData);
                setRooms(roomData);
            })
            .catch(() => {
                if (!cancelled) setError(true);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => { cancelled = true; };
    }, [id]);

    // 대표 가격: 가격이 있는 방들 중 최저가 -> 없으면 숙소 자체 price -> 그것도 없으면 "가격 문의"
    const pricedRooms = rooms.filter(r => r.price != null && r.price > 0);
    const representativePrice = pricedRooms.length > 0
        ? Math.min(...(pricedRooms.map(r => r.price as number)))
        : stay?.price ?? null;

    if (loading) {
        return (
            <div className="sdp-bg">
                <AppSidebar variant="both" onLogoClick={onLogoClick} onNewChat={onNewChat} onOpenChat={onOpenChat} onNavigateMenu={onNavigateMenu}/>
                <div className="sdp-content">
                    <div className="sdp-wrap"><p className="sdp-status">불러오는 중...</p></div>
                </div>
            </div>
        );
    }

    if (error || !stay) {
        return (
            <div className="sdp-bg">
                <AppSidebar variant="both" onLogoClick={onLogoClick} onNewChat={onNewChat} onOpenChat={onOpenChat} onNavigateMenu={onNavigateMenu}/>
                <div className="sdp-content">
                    <div className="sdp-wrap">
                        <button className="sdp-back-arrow" onClick={onBack} aria-label="뒤로가기">←</button>
                        <p className="sdp-status sdp-status-error">숙소 정보를 불러오지 못했어요.</p>
                    </div>
                </div>
            </div>
        );
    }

    const addressText = stay.address ?? (stay.region ? `${stay.region} 인근` : '주소 정보 없음');

    return (
        <div className="sdp-bg">
            <AppSidebar variant="both" onLogoClick={onLogoClick} onNewChat={onNewChat} onOpenChat={onOpenChat} onNavigateMenu={onNavigateMenu}/>
            <div className="sdp-content">
            <div className="sdp-wrap">

                {/* ── 헤더 행 ── */}
                <div className="sdp-header-row">
                    <button className="sdp-back-arrow" onClick={onBack} aria-label="뒤로가기">←</button>
                    <h1 className="sdp-title">{stay.name}</h1>
                    <div className="sdp-spacer" />
                    <span className="sdp-badge">단독특가</span>
                </div>

                {/* ── 평점 행 ── */}
                <div className="sdp-rating-row">
                    {stay.rating != null && (
                        <>
                            <span className="sdp-star">★</span>
                            <span className="sdp-rating-value">{stay.rating.toFixed(1)}</span>
                            <span className="sdp-dot">·</span>
                        </>
                    )}
                    <span className="sdp-address">{addressText}</span>
                </div>

                {/* ── 대표 이미지 ── */}
                <div
                    className="sdp-hero"
                    style={stay.image_url ? { backgroundImage: `url(${stay.image_url})` } : undefined}
                >
                    {!stay.image_url && <span className="sdp-hero-placeholder">[ 대표 이미지 ]</span>}
                </div>

                {/* ── 예약 카드 ── */}
                <div className="sdp-booking-card">
                    <div className="sdp-booking-top">
                        <span className="sdp-booking-date">날짜를 선택해주세요</span>
                        <div className="sdp-spacer" />
                        <div className="sdp-price-col">
                            <span className={`sdp-price${representativePrice == null ? ' sdp-price-na' : ''}`}>
                                {formatPrice(representativePrice)}
                            </span>
                        </div>
                    </div>
                    <button className="sdp-book-btn" disabled={representativePrice == null}>
                        {representativePrice == null ? '가격 문의 필요' : '예약하기'}
                    </button>
                </div>

                {/* ── 호스트 카드 ── */}
                <div className="sdp-host-card">
                    <div className="sdp-host-avatar">{stay.name.charAt(0)}</div>
                    <div className="sdp-host-text">
                        <span className="sdp-host-name">이 숙소의 호스트</span>
                        <span className="sdp-host-response">응답 빠름</span>
                    </div>
                </div>

                {/* ── 정책 리스트 ── */}
                <div className="sdp-policy-list">
                    {genericPolicies.map(policy => (
                        <div key={policy} className="sdp-policy-row">
                            <span className="sdp-policy-dot" />
                            <span>{policy}</span>
                        </div>
                    ))}
                </div>
            </div>
            </div>
        </div>
    );
};

export default StayDetailPage;
