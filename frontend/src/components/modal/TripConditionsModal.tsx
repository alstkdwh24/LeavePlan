import React, {useState} from 'react';
import './TripConditionsModal.css';

// 백엔드 schemas/MessageRequest.py 의 TripConditions 와 같은 키
export type TripConditionKey =
    'duration' | 'stayType' | 'stayTheme' | 'cafeMood' | 'spotType' | 'toDestination' | 'localTransport';

export type TripConditions = Partial<Record<TripConditionKey, string>>;

interface ConditionStep {
    key: TripConditionKey;
    title: string;
    emoji: string;
    subtitle: (ctx: {destination: string; origin: string | null}) => string;
    options: string[];
    keywords: RegExp; // 사용자가 채팅에 이미 적었으면 이 단계는 묻지 않는다
    multiple?: boolean; // 여러 개 고를 수 있는 단계 - 값은 ", "로 이어서 보낸다 (서버는 문자열 그대로 프롬프트에 넣는다)
}

const MULTI_SEPARATOR = ', ';

export const CONDITION_STEPS: ConditionStep[] = [
    {
        key: 'duration', title: '여행 기간은 어떻게 되세요?', emoji: '📅',
        subtitle: () => '하나를 골라주세요',
        options: ['당일치기', '1박 2일', '2박 3일', '3박 4일', '4박 5일 이상'],
        keywords: /당일|\d+\s*박/,
    },
    {
        key: 'stayType', title: '숙소 유형은 어떤 걸 원하세요?', emoji: '🛏️',
        subtitle: () => '요청에 숙소 유형이 없어서 여쭤봐요 · 여러 개 골라도 돼요',
        options: ['호텔', '리조트', '펜션·독채', '게스트하우스', '에어비앤비·민박'],
        keywords: /호텔|리조트|콘도|펜션|독채|게스트\s*하우스|에어비앤비|민박/,
        multiple: true,
    },
    {
        key: 'stayTheme', title: '숙소 테마를 골라주세요', emoji: '🏨',
        subtitle: () => '요청에 숙소 취향이 없어서 여쭤봐요 · 여러 개 골라도 돼요',
        options: ['오션뷰', '풀빌라', '감성 한옥', '미니멀 스테이', '해변 바로 앞'],
        keywords: /오션뷰|바다\s*뷰|풀빌라|한옥|미니멀|해변\s*바로/,
        multiple: true,
    },
    {
        key: 'cafeMood', title: '카페 분위기는요?', emoji: '☕',
        subtitle: () => '끌리는 분위기를 모두 골라주세요',
        options: ['루프탑 오션뷰', '조용한 숲속', '힙한 스페셜티', '베이커리 브런치', '로컬 감성'],
        keywords: /루프탑|숲속|스페셜티|베이커리|브런치|로컬\s*감성|카페\s*투어/,
        multiple: true,
    },
    {
        key: 'spotType', title: '관광지 유형은 어떤 걸 선호하세요?', emoji: '🗺️',
        subtitle: () => '가고 싶은 유형을 모두 골라주세요',
        options: ['자연 트레킹', '해변 드라이브', '전통 문화', '액티비티', '야경 스폿'],
        keywords: /트레킹|등산|오름|올레|드라이브|전통|문화|액티비티|야경/,
        multiple: true,
    },
    {
        key: 'toDestination', title: '출발지에서 {dest}까지 어떻게 이동하세요?', emoji: '✈️',
        subtitle: ({origin}) => origin ? `출발지: ${origin}` : '출발지를 확인하지 못했어요',
        options: ['비행기', '배 (여객선)', '자가용', '버스·KTX 연계'],
        keywords: /비행기|항공|여객선|배\s*타|자가용|자차|KTX|기차|고속버스/,
    },
    {
        key: 'localTransport', title: '현지에서 이동 수단은요?', emoji: '🚗',
        subtitle: ({destination}) => `${destination} 안에서 주로 이용할 수단`,
        options: ['렌터카', '대중교통·버스', '택시·카카오T', '전기자전거', '투어버스'],
        keywords: /렌터카|렌트|대중교통|시내버스|택시|카카오\s*T|자전거|투어버스/,
    },
];

// 요청 문장에 이미 들어있는 조건은 건너뛰고, 빠진 조건만 묻는다
export const getMissingSteps = (text: string): TripConditionKey[] =>
    CONDITION_STEPS.filter(step => !step.keywords.test(text)).map(step => step.key);

interface TripConditionsModalProps {
    stepKeys: TripConditionKey[];
    destination: string;
    origin: string | null;
    initialValues?: TripConditions;
    onClose: () => void;
    onSubmit: (conditions: TripConditions) => void;
}

const TripConditionsModal: React.FC<TripConditionsModalProps> = ({
                                                                     stepKeys,
                                                                     destination,
                                                                     origin,
                                                                     initialValues,
                                                                     onClose,
                                                                     onSubmit,
                                                                 }) => {
    const steps = CONDITION_STEPS.filter(step => stepKeys.includes(step.key));
    const [index, setIndex] = useState(0);
    const [values, setValues] = useState<TripConditions>(initialValues ?? {});

    const step = steps[index];
    const selected = values[step.key];
    const selectedList = selected ? selected.split(MULTI_SEPARATOR) : [];
    const isLast = index === steps.length - 1;

    // 복수 선택은 누를 때마다 넣고 빼며, 보기 순서대로 이어 붙인다 - 다 빼면 값을 지워 '다음'이 막힌다
    const handleSelect = (option: string) => setValues(prev => {
        if (!step.multiple) return {...prev, [step.key]: option};
        const current = prev[step.key]?.split(MULTI_SEPARATOR) ?? [];
        const next = step.options.filter(o => o === option ? !current.includes(o) : current.includes(o));
        return {...prev, [step.key]: next.length ? next.join(MULTI_SEPARATOR) : undefined};
    });

    const handleNext = () => {
        if (!selected) return;
        if (isLast) onSubmit(values);
        else setIndex(i => i + 1);
    };

    return (
        <div className="trip-cond-overlay" onClick={onClose}>
            <div className="trip-cond-panel" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
                <div className="trip-cond-top">
                    <span className="trip-cond-count">{index + 1} / {steps.length}</span>
                    <button className="trip-cond-close" onClick={onClose} aria-label="닫기">✕</button>
                </div>
                <div className="trip-cond-progress">
                    {steps.map((s, i) => (
                        <span key={s.key} className={`trip-cond-progress-bar${i <= index ? ' active' : ''}`}/>
                    ))}
                </div>

                <h2 className="trip-cond-title">
                    {step.title.replace('{dest}', destination)} <span aria-hidden="true">{step.emoji}</span>
                </h2>
                <p className="trip-cond-subtitle">{step.subtitle({destination, origin})}</p>

                <div className="trip-cond-options">
                    {step.options.map(option => (
                        <button
                            key={option}
                            className={`trip-cond-chip${selectedList.includes(option) ? ' selected' : ''}`}
                            aria-pressed={selectedList.includes(option)}
                            onClick={() => handleSelect(option)}
                        >
                            {option}
                        </button>
                    ))}
                </div>

                <div className="trip-cond-footer">
                    {index > 0 ? (
                        <button className="trip-cond-prev" onClick={() => setIndex(i => i - 1)}>이전</button>
                    ) : <span/>}
                    <button className="trip-cond-next" onClick={handleNext} disabled={!selected}>
                        {isLast ? '일정 만들기' : '다음'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default TripConditionsModal;
