import { useEffect, useRef, useState } from 'react';
import { socket } from './socket';
import type { GameState, Msg, Role, Settings } from './types';
import { ROLE_KO, hueStyle } from './types';
import { AVATAR, CARD, Crown, Pot, THUMB } from './art';
import Chat from './Chat';

interface Props { s: GameState; chat: Msg[]; onLeave: () => void; notify: (t: string) => void }

type CountKey = 'mafiaCount' | 'policeCount' | 'doctorCount' | 'mediumCount' | 'politicianCount' | 'loverCount';
type TimeKey = 'dayTime' | 'nightTime' | 'voteTime' | 'defenseTime' | 'finalTime';
type RuleKey = 'doctorSelfHeal' | 'doctorNoRepeat' | 'specialsKnow';

// 직업 카드 6장(2행 3열). min·max 는 서버가 받아 주는 범위와 같다.
const ROLE_CARDS: { role: Exclude<Role, 'citizen'>; key: CountKey; min: number; max: number; unit: string; does: string }[] = [
  { role: 'mafia', key: 'mafiaCount', min: 1, max: 14, unit: '명', does: '밤마다 한 명을 제거' },
  { role: 'police', key: 'policeCount', min: 0, max: 10, unit: '명', does: '밤마다 한 명을 조사' },
  { role: 'doctor', key: 'doctorCount', min: 0, max: 10, unit: '명', does: '밤마다 한 명을 보호' },
  { role: 'medium', key: 'mediumCount', min: 0, max: 1, unit: '명', does: '죽은 감자와 대화' },
  { role: 'politician', key: 'politicianCount', min: 0, max: 1, unit: '명', does: '2표 · 투표로 안 죽음' },
  { role: 'lover', key: 'loverCount', min: 0, max: 1, unit: '쌍', does: '연인 대신 습격당함' },
];
const TIMES: { key: TimeKey; label: string; img: string; min: number; max: number; step: number }[] = [
  { key: 'dayTime', label: '낮 토론', img: THUMB.day, min: 10, max: 300, step: 10 },
  { key: 'nightTime', label: '밤 차례', img: THUMB.night, min: 10, max: 120, step: 5 },
  { key: 'voteTime', label: '지목 투표', img: THUMB.court, min: 10, max: 120, step: 5 },
  { key: 'defenseTime', label: '최후 변론', img: THUMB.defense, min: 5, max: 60, step: 5 },
  { key: 'finalTime', label: '찬반 투표', img: THUMB.vote, min: 5, max: 60, step: 5 },
];
const REVEALS: [Settings['reveal'], string][] = [['none', '비공개'], ['mafia', '마피아 여부만'], ['role', '직업 공개']];
// [설정, 짧은 이름, 풀어 쓴 설명]
const RULES: [RuleKey, string, string][] = [
  ['doctorSelfHeal', '의사 자가 치유', '의사가 자기 자신도 보호할 수 있습니다.'],
  ['doctorNoRepeat', '의사 연속 보호 금지', '의사가 같은 감자를 두 밤 연속으로 보호할 수 없습니다.'],
  ['specialsKnow', '경찰·의사끼리 서로 알림', '경찰이 여러 명이면 경찰끼리, 의사가 여러 명이면 의사끼리 서로 누구인지 압니다.'],
];

