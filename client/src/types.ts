import type { CSSProperties } from 'react';

export type Role = 'citizen' | 'mafia' | 'police' | 'doctor' | 'medium' | 'lover' | 'politician';
export type Phase =
  | 'lobby' | 'roles' | 'night' | 'morning' | 'day'
  | 'nominate' | 'defense' | 'final' | 'execution' | 'over';
export type NightStep = 'mafia' | 'doctor' | 'police' | 'medium';
export type Channel = 'all' | 'mafia' | 'ghost' | 'lover' | 'seance' | 'system' | 'private';

export interface Settings {
  dayTime: number; nightTime: number; voteTime: number; defenseTime: number; finalTime: number;
  reveal: 'none' | 'mafia' | 'role';
  doctorSelfHeal: boolean; doctorNoRepeat: boolean; specialsKnow: boolean;
  mafiaCount: number; policeCount: number; doctorCount: number;
  mediumCount: number; politicianCount: number; loverCount: number;
}

export interface PlayerView {
  id: string; nick: string; alive: boolean; connected: boolean; host: boolean;
  color: number;       // 이름 색 번호. 입장할 때 서버가 정해 주고 바뀌지 않는다
  role?: Role | null; isMafia?: boolean;
  checked?: boolean;   // 경찰인 나에게만 오는 조사 결과
}

export interface GameState {
  now: number; code: string; me: string; hostId: string;
  phase: Phase; phaseEndsAt: number; day: number;
  settings: Settings; players: PlayerView[];
  myRole: Role | null; alive: boolean;
  myTarget: string | null; mafiaPicks: Record<string, string> | null; lastHealed: string | null;
  nominee: string | null; nomVotes: Record<string, string | null> | null; myNom?: string;
  finalVoted: string[]; myFinal: boolean | null;
  skipCount: number; extendCount: number; mySkip: boolean; myExtend: boolean; aliveCount: number;
  writable: Channel[]; seanceWith: string | null;
  nightStep: NightStep | null; nightSteps: NightStep[];
  nightReady: boolean; nightReadyCount: [number, number] | null; winner: 'citizen' | 'mafia' | null;
  nightResult: 'killed' | 'saved' | 'quiet' | null;
  verdict: { result: 'executed' | 'spared' | 'politician'; nick: string } | null;
  minPlayers: number; maxPlayers: number;
  plan: { mafia: number; police: number; doctor: number; medium: number; politician: number; lover: number };
}

export interface Msg {
  id: number; ts: number; channel: Channel;
  from?: string; fromId?: string; text: string;
  kind?: 'info' | 'death' | 'good' | 'warn' | 'private';
  to?: string;
  color?: number;      // 말한 사람의 이름 색
  icon?: string;       // 안내 메시지 옆에 붙는 그림 이름 (art.tsx 의 ICON)
}

export const ROLE_KO: Record<Role, string> = {
  citizen: '시민', mafia: '마피아', police: '경찰', doctor: '의사', medium: '영매', lover: '커플', politician: '정치인',
};
export const ROLE_DESC: Record<Role, string> = {
  citizen: '특수 능력은 없습니다. 토론과 투표로 마피아를 찾아내세요.',
  mafia: '밤마다 동료와 상의해 한 명을 제거하세요. 마피아 수가 시민 팀 수 이상이 되면 승리합니다.',
  police: '밤마다 한 명을 조사해 마피아인지 아닌지 확인할 수 있습니다.',
  doctor: '밤마다 한 명을 마피아의 공격으로부터 보호할 수 있습니다.',
  medium: '밤마다 죽은 사람 한 명을 지목해 그 영혼과 둘이서만 대화할 수 있습니다.',
  lover: '연인이 한 명 있습니다. 둘 중 한 명이 밤에 습격당하면 다른 연인이 대신 죽습니다. 밤에는 둘만의 채팅이 가능합니다.',
  politician: '투표에서 2표를 행사하고, 투표로는 처형되지 않습니다. (밤의 습격으로는 죽을 수 있습니다)',
};
// 이름 색: 서버가 준 색 번호(0~39)를 색상환에 고르게 편다. 밝기는 화면 테마(낮/밤)에 맞춰 CSS가 정한다 (.pc 클래스).
export function hueStyle(color: number | undefined): CSSProperties | undefined {
  if (color === undefined) return undefined;
  return { '--h': (color * 9 + 28) % 360, '--dl': color % 2 ? '0%' : '7%' } as CSSProperties;
}
export const PHASE_KO: Record<Phase, string> = {
  lobby: '대기실', roles: '직업 확인', night: '밤', morning: '아침 결과', day: '낮 토론',
  nominate: '지목 투표', defense: '최후의 변론', final: '찬반 투표', execution: '처형 결과', over: '게임 종료',
};
