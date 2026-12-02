import React, {useEffect, useState} from 'react';
import './EditProfilePage.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';
import {API_BASE_URL} from '../../config/api';
import {authFetch, getAccessToken} from '../../config/auth';

interface EditProfilePageProps {
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
    onBack?: () => void;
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

const EditProfilePage: React.FC<EditProfilePageProps> = ({onLogoClick, onNewChat, onOpenChat, onNavigateMenu, onBack}) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');

    useEffect(() => {
        if (!getAccessToken()) return;
        authFetch(`${API_BASE_URL}/auth/me`)
            .then(res => res.ok ? res.json() : null)
            .then((member: MemberOut | null) => {
                if (!member) return;
                setName(member.name);
                setEmail(member.member_id);
                setPhone(member.phone ?? '');
            })
            .catch(() => {});
    }, []);

    return (
        <div className="ep-page">
            <AppSidebar
                variant="both"
                activeMenu="myPage"
                onLogoClick={onLogoClick}
                onNewChat={onNewChat}
                onOpenChat={onOpenChat}
                onNavigateMenu={onNavigateMenu}
            />

            <div className="ep-main">
                <div className="ep-topbar-mobile">
                    <button className="ep-back-arrow" onClick={onBack} aria-label="뒤로가기">‹</button>
                    <h1>프로필 수정</h1>
                    <button className="ep-done-link" onClick={onBack}>완료</button>
                </div>

                <div className="ep-header-desktop">
                    <h1>프로필 수정</h1>
                    <button className="ep-done-btn" onClick={onBack}>완료</button>
                </div>

                <div className="ep-avatar-section">
                    <div className="ep-avatar-wrap">
                        <div className="ep-avatar-circle">{name ? name.charAt(0) : ''}</div>
                        <button className="ep-avatar-edit" aria-label="프로필 사진 변경">✎</button>
                    </div>
                    <span className="ep-avatar-label">프로필 사진 변경</span>
                </div>

                <section className="ep-section">
                    <h2>기본 정보</h2>
                    <div className="ep-card">
                        <div className="ep-row">
                            <span className="ep-row-label">이름</span>
                            <span className="ep-value">{name || '이서연'}</span>
                        </div>
                        <div className="ep-row">
                            <span className="ep-row-label">이메일</span>
                            <span className="ep-value">{email || 'seoyeon.travel@gmail.com'}</span>
                        </div>
                        <div className="ep-row">
                            <span className="ep-row-label">휴대폰</span>
                            <span className="ep-value">{phone || '010-1234-5678'}</span>
                        </div>
                    </div>
                </section>

                <section className="ep-section">
                    <h2>여행 선호도</h2>
                    <div className="ep-card">
                        <button className="ep-link-row">
                            <span>동행 유형</span>
                            <span className="ep-link-value">가족 여행 <span className="ep-chevron">›</span></span>
                        </button>
                    </div>

                    <div className="ep-card">
                        <button className="ep-link-row ep-danger">계정 삭제</button>
                    </div>
                </section>
            </div>
        </div>
    );
};

export default EditProfilePage;
