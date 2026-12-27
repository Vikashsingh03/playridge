"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { silence } from "@/lib/sound";

/* Ludo Ridge — advanced Ludo. Visual style: Basanti pack (glossy pawns,
   royal purple/gold). GPT pack fills gaps: dice, backgrounds, logo, trophy. */
const COLORS = [
  { name: "Red", main: "#e8323a", dark: "#b31b22", light: "#ffd9db" },
  { name: "Green", main: "#22a94e", dark: "#147a35", light: "#d3f4dd" },
  { name: "Yellow", main: "#f5b921", dark: "#c78d08", light: "#fff0c4" },
  { name: "Blue", main: "#2273e0", dark: "#1453a8", light: "#d6e8ff" },
];
const OFFSET = [0, 13, 26, 39];
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
/* 52-cell track, clockwise from Red start (6,1) */
const TRACK: [number, number][] = [
  [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
  [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],
  [8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
  [14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0],
];
const HOME_COL: [number, number][][] = [
  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  [[1,7],[2,7],[3,7],[4,7],[5,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9]],
  [[13,7],[12,7],[11,7],[10,7],[9,7]],
];
const BASE_SPOTS: [number, number][][] = [
  [[1.8,1.8],[1.8,4.2],[4.2,1.8],[4.2,4.2]],
  [[1.8,10.8],[1.8,13.2],[4.2,10.8],[4.2,13.2]],
  [[10.8,10.8],[10.8,13.2],[13.2,10.8],[13.2,13.2]],
  [[10.8,1.8],[10.8,4.2],[13.2,1.8],[13.2,4.2]],
];
const BOT_NAMES = ["Aarav", "Priya", "Meera", "Rohan"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Player = { color: number; name: string; kind: "human" | "bot"; tokens: number[]; rank: number };
type Game = {
  players: Player[]; turn: number; dice: number; phase: "roll" | "move" | "anim" | "over";
  msg: string; six: number; movable: number[]; rolling: boolean; blast: string | null;
};
type Mode = "computer" | "friends" | "online";

/* --- Online transport: public MQTT broker over WSS (demo-grade, no accounts).
   Host-authoritative: host owns game state, guests send actions.
   Swap this class for Firebase later without touching game logic. --- */
const BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
function brokerList() {
  try { const o = localStorage.getItem("playridge:ludo-broker"); if (o) return [o, ...BROKERS]; } catch {}
  return BROKERS;
}
class MiniMqtt {
  ws: WebSocket | null = null; buf = new Uint8Array(0); ping: any = null;
  onMsg: (topic: string, payload: string) => void = () => {};
  onOpen: () => void = () => {}; onFail: () => void = () => {};
  connect(idx = 0) {
    const list = brokerList(); if (idx >= list.length) { this.onFail(); return; }
    const ws = new WebSocket(list[idx], "mqtt");
    ws.binaryType = "arraybuffer"; this.ws = ws;
    let opened = false;
    const failTimer = setTimeout(() => { if (!opened) { try { ws.close(); } catch {} this.connect(idx + 1); } }, 7000);
    ws.onopen = () => {
      const enc = (s: string) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
      const vh = [...enc("MQTT"), 4, 2, 0, 60];
      const pl = [...enc("playridge-" + Math.random().toString(36).slice(2, 10))];
      ws.send(new Uint8Array(this.packet(0x10, [...vh, ...pl])));
    };
    ws.onmessage = (e) => {
      const data = new Uint8Array(e.data as ArrayBuffer);
      const merged = new Uint8Array(this.buf.length + data.length);
      merged.set(this.buf); merged.set(data, this.buf.length); this.buf = merged;
      while (true) {
        const pkt = this.readPacket(); if (!pkt) break;
        if (pkt.type === 2) { opened = true; clearTimeout(failTimer); this.ping = setInterval(() => { try { ws.send(new Uint8Array([0xc0, 0])); } catch {} }, 30000); this.onOpen(); }
        else if (pkt.type === 3) {
          const tl = (pkt.body[0] << 8) | pkt.body[1];
          const topic = new TextDecoder().decode(pkt.body.slice(2, 2 + tl));
          const payload = new TextDecoder().decode(pkt.body.slice(2 + tl));
          this.onMsg(topic, payload);
        }
      }
    };
    ws.onerror = () => { if (!opened) { clearTimeout(failTimer); this.connect(idx + 1); } };
  }
  packet(type: number, payload: number[]) {
    let len = payload.length; const rl: number[] = [];
    do { let d = len % 128; len >>= 7; if (len > 0) d |= 0x80; rl.push(d); } while (len > 0);
    return [type, ...rl, ...payload];
  }
  readPacket() {
    const b = this.buf; if (b.length < 2) return null;
    let mult = 1, len = 0, i = 1;
    while (true) { if (i >= b.length) return null; const d = b[i++]; len += (d & 127) * mult; mult *= 128; if (!(d & 128)) break; }
    if (b.length < i + len) return null;
    const type = b[0] >> 4; const body = b.slice(i, i + len);
    this.buf = b.slice(i + len);
    return { type, body };
  }
  subscribe(topic: string) {
    const enc = (s: string) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    try { this.ws?.send(new Uint8Array(this.packet(0x82, [0, 1, ...enc(topic), 0]))); } catch {}
  }
  publish(topic: string, msg: string) {
    const enc = (s: string) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    try { this.ws?.send(new Uint8Array(this.packet(0x30, [...enc(topic), ...new TextEncoder().encode(msg)]))); } catch {}
  }
  close() { if (this.ping) clearInterval(this.ping); try { this.ws?.close(); } catch {} }
}
type Member = { id: string; name: string; seat: number };
type Screen = "menu" | "setup" | "room" | "play" | "winner" | "snakes";
type ChatMsg = { id: string; from: string; name: string; color: number; text: string };
type SaveData = { kind: "ludo" | "snakes"; mode: Mode; count: number; quick: boolean; diff: string; game?: Game; sGame?: SnakeGame; online?: { role: "host" | "guest"; code: string; seat: number; name: string; members: Member[] } | null; ts: number };
const SAVE_KEY = "playridge:ludo-save";
type SnakePlayer = { color: number; name: string; kind: "human" | "bot"; pos: number; rank: number };
type SnakeGame = { players: SnakePlayer[]; turn: number; dice: number; phase: "roll" | "anim" | "over"; msg: string; rolling: boolean };
const SNAKES: Record<number, number> = { 16: 6, 47: 26, 49: 11, 56: 53, 62: 19, 64: 60, 87: 24, 93: 73, 95: 75, 98: 78 };
const LADDERS: Record<number, number> = { 1: 38, 4: 14, 9: 31, 21: 42, 28: 84, 36: 44, 51: 67, 71: 91, 80: 100 };
const snakeXY = (pos: number): [number, number] => {
  const r = Math.floor((pos - 1) / 10), c0 = (pos - 1) % 10, c = r % 2 ? 9 - c0 : c0;
  return [c * 10 + 5, 95 - r * 10];
};

const absOf = (color: number, p: number) => (OFFSET[color] + p) % 52;
function cellOf(color: number, p: number, ti: number): [number, number] {
  if (p < 0) return BASE_SPOTS[color][ti];
  if (p <= 50) { const [r, c] = TRACK[absOf(color, p)]; return [r + 0.5, c + 0.5]; }
  if (p <= 55) { const [r, c] = HOME_COL[color][p - 51]; return [r + 0.5, c + 0.5]; }
  const off = [[6.9, 6.9], [6.9, 8.1], [8.1, 8.1], [8.1, 6.9]][color];
  return [off[0], off[1]];
}
function oppBlockAt(g: Game, pi: number, abs: number) {
  const counts = new Map<number, number>();
  g.players.forEach((pl, i) => {
    if (i === pi) return;
    pl.tokens.forEach((p) => { if (p >= 0 && p <= 50 && absOf(pl.color, p) === abs) counts.set(pl.color, (counts.get(pl.color) || 0) + 1); });
  });
  return [...counts.values()].some((n) => n >= 2);
}
function legalMoves(g: Game, pi: number, dice: number): number[] {
  const pl = g.players[pi]; const out: number[] = [];
  pl.tokens.forEach((p, ti) => {
    if (p === 56) return;
    if (p < 0) { if (dice === 6 && !oppBlockAt(g, pi, absOf(pl.color, 0))) out.push(ti); return; }
    if (p + dice > 56) return;
    for (let s = 1; s <= dice; s++) {
      const np = p + s;
      if (np <= 50 && oppBlockAt(g, pi, absOf(pl.color, np))) return;
    }
    out.push(ti);
  });
  return out;
}
function botPick(g: Game, pi: number, dice: number, diff: string): number {
  const moves = legalMoves(g, pi, dice);
  if (!moves.length) return -1;
  if (diff === "Easy" && Math.random() < 0.55) return moves[Math.floor(Math.random() * moves.length)];
  const pl = g.players[pi]; let best = moves[0], bestScore = -1e9;
  for (const ti of moves) {
    const p = pl.tokens[ti]; const np = p < 0 ? 0 : p + dice; let s = np;
    if (p < 0) s += 40;
    if (np === 56) s += 60;
    if (np <= 50) {
      const abs = absOf(pl.color, np);
      if (SAFE.has(abs)) s += 25;
      g.players.forEach((op, i) => { if (i !== pi) op.tokens.forEach((op2) => { if (op2 >= 0 && op2 <= 50 && absOf(op.color, op2) === abs && !SAFE.has(abs)) s += 80 + op2; }); });
      /* danger: opponent within 6 behind */
      if (!SAFE.has(abs) && diff === "Hard") g.players.forEach((op, i) => { if (i !== pi) op.tokens.forEach((op2) => { if (op2 >= 0 && op2 <= 50) { const d = (abs - absOf(op.color, op2) + 52) % 52; if (d >= 1 && d <= 6) s -= 18; } }); });
      if (pl.tokens.some((q, qi) => qi !== ti && q === np)) s += 15; /* form block */
    }
    if (p >= 0 && p <= 50 && !SAFE.has(absOf(pl.color, p))) s += 8; /* escape danger */
    s += Math.random() * (diff === "Hard" ? 2 : 10);
    if (s > bestScore) { bestScore = s; best = ti; }
  }
  return best;
}

export default function LudoRidge() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [mode, setMode] = useState<Mode>("computer");
  const [count, setCount] = useState(4);
  const [diff, setDiff] = useState("Normal");
  const [quick, setQuick] = useState(false);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [howto, setHowto] = useState(false);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [roomJoined, setRoomJoined] = useState(1);
  const [timer, setTimer] = useState(30);
  const [myName, setMyName] = useState("Player");
  const [members, setMembers] = useState<Member[]>([]);
  const [onlineStatus, setOnlineStatus] = useState("");
  const [mySeat, setMySeat] = useState(0);
  const [coins, setCoins] = useState(1250);
  const coinsRef = useRef(1250);
  const [toast, setToast] = useState("");
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUnread, setChatUnread] = useState(0);
  const [chatInput, setChatInput] = useState("");
  const chatOpenRef = useRef(false);
  const [resumeSave, setResumeSave] = useState<SaveData | null>(null);
  const [snakeScreen, setSnakeScreen] = useState<"setup" | "room" | "play" | "winner">("setup");
  const [sMode, setSMode] = useState<Mode>("computer");
  const [sCount, setSCount] = useState(4);
  const [sGame, setSGameState] = useState<SnakeGame | null>(null);
  const sGameRef = useRef<SnakeGame | null>(null);
  const sBusyRef = useRef(false);
  const [sMembers, setSMembers] = useState<Member[]>([]);
  const [sCode, setSCode] = useState("");
  const [sJoin, setSJoin] = useState("");
  const [sSeat, setSSeat] = useState(0);
  const [sStatus, setSStatus] = useState("");
  const sOnlineRef = useRef<{ role: "host" | "guest"; code: string; myId: string; mqtt: MiniMqtt; members: Member[]; started: boolean } | null>(null);
  const onlineRef = useRef<{ role: "host" | "guest"; code: string; myId: string; mqtt: MiniMqtt; members: Member[]; started: boolean } | null>(null);
  const [game, setGameState] = useState<Game | null>(null);
  const gameRef = useRef<Game | null>(null);
  const fastRef = useRef(false);
  const mutedRef = useRef(false);
  const busyRef = useRef(false);

  const setGame = useCallback((g: Game | null) => { gameRef.current = g; setGameState(g ? { ...g } : null); }, []);
  const patch = useCallback((fn: (g: Game) => void) => {
    const g = gameRef.current; if (!g) return; fn(g); setGame(g);
    const on = onlineRef.current;
    if (on && on.role === "host" && on.started) on.mqtt.publish(`playridge/ludo/${on.code}/msg`, JSON.stringify({ type: "state", game: g }));
  }, [setGame]);

  useEffect(() => {
    try { localStorage.setItem("kp:muted", "1"); setMuted(localStorage.getItem("playridge:ludo-muted") === "1");
      const c = parseInt(localStorage.getItem("playridge:ludo-coins") || "1250", 10);
      if (!isNaN(c)) { coinsRef.current = c; setCoins(c); }
      const sv = readSave(); if (sv) setResumeSave(sv);
    } catch {}
    silence();
  }, []);
  useEffect(() => { mutedRef.current = muted; try { localStorage.setItem("playridge:ludo-muted", muted ? "1" : "0"); } catch {} }, [muted]);
  useEffect(() => { chatOpenRef.current = chatOpen; if (chatOpen) setChatUnread(0); }, [chatOpen]);
  const readSave = (): SaveData | null => { try { const raw = localStorage.getItem(SAVE_KEY); if (!raw) return null; const d = JSON.parse(raw); if (!d || (d.kind !== "ludo" && d.kind !== "snakes")) return null; if (d.kind === "ludo" && (!d.game || d.game.phase === "over")) return null; if (d.kind === "snakes" && (!d.sGame || d.sGame.phase === "over")) return null; return d; } catch { return null; } };
  const clearSave = () => { try { localStorage.removeItem(SAVE_KEY); } catch {} };
  const writeSave = (d: SaveData) => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(d)); } catch {} };
  const normGame = (g: Game): Game => ({ ...g, rolling: false, blast: null, phase: g.phase === "anim" ? "roll" : g.phase, movable: g.phase === "move" ? g.movable : [] });
  const normSnake = (g: SnakeGame): SnakeGame => ({ ...g, rolling: false, phase: g.phase === "anim" ? "roll" : g.phase });
  const pushChat = (m: ChatMsg, mine: boolean) => {
    setChat((prev) => prev.some((x) => x.id === m.id) ? prev : [...prev.slice(-49), m]);
    if (!mine && !chatOpenRef.current) setChatUnread((n) => Math.min(99, n + 1));
  };

  const musicRef = useRef<HTMLAudioElement | null>(null);
  const playSfx = useCallback((name: string, vol = 0.9) => {
    if (mutedRef.current) return;
    try {
      const a = new Audio(`/ludo/sound/${name}.mp3`);
      a.volume = vol;
      (window as any).__ludoSounds = ((window as any).__ludoSounds || 0) + 1;
      if ((name === "win" || name === "capture") && musicRef.current) {
        musicRef.current.volume = 0.08;
        setTimeout(() => { if (musicRef.current) musicRef.current.volume = 0.22; }, 1600);
      }
      a.play().catch(() => {});
    } catch {}
  }, []);
  const startMusic = useCallback(() => {
    if (mutedRef.current) return;
    try {
      if (!musicRef.current) {
        const m = new Audio("/ludo/sound/bg-music.mp3");
        m.loop = true; m.volume = 0.22; musicRef.current = m;
      }
      musicRef.current.play().catch(() => {});
    } catch {}
  }, []);
  useEffect(() => {
    const kick = () => startMusic();
    window.addEventListener("pointerdown", kick);
    return () => { window.removeEventListener("pointerdown", kick); musicRef.current?.pause(); musicRef.current = null; };
  }, [startMusic]);
  useEffect(() => {
    if (muted) musicRef.current?.pause();
    else startMusic();
  }, [muted, startMusic]);
  const sfx = {
    button: () => playSfx("button-click", 0.7),
    dice: () => playSfx("dice-roll", 1),
    step: () => playSfx("token-move", 0.55),
    leave: () => playSfx("token-out", 0.9),
    capture: () => playSfx("capture", 1),
    home: () => playSfx("home-reach", 0.9),
    win: () => playSfx("win", 1),
    lose: () => playSfx("lose", 0.9),
    six: () => playSfx("safe-star", 0.8),
    safe: () => playSfx("safe-star", 0.8),
    turn: () => playSfx("turn-change", 0.45),
    ladder: () => playSfx("ladder-climb", 0.9),
    snake: () => playSfx("snake-bite", 0.95),
  };

  const addCoins = useCallback((n: number) => {
    coinsRef.current += n; setCoins(coinsRef.current);
    try { localStorage.setItem("playridge:ludo-coins", String(coinsRef.current)); } catch {}
  }, []);
  /* --- Resume save: continuously persist unfinished game --- */
  useEffect(() => {
    if (screen !== "play" || !game) return;
    if (game.phase === "over") { clearSave(); return; }
    const on = onlineRef.current;
    writeSave({ kind: "ludo", mode, count: game.players.length, quick, diff, game: normGame(gameRef.current || game),
      online: on ? { role: on.role, code: on.code, seat: mySeat, name: myName, members: on.members } : null, ts: Date.now() });
  }, [game, screen, mode, quick, diff, mySeat, myName, members]);
  useEffect(() => {
    if (screen !== "snakes" || snakeScreen !== "play" || !sGame) return;
    if (sGame.phase === "over") { clearSave(); return; }
    const on = sOnlineRef.current;
    writeSave({ kind: "snakes", mode: sMode, count: sGame.players.length, quick: false, diff, sGame: normSnake(sGameRef.current || sGame),
      online: on ? { role: on.role, code: on.code, seat: sSeat, name: myName, members: on.members } : null, ts: Date.now() });
  }, [sGame, screen, snakeScreen, sMode, diff, sSeat, myName, sMembers]);
  const colorsFor = (n: number) => (n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]);
  const startGame = useCallback((m: Mode, n: number, q: boolean, allBots = false) => {
    const cols = colorsFor(n);
    const players: Player[] = cols.map((color, i) => ({
      color,
      name: allBots ? BOT_NAMES[color] : m === "friends" ? `Player ${i + 1}` : i === 0 ? "You" : BOT_NAMES[color],
      kind: allBots || (m !== "friends" && i > 0) ? "bot" : "human",
      tokens: new Array(q ? 2 : 4).fill(-1), rank: 0,
    }));
    busyRef.current = false;
    setGame({ players, turn: 0, dice: 6, phase: "roll", msg: players[0].name, six: 0, movable: [], rolling: false, blast: null });
    setPaused(false); setScreen("play"); setTimer(30);
  }, [setGame]);

  const nextTurn = useCallback((g: Game) => {
    let t = g.turn;
    do { t = (t + 1) % g.players.length; } while (g.players[t].rank > 0);
    g.turn = t; g.six = 0; g.phase = "roll"; g.movable = []; sfx.turn();
    g.msg = g.players[t].name;
  }, []);

  const doMove = useCallback(async (ti: number) => {
    const g = gameRef.current; if (!g || busyRef.current) return;
    busyRef.current = true;
    const pi = g.turn, pl = g.players[pi], dice = g.dice;
    const stepMs = fastRef.current ? 25 : 190;
    patch((x) => { x.phase = "anim"; x.movable = []; });
    let captured = false;
    if (pl.tokens[ti] < 0) {
      patch((x) => { x.players[pi].tokens[ti] = 0; x.msg = pl.name; });
      sfx.leave(); await sleep(fastRef.current ? 60 : 420);
    } else {
      for (let s = 0; s < dice; s++) {
        patch((x) => { x.players[pi].tokens[ti] += 1; });
        sfx.step(); await sleep(stepMs);
      }
    }
    const np = pl.tokens[ti];
    if (np <= 50) {
      const abs = absOf(pl.color, np);
      if (SAFE.has(abs)) sfx.safe();
      if (!SAFE.has(abs)) {
        const victims: [number, number][] = [];
        g.players.forEach((op, i) => { if (i !== pi) op.tokens.forEach((p, t2) => { if (p >= 0 && p <= 50 && absOf(op.color, p) === abs) victims.push([i, t2]); }); });
        if (victims.length) {
          captured = true;
          patch((x) => { x.blast = TRACK[abs].join(","); x.msg = pl.name; });
          sfx.capture(); await sleep(fastRef.current ? 80 : 550);
          patch((x) => { victims.forEach(([i, t2]) => { x.players[i].tokens[t2] = -1; }); x.blast = null; });
        }
      }
    }
    let extra = dice === 6 || captured;
    if (np === 56) { extra = true; sfx.home(); patch((x) => { x.msg = pl.name; }); await sleep(fastRef.current ? 60 : 450); }
    /* rank / finish */
    if (pl.tokens.every((p) => p === 56) && !pl.rank) {
      const rank = g.players.filter((p) => p.rank > 0).length + 1;
      patch((x) => { x.players[pi].rank = rank; });
    }
    const remaining = g.players.filter((p) => !p.rank);
    if (remaining.length <= 1) {
      if (remaining.length === 1) patch((x) => { x.players[g.players.indexOf(remaining[0])].rank = g.players.length; });
      patch((x) => { x.phase = "over"; x.msg = [...x.players].sort((a,b)=>(a.rank||99)-(b.rank||99))[0].name; });
      const winner = g.players.find((p) => p.rank === 1);
      addCoins(winner && winner.kind === "human" ? 500 : 50);
      if (winner && winner.kind !== "human" && g.players.some((p) => p.kind === "human")) sfx.lose(); else sfx.win();
      busyRef.current = false;
      await sleep(fastRef.current ? 100 : 900);
      setScreen("winner"); return;
    }
    if (pl.rank) extra = false;
    patch((x) => {
      if (extra) { x.phase = "roll"; x.msg = pl.name; }
      else nextTurn(x);
    });
    setTimer(30); busyRef.current = false;
  }, [patch, nextTurn, addCoins]);

  const doRoll = useCallback(async () => {
    const g = gameRef.current; if (!g || busyRef.current || g.phase !== "roll") return;
    busyRef.current = true;
    const pi = g.turn, pl = g.players[pi];
    patch((x) => { x.rolling = true; x.msg = pl.name; });
    sfx.dice();
    const t0 = Date.now();
    while (Date.now() - t0 < (fastRef.current ? 60 : 700)) {
      patch((x) => { x.dice = 1 + Math.floor(Math.random() * 6); });
      await sleep(60);
    }
    const dice = 1 + Math.floor(Math.random() * 6);
    patch((x) => { x.dice = dice; x.rolling = false; });
    if (dice === 6) { sfx.six(); patch((x) => { x.six += 1; }); } else patch((x) => { x.six = 0; });
    if (g.six >= 3) {
      patch((x) => { x.msg = pl.name; });
      await sleep(fastRef.current ? 80 : 900);
      patch((x) => nextTurn(x)); setTimer(30); busyRef.current = false; return;
    }
    const moves = legalMoves(g, pi, dice);
    if (!moves.length) {
      patch((x) => { x.msg = pl.name; });
      await sleep(fastRef.current ? 80 : 850);
      patch((x) => { if (dice === 6) { x.phase = "roll"; x.msg = pl.name; } else nextTurn(x); });
      setTimer(30); busyRef.current = false; return;
    }
    patch((x) => { x.phase = "move"; x.movable = moves; x.msg = pl.name; });
    setTimer(30); busyRef.current = false;
    if (pl.kind === "bot") {
      await sleep(fastRef.current ? 60 : 650);
      const pick = botPick(gameRef.current!, pi, dice, diff);
      if (pick >= 0) doMove(pick);
    } else if (moves.length === 1 && fastRef.current) doMove(moves[0]);
  }, [patch, nextTurn, doMove, diff]);

  /* ---------- Snakes & Ladders (Race to 100) ---------- */
  const setSGame = useCallback((g: SnakeGame | null) => { sGameRef.current = g; setSGameState(g ? { ...g } : null); }, []);
  const patchSnake = useCallback((fn: (g: SnakeGame) => void) => {
    const g = sGameRef.current; if (!g) return; fn(g); setSGame(g);
    const on = sOnlineRef.current;
    if (on && on.role === "host" && on.started) on.mqtt.publish(`playridge/snakes/${on.code}/msg`, JSON.stringify({ type: "state", game: g }));
  }, [setSGame]);
  const startSnakes = useCallback((m: Mode, n: number, allBots = false, names?: string[]) => {
    const cols = colorsFor(n);
    const players: SnakePlayer[] = cols.map((color, i) => ({
      color, pos: 0, rank: 0,
      name: names ? names[i] : allBots ? BOT_NAMES[color] : m === "friends" ? `Player ${i + 1}` : i === 0 ? "You" : BOT_NAMES[color],
      kind: allBots || (m !== "friends" && i > 0) ? "bot" : "human",
    }));
    sBusyRef.current = false;
    setSGame({ players, turn: 0, dice: 6, phase: "roll", msg: players[0].name, rolling: false });
    setSnakeScreen("play"); setScreen("snakes");
  }, [setSGame]);
  const snakeNext = (g: SnakeGame) => {
    let t = g.turn;
    do { t = (t + 1) % g.players.length; } while (g.players[t].rank > 0);
    g.turn = t; g.phase = "roll"; g.msg = g.players[t].name; sfx.turn();
  };
  const snakeRoll = useCallback(async () => {
    const g = sGameRef.current; if (!g || sBusyRef.current || g.phase !== "roll") return;
    sBusyRef.current = true;
    const pi = g.turn, pl = g.players[pi];
    patchSnake((x) => { x.rolling = true; x.phase = "anim"; x.msg = pl.name; });
    sfx.dice();
    const t0 = Date.now();
    while (Date.now() - t0 < (fastRef.current ? 50 : 700)) {
      patchSnake((x) => { x.dice = 1 + Math.floor(Math.random() * 6); });
      await sleep(60);
    }
    const dice = 1 + Math.floor(Math.random() * 6);
    patchSnake((x) => { x.dice = dice; x.rolling = false; });
    if (dice === 6) sfx.six();
    if (pl.pos + dice > 100) {
      patchSnake((x) => { x.msg = pl.name; });
      await sleep(fastRef.current ? 60 : 850);
      patchSnake((x) => { if (dice === 6) { x.phase = "roll"; x.msg = pl.name; } else snakeNext(x); });
      sBusyRef.current = false; return;
    }
    for (let s = 0; s < dice; s++) {
      patchSnake((x) => { x.players[pi].pos += 1; });
      sfx.step(); await sleep(fastRef.current ? 20 : 200);
    }
    let landed = pl.pos;
    if (LADDERS[landed]) {
      patchSnake((x) => { x.msg = pl.name; });
      sfx.ladder(); await sleep(fastRef.current ? 60 : 650);
      patchSnake((x) => { x.players[pi].pos = LADDERS[landed]; });
      landed = pl.pos;
    } else if (SNAKES[landed]) {
      patchSnake((x) => { x.msg = pl.name; });
      sfx.snake(); await sleep(fastRef.current ? 60 : 650);
      patchSnake((x) => { x.players[pi].pos = SNAKES[landed]; });
      landed = pl.pos;
    }
    if (landed === 100 && !pl.rank) {
      const rank = g.players.filter((p) => p.rank > 0).length + 1;
      patchSnake((x) => { x.players[pi].rank = rank; x.msg = pl.name; });
      sfx.win();
      await sleep(fastRef.current ? 60 : 700);
    }
    const remaining = g.players.filter((p) => !p.rank);
    if (remaining.length <= 1) {
      if (remaining.length === 1) patchSnake((x) => { x.players[g.players.indexOf(remaining[0])].rank = g.players.length; });
      patchSnake((x) => { x.phase = "over"; x.msg = [...x.players].sort((a,b)=>(a.rank||99)-(b.rank||99))[0].name; });
      const winner = g.players.find((p) => p.rank === 1);
      addCoins(winner && winner.kind === "human" ? 500 : 50);
      sBusyRef.current = false;
      await sleep(fastRef.current ? 80 : 800);
      setSnakeScreen("winner"); return;
    }
    patchSnake((x) => {
      if (dice === 6 && !pl.rank) { x.phase = "roll"; x.msg = pl.name; }
      else snakeNext(x);
    });
    sBusyRef.current = false;
  }, [patchSnake, addCoins]);
  useEffect(() => {
    if (screen !== "snakes" || snakeScreen !== "play" || !sGame) return;
    const pl = sGame.players[sGame.turn];
    if (pl.kind === "bot" && sGame.phase === "roll" && sOnlineRef.current?.role !== "guest") {
      const t = setTimeout(() => snakeRoll(), fastRef.current ? 60 : 750);
      return () => clearTimeout(t);
    }
  }, [sGame, screen, snakeScreen, snakeRoll]);
  const connectSnakes = (role: "host" | "guest", code: string, resume?: { members: Member[]; seat: number; name: string }) => {
    sOnlineRef.current?.mqtt.close();
    const mqtt = new MiniMqtt();
    const me: Member = { id: myId(), name: (resume?.name || myName).trim() || "Player", seat: resume?.seat ?? 0 };
    sOnlineRef.current = { role, code, myId: me.id, mqtt, members: resume ? resume.members : role === "host" ? [me] : [], started: !!resume };
    setSMembers(sOnlineRef.current.members); setSSeat(resume?.seat ?? 0); setSStatus("Connecting…");
    mqtt.onFail = () => setSStatus("Connection failed");
    mqtt.onOpen = () => {
      mqtt.subscribe(`playridge/snakes/${code}/msg`);
      setSStatus(role === "host" ? "Room ready" : "Joining…");
      if (role === "guest") {
        const sendJoin = () => mqtt.publish(`playridge/snakes/${code}/msg`, JSON.stringify({ type: "join", id: me.id, name: me.name }));
        sendJoin();
        let tries = 0;
        const iv = setInterval(() => { tries++; if (sOnlineRef.current?.members.length || tries > 6) { clearInterval(iv); if (tries > 6 && !sOnlineRef.current?.members.length) setSStatus("Room not found"); return; } sendJoin(); }, 2500);
      }
    };
    mqtt.onMsg = (_t, payload) => {
      let m: any; try { m = JSON.parse(payload); } catch { return; }
      const on = sOnlineRef.current; if (!on) return;
      if (m.type === "chat" && m.msg) { pushChat(m.msg, m.msg.from === on.myId); return; }
      if (on.role === "host") {
        if (m.type === "join") {
          const ex = on.members.find((x) => x.id === m.id);
          if (ex) { on.mqtt.publish(`playridge/snakes/${code}/msg`, JSON.stringify({ type: "welcome", to: m.id, seat: ex.seat, members: on.members, game: on.started ? sGameRef.current : null })); return; }
          if (on.started || on.members.length >= sCount) { on.mqtt.publish(`playridge/snakes/${code}/msg`, JSON.stringify({ type: "error", to: m.id, msg: on.started ? "Game already started" : "Room full" })); return; }
          const mem: Member = { id: m.id, name: String(m.name || "Player").slice(0, 14), seat: on.members.length };
          on.members = [...on.members, mem]; setSMembers(on.members); sfx.home();
          on.mqtt.publish(`playridge/snakes/${code}/msg`, JSON.stringify({ type: "welcome", to: m.id, seat: mem.seat, members: on.members, game: null }));
          on.mqtt.publish(`playridge/snakes/${code}/msg`, JSON.stringify({ type: "lobby", members: on.members }));
        } else if (m.type === "action") {
          const seat = on.members.find((x) => x.id === m.from)?.seat;
          const g = sGameRef.current;
          if (g && seat === g.turn && m.kind === "roll" && g.phase === "roll") snakeRoll();
        }
      } else {
        if (m.type === "welcome" && m.to === on.myId) {
          on.members = m.members; setSMembers(m.members); setSSeat(m.seat); setSStatus("Joined");
          if (m.game) { on.started = true; setSGame(m.game); setSnakeScreen("play"); }
        } else if (m.type === "lobby") { on.members = m.members; setSMembers(m.members); }
        else if (m.type === "error" && m.to === on.myId) setSStatus(m.msg);
        else if (m.type === "start") { on.started = true; if (m.seats?.[on.myId] !== undefined) setSSeat(m.seats[on.myId]); setSGame(m.game); setSnakeScreen("play"); sfx.home(); }
        else if (m.type === "state" && on.started) { setSGame(m.game); if (m.game.phase === "over") setTimeout(() => setSnakeScreen("winner"), 800); }
      }
    };
    mqtt.connect();
  };
  const createSnakeRoom = () => {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    setSCode(code); sfx.button(); setSnakeScreen("room"); connectSnakes("host", code);
  };
  const joinSnakeRoom = () => {
    const code = sJoin.trim().toUpperCase(); if (code.length < 4) return;
    setSCode(code); sfx.button(); setSnakeScreen("room"); connectSnakes("guest", code);
  };
  const startSnakeOnline = () => {
    const on = sOnlineRef.current; if (!on || on.role !== "host" || on.members.length < 2) return;
    const names = on.members.map((mem) => mem.name);
    const cols = colorsFor(on.members.length);
    const players: SnakePlayer[] = on.members.map((mem, i) => ({ color: cols[i], name: names[i], kind: "human", pos: 0, rank: 0 }));
    const g: SnakeGame = { players, turn: 0, dice: 6, phase: "roll", msg: players[0].name, rolling: false };
    on.started = true; sBusyRef.current = false;
    const seats: Record<string, number> = {}; on.members.forEach((mem, i) => { seats[mem.id] = i; });
    setSSeat(0); setSGame(g); setSnakeScreen("play");
    on.mqtt.publish(`playridge/snakes/${on.code}/msg`, JSON.stringify({ type: "start", seats, game: g }));
  };
  const leaveSnakes = () => { sOnlineRef.current?.mqtt.close(); sOnlineRef.current = null; };

  /* bot turns + human timer */
  useEffect(() => {
    if (screen !== "play" || !game || paused) return;
    const pl = game.players[game.turn];
    if (pl.kind === "bot" && game.phase === "roll" && !game.rolling && onlineRef.current?.role !== "guest") {
      const t = setTimeout(() => doRoll(), fastRef.current ? 80 : 750);
      return () => clearTimeout(t);
    }
  }, [game, screen, paused, doRoll]);
  useEffect(() => {
    if (screen !== "play" || !game || paused) return;
    const pl = game.players[game.turn];
    if (pl.kind !== "human" || (game.phase !== "roll" && game.phase !== "move")) return;
    if (onlineRef.current && game.turn !== mySeat) return;
    const iv = setInterval(() => setTimer((s) => {
      if (s <= 1) {
        clearInterval(iv);
        const g = gameRef.current;
        const on = onlineRef.current;
        if (on?.role === "guest") {
          if (g && g.phase === "roll") on.mqtt.publish(`playridge/ludo/${on.code}/msg`, JSON.stringify({ type: "action", from: on.myId, kind: "roll" }));
          else if (g && g.phase === "move" && g.movable.length) on.mqtt.publish(`playridge/ludo/${on.code}/msg`, JSON.stringify({ type: "action", from: on.myId, kind: "move", ti: g.movable[0] }));
        } else if (g && g.phase === "roll") doRoll();
        else if (g && g.phase === "move" && g.movable.length) doMove(g.movable[0]);
        return 30;
      }
      return s - 1;
    }), 1000);
    return () => clearInterval(iv);
  }, [game?.turn, game?.phase, screen, paused, doRoll, doMove]);


  useEffect(() => {
    (window as any).__ludoRidge = {
      state: () => gameRef.current ? { turn: gameRef.current.turn, phase: gameRef.current.phase, dice: gameRef.current.dice, msg: gameRef.current.msg, players: gameRef.current.players.map((p) => ({ name: p.name, color: p.color, tokens: [...p.tokens], rank: p.rank })) } : null,
      startBots: () => { fastRef.current = true; startGame("computer", 4, true, true); },
      trackLen: TRACK.length,
      snakes: () => sGameRef.current ? { turn: sGameRef.current.turn, phase: sGameRef.current.phase, msg: sGameRef.current.msg, players: sGameRef.current.players.map((p) => ({ name: p.name, pos: p.pos, rank: p.rank })) } : null,
      startSnakesBots: () => { fastRef.current = true; startSnakes("computer", 4, true); },
    };
  }, [startGame, startSnakes]);

  const myId = () => {
    try {
      let id = localStorage.getItem("playridge:ludo-id");
      if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem("playridge:ludo-id", id); }
      return id;
    } catch { return Math.random().toString(36).slice(2, 10); }
  };
  const publishLobby = () => {
    const on = onlineRef.current; if (!on) return;
    on.mqtt.publish(`playridge/ludo/${on.code}/msg`, JSON.stringify({ type: "lobby", members: on.members }));
  };
  const connectOnline = (role: "host" | "guest", code: string, resume?: { members: Member[]; seat: number; name: string }) => {
    onlineRef.current?.mqtt.close();
    const mqtt = new MiniMqtt();
    const me: Member = { id: myId(), name: (resume?.name || myName).trim() || "Player", seat: resume?.seat ?? 0 };
    onlineRef.current = { role, code, myId: me.id, mqtt, members: resume ? resume.members : role === "host" ? [me] : [], started: !!resume };
    setMembers(onlineRef.current.members);
    setMySeat(resume?.seat ?? 0);
    setOnlineStatus("Connecting…");
    mqtt.onFail = () => setOnlineStatus("Connection failed");
    mqtt.onOpen = () => {
      mqtt.subscribe(`playridge/ludo/${code}/msg`);
      setOnlineStatus(role === "host" ? "Room ready" : "Joining…");
      if (role === "host" && resume && gameRef.current) mqtt.publish(`playridge/ludo/${code}/msg`, JSON.stringify({ type: "state", game: gameRef.current }));
      if (role === "guest") {
        const sendJoin = () => mqtt.publish(`playridge/ludo/${code}/msg`, JSON.stringify({ type: "join", id: me.id, name: me.name }));
        sendJoin();
        let tries = 0;
        const iv = setInterval(() => {
          tries++;
          if (onlineRef.current?.members.length || tries > 6) { clearInterval(iv); if (tries > 6 && !onlineRef.current?.members.length) setOnlineStatus("Room not found"); return; }
          sendJoin();
        }, 2500);
      }
    };
    mqtt.onMsg = (_topic, payload) => {
      let m: any; try { m = JSON.parse(payload); } catch { return; }
      const on = onlineRef.current; if (!on) return;
      if (m.type === "chat" && m.msg) { pushChat(m.msg, m.msg.from === on.myId); return; }
      if (on.role === "host") {
        if (m.type === "join") {
          const existing = on.members.find((x) => x.id === m.id);
          if (existing) {
            on.mqtt.publish(`playridge/ludo/${code}/msg`, JSON.stringify({ type: "welcome", to: m.id, seat: existing.seat, members: on.members, game: on.started ? gameRef.current : null }));
            return;
          }
          if (on.started) { on.mqtt.publish(`playridge/ludo/${code}/msg`, JSON.stringify({ type: "error", to: m.id, msg: "Game already started" })); return; }
          if (on.members.length >= count) { on.mqtt.publish(`playridge/ludo/${code}/msg`, JSON.stringify({ type: "error", to: m.id, msg: "Room full" })); return; }
          const member: Member = { id: m.id, name: String(m.name || "Player").slice(0, 14), seat: on.members.length };
          on.members = [...on.members, member]; setMembers(on.members);
          sfx.home();
          on.mqtt.publish(`playridge/ludo/${code}/msg`, JSON.stringify({ type: "welcome", to: m.id, seat: member.seat, members: on.members, game: null }));
          publishLobby();
        } else if (m.type === "action") {
          const seat = on.members.find((x) => x.id === m.from)?.seat;
          const g = gameRef.current;
          if (!g || seat !== g.turn) return;
          if (m.kind === "roll" && g.phase === "roll") doRoll();
          else if (m.kind === "move" && g.phase === "move" && g.movable.includes(m.ti)) doMove(m.ti);
        } else if (m.type === "leave") {
          const g = gameRef.current;
          const seat = on.members.find((x) => x.id === m.from)?.seat;
          if (on.started && g && seat !== undefined && g.players[seat]) {
            patch((x) => { x.players[seat].kind = "bot"; x.players[seat].name += " (left)"; x.msg = `${x.players[seat].name}`; });
          } else {
            on.members = on.members.filter((x) => x.id !== m.from).map((x, i) => ({ ...x, seat: i }));
            setMembers(on.members); publishLobby();
          }
        }
      } else {
        if (m.type === "welcome" && m.to === on.myId) {
          on.members = m.members; setMembers(m.members); setMySeat(m.seat);
          setOnlineStatus("Joined");
          if (m.game) { on.started = true; setGame(m.game); setScreen(m.game.phase === "over" ? "winner" : "play"); }
        } else if (m.type === "lobby") {
          on.members = m.members; setMembers(m.members);
          const me2 = m.members.find((x: Member) => x.id === on.myId);
          if (me2) setMySeat(me2.seat);
        } else if (m.type === "error" && m.to === on.myId) {
          setOnlineStatus(m.msg);
        } else if (m.type === "start") {
          on.started = true;
          if (m.seats && m.seats[on.myId] !== undefined) setMySeat(m.seats[on.myId]);
          setGame(m.game); setScreen("play"); sfx.home();
        } else if (m.type === "state" && on.started) {
          setGame(m.game);
          if (m.game.phase === "over") setTimeout(() => setScreen("winner"), 900);
        }
      }
    };
    mqtt.connect();
  };
  const createRoom = () => {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    setRoomCode(code); sfx.button(); setScreen("room");
    connectOnline("host", code);
  };
  const joinRoom = () => {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) return;
    setRoomCode(code); sfx.button(); setScreen("room");
    connectOnline("guest", code);
  };
  const startOnlineGame = () => {
    const on = onlineRef.current; if (!on || on.role !== "host" || on.members.length < 2) return;
    const cols = colorsFor(on.members.length);
    const players: Player[] = on.members.map((mem, i) => ({
      color: cols[i], name: mem.name, kind: "human" as const,
      tokens: new Array(4).fill(-1), rank: 0,
    }));
    const g: Game = { players, turn: 0, dice: 6, phase: "roll", msg: players[0].name, six: 0, movable: [], rolling: false, blast: null };
    on.started = true; busyRef.current = false;
    const seats: Record<string, number> = {};
    on.members.forEach((mem, i) => { seats[mem.id] = i; });
    setMySeat(0); setGame(g); setScreen("play"); setTimer(30);
    on.mqtt.publish(`playridge/ludo/${on.code}/msg`, JSON.stringify({ type: "start", seats, game: g }));
  };
  const leaveOnline = () => {
    const on = onlineRef.current;
    if (on) { on.mqtt.publish(`playridge/ludo/${on.code}/msg`, JSON.stringify({ type: "leave", from: on.myId })); on.mqtt.close(); onlineRef.current = null; }
  };

  const sendChat = (text: string) => {
    const t = text.trim().slice(0, 120); if (!t) return;
    const isSnake = screen === "snakes";
    const on = isSnake ? sOnlineRef.current : onlineRef.current; if (!on) return;
    const seat = isSnake ? sSeat : mySeat;
    const players = isSnake ? sGameRef.current?.players : gameRef.current?.players;
    const msg: ChatMsg = { id: Math.random().toString(36).slice(2, 10), from: on.myId, name: myName.trim() || "Player", color: players?.[seat]?.color ?? 0, text: t };
    pushChat(msg, true); setChatInput("");
    on.mqtt.publish(`playridge/${isSnake ? "snakes" : "ludo"}/${on.code}/msg`, JSON.stringify({ type: "chat", msg }));
  };
  const doResume = () => {
    const sv = resumeSave; if (!sv) return;
    setResumeSave(null); setChat([]); setChatUnread(0); busyRef.current = false; sBusyRef.current = false;
    if (sv.kind === "ludo" && sv.game) {
      setMode(sv.mode); setCount(sv.count); setQuick(sv.quick); setDiff(sv.diff);
      setGame(normGame(sv.game)); setPaused(false); setTimer(30); setScreen("play");
      if (sv.online) { setMyName(sv.online.name); setRoomCode(sv.online.code); connectOnline(sv.online.role, sv.online.code, { members: sv.online.members, seat: sv.online.seat, name: sv.online.name }); }
    } else if (sv.kind === "snakes" && sv.sGame) {
      setSMode(sv.mode); setSCount(sv.count);
      setSGame(normSnake(sv.sGame)); setSnakeScreen("play"); setScreen("snakes");
      if (sv.online) { setMyName(sv.online.name); setSCode(sv.online.code); connectSnakes(sv.online.role, sv.online.code, { members: sv.online.members, seat: sv.online.seat, name: sv.online.name }); }
    }
    sfx.button();
  };
  const declineResume = () => { clearSave(); setResumeSave(null); setScreen("menu"); sfx.button(); };
  const goMenuWithSave = () => { const sv = readSave(); setScreen("menu"); if (sv) setResumeSave(sv); };

  const cellClass = (r: number, c: number) => {
    if (r < 6 && c < 6) return "yard yard0";
    if (r < 6 && c > 8) return "yard yard1";
    if (r > 8 && c > 8) return "yard yard2";
    if (r > 8 && c < 6) return "yard yard3";
    if (r >= 6 && r <= 8 && c >= 6 && c <= 8) return "centre-cell";
    for (let col = 0; col < 4; col++) if (HOME_COL[col].some(([hr, hc]) => hr === r && hc === c)) return `cell home${col}`;
    const ti = TRACK.findIndex(([tr, tc]) => tr === r && tc === c);
    if (ti >= 0) {
      const startCol = OFFSET.indexOf(ti);
      return "cell" + (startCol >= 0 ? ` start${startCol}` : "") + (SAFE.has(ti) ? " safe" : "");
    }
    return "cell";
  };
  const isSafeCell = (r: number, c: number) => {
    const ti = TRACK.findIndex(([tr, tc]) => tr === r && tc === c);
    return ti >= 0 && SAFE.has(ti);
  };

  const renderBoard = () => {
    if (!game) return null;
    /* group tokens by position for offsets */
    const groups = new Map<string, number>();
    const flat: { pi: number; ti: number; r: number; c: number; key: string; slot: number; total: number }[] = [];
    game.players.forEach((pl, pi) => pl.tokens.forEach((p, ti) => {
      const [r, c] = cellOf(pl.color, p, ti);
      const key = `${r.toFixed(1)},${c.toFixed(1)}`;
      flat.push({ pi, ti, r, c, key, slot: 0, total: 1 });
    }));
    flat.forEach((f) => groups.set(f.key, (groups.get(f.key) || 0) + 1));
    const seen = new Map<string, number>();
    flat.forEach((f) => { f.total = groups.get(f.key)!; f.slot = seen.get(f.key) || 0; seen.set(f.key, f.slot + 1); });
    const cur = game.players[game.turn];
    return (
      <div className="lr-board">
        {Array.from({ length: 225 }, (_, i) => {
          const r = Math.floor(i / 15), c = i % 15;
          return <div key={i} className={cellClass(r, c)}>{isSafeCell(r, c) ? "★" : ""}</div>;
        })}
        {[0, 1, 2, 3].map((col) => (
          <div key={col} className={`lr-yardbox yb${col}`}>
            {BASE_SPOTS[col].map(([r, c], i) => (
              <span key={i} className="lr-spot" style={{ left: `${((c - (col === 1 || col === 2 ? 9 : 0) - 0.93) / 4.14) * 100}%`, top: `${((r - (col >= 2 ? 9 : 0) - 0.93) / 4.14) * 100}%`, borderColor: COLORS[col].main }} />
            ))}
          </div>
        ))}
        <div className="lr-centre" />
        {game.blast && (() => { const [r, c] = game.blast.split(",").map(Number); return <div className="lr-blast" style={{ left: `${((c + 0.5) / 15) * 100}%`, top: `${((r + 0.5) / 15) * 100}%` }}>💥</div>; })()}
        {flat.map((f) => {
          const pl = game.players[f.pi];
          const movable = game.phase === "move" && f.pi === game.turn && game.movable.includes(f.ti) && cur.kind === "human" && (!onlineRef.current || game.turn === mySeat);
          const off = f.total > 1 ? [(f.slot % 2 - 0.5) * 3.4, (Math.floor(f.slot / 2) - 0.5) * 3.4] : [0, 0];
          const size = f.total > 1 ? 6.9 : pl.tokens[f.ti] < 0 ? 7.6 : 8.9;
          const tx = Math.min(96, Math.max(4, (f.c / 15) * 100 + off[0]));
          const ty = Math.min(97, Math.max(3, (f.r / 15) * 100 + off[1]));
          return (
            <button key={`${f.pi}-${f.ti}`} aria-label={`${pl.name} token ${f.ti + 1}`}
              className={"lr-token" + (movable ? " movable" : "")}
              style={{ ["--x" as string]: tx, ["--y" as string]: ty, ["--lift" as string]: ty < 9 ? "58%" : "84%", width: `${size}cqw`, zIndex: movable ? 30 : 10 + f.slot }}
              onClick={() => { if (movable) { sfx.button(); if (onlineRef.current?.role === "guest") onlineRef.current.mqtt.publish(`playridge/ludo/${onlineRef.current.code}/msg`, JSON.stringify({ type: "action", from: onlineRef.current.myId, kind: "move", ti: f.ti })); else doMove(f.ti); } }}>
              <img src={`/ludo/token-${COLORS[pl.color].name.toLowerCase()}${pl.tokens[f.ti] === 56 ? "-crown" : ""}.webp`} alt="" draggable={false} />
            </button>
          );
        })}
      </div>
    );
  };

  const playerCard = (pl: Player, pi: number) => {
    if (!game) return null;
    const active = game.turn === pi && game.phase !== "over";
    const home = pl.tokens.filter((p) => p === 56).length;
    return (
      <div key={pi} className={"lr-pcard" + (active ? " active" : "")} style={{ borderColor: active ? COLORS[pl.color].main : "transparent" }}>
        <span className="lr-pbar" style={{ background: COLORS[pl.color].main }} />
        <img className="lr-avatar" src={`/ludo/avatar-${/priya|meera/i.test(pl.name) ? "girl" : "boy"}.webp`} alt="" />
        <div className="lr-pinfo">
          <b>{pl.name}{pl.rank ? ` · #${pl.rank}` : ""}</b>
          <small>{active ? "YOUR TURN" : home ? `${home} home` : pl.tokens.every((p) => p < 0) ? "At yard" : "Playing"}</small>
        </div>
        {active && pl.kind === "human" && (
          <svg className="lr-ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" className="ring-bg" /><circle cx="18" cy="18" r="15" className="ring-fg" style={{ strokeDashoffset: 94 * (1 - timer / 30), stroke: timer <= 8 ? "#ff405c" : "#a3e635" }} /></svg>
        )}
      </div>
    );
  };


  const diceFace = (n: number) => (
    <span className="lr-cssdice" aria-label={`Dice ${n}`}>{({1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8]} as Record<number,number[]>)[n].map(i=><i key={i} style={{gridArea:`${Math.floor(i/3)+1}/${i%3+1}`}} />)}</span>
  );
  const coinPill = () => (
    <span className="lr-coinpill"><span className="lr-coin">🪙</span>{coins.toLocaleString("en-IN")}<button aria-label="Get coins" onClick={claimReward}>+</button></span>
  );
  const claimReward = () => {
    try {
      const today = new Date().toDateString();
      if (localStorage.getItem("playridge:ludo-reward") === today) { setToast("Aaj ka reward mil gaya hai 🎁 Kal phir aana!"); }
      else { localStorage.setItem("playridge:ludo-reward", today); addCoins(200); sfx.home(); setToast("+200 coins mile! 🪙"); }
    } catch { addCoins(200); setToast("+200 coins mile! 🪙"); }
    setTimeout(() => setToast(""), 2600);
  };
  const rollAction = () => {
    if (!game || game.phase !== "roll" || game.players[game.turn].kind !== "human") return;
    if (onlineRef.current && game.turn !== mySeat) return;
    if (onlineRef.current?.role === "guest") onlineRef.current.mqtt.publish(`playridge/ludo/${onlineRef.current.code}/msg`, JSON.stringify({ type: "action", from: onlineRef.current.myId, kind: "roll" }));
    else doRoll();
  };


  /* Dice lives OUTSIDE the card, in a fixed bay at the player's own side
     (Ludo King style). Every corner reserves its bay, so the dice moving
     between players never shifts the layout. */
  const ludoDiceBay = (pi: number | null) => {
    const pl = pi === null || !game ? null : game.players[pi];
    if (!pl || pi === null || !game) return <span className="lr-dicebay" aria-hidden="true" />;
    const active = game.turn === pi && game.phase !== "over";
    const ready = active && game.phase === "roll" && pl.kind === "human" && (!onlineRef.current || game.turn === mySeat);
    return (
      <span className={"lr-dicebay" + (active ? " on" : "")} style={{ ["--pc" as string]: COLORS[pl.color].main }}>
        {active ? (
          <button className={"lr-sidedice" + (game.rolling ? " rolling" : "") + (ready ? " ready" : "")}
            aria-label={`${pl.name} dice`} onClick={rollAction}>{diceFace(game.dice)}</button>
        ) : (
          <img className="lr-ptoken" src={`/ludo/token-${COLORS[pl.color].name.toLowerCase()}.webp`} alt="" />
        )}
      </span>
    );
  };
  const snakeDiceBay = (pi: number | null) => {
    const pl = pi === null || !sGame ? null : sGame.players[pi];
    if (!pl || pi === null || !sGame) return <span className="lr-dicebay" aria-hidden="true" />;
    const active = sGame.turn === pi && sGame.phase !== "over";
    const canRoll = active && pl.kind === "human" && sGame.phase === "roll" && (!sOnlineRef.current || pi === sSeat);
    return (
      <span className={"lr-dicebay" + (active ? " on" : "")} style={{ ["--pc" as string]: COLORS[pl.color].main }}>
        {active ? (
          <button className={"lr-sidedice" + (sGame.rolling ? " rolling" : "") + (canRoll ? " ready" : "")} aria-label={`${pl.name} dice`}
            onClick={() => { if (!canRoll) return; if (sOnlineRef.current?.role === "guest") sOnlineRef.current.mqtt.publish(`playridge/snakes/${sOnlineRef.current.code}/msg`, JSON.stringify({ type: "action", from: sOnlineRef.current.myId, kind: "roll" })); else snakeRoll(); }}>{diceFace(sGame.dice)}</button>
        ) : (
          <img className="lr-ptoken" src={`/ludo/token-${COLORS[pl.color].name.toLowerCase()}.webp`} alt="" />
        )}
      </span>
    );
  };
  const emptyCard = <div className="lr-pcard lr-empty" aria-hidden="true" />;

  const snakeCard = (pl: SnakePlayer, pi: number) => {
    if (!sGame) return null;
    const active = sGame.turn === pi && sGame.phase !== "over";
    return (
      <div key={pi} className={"lr-pcard" + (active ? " active" : "")}>
        <span className="lr-pbar" style={{ background: COLORS[pl.color].main }} />
        <img className="lr-avatar" src={`/ludo/avatar-${/priya|meera/i.test(pl.name) ? "girl" : "boy"}.webp`} alt="" />
        <div className="lr-pinfo">
          <b>{pl.name}{pl.rank ? ` · #${pl.rank}` : ""}</b>
          <small>{`At ${pl.pos}`}</small>
        </div>
      </div>
    );
  };

  const ranked = game ? [...game.players].sort((a, b) => (a.rank || 99) - (b.rank || 99)) : [];

  return (
    <main className="lr">
      <style>{CSS}</style>

      {screen === "menu" && (
        <div className="lr-screen lr-menu">
          <div className="lr-topbar">
            <Link href="/" className="lr-iconbtn" aria-label="PlayRidge home">‹</Link>
            <span className="lr-toptitle">LUDO RIDGE</span>
            <button className="lr-iconbtn" aria-label="Music on off" onClick={() => setMuted(!muted)}>{muted ? "🔕" : "🔔"}</button>
            {coinPill()}
          </div>
          <div className="lr-logo">
            <span className="lr-confetti-bg">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 41) % 100}%`, top: `${(i * 29) % 100}%`, background: ["#ff405c", "#ffd23e", "#42d9ff", "#a3e635", "#ff8ac2"][i % 5], transform: `rotate(${i * 47}deg)` }} />)}</span>
            <img className="lr-logo-pawn left" src="/ludo/token-red.webp" alt="" />
            <img className="lr-logo-pawn right" src="/ludo/token-blue.webp" alt="" />
            <div className="lr-crown">👑</div>
            <h1 className="lr-title">LUDO<br /><span>RIDGE</span></h1>
            <span className="lr-logo-dice d1">{diceFace(5)}</span>
            <span className="lr-logo-dice d2">{diceFace(3)}</span>
            <span className="lr-logo-star">★</span>
          </div>
          <button className="lr-playnow" onClick={() => { sfx.button(); setMode("computer"); setCount(4); setQuick(false); startGame("computer", 4, false); }}>
            <span className="lr-play-ic">▶</span> PLAY NOW
          </button>
          <div className="lr-roomrow">
            <button className="lr-createroom" onClick={() => { sfx.button(); setMode("online"); setCount(4); setScreen("setup"); }}>CREATE ROOM</button>
            <button className="lr-joincode" onClick={() => { sfx.button(); setMode("online"); setCount(4); setScreen("setup"); }}>JOIN CODE</button>
          </div>
          <div className="lr-grid2">
            <button className="lr-cardbtn" onClick={() => { sfx.button(); setMode("computer"); setScreen("setup"); }}>
              <span className="lr-card-ic">🤖</span><span><b>COMPUTER</b><small>Offline</small></span>
            </button>
            <button className="lr-cardbtn" onClick={() => { sfx.button(); setMode("friends"); setScreen("setup"); }}>
              <span className="lr-card-ic">👥</span><span><b>FRIENDS</b><small>Same phone</small></span>
            </button>
            <button className="lr-cardbtn" onClick={() => { sfx.button(); setMode("computer"); setCount(4); setQuick(true); startGame("computer", 4, true); }}>
              <span className="lr-card-ic">⚡</span><span><b>QUICK</b><small>2 goti • Fast</small></span>
            </button>
            <button className="lr-cardbtn" onClick={() => { sfx.button(); setSnakeScreen("setup"); setScreen("snakes"); }}>
              <span className="lr-card-ic">🏆</span><span><b>SNAKES</b><small>Race to 100</small></span>
            </button>
          </div>
          {toast && <div className="lr-toast">{toast}</div>}
          <div className="lr-bottomnav">
            <Link href="/" className="on"><span>⌂</span>HOME</Link>
            <button onClick={() => { sfx.button(); setMode("computer"); startGame("computer", 4, false); }}><span>▶</span>PLAY</button>
            <button onClick={claimReward}><span>🎁</span>REWARDS</button>
            <button onClick={() => { sfx.button(); setMode("online"); setScreen("setup"); }}><span>👤</span>PROFILE</button>
          </div>
        </div>
      )}

      {screen === "setup" && (
        <div className="lr-screen lr-setup">
          <div className="lr-topbar">
            <button className="lr-iconbtn" aria-label="Back" onClick={() => setScreen("menu")}>‹</button>
            <span className="lr-brand">{mode === "online" ? "Online Room" : mode === "computer" ? "Vs Computer" : "Friends"}</span>
            <button className="lr-iconbtn" aria-label="Sound" onClick={() => setMuted(!muted)}>{muted ? "🔕" : "🔔"}</button>
          </div>
          <div className="lr-card">
            <h2>Players</h2>
            <div className="lr-seg">
              {[2, 3, 4].map((n) => <button key={n} className={count === n ? "on" : ""} onClick={() => { sfx.button(); setCount(n); }}>{n} Players</button>)}
            </div>
            {mode === "computer" && (<>
              <h2>Difficulty</h2>
              <div className="lr-seg">
                {["Easy", "Normal", "Hard"].map((d) => <button key={d} className={diff === d ? "on" : ""} onClick={() => { sfx.button(); setDiff(d); }}>{d}</button>)}
              </div>
            </>)}
            {mode !== "online" && (<>
              <h2>Game Type</h2>
              <div className="lr-seg">
                <button className={!quick ? "on" : ""} onClick={() => { sfx.button(); setQuick(false); }}>Classic · 4 tokens</button>
                <button className={quick ? "on" : ""} onClick={() => { sfx.button(); setQuick(true); }}>Quick · 2 tokens</button>
              </div>
            </>)}
            {mode === "online" ? (<>
              <h2>Your Name</h2>
              <div className="lr-joinrow"><input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="NAME" maxLength={14} aria-label="Your name" style={{ letterSpacing: ".05em" }} /></div>
              <button className="lr-bigbtn" onClick={createRoom}>Create Room</button>
              <div className="lr-or">— or join —</div>
              <div className="lr-joinrow">
                <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="ROOM CODE" maxLength={6} aria-label="Room code" />
                <button className="lr-joinbtn" onClick={joinRoom}>Join</button>
              </div>
              
            </>) : (
              <button className="lr-bigbtn" onClick={() => { sfx.button(); startGame(mode, count, quick); }}>▶ Start Game</button>
            )}
          </div>
        </div>
      )}

      {screen === "room" && (
        <div className="lr-screen lr-setup">
          <div className="lr-topbar">
            <button className="lr-iconbtn" aria-label="Back" onClick={() => { leaveOnline(); setScreen("setup"); }}>‹</button>
            <span className="lr-brand">Waiting Room</span>
            <button className="lr-iconbtn" aria-label="Sound" onClick={() => setMuted(!muted)}>{muted ? "🔕" : "🔔"}</button>
          </div>
          <div className="lr-card">
            <p className="lr-roomlabel">Room Code</p>
            <div className="lr-roomcode">{roomCode}</div>
            <button className="lr-howbtn" onClick={() => { try { navigator.clipboard.writeText(roomCode); } catch {} sfx.button(); }}>Copy Code</button>
            <div className="lr-slots">
              {Array.from({ length: count }, (_, i) => {
                const mem = members[i];
                const color = colorsFor(count)[i];
                return (
                  <div key={i} className={"lr-slot" + (mem ? " filled" : "")}>
                    <img src={`/ludo/token-${COLORS[color].name.toLowerCase()}.webp`} alt="" />
                    <b>{mem ? mem.name + (mem.id === onlineRef.current?.myId ? " (You)" : "") : "Waiting…"}</b>
                    <small>{COLORS[color].name}{i === 0 ? " · Host" : ""}</small>
                  </div>
                );
              })}
            </div>
            {onlineRef.current?.role === "host" ? (
              <button className="lr-bigbtn" disabled={members.length < 2} onClick={() => { sfx.button(); startOnlineGame(); }}>
                {members.length < 2 ? "Waiting…" : `▶ Start Game (${members.length} players)`}
              </button>
            ) : (
              <p className="lr-note">Waiting…</p>
            )}
            <p className="lr-note">{onlineStatus}</p>
          </div>
        </div>
      )}

      {(screen === "play" || screen === "winner") && game && (
        <div className="lr-screen lr-play">
          <div className="lr-topbar">
            <button className="lr-iconbtn" aria-label="Back to menu" onClick={goMenuWithSave}>‹</button>
            <span className="lr-toptitle">{mode === "online" ? "LUDO • ONLINE" : mode === "friends" ? "LUDO • FRIENDS" : "LUDO • COMPUTER"}</span>
            {coinPill()}
          </div>
          <div className="lr-cards">
            {ludoDiceBay(0)}{playerCard(game.players[0], 0)}
            {game.players.length > 2 ? playerCard(game.players[1], 1) : emptyCard}
            {ludoDiceBay(game.players.length > 2 ? 1 : null)}
          </div>
          {renderBoard()}
          <div className="lr-cards">
            {ludoDiceBay(game.players.length > 3 ? 3 : null)}
            {game.players.length > 3 ? playerCard(game.players[3], 3) : emptyCard}
            {playerCard(game.players[game.players.length > 2 ? 2 : 1], game.players.length > 2 ? 2 : 1)}
            {ludoDiceBay(game.players.length > 2 ? 2 : 1)}
          </div>
          <div className="lr-bannerrow">
            <button className="lr-iconbtn lr-chatbtn" aria-label={onlineRef.current ? "Chat" : "Pause"} onClick={() => onlineRef.current ? setChatOpen(true) : setPaused(true)}>{onlineRef.current ? "💬" : "⏸"}{onlineRef.current && chatUnread > 0 && <span className="lr-badge">{chatUnread}</span>}</button>
            <div className="lr-msg">{game.msg}</div>
            <button className="lr-iconbtn" aria-label="Sound" onClick={() => setMuted(!muted)}>{muted ? "🔕" : "🔊"}</button>
          </div>
        </div>
      )}

      {screen === "snakes" && (
        <div className="lr-screen lr-play">
          <div className="lr-topbar">
            <button className="lr-iconbtn" aria-label="Back" onClick={() => { if (snakeScreen === "play") { goMenuWithSave(); } else { leaveSnakes(); setScreen("menu"); } }}>‹</button>
            <span className="lr-toptitle">{sMode === "online" ? "SNAKES • ONLINE" : "SNAKES • RACE TO 100"}</span>
            {coinPill()}
          </div>

          {snakeScreen === "setup" && (
            <div className="lr-card" style={{ marginTop: "3dvh" }}>
              <div className="lr-snake-hero">🐍🪜</div>
              <h2 style={{ textAlign: "center", fontSize: 22 }}>SNAKES &amp; LADDERS</h2>
              
              <h2>Mode</h2>
              <div className="lr-seg">
                <button className={sMode === "computer" ? "on" : ""} onClick={() => { sfx.button(); setSMode("computer"); }}>🤖 Computer</button>
                <button className={sMode === "friends" ? "on" : ""} onClick={() => { sfx.button(); setSMode("friends"); }}>👥 Friends</button>
                <button className={sMode === "online" ? "on" : ""} onClick={() => { sfx.button(); setSMode("online"); }}>🌐 Online</button>
              </div>
              <h2>Players</h2>
              <div className="lr-seg">
                {[2, 3, 4].map((n) => <button key={n} className={sCount === n ? "on" : ""} onClick={() => { sfx.button(); setSCount(n); }}>{n} Players</button>)}
              </div>
              {sMode === "online" ? (<>
                <h2>Your Name</h2>
                <div className="lr-joinrow"><input value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="NAME" maxLength={14} aria-label="Your name" style={{ letterSpacing: ".05em" }} /></div>
                <button className="lr-bigbtn" onClick={createSnakeRoom}>Create Room</button>
                <div className="lr-or">— or join —</div>
                <div className="lr-joinrow">
                  <input value={sJoin} onChange={(e) => setSJoin(e.target.value.toUpperCase())} placeholder="ROOM CODE" maxLength={6} aria-label="Room code" />
                  <button className="lr-joinbtn" onClick={joinSnakeRoom}>Join</button>
                </div>
              </>) : (
                <button className="lr-bigbtn" onClick={() => { sfx.button(); startSnakes(sMode, sCount); }}>▶ Start Race</button>
              )}
            </div>
          )}

          {snakeScreen === "room" && (
            <div className="lr-card" style={{ marginTop: "3dvh" }}>
              <p className="lr-roomlabel">Room Code</p>
              <div className="lr-roomcode">{sCode}</div>
              <button className="lr-howbtn" onClick={() => { try { navigator.clipboard.writeText(sCode); } catch {} sfx.button(); }}>Copy Code</button>
              <div className="lr-slots">
                {Array.from({ length: sCount }, (_, i) => {
                  const mem = sMembers[i]; const color = colorsFor(sCount)[i];
                  return (
                    <div key={i} className={"lr-slot" + (mem ? " filled" : "")}>
                      <img src={`/ludo/token-${COLORS[color].name.toLowerCase()}.webp`} alt="" />
                      <b>{mem ? mem.name + (mem.id === sOnlineRef.current?.myId ? " (You)" : "") : "Waiting…"}</b>
                      <small>{COLORS[color].name}{i === 0 ? " · Host" : ""}</small>
                    </div>
                  );
                })}
              </div>
              {sOnlineRef.current?.role === "host" ? (
                <button className="lr-bigbtn" disabled={sMembers.length < 2} onClick={() => { sfx.button(); startSnakeOnline(); }}>
                  {sMembers.length < 2 ? "Waiting…" : `▶ Start Race (${sMembers.length} players)`}
                </button>
               ) : <p className="lr-note">Waiting…</p>}
              <p className="lr-note">{sStatus}</p>
            </div>
          )}

          {(snakeScreen === "play" || snakeScreen === "winner") && sGame && (<>
            <div className="lr-cards">
              {snakeDiceBay(0)}{snakeCard(sGame.players[0], 0)}
              {sGame.players.length > 2 ? snakeCard(sGame.players[1], 1) : emptyCard}
              {snakeDiceBay(sGame.players.length > 2 ? 1 : null)}
            </div>
            <div className="lr-snakeboard">
              {Array.from({ length: 100 }, (_, i) => {
                const rowTop = Math.floor(i / 10), col = i % 10;
                const r = 9 - rowTop;
                const pos = r * 10 + (r % 2 ? 10 - col : col + 1);
                return <div key={i} className={"lr-scell" + ((r + col) % 2 ? " dark" : "")}><span>{pos}</span>{pos === 100 ? "🏆" : pos === 1 ? <em>START</em> : ""}</div>;
              })}
              <svg className="lr-snakesvg" viewBox="0 0 100 100" preserveAspectRatio="none">
                {Object.entries(LADDERS).map(([from, to]) => {
                  const [x1, y1] = snakeXY(+from), [x2, y2] = snakeXY(to);
                  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1, px = -dy / len * 1.6, py = dx / len * 1.6;
                  const rungs = Array.from({ length: Math.max(2, Math.floor(len / 9)) }, (_, k) => { const t = (k + 1) / (Math.floor(len / 9) + 1); return [x1 + dx * t, y1 + dy * t]; });
                  return (<g key={from} stroke="#a86f24" strokeWidth="1.5" strokeLinecap="round">
                    <line x1={x1 + px} y1={y1 + py} x2={x2 + px} y2={y2 + py} />
                    <line x1={x1 - px} y1={y1 - py} x2={x2 - px} y2={y2 - py} />
                    {rungs.map(([rx, ry], k) => <line key={k} x1={rx + px} y1={ry + py} x2={rx - px} y2={ry - py} strokeWidth="1.1" />)}
                  </g>);
                })}
                {Object.entries(SNAKES).map(([from, to], idx) => {
                  const [x1, y1] = snakeXY(+from), [x2, y2] = snakeXY(to);
                  const cols = ["#ff5a5a", "#2ecc71", "#14b8c4", "#8b5cf6", "#ff8a3d"];
                  const mx = Math.min(94, Math.max(6, (x1 + x2) / 2 + (idx % 2 ? 7 : -7))), my = (y1 + y2) / 2;
                  return (<g key={from}>
                    <path d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`} fill="none" stroke={cols[idx % 5]} strokeWidth="2.4" strokeLinecap="round" />
                    <circle cx={x1} cy={y1} r="2.7" fill={cols[idx % 5]} stroke="#fff" strokeWidth=".5" />
                    <circle cx={x1 - .9} cy={y1 - .6} r=".55" fill="#fff" /><circle cx={x1 + .9} cy={y1 - .6} r=".55" fill="#fff" />
                  </g>);
                })}
              </svg>
              {sGame.players.map((pl, pi) => {
                const [x, y] = pl.pos === 0 ? [5, 95] : snakeXY(pl.pos);
                const same = sGame.players.filter((q) => q.pos === pl.pos).length;
                const slot = sGame.players.slice(0, pi).filter((q) => q.pos === pl.pos).length;
                const off = same > 1 ? (slot - (same - 1) / 2) * 3.6 : 0;
                const tx = Math.min(95, Math.max(5, x + off));
                return <img key={pi} className="lr-snaketoken" src={`/ludo/token-${COLORS[pl.color].name.toLowerCase()}${pl.rank === 1 ? "-crown" : ""}.webp`} alt={pl.name}
                  style={{ width: same > 1 ? "6.2cqw" : "7.8cqw", ["--x" as string]: tx, ["--y" as string]: y, ["--lift" as string]: y < 12 ? "52%" : "86%", zIndex: 10 + pi }} />;
              })}
            </div>
            <div className="lr-cards">
              {snakeDiceBay(sGame.players.length > 3 ? 3 : null)}
              {sGame.players.length > 3 ? snakeCard(sGame.players[3], 3) : emptyCard}
              {snakeCard(sGame.players[sGame.players.length > 2 ? 2 : 1], sGame.players.length > 2 ? 2 : 1)}
              {snakeDiceBay(sGame.players.length > 2 ? 2 : 1)}
            </div>
            <div className="lr-bannerrow">
              <button className="lr-iconbtn lr-chatbtn" aria-label={sOnlineRef.current ? "Chat" : "Menu"} onClick={() => sOnlineRef.current ? setChatOpen(true) : goMenuWithSave()}>{sOnlineRef.current ? "💬" : "⌂"}{sOnlineRef.current && chatUnread > 0 && <span className="lr-badge">{chatUnread}</span>}</button>
              <div className="lr-msg">{sGame.msg}</div>
              <button className="lr-iconbtn" aria-label="Sound" onClick={() => setMuted(!muted)}>{muted ? "🔕" : "🔊"}</button>
            </div>
          </>)}
        </div>
      )}

      {screen === "snakes" && snakeScreen === "winner" && sGame && (
        <div className="lr-overlay lr-winner">
          <div className="lr-confetti">{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.18}s`, background: ["#e8323a", "#22a94e", "#f5b921", "#2273e0", "#a3e635"][i % 5] }} />)}</div>
          <div className="lr-sheet">
            <img className="lr-trophy" src={`/ludo/token-${COLORS[[...sGame.players].sort((a, b) => (a.rank || 99) - (b.rank || 99))[0]?.color ?? 0].name.toLowerCase()}-crown.webp`} alt="Winner" />
            <h2>{[...sGame.players].sort((a, b) => (a.rank || 99) - (b.rank || 99))[0]?.name} Wins! 🏆</h2>
            <div className="lr-ranks">
              {[...sGame.players].sort((a, b) => (a.rank || 99) - (b.rank || 99)).map((pl) => (
                <div key={pl.color} className="lr-rankrow">
                  <span className="lr-rankno">{["🥇", "🥈", "🥉", "4️⃣"][pl.rank - 1] || pl.rank}</span>
                  <img src={`/ludo/token-${COLORS[pl.color].name.toLowerCase()}-crown.webp`} alt="" />
                  <b>{pl.name}</b><small>At {pl.pos}</small>
                </div>
              ))}
            </div>
            <button className="lr-bigbtn" onClick={() => { sfx.button(); if (sOnlineRef.current) { leaveSnakes(); setSnakeScreen("setup"); } else startSnakes(sMode, sGame.players.length); }}>↻ Play Again</button>
            <button className="lr-ghostbtn" onClick={() => { leaveSnakes(); setScreen("menu"); }}>Menu</button>
            <Link href="/" className="lr-ghostbtn">⌂ PlayRidge Home</Link>
          </div>
        </div>
      )}

      {resumeSave && screen === "menu" && (
        <div className="lr-overlay lr-resume">
          <div className="lr-sheet">
            <div style={{fontSize:44}}>🎲</div>
            <h2>Resume game?</h2>
            <p className="lr-note">{resumeSave.kind === "snakes" ? "Snakes" : "Ludo"} • {resumeSave.online ? `Online • ${resumeSave.online.code}` : resumeSave.mode === "friends" ? "Friends" : "Computer"}</p>
            <button className="lr-bigbtn" onClick={doResume}>▶ Yes, Resume</button>
            <button className="lr-ghostbtn" onClick={declineResume}>No</button>
          </div>
        </div>
      )}

      {chatOpen && (
        <div className="lr-overlay lr-chatoverlay" onClick={() => setChatOpen(false)}>
          <div className="lr-sheet lr-chat" onClick={(e) => e.stopPropagation()}>
            <div className="lr-chathead"><b>💬 Chat</b><button className="lr-iconbtn" aria-label="Close chat" onClick={() => setChatOpen(false)}>✕</button></div>
            <div className="lr-chatlist">
              {chat.length === 0 && <p className="lr-note">👋</p>}
              {chat.map((m) => (
                <div key={m.id} className={"lr-chatmsg" + (m.name === (myName.trim() || "Player") ? " mine" : "")}>
                  <span className="lr-chatdot" style={{ background: COLORS[m.color]?.main || "#888" }} />
                  <span><b>{m.name}</b> {m.text}</span>
                </div>
              ))}
            </div>
            <div className="lr-quickchat">
              {["👋", "😂", "😎", "🔥", "Good luck!", "Nice move!", "Hurry up!", "Well played!"].map((q) => (
                <button key={q} onClick={() => sendChat(q)}>{q}</button>
              ))}
            </div>
            <div className="lr-joinrow">
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Message" maxLength={120} aria-label="Chat message"
                onKeyDown={(e) => { if (e.key === "Enter") sendChat(chatInput); }} style={{ letterSpacing: "normal", textTransform: "none" }} />
              <button className="lr-joinbtn" onClick={() => sendChat(chatInput)}>Send</button>
            </div>
          </div>
        </div>
      )}

      {paused && screen === "play" && (
        <div className="lr-overlay">
          <div className="lr-sheet">
            <h2>Paused</h2>
            <button className="lr-bigbtn" onClick={() => setPaused(false)}>▶ Resume</button>
            <button className="lr-ghostbtn" onClick={() => { setPaused(false); startGame(mode, game ? game.players.length : count, quick); }}>↻ Restart</button>
            <button className="lr-ghostbtn" onClick={() => setMuted(!muted)}>{muted ? "🔕 Sound Off" : "🔔 Sound On"}</button>
            <button className="lr-ghostbtn" onClick={() => { setPaused(false); setScreen("menu"); }}>Menu</button>
            <Link href="/" className="lr-ghostbtn">⌂ PlayRidge Home</Link>
          </div>
        </div>
      )}

      {howto && (
        <div className="lr-overlay">
          <div className="lr-sheet lr-how">
            <h2>How to Play</h2>
            <ul>
              <li>🎲 <b>6</b> aane par token yard se bahar niklega.</li>
              <li>⭐ Star wali jagah <b>safe</b> hai — wahan koi nahi kaatega.</li>
              <li>💥 Rival ke token par pahuncho toh woh <b>kat</b> jayega, extra turn milega.</li>
              <li>👥 Ek hi rang ke 2 token ek jagah = <b>block</b>, rival paar nahi kar sakta.</li>
              <li>🏠 Apne rang wale raste se centre tak pahuncho — exact number chahiye.</li>
              <li>⚡ 6, capture ya token home = <b>extra turn</b>. Teen baar lagatar 6 = turn skip!</li>
            </ul>
            <button className="lr-bigbtn" onClick={() => setHowto(false)}>Samajh gaya!</button>
          </div>
        </div>
      )}

      {screen === "winner" && game && (
        <div className="lr-overlay lr-winner">
          <div className="lr-confetti">{Array.from({ length: 40 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 10) * 0.18}s`, background: ["#e8323a", "#22a94e", "#f5b921", "#2273e0", "#a3e635"][i % 5] }} />)}</div>
          <div className="lr-sheet">
            <img className="lr-trophy" src={`/ludo/token-${COLORS[ranked[0]?.color ?? 0].name.toLowerCase()}-crown.webp`} alt="Winner" />
            <h2>{ranked[0]?.name} Wins! 🏆</h2>
            <div className="lr-ranks">
              {ranked.map((pl) => (
                <div key={pl.color} className="lr-rankrow">
                  <span className="lr-rankno">{["🥇", "🥈", "🥉", "4️⃣"][pl.rank - 1] || pl.rank}</span>
                  <img src={`/ludo/token-${COLORS[pl.color].name.toLowerCase()}-crown.webp`} alt="" />
                  <b>{pl.name}</b><small>{COLORS[pl.color].name}</small>
                </div>
              ))}
            </div>
            <button className="lr-bigbtn" onClick={() => { sfx.button(); startGame(mode, game.players.length, quick); }}>↻ Play Again</button>
            <button className="lr-ghostbtn" onClick={() => setScreen("menu")}>Menu</button>
            <Link href="/" className="lr-ghostbtn">⌂ PlayRidge Home</Link>
          </div>
        </div>
      )}
    </main>
  );
}

