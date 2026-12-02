// 백엔드 schemas/travelPlan.py 와 같은 모양
// id: DB 숙소(StayListing.id) - AI가 DB 후보에서 고른 숙소만 있고, 있어야 예약·결제할 수 있다
export interface PlanStay {id?: string | null; name: string; tag: string; price: string}
export interface PlanTransport {name: string; desc: string; price: string}
export interface PlanCafe {name: string; tag: string; hours: string}
export interface PlanSpot {name: string; tag: string; distance: string}
export interface PlanDay {day: number; theme?: string; items: {time: string; activity: string}[]}

export interface TravelPlan {
    summary: string;
    stays: PlanStay[];
    transports?: PlanTransport[];
    cafes?: PlanCafe[];
    spots?: PlanSpot[];
    days: PlanDay[];
}

// 'AI 추천 결과' 페이지에서 고른 조합
export interface TripSelection {
    nights: number;
    stays: (PlanStay & {nights: number})[];
    transport: PlanTransport | null;
    cafes: PlanCafe[];
    spots: PlanSpot[];
}

// 채팅 답변 → 추천 결과 → 확정 일정 페이지로 넘기는 데이터
export interface TripDraft {
    requestText: string;  // 사용자가 보낸 요청 문장 (헤더 부제목)
    destination: string;
    duration?: string;    // 모달/요청에서 정한 기간 (예: "2박 3일")
    stayTheme?: string;
    plan: TravelPlan;
    selection?: TripSelection;
    scheduleKey?: string; // 확정 일정을 만든 선택 조합 - 같으면 다시 부르지 않는다
    scheduleDays?: PlanDay[];
}

// 백엔드 GET /api/trips 응답 (service/tripService.py list_mine)
export interface SavedTripSummary {
    id: string;
    title: string | null;
    destination: string | null;
    duration: string | null;
    createdAt: string;
}

export type TripStatus = 'CONFIRMED' | 'WISHLIST';

// 백엔드 GET /api/trips/{id} 응답 (service/tripService.py get_mine - 저장할 때 보낸 snapshot + id·status)
export interface SavedTrip {
    id: string;
    status: TripStatus;
    title: string;
    destination: string;
    duration: string;
    stays: TripSelection['stays'];
    transport: TripSelection['transport'];
    cafes: TripSelection['cafes'];
    spots: TripSelection['spots'];
    days: PlanDay[];
}

const STORAGE_KEY = 'leaveplan.tripDraft';

// 새로고침해도 페이지가 유지되게 sessionStorage에 둔다
export const saveTripDraft = (draft: TripDraft) => {
    try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
        // 저장이 막힌 환경이면 이번 화면 이동에서만 쓰고 넘어간다
    }
};

export const loadTripDraft = (): TripDraft | null => {
    try {
        const raw = sessionStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) as TripDraft : null;
    } catch {
        return null;
    }
};

// "2박 3일" / "2박3일" → 2, "당일치기" → 0
export const parseNights = (duration?: string) => {
    if (!duration) return null;
    if (duration.includes('당일')) return 0;
    const m = duration.match(/(\d+)\s*박/);
    return m ? Number(m[1]) : null;
};

export const durationLabel = (nights: number) => nights === 0 ? '당일치기' : `${nights}박${nights + 1}일`;
