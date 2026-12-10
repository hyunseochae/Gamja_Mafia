#!/usr/bin/env node
// 봇 감자들: 방 코드를 주면 봇 N명이 들어와서 같이 한 판을 한다. (혼자 화면을 확인하거나 연습할 때)
//
//   node scripts/bots.mjs <방코드> [서버 주소] [봇 수]
//   예) node scripts/bots.mjs AB12 https://내-서비스.onrender.com 9
//
//   --host        방 코드 없이, 봇 하나가 방을 만들고 인원이 차면 스스로 시작한다 (구경·점검용)
//   --talk=35     낮 토론을 몇 초쯤 한 뒤 투표로 넘길지 (사람이 "투표로 넘기기"/"연장"을 누르면 봇들이 따라 준다)
//   --speed=0.5   봇의 반응 속도 배율 (작을수록 빠름)
//   --once        게임이 끝나면 프로그램도 끝낸다
//   --debug       봇들의 직업과 판단을 출력한다 (같이 놀 때는 켜지 마세요. 스포일러!)
//
// 봇은 사람과 똑같이 서버가 보내 주는 정보만 본다(자기 직업, 마피아 동료, 공개 채팅). 끝내려면 Ctrl+C.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../client/package.json', import.meta.url));
const { io } = require('socket.io-client');

const argv = process.argv.slice(2);
const flags = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const pos = argv.filter((a) => !a.startsWith('--'));
const HOSTING = !!flags.host;
const CODE = HOSTING ? null : String(pos[0] ?? '').trim().toUpperCase();
const SERVER = (HOSTING ? pos[0] : pos[1]) ?? 'http://localhost:3000';
const COUNT = Math.max(1, Math.min(39, Number((HOSTING ? pos[1] : pos[2]) ?? 9) || 9));
const SPEED = Number(flags.speed ?? 1) || 1;
const TALK = Number(flags.talk ?? 35) || 35;
const DEBUG = !!flags.debug;
if (!HOSTING && !CODE) {
  console.log('사용법: node scripts/bots.mjs <방코드> [서버 주소] [봇 수]\n   예) node scripts/bots.mjs AB12 https://내-서비스.onrender.com 9');
  process.exit(1);
}

const NICKS = ['포슬이', '알감자', '감자튀김', '웨지', '해시브라운', '뇨끼', '매쉬드', '감자전', '감자칩', '수미감자', '홍감자', '자주감자', '감자샐러드', '감자국',
  '감자조림', '옹심이', '감자떡', '감자빵', '프렌치프라이', '뢰스티', '그라탱', '감자수프', '감자볶음', '통감자', '버터감자', '회오리감자', '감자고로케', '감자범벅',
  '감자밥', '두백', '대서', '남작', '추백', '고운', '하령', '서홍', '금선', '다미', '은선'];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const chance = (p) => Math.random() < p;
const stamp = () => new Date().toTimeString().slice(0, 8);
const log = (...a) => console.log(`[${stamp()}]`, ...a);
// 가중치에 비례해 하나 고르기
function weighted(items, weightOf) {
  const w = items.map((x) => Math.max(0, weightOf(x)));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; }
  return items[items.length - 1];
}
const ROLE_KO = { citizen: '시민', mafia: '마피아', police: '경찰', doctor: '의사', medium: '영매', lover: '커플', politician: '정치인' };

// ── 모두가 들은 것: 공개 채팅에서 나온 이야기만 적어 두는 칠판 (봇끼리 몰래 정보를 나누지 않는다)
const board = {
  botIds: new Set(),       // 어느 자리가 봇인지 (사람을 가려내는 용도)
  sus: new Map(),          // 자리 → 공개적으로 쌓인 의심 점수
  claims: [],              // 경찰이라고 밝힌 주장들 { by, target, mafia }
  seen: new Set(),         // 이미 처리한 채팅 번호
  noSkipUntil: 0,          // 사람이 연장을 원하면 그때까지는 투표로 안 넘긴다
  bump(id, v) { this.sus.set(id, (this.sus.get(id) ?? 0) + v); },
  reset() { this.sus.clear(); this.claims = []; this.noSkipUntil = 0; },
  // 사람이 한 말에서 "누가 수상하다 / 누구는 시민이다"를 알아듣는다
  hear(m, players) {
    if (this.botIds.has(m.fromId)) return;
    const blame = /(마피아|수상|의심|범인|처형|죽이|찍|투표|거짓)/.test(m.text);
    const trust = /(시민|아니|아님|아닌|믿|착한|결백)/.test(m.text);
    for (const p of players) {
      if (!p.alive || p.id === m.fromId || !m.text.includes(p.nick)) continue;
      if (blame && !trust) this.bump(p.id, 2.5);
      else if (trust) this.bump(p.id, -1.5);
    }
  },
};

