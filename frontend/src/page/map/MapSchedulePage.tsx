import React, { useState } from 'react';
import './MapSchedulePage.css';

interface Props {
  onBack: () => void;
  onStayClick?: () => void;
}

const scheduleItems = [
  { time: '14:00', title: '오선뷰 풀빌라 체크인', tag: '숙소', tagColor: '#FF6B35', tagBg: '#FFF0EB', desc: '강릉 안목해변 · 바다 전망' },
  { time: '16:30', title: '안목해변 감성 카페',   tag: '카페', tagColor: '#3B82F6', tagBg: '#EBF3FF', desc: '동유리 오션뷰 · 시그니처 라떼' },
  { time: '18:30', title: '강릉 회센터 물회',     tag: '맛집', tagColor: '#22C55E', tagBg: '#EBFAF2', desc: '현지인 추천 · 도보 7분' },
  { time: '20:00', title: '경포호 야간 산책',     tag: '명소', tagColor: '#9B59B6', tagBg: '#F3EBFF', desc: '노을 · 야경 명소' },
];

const pins = [
  { x: 22, y: 68, num: 1 },
  { x: 42, y: 48, num: 2 },
  { x: 58, y: 57, num: 3 },
  { x: 75, y: 35, num: 4 },
];

const tabs = [
  { icon: '🏠', label: '홈' },
  { icon: '🗺️', label: '지도' },
  { icon: '📋', label: '일정' },
  { icon: '🔖', label: '저장' },
];

const MapSchedulePage: React.FC<Props> = ({ onBack, onStayClick }) => {
  const [activePin, setActivePin] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState(1);

  return (
    <div className="msp-bg">

      {/* ── 헤더 ── */}
      <div className="msp-header">
        <div className="msp-badge"><span className="msp-badge-dot" />LeavePlanner AI</div>
        <h1 className="msp-title">지도와 일정이 한 번에</h1>
        <p className="msp-sub">대화하듯 알려주면 AI가 숙소부터 동선까지 하루 코스로 짜드려요.</p>
        <div className="msp-tags">
          {['+ 바다뷰', '+ 감성 카페', '+ 맛집 투어'].map(t => (
            <button key={t} className="msp-tag">{t}</button>
          ))}
        </div>
      </div>

      {/* ── 지도 + 일정 ── */}
      <div className="msp-content">

        {/* 왼쪽: 지도 */}
        <div className="msp-map-wrap">
          <div className="msp-map">
            <div className="msp-block" style={{ top:'14%', left:'8%',  width:'36%', height:'11%' }} />
            <div className="msp-block" style={{ top:'14%', left:'52%', width:'28%', height:'11%' }} />
            <div className="msp-block" style={{ top:'42%', left:'52%', width:'34%', height:'14%' }} />
            <div className="msp-block" style={{ top:'62%', left:'8%',  width:'18%', height:'18%' }} />
            <div className="msp-block" style={{ top:'62%', left:'54%', width:'30%', height:'18%' }} />
            <div className="msp-road"  style={{ top:'27%', left:'8%',  width:'38%', height:'8%'  }} />
            <div className="msp-road"  style={{ top:'27%', left:'52%', width:'30%', height:'8%'  }} />
            <div className="msp-road"  style={{ top:'57%', left:'28%', width:'46%', height:'8%'  }} />
            <div className="msp-road"  style={{ top:'71%', left:'8%',  width:'24%', height:'8%'  }} />
            <div className="msp-road"  style={{ top:'71%', left:'54%', width:'32%', height:'8%'  }} />

            <svg className="msp-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline points="22,68 42,48 58,57 75,35" fill="none" stroke="#FF6B35" strokeWidth="0.9"/>
            </svg>

            {pins.map(pin => (
              <button
                key={pin.num}
                className={`msp-pin ${activePin === pin.num ? 'active' : ''}`}
                style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                onClick={() => setActivePin(activePin === pin.num ? null : pin.num)}
              >{pin.num}</button>
            ))}

            <button className="msp-loc-btn">현재 위치 기준</button>
            <div className="msp-route-card">
              <div className="msp-route-title">AI 추천 경로</div>
              <div className="msp-route-sub">4곳 · 이동 42분</div>
            </div>
          </div>
        </div>

        {/* 오른쪽: 일정 */}
        <div className="msp-schedule">
          <div className="msp-sch-head">
            <div>
              <div className="msp-day-title">Day 1 · 강릉 코스</div>
              <div className="msp-day-sub">지도 동선에 맞춘 일정</div>
            </div>
            <button className="msp-edit-btn">편집</button>
          </div>

          <div className="msp-summary">
            <div className="msp-sum-title">총 6시간 30분</div>
            <div className="msp-sum-sub">이동 42분 · 도보 18분 · 장소 4곳</div>
          </div>

          <div className="msp-timeline">
            {scheduleItems.map((item, i) => {
              const clickable = item.tag === '숙소' && !!onStayClick;
              return (
                <div key={i} className="msp-tl-item">
                  <div className="msp-tl-left">
                    <span className="msp-tl-time">{item.time}</span>
                    <div className="msp-tl-dot" />
                    {i < scheduleItems.length - 1 && <div className="msp-tl-line" />}
                  </div>
                  <div
                    className={`msp-tl-card ${clickable ? 'msp-tl-card-clickable' : ''}`}
                    onClick={clickable ? onStayClick : undefined}
                  >
                    <div className="msp-tl-title">{item.title}</div>
                    <div className="msp-tl-row">
                      <span className="msp-tl-tag" style={{ color: item.tagColor, background: item.tagBg }}>{item.tag}</span>
                      <span className="msp-tl-desc">{item.desc}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <button className="msp-back-btn" onClick={onBack}>← 메인으로</button>
        </div>
      </div>

      {/* ── 모바일 하단 탭바 ── */}
      <nav className="msp-tabbar">
        {tabs.map((tab, i) => (
          <button
            key={i}
            className={`msp-tab-item ${activeTab === i ? 'active' : ''}`}
            onClick={() => { setActiveTab(i); if (i === 0) onBack(); }}
          >
            <span className="msp-tab-icon">{tab.icon}</span>
            <span className="msp-tab-label">{tab.label}</span>
            {activeTab === i && <div className="msp-tab-dot" />}
          </button>
        ))}
      </nav>

    </div>
  );
};

export default MapSchedulePage;