// − 값 + : 방장만 누를 수 있고, 나머지는 값만 본다
function Stepper({ label, value, text, min, max, step = 1, can, onChange }: {
  label: string; value: number; text: string; min: number; max: number; step?: number; can: boolean; onChange: (v: number) => void;
}) {
  return (
    <div className="stepper">
      {can && <button className="step" aria-label={`${label} 줄이기`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>}
      <b>{text}</b>
      {can && <button className="step" aria-label={`${label} 늘리기`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>}
    </div>
  );
}

export default function Lobby({ s, chat, onLeave, notify }: Props) {
  const isHost = s.hostId === s.me;
  const n = s.players.length;

  // 방장이 버튼을 빠르게 여러 번 눌러도 한 번씩 다 반영되도록, 서버 응답이 오기 전까지는 누른 값을 먼저 보여 준다
  const [local, setLocal] = useState<Partial<Settings>>({});
  const clearLocal = useRef(0);
  useEffect(() => () => clearTimeout(clearLocal.current), []);
  const st: Settings = isHost ? { ...s.settings, ...local } : s.settings;
  const set = (patch: Partial<Settings>) => {
    setLocal((l) => ({ ...l, ...patch }));
    socket.emit('room:settings', patch);
    clearTimeout(clearLocal.current);
    clearLocal.current = window.setTimeout(() => setLocal({}), 1200);
  };

  // 직업별 실제 인원: 직접 정한 값이 있으면 그 값, 없으면(자동) 서버가 인원수에 맞춰 계산한 값
  const countOf = (r: (typeof ROLE_CARDS)[number]) => (st[r.key] >= r.min ? st[r.key] : s.plan[r.role]);
  const specials = ROLE_CARDS.reduce((sum, r) => sum + countOf(r) * (r.role === 'lover' ? 2 : 1), 0);
  const mafia = countOf(ROLE_CARDS[0]);
  const problem = n < s.minPlayers ? null
    : specials > n ? '직업 수가 참가 인원보다 많습니다. 직업을 줄여 주세요.'
    : mafia * 2 >= n ? '마피아는 전체 인원의 절반보다 적어야 합니다.'
    : null;

  const start = () =>
    socket.emit('game:start', {}, (r: { ok: boolean; error?: string }) => !r.ok && notify(r.error ?? '시작할 수 없습니다.'));

  return (
    <div className="lobby">
      <header className="topbar">
        <div className="room">
          <span className="brand-mini">감자 마피아</span>
          <span className="room-label">방 코드</span>
          <span className="room-code">{s.code}</span>
          <button className="small" onClick={() => navigator.clipboard?.writeText(s.code).then(() => notify('코드를 복사했습니다.'))}>복사</button>
        </div>
        <button className="small" onClick={onLeave}>나가기</button>
      </header>

      <div className="lobby-grid">
        <section className="card people">
          <h2>참가자 <small className="muted">{n}/{s.maxPlayers}</small></h2>
          <div className={`plist ${n > 14 ? 'many' : ''}`}>
            {s.players.map((p) => (
              <div key={p.id} className={`prow ${p.connected ? '' : 'off'} ${p.id === s.me ? 'me' : ''}`} style={hueStyle(p.color)}>
                <Pot src={AVATAR.plain} />
                <span className="pname pc">{p.nick}</span>
                {p.host && <Crown />}
                {!p.connected && <span className="ptag">끊김</span>}
                {p.id === s.me && <span className="ptag me">나</span>}
              </div>
            ))}
          </div>
        </section>

        <section className="card settings">
          <h2>게임 설정 {!isHost && <small className="muted">방장만 바꿀 수 있어요</small>}</h2>
          <div className="set-body">
            <h3>직업 <small>{isHost ? '자동은 인원수에 맞춰 정해집니다' : ''}</small></h3>
            <div className="roles">
              {ROLE_CARDS.map((r) => {
                const c = countOf(r);
                const auto = st[r.key] < r.min;
                return (
                  <div key={r.role} title={`${ROLE_KO[r.role]}: ${r.does}`} className={`rcard ${r.role} ${c ? '' : 'none'}`}>
                    <div className="rcard-photo">
                      <img src={CARD[r.role]} alt="" draggable={false} />
                      {isHost
                        ? <button className={`rcard-auto ${auto ? 'on' : ''}`} aria-pressed={auto} title="인원수에 맞춰 자동으로 정하기" onClick={() => set({ [r.key]: -1 })}>자동</button>
                        : auto && <span className="rcard-auto on">자동</span>}
                      <div className="rcard-text"><b>{ROLE_KO[r.role]}</b><span>{r.does}</span></div>
                    </div>
                    <div className="rcard-ctl">
                      <Stepper label={ROLE_KO[r.role]} value={c} text={c ? `${c}${r.unit}` : '없음'} min={r.min} max={r.max} can={isHost} onChange={(v) => set({ [r.key]: v })} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={`rest ${problem ? 'bad' : ''}`}>
              <Pot src={AVATAR.citizen} />
              {problem ?? <span>나머지 <b>{Math.max(0, n - specials)}명</b>은 시민 감자가 됩니다</span>}
            </div>

            <h3>시간</h3>
            <div className="times">
              {TIMES.map((t) => (
                <div key={t.key} className="ttile">
                  <Pot src={t.img} />
                  <span className="ttile-label">{t.label}</span>
                  <Stepper label={t.label} value={st[t.key]} text={`${st[t.key]}초`} min={t.min} max={t.max} step={t.step} can={isHost} onChange={(v) => set({ [t.key]: v })} />
                </div>
              ))}
            </div>

            <h3>규칙</h3>
            <div className="rule-row">
              <span>사망 시 정체 공개</span>
              <div className="seg" role="radiogroup" aria-label="사망 시 정체 공개">
                {REVEALS.map(([v, label]) => (
                  <button key={v} role="radio" aria-checked={st.reveal === v} className={st.reveal === v ? 'on' : ''} disabled={!isHost} onClick={() => set({ reveal: v })}>{label}</button>
                ))}
              </div>
            </div>
            <div className="toggles">
              {RULES.map(([k, label, tip]) => (
                <label key={k} title={tip} className={`toggle ${st[k] ? 'on' : ''} ${isHost ? '' : 'locked'}`}>
                  <input type="checkbox" disabled={!isHost} checked={st[k]} onChange={(e) => set({ [k]: e.target.checked })} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="set-foot">
            {isHost ? (
              <button className="primary" disabled={n < s.minPlayers} onClick={start}>
                {n < s.minPlayers ? `게임 시작 (최소 ${s.minPlayers}명 필요)` : '게임 시작'}
              </button>
            ) : (
              <p className="muted">방장이 게임을 시작하기를 기다리는 중…</p>
            )}
          </div>
        </section>

        <Chat s={s} chat={chat} />
      </div>
    </div>
  );
}