const CSS = `
body:has(.lr) header,body:has(.lr) nav,body:has(.lr) footer,body:has(.lr) .bottom{display:none!important}
.lr{position:fixed;inset:0;z-index:999;width:100vw;height:100dvh;overflow:hidden;background:#1b1040 url(/ludo/bg-game.webp) center/cover no-repeat;color:#fff;font-family:ui-rounded,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.lr-screen{height:100%;display:flex;flex-direction:column;align-items:center;padding:10px 12px calc(10px + env(safe-area-inset-bottom));box-sizing:border-box;max-width:600px;margin:0 auto;width:100%}
.lr-menu{background:linear-gradient(rgba(20,8,60,.25),rgba(20,8,60,.55)),url(/ludo/bg-menu.webp) center/cover no-repeat;max-width:none}
.lr-menu>*{max-width:520px;width:100%}
.lr-topbar{width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;flex:none}
.lr-brand{font-weight:900;letter-spacing:.06em;font-size:17px;text-shadow:0 2px 8px rgba(0,0,0,.5)}
.lr-brand b{color:#a3e635}
.lr-iconbtn{width:40px;height:40px;flex:none;border-radius:50%;border:2px solid rgba(255,210,80,.85);background:rgba(24,10,64,.85);color:#fff;font-size:19px;display:flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer}
.lr-topbtns{display:flex;gap:8px}
.lr-menu-dice{display:flex;align-items:flex-end;justify-content:center;gap:14px;margin-top:2.5dvh}.lr-menu-dice img{width:74px;height:auto;filter:drop-shadow(0 12px 18px rgba(0,0,0,.55))}.lr-menu-dice img:last-child{width:56px}
.lr-title{margin:2px 0 0;font-size:clamp(38px,11vw,58px);font-weight:1000;letter-spacing:.04em;color:#ffd23e;text-shadow:0 3px 0 #b31b22,0 8px 22px rgba(0,0,0,.6);text-align:center}
.lr-title span{color:#fff;text-shadow:0 3px 0 #1453a8,0 8px 22px rgba(0,0,0,.6)}
.lr-tag{margin:4px 0 18px;font-size:clamp(14px,4vw,17px);font-weight:700;color:#ffe9a8;text-shadow:0 2px 8px rgba(0,0,0,.7);text-align:center}
.lr-modes{display:flex;flex-direction:column;gap:12px;width:100%}
.lr-mode{display:flex;align-items:center;gap:14px;text-align:left;border:none;cursor:pointer;border-radius:20px;padding:15px 18px;color:#fff;box-shadow:0 8px 0 rgba(0,0,0,.35),0 16px 30px rgba(0,0,0,.35);transition:transform .12s}
.lr-mode:active{transform:translateY(4px);box-shadow:0 4px 0 rgba(0,0,0,.35)}
.lr-mode b{font-size:clamp(19px,5.4vw,23px);display:block}
.lr-mode small{font-size:13px;opacity:.92;font-weight:600}
.lr-mode-ic{font-size:30px;flex:none}
.lr-arrow{margin-left:auto;font-size:30px;font-weight:900}
.m-online{background:linear-gradient(135deg,#7c3aed,#4c1d95)}
.m-comp{background:linear-gradient(135deg,#e8323a,#991b1b)}
.m-friend{background:linear-gradient(135deg,#22a94e,#14532d)}
.lr-howbtn{margin-top:16px;background:rgba(24,10,64,.8);color:#ffd23e;border:2px solid rgba(255,210,80,.7);border-radius:999px;padding:10px 26px;font-size:16px;font-weight:800;cursor:pointer}
.lr-menu-tokens{margin-top:auto;display:flex;justify-content:center;gap:8px;padding-bottom:6px}
.lr-menu-tokens img{width:52px;height:auto;filter:drop-shadow(0 8px 10px rgba(0,0,0,.5))}
.lr-setup{justify-content:flex-start}
.lr-card{margin-top:4dvh;width:100%;background:rgba(24,10,64,.88);border:2px solid rgba(255,210,80,.55);border-radius:24px;padding:20px 18px;box-shadow:0 20px 44px rgba(0,0,0,.5);display:flex;flex-direction:column;align-items:stretch}
.lr-card h2{margin:14px 0 8px;font-size:16px;letter-spacing:.08em;text-transform:uppercase;color:#ffd23e}
.lr-card h2:first-child{margin-top:0}
.lr-seg{display:flex;gap:8px}
.lr-seg button{flex:1;padding:12px 4px;border-radius:14px;border:2px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font-size:15px;font-weight:800;cursor:pointer}
.lr-seg button.on{background:linear-gradient(135deg,#a3e635,#65a30d);border-color:#d9f99d;color:#14240a}
.lr-bigbtn{margin-top:20px;padding:16px;border:none;border-radius:18px;background:linear-gradient(135deg,#f5b921,#f97316);color:#3a1c00;font-size:20px;font-weight:1000;cursor:pointer;box-shadow:0 6px 0 #9a3412,0 14px 28px rgba(0,0,0,.4)}
.lr-bigbtn:active{transform:translateY(3px);box-shadow:0 3px 0 #9a3412}
.lr-bigbtn:disabled{opacity:.55}
.lr-or{text-align:center;margin:16px 0 10px;opacity:.8;font-weight:700}
.lr-joinrow{display:flex;gap:8px}
.lr-joinrow input{flex:1;min-width:0;padding:13px;border-radius:14px;border:2px solid rgba(255,255,255,.3);background:rgba(255,255,255,.1);color:#fff;font-size:18px;font-weight:900;letter-spacing:.25em;text-align:center;text-transform:uppercase}
.lr-joinbtn{padding:13px 24px;border:none;border-radius:14px;background:linear-gradient(135deg,#2273e0,#1453a8);color:#fff;font-size:17px;font-weight:900;cursor:pointer}
.lr-note{margin:14px 0 0;font-size:13px;line-height:1.45;color:#cfc4ff;text-align:center}
.lr-roomlabel{text-align:center;margin:0;color:#ffd23e;font-weight:800;letter-spacing:.12em;text-transform:uppercase;font-size:13px}
.lr-roomcode{text-align:center;font-size:clamp(40px,12vw,56px);font-weight:1000;letter-spacing:.18em;color:#fff;text-shadow:0 4px 0 rgba(0,0,0,.35)}
.lr-card .lr-howbtn{align-self:center;margin-top:4px}
.lr-slots{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:18px}
.lr-slot{display:flex;flex-direction:column;align-items:center;gap:2px;padding:12px 6px;border-radius:16px;background:rgba(255,255,255,.07);border:2px dashed rgba(255,255,255,.25);opacity:.55}
.lr-slot.filled{opacity:1;border-style:solid;border-color:rgba(163,230,53,.7);background:rgba(163,230,53,.1)}
.lr-slot img{width:38px}
.lr-slot b{font-size:15px}.lr-slot small{opacity:.8;font-weight:700}
.lr-play{padding-top:8px}
.lr-cards{display:flex;gap:8px;width:100%;flex:none;margin:6px 0}
.lr-pcard{position:relative;flex:1;display:flex;align-items:center;gap:8px;background:rgba(16,8,48,.88);border:2.5px solid transparent;border-radius:16px;padding:6px 10px 6px 14px;overflow:hidden;min-width:0}
.lr-pcard.active{box-shadow:0 0 0 2px rgba(255,210,80,.8),0 8px 22px rgba(0,0,0,.45)}
.lr-pbar{position:absolute;left:0;top:0;bottom:0;width:6px}
.lr-avatar{width:38px;height:38px;border-radius:50%;object-fit:cover;object-position:top;background:#3b1d8f;border:2px solid #ffd23e;flex:none}
.lr-pinfo{min-width:0;flex:1}
.lr-pinfo b{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lr-pinfo small{display:block;font-size:11px;font-weight:800;letter-spacing:.05em;color:#ffd23e;white-space:nowrap}
.lr-ptoken{width:24px;flex:none}
.lr-ring{width:30px;height:30px;flex:none;transform:rotate(-90deg)}
.lr-ring circle{fill:none;stroke-width:4}
.ring-bg{stroke:rgba(255,255,255,.18)}
.ring-fg{stroke-dasharray:94;stroke-linecap:round;transition:stroke-dashoffset 1s linear}
.lr-board{position:relative;flex:none;width:min(96vw,540px,calc(100dvh - 300px));min-width:280px;aspect-ratio:1;margin:auto;background:#fff;border-radius:18px;border:5px solid #f5b921;box-shadow:0 0 0 4px #2a1060,0 22px 48px rgba(0,0,0,.55);display:grid;grid-template-columns:repeat(15,1fr);grid-template-rows:repeat(15,1fr);overflow:hidden}
@media(max-height:700px){.lr-board{width:min(96vw,calc(100dvh - 262px))}}
.lr-board .cell{background:#fff;border:.5px solid #d8d2e8;display:flex;align-items:center;justify-content:center;color:#f5b921;font-size:clamp(9px,2.6vw,15px);text-shadow:0 1px 0 rgba(0,0,0,.25)}
.lr-board .yard{border:none}
.yard0{background:#e8323a}.yard1{background:#22a94e}.yard2{background:#f5b921}.yard3{background:#2273e0}
.home0,.start0{background:#e8323a!important;color:#fff}
.home1,.start1{background:#22a94e!important;color:#fff}
.home2,.start2{background:#f5b921!important;color:#7a5200}
.home3,.start3{background:#2273e0!important;color:#fff}
.centre-cell{background:transparent;border:none}
.lr-yardbox{position:absolute;width:27.6%;height:27.6%;background:#fff;border-radius:14px;box-shadow:inset 0 0 0 2px rgba(0,0,0,.08);z-index:2}
.yb0{left:6.2%;top:6.2%}.yb1{right:6.2%;top:6.2%}.yb2{right:6.2%;bottom:6.2%}.yb3{left:6.2%;bottom:6.2%}
.lr-spot{position:absolute;width:34%;aspect-ratio:1;border-radius:50%;border:3.5px solid;background:#fff;transform:translate(-50%,-50%)}
.lr-centre{position:absolute;left:40%;top:40%;width:20%;height:20%;z-index:2;background:conic-gradient(from 45deg,#22a94e 0 25%,#f5b921 0 50%,#2273e0 0 75%,#e8323a 0);clip-path:polygon(0 0,100% 0,100% 100%,0 100%)}
.lr-centre::after{content:"★";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:clamp(14px,4vw,24px);text-shadow:0 2px 6px rgba(0,0,0,.5)}
.lr-token{position:absolute;transform:translate(-50%,-82%);background:none;border:none;padding:0;cursor:default;transition:left .17s ease,top .17s ease;filter:drop-shadow(0 4px 4px rgba(0,0,0,.45))}
.lr-token img{width:100%;height:auto;display:block;pointer-events:none}
.lr-token.movable{cursor:pointer;animation:lrPulse .55s ease-in-out infinite alternate}
.lr-token.movable::after{content:"";position:absolute;left:50%;bottom:-4%;width:88%;aspect-ratio:1;transform:translateX(-50%);border-radius:50%;border:3px solid #a3e635;box-shadow:0 0 14px #a3e635}
@keyframes lrPulse{from{transform:translate(-50%,-82%) scale(1)}to{transform:translate(-50%,-96%) scale(1.14)}}
.lr-blast{position:absolute;transform:translate(-50%,-50%);font-size:44px;z-index:40;animation:lrBlast .55s ease-out}
@keyframes lrBlast{from{transform:translate(-50%,-50%) scale(.4);opacity:1}to{transform:translate(-50%,-50%) scale(1.7);opacity:0}}
.lr-dicebar{flex:none;width:100%;display:flex;align-items:center;gap:10px;margin-top:6px}
.lr-msg{flex:1;background:linear-gradient(135deg,#f5b921,#f97316);color:#3a1c00;font-weight:900;font-size:clamp(14px,4.2vw,18px);text-align:center;padding:13px 10px;border-radius:999px;box-shadow:0 6px 18px rgba(0,0,0,.4);min-height:24px}
.lr-dice{flex:none;width:66px;height:66px;border-radius:18px;border:3px solid #ffd23e;background:#fff;padding:5px;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,.45)}
.lr-cssdice{display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);width:100%;height:100%;background:linear-gradient(145deg,#ffffff,#dbe4f5);border-radius:14px;padding:16%;box-sizing:border-box;box-shadow:inset 0 -4px 8px rgba(0,0,0,.18),inset 0 3px 6px #fff}.lr-cssdice i{width:82%;aspect-ratio:1;border-radius:50%;background:radial-gradient(circle at 35% 30%,#4b5563,#111827);place-self:center}.lr-cssdice.big{width:74px;height:74px;transform:rotate(-8deg)}
.lr-dice.ready{animation:lrDicePulse .6s ease-in-out infinite alternate}
.lr-dice.rolling .lr-cssdice{animation:lrShake .12s linear infinite}
@keyframes lrDicePulse{from{transform:scale(1)}to{transform:scale(1.09);box-shadow:0 0 22px #a3e635}}
@keyframes lrShake{0%{transform:rotate(-9deg)}50%{transform:rotate(9deg) scale(1.06)}100%{transform:rotate(-9deg)}}
.lr-overlay{position:absolute;inset:0;z-index:60;background:rgba(12,4,40,.72);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
.lr-sheet{width:min(440px,100%);max-height:92dvh;overflow:auto;background:linear-gradient(180deg,#2a1060,#180840);border:2px solid rgba(255,210,80,.65);border-radius:26px;padding:22px 20px;text-align:center;box-shadow:0 26px 60px rgba(0,0,0,.6);display:flex;flex-direction:column}
.lr-sheet h2{margin:4px 0 12px;font-size:28px}
.lr-ghostbtn{margin-top:10px;padding:13px;border-radius:15px;border:2px solid rgba(255,255,255,.28);background:rgba(255,255,255,.08);color:#fff;font-size:16px;font-weight:800;cursor:pointer;text-decoration:none;text-align:center}
.lr-how ul{text-align:left;line-height:1.55;font-size:15.5px;padding-left:20px;margin:4px 0 8px}
.lr-how li{margin:9px 0}
.lr-trophy{width:86px;margin:0 auto;filter:drop-shadow(0 12px 20px rgba(0,0,0,.55))}
.lr-ranks{display:flex;flex-direction:column;gap:8px;margin:6px 0 4px}
.lr-rankrow{display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.09);border-radius:15px;padding:8px 14px;text-align:left}
.lr-rankrow img{width:30px}
.lr-rankrow b{flex:1;font-size:17px}
.lr-rankrow small{opacity:.8;font-weight:700}
.lr-rankno{font-size:22px;width:34px;text-align:center}
.lr-confetti{position:absolute;inset:0;overflow:hidden;pointer-events:none}
.lr-confetti i{position:absolute;top:-4%;width:9px;height:15px;border-radius:2px;animation:lrFall 2.8s ease-in infinite}
@keyframes lrFall{to{transform:translateY(112dvh) rotate(680deg)}}
@media(max-width:480px){.lr-ptoken{display:none}.lr-avatar{width:32px;height:32px}}
@media(min-width:768px){
 .lr-screen{max-width:640px}
 .lr-board{width:min(88vw,560px,calc(100dvh - 300px))}
 .lr-pinfo b{font-size:17px}.lr-avatar{width:44px;height:44px}
 .lr-dice{width:76px;height:76px}
}
/* === Basanti reference exact restyle === */
.lr{background:radial-gradient(120% 70% at 50% 0%,#3b4fe0 0%,#2a2fb8 38%,#4c1d95 78%,#2a1060 100%)}
.lr-menu{background:radial-gradient(120% 70% at 50% 0%,#3b4fe0 0%,#2a2fb8 38%,#4c1d95 78%,#2a1060 100%);max-width:600px}
.lr-toptitle{font-weight:1000;letter-spacing:.05em;font-size:clamp(16px,4.6vw,20px);color:#ffd23e;text-shadow:0 2px 0 rgba(0,0,0,.35);flex:1;margin-left:10px}
.lr-coinpill{display:inline-flex;align-items:center;gap:6px;background:rgba(16,8,48,.85);border:2px solid rgba(255,210,80,.8);border-radius:999px;padding:4px 6px 4px 10px;font-weight:1000;font-size:16px;flex:none}
.lr-coinpill button{width:24px;height:24px;border-radius:50%;border:none;background:#22c55e;color:#fff;font-size:17px;font-weight:1000;cursor:pointer;line-height:1}
.lr-logo{position:relative;text-align:center;margin-top:1.2dvh;padding:10px 0 2px;width:100%}
.lr-confetti-bg i{position:absolute;width:9px;height:5px;border-radius:2px;opacity:.95}
.lr-crown{font-size:clamp(34px,9vw,48px);line-height:1;filter:drop-shadow(0 6px 10px rgba(0,0,0,.5));margin-bottom:-14px;position:relative;z-index:2}
.lr-title{font-size:clamp(52px,15vw,76px);line-height:.92;color:#ffd23e;-webkit-text-stroke:2px #8a4b00;text-shadow:0 4px 0 #b45309,0 8px 0 rgba(0,0,0,.25),0 16px 30px rgba(0,0,0,.55)}
.lr-title span{color:#ffb020;-webkit-text-stroke:2px #8a4b00;text-shadow:0 4px 0 #b45309,0 8px 0 rgba(0,0,0,.25),0 16px 30px rgba(0,0,0,.55)}
.lr-logo-pawn{position:absolute;bottom:2px;width:clamp(44px,13vw,64px);filter:drop-shadow(0 10px 14px rgba(0,0,0,.55));z-index:2}
.lr-logo-pawn.left{left:2%}.lr-logo-pawn.right{right:2%}
.lr-logo-dice{position:absolute;width:46px;height:46px;z-index:2}
.lr-logo-dice.d1{right:9%;top:16%;transform:rotate(14deg)}
.lr-logo-dice.d2{right:20%;bottom:-4px;width:38px;height:38px;transform:rotate(-16deg)}
.lr-logo-star{position:absolute;right:24%;top:8%;color:#ffd23e;font-size:34px;text-shadow:0 3px 8px rgba(0,0,0,.5)}
.lr-playnow{margin-top:14px;width:100%;padding:17px;border:3px solid #d9f99d;border-radius:999px;background:linear-gradient(180deg,#8ee63a,#3da30d);color:#fff;font-size:clamp(26px,7.4vw,34px);font-weight:1000;letter-spacing:.03em;cursor:pointer;box-shadow:0 7px 0 #256b06,0 18px 34px rgba(0,0,0,.45),inset 0 3px 0 rgba(255,255,255,.55);text-shadow:0 2px 0 rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;gap:12px}
.lr-playnow:active{transform:translateY(4px);box-shadow:0 3px 0 #256b06}
.lr-play-ic{width:42px;height:42px;border-radius:50%;border:3px solid #fff;display:inline-flex;align-items:center;justify-content:center;font-size:20px;background:rgba(255,255,255,.18)}
.lr-roomrow{display:flex;gap:12px;width:100%;margin-top:14px}
.lr-createroom{flex:1;padding:14px 6px;border:2.5px solid #ffe9a8;border-radius:16px;background:linear-gradient(180deg,#f7c948,#d97706);color:#4a2400;font-size:clamp(16px,4.8vw,20px);font-weight:1000;cursor:pointer;box-shadow:0 5px 0 #92400e,0 12px 24px rgba(0,0,0,.4)}
.lr-joincode{flex:1;padding:14px 6px;border:2.5px solid #c4b5fd;border-radius:16px;background:linear-gradient(180deg,#7c3aed,#5b21b6);color:#fff;font-size:clamp(16px,4.8vw,20px);font-weight:1000;cursor:pointer;box-shadow:0 5px 0 #3b0f7a,0 12px 24px rgba(0,0,0,.4)}
.lr-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px;width:100%;margin-top:14px}
.lr-cardbtn{display:flex;align-items:center;gap:11px;text-align:left;padding:15px 14px;border-radius:18px;border:2px solid rgba(255,210,80,.75);background:linear-gradient(180deg,rgba(24,16,80,.92),rgba(14,8,52,.95));color:#fff;cursor:pointer;box-shadow:0 10px 24px rgba(0,0,0,.4)}
.lr-cardbtn:active{transform:translateY(2px)}
.lr-cardbtn b{display:block;font-size:clamp(16px,4.8vw,20px);letter-spacing:.02em}
.lr-cardbtn small{display:block;font-size:13px;color:#cfc4ff;font-weight:700;margin-top:2px}
.lr-card-ic{width:46px;height:46px;flex:none;border-radius:50%;border:2px solid rgba(255,210,80,.85);display:flex;align-items:center;justify-content:center;font-size:22px;background:rgba(255,210,80,.12)}
.lr-bottomnav{margin-top:auto;width:calc(100% + 24px);margin-left:-12px;margin-right:-12px;display:flex;background:rgba(14,6,44,.92);border-top:2px solid rgba(255,210,80,.35);padding:8px 6px calc(8px + env(safe-area-inset-bottom))}
.lr-bottomnav a,.lr-bottomnav button{flex:1;background:none;border:none;color:#b9aef5;text-decoration:none;font-size:11px;font-weight:900;letter-spacing:.08em;display:flex;flex-direction:column;align-items:center;gap:3px;cursor:pointer;font-family:inherit}
.lr-bottomnav span{width:36px;height:36px;border-radius:50%;border:2px solid rgba(185,174,245,.6);display:flex;align-items:center;justify-content:center;font-size:17px}
.lr-bottomnav a.on{color:#fff}.lr-bottomnav a.on span{border-color:#ffd23e;color:#ffd23e}
.lr-toast{margin-top:12px;background:#ffd23e;color:#4a2400;font-weight:900;padding:10px 18px;border-radius:999px;box-shadow:0 10px 24px rgba(0,0,0,.4)}
.lr-menu .lr-howbtn{margin-top:12px}
.lr-pcard{background:linear-gradient(180deg,#16206b,#0d1445);border:2px solid rgba(255,210,80,.55);border-radius:15px}
.lr-pcard.active{border-color:#ff8a3d;box-shadow:0 0 0 2px rgba(255,138,61,.65),0 8px 22px rgba(0,0,0,.45)}
.lr-carddice{width:44px;height:44px;flex:none;border-radius:11px;border:2.5px solid #ffd23e;background:#fff;padding:3px;cursor:pointer;box-shadow:0 6px 14px rgba(0,0,0,.45)}
.lr-carddice.ready{animation:lrDicePulse .6s ease-in-out infinite alternate}
.lr-carddice.rolling .lr-cssdice{animation:lrShake .12s linear infinite}
.lr-board{border:6px solid #d99a16;box-shadow:0 0 0 3px #7a5200,0 0 0 6px #f5b921,0 22px 48px rgba(0,0,0,.55);border-radius:20px}
.lr-bannerrow{flex:none;width:100%;display:flex;align-items:center;gap:10px;margin-top:8px}
.lr-bannerrow .lr-msg{background:linear-gradient(180deg,#ffe066,#f5b921);color:#3a2400;border-radius:999px}
.lr-snake-hero{font-size:52px;text-align:center}
.lr-snakeboard{position:relative;flex:none;width:min(96vw,540px,calc(100dvh - 300px));min-width:280px;aspect-ratio:1;margin:auto;background:#fdf6e3;border:6px solid #d99a16;border-radius:20px;box-shadow:0 0 0 3px #7a5200,0 0 0 6px #f5b921,0 22px 48px rgba(0,0,0,.55);display:grid;grid-template-columns:repeat(10,1fr);grid-template-rows:repeat(10,1fr);overflow:hidden}
@media(max-height:700px){.lr-snakeboard{width:min(96vw,calc(100dvh - 262px))}}
.lr-scell{position:relative;background:#fdf6e3;border:.5px solid rgba(90,70,20,.18);color:#6b5a8f;font-size:clamp(8px,2.2vw,12px);font-weight:800;padding:2px}
.lr-scell.dark{background:#14532d;color:#d9f99d}
.lr-scell em{position:absolute;left:2px;bottom:1px;font-style:normal;font-size:8px;color:#16a34a;font-weight:1000}
.lr-snakesvg{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none}
.lr-snaketoken{position:absolute;width:6.4%;transform:translate(-50%,-88%);filter:drop-shadow(0 4px 4px rgba(0,0,0,.45));transition:left .18s ease,top .18s ease;pointer-events:none}
@media(min-width:768px){.lr-snakeboard{width:min(88vw,560px,calc(100dvh - 300px))}}

/* QA fix round */
.lr-grid2{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.lr-cardbtn{min-width:0;padding:14px 11px;gap:9px}
.lr-cardbtn b{font-size:clamp(15px,4.4vw,19px);white-space:nowrap}
.lr-cardbtn small{white-space:nowrap}
.lr-card-ic{width:42px;height:42px}
.lr-toptitle{white-space:nowrap;font-size:clamp(15px,4.3vw,19px)}
.lr-ring{display:none}
.lr-play{justify-content:space-between}
.lr-board,.lr-snakeboard{margin:4px auto}
.lr-logo-dice.d1{right:6%;top:12%}
.lr-logo-dice.d2{right:17%}
.lr-scell{padding:2px 1px 2px 3px}
.lr-pinfo small{font-size:10.5px}

/* QA fix round 2 */
.lr-board,.lr-snakeboard{width:min(100%,540px,calc(100dvh - 285px))}
.lr-avatar{width:34px;height:34px}
.lr-carddice{width:40px;height:40px}
.lr-pinfo b{font-size:14.5px}
.lr-pinfo small{font-size:10px}
.lr-pcard{gap:6px;padding:6px 8px 6px 12px}
.lr-logo{margin-top:2.4dvh;padding:16px 0 8px}
.lr-playnow{padding:20px;margin-top:18px}
.lr-roomrow{margin-top:16px}.lr-createroom,.lr-joincode{padding:17px 6px}
.lr-grid2{margin-top:16px;gap:14px}.lr-cardbtn{padding:18px 11px}
@media(min-width:768px){.lr-board,.lr-snakeboard{width:min(100%,560px,calc(100dvh - 285px))}}

/* Final polish round */
.lr-topbar{min-width:0}
.lr-toptitle{min-width:0;overflow:hidden;text-overflow:ellipsis}
.lr-pinfo{min-width:0;flex:1}
.lr-pinfo b,.lr-pinfo small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lr-ptoken{width:26px;height:34px;object-fit:contain;flex:none;filter:drop-shadow(0 4px 5px rgba(0,0,0,.5))}
.lr-title{filter:drop-shadow(0 0 22px rgba(255,190,40,.35))}
.lr-coinpill{box-shadow:0 6px 16px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.25)}
.lr-bannerrow .lr-msg{box-shadow:0 6px 0 #b97e06,0 14px 28px rgba(0,0,0,.45);font-weight:1000}
.lr-cardbtn{box-shadow:0 10px 24px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.14)}
.lr-pcard{box-shadow:0 10px 24px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.12)}
.lr-token,.lr-snaketoken{filter:drop-shadow(0 4px 4px rgba(0,0,0,.5))}
@media(max-width:380px){.lr-toptitle{font-size:14px;letter-spacing:.02em}.lr-coinpill{font-size:14px;padding:3px 5px 3px 8px}.lr-carddice{width:34px;height:34px}.lr-avatar{width:28px;height:28px}.lr-pcard{gap:5px;padding:6px 7px 6px 11px}.lr-pinfo small{font-size:9.5px;letter-spacing:.01em}.lr-pinfo b{font-size:13.5px}}

/* === Ludo King fix round: locked layout, no shake === */
.lr-play{justify-content:flex-start}
.lr-topbar{height:44px;flex:none}
.lr-cards{height:60px;flex:none;margin:7px 0}
.lr-pcard{height:60px;box-sizing:border-box;padding:6px 9px 6px 13px;gap:7px}
.lr-pcard.lr-empty{visibility:hidden}
.lr-avatar{width:36px;height:36px}
.lr-diceslot{width:47px;height:47px;flex:none;display:flex;align-items:center;justify-content:center}
.lr-carddice{width:47px;height:47px;border-radius:13px;border:2.5px solid #e8b93c;background:linear-gradient(145deg,#ffffff,#d7e0f2);padding:4px;box-shadow:0 6px 0 rgba(0,0,0,.35),0 10px 18px rgba(0,0,0,.45),inset 0 2px 3px #fff}
.lr-carddice .lr-cssdice{border-radius:9px;padding:15%}
.lr-ptoken{width:27px;height:36px}
.lr-board,.lr-snakeboard{container-type:size;width:min(100%,540px,calc(100dvh - 274px));margin:0 auto;flex:none}
.lr-token{left:0;top:0;transform:translate(calc(var(--x)*1cqw - 50%),calc(var(--y)*1cqh - var(--lift)));transition:transform .17s ease;will-change:transform}
@keyframes lrPulse{from{transform:translate(calc(var(--x)*1cqw - 50%),calc(var(--y)*1cqh - var(--lift))) scale(1)}to{transform:translate(calc(var(--x)*1cqw - 50%),calc(var(--y)*1cqh - var(--lift) - 5px)) scale(1.13)}}
.lr-snaketoken{left:0;top:0;width:7.8cqw;transform:translate(calc(var(--x)*1cqw - 50%),calc(var(--y)*1cqh - var(--lift)));transition:transform .18s ease;will-change:transform}
.lr-bannerrow{height:56px;flex:none;margin-top:8px}
.lr-bannerrow .lr-msg{height:52px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:0 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lr-bannerrow .lr-iconbtn{width:44px;height:44px}
.lr-toast{position:absolute;left:50%;bottom:96px;transform:translateX(-50%);margin:0;z-index:20;white-space:nowrap}
@media(max-width:380px){.lr-carddice{width:45px;height:45px}.lr-diceslot{width:45px;height:45px}.lr-avatar{width:33px;height:33px}.lr-cards{height:58px}.lr-pcard{height:58px}}
@media(min-width:768px){.lr-board,.lr-snakeboard{width:min(100%,560px,calc(100dvh - 274px))}.lr-carddice{width:50px;height:50px}.lr-diceslot{width:50px;height:50px}}

/* Card fit: YOUR TURN never truncates */
.lr-pcard{padding:6px 7px 6px 10px;gap:5px}
.lr-avatar{width:32px;height:32px}
.lr-diceslot{width:45px;height:45px}
.lr-carddice{width:45px;height:45px}
.lr-pinfo small{letter-spacing:.02em}
@media(max-width:380px){.lr-avatar{width:30px;height:30px}.lr-diceslot{width:44px;height:44px}.lr-carddice{width:44px;height:44px}.lr-pinfo b{font-size:14px}.lr-pinfo small{font-size:10px}}

/* Card fit final */
.lr-pcard{padding:6px 6px 6px 9px;gap:4px}
.lr-avatar{width:30px;height:30px}
.lr-diceslot{width:43px;height:43px}
.lr-carddice{width:43px;height:43px}

/* === Dice at player's side (Ludo King style), fixed bays, no shift === */
.lr-cards{width:calc(100% + 16px);margin-left:-8px;margin-right:-8px;gap:6px;align-items:center}
.lr-dicebay{width:56px;height:56px;flex:none;display:flex;align-items:center;justify-content:center;position:relative;border-radius:18px}
.lr-dicebay.on{background:radial-gradient(circle at 50% 55%,color-mix(in srgb,var(--pc) 55%,transparent),transparent 72%)}
.lr-dicebay .lr-ptoken{width:34px;height:44px;opacity:.6;filter:saturate(.75) drop-shadow(0 4px 5px rgba(0,0,0,.5))}
.lr-sidedice{position:relative;width:56px;height:56px;flex:none;border-radius:16px;border:3px solid var(--pc,#ffd23e);background:linear-gradient(145deg,#ffffff,#c9d8f2);padding:5px;cursor:pointer;box-shadow:0 6px 0 rgba(0,0,0,.38),0 12px 24px rgba(0,0,0,.55),0 0 20px color-mix(in srgb,var(--pc) 75%,transparent),inset 0 2px 3px #fff;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.lr-sidedice .lr-cssdice{border-radius:11px;padding:15%}
.lr-sidedice.ready{animation:lrSidePulse .55s ease-in-out infinite alternate}
.lr-sidedice.ready::after{content:"";position:absolute;inset:-4px;border-radius:21px;border:3px solid #a3e635;opacity:.85;animation:lrSideRing .55s ease-in-out infinite alternate;pointer-events:none}
.lr-sidedice.rolling{animation:lrDiceTumble .7s cubic-bezier(.28,.84,.42,1)}
.lr-sidedice.rolling .lr-cssdice{animation:lrFaceScroll .09s linear infinite}
.lr-sidedice:active{transform:translateY(3px) scale(.96)}
@keyframes lrSidePulse{from{transform:scale(1)}to{transform:scale(1.05)}}
@keyframes lrSideRing{from{transform:scale(.94);opacity:.45}to{transform:scale(1.05);opacity:1}}
@keyframes lrDiceTumble{0%{transform:translateY(0) rotate(0deg) scale(1)}18%{transform:translateY(-13px) rotate(-16deg) scale(1.12)}38%{transform:translateY(2px) rotate(13deg) scale(.97)}56%{transform:translateY(-9px) rotate(-10deg) scale(1.08)}74%{transform:translateY(1px) rotate(7deg) scale(.99)}88%{transform:translateY(-4px) rotate(-4deg) scale(1.03)}100%{transform:translateY(0) rotate(0deg) scale(1)}}
@keyframes lrFaceScroll{0%{transform:rotate(-7deg) scale(1.04)}50%{transform:rotate(7deg) scale(.96)}100%{transform:rotate(-7deg) scale(1.04)}}
@media(max-width:380px){.lr-dicebay,.lr-sidedice{width:52px;height:52px}.lr-avatar{width:28px;height:28px}.lr-pinfo b{font-size:13.5px}.lr-pinfo small{font-size:9.5px;letter-spacing:0}}
@media(min-width:768px){.lr-dicebay,.lr-sidedice{width:60px;height:60px}}

.lr-chatbtn{position:relative}
.lr-badge{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#ff405c;color:#fff;font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-sizing:border-box}
.lr-resume{z-index:80}
.lr-chatoverlay{z-index:85;align-items:flex-end;padding:0}
.lr-chat{width:min(520px,100%);max-height:72dvh;border-radius:26px 26px 0 0;text-align:left}
.lr-chathead{display:flex;align-items:center;justify-content:space-between;font-size:20px;margin-bottom:10px}
.lr-chatlist{display:flex;flex-direction:column;gap:8px;overflow:auto;min-height:120px;max-height:38dvh;padding:4px 2px}
.lr-chatmsg{display:flex;gap:8px;align-items:flex-start;background:rgba(255,255,255,.08);border-radius:14px;padding:9px 11px;font-size:15px;line-height:1.35;word-break:break-word}
.lr-chatmsg.mine{background:rgba(163,230,53,.2)}
.lr-chatdot{width:12px;height:12px;border-radius:50%;flex:none;margin-top:4px;border:2px solid #fff}
.lr-quickchat{display:flex;flex-wrap:wrap;gap:7px;margin:12px 0}
.lr-quickchat button{border:1px solid rgba(255,210,80,.55);background:rgba(255,255,255,.08);color:#fff;border-radius:999px;padding:7px 12px;font-size:14px;font-weight:700;cursor:pointer}
`

