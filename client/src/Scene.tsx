import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { GameState, Phase } from './types';
import { BG } from './art';
import './scene.css';

export type SceneKey = keyof typeof BG;

// 단계마다 어느 배경 앞에 서는가. 게임 밖(첫 화면)은 밤의 광장.
export function sceneFor(phase: Phase | undefined, winner: 'citizen' | 'mafia' | null): SceneKey {
  switch (phase) {
    case 'lobby': case 'morning': case 'day': return 'day';
    case 'nominate': case 'execution': return 'court';
    case 'defense': return 'defense';
    case 'final': return 'vote';
    case 'over': return winner === 'citizen' ? 'day' : 'night';
    default: return 'night';
  }
}
export const isDark = (k: SceneKey) => k === 'night' || k === 'defense';

// ── 결정적 난수 (렌더마다 같은 그림이 나오도록)
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f1 = (n: number) => Math.round(n * 10) / 10;

// 아래 좌표는 모두 배경 사진을 1600x900 으로 놓았을 때의 위치다.
// 사진(object-fit: cover)과 SVG(slice)가 똑같이 잘리므로 화면 비율이 달라도 어긋나지 않는다.
const MOON = { x: 1103, y: 130 };
const LAMPS: [number, number][] = [[360, 562], [642, 557], [709, 553], [903, 558], [962, 554], [1056, 551], [1296, 563]];
const STARS = (() => {
  const r = rng(11);
  const out: { x: number; y: number; s: number; d: number; t: number }[] = [];
  while (out.length < 34) {
    const x = 270 + r() * 1100, y = 8 + r() * 262;
    if (y > 85 && x > 715 && x < 885) continue;                 // 시계탑
    if (Math.hypot(x - MOON.x, y - MOON.y) < 80) continue;      // 달
    out.push({ x: f1(x), y: f1(y), s: f1(0.9 + r() * 1.5), d: f1(r() * 6), t: f1(2.4 + r() * 4) });
  }
  return out;
})();
const CHANDELIERS: [number, number, number][] = [[240, 34, 130], [410, 140, 100], [1186, 140, 100], [1360, 34, 130]];
const motes = (seed: number, n: number, x0: number, x1: number, y0: number, y1: number) => {
  const r = rng(seed);
  return Array.from({ length: n }, () => ({
    x: f1(x0 + r() * (x1 - x0)), y: f1(y0 + r() * (y1 - y0)), s: f1(1 + r() * 2.2), d: f1(r() * 9), t: f1(7 + r() * 8),
  }));
};
const COURT_MOTES = motes(3, 22, 160, 1440, 200, 640);
const BEAM_MOTES = motes(7, 18, 590, 1010, 120, 620);

function Motes({ list }: { list: typeof COURT_MOTES }) {
  return <>{list.map((m, i) => (
    <circle key={i} className="sc-mote" cx={m.x} cy={m.y} r={m.s} fill="#ffe9b8" style={{ animationDelay: `-${m.d}s`, animationDuration: `${m.t}s` }} />
  ))}</>;
}

const OVERLAY: Record<SceneKey, ReactNode> = {
  night: (
    <>
      <defs>
        <radialGradient id="n-lamp"><stop offset="0" stopColor="#ffd98a" stopOpacity=".6" /><stop offset=".4" stopColor="#ffb84a" stopOpacity=".2" /><stop offset="1" stopColor="#ffb84a" stopOpacity="0" /></radialGradient>
        <radialGradient id="n-halo"><stop offset="0" stopColor="#dfe6ff" stopOpacity=".5" /><stop offset=".3" stopColor="#9fb0ee" stopOpacity=".2" /><stop offset="1" stopColor="#6a7ad6" stopOpacity="0" /></radialGradient>
        <linearGradient id="n-trail" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      {STARS.map((s, i) => (
        <circle key={i} className="sc-star" cx={s.x} cy={s.y} r={s.s} fill={i % 5 === 0 ? '#ffe9c4' : '#fff'} style={{ animationDelay: `-${s.d}s`, animationDuration: `${s.t}s` }} />
      ))}
      <g transform="translate(330 60)"><g className="sc-shoot"><line x1="0" y1="0" x2="-110" y2="-40" stroke="url(#n-trail)" strokeWidth="2" strokeLinecap="round" /></g></g>
      <circle className="sc-halo" cx={MOON.x} cy={MOON.y} r="170" fill="url(#n-halo)" />
      <circle className="sc-lampglow" cx="790" cy="361" r="62" fill="url(#n-lamp)" />
      {LAMPS.map(([x, y], i) => (
        <circle key={i} className="sc-lampglow" cx={x} cy={y} r="78" fill="url(#n-lamp)" style={{ animationDelay: `-${i * 1.3}s` }} />
      ))}
    </>
  ),
  day: (
    <>
      <defs>
        <linearGradient id="d-dawn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b3f7e" stopOpacity=".55" /><stop offset=".45" stopColor="#f08a5a" stopOpacity=".45" /><stop offset="1" stopColor="#ffd27a" stopOpacity=".3" />
        </linearGradient>
      </defs>
      <rect className="sc-dawn" width="1600" height="900" fill="url(#d-dawn)" />
      <g className="sc-birds" fill="none" stroke="#2f2a3a" strokeWidth="2.4" strokeLinecap="round">
        {[[0, 0, 1], [36, 22, 0.8], [-30, 30, 0.7], [70, -10, 0.6]].map(([x, y, s], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${s})`}><path className="sc-flap" style={{ animationDelay: `-${i * 0.17}s` }} d="M-14 0q7-10 14 0q7-10 14 0" /></g>
        ))}
      </g>
    </>
  ),
  court: (
    <>
      <defs>
        <radialGradient id="c-glow"><stop offset="0" stopColor="#ffe6a8" stopOpacity=".5" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></radialGradient>
      </defs>
      {CHANDELIERS.map(([x, y, r], i) => (
        <circle key={i} className="sc-lampglow" cx={x} cy={y} r={r} fill="url(#c-glow)" style={{ animationDelay: `-${i * 1.7}s` }} />
      ))}
      <Motes list={COURT_MOTES} />
      <rect className="sc-red" width="1600" height="900" fill="#b0000f" />
    </>
  ),
  defense: (
    <>
      <defs>
        <linearGradient id="f-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff3d0" stopOpacity=".3" /><stop offset="1" stopColor="#fff3d0" stopOpacity=".02" /></linearGradient>
      </defs>
      <path className="sc-beam" d="M748 0H812L1120 720H470Z" fill="url(#f-beam)" />
      <Motes list={BEAM_MOTES} />
    </>
  ),
  vote: null,
};

const KEYS = Object.keys(BG) as SceneKey[];

export default function Scene({ k, s }: { k: SceneKey; s: GameState | null }) {
  // 지금 필요한 배경부터 받고, 나머지는 한숨 돌린 뒤에 미리 받아 둔다
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setWarm(true), 1200);
    return () => window.clearTimeout(id);
  }, []);
  const mode = s?.phase === 'morning' ? 'morning' : s?.phase === 'execution' && s.verdict?.result === 'executed' ? 'exec' : '';
  return (
    <div className="scene-root" aria-hidden>
      {KEYS.map((key) => (key === k || warm) && (
        <div key={key} className={`scene sc-${key} ${key === k ? 'on' : ''} ${key === k ? mode : ''}`}>
          <div className="sc-pan">
            <img src={BG[key]} alt="" decoding="async" />
            {OVERLAY[key] && <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">{OVERLAY[key]}</svg>}
          </div>
        </div>
      ))}
      <div className="scene-shade" />
    </div>
  );
}
