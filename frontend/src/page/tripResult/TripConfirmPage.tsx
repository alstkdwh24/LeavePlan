import React, {useEffect, useState} from 'react';
import {Navigate, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import './TripPages.css';
import {BackIcon} from './TripResultPage';
import BookingModal from '../../components/modal/BookingModal';
import {API_BASE_URL} from '../../config/api';
import {authFetch} from '../../config/auth';
import {durationLabel, loadTripDraft, PlanDay, SavedTrip, saveTripDraft, TripStatus} from '../../types/travelPlan';

// 'AI 추천 결과'에서 고른 조합을 보여주고, 그 조합으로 LLM이 다시 짠 날짜별 일정을 보여주는 페이지
// /trip/confirm/:tripId 로 들어오면 DB에 저장된 일정을 보여준다 (sessionStorage 초안이 없어도 된다)
const TripConfirmPage: React.FC = () => {
    const navigate = useNavigate();
    const {tripId} = useParams();
    const [draft] = useState(loadTripDraft);
    const selection = tripId ? undefined : draft?.selection;
    const scheduleKey = selection ? JSON.stringify(selection) : '';

    // AI 추천 조합(각 후보의 첫 번째, 숙소 1곳에 모든 박) 그대로면 채팅에서 받은 일정을 그대로 쓴다
    const plan = draft?.plan;
    const isRecommended = !!plan && !!selection
        && selection.nights === Math.max(0, plan.days.length - 1)
        && (selection.nights === 0 || (selection.stays.length === 1 && selection.stays[0].name === plan.stays[0]?.name))
        && selection.transport?.name === plan.transports?.[0]?.name
        && selection.cafes.length === 1 && selection.cafes[0].name === plan.cafes?.[0]?.name
        && selection.spots.length === 1 && selection.spots[0].name === plan.spots?.[0]?.name;

    // 같은 조합으로 이미 만든 일정이 있으면 다시 부르지 않는다
    const cached = isRecommended ? plan!.days
        : draft?.scheduleKey === scheduleKey ? draft?.scheduleDays : undefined;
    const [days, setDays] = useState<PlanDay[] | null>(cached ?? null);
    const [status, setStatus] = useState<'loading' | 'done' | 'fallback'>(cached ? 'done' : 'loading');
    const [toast, setToast] = useState<string | null>(null);
    const [saving, setSaving] = useState<TripStatus | null>(null);
    // DB에 저장된 확정 일정 (/trip/confirm/:tripId 로 들어왔을 때)
    const [saved, setSaved] = useState<SavedTrip | null>(null);
    const [savedStatus, setSavedStatus] = useState<'loading' | 'done' | 'notFound' | 'login'>('loading');
    // 날짜별 일정 편집 중인 값 (null이면 보기 모드) - '확정 일정' 화면의 '일정 수정하기'는 ?edit=1 로 들어온다
    const [searchParams, setSearchParams] = useSearchParams();
    const [editDays, setEditDays] = useState<PlanDay[] | null>(null);
    const [savingDays, setSavingDays] = useState(false);
    // 확정 = 숙소 결제 완료 - DB 숙소(id 있음)가 있는 일정은 결제창을 거쳐야 확정된다
    const [showBooking, setShowBooking] = useState(false);
    const hasBookableStay = (stays: {id?: string | null}[]) => stays.some(s => s.id);

    // 결제가 끝나면 방금 확정한 일정을 확정 일정 화면에서 바로 보여 준다 (목록의 최근 일정이 이 일정이 아닐 수 있다)
    const goConfirmed = (id: string | undefined) =>
        navigate(id ? `/confirmed-schedule?tripId=${encodeURIComponent(id)}` : '/confirmed-schedule', {replace: true});

    // 모바일처럼 결제사 페이지로 이동하는 결제는 ?paymentId=...(&code=실패코드) 로 이 화면에 돌아온다
    const finishRedirectPayment = async (paymentId: string, failCode: string | null, failMessage: string | null) => {
        setSearchParams({}, {replace: true});
        if (failCode) return setToast(failMessage || '결제를 마치지 못했어요');
        const res = await authFetch(`${API_BASE_URL}/api/bookings/complete`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({paymentId}),
        });
        if (res.ok) return goConfirmed(tripId);
        const body = await res.json().catch(() => null);
        setToast(typeof body?.detail === 'string' ? body.detail : '결제를 확인하지 못했어요. 문의해 주세요');
    };

    const startEdit = (source: PlanDay[]) =>
        setEditDays(source.map(day => ({...day, items: day.items.map(item => ({...item}))})));

    const finishEdit = () => {
        setEditDays(null);
        if (searchParams.has('edit')) setSearchParams({}, {replace: true});
    };

    const updateEditItem = (dayIdx: number, itemIdx: number, field: 'time' | 'activity', value: string) =>
        setEditDays(prev => prev!.map((day, di) => di !== dayIdx ? day : {
            ...day, items: day.items.map((item, ii) => ii !== itemIdx ? item : {...item, [field]: value}),
        }));

    const removeEditItem = (dayIdx: number, itemIdx: number) =>
        setEditDays(prev => prev!.map((day, di) => di !== dayIdx ? day
            : {...day, items: day.items.filter((_, ii) => ii !== itemIdx)}));

    const addEditItem = (dayIdx: number) =>
        setEditDays(prev => prev!.map((day, di) => di !== dayIdx ? day
            : {...day, items: [...day.items, {time: '', activity: ''}]}));

    // 날짜별 일정 저장 - 활동이 빈 줄은 빼고 보낸다 (서버 PlanDay.theme 는 필수라 빈 문자열로 채운다)
    const handleSaveDays = async () => {
        if (!saved || !editDays || savingDays) return;
        const cleaned = editDays.map(day => ({
            day: day.day,
            theme: day.theme ?? '',
            items: day.items
                .filter(item => item.activity.trim())
                .map(item => ({time: item.time.trim(), activity: item.activity.trim()})),
        }));
        setSavingDays(true);
        try {
            const res = await authFetch(`${API_BASE_URL}/api/trips/${encodeURIComponent(saved.id)}`, {
                method: 'PATCH',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({days: cleaned}),
            });
            if (res.status === 401) return setToast('로그인하면 일정을 수정할 수 있어요');
            if (!res.ok) return setToast('일정을 저장하지 못했어요. 다시 시도해 주세요');
            const updated: SavedTrip = await res.json();
            setSaved(updated);
            setDays(updated.days);
            finishEdit();
            setToast('일정을 저장했어요');
        } catch {
            setToast('일정을 저장하지 못했어요. 다시 시도해 주세요');
        } finally {
            setSavingDays(false);
        }
    };

    // 저장한 일정 삭제 - 되돌릴 수 없어서 한 번 더 묻는다
    const handleDelete = async () => {
        if (!saved || saving || !window.confirm('이 일정을 삭제할까요? 되돌릴 수 없어요.')) return;
        const res = await authFetch(`${API_BASE_URL}/api/trips/${encodeURIComponent(saved.id)}`,
            {method: 'DELETE'});
        if (res.status === 409) {
            const body = await res.json().catch(() => null);
            return setToast(body?.detail ?? '삭제할 수 없는 일정이에요');
        }
        if (!res.ok) return setToast('삭제하지 못했어요. 다시 시도해 주세요');
        navigate(listPath, {replace: true});
    };

    // 제목 수정
    const handleRename = async () => {
        const title = window.prompt('새 제목', saved!.title)?.trim();
        if (!title) return;
        const res = await authFetch(`${API_BASE_URL}/api/trips/${encodeURIComponent(saved!.id)}`, {
            method: 'PATCH',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({title}),
        });
        if (res.ok) setSaved(await res.json());
        else setToast('제목을 바꾸지 못했어요. 다시 시도해 주세요');
    };

    // 일정 저장 - 성공하면 저장된 일정 주소로 바꿔서, 새로고침해도 DB에서 다시 불러오게 한다
    const handleSave = async (tripStatus: TripStatus) => {
        if (!draft || !selection || !days || saving) return;
        setSaving(tripStatus);
        // 예약할 숙소가 있으면 '찜'으로 먼저 저장하고 결제창으로 간다 - 결제를 끝내야 확정된다
        const payFirst = tripStatus === 'CONFIRMED' && hasBookableStay(selection.stays);
        try {
            const res = await authFetch(`${API_BASE_URL}/api/trips`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    title, destination: draft.destination, duration,
                    stays: selection.stays, transport: selection.transport,
                    cafes: selection.cafes, spots: selection.spots, days,
                    status: payFirst ? 'WISHLIST' : tripStatus,
                }),
            });
            if (res.status === 401) return setToast('로그인하면 일정을 저장할 수 있어요');
            if (!res.ok) return setToast('저장하지 못했어요. 다시 시도해 주세요');
            const {id} = await res.json();
            navigate(`/trip/confirm/${id}${payFirst ? '?pay=1' : ''}`, {replace: true});
        } catch {
            setToast('저장하지 못했어요. 다시 시도해 주세요');
        } finally {
            setSaving(null);
        }
    };

    const handleConfirmWish = async () => {
        if (!saved || saving) return;
        if (hasBookableStay(saved.stays)) return setShowBooking(true);
        setSaving("CONFIRMED");
        try {
            const res = await authFetch(`${API_BASE_URL}/api/trips/${encodeURIComponent(saved.id)}/confirm`,
                {method: "PATCH"});
            if (res.status === 401) return setToast("로그인하면 일정을 확정할 수 있어요")
            if (!res.ok) return setToast('확정하지 못했어요. 다시 시도해 주세요')
            setSaved({...saved, status: "CONFIRMED"});
            setToast('일정을 확정했어요')
        } catch {
            setToast('확정하지 못했어요. 다시 시도해 주세요')
        } finally {
            setSaving(null);
        }
    }

    useEffect(() => {
        if (!tripId) return;
        setSavedStatus('loading');
        authFetch(`${API_BASE_URL}/api/trips/${encodeURIComponent(tripId)}`)
            .then(res => {
                if (res.status === 401) return Promise.reject('login');
                return res.ok ? res.json() : Promise.reject('notFound');
            })
            .then((trip: SavedTrip) => {
                setSaved(trip);
                setDays(trip.days);
                setStatus('done');
                setSavedStatus('done');
                if (searchParams.get('edit') === '1') startEdit(trip.days);
                const paymentId = searchParams.get('paymentId');
                if (paymentId) {
                    finishRedirectPayment(paymentId, searchParams.get('code'), searchParams.get('message'));
                } else if (searchParams.get('pay') === '1' && trip.status === 'WISHLIST' && hasBookableStay(trip.stays)) {
                    setSearchParams({}, {replace: true});
                    setShowBooking(true);
                }
            })
            .catch(reason => setSavedStatus(reason === 'login' ? 'login' : 'notFound'));
        // 일정을 처음 불러올 때만 ?edit=1 / ?pay=1 / ?paymentId 를 본다 (주소를 바꿔도 다시 불러오지 않게)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tripId]);


    useEffect(() => {
        if (tripId || !draft || !selection || cached) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await authFetch(`${API_BASE_URL}/api/messages/schedule`, {
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'}, // 서버가 로그인을 요구한다
                    body: JSON.stringify({
                        destination: draft.destination,
                        duration: durationLabel(selection.nights),
                        stays: selection.stays,
                        transport: selection.transport ?? {name: '대중교통', desc: '', price: ''},
                        cafes: selection.cafes,
                        spots: selection.spots,
                    }),
                });
                if (!res.ok) throw new Error('일정 생성 실패');
                const data: { days: PlanDay[] } = await res.json();
                if (cancelled) return;
                setDays(data.days);
                setStatus('done');
                saveTripDraft({...draft, scheduleKey, scheduleDays: data.days});
            } catch {
                if (cancelled) return;
                // 다시 짜지 못하면 채팅에서 받은 처음 추천 일정을 보여준다
                setDays(draft.plan.days);
                setStatus('fallback');
            }
        })();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => setToast(null), 2500);
        return () => clearTimeout(timer);
    }, [toast]);
    const isWish = saved?.status === 'WISHLIST';
    const listPath = isWish ? '/wishlist' : '/confirmed-schedule';

    if (tripId && savedStatus !== 'done') {
        const message = savedStatus === 'loading' ? '저장한 일정을 불러오고 있어요...'
            : savedStatus === 'login' ? '로그인하면 저장한 일정을 볼 수 있어요.'
                : '일정을 찾을 수 없어요. 삭제됐거나 내 일정이 아니에요.';
        return (
            <div className="trip-page">
                <header className="trip-header">
                    <button className="trip-back" onClick={() => navigate('/confirmed-schedule')} aria-label="뒤로가기">
                        <BackIcon/></button>
                    <div className="trip-header-text">
                        <div className="trip-header-title">{isWish ? '찜한 일정' : '확정 일정'}</div>
                        <div className="trip-hero-label">{isWish ? '찜한 여행 일정' : '확정된 여행 일정'}</div>
                    </div>
                </header>
                <main className="trip-body">
                    <div className="trip-card trip-card-muted">{message}</div>
                </main>
            </div>
        );
    }
    if (!tripId && !draft) return <Navigate to="/" replace/>;
    if (!tripId && !selection) return <Navigate to="/trip/result" replace/>;

    // 화면에 그릴 조합 - 저장된 일정이면 DB 값, 아니면 'AI 추천 결과'에서 고른 값
    const view = saved ?? {
        destination: draft!.destination,
        stays: selection!.stays,
        transport: selection!.transport,
        cafes: selection!.cafes,
        spots: selection!.spots,
    };
    const duration = saved ? saved.duration : durationLabel(selection!.nights);
    const title = saved ? saved.title : [draft!.destination, draft!.stayTheme, duration].filter(Boolean).join(' ');
    const meta = [
        view.cafes.length ? `카페 ${view.cafes.length}곳` : null,
        view.spots.length ? `관광지 ${view.spots.length}곳` : null,
    ].filter(Boolean).join(' · ');

    return (
        <div className="trip-page">
            <header className="trip-header">
                <button className="trip-back" onClick={() => navigate(saved ? '/confirmed-schedule' : '/trip/result')}
                        aria-label="뒤로가기"><BackIcon/>
                </button>
                <div className="trip-header-text">
                    <div className="trip-header-title">확정 일정</div>
                </div>
            </header>

            <main className="trip-body">
                <div className="trip-hero">
                    <div className="trip-hero-label">확정된 여행 일정</div>
                    <div className="trip-hero-title">
                        {title}
                        {saved && <button className="trip-hero-edit" onClick={handleRename}>제목 수정</button>}
                    </div>
                    {meta && <div className="trip-hero-meta">{meta}</div>}
                </div>

                {view.stays.length > 0 && (
                    <section className="trip-section">
                        <div className="trip-section-head"><span className="trip-section-label">숙소 · {duration}</span>
                        </div>
                        {view.stays.map(stay => (
                            <div className="trip-card" key={stay.name}>
                                <div className="trip-option-text">
                                    <div className="trip-option-name">{stay.name}</div>
                                    <div className="trip-card-tag">{stay.tag}</div>
                                </div>
                                <span className="trip-card-meta strong">{stay.nights}박 · {stay.price}/박</span>
                            </div>
                        ))}
                    </section>
                )}

                {view.cafes.length > 0 && (
                    <section className="trip-section">
                        <div className="trip-section-head"><span className="trip-section-label">카페</span></div>
                        {view.cafes.map(cafe => (
                            <div className="trip-card" key={cafe.name}>
                                <div className="trip-option-text">
                                    <div className="trip-option-name">{cafe.name}</div>
                                    <div className="trip-card-tag">{cafe.tag}</div>
                                </div>
                                <span className="trip-card-meta">{cafe.hours}</span>
                            </div>
                        ))}
                    </section>
                )}

                {view.transport && (
                    <section className="trip-section">
                        <div className="trip-section-head"><span className="trip-section-label">교통</span></div>
                        <div className="trip-card">
                            <div className="trip-option-text">
                                <div className="trip-option-name">{view.transport.name}</div>
                                <div className="trip-option-desc">{view.transport.desc}</div>
                            </div>
                            <span className="trip-card-meta accent">{view.transport.price}</span>
                        </div>
                    </section>
                )}

                {view.spots.length > 0 && (
                    <section className="trip-section">
                        <div className="trip-section-head"><span className="trip-section-label">관광지</span></div>
                        {view.spots.map(spot => (
                            <div className="trip-card" key={spot.name}>
                                <div className="trip-option-text">
                                    <div className="trip-option-name">{spot.name}</div>
                                    <div className="trip-card-tag">{spot.tag}</div>
                                </div>
                                <span className="trip-card-meta">{spot.distance}</span>
                            </div>
                        ))}
                    </section>
                )}

                <section className="trip-section">
                    <div className="trip-section-head">
                        <span className="trip-section-label">{editDays ? '일정 수정 중' : '생성된 일정'}</span>
                        {saved && days && !editDays && (
                            <button className="trip-section-action" onClick={() => startEdit(days)}>일정 수정</button>
                        )}
                    </div>
                    {status === 'loading' && <div className="trip-card trip-card-muted">고른 조합으로 일정을 만들고 있어요...</div>}
                    {status === 'fallback' && (
                        <div className="trip-notice">고른 조합으로 일정을 다시 만들지 못해서 처음 추천 일정을 보여드려요.</div>
                    )}
                    {editDays?.map((day, dayIdx) => (
                        <div className="trip-day" key={day.day}>
                            <div className="trip-day-head">
                                <span className="trip-day-label">DAY {day.day}</span>
                                {day.theme && <span className="trip-day-theme">· {day.theme}</span>}
                            </div>
                            {day.items.map((item, itemIdx) => (
                                <div className="trip-edit-row" key={itemIdx}>
                                    <input className="trip-edit-input trip-edit-time" value={item.time} placeholder="10:00"
                                           maxLength={20} aria-label={`DAY ${day.day} ${itemIdx + 1}번째 시간`}
                                           onChange={e => updateEditItem(dayIdx, itemIdx, 'time', e.target.value)}/>
                                    <input className="trip-edit-input trip-edit-activity" value={item.activity}
                                           placeholder="할 일" maxLength={200}
                                           aria-label={`DAY ${day.day} ${itemIdx + 1}번째 할 일`}
                                           onChange={e => updateEditItem(dayIdx, itemIdx, 'activity', e.target.value)}/>
                                    <button className="trip-edit-remove" onClick={() => removeEditItem(dayIdx, itemIdx)}
                                            aria-label={`DAY ${day.day} ${itemIdx + 1}번째 일정 삭제`}>✕</button>
                                </div>
                            ))}
                            <button className="trip-edit-add" onClick={() => addEditItem(dayIdx)}>+ 일정 추가</button>
                        </div>
                    ))}
                    {!editDays && days?.map(day => (
                        <div className="trip-day" key={day.day}>
                            <div className="trip-day-head">
                                <span className="trip-day-label">DAY {day.day}</span>
                                {day.theme && <span className="trip-day-theme">· {day.theme}</span>}
                            </div>
                            {day.items.map(item => (
                                <div className="trip-day-row" key={`${item.time}-${item.activity}`}>
                                    <span className="trip-day-time">{item.time}</span>
                                    <span className="trip-day-activity">{item.activity}</span>
                                </div>
                            ))}
                        </div>
                    ))}
                </section>
            </main>


            <footer className="trip-footer trip-footer-row">
                {saved && editDays ? (
                    <>
                        <button className="trip-cta trip-cta-outline" onClick={finishEdit} disabled={savingDays}>취소</button>
                        <button className="trip-cta" onClick={handleSaveDays} disabled={savingDays}>
                            {savingDays ? '저장하고 있어요...' : '수정한 일정 저장'}
                        </button>
                    </>
                ) : saved ? (
                    <>
                        <button className="trip-cta trip-cta-outline" onClick={() => navigate(listPath)}>
                            {isWish ? '찜한 일정 목록' : '저장한 여행 일정 목록 보기'}
                        </button>
                        <button className="trip-cta trip-cta-outline" onClick={handleDelete} disabled={!!saving}>
                            삭제
                        </button>
                        {isWish && (
                            <button className="trip-cta" onClick={handleConfirmWish} disabled={!!saving}>
                                {saving ? '확정하고 있어요...' : hasBookableStay(saved.stays) ? '숙소 예약하고 확정하기' : '일정 확정하기'}
                            </button>
                        )}
                    </>
                ) : (
                    <>
                        <button className="trip-cta trip-cta-outline" onClick={() => handleSave('WISHLIST')}
                                disabled={status === 'loading' || !!saving}>
                            {saving === 'WISHLIST' ? '찜하고 있어요...' : '♡ 찜하기'}
                        </button>
                        <button className="trip-cta" onClick={() => handleSave('CONFIRMED')}
                                disabled={status === 'loading' || !!saving}>
                            {saving === 'CONFIRMED' ? '저장하고 있어요...'
                                : hasBookableStay(selection?.stays ?? []) ? '숙소 예약하고 확정하기' : '여행 일정 저장하기'}
                        </button>
                    </>
                )}
            </footer>
            {toast && <div className="trip-toast" role="status">{toast}</div>}
            {showBooking && saved && (
                <BookingModal trip={saved} onClose={() => setShowBooking(false)}
                              onPaid={() => goConfirmed(saved.id)}/>
            )}
        </div>
    );
};


export default TripConfirmPage;
