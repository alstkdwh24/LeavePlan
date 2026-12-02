import React, {useEffect, useRef, useState} from 'react';
import {useLocation, useNavigate} from 'react-router-dom';
import './AiSchedulePage.css';
import AppSidebar, {AppMenuKey} from '../../components/layout/AppSidebar';
import TripConditionsModal, {
    CONDITION_STEPS,
    getMissingSteps,
    TripConditionKey,
    TripConditions,
} from '../../components/modal/TripConditionsModal';
import {API_BASE_URL} from "../../config/api";
import {authFetch} from "../../config/auth";
import {saveTripDraft, TravelPlan} from "../../types/travelPlan";

interface AiSchedulePageProps {
    isLoggedIn?: boolean;
    onLoginClick?: () => void;
    onSignupClick?: () => void;
    onLogoClick?: () => void;
    onMyPageClick?: () => void;
    onLogout?: () => void;
    onNavigateMenu?: (key: AppMenuKey) => void;
}

// 여행 조건을 묻는 흐름 - 요청 문장, 물어볼 단계, 고른 값
interface TripRequest {
    text: string;
    destination: string;
    stepKeys: TripConditionKey[];
    conditions?: TripConditions;
}

interface ChatMessage {
    id: string;
    text: string;
    sender: 'user' | 'ai'; // 누가 보낸 메시지인지 - 말풍선 위치/색을 나누는 기준
    kind?: 'text' | 'askConditions' | 'result'; // askConditions: '여행 조건 선택하기' 버튼, result: AI 추천 완료 카드 + 일정
    status?: 'loading' | 'done' | 'error'; // result 일정을 받아오는 상태
    request?: TripRequest;
    plan?: TravelPlan;
    answer?: string;
}

const DESTINATIONS = ['제주', '부산', '강릉', '여수', '경주', '속초', '전주', '통영', '남해', '서울', '인천'];

// 여행 일정 요청인지 - 이런 요청이면 바로 보내지 않고 빠진 조건부터 묻는다
const isTripRequest = (text: string) => /일정|여행|코스|짜줘|계획/.test(text);
const findDestination = (text: string) => DESTINATIONS.find(d => text.includes(d)) ?? '여행지';

// 모달에서 고른 조건을 요청 문장 뒤에 붙여서 보낸다
const CONDITIONS_MARK = '\n\n[여행 조건]';
const withConditions = (request: TripRequest) => {
    const lines = CONDITION_STEPS
        .filter(step => request.conditions?.[step.key])
        .map(step => `- ${step.title.replace('{dest}', request.destination)} ${request.conditions![step.key]}`);
    return lines.length ? `${request.text}${CONDITIONS_MARK}\n${lines.join('\n')}` : request.text;
};

// 백엔드 GET /api/conversations/{id}/messages 응답 (service/conversationService.py)
interface StoredMessage {
    id: string;
    type: 'USER' | 'LLM' | null;
    text: string;
    plan: TravelPlan | null;
}

// 저장된 메시지를 화면용으로 바꾼다 - 일정 카드(plan)는 바로 앞 사용자 요청으로 카드 제목을 다시 만든다
const toChatMessages = (stored: StoredMessage[]): ChatMessage[] => {
    let lastUserText = '';
    return stored.map(m => {
        if (m.type === 'USER') {
            lastUserText = m.text;
            return {id: m.id, text: m.text.split(CONDITIONS_MARK)[0], sender: 'user'};
        }
        if (m.plan) {
            const request: TripRequest = {
                text: lastUserText.split(CONDITIONS_MARK)[0],
                destination: findDestination(lastUserText),
                stepKeys: [],
            };
            return {id: m.id, text: m.text, sender: 'ai', kind: 'result', status: 'done', request, plan: m.plan, answer: m.text};
        }
        return {id: m.id, text: m.text, sender: 'ai'};
    });
};

const SendIcon: React.FC = () => (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M9.33333 12.6667L14 8L9.33333 3.33333M14 8H2" stroke="white" strokeWidth="1.33333"
              strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);

