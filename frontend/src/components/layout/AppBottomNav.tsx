import React from 'react';
import './AppBottomNav.css';
import {AppMenuKey} from './AppSidebar';

interface AppBottomNavProps {
    active: AppMenuKey;
    onNavigate: (key: AppMenuKey) => void;
}

const TABS: {key: AppMenuKey; label: string}[] = [
    {key: 'myPage', label: '마이페이지'},
    {key: 'confirmedSchedule', label: '확정된 일정'},
    {key: 'wishlist', label: '찜한 일정'},
    {key: 'appSettings', label: '앱 설정'},
];

const AppBottomNav: React.FC<AppBottomNavProps> = ({active, onNavigate}) => (
    <nav className="app-bottom-nav">
        {TABS.map(tab => (
            <button
                key={tab.key}
                className={`app-bottom-nav-item ${active === tab.key ? 'active' : ''}`}
                onClick={() => onNavigate(tab.key)}
            >
                <span className="app-bottom-nav-dot"/>
                <span>{tab.label}</span>
            </button>
        ))}
    </nav>
);

export default AppBottomNav;
