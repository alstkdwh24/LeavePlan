import React, {useState} from 'react';
import './AppSettingsPage.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';
import AppBottomNav from '../../components/layout/AppBottomNav';

interface AppSettingsPageProps {
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
}

interface PermissionRow {
    key: string;
    label: string;
    desc: string;
    defaultOn: boolean;
}

// 앱에 실제로 있는(또는 만들 예정인) 기능의 권한만 둔다. 카메라·연락처는 쓰는 기능이 없어 뺐다.
// 위치정보만 실제로 쓴다(AiSchedulePage의 navigator.geolocation). 푸시·캘린더는 아직 없어서 '준비 중'.
const OS_PERMISSIONS: PermissionRow[] = [
    {key: 'push', label: '알림 (푸시)', desc: '준비 중', defaultOn: true},
    {key: 'location', label: '위치정보', desc: '주변 명소 추천과 현재 위치 기반 일정을 제공합니다', defaultOn: true},
    {key: 'calendar', label: '캘린더', desc: '준비 중', defaultOn: true},
];

const AppSettingsPage: React.FC<AppSettingsPageProps> = ({onLogoClick, onNewChat, onOpenChat, onNavigateMenu}) => {
    // 화면 상태일 뿐 서버·기기 권한에 반영되지 않는다. 새로고침하면 defaultOn으로 돌아간다.
    const [toggles, setToggles] = useState<Record<string, boolean>>(
        Object.fromEntries(OS_PERMISSIONS.map(p => [p.key, p.defaultOn]))
    );

    const toggle = (key: string) => setToggles(prev => ({...prev, [key]: !prev[key]}));

    return (
        <div className="as-page">
            <AppSidebar
                variant="both"
                activeMenu="appSettings"
                onLogoClick={onLogoClick}
                onNewChat={onNewChat}
                onOpenChat={onOpenChat}
                onNavigateMenu={onNavigateMenu}
            />

            <div className="as-main">
                <h1>앱 설정</h1>

                <section className="as-section">
                    <h2>OS 권한</h2>
                    <p>기기의 허용/거부 팝업을 통해 관리되는 권한입니다</p>
                    <div className="as-card">
                        {OS_PERMISSIONS.map(perm => (
                            <div className="as-row" key={perm.key}>
                                <div className="as-row-text">
                                    <div className="as-row-label">{perm.label}</div>
                                    <div className="as-row-desc">{perm.desc}</div>
                                </div>
                                <button
                                    className={`as-toggle ${toggles[perm.key] ? 'on' : ''}`}
                                    onClick={() => toggle(perm.key)}
                                    role="switch"
                                    aria-checked={toggles[perm.key]}
                                    aria-label={perm.label}
                                >
                                    <span className="as-toggle-knob"/>
                                </button>
                            </div>
                        ))}
                    </div>
                </section>

                <section className="as-section">
                    <h2>앱 설정</h2>
                    <p>서버에 저장되며 별도 권한 팝업이 없습니다</p>
                    <div className="as-card">
                        <button className="as-link-row">
                            <span>개인정보처리방침 / 이용약관</span>
                            <span className="as-chevron">›</span>
                        </button>
                        {/* 바꾸는 기능이 없어서 버튼이 아닌 표시용 줄로 둔다. 결제수단은 포트원에서 매번 입력하므로 관리 줄을 두지 않는다. */}
                        <div className="as-link-row as-static">
                            <span>언어 및 통화</span>
                            <span className="as-link-value">한국어 · KRW</span>
                        </div>
                    </div>
                </section>
            </div>

            <AppBottomNav active="appSettings" onNavigate={key => onNavigateMenu?.(key)}/>
        </div>
    );
};

export default AppSettingsPage;
