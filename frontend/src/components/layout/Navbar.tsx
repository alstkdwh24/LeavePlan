import React, {useEffect, useRef, useState} from 'react';
import './Navbar.css';

interface NavbarProps {
    onLoginClick?: () => void;
    onLogoClick?: () => void;
    onJoinClick?: () => void;
    onMyPageClick?: () => void;
    onSupportClick?: () => void;
    onWishlistClick?: () => void;
    onAiScheduleClick?: () => void;
    onConfirmedScheduleClick?: () => void;
    onStayCategoryClick?: () => void;
    onCafeCategoryClick?: () => void;
    onTransportCategoryClick?: () => void;
    onTouristSpotCategoryClick?: () => void;
    onTravelProductsClick?: () => void;
    onLogout?: () => void;
    isLoggedIn?: boolean;
}

const ProfileIcon: React.FC = () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8"/>
        <path
            d="M4.5 19.5c1.4-3.4 4.4-5.5 7.5-5.5s6.1 2.1 7.5 5.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
        />
    </svg>
);

const Navbar: React.FC<NavbarProps> = ({onLoginClick, onLogoClick, onJoinClick,onMyPageClick, onSupportClick, onWishlistClick, onAiScheduleClick, onConfirmedScheduleClick, onStayCategoryClick, onCafeCategoryClick, onTransportCategoryClick, onTouristSpotCategoryClick, onTravelProductsClick, onLogout, isLoggedIn}) => {
    const [active, setActive] = useState('AI 일정');
    const [menuOpen, setMenuOpen] = useState(false);
    const profileRef = useRef<HTMLDivElement | null>(null);
    const links = ['숙소', 'AI 일정', '교통', '관광지', '카페'];
    const linkHandlers: Record<string, (() => void) | undefined> = {
        '숙소': onStayCategoryClick,
        'AI 일정': onLogoClick,
        '교통': onTransportCategoryClick,
        '관광지': onTouristSpotCategoryClick,
        '카페': onCafeCategoryClick,
    };

    const toggleMenu = () => setMenuOpen(prev => !prev);
    const goMyPage = () => { setMenuOpen(false); onMyPageClick?.(); };
    const goSupport = () => { setMenuOpen(false); onSupportClick?.(); };
    const goWishlist = () => { setMenuOpen(false); onWishlistClick?.(); };
    const goAiSchedule = () => { setMenuOpen(false); onAiScheduleClick?.(); };
    const goConfirmedSchedule = () => { setMenuOpen(false); onConfirmedScheduleClick?.(); };
    const goTravelProducts = () => { setMenuOpen(false); onTravelProductsClick?.(); };
    const handleLogout = () => { setMenuOpen(false); onLogout?.(); };

    useEffect(() => {
        if (!menuOpen) return;
        const handleClickOutside = (e: MouseEvent) => {
            if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [menuOpen]);

    return (
        <nav className="navbar">
            <div className="nav-inner">
                <div className="nav-logo" onClick={onLogoClick}>
                    <span className="logo-leave">Leave</span><span className="logo-plan">Planner</span>
                </div>
                <div className="nav-links">
                    {links.map(l => (
                        <div key={l} className="nav-link-wrap">
                            <button
                                className={`nav-link ${active === l ? 'active' : ''}`}
                                onClick={() => { setActive(l); linkHandlers[l]?.(); }}
                            >{l}</button>
                            {active === l && <div className="nav-center-dot"/>}
                        </div>
                    ))}
                </div>
                <div className="nav-right">
                    {isLoggedIn ? (
                        <div className="nav-profile-wrap" ref={profileRef}>
                            <button className="nav-profile-btn" onClick={toggleMenu}>
                                <ProfileIcon/>
                            </button>
                            {menuOpen && (
                                <div className="nav-profile-dropdown">
                                    <div className="nav-profile-item active" onClick={goMyPage}>계정 정보 수정</div>
                                    <div className="nav-profile-item" onClick={goWishlist}>찜한 목록 (숙소·카페 등)</div>
                                    <div className="nav-profile-item" onClick={goAiSchedule}>AI 추천 일정</div>
                                    <div className="nav-profile-item" onClick={goConfirmedSchedule}>확정 일정</div>
                                    <div className="nav-profile-item" onClick={goTravelProducts}>여행 상품</div>
                                    <div className="nav-profile-item" onClick={goSupport}>고객센터</div>
                                    <div className="nav-profile-item nav-profile-logout" onClick={handleLogout}>로그아웃</div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            <button className="btn-login" onClick={onLoginClick}>로그인</button>
                            <button className="btn-signup" onClick={onJoinClick}>회원가입</button>
                        </>
                    )}
                    {/* 모바일 아이콘 */}
                    <button className="nav-icon-btn">🔍</button>
                    {!isLoggedIn && <button className="nav-icon-btn">👤</button>}
                </div>
            </div>
        </nav>
    );
};

export default Navbar;
