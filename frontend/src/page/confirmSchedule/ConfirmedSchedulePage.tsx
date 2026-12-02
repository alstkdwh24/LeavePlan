import React, {useEffect, useState} from 'react';
import {useNavigate, useSearchParams} from 'react-router-dom';
import './ConfirmedSchedulePage.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';
import AppBottomNav from '../../components/layout/AppBottomNav';
import Modal from '../../components/modal/Modal';
import {API_BASE_URL} from '../../config/api';
import {authFetch, getAccessToken} from '../../config/auth';
import {PlanDay, SavedTrip, SavedTripSummary} from '../../types/travelPlan';

const formatSavedDate = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()} 저장`;
};

const dayLabel = (day: PlanDay) => `DAY ${day.day}${day.theme ? ` · ${day.theme}` : ''}`;

interface ConfirmedSchedulePageProps {
    onLogoClick?: () => void;
    onNewChat?: () => void;
    onOpenChat?: (conversationId: string) => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
    onBack?: () => void;
}

const ItemList: React.FC<{day: PlanDay}> = ({day}) => (
    <div className="cs-item-list">
        {day.items.length === 0 && <div className="cs-item-desc">이 날은 일정이 없어요</div>}
        {day.items.map((item, idx) => (
            <div className="cs-item" key={`${idx}-${item.time}`}>
                <div className="cs-item-top">
                    <span className="cs-item-time">{item.time}</span>
                    <span className="cs-item-bullet"/>
                    <span className="cs-item-place">{item.activity}</span>
                </div>
            </div>
        ))}
    </div>
);

const ConfirmedSchedulePage: React.FC<ConfirmedSchedulePageProps> = ({onLogoClick, onNewChat, onOpenChat, onNavigateMenu, onBack}) => {
    const [activeDay, setActiveDay] = useState(0);
    const [showMapModal, setShowMapModal] = useState(false);
    const [showListModal, setShowListModal] = useState(false);
    const [listTab, setListTab] = useState<'list' | 'accordion'>('accordion');
    const [expandedDays, setExpandedDays] = useState<number[]>([0]);
    const navigate = useNavigate();
    const [savedTrips, setSavedTrips] = useState<SavedTripSummary[]>([]);
    const [savedStatus, setSavedStatus] = useState<'login' | 'loading' | 'done' | 'error'>(
        () => getAccessToken() ? 'loading' : 'login');
    // 보여 줄 확정 일정의 상세 - 결제 직후엔 ?tripId=로 넘어온 일정, 아니면 가장 최근 것(목록은 최근 순이라 첫 번째)
    const [latestTrip, setLatestTrip] = useState<SavedTrip | null>(null);
    const [searchParams] = useSearchParams();
    const focusTripId = searchParams.get('tripId');

    // 내가 저장한 여행 일정 목록 (AI 확정 화면에서 '여행 일정 저장하기'로 저장한 것)
    useEffect(() => {
        if (!getAccessToken()) return;
        authFetch(`${API_BASE_URL}/api/trips`)
            .then(res => res.ok ? res.json() : Promise.reject(res))
            .then(async (list: SavedTripSummary[]) => {
                setSavedTrips(list);
                const detailId = list.find(t => t.id === focusTripId)?.id ?? list[0]?.id;
                if (detailId) {
                    const res = await authFetch(`${API_BASE_URL}/api/trips/${encodeURIComponent(detailId)}`);
                    if (!res.ok) return Promise.reject(res);
                    setLatestTrip(await res.json());
                }
                setSavedStatus('done');
            })
            .catch(() => setSavedStatus('error'));
    }, [focusTripId]);

    const toggleExpandedDay = (idx: number) => {
        setExpandedDays(prev => prev.includes(idx) ? prev.filter(d => d !== idx) : [...prev, idx]);
    };

    const days = latestTrip?.days ?? [];
    const currentDay = days[activeDay];
    const emptyMessage = savedStatus === 'login' ? '로그인하면 확정한 일정이 보여요'
        : savedStatus === 'loading' ? '확정한 일정을 불러오는 중...'
            : savedStatus === 'error' ? '확정한 일정을 불러오지 못했어요'
                : '아직 확정한 일정이 없어요. AI 채팅에서 일정을 만들거나 찜한 일정을 확정해 보세요.';

    return (
        <div className="cs-page">
            <AppSidebar
                variant="both"
                activeMenu="confirmedSchedule"
                onLogoClick={onLogoClick}
                onNewChat={onNewChat}
                onOpenChat={onOpenChat}
                onNavigateMenu={onNavigateMenu}
            />

            <div className="cs-main">
                <section className="cs-saved">
                    <h2 className="cs-saved-title">저장한 여행 일정</h2>
                    {savedStatus === 'login' && <div className="cs-saved-empty">로그인하면 저장한 일정이 보여요</div>}
                    {savedStatus === 'loading' && <div className="cs-saved-empty">불러오는 중...</div>}
                    {savedStatus === 'error' && <div className="cs-saved-empty">저장한 일정을 불러오지 못했어요</div>}
                    {savedStatus === 'done' && savedTrips.length === 0 && (
                        <div className="cs-saved-empty">아직 저장한 일정이 없어요. AI 채팅에서 일정을 확정하고 저장해 보세요.</div>
                    )}
                    {savedTrips.length > 0 && (
                        <div className="cs-saved-list">
                            {savedTrips.map(trip => (
                                <button className="cs-saved-item" key={trip.id}
                                        onClick={() => navigate(`/trip/confirm/${trip.id}`)}>
                                    <span className="cs-saved-name">{trip.title || '제목 없는 일정'}</span>
                                    <span className="cs-saved-meta">
                                        {[trip.destination, trip.duration, formatSavedDate(trip.createdAt)].filter(Boolean).join(' · ')}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                {!latestTrip ? (
                    <div className="cs-empty-card">
                        <p>{emptyMessage}</p>
                        {savedStatus === 'done' && (
                            <button className="cs-edit-btn" onClick={() => onNavigateMenu?.('wishlist')}>찜한 일정 보기</button>
                        )}
                    </div>
                ) : (
                    <>
                        <div className="cs-page-header">
                            <div className="cs-header-left">
                                <button className="cs-back-btn" onClick={onBack} aria-label="뒤로가기">←</button>
                                <h1>{latestTrip.title || '제목 없는 일정'}</h1>
                            </div>
                            <div className="cs-header-right">
                                <span className="cs-pill-confirmed">확정됨</span>
                                <button className="cs-edit-btn"
                                        onClick={() => navigate(`/trip/confirm/${latestTrip.id}?edit=1`)}>일정 수정하기</button>
                            </div>
                        </div>

                        <div className="cs-info-card">
                            <span className="cs-ai-tag"><span className="cs-ai-dot"/>AI 추천</span>
                            <div className="cs-info-row">
                                <div className="cs-info-item"><span>여행지</span><strong>{latestTrip.destination || '-'}</strong></div>
                                <div className="cs-info-item"><span>기간</span><strong>{latestTrip.duration || '-'}</strong></div>
                                <div className="cs-info-item">
                                    <span>숙소</span>
                                    <strong>{latestTrip.stays.length ? latestTrip.stays.map(s => s.name).join(', ') : '-'}</strong>
                                </div>
                                <div className="cs-info-item"><span>이동수단</span><strong>{latestTrip.transport?.name || '-'}</strong></div>
                            </div>
                        </div>

                        <div className="cs-route-columns">
                            <div className="cs-map-col">
                                <div className="cs-col-header">
                                    <h2>경로 지도</h2>
                                    <button className="cs-link-btn" onClick={() => setShowMapModal(true)}>크게보기</button>
                                </div>
                                <div className="cs-map-placeholder">[ {currentDay ? dayLabel(currentDay) : ''} 경로 지도 ]</div>
                            </div>

                            <div className="cs-itinerary-col">
                                <div className="cs-col-header">
                                    <div className="cs-day-tabs">
                                        {days.map((day, idx) => (
                                            <button
                                                key={day.day}
                                                className={`cs-day-tab ${activeDay === idx ? 'active' : ''}`}
                                                onClick={() => setActiveDay(idx)}
                                            >
                                                {day.day}일차
                                            </button>
                                        ))}
                                    </div>
                                    <button className="cs-link-btn" onClick={() => setShowListModal(true)}>크게보기</button>
                                </div>
                                <div className="cs-itinerary-panel">
                                    {currentDay ? (
                                        <>
                                            <div className="cs-day-bar">
                                                <span>{dayLabel(currentDay)}</span>
                                            </div>
                                            <ItemList day={currentDay}/>
                                        </>
                                    ) : (
                                        <div className="cs-item-list"><div className="cs-item-desc">날짜별 일정이 없어요</div></div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </div>

            <AppBottomNav active="confirmedSchedule" onNavigate={key => onNavigateMenu?.(key)}/>

            {showMapModal && currentDay && (
                <Modal onClose={() => setShowMapModal(false)}>
                    <div className="modal-header">
                        <div>
                            <h3>{dayLabel(currentDay)} 경로</h3>
                            <p>선택한 DAY의 전체 이동 경로를 지도에 표시합니다.</p>
                        </div>
                        <button className="modal-close" onClick={() => setShowMapModal(false)} aria-label="닫기">✕</button>
                    </div>
                    <div className="modal-map-placeholder">[ 확대된 경로 지도 ]</div>
                </Modal>
            )}

            {showListModal && currentDay && (
                <Modal onClose={() => setShowListModal(false)}>
                    <div className="modal-header">
                        <h3>여행일정 리스트</h3>
                        <button className="modal-close" onClick={() => setShowListModal(false)} aria-label="닫기">✕</button>
                    </div>

                    <div className="modal-tab-toggle">
                        <button className={`modal-tab ${listTab === 'list' ? 'active' : ''}`} onClick={() => setListTab('list')}>목록형</button>
                        <button className={`modal-tab ${listTab === 'accordion' ? 'active' : ''}`} onClick={() => setListTab('accordion')}>아코디언형</button>
                    </div>

                    {listTab === 'list' ? (
                        <>
                            <div className="modal-day-bar static">
                                <span>{dayLabel(currentDay)}</span>
                            </div>
                            <div className="modal-list-area">
                                <ItemList day={currentDay}/>
                            </div>
                        </>
                    ) : (
                        <div style={{marginTop: 16}}>
                            {days.map((day, idx) => (
                                <div className="modal-accordion-day" key={day.day}>
                                    <button className="modal-accordion-head" onClick={() => toggleExpandedDay(idx)}>
                                        <span>{dayLabel(day)}</span>
                                        <span>{expandedDays.includes(idx) ? '⌃' : '⌄'}</span>
                                    </button>
                                    {expandedDays.includes(idx) && <ItemList day={day}/>}
                                </div>
                            ))}
                        </div>
                    )}
                </Modal>
            )}
        </div>
    );
};

export default ConfirmedSchedulePage;
