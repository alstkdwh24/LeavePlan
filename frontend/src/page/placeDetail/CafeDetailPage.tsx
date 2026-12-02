import React from 'react';
import './PlaceDetailPage.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';

interface CafeDetailPageProps {
    onBack?: () => void;
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
}

const MENU_ITEMS = [
    {name: '녹차 아이스크림', price: '6,500원'},
    {name: '티라떼', price: '6,000원'},
];

const CafeDetailPage: React.FC<CafeDetailPageProps> = ({onBack, onLogoClick, onNewChat, onOpenChat, onNavigateMenu}) => {
    return (
        <div className="pd-page">
            <AppSidebar variant="both" onLogoClick={onLogoClick} onNewChat={onNewChat} onOpenChat={onOpenChat} onNavigateMenu={onNavigateMenu}/>

            <div className="pd-content">
                <div className="pd-header-row">
                    <div className="pd-title-group">
                        <button className="pd-back-btn" onClick={onBack} aria-label="뒤로가기">←</button>
                        <h1 className="pd-title">오설록 티뮤지엄 카페</h1>
                    </div>
                    <span className="pd-category-badge">카페</span>
                </div>

                <div className="pd-rating-row">
                    <span className="pd-star">★</span>
                    <span className="pd-rating-value">4.6</span>
                    <span className="pd-review-count">(3,110)</span>
                    <span className="pd-address">제주 서귀포시 안덕면 신화역사로 15</span>
                </div>

                <div className="pd-image-placeholder">[ 대표 이미지 ]</div>

                <div className="pd-info-card">
                    <div className="pd-info-fields">
                        <div className="pd-info-field"><span>운영시간</span><strong>09:00 - 18:00</strong></div>
                        <div className="pd-info-field"><span>주차</span><strong>무료 주차 가능</strong></div>
                    </div>
                    <button className="pd-action-btn">길찾기</button>
                </div>

                <div className="pd-intro-card">
                    <h2>소개</h2>
                    <p>녹차밭 한가운데 자리한 티뮤지엄 카페. 녹차 아이스크림과 티라떼가 대표 메뉴이며, 산책로가 함께 조성되어 있습니다.</p>
                </div>

                <div className="pd-menu-card">
                    <h2>대표 메뉴</h2>
                    {MENU_ITEMS.map(item => (
                        <div className="pd-menu-item" key={item.name}>
                            <span className="pd-menu-name">{item.name}</span>
                            <span className="pd-menu-price">{item.price}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default CafeDetailPage;
