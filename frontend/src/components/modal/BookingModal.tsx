import React, {useEffect, useState} from 'react';
import PortOne from '@portone/browser-sdk/v2';
import Modal from './Modal';
import './BookingModal.css';
import {API_BASE_URL} from '../../config/api';
import {authFetch} from '../../config/auth';
import {SavedTrip} from '../../types/travelPlan';

// 백엔드 GET /listings/stay/{id}/rooms 응답 (schemas/room_type.py RoomTypeOut)
interface RoomType {
    id: string;
    room_name: string;
    bed_type: string | null;
    max_capacity: number | null;
    price: number | null;
}

interface BookingModalProps {
    trip: SavedTrip;
    onClose: () => void;
    onPaid: () => void;
}

// 포트원 V2 테스트 채널 - 공개해도 되는 값이라 프론트 환경변수로 둔다 (API Secret은 백엔드에만 있다)
const STORE_ID = process.env.REACT_APP_PORTONE_STORE_ID;
const CHANNEL_KEY = process.env.REACT_APP_PORTONE_CHANNEL_KEY;
// 0원은 결제할 수 없어서 객실 가격이 0원이면 1박 이 금액으로 결제한다
const MIN_NIGHTLY_PRICE = 1000;

const toDateInput = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const errorDetail = async (res: Response, fallback: string) => {
    const body = await res.json().catch(() => null);
    return typeof body?.detail === 'string' ? body.detail : fallback;
};