const LINES = {
  hello: ['안녕하세요!', '감자 준비 완료', '오 방 예쁘다', '잘 부탁드려요~', '한 판 하시죠', '두근두근'],
  suspect: [(t) => `${t}님이 좀 수상한데…`, (t) => `${t}님 어젯밤에 뭐 하셨어요?`, (t) => `음… ${t}님 말이 없는 게 걸려요`, (t) => `저는 ${t}님 한 표 생각 중`, (t) => `${t}님 눈을 왜 피하세요?`],
  trust: [(t) => `${t}님은 믿어도 될 것 같아요`, (t) => `${t}님은 아닌 것 같은데요`],
  idle: ['저는 그냥 평범한 감자입니다', '증거 없이 찍지는 맙시다', '다들 너무 조용한데요?', '마피아는 지금 웃고 있겠죠', '흠… 모르겠다', '경찰 감자님 계시면 말씀 좀 해 주세요', '누가 봐도 수상한 감자가 있긴 해요'],
  reply: ['저요? 저 아니에요!', '억울합니다 ㅠㅠ', '저는 진짜 시민 감자예요', '왜 저를…?', '저 말고 다른 분을 보세요', '하하 농담이시죠?'],
  killed: ['헉… 밤사이에 또', '아이고 ㅠㅠ', '누가 이런 짓을', '마피아 꼭 잡읍시다'],
  saved: ['의사 감자님 최고!', '휴, 살았다', '의사가 일을 하네요'],
  quiet: ['조용한 밤이었네요', '아무 일도 없었다니 다행'],
  defense: ['저 진짜 시민이에요!! 믿어 주세요', '억울합니다. 저를 죽이면 마피아만 좋아해요', '저는 아무것도 안 했어요 ㅠㅠ', '지금 저를 보내면 후회하실 거예요'],
  ghost: ['유령이 되어 버렸네…', '억울하다 감자', '위에서 지켜볼게요'],
  over: ['수고하셨습니다!', '한 판 더?', '재밌었어요 ㅎㅎ', 'ㅈㅈ!'],
};

let finished = false;

class Bot {
  constructor(nick, creates) {
    this.nick = nick; this.creates = creates;
    this.s = null; this.key = ''; this.timers = []; this.token = null;
    this.greeted = false; this.lastReply = 0; this.announced = new Set(); this.countered = false; this.ghostSaid = false;
    this.sock = io(SERVER, { transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });
    this.sock.on('connect', () => this.onConnect());
    this.sock.on('state', (s) => this.onState(s));
    this.sock.on('chat', (m) => this.onChat(m));
  }

  onConnect() {
    if (this.token) return this.sock.emit('session:resume', { token: this.token }, (r) => { if (!r?.ok) log(`${this.nick}: 다시 들어가지 못했습니다 (${r?.error ?? '방이 사라짐'})`); });
    const join = (nick, tries) => {
      const done = (r) => {
        if (r?.ok) { this.nick = nick; this.token = r.token; if (this.creates) announceRoom(r.code); return; }
        if (r?.error?.includes('닉네임') && tries < 5) return join(`${nick.slice(0, 10)}${tries + 2}`, tries + 1);
        log(`${nick}: 입장 실패 — ${r?.error ?? '알 수 없는 오류'}`);
        this.sock.disconnect(); joinFailed();
      };
      if (this.creates) this.sock.emit('room:create', { nick }, done);
      else this.sock.emit('room:join', { nick, code: roomCode }, done);
    };
    join(this.nick, 0);
  }

