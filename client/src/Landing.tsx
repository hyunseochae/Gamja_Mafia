import { useState } from 'react';
import { socket, setToken } from './socket';
import { ART, AVATAR, Photo, Pot } from './art';
import { ROLE_KO } from './types';
import type { Role } from './types';

const CAST: Role[] = ['mafia', 'police', 'doctor', 'medium', 'politician', 'lover', 'citizen'];

export default function Landing({ connected, notify }: { connected: boolean; notify: (t: string) => void }) {
  const [nick, setNick] = useState(() => localStorage.getItem('mafia-nick') ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const go = (ev: 'room:create' | 'room:join') => {
    if (!nick.trim()) return notify('닉네임을 입력하세요.');
    if (ev === 'room:join' && code.trim().length < 4) return notify('방 코드 4자리를 입력하세요.');
    localStorage.setItem('mafia-nick', nick.trim());
    setBusy(true);
    socket.emit(ev, { nick, code }, (res: { ok: boolean; error?: string; token?: string }) => {
      setBusy(false);
      if (!res.ok) return notify(res.error ?? '실패했습니다.');
      setToken(res.token ?? null);
    });
  };

  return (
    <div className="landing">
      <div className="hero">
        <Photo src={ART.mafia} className="tilt" />
        <div className="cast">
          {CAST.map((r) => (
            <div key={r} className="cast-chip"><Pot src={AVATAR[r]} /><span>{ROLE_KO[r]}</span></div>
          ))}
        </div>
      </div>

      <div className="card landing-card">
        <div className="brand">
          <span className="kicker">GAMJA MAFIA</span>
          <h1 className="logo">감자 마피아</h1>
          <p className="tagline">마을이 잠들면, 감자가 눈을 뜬다.</p>
        </div>
        <label htmlFor="nick">닉네임</label>
        <input id="nick" value={nick} maxLength={12} onChange={(e) => setNick(e.target.value)} placeholder="닉네임 (최대 12자)" />
        <button className="primary" disabled={!connected || busy} onClick={() => go('room:create')}>
          새 방 만들기
        </button>
        <div className="divider">또는</div>
        <label htmlFor="code">방 코드</label>
        <input
          id="code" value={code} maxLength={4} className="code-input"
          onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD"
          onKeyDown={(e) => e.key === 'Enter' && go('room:join')}
        />
        <button disabled={!connected || busy} onClick={() => go('room:join')}>방 입장</button>
        {!connected && <p className="muted">서버에 연결하는 중…</p>}
      </div>
    </div>
  );
}