// 확정 = 결제 완료 - 숙소마다 객실을 고르고 체크인 날짜를 정해 포트원으로 결제한다
const BookingModal: React.FC<BookingModalProps> = ({trip, onClose, onPaid}) => {
    const stays = trip.stays.filter(s => s.id);
    const today = toDateInput(new Date());
    const [checkIn, setCheckIn] = useState(() => toDateInput(new Date(Date.now() + 86_400_000)));
    const [guestCount, setGuestCount] = useState(2);
    const [rooms, setRooms] = useState<Record<string, RoomType[]>>({});
    const [chosen, setChosen] = useState<Record<string, string>>({});
    const [loadState, setLoadState] = useState<'loading' | 'done' | 'error'>('loading');
    const [paying, setPaying] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // 숙소별 객실 목록 - 가격이 없는 객실은 결제할 수 없어서 빼고, 0원 객실은 1박 1000원으로 본다 (백엔드 checkout과 같은 규칙)
    useEffect(() => {
        Promise.all(stays.map(stay =>
            fetch(`${API_BASE_URL}/listings/stay/${encodeURIComponent(stay.id!)}/rooms`)
                .then(res => res.ok ? res.json() : Promise.reject(res))
                .then((list: RoomType[]) => [stay.id!, list.filter(r => r.price != null)
                    .map(r => r.price === 0 ? {...r, price: MIN_NIGHTLY_PRICE} : r)] as const)))
            .then(entries => {
                setRooms(Object.fromEntries(entries));
                setChosen(Object.fromEntries(entries.filter(([, list]) => list.length).map(([id, list]) => [id, list[0].id])));
                setLoadState('done');
            })
            .catch(() => setLoadState('error'));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trip.id]);

    const lines = stays.map(stay => {
        const room = rooms[stay.id!]?.find(r => r.id === chosen[stay.id!]);
        return {stay, room, amount: room?.price != null ? room.price * stay.nights : null};
    });
    const total = lines.reduce((sum, l) => sum + (l.amount ?? 0), 0);
    const ready = loadState === 'done' && lines.every(l => l.room) && !!checkIn && checkIn >= today;

    const handlePay = async () => {
        if (!ready || paying) return;
        if (!STORE_ID || !CHANNEL_KEY) return setError('결제 설정(포트원 상점 ID·채널 키)이 아직 없어요.');
        setPaying(true);
        setError(null);
        try {
            // 1. 서버가 PENDING 예약을 만들고 금액을 계산해 준다 (화면의 합계는 보여 주기용)
            const res = await authFetch(`${API_BASE_URL}/api/bookings/checkout`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    tripId: trip.id, checkIn, guestCount,
                    rooms: lines.map(l => ({stayId: l.stay.id, roomTypeId: l.room!.id})),
                }),

            });
            if (!res.ok) return setError(await errorDetail(res, '예약을 준비하지 못했어요. 다시 시도해 주세요'));
            // 금액은 서버가 계산한 값을 그대로 쓴다 (0원 객실은 서버가 1박 1000원으로 바꿔 둔다)
            const {paymentId, orderName, totalAmount} = await res.json();

            // 2. 포트원 결제창 - 모바일처럼 페이지를 이동하는 결제는 redirectUrl로 돌아와 TripConfirmPage가 마무리한다
            const payment = await PortOne.requestPayment({
                storeId: STORE_ID,
                channelKey: CHANNEL_KEY,
                paymentId,
                orderName,
                totalAmount,
                currency: 'KRW',
                payMethod: 'EASY_PAY',
                customData: {tripId: trip.id},
                redirectUrl: `${window.location.origin}/trip/confirm/${encodeURIComponent(trip.id)}`,
            });
            if (!payment || payment.code !== undefined) {
                return setError(payment?.message ?? '결제를 마치지 못했어요');
            }

            // 3. 서버가 포트원에 결제를 직접 조회해 금액을 확인한 뒤 확정한다
            const done = await authFetch(`${API_BASE_URL}/api/bookings/complete`, {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({paymentId}),
            });
            if (!done.ok) return setError(await errorDetail(done, '결제를 확인하지 못했어요. 문의해 주세요'));
            onPaid();
        } catch {
            setError('결제 중 문제가 생겼어요. 다시 시도해 주세요');
        } finally {
            setPaying(false);
        }
    };

    return (
        <Modal onClose={() => !paying && onClose()}>
            <div className="modal-header">
                <div>
                    <h3>숙소 예약하고 확정하기</h3>
                    <p className="bk-sub">결제가 끝나면 이 일정이 확정된 여행 일정으로 옮겨져요.</p>
                </div>
                <button className="modal-close" onClick={onClose} disabled={paying} aria-label="닫기">✕</button>
            </div>

            <div className="bk-body">
                <div className="bk-row">
                    <label className="bk-field">
                        <span>체크인 날짜</span>
                        <input type="date" value={checkIn} min={today} onChange={e => setCheckIn(e.target.value)}/>
                    </label>
                    <label className="bk-field bk-field-small">
                        <span>인원</span>
                        <input type="number" min={1} max={20} value={guestCount}
                               onChange={e => setGuestCount(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}/>
                    </label>
                </div>

                {loadState === 'loading' && <div className="bk-muted">객실 정보를 불러오는 중...</div>}
                {loadState === 'error' && <div className="bk-error">객실 정보를 불러오지 못했어요.</div>}
                {loadState === 'done' && lines.map(({stay, room, amount}) => (
                    <div className="bk-stay" key={stay.id}>
                        <div className="bk-stay-head">
                            <strong>{stay.name}</strong>
                            <span>{stay.nights}박</span>
                        </div>
                        {rooms[stay.id!]?.length ? (
                            <select value={chosen[stay.id!]} aria-label={`${stay.name} 객실`}
                                    onChange={e => setChosen(prev => ({...prev, [stay.id!]: e.target.value}))}>
                                {rooms[stay.id!].map(r => (
                                    <option key={r.id} value={r.id}>
                                        {r.room_name}{r.max_capacity ? ` · 최대 ${r.max_capacity}명` : ''} · 1박 {r.price!.toLocaleString()}원
                                    </option>
                                ))}
                            </select>
                        ) : <div className="bk-error">예약할 수 있는 객실이 없어요.</div>}
                        {room && amount != null && (
                            <div className="bk-stay-amount">{room.price!.toLocaleString()}원 × {stay.nights}박 = {amount.toLocaleString()}원</div>
                        )}
                    </div>
                ))}

                <div className="bk-total">
                    <span>결제 금액</span>
                    <strong>{total.toLocaleString()}원</strong>
                </div>
                {error && <div className="bk-error" role="alert">{error}</div>}
                <p className="bk-muted">포트원 테스트 모드 결제예요.</p>
            </div>

            <div className="bk-footer">
                <button className="trip-cta" onClick={handlePay} disabled={!ready || paying}>
                    {paying ? '결제 진행 중...' : `${total.toLocaleString()}원 결제하기`}
                </button>
            </div>
        </Modal>
    );
};

export default BookingModal;