  // 지금 단계가 바뀌지 않았을 때만 실행되는 예약
  after(sec, fn) {
    const key = this.key;
    this.timers.push(setTimeout(() => {
      if (this.key !== key || !this.sock.connected) return;
      try { fn(); } catch (e) { log(`${this.nick}: ${e.message}`); }
    }, sec * 1000 * SPEED));
  }
  say(text, channel = 'all') { if (this.s?.writable.includes(channel)) this.sock.emit('chat:send', { channel, text }); }
  get me() { return this.s.players.find((p) => p.id === this.s.me); }
  alive(except) { return this.s.players.filter((p) => p.alive && p.id !== except); }
  isMate(p) { return this.s.myRole === 'mafia' && p.role === 'mafia'; }
  // 한 사람만 해야 하는 말을 맡을 봇: 조건에 맞는 봇 중 자리 번호가 가장 앞선 봇
  leads(list) { return list.filter((p) => board.botIds.has(p.id))[0]?.id === this.s.me; }

  onState(s) {
    this.s = s;
    board.botIds.add(s.me);
    const key = `${s.day}:${s.phase}:${s.nightStep ?? ''}`;
    if (key !== this.key) {
      this.key = key; this.timers.forEach(clearTimeout); this.timers = [];
      this.enter();
    } else this.update();
  }

  onChat(m) {
    const s = this.s;
    if (!s || m.channel !== 'all' || !m.fromId) return;
    if (!board.seen.has(m.id)) { board.seen.add(m.id); board.hear(m, s.players); }
    // 사람이 내 이름을 부르면 대답한다
    if (!board.botIds.has(m.fromId) && m.text.includes(this.nick) && s.alive && s.phase === 'day' && Date.now() - this.lastReply > 8000) {
      this.lastReply = Date.now();
      this.after(rand(1.2, 3), () => this.say(pick(LINES.reply)));
    }
  }

  // ── 단계가 바뀔 때 할 일을 예약한다
  enter() {
    const s = this.s;
    switch (s.phase) {
      case 'lobby':
        if (!this.greeted) { this.greeted = true; this.after(rand(1, 6), () => chance(0.7) && this.say(pick(LINES.hello))); }
        this.update();
        break;
      case 'roles':
        board.reset();
        this.announced = new Set(); this.countered = false; this.ghostSaid = false;
        if (DEBUG) log(`${this.nick} = ${ROLE_KO[s.myRole]}`);
        if (this.leads(s.players)) log('게임 시작!');
        break;
      case 'night': this.night(); break;
      case 'morning':
        if (s.alive && chance(0.3)) this.after(rand(1, 3), () => this.say(pick(LINES[s.nightResult ?? 'quiet'])));
        if (!s.alive && !this.ghostSaid) { this.ghostSaid = true; this.after(rand(2, 4), () => chance(0.6) && this.say(pick(LINES.ghost), 'ghost')); }
        break;
      case 'day': if (s.alive) this.day(); break;
      case 'nominate': if (s.alive) this.after(rand(2, 7), () => this.nominate()); break;
      case 'defense':
        if (s.alive && s.nominee === s.me) this.after(rand(1.2, 2.5), () => this.say(pick(LINES.defense)));
        break;
      case 'final': if (s.alive && s.nominee !== s.me) this.after(rand(1.5, 5), () => this.finalVote()); break;
      case 'execution':
        if (!s.alive && !this.ghostSaid) { this.ghostSaid = true; this.after(rand(2, 3), () => chance(0.6) && this.say(pick(LINES.ghost), 'ghost')); }
        break;
      case 'over':
        if (this.leads(s.players)) { log(`게임 종료 — ${s.winner === 'mafia' ? '마피아' : '시민'} 팀 승리`); if (flags.once) finish(); }
        this.after(rand(1.5, 6), () => chance(0.5) && this.say(pick(LINES.over)));
        break;
    }
  }

