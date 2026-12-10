import type { PlayerView, Role } from './types';

// scripts/build-images.py 가 만들어 둔 웹용 이미지들
const files = import.meta.glob<string>('./assets/*/*.webp', { eager: true, import: 'default' });
const url = (dir: 'bg' | 'thumb' | 'art' | 'card' | 'avatar', name: string): string => files[`./assets/${dir}/${name}.webp`];

const ROLES: Role[] = ['citizen', 'mafia', 'police', 'doctor', 'medium', 'politician', 'lover'];
const byRole = (dir: 'art' | 'card' | 'avatar') => Object.fromEntries(ROLES.map((r) => [r, url(dir, r)])) as Record<Role, string>;

export const BG = {
  day: url('bg', 'day'), night: url('bg', 'night'), court: url('bg', 'court'),
  defense: url('bg', 'defense'), vote: url('bg', 'vote'),
};

// 전신 사진: 직업 7종 + 장면 4종
export const ART = {
  ...byRole('art'),
  killed: url('art', 'killed'), defense: url('art', 'defense'),
  spared: url('art', 'spared'), executed: url('art', 'executed'),
};

// 대기실 직업 카드용 가로 사진
export const CARD = byRole('card');

// 얼굴 아바타: 직업 7종 + 정체를 모르는 감자 + 죽은 감자
export const AVATAR = {
  ...byRole('avatar'),
  plain: url('avatar', 'spared'), dead: url('avatar', 'killed'),
};

// 배경 한가운데를 잘라 낸 작은 그림 (단계 표시용)
export const THUMB = {
  day: url('thumb', 'day'), night: url('thumb', 'night'), court: url('thumb', 'court'),
  defense: url('thumb', 'defense'), vote: url('thumb', 'vote'),
};

// 서버 안내 메시지의 icon 이름 → 그림. mc(사회자)는 마이크 앞에 앉은 감자.
export const ICON: Record<string, string> = {
  ...AVATAR, ...THUMB,
  mc: url('avatar', 'defense'), executed: url('avatar', 'executed'), spared: url('avatar', 'spared'),
};

// 자리에 앉은 감자의 얼굴. 서버는 내가 알아도 되는 직업만 보내 주므로 그대로 믿고 그린다.
export function avatarOf(p: PlayerView): string {
  if (!p.alive) return AVATAR.dead;
  if (p.role) return AVATAR[p.role];
  if (p.isMafia || p.checked) return AVATAR.mafia;   // 공개된 마피아, 경찰인 내가 찾아낸 마피아
  return AVATAR.plain;
}

export function Pot({ src, className = '' }: { src: string; className?: string }) {
  return <span className={`pot ${className}`}><img src={src} alt="" draggable={false} /></span>;
}

// 방장 표시
export function Crown() {
  return (
    <svg className="crown" viewBox="0 0 24 18" role="img" aria-label="방장">
      <path d="M3 16.5h18l1.6-11-5.8 4.3L12 1.5 7.2 9.8 1.4 5.5z" />
    </svg>
  );
}

export function Photo({ src, className = '' }: { src: string; className?: string }) {
  return <div className={`photo ${className}`}><img src={src} alt="" draggable={false} /></div>;
}