// AI 답변 요약 카드 (다크) - 제목 / 요약 한 줄 / 가장 추천하는 숙소 2곳
const PlanSummaryCard: React.FC<{title: string; meta: string[]; stays: TravelPlan['stays']}> = ({title, meta, stays}) => (
    <div className="ai-plan-card">
        <div className="ai-plan-badge-row">
            <div className="ai-plan-badge"><span className="ai-plan-badge-dot"/>AI 추천 완료</div>
            <span className="ai-plan-open">후보 보고 바꾸기 ›</span>
        </div>
        <div className="ai-plan-title">{title}</div>
        {meta.length > 0 && <div className="ai-plan-meta">{meta.join(' · ')}</div>}
        {stays.length > 0 && (
            <div className="ai-plan-stays">
                {stays.slice(0, 2).map(stay => (
                    <div className="ai-plan-stay" key={stay.name}>
                        <div className="ai-plan-stay-name">{stay.name}</div>
                        <div className="ai-plan-stay-price">{stay.price}</div>
                    </div>
                ))}
            </div>
        )}
    </div>
);

// DAY 일정 - 날짜 탭으로 하루씩 전환해서 보여준다
const DayCards: React.FC<{days: TravelPlan['days']}> = ({days}) => {
    const [activeIndex, setActiveIndex] = useState(0);
    const day = days[Math.min(activeIndex, days.length - 1)];
    if (!day) return null;

    return (
        // 탭/이전·다음을 눌러도 답변 클릭(추천 결과 페이지로 이동)이 되지 않게 막는다
        <div className="ai-chat-itinerary-card" onClick={e => e.stopPropagation()}>
            {days.length > 1 && (
                <div className="ai-chat-day-tabs" role="tablist">
                    {days.map((d, i) => (
                        <button
                            key={d.day}
                            role="tab"
                            aria-selected={i === activeIndex}
                            className={`ai-chat-day-tab${i === activeIndex ? ' active' : ''}`}
                            onClick={() => setActiveIndex(i)}
                        >
                            DAY {d.day}
                        </button>
                    ))}
                </div>
            )}
            <div className="ai-chat-itinerary-label">DAY {day.day} 일정</div>
            <div className="ai-chat-itinerary-list">
                {day.items.map(item => (
                    <div className="ai-chat-itinerary-row" key={`${item.time}-${item.activity}`}>
                        <span className="ai-chat-itinerary-time">{item.time}</span>
                        <span className="ai-chat-itinerary-activity">{item.activity}</span>
                    </div>
                ))}
            </div>
            {days.length > 1 && (
                <div className="ai-chat-day-nav">
                    <button className="ai-chat-day-nav-btn" disabled={activeIndex === 0}
                            onClick={() => setActiveIndex(i => i - 1)}>‹ 이전 날</button>
                    <span className="ai-chat-day-nav-count">{activeIndex + 1} / {days.length}</span>
                    <button className="ai-chat-day-nav-btn" disabled={activeIndex === days.length - 1}
                            onClick={() => setActiveIndex(i => i + 1)}>다음 날 ›</button>
                </div>
            )}
        </div>
    );
};

// AI 답변 - 한 줄 소개 말풍선 + DAY 일정 카드 (숙소는 위의 AI 추천 완료 카드에서 보여준다)
const PlanDetail: React.FC<{plan: TravelPlan}> = ({plan}) => (
    <>
        <div className="ai-chat-bubble ai-chat-bubble-ai">{plan.summary}</div>
        <DayCards days={plan.days}/>
    </>
);

// 요약 카드 제목 / 한 줄 요약 - 모달에서 고른 조건(없으면 요청 문장)과 받은 일정으로 만든다
const requestDuration = (request: TripRequest) =>
    request.conditions?.duration ?? request.text.match(/당일치기|\d+\s*박\s*\d+\s*일/)?.[0];

const summaryTitle = (request: TripRequest) =>
    [request.destination, request.conditions?.stayTheme, requestDuration(request)].filter(Boolean).join(' ');

const summaryMeta = (plan: TravelPlan) => [
    plan.stays.length ? `숙소 후보 ${plan.stays.length}곳` : null,
    plan.cafes?.length ? `카페 ${plan.cafes.length}곳` : null,
    plan.days.length ? `DAY 1~${plan.days.length} 일정` : null,
].filter((v): v is string => !!v);