  // ── 같은 단계 안에서 상황이 바뀔 때
  update() {
    const s = this.s;
    if (s.phase === 'lobby' && HOSTING && s.hostId === s.me && s.players.length >= COUNT && !this.starting) {
      this.starting = true;
      this.after(2, () => this.sock.emit('game:start', {}, (r) => { this.starting = false; if (!r?.ok) log(`시작 실패 — ${r?.error}`); }));
    }
    if (s.phase === 'night' && s.alive && s.myRole === 'mafia' && s.nightStep === 'mafia') {
      // 사람 마피아가 고르거나 바꾸면 따라간다
      const hp = this.humanPick();
      if (hp && hp !== s.myTarget && this.following !== hp) { this.following = hp; this.after(rand(0.4, 1.2), () => this.aim(hp)); }
    }
    if (s.phase === 'night' && !s.alive && s.seanceWith && this.seanceKey !== this.key) {
      // 영매가 나를 불렀다
      this.seanceKey = this.key;
      this.after(rand(2, 4), () => this.say(this.ghostStory(), 'seance'));
    }
    if (s.phase === 'day' && s.alive) {
      // 사람이 "투표로 넘기기"나 "연장"을 누르면 같이 눌러 준다
      const humans = this.alive().filter((p) => !board.botIds.has(p.id)).length;
      if (humans && s.extendCount > 0 && !s.myExtend && this.extKey !== `${this.key}:${s.phaseEndsAt}`) {
        this.extKey = `${this.key}:${s.phaseEndsAt}`;
        board.noSkipUntil = Date.now() + 28000;
        this.after(rand(0.4, 1.6), () => !this.s.myExtend && this.sock.emit('day:extend'));
      }
      if (humans && s.skipCount > board.skips && !s.mySkip && !this.rushed) {
        this.rushed = true;
        this.after(rand(0.4, 2), () => this.skip());
      }
    }
  }

  // ── 밤
  night() {
    const s = this.s;
    this.following = null;
    if (this.leads(s.players) && s.nightStep === s.nightSteps[0]) log(`${s.day}번째 밤`);
    if (!s.alive) return this.update();
    if (s.myRole !== s.nightStep) return;
    if (s.myRole === 'mafia') {
      const mates = this.alive(s.me).filter((p) => p.role === 'mafia');
      const humanMate = mates.some((p) => !board.botIds.has(p.id));
      const lead = this.leads(this.alive().filter((p) => p.role === 'mafia'));
      if (humanMate && lead) this.after(1.5, () => this.say('누구로 할까요? 고르시면 따라갈게요', 'mafia'));
      this.after(humanMate ? rand(10, 14) : rand(2, 5), () => {
        const picks = Object.entries(this.s.mafiaPicks ?? {});
        let target = this.humanPick();
        if (!target && picks.length) {   // 동료가 먼저 골랐으면 같은 감자로
          const tally = {};
          picks.forEach(([, t]) => { tally[t] = (tally[t] ?? 0) + 1; });
          target = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
        }
        if (!target) {
          const claimed = new Set(board.claims.map((c) => c.by));   // 경찰이라고 밝힌 감자를 먼저 노린다
          const t = weighted(this.alive().filter((p) => p.role !== 'mafia'), (p) => (claimed.has(p.id) ? 5 : 1));
          target = t?.id;
          if (t && mates.length) this.say(`${t.nick} 어때요?`, 'mafia');
        }
        if (target) this.aim(target);
      });
    } else if (s.myRole === 'doctor') {
      this.after(rand(2, 5), () => {
        const ok = this.alive().filter((p) => !(p.id === s.me && !s.settings.doctorSelfHeal) && !(s.settings.doctorNoRepeat && s.lastHealed === p.id));
        const claimed = new Set(board.claims.map((c) => c.by));
        const t = weighted(ok, (p) => (p.id === s.me ? 2 : claimed.has(p.id) ? 4 : 1));
        if (t) this.aim(t.id);
      });
    } else if (s.myRole === 'police') {
      this.after(rand(2, 5), () => {
        const fresh = this.alive(s.me).filter((p) => p.checked === undefined);
        const t = weighted(fresh.length ? fresh : this.alive(s.me), (p) => 1 + Math.max(0, board.sus.get(p.id) ?? 0));
        if (t) this.aim(t.id);
      });
    } else if (s.myRole === 'medium') {
      const ghosts = s.players.filter((p) => !p.alive && p.connected);
      if (!ghosts.length) return this.after(rand(2, 4), () => this.sock.emit('night:ready', {}));
      const g = pick(ghosts);
      this.after(rand(1.5, 3), () => this.sock.emit('night:action', { target: g.id }));
      this.after(rand(3.5, 5), () => this.say(`${g.nick}님, 누가 마피아였는지 아세요?`, 'seance'));
      this.after(board.botIds.has(g.id) ? rand(8, 10) : rand(16, 20), () => this.sock.emit('night:ready', {}));
    }
  }
  humanPick() { return Object.entries(this.s.mafiaPicks ?? {}).find(([voter]) => !board.botIds.has(voter))?.[1]; }
  // 대상을 고르고, 조금 뒤 "다음으로 넘기기"까지 누른다
  aim(target) {
    if (DEBUG) log(`${this.nick}(${ROLE_KO[this.s.myRole]}) → ${this.s.players.find((p) => p.id === target)?.nick}`);
    this.sock.emit('night:action', { target }, (r) => { if (r?.ok) this.after(rand(0.8, 1.6), () => this.sock.emit('night:ready', {})); });
  }
  // 유령이 된 내가 영매에게 해 주는 말 (마피아였다면 거짓말을 한다)
  ghostStory() {
    const s = this.s;
    const living = this.alive();
    const known = living.find((p) => p.checked === true);
    if (s.myRole === 'mafia') { const t = pick(living.filter((p) => p.role !== 'mafia')); return t ? `저는 억울한 시민이었어요… ${t.nick}님이 수상했어요` : '저는 억울한 시민이었어요…'; }
    if (known) return `저 경찰이었어요. ${known.nick}님이 마피아입니다!`;
    const t = weighted(living, (p) => 1 + Math.max(0, board.sus.get(p.id) ?? 0));
    return t ? `확실하진 않은데 ${t.nick}님이 걸려요` : '저도 잘 모르겠어요…';
  }

