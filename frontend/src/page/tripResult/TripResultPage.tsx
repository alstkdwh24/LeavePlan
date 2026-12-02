import React, {useState} from 'react';
import {Navigate, useNavigate} from 'react-router-dom';
import './TripPages.css';
import {durationLabel, loadTripDraft, parseNights, saveTripDraft, TripSelection} from '../../types/travelPlan';

const NIGHT_OPTIONS = [1, 2, 3, 4];

export const BackIcon: React.FC = () => (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
        <path d="M12.5 15L7.5 10L12.5 5" stroke="#1A1816" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);

const CheckIcon: React.FC = () => (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
        <path d="M2.5 6.2L4.8 8.5L9.5 3.5" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);

// 채팅에서 받은 AI 추천 후보(숙소·교통·카페·관광지)를 보고 골라서 '일정 확정하기'로 넘기는 페이지
const TripResultPage: React.FC = () => {
    const navigate = useNavigate();
    const [draft] = useState(loadTripDraft);

    const plan = draft?.plan;
    const stays = plan?.stays ?? [];
    const transports = plan?.transports ?? [];
    const cafes = plan?.cafes ?? [];
    const spots = plan?.spots ?? [];

    // 이전에 고른 게 있으면 그대로, 없으면 AI가 첫 번째로 추천한 조합으로 시작
    const prev = draft?.selection;
    const initialNights = prev?.nights ?? parseNights(draft?.duration) ?? Math.max(1, (plan?.days.length ?? 2) - 1);
    const [nights, setNights] = useState(initialNights);
    const [stayNights, setStayNights] = useState<Record<number, number>>(() => {
        if (prev) {
            return Object.fromEntries(prev.stays
                .map(s => [stays.findIndex(c => c.name === s.name), s.nights])
                .filter(([i]) => i >= 0));
        }
        return initialNights > 0 && stays.length > 0 ? {0: initialNights} : {};
    });
    const [transportIndex, setTransportIndex] = useState(() =>
        Math.max(0, transports.findIndex(t => t.name === prev?.transport?.name)));
    const [cafeIndexes, setCafeIndexes] = useState<number[]>(() => prev
        ? prev.cafes.map(c => cafes.findIndex(x => x.name === c.name)).filter(i => i >= 0)
        : cafes.length ? [0] : []);
    const [spotIndexes, setSpotIndexes] = useState<number[]>(() => prev
        ? prev.spots.map(s => spots.findIndex(x => x.name === s.name)).filter(i => i >= 0)
        : spots.length ? [0] : []);

    if (!draft || !plan) return <Navigate to="/" replace/>;

    const assigned = Object.values(stayNights).reduce((a, b) => a + b, 0);
    const remaining = nights - assigned;
    const nightOptions = nights === 0 || initialNights === 0 ? [0, ...NIGHT_OPTIONS] : NIGHT_OPTIONS;

    // 기간을 줄이면 뒤에 고른 숙소부터 박수를 줄여서 총 박수를 맞춘다
    const changeNights = (n: number) => {
        setNights(n);
        setStayNights(prevNights => {
            let over = Object.values(prevNights).reduce((a, b) => a + b, 0) - n;
            const next = {...prevNights};
            for (const key of Object.keys(next).map(Number).reverse()) {
                if (over <= 0) break;
                const cut = Math.min(over, next[key]);
                next[key] -= cut;
                over -= cut;
                if (next[key] === 0) delete next[key];
            }
            return next;
        });
    };

    const toggleStay = (i: number) => setStayNights(prevNights => {
        const next = {...prevNights};
        if (next[i]) delete next[i];
        else if (remaining > 0) next[i] = remaining;
        return next;
    });

    const changeStayNights = (i: number, diff: number) => setStayNights(prevNights => {
        const value = (prevNights[i] ?? 0) + diff;
        if (value < 1 || (diff > 0 && remaining <= 0)) return prevNights;
        return {...prevNights, [i]: value};
    });

    const toggleIndex = (setter: React.Dispatch<React.SetStateAction<number[]>>, i: number) =>
        setter(list => list.includes(i) ? list.filter(x => x !== i) : [...list, i].sort((a, b) => a - b));

    const canConfirm = remaining === 0
        && (cafes.length === 0 || cafeIndexes.length > 0)
        && (spots.length === 0 || spotIndexes.length > 0);

    const handleConfirm = () => {
        if (!canConfirm) return;
        const selection: TripSelection = {
            nights,
            stays: Object.keys(stayNights).map(Number).sort((a, b) => a - b)
                .map(i => ({...stays[i], nights: stayNights[i]})),
            transport: transports[transportIndex] ?? null,
            cafes: cafeIndexes.map(i => cafes[i]),
            spots: spotIndexes.map(i => spots[i]),
        };
        saveTripDraft({...draft, selection});
        navigate('/trip/confirm');
    };

    return (
        <div className="trip-page">
            <header className="trip-header">
                <button className="trip-back" onClick={() => navigate('/')} aria-label="뒤로가기"><BackIcon/></button>
                <div className="trip-header-text">
                    <div className="trip-header-title">AI 추천 결과</div>
                    <div className="trip-header-sub">{draft.requestText}</div>
                </div>
            </header>

            <main className="trip-body">
                <section className="trip-section">
                    <div className="trip-section-head"><span className="trip-section-label">여행 기간</span></div>
                    <div className="trip-duration-grid">
                        {nightOptions.map(n => (
                            <button key={n} className={`trip-duration${nights === n ? ' active' : ''}`}
                                    onClick={() => changeNights(n)}>
                                {durationLabel(n)}
                            </button>
                        ))}
                    </div>
                </section>

                {nights > 0 && stays.length > 0 && (
                    <section className="trip-section">
                        <div className="trip-section-head">
                            <span className="trip-section-label">숙소</span>
                            <span className={`trip-section-status${remaining === 0 ? ' done' : ''}`}>
                                {assigned}/{nights}박 배정됨
                            </span>
                        </div>
                        <div className="trip-list">
                            {stays.map((stay, i) => {
                                const selected = !!stayNights[i];
                                const disabled = !selected && remaining <= 0;
                                return (
                                    <div key={stay.name}
                                         className={`trip-option${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}`}
                                         onClick={() => !disabled && toggleStay(i)}>
                                        <span className={`trip-check${selected ? ' on' : ''}`}>{selected && <CheckIcon/>}</span>
                                        <div className="trip-option-text">
                                            <div className="trip-option-name">{stay.name}</div>
                                            <div className="trip-option-desc">{stay.tag} · {stay.price}/박</div>
                                        </div>
                                        {selected && (
                                            <div className="trip-stepper" onClick={e => e.stopPropagation()}>
                                                <button onClick={() => changeStayNights(i, -1)}
                                                        disabled={stayNights[i] <= 1} aria-label="1박 줄이기">−</button>
                                                <span>{stayNights[i]}박</span>
                                                <button onClick={() => changeStayNights(i, 1)}
                                                        disabled={remaining <= 0} aria-label="1박 늘리기">+</button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {transports.length > 0 && (
                    <section className="trip-section">
                        <div className="trip-section-head"><span className="trip-section-label">교통</span></div>
                        <div className="trip-list">
                            {transports.map((t, i) => (
                                <div key={t.name} className={`trip-option${transportIndex === i ? ' selected' : ''}`}
                                     onClick={() => setTransportIndex(i)}>
                                    <span className={`trip-radio${transportIndex === i ? ' on' : ''}`}/>
                                    <div className="trip-option-text">
                                        <div className="trip-option-name">{t.name}</div>
                                        <div className="trip-option-desc">{t.desc}</div>
                                    </div>
                                    <span className="trip-option-meta">{t.price}</span>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {cafes.length > 0 && (
                    <section className="trip-section">
                        <div className="trip-section-head">
                            <span className="trip-section-label">카페</span>
                            <span className="trip-section-hint">1개 이상 선택 · {cafeIndexes.length}개</span>
                        </div>
                        <div className="trip-list">
                            {cafes.map((c, i) => {
                                const selected = cafeIndexes.includes(i);
                                return (
                                    <div key={c.name} className={`trip-option${selected ? ' selected' : ''}`}
                                         onClick={() => toggleIndex(setCafeIndexes, i)}>
                                        <span className={`trip-check${selected ? ' on' : ''}`}>{selected && <CheckIcon/>}</span>
                                        <div className="trip-option-text">
                                            <div className="trip-option-name">{c.name}</div>
                                            <div className="trip-option-desc">{c.tag}</div>
                                        </div>
                                        <span className="trip-option-meta">{c.hours}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                {spots.length > 0 && (
                    <section className="trip-section">
                        <div className="trip-section-head">
                            <span className="trip-section-label">관광지</span>
                            <span className="trip-section-hint">1개 이상 선택 · {spotIndexes.length}개</span>
                        </div>
                        <div className="trip-list">
                            {spots.map((s, i) => {
                                const selected = spotIndexes.includes(i);
                                return (
                                    <div key={s.name} className={`trip-option${selected ? ' selected' : ''}`}
                                         onClick={() => toggleIndex(setSpotIndexes, i)}>
                                        <span className={`trip-check${selected ? ' on' : ''}`}>{selected && <CheckIcon/>}</span>
                                        <div className="trip-option-text">
                                            <div className="trip-option-name">{s.name}</div>
                                            <div className="trip-option-desc">{s.tag}</div>
                                        </div>
                                        <span className="trip-option-meta">{s.distance}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}
            </main>

            <footer className="trip-footer">
                <button className="trip-cta" onClick={handleConfirm} disabled={!canConfirm}>
                    {remaining > 0 ? `숙소 ${remaining}박을 더 배정해 주세요` : '일정 확정하기 →'}
                </button>
            </footer>
        </div>
    );
};

export default TripResultPage;