// 새로 고침하거나 추천 결과 페이지에 다녀와도 대화가 남아 있게 sessionStorage에 둔다
const CHAT_STORAGE_KEY = 'leaveplan.chatMessages';
const ACTIVE_CONVERSATION_KEY = 'leaveplan.activeConversationId';
const PENDING_TEXT = '답변을 작성하고 있어요...';

const loadActiveConversationId = (): string | null => {
    try {
        return sessionStorage.getItem(ACTIVE_CONVERSATION_KEY);
    } catch {
        return null;
    }
};

const loadChatMessages = (): ChatMessage[] => {
    try {
        const raw = sessionStorage.getItem(CHAT_STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
};

const AiSchedulePage: React.FC<AiSchedulePageProps> = ({
                                                           isLoggedIn,
                                                           onLoginClick,
                                                           onSignupClick,
                                                           onLogoClick,
                                                           onMyPageClick,
                                                           onLogout,
                                                           onNavigateMenu,
                                                       }) => {
    const navigate = useNavigate();
    const location = useLocation();
    // 다른 페이지 사이드바에서 대화를 눌러 들어오면 location.state.conversationId 로 온다
    const requestedConversationId = (location.state as {conversationId?: string} | null)?.conversationId ?? null;
    // null = 아직 서버에 없는 새 대화 (첫 메시지를 보내면 서버가 만들어 id를 알려 준다)
    const [activeConversationId, setActiveConversationId] = useState<string | null>(
        () => requestedConversationId ?? loadActiveConversationId());
    const [activeConversationTitle, setActiveConversationTitle] = useState<string | null>(null);
    const [conversationsVersion, setConversationsVersion] = useState(0);
    const [historyStatus, setHistoryStatus] = useState<'idle' | 'loading' | 'error'>('idle');
    const openRequestRef = useRef(0); // 대화를 빠르게 바꿔 눌렀을 때 늦게 온 이전 응답을 버리기 위한 번호
    const [inputValue, setInputValue] = useState('');
    const [extraMessages, setExtraMessages] = useState<ChatMessage[]>(
        () => requestedConversationId ? [] : loadChatMessages());
    const [originAddress, setOriginAddress] = useState<string | null>(null); // 출발지 주소 (내 위치)
    const [originStatus, setOriginStatus] = useState<'loading' | 'done' | 'failed'>('loading');
    // 조건 모달 - 어떤 메시지의 조건을 고르는 중인지 (null이면 닫힘)
    const [conditionTarget, setConditionTarget] = useState<{messageId: string; request: TripRequest} | null>(null);
    const messagesEndRef = useRef<HTMLDivElement | null>(null);

    const firstTrip = extraMessages.find(m => m.request)?.request;
    const conversationTitle = firstTrip ? `${firstTrip.destination} 여행일정` : (activeConversationTitle ?? '새 대화');

    useEffect(() => {
        try {
            if (activeConversationId) sessionStorage.setItem(ACTIVE_CONVERSATION_KEY, activeConversationId);
            else sessionStorage.removeItem(ACTIVE_CONVERSATION_KEY);
        } catch {
            // 저장이 막힌 환경이면 넘어간다
        }
    }, [activeConversationId]);

    // 사이드바에서 고른 대화의 이전 메시지를 서버에서 불러온다
    const openConversation = async (conversationId: string, title?: string) => {
        const requestNo = ++openRequestRef.current;
        setActiveConversationId(conversationId);
        setActiveConversationTitle(title ?? null);
        setConditionTarget(null);
        setExtraMessages([]);
        setHistoryStatus('loading');
        try {
            const res = await authFetch(`${API_BASE_URL}/api/conversations/${encodeURIComponent(conversationId)}/messages`);
            if (!res.ok) throw new Error('대화 불러오기 실패');
            const stored: StoredMessage[] = await res.json();
            if (requestNo !== openRequestRef.current) return;
            setExtraMessages(toChatMessages(stored));
            setHistoryStatus('idle');
        } catch {
            if (requestNo !== openRequestRef.current) return;
            setHistoryStatus('error');
        }
    };

    // 다른 페이지에서 대화를 골라 들어온 경우 그 대화를 연다 (state는 한 번 쓰고 비운다)
    useEffect(() => {
        if (!requestedConversationId) return;
        openConversation(requestedConversationId);
        navigate('.', {replace: true, state: null});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
        try {
            // 답변 대기 중인 말풍선은 저장하지 않는다 (돌아왔을 때 계속 기다리는 것처럼 보이지 않게)
            sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(
                extraMessages.filter(m => m.status !== 'loading' && m.text !== PENDING_TEXT)));
        } catch {
            // 저장이 막힌 환경이면 넘어간다
        }
    }, [extraMessages]);

    // 페이지에 들어오면 브라우저 위치 권한으로 현재 위치(위도/경도)를 받고, 백엔드에서 주소로 변환
    const loadOrigin = () => {
        if (!navigator.geolocation) {
            setOriginStatus('failed');
            return;
        }
        setOriginStatus('loading');
        navigator.geolocation.getCurrentPosition(
            async ({coords}) => {
                try {
                    const res = await fetch(
                        `${API_BASE_URL}/api/location/address?lat=${coords.latitude}&lng=${coords.longitude}`
                    );
                    if (!res.ok) throw new Error('주소 변환 실패');
                    const data: {address: string} = await res.json();
                    setOriginAddress(data.address);
                    setOriginStatus('done');
                } catch {
                    setOriginStatus('failed');
                }
            },
            () => setOriginStatus('failed'), // 사용자가 위치 권한을 거부했거나 위치를 못 찾은 경우
            {timeout: 10000},
        );
    };

    useEffect(() => {
        loadOrigin();
    }, []);

    const handleNewChat = () => {
        openRequestRef.current++; // 불러오던 대화가 있으면 그 응답은 버린다
        setActiveConversationId(null);
        setActiveConversationTitle(null);
        setHistoryStatus('idle');
        setExtraMessages([]);
        setInputValue('');
        try {
            sessionStorage.removeItem(CHAT_STORAGE_KEY);
        } catch {
            // 무시
        }
        setConditionTarget(null);
    };

    // 서버에 보내고 답변을 받아온다 - plan이 오면 카드, 아니면 answer 텍스트
    const requestAnswer = async (text: string, conditions?: TripConditions, destination?: string) => {
        const res = await authFetch(API_BASE_URL + '/api/messages', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                conversationId: activeConversationId, // null이면 서버가 새 대화를 만든다
                text,
                destination, // 있으면 서버가 이 지역의 DB 숙소 중에서 고르게 한다 (예약·결제용)
                origin: originAddress, // 출발지 - 위치를 못 받았으면 null
                conditions, // 있으면 서버가 카드용 plan(JSON)으로 답한다
            }),
        });
        if (res.status === 401) throw new Error('login');
        if (!res.ok) throw new Error('전송 실패');
        const saved = await res.json() as {
            id: string; conversationId: string; conversationTitle: string | null;
            text: string; answer: string; plan?: TravelPlan;
        };
        // 새 대화였으면 서버가 만든 대화로 이어 가고, 사이드바 목록(최근 순)을 다시 불러온다
        if (saved.conversationId !== activeConversationId) {
            setActiveConversationId(saved.conversationId);
            setActiveConversationTitle(saved.conversationTitle);
        }
        setConversationsVersion(v => v + 1);
        return saved;
    };

    const sendErrorMessage = (err: unknown) =>
        err instanceof Error && err.message === 'login' ? '로그인하면 AI와 대화할 수 있어요' : '메시지 전송에 실패했어요';

    const handleSend = async () => {
        const text = inputValue.trim(); // (채팅 입력창에 타이핑된 state 값)의 앞뒤 공백을 제거해서 text에 담음
        if (!text) return; // text가 빈 문자열이면 함수를 그대로 종료 - 빈 메시지 전송 방지

        const tempId = `${Date.now()}`
        const aiTempId = `${tempId}-ai`;
        setInputValue('');

        // 여행 일정 요청인데 빠진 조건이 있으면, 바로 보내지 않고 조건 모달부터 띄운다
        // (모달을 닫아도 말풍선의 '여행 조건 선택하기'로 다시 열 수 있게 말풍선도 남긴다)
        const stepKeys = getMissingSteps(text);
        if (isTripRequest(text) && stepKeys.length > 0) {
            const request: TripRequest = {text, destination: findDestination(text), stepKeys};
            setExtraMessages(prev => [
                ...prev,
                {id: tempId, text, sender: 'user'},
                {
                    id: aiTempId, sender: 'ai', kind: 'askConditions',
                    text: '좋아요! 몇 가지만 골라주시면 딱 맞는 일정을 만들어 드릴게요 😊',
                    request,
                },
            ]);
            setConditionTarget({messageId: aiTempId, request});
            return;
        }

        // 내 메시지 + AI 답변 대기 말풍선을 함께 추가
        setExtraMessages(prev => [
            ...prev,
            {id: tempId, text, sender: 'user'},
            {id: aiTempId, text: PENDING_TEXT, sender: 'ai'},
        ]);

        try {
            const saved = await requestAnswer(text);
            // 임시 id를 서버가 준 진짜 id 로 교체하고, 대기 말풍선을 실제 AI 답변으로 교체
            setExtraMessages(prev => prev.map(m => {
                if (m.id === tempId) return {...m, id: saved.id};
                if (m.id === aiTempId) return {id: `${saved.id}-ai`, text: saved.answer, sender: 'ai', plan: saved.plan};
                return m;
            }));
        } catch (err) {
            // 실패하면 내 메시지와 대기 말풍선을 화면에서 제거
            setExtraMessages(prev => prev.filter(m => m.id !== tempId && m.id !== aiTempId))
            alert(sendErrorMessage(err));
        }
    };

    // 모달에서 '일정 만들기' - 해당 말풍선을 결과로 바꾼다
    const handleConditionsSubmit = async (conditions: TripConditions) => {
        if (!conditionTarget) return;
        const {messageId} = conditionTarget;
        const request = {...conditionTarget.request, conditions};
        setConditionTarget(null);

        setExtraMessages(prev => prev.map(m => m.id === messageId
            ? {...m, kind: 'result', request, status: 'loading', plan: undefined, answer: undefined}
            : m));

        try {
            const saved = await requestAnswer(withConditions(request), conditions, request.destination);
            setExtraMessages(prev => prev.map(m => m.id === messageId
                ? {...m, status: 'done', plan: saved.plan, answer: saved.answer}
                : m));
        } catch {
            setExtraMessages(prev => prev.map(m => m.id === messageId ? {...m, status: 'error'} : m));
        }
    };

    const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSend();
    };

    const openConditions = (msg: ChatMessage) =>
        msg.request && setConditionTarget({messageId: msg.id, request: msg.request});

    const renderAiMessage = (msg: ChatMessage) => {
        if (msg.kind === 'askConditions') {
            return (
                <div className="ai-chat-bubble ai-chat-bubble-ai" key={msg.id}>
                    {msg.text}
                    <button className="ai-chat-bubble-action" onClick={() => openConditions(msg)}>여행 조건 선택하기</button>
                </div>
            );
        }

        if (msg.kind === 'result' && msg.request) {
            if (msg.status === 'loading') {
                return <div className="ai-chat-bubble ai-chat-bubble-ai" key={msg.id}>일정을 만들고 있어요...</div>;
            }
            if (msg.status === 'error') {
                return (
                    <div className="ai-chat-bubble ai-chat-bubble-ai" key={msg.id}>
                        일정을 만들지 못했어요. 조건을 확인하고 다시 시도해 주세요.
                        <button className="ai-chat-bubble-action" onClick={() => openConditions(msg)}>조건 수정하기</button>
                    </div>
                );
            }
            const plan = msg.plan;
            const request = msg.request;
            // 답변을 누르면 숙소·교통·카페·관광지 후보를 보고 바꿀 수 있는 'AI 추천 결과' 페이지로 이동
            const openPlan = () => {
                if (!plan) return;
                saveTripDraft({
                    requestText: request.text,
                    destination: request.destination,
                    duration: requestDuration(request),
                    stayTheme: request.conditions?.stayTheme,
                    plan,
                });
                navigate('/trip/result');
            };
            return (
                <div className={`ai-chat-response-group${plan ? ' clickable' : ''}`} key={msg.id} onClick={openPlan}>
                    {msg.plan ? (
                        <>
                            <PlanSummaryCard title={summaryTitle(msg.request)}
                                             meta={summaryMeta(msg.plan)}
                                             stays={msg.plan.stays}/>
                            <PlanDetail plan={msg.plan}/>
                        </>
                    ) : msg.answer && <div className="ai-chat-bubble ai-chat-bubble-ai">{msg.answer}</div>}
                </div>
            );
        }

        return msg.plan ? (
            <div className="ai-chat-response-group" key={msg.id}>
                <PlanDetail plan={msg.plan}/>
            </div>
        ) : <div className="ai-chat-bubble ai-chat-bubble-ai" key={msg.id}>{msg.text}</div>;
    };

    return (
        <div className="ai-chat-page">
            <AppSidebar
                variant="both"
                activeConversationId={activeConversationId}
                conversationsVersion={conversationsVersion}
                onLogoClick={onLogoClick}
                onNewChat={handleNewChat}
                onOpenChat={openConversation}
                onNavigateMenu={onNavigateMenu}
                onLogout={onLogout}
            />

            <div className="ai-chat-main">
                <header className="ai-chat-header">
                    <span className="ai-chat-conversation-title">{conversationTitle}</span>
                    <div className="ai-chat-header-right">
                        {isLoggedIn ? (
                            <div className="ai-chat-auth">
                                <button className="ai-chat-btn ai-chat-btn-outline" onClick={onMyPageClick}>마이페이지
                                </button>
                                <button className="ai-chat-btn ai-chat-btn-solid" onClick={onLogout}>로그아웃</button>
                            </div>
                        ) : (
                            <div className="ai-chat-auth">
                                <button className="ai-chat-btn ai-chat-btn-outline" onClick={onLoginClick}>로그인</button>
                                <button className="ai-chat-btn ai-chat-btn-solid" onClick={onSignupClick}>회원가입</button>
                            </div>
                        )}
                    </div>
                </header>

                <div className="ai-chat-body">
                    <div className="ai-chat-bubble ai-chat-bubble-ai">
                        안녕하세요! 여행 스타일, 지역, 일정을 말해주시면 숙소부터 일정까지 한번에 짜드릴게요.
                    </div>

                    {historyStatus === 'loading' && (
                        <div className="ai-chat-bubble ai-chat-bubble-ai">이전 대화를 불러오고 있어요...</div>
                    )}
                    {historyStatus === 'error' && activeConversationId && (
                        <div className="ai-chat-bubble ai-chat-bubble-ai">
                            이전 대화를 불러오지 못했어요.
                            <button className="ai-chat-bubble-action"
                                    onClick={() => openConversation(activeConversationId, activeConversationTitle ?? undefined)}>
                                다시 불러오기
                            </button>
                        </div>
                    )}

                    {extraMessages.map(msg => msg.sender === 'user' ? (
                        <div className="ai-chat-row ai-chat-row-user" key={msg.id}>
                            <div className="ai-chat-bubble ai-chat-bubble-user">{msg.text}</div>
                        </div>
                    ) : renderAiMessage(msg))}
                    <div ref={messagesEndRef}/>
                </div>

                <div className="ai-chat-input-bar">
                    <div className="ai-chat-origin">
                        <span className="ai-chat-origin-label">출발지</span>
                        {originStatus === 'loading' && <span className="ai-chat-origin-muted">내 위치를 찾고 있어요...</span>}
                        {originStatus === 'done' && <span className="ai-chat-origin-address">{originAddress}</span>}
                        {originStatus === 'failed' && (
                            <>
                                <span className="ai-chat-origin-muted">위치를 가져오지 못했어요</span>
                                <button className="ai-chat-origin-retry" onClick={loadOrigin}>다시 시도</button>
                            </>
                        )}
                    </div>
                    <div className="ai-chat-input-box">
                        <input
                            className="ai-chat-input"
                            type="text"
                            placeholder="일정, 숙소, 교통을 자유롭게 물어보세요"
                            value={inputValue}
                            onChange={e => setInputValue(e.target.value)}
                            onKeyDown={handleInputKeyDown}
                        />
                        <button className="ai-chat-send-btn" onClick={handleSend} aria-label="전송">
                            <SendIcon/>
                        </button>
                    </div>
                </div>
            </div>

            {conditionTarget && (
                <TripConditionsModal
                    stepKeys={conditionTarget.request.stepKeys}
                    destination={conditionTarget.request.destination}
                    origin={originAddress}
                    initialValues={conditionTarget.request.conditions}
                    onClose={() => setConditionTarget(null)}
                    onSubmit={handleConditionsSubmit}
                />
            )}
        </div>
    );
};

export default AiSchedulePage;