  // ── 낮 토론
  day() {
    const s = this.s;
    this.rushed = false;
    if (this.leads(this.alive())) { board.skips = 0; log(`${s.day}일차 낮 — 생존 ${s.aliveCount}명`); }
    const others = this.alive(s.me);
    // 경찰: 조사 결과를 밝힌다
    if (s.myRole === 'police') {
      const found = others.find((p) => p.checked === true && !this.announced.has(p.id));
      const clean = others.find((p) => p.checked === false && !this.announced.has(p.id));
      if (found) {
        this.announced.add(found.id);
        this.after(rand(3, 7), () => { this.say(`제가 경찰입니다. 조사해 보니 ${found.nick}님이 마피아예요!`); board.claims.push({ by: s.me, target: found.id, mafia: true }); board.bump(found.id, 6); });
      } else if (clean && chance(0.5)) {
        this.announced.add(clean.id);
        this.after(rand(4, 9), () => { this.say(`경찰인데요, ${clean.nick}님은 시민 확인했습니다.`); board.claims.push({ by: s.me, target: clean.id, mafia: false }); board.bump(clean.id, -3); });
      }
    }
    // 마피아: 동료가 지목당하면 가끔 맞불을 놓는다
    if (s.myRole === 'mafia' && !this.countered) {
      this.after(rand(9, 13), () => {
        const hit = board.claims.find((c) => c.mafia && (c.target === s.me || this.s.players.find((p) => p.id === c.target)?.role === 'mafia'));
        const accuser = hit && this.s.players.find((p) => p.id === hit.by && p.alive);
        if (!accuser || this.countered || !chance(0.4)) return;
        this.countered = true;
        this.say(`아니에요, 진짜 경찰은 저예요. ${accuser.nick}님이 마피아입니다!`);
        board.bump(accuser.id, 2.5);
      });
    }
    // 잡담 한두 마디
    const n = chance(0.75) ? (chance(0.35) ? 2 : 1) : 0;
    for (let i = 0; i < n; i++) {
      this.after(rand(2, Math.max(6, TALK - 6)), () => {
        const pool = this.alive(s.me).filter((p) => !this.isMate(p));
        const r = Math.random();
        if (r < 0.5 && pool.length) {
          const t = weighted(pool, (p) => 1 + Math.max(0, board.sus.get(p.id) ?? 0));
          this.say(pick(LINES.suspect)(t.nick)); board.bump(t.id, 0.6);
        } else if (r < 0.62) {
          const mates = this.alive(s.me).filter((p) => this.isMate(p));
          const t = mates.length && chance(0.5) ? pick(mates) : pick(this.alive(s.me));
          if (t) { this.say(pick(LINES.trust)(t.nick)); board.bump(t.id, -0.4); }
        } else this.say(pick(LINES.idle));
      });
    }
    this.after(TALK + rand(-4, 6), () => this.skip());
  }
  // 토론을 마치고 투표로 넘기자는 표 (사람이 연장을 원했으면 그만큼 기다린다)
  skip() {
    const wait = board.noSkipUntil - Date.now();
    if (wait > 0) return this.after(wait / 1000 / SPEED + rand(0.5, 3), () => this.skip());
    if (this.s.phase !== 'day' || this.s.mySkip || !this.s.alive) return;
    board.skips = (board.skips ?? 0) + 1;
    this.sock.emit('day:skip');
  }

