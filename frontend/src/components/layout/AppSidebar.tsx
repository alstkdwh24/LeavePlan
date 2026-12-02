import React, {useEffect, useState} from 'react';
import './AppSidebar.css';
import {API_BASE_URL} from '../../config/api';
import {authFetch, clearTokens, getAccessToken} from '../../config/auth';

export type AppMenuKey = 'myPage' | 'confirmedSchedule' | 'wishlist' |  'appSettings';

export interface AppSidebarProps {
    variant: 'chat' | 'menu' | 'both';
    activeMenu?: AppMenuKey;
    activeConversationId?: string | null; // 지금 열린 대화 - 목록에서 강조
    conversationsVersion?: number;        // 값이 바뀌면 대화 목록을 다시 불러온다 (새 대화가 생겼을 때)
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string, title?: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
    onLogout?: () => void;
}

// 백엔드 GET /api/conversations 응답 (service/conversationService.py)
export interface ConversationSummary {
    id: string;
    title: string | null;
    updatedAt: string;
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

const MENU_ITEMS: {key: AppMenuKey; label: string}[] = [
    {key: 'myPage', label: '마이페이지'},
    {key: 'confirmedSchedule', label: '확정된 여행일정'},
    {key: 'wishlist', label: '찜한 여행 일정'},
    {key: 'appSettings', label: '앱 설정'},
];

const AppSidebar: React.FC<AppSidebarProps> = ({
                                                   variant, activeMenu, activeConversationId, conversationsVersion,
                                                   onLogoClick, onNewChat, onOpenChat, onNavigateMenu, onLogout,
                                               }) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [conversations, setConversations] = useState<ConversationSummary[]>([]);
    const [chatsStatus, setChatsStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

    const showChats = variant === 'chat' || variant === 'both';
    const showMenu = variant === 'menu' || variant === 'both';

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

    // 최근 대화 목록 - 로그인했을 때만, 새 대화가 생기면(conversationsVersion 변경) 다시 불러온다
    useEffect(() => {
        if (!showChats || !getAccessToken()) return;
        let cancelled = false;
        setChatsStatus('loading');
        authFetch(`${API_BASE_URL}/api/conversations`)
            .then(res => res.ok ? res.json() : Promise.reject(res))
            .then((list: ConversationSummary[]) => {
                if (cancelled) return;
                setConversations(list);
                setChatsStatus('done');
            })
            .catch(() => !cancelled && setChatsStatus('error'));
        return () => {
            cancelled = true;
        };
    }, [showChats, conversationsVersion]);

    const handleLogout = () => {
        // 같은 경로('/')에 머무르면 사이드바가 다시 마운트되지 않으므로 프로필 표시를 직접 비운다
        setName('');
        setEmail('');
        setConversations([]);
        if (onLogout) {
            onLogout();
            return;
        }
        // onLogout을 넘겨주지 않는 페이지용: 브라우저 토큰을 지우고,
        // App의 isLoggedIn state까지 초기화되도록 SPA 이동 대신 새로고침 이동을 한다.
        clearTokens();
        window.location.assign('/');
    };

    const renderChatList = () => {
        if (!getAccessToken()) return <div className="app-sidebar-empty">로그인하면 대화 목록이 보여요</div>;
        if (chatsStatus === 'loading' && conversations.length === 0) {
            return <div className="app-sidebar-empty">불러오는 중...</div>;
        }
        if (chatsStatus === 'error') return <div className="app-sidebar-empty">대화 목록을 불러오지 못했어요</div>;
        if (conversations.length === 0) return <div className="app-sidebar-empty">아직 대화가 없어요</div>;
        return conversations.map(conv => (
            <button
                key={conv.id}
                className={`app-sidebar-item ${activeConversationId === conv.id ? 'active' : ''}`}
                title={conv.title ?? undefined}
                onClick={() => onOpenChat?.(conv.id, conv.title ?? undefined)}
            >
                {conv.title || '새 대화'}
            </button>
        ));
    };

    return (
        <aside className="app-sidebar">
            <div className="app-sidebar-heading" onClick={onLogoClick}>여행 플래너 AI</div>

            <div className="app-sidebar-section">
                <button className="app-sidebar-new-btn" onClick={onNewChat}>+ 새 대화</button>
            </div>

            {showChats && (
                <div className="app-sidebar-section">
                    <div className="app-sidebar-label">최근 대화</div>
                    <nav className="app-sidebar-nav app-sidebar-chat-list">
                        {renderChatList()}
                    </nav>
                </div>
            )}

            {showChats && showMenu && <div className="app-sidebar-divider"/>}

            {showMenu && (
                <div className="app-sidebar-section app-sidebar-section-menu">
                    <div className="app-sidebar-label">메뉴</div>
                    <nav className="app-sidebar-nav">
                        {MENU_ITEMS.map(item => (
                            <button
                                key={item.key}
                                className={`app-sidebar-item ${activeMenu === item.key ? 'active' : ''}`}
                                onClick={() => onNavigateMenu?.(item.key)}
                            >
                                {item.label}
                            </button>
                        ))}
                    </nav>
                </div>
            )}

            <div className="app-sidebar-spacer"/>

            <div className="app-sidebar-profile">
                <div className="app-sidebar-avatar">{name ? name.charAt(0) : ''}</div>
                <div className="app-sidebar-profile-info">
                    <span className="app-sidebar-profile-name">{name || '내 정보'}</span>
                    <span className="app-sidebar-profile-email">{email || ''}</span>
                </div>
                {/* /auth/me로 회원 정보를 받아온 경우(=로그인 상태)에만 표시 */}
                {name && (
                    <button className="app-sidebar-logout-btn" onClick={handleLogout}>로그아웃</button>
                )}
            </div>
        </aside>
    );
};

export default AppSidebar;
