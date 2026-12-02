import React, {useEffect, useState} from 'react';
import './MyPageDashboard.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';
import {API_BASE_URL} from '../../config/api';
import {authFetch, getAccessToken} from '../../config/auth';

interface MyPageDashboardProps {
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
    onEditProfile?: () => void;
}

interface MemberOut {
    id: string;
    member_id: string;
    name: string;
    role: string;
    phone: string | null;
    gender: string | null;
    age: number | null;
}

const RECENT_CHATS = [
    {id: 'jeju', title: '제주 3박 4일 오션뷰 여행', date: '9/18', preview: '오션뷰 숙소와 카페 투어로 짜봤어요 👋'},
    {id: 'busan', title: '부산 주말 당일치기', date: '9/12', preview: '해운대 근처 카페 3곳 추천해드릴게요'},
    {id: 'gangneung', title: '강릉 카페 투어 일정', date: '9/05', preview: '바다 보이는 로스터리 카페 위주로 구성했어요'},
    {id: 'yeosu', title: '여수 밤바다 숙소 추천', date: '8/29', preview: '오션뷰 숙소 2곳 비교해드렸어요'},
];



const WISHLIST_TRIPS = [
    {title: '당일치기 · 제주 여행일정', desc: '오션뷰 · 루프탑 오션뷰 · 자연 트레킹 · 비행기 · 렌터카'},
    {title: '부산 주말 당일치기', desc: '해운대 카페 · 시장 투어 · 대중교통'},
];

const MENU_ITEMS: {key: AppMenuKey; label: string}[] = [
    {key: 'myPage', label: '마이페이지'},
    {key: 'confirmedSchedule', label: '확정된 여행일정'},
    {key: 'wishlist', label: '찜한 여행 일정'},
    {key: 'appSettings', label: '앱 설정'},
];

const MyPageDashboard: React.FC<MyPageDashboardProps> = ({onLogoClick, onNewChat, onOpenChat, onNavigateMenu, onEditProfile}) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [menuOpen, setMenuOpen] = useState(false);

    useEffect(() => {
        if (!getAccessToken()) return;
        authFetch(`${API_BASE_URL}/auth/me`)
            .then(res => res.ok ? res.json() : null)
            .then((member: MemberOut | null) => {
                if (!member) return;
                setName(member.name);
                setEmail(member.member_id);
            })
            .catch(() => {});
    }, []);

    const profileCard = (
        <div className="mp2-profile-card">
            <div className="mp2-profile-left">
                <div className="mp2-avatar">{name ? name.charAt(0) : ''}</div>
                <div className="mp2-profile-names">
                    <span className="mp2-profile-name">{name || '내 정보'}</span>
                    <span className="mp2-profile-email">{email || ''}</span>
                </div>
            </div>
            <button className="mp2-edit-btn" onClick={onEditProfile}>프로필 수정</button>
        </div>
    );

    const confirmedSection = (
        <>
            <h2 className="mp2-section-title">확정된 여행일정</h2>
            <div className="mp2-trip-card">
                <div className="mp2-trip-top">
                    <span className="mp2-ai-tag"><span className="mp2-ai-dot"/>AI 추천</span>
                    <span className="mp2-pill mp2-pill-orange">확정됨</span>
                </div>
                <div className="mp2-trip-title">제주 오션뷰 3박 4일</div>
                <div className="mp2-trip-desc">숙소 2곳 · 카페투어 · DAY 1~3 일정</div>
                <button className="mp2-trip-btn mp2-trip-btn-outline" onClick={() => onNavigateMenu?.('confirmedSchedule')}>일정 수정하기</button>
            </div>
        </>
    );

    const wishlistSection = (
        <>
            <h2 className="mp2-section-title">찜한 여행 일정</h2>
            {WISHLIST_TRIPS.map(trip => (
                <div className="mp2-trip-card" key={trip.title}>
                    <div className="mp2-trip-top">
                        <span className="mp2-ai-tag"><span className="mp2-ai-dot"/>AI 추천</span>
                        <span className="mp2-pill mp2-pill-grey">찜함</span>
                    </div>
                    <div className="mp2-trip-title">{trip.title}</div>
                    <div className="mp2-trip-desc">{trip.desc}</div>
                    <button className="mp2-trip-btn mp2-trip-btn-solid" onClick={() => onNavigateMenu?.('wishlist')}>일정 확정하기</button>
                </div>
            ))}
        </>
    );

    const chatSection = (
        <>
            <h2 className="mp2-section-title">최근 대화 기록</h2>
            <div className="mp2-chat-list">
                {RECENT_CHATS.map(chat => (
                    <button className="mp2-chat-row" key={chat.id} onClick={() => onOpenChat?.(chat.id)}>
                        <div className="mp2-chat-top">
                            <span className="mp2-chat-title">{chat.title}</span>
                            <span className="mp2-chat-date">{chat.date}</span>
                        </div>
                        <div className="mp2-chat-preview">{chat.preview}</div>
                    </button>
                ))}
            </div>
        </>
    );

    return (
        <div className="mp2-page">
            <AppSidebar
                variant="both"
                activeMenu="myPage"
                onLogoClick={onLogoClick}
                onNewChat={onNewChat}
                onOpenChat={onOpenChat}
                onNavigateMenu={onNavigateMenu}
            />

            <div className="mp2-main">
                <div className="mp2-topbar-mobile">
                    <h1>마이페이지</h1>
                    <button className="mp2-hamburger" onClick={() => setMenuOpen(o => !o)} aria-label="메뉴">
                        <span/><span/><span/>
                    </button>
                    {menuOpen && (
                        <div className="mp2-mobile-menu">
                            {MENU_ITEMS.map(item => (
                                <button key={item.key} className="mp2-mobile-menu-item" onClick={() => {setMenuOpen(false); onNavigateMenu?.(item.key);}}>
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="mp2-header-desktop">
                    <h1>마이페이지</h1>
                </div>

                {profileCard}

                <div className="mp2-columns">
                    <div className="mp2-col-left">
                        {confirmedSection}
                        {wishlistSection}
                        {chatSection}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default MyPageDashboard;