  // ── 지목 투표
  nominate() {
    const s = this.s;
    const tally = {};
    Object.values(s.nomVotes ?? {}).forEach((t) => { if (t) tally[t] = (tally[t] ?? 0) + 1; });
    const t = weighted(this.alive(s.me), (p) => {
      if (p.checked === true) return 60;                 // 내가 직접 확인한 마피아
      if (p.checked === false) return 0.05;
      const sus = board.sus.get(p.id) ?? 0;
      const votes = tally[p.id] ?? 0;
      if (s.myRole === 'mafia') return this.isMate(p) ? (sus > 5 ? 0.6 : 0.03) : 1.5 + Math.max(0, sus) + votes * 1.5;
      return Math.max(0.1, 1 + sus) + votes * 1.2;
    });
    if (!t) return;
    if (DEBUG) log(`${this.nick} 지목 → ${t.nick}`);
    this.sock.emit('vote:nominate', { target: t.id });
  }

  // ── 찬반 투표
  finalVote() {
    const s = this.s;
    const nom = s.players.find((p) => p.id === s.nominee);
    if (!nom) return;
    const sus = board.sus.get(nom.id) ?? 0;
    let p = 0.55 + Math.max(-0.4, Math.min(0.4, sus * 0.08));
    if (nom.checked === true) p = 0.98;
    else if (nom.checked === false) p = 0.04;
    else if (s.myRole === 'mafia') p = this.isMate(nom) ? (sus > 5 ? 0.5 : 0.12) : 0.82;
    const agree = chance(p);
    if (DEBUG) log(`${this.nick} 찬반(${nom.nick}) → ${agree ? '처형' : '살림'}`);
    this.sock.emit('vote:final', { agree });
  }
}

// ── 실행
let roomCode = CODE;
const bots = [];
function announceRoom(code) {
  roomCode = code;
  log(`방을 만들었습니다 — 방 코드 ${code}  (${SERVER})`);
  spawn(1);
}
function spawn(i) {
  if (i >= COUNT || finished) return;
  bots.push(new Bot(NICKS[i % NICKS.length], false));
  setTimeout(() => spawn(i + 1), rand(250, 700) * Math.min(1, SPEED));
}
let failures = 0;
function joinFailed() { if (++failures >= Math.min(COUNT, 3)) { log('들어갈 수 없어 종료합니다. 방 코드와 주소를 확인하고, 게임이 시작되기 전(대기실)에 실행해 주세요.'); finish(1); } }
function finish(code = 0) {
  if (finished) return;
  finished = true;
  bots.forEach((b) => { if (b.sock.connected) b.sock.emit('room:leave'); });
  setTimeout(() => { bots.forEach((b) => b.sock.disconnect()); process.exit(code); }, 400);
}
process.on('SIGINT', () => { log('봇들이 방에서 나갑니다.'); finish(); });
process.on('SIGTERM', () => finish());

log(`${SERVER} 에 봇 ${COUNT}명을 보냅니다${HOSTING ? ' (봇이 방을 만듭니다)' : ` — 방 코드 ${CODE}`}. 서버가 잠들어 있으면 깨어나는 데 1분쯤 걸릴 수 있습니다.`);
if (HOSTING) bots.push(new Bot(NICKS[0], true));
else { bots.push(new Bot(NICKS[0], false)); setTimeout(() => spawn(1), 400); }
// 한참 기다려도 아무도 못 들어가면 알려 준다
setTimeout(() => { if (!bots.some((b) => b.token)) { log('서버에 연결하지 못했습니다. 주소를 확인해 주세요.'); finish(1); } }, 90_000);
