import React from 'react';
import './PlaceDetailPage.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';

interface TouristSpotDetailPageProps {
    onBack?: () => void;
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
}

const TAGS = ['비양도 전망', '얕은 수심', '일몰 명소'];

const TouristSpotDetailPage: React.FC<TouristSpotDetailPageProps> = ({onBack, onLogoClick, onNewChat, onOpenChat, onNavigateMenu}) => {
    return (
        <div className="pd-page">
            <AppSidebar variant="both" onLogoClick={onLogoClick} onNewChat={onNewChat} onOpenChat={onOpenChat} onNavigateMenu={onNavigateMenu}/>

            <div className="pd-content">
                <div className="pd-header-row">
                    <div className="pd-title-group">
                        <button className="pd-back-btn" onClick={onBack} aria-label="뒤로가기">←</button>
                        <h1 className="pd-title">협재해수욕장</h1>
                    </div>
                    <span className="pd-category-badge">관광지</span>
                </div>

                <div className="pd-rating-row">
                    <span className="pd-star">★</span>
                    <span className="pd-rating-value">4.7</span>
                    <span className="pd-review-count">(5,820)</span>
                    <span className="pd-address">제주 제주시 한림읍 협재리</span>
                </div>

                <div className="pd-image-placeholder">[ 대표 이미지 ]</div>

                <div className="pd-info-card">
                    <div className="pd-info-fields">
                        <div className="pd-info-field"><span>운영시간</span><strong>24시간 개방</strong></div>
                        <div className="pd-info-field"><span>입장료</span><strong>무료</strong></div>
                    </div>
                    <button className="pd-action-btn">길찾기</button>
                </div>

                <div className="pd-intro-card">
                    <h2>소개</h2>
                    <p>에메랄드빛 얕은 바다와 백사장, 비양도 전망이 어우러진 제주 대표 해변. 여름 물놀이와 사계절 산책에 모두 좋습니다.</p>
                </div>

                <div className="pd-tags-card">
                    <div className="pd-tags-row">
                        {TAGS.map(tag => <span className="pd-tag" key={tag}>{tag}</span>)}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default TouristSpotDetailPage;
