"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  Play, Users, Volume2, VolumeX, Home, Pause, Trophy, Crosshair, Rocket,
  Bomb, Shield, Zap, Heart, Copy, RotateCcw, Crown, Timer, Wind,
  ArrowBigUp, Megaphone, Magnet, LogOut, Swords, Gauge,
  Coins, Gem, Settings, ShoppingBag, Wrench, ChevronLeft, ChevronRight, Lock, Star, X, Check, RotateCw, ChevronDown, Snowflake, Globe, MessageCircle, Gift, Eye, Ban, ShieldCheck, UserPlus, Newspaper, Video, UsersRound, Mail, Apple, Gamepad2, LogIn, PartyPopper, Disc3, Sparkles, Drum, Info, CircleHelp, Palette, Send, Music2,
} from "lucide-react";
import { silence } from "@/lib/sound";

/* Kart Smash Ridge — PlayRidge 3D arena kart battle (original).
   Sim: 2D physics on XZ plane. Render: Three.js low-poly.
   Online: public MQTT broker over WSS, host-authoritative (same pattern as Ludo Ridge). */

const WORLD = 3200, HALF = WORLD / 2, WALL = 54;
const RACE_TIME = 180, TOTAL = 6;
const NAVY = "#0B1026", LIME = "#A3E635", VIOLET = "#7C3AED", GOLD = "#F5B921";
const KART_COLORS = ["#65D60F", "#8B5CF6", "#FFC400", "#FF4D8D", "#00B7EB", "#FF7A1A"];
const SKINS = [
  { name: "Ridge Green", color: "#22C55E", img: "/kart/kart-green.png" },
  { name: "Blaze Red", color: "#EF4444", img: "/kart/kart-red.png" },
  { name: "Sky Blue", color: "#0EA5E9", img: "/kart/kart-blue.png" },
  { name: "Solar Yellow", color: "#EAB308", img: "/kart/kart-yellow.png" },
  { name: "Royal Purple", color: "#9333EA", img: "/kart/kart-purple.png" },
  { name: "Turbo Orange", color: "#F97316", img: "/kart/kart-orange.png" },
];
const SKIN_PRICES = [0, 150, 200, 250, 300, 400];
const GARAGE_TABS = ["Karts", "Colours", "Wheels", "Effects", "Boosts"] as const;
const WEAPON_IMG: Record<string, string> = { rocket: "/kart/weapon-rocket.png", mine: "/kart/weapon-bomb.png", mg: "/kart/weapon-mg.png", dhol: "/kart/weapon-mine.png", shield: "/kart/weapon-shield.png", star: "/kart/weapon-star.png" };
const WHEELS = [
  { name: "Classic", color: "#ffffff", price: 0 }, { name: "Gold", color: "#FFC400", price: 120 },
  { name: "Neon", color: "#00E5FF", price: 200 }, { name: "Candy", color: "#FF4D8D", price: 300 },
];
const BOT_NAMES = ["Turbo", "Blaze", "Nova", "Pixel", "Rocket", "Vortex", "Comet", "Dash"];
type Difficulty = "Easy" | "Medium" | "Hard" | "Tadga";
const DIFF: Record<Difficulty, { speed: number; aimErr: number; fireGap: number; react: number; dmg: number }> = {
  Easy: { speed: 0.82, aimErr: 0.30, fireGap: 1.7, react: 0.34, dmg: 0.7 },
  Medium: { speed: 0.94, aimErr: 0.16, fireGap: 1.15, react: 0.22, dmg: 0.9 },
  Hard: { speed: 1.02, aimErr: 0.07, fireGap: 0.8, react: 0.14, dmg: 1.0 },
  Tadga: { speed: 1.10, aimErr: 0.03, fireGap: 0.55, react: 0.09, dmg: 1.15 },
};
type Weapon = "none" | "rocket" | "mine" | "mg" | "dhol";
type PickupKind = "rocket" | "mine" | "mg" | "dhol" | "shield" | "boost" | "magnet" | "repair" | "surprise";
const PICK_COLOR: Record<PickupKind, string> = {
  rocket: "#FF5A3C", mine: "#F5B921", mg: "#FF4D8D", dhol: "#FB923C", shield: "#FDE047",
  boost: "#A3E635", magnet: "#C084FC", repair: "#34D399", surprise: "#FFD700",
};
const PICK_LABEL: Record<PickupKind, string> = {
  rocket: "Masala Rocket", mine: "Mirchi Lob-Bomb", mg: "Barf Blaster", dhol: "Kanta Chakra",
  shield: "Nimbu Shield", boost: "Turbo Chai", magnet: "Chumbak Magnet",
  repair: "Mistri Repair", surprise: "Rahasya Box",
};
const WEAPON_CODE: Record<Weapon, number> = { none: 0, rocket: 1, mine: 2, mg: 3, dhol: 4 };
const CODE_WEAPON: Weapon[] = ["none", "rocket", "mine", "mg", "dhol"];
const PICK_CODE: Record<PickupKind, number> = { rocket: 0, mine: 1, mg: 2, shield: 3, boost: 4, magnet: 5, repair: 6, dhol: 7, surprise: 8 };
const CODE_PICK: PickupKind[] = ["rocket", "mine", "mg", "shield", "boost", "magnet", "repair", "dhol", "surprise"];
const EMOTES = ["★", "♥", "●", "▲", "◆", "✚"];

type Input = { mx: number; my: number; fire: boolean; drift: boolean; jump: boolean; horn: boolean; steer: number; gas: boolean; brake: boolean };
const blankInput = (): Input => ({ mx: 0, my: 0, fire: false, drift: false, jump: false, horn: false, steer: 0, gas: false, brake: false });
type Personality = "aggressive" | "hunter" | "camper" | "coward" | "human";
type Kart = {
  idx: number; id: string; name: string; color: string; bot: boolean; personality: Personality;
  x: number; z: number; y: number; vy: number; vx: number; vz: number; angle: number; steer: number;
  hp: number; alive: boolean; respawnT: number; kills: number; deaths: number;
  weapon: Weapon; ammo: number; shieldT: number; boostT: number; magnetT: number; octoT: number;
  fireCd: number; ramCd: number; hornCd: number; emote: number; emoteT: number;
  driftT: number; driftCharge: number; streak: number; streakT: number;
  input: Input; aiT: number; aiMx: number; aiMy: number; aiFire: boolean; aiDrift: boolean;
  strafe: number; stuckT: number; jumpHeld: boolean; portalCd: number; hammerCd: number; lastX: number; lastZ: number; wheelSpin: number;
  smMx: number; smMy: number; smSteer: number; unstuckT: number;
};
type Proj = { x: number; z: number; y: number; vx: number; vz: number; vy: number; kind: "bullet" | "rocket" | "mine"; owner: number; life: number; angle: number; dmg: number };
type Pickup = { x: number; z: number; hx: number; hz: number; kind: PickupKind; active: boolean; respawnT: number };
type Ev = { k: string; x?: number; z?: number; r?: number; a?: number; b?: number; text?: string; color?: string };
type Member = { id: string; name: string };
type RosterEntry = { id: string; name: string; bot: boolean };
type ViewKart = {
  idx: number; name: string; color: string; x: number; z: number; y: number; angle: number;
  hp: number; alive: boolean; kills: number; deaths: number; weapon: Weapon; ammo: number;
  shield: boolean; boost: boolean; magnet: boolean; drift: boolean; emote: number; speed: number; steer: number; octo: boolean;
};

const OBSTACLES: { x: number; z: number; r: number; kind: "crate" | "block" | "tires" | "barrier" }[] = [];
/* v38: har red ? box ek GIFT hai — loot random milta hai (missile/bomb/blaster/...).
   kind sirf visual/code ke liye hai, asli loot applyPickup mein random hota hai. */
/* v38 FINAL maze: bhool-bhulaiya walls — corridors, corners, hiding pockets.
   Same layout teeno map (snow/desert/candy) par, sirf rang theme se badalta hai.
   Har segment [centreX, centreZ, width, depth], gaps kart se bahut bade hain. */
/* v38 FINAL exact real-map layout (ref-hq-01): bada khula grey-road arena,
   upar do lambe hare island, neeche bada hara island, beech peela/neela L barrier,
   side baingani pad — chaudi sadkein, ghum-ghum ke race, koi gali mein phase nahi. */
const MAZE_WALLS: [number, number, number, number][] = [
  [-980, -880, 1020, 480], [980, -880, 1020, 480], /* upar wale hare island */
  [0, 1020, 1960, 720], /* neeche bada hara island */
  [-560, -120, 70, 520], [-420, 110, 350, 70], /* peela L barrier */
  [560, -120, 70, 520], [420, 110, 350, 70], /* neela L barrier */
  [-1400, 120, 280, 460], [1400, 120, 280, 460], /* side baingani pad */
];
const SPAWN_SPOTS: [number, number][] = [[0, -1350], [1250, -380], [1250, 520], [0, 470], [-1250, 520], [-1250, -380]];
/* gift boxes corridors/pockets mein — lootne ke liye ghumna padega, seedha nahi dikhega */
const PICK_SPOTS: { x: number; z: number; kind: PickupKind }[] = [
  { x: -1250, z: -350, kind: "rocket" }, { x: 1250, z: -350, kind: "mine" },
  { x: -1250, z: 520, kind: "mg" }, { x: 1250, z: 520, kind: "dhol" },
  { x: -620, z: 430, kind: "mg" }, { x: 620, z: 430, kind: "shield" },
  { x: -1350, z: -1330, kind: "boost" }, { x: 1350, z: -1330, kind: "repair" },
  { x: -350, z: -430, kind: "rocket" }, { x: 350, z: -430, kind: "mine" },
  { x: -880, z: -380, kind: "mg" }, { x: 880, z: -380, kind: "rocket" },
];
const RAMPS = [
  { x: -880, z: -260, angle: Math.PI }, { x: 880, z: 260, angle: 0 },
];
const PORTALS = [{ x: -800, z: 0 }, { x: 800, z: 0 }];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) ** 2 + (az - bz) ** 2;
function angDiff(a: number, b: number) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
const fmtTime = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
/* bridge deck along z=-520: flat top y=90, ramps at both ends */
function groundY(x: number, z: number): number {
  void x; void z; return 0;
  if (Math.abs(z + 520) > 78) return 0;
  const ax = Math.abs(x);
  if (ax <= 300) return 90;
  if (ax >= 470) return 0;
  return 90 * (470 - ax) / 170;
}

/* --- Online transport: public MQTT broker over WSS (same as Ludo Ridge). Host-authoritative. --- */
const BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
function brokerList() {
  try {
    const o = localStorage.getItem("playridge:kart-broker") || localStorage.getItem("playridge:ludo-broker");
    if (o) return [o, ...BROKERS];
  } catch {}
  return BROKERS;
}
class MiniMqtt {
  ws: WebSocket | null = null; buf = new Uint8Array(0); ping: ReturnType<typeof setInterval> | null = null;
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
      const pl = [...enc("playridge-kart-" + Math.random().toString(36).slice(2, 10))];
      ws.send(new Uint8Array(this.packet(0x10, [...vh, ...pl])));
    };
    ws.onmessage = (e) => {
      const data = new Uint8Array(e.data as ArrayBuffer);
      const merged = new Uint8Array(this.buf.length + data.length);
      merged.set(this.buf); merged.set(data, this.buf.length); this.buf = merged;
      for (;;) {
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
    for (;;) { if (i >= b.length) return null; const d = b[i++]; len += (d & 127) * mult; mult *= 128; if (!(d & 128)) break; }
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

/* --- Synthesized audio: SFX + engine + music loop, no files. --- */
class KartAudio {
  ctx: AudioContext | null = null; master: GainNode | null = null;
  engineOsc: OscillatorNode | null = null; engineGain: GainNode | null = null;
  musicTimer: ReturnType<typeof setInterval> | null = null; step = 0; muted = false; musicVol = 0.72; sfxVol = 0.85; musicGain: GainNode | null = null;
  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9 * this.sfxVol;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.muted ? 0 : 0.9 * this.musicVol;
      this.musicGain.connect(this.ctx.destination);
    } catch {}
  }
  setMuted(m: boolean) { this.muted = m; this.applyVolumes(); }
  setVolumes(music: number, sfx: number) { this.musicVol = music; this.sfxVol = sfx; this.applyVolumes(); }
  applyVolumes() { if (!this.ctx) return; const t = this.ctx.currentTime; if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9 * this.sfxVol, t, 0.02); if (this.musicGain) this.musicGain.gain.setTargetAtTime(this.muted ? 0 : 0.9 * this.musicVol, t, 0.02); }
  tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0, music = false) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(music && this.musicGain ? this.musicGain : this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur: number, vol: number, freq: number, delay = 0, music = false) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(music && this.musicGain ? this.musicGain : this.master); src.start(t);
  }
  click() { this.tone(760, 520, 0.07, "triangle", 0.15); this.noise(0.03, 0.03, 5200); }
  crash() { this.noise(0.32, 0.3, 900); this.tone(180, 55, 0.3, "sawtooth", 0.18); }
  driftSnd() { this.noise(0.28, 0.07, 2600); this.tone(620, 940, 0.24, "sine", 0.045); }
  finish() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.22, "triangle", 0.15, i * 0.11)); }
  itemUse() { this.tone(520, 980, 0.14, "square", 0.08); }
  shoot() { this.tone(880, 220, 0.09, "square", 0.07); }
  mg() { this.tone(1100, 300, 0.05, "square", 0.05); }
  rocket() { this.noise(0.45, 0.16, 2400); this.tone(300, 900, 0.4, "sawtooth", 0.05); }
  boom(big = false) { this.noise(big ? 0.8 : 0.45, big ? 0.5 : 0.3, 500); this.tone(big ? 110 : 140, 32, big ? 0.7 : 0.45, "sine", 0.5); }
  hit() { this.tone(240, 120, 0.08, "triangle", 0.14); }
  hurt() { this.tone(320, 90, 0.18, "sawtooth", 0.16); }
  pickup() { [660, 880, 1320].forEach((f, i) => this.tone(f, f, 0.12, "triangle", 0.14, i * 0.06)); }
  shieldUp() { this.tone(420, 840, 0.25, "sine", 0.14); }
  boost() { this.noise(0.5, 0.14, 3200); this.tone(200, 700, 0.45, "sawtooth", 0.06); }
  jump() { this.tone(300, 720, 0.18, "triangle", 0.12); }
  horn() { this.tone(466, 466, 0.22, "square", 0.12); this.tone(587, 587, 0.22, "square", 0.10); this.tone(466, 466, 0.3, "square", 0.12, 0.26); this.tone(587, 587, 0.3, "square", 0.10, 0.26); }
  portal() { this.tone(1200, 240, 0.35, "sine", 0.16); this.tone(240, 1200, 0.35, "sine", 0.10, 0.1); }
  beep(final: boolean) { this.tone(final ? 990 : 550, final ? 990 : 550, final ? 0.5 : 0.18, "square", 0.16); }
  streak() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.16, "square", 0.10, i * 0.08)); }
  tadga() { [392, 392, 523, 659, 784].forEach((f, i) => this.tone(f, f * 1.01, 0.22, "sawtooth", 0.11, i * 0.11)); this.noise(0.6, 0.1, 4000, 0.4); }
  win() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, f, 0.3, "triangle", 0.16, i * 0.14)); this.noise(0.5, 0.04, 6000, 0.7); }
  engine(on: boolean, speed01: number, boosting: boolean) {
    if (!this.ctx || !this.master) return;
    if (on && !this.engineOsc) {
      this.engineOsc = this.ctx.createOscillator(); this.engineOsc.type = "sawtooth";
      const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 700;
      this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
      this.engineOsc.connect(f); f.connect(this.engineGain); this.engineGain.connect(this.master);
      this.engineOsc.start();
    }
    if (this.engineOsc && this.engineGain) {
      const t = this.ctx.currentTime;
      this.engineOsc.frequency.setTargetAtTime(55 + speed01 * 130 + (boosting ? 45 : 0), t, 0.08);
      this.engineGain.gain.setTargetAtTime(on ? 0.028 + speed01 * 0.03 : 0, t, 0.1);
    }
  }
  music(on: boolean) {
    if (on && !this.musicTimer) {
      const bass = [110, 110, 131, 110, 98, 98, 147, 131];
      const arp = [440, 523, 659, 523, 392, 494, 587, 494];
      this.musicTimer = setInterval(() => {
        if (!this.ctx || this.muted) return;
        const s = this.step++;
        if (s % 2 === 0) this.tone(bass[(s / 2) % 8], bass[(s / 2) % 8], 0.22, "triangle", 0.075, 0, true);
        this.tone(arp[s % 8], arp[s % 8], 0.12, "square", 0.022, 0, true);
        if (s % 4 === 2) this.noise(0.04, 0.03, 6000, 0, true);
      }, 205);
    } else if (!on && this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
  }
}

/* ---------------- Simulation (host / offline) ---------------- */
type Sim = {
  karts: Kart[]; projs: Proj[]; pickups: Pickup[];
  phase: "count" | "race" | "over"; countT: number; timeLeft: number; elapsed: number;
  tadgaT: number; tadgaStage: number; firstBlood: boolean; events: Ev[]; diff: Difficulty;
};
function makeKart(idx: number, e: RosterEntry): Kart {
  const [sx, sz] = SPAWN_SPOTS[idx % TOTAL];
  const pers: Personality[] = ["aggressive", "hunter", "camper", "coward", "aggressive", "hunter"];
  return {
    idx, id: e.id, name: e.name, color: KART_COLORS[idx % TOTAL], bot: e.bot,
    personality: e.bot ? pers[idx % pers.length] : "human",
    x: sx, z: sz, y: 0, vy: 0, vx: 0, vz: 0,
    angle: Math.atan2(-sz, -sx), steer: 0,
    hp: 100, alive: true, respawnT: 0, kills: 0, deaths: 0,
    weapon: "none", ammo: 0, shieldT: 0, boostT: 0, magnetT: 0, octoT: 0,
    fireCd: 0, ramCd: 0, hornCd: 0, emote: -1, emoteT: 0,
    driftT: 0, driftCharge: 0, streak: 0, streakT: 0,
    input: blankInput(), aiT: Math.random() * 0.2, aiMx: 0, aiMy: 0, aiFire: false, aiDrift: false,
    strafe: Math.random() < 0.5 ? 1 : -1, stuckT: 0, lastX: 0, lastZ: 0, wheelSpin: 0,
    jumpHeld: false, portalCd: 0, hammerCd: 0, smMx: 0, smMy: 0, smSteer: 0, unstuckT: 0,
  };
}
function createSim(roster: RosterEntry[], diff: Difficulty): Sim {
  const pickups: Pickup[] = PICK_SPOTS.map((p) => ({ x: p.x, z: p.z, hx: p.x, hz: p.z, kind: p.kind, active: true, respawnT: 0 }));
  pickups.push({ x: 0, z: -90, hx: 0, hz: -90, kind: "surprise", active: true, respawnT: 0 }); /* Rahasya Box centre cross ke beech */
  return {
    karts: roster.map((e, i) => makeKart(i, e)), projs: [], pickups,
    phase: "count", countT: 3.4, timeLeft: RACE_TIME, elapsed: 0,
    tadgaT: 0, tadgaStage: 0, firstBlood: false, events: [], diff,
  };
}
function explode(sim: Sim, x: number, z: number, r: number, dmg: number, owner: number, big = false) {
  sim.events.push({ k: "boom", x, z, r, a: owner });
  for (const k of sim.karts) {
    if (!k.alive || k.y > 110) continue;
    const d = Math.sqrt(dist2(x, z, k.x, k.z));
    if (d > r + 26) continue;
    const fall = 1 - 0.55 * clamp(d / (r + 26), 0, 1);
    const self = k.idx === owner;
    const ang = Math.atan2(k.z - z, k.x - x);
    const kb = (big ? 620 : 460) * fall;
    damage(sim, k, dmg * fall * (self ? 0.45 : 1), owner, Math.cos(ang) * kb, Math.sin(ang) * kb);
  }
}
function damage(sim: Sim, k: Kart, dmg: number, attacker: number, kx = 0, kz = 0) {
  if (!k.alive || sim.phase !== "race") return;
  if (k.shieldT > 0) { sim.events.push({ k: "shieldhit", x: k.x, z: k.z, a: k.idx }); k.vx += kx * 0.25; k.vz += kz * 0.25; return; }
  let d = dmg;
  if (sim.tadgaT > 0) d *= 2;
  const atk = sim.karts[attacker];
  if (atk && atk.bot) d *= DIFF[sim.diff].dmg;
  k.hp -= d; k.vx += kx; k.vz += kz;
  sim.events.push({ k: "hit", x: k.x, z: k.z, a: k.idx, b: attacker });
  if (k.hp > 0) return;
  k.hp = 0; k.alive = false; k.respawnT = 2.5; k.deaths++; k.weapon = "none"; k.ammo = 0; k.octoT = 0;
  sim.events.push({ k: "boom", x: k.x, z: k.z, r: 130, a: attacker });
  sim.events.push({ k: "kill", a: attacker, b: k.idx });
  if (atk && attacker !== k.idx) {
    atk.kills++;
    atk.streak = atk.streakT > 0 ? atk.streak + 1 : 1; atk.streakT = 6;
    if (!sim.firstBlood) { sim.firstBlood = true; sim.events.push({ k: "banner", text: "FIRST KO!", color: GOLD, a: attacker }); }
    else if (atk.streak === 2) sim.events.push({ k: "banner", text: "DOUBLE KO!", color: "#FF7A29", a: attacker });
    else if (atk.streak === 3) sim.events.push({ k: "banner", text: "TRIPLE KO!", color: "#FF4D8D", a: attacker });
    else if (atk.streak >= 4) sim.events.push({ k: "banner", text: "RAMPAGE!", color: "#FF3355", a: attacker });
    if (k.streak >= 3) sim.events.push({ k: "banner", text: "SHUTDOWN!", color: "#22D3EE", a: attacker });
    if (atk.bot && Math.random() < 0.5) { atk.emote = Math.floor(Math.random() * EMOTES.length); atk.emoteT = 2; }
  }
  k.streak = 0; k.streakT = 0;
}
function respawn(sim: Sim, k: Kart) {
  let best = { x: 0, z: 470 }, bestD = -1;
  for (let i = 0; i < TOTAL; i++) {
    const [px, pz] = SPAWN_SPOTS[i];
    let md = 1e12;
    for (const o of sim.karts) if (o.alive && o.idx !== k.idx) md = Math.min(md, dist2(px, pz, o.x, o.z));
    if (md > bestD) { bestD = md; best = { x: px, z: pz }; }
  }
  k.x = best.x; k.z = best.z; k.y = 0; k.vy = 0; k.vx = 0; k.vz = 0;
  k.angle = Math.atan2(-best.z, -best.x); k.hp = 100; k.alive = true;
  k.shieldT = 2; k.boostT = 0; k.magnetT = 0; k.octoT = 0; k.weapon = "none"; k.ammo = 0;
  sim.events.push({ k: "respawn", x: k.x, z: k.z, a: k.idx });
}
function nearestEnemy(sim: Sim, k: Kart): Kart | null {
  let best: Kart | null = null, bd = 1e12;
  for (const o of sim.karts) {
    if (o.idx === k.idx || !o.alive) continue;
    const d = dist2(k.x, k.z, o.x, o.z);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function botThink(sim: Sim, k: Kart, dt: number) {
  k.aiT -= dt;
  const inp = k.input;
  if (k.aiT > 0) { inp.mx = k.aiMx; inp.my = k.aiMy; inp.fire = k.aiFire; inp.drift = k.aiDrift; return; }
  const D = DIFF[sim.diff];
  k.aiT = D.react * (0.8 + Math.random() * 0.5);
  const enemy = nearestEnemy(sim, k);
  let tx = 0, tz = 0, wantFire = false;
  const leader = [...sim.karts].filter((o) => o.idx !== k.idx && o.alive).sort((a, b) => b.kills - a.kills)[0];
  const useful = sim.pickups.filter((p) => p.active && (
    p.kind === "surprise" || k.weapon === "none" ||
    (k.hp < 55 && (p.kind === "repair" || p.kind === "shield")) || p.kind === "boost" || p.kind === "magnet"
  )).sort((a, b) => dist2(k.x, k.z, a.x, a.z) - dist2(k.x, k.z, b.x, b.z))[0];
  const ed = enemy ? Math.sqrt(dist2(k.x, k.z, enemy.x, enemy.z)) : 1e9;
  if (k.personality === "coward" && k.hp < 45 && enemy) {
    if (useful && (useful.kind === "repair" || useful.kind === "shield")) { tx = useful.x; tz = useful.z; }
    else { tx = k.x + (k.x - enemy.x); tz = k.z + (k.z - enemy.z); }
  } else if (k.personality === "camper" && ed > 430 && useful) { tx = useful.x; tz = useful.z; }
  else if ((k.weapon === "none" || k.hp < 50) && useful && Math.sqrt(dist2(k.x, k.z, useful.x, useful.z)) < 620 && ed > 300) {
    tx = useful.x; tz = useful.z;
  } else {
    const target = k.personality === "hunter" && leader ? leader : enemy;
    if (target) {
      const d = Math.sqrt(dist2(k.x, k.z, target.x, target.z));
      const ang = Math.atan2(target.z - k.z, target.x - k.x);
      if (Math.random() < 0.06) k.strafe *= -1;
      const orbit = k.personality === "aggressive" ? 210 : 285;
      if (d > orbit + 60) { tx = target.x; tz = target.z; }
      else if (d < orbit - 70) { tx = k.x - Math.cos(ang) * 200 + Math.cos(ang + Math.PI / 2) * k.strafe * 160; tz = k.z - Math.sin(ang) * 200 + Math.sin(ang + Math.PI / 2) * k.strafe * 160; }
      else { tx = k.x + Math.cos(ang + (Math.PI / 2) * k.strafe) * 220; tz = k.z + Math.sin(ang + (Math.PI / 2) * k.strafe) * 220; }
      wantFire = d < 520 && Math.abs(angDiff(ang, k.angle)) < 1.15 && Math.random() < 1 / D.fireGap;
      if (k.weapon === "dhol" && d < 230) wantFire = true;
      if (k.weapon === "mine" && d > 180 && d < 470 && Math.random() < 0.5) wantFire = true;
    }
  }
  let dx = tx - k.x, dz = tz - k.z;
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  for (const o of OBSTACLES) {
    const d = Math.sqrt(dist2(k.x, k.z, o.x, o.z));
    if (d < o.r + 150) { const w = (o.r + 150 - d) / 150; dx += ((k.x - o.x) / (d || 1)) * w * 1.4; dz += ((k.z - o.z) / (d || 1)) * w * 1.4; }
  }
  /* maze walls se takra ke na phasein — nearest point se door dhakelo, end ke chaaron taraf ghum jayenge */
  for (const [wx, wz, ww, wd] of MAZE_WALLS) {
    const nx = clamp(k.x, wx - ww / 2, wx + ww / 2), nz = clamp(k.z, wz - wd / 2, wz + wd / 2);
    const ddx = k.x - nx, ddz = k.z - nz, d = Math.hypot(ddx, ddz);
    if (d < 190) { const w = (190 - d) / 190; dx += ((ddx / (d || 1)) + (dz > 0 ? 0.35 : -0.35) * (ddz / (d || 1))) * w * 1.5; dz += ((ddz / (d || 1)) - (dx > 0 ? 0.35 : -0.35) * (ddx / (d || 1))) * w * 1.5; }
  }
  const lim = HALF - WALL - 130;
  if (k.x > lim) dx -= 1.2; if (k.x < -lim) dx += 1.2;
  if (k.z > lim) dz -= 1.2; if (k.z < -lim) dz += 1.2;
  const nl = Math.hypot(dx, dz) || 1;
  k.aiMx = dx / nl; k.aiMy = dz / nl; k.aiFire = wantFire;
  const turn = Math.abs(angDiff(Math.atan2(k.aiMy, k.aiMx), k.angle));
  k.aiDrift = turn > 0.85 && Math.hypot(k.vx, k.vz) > 240;
  inp.mx = k.aiMx; inp.my = k.aiMy; inp.fire = k.aiFire; inp.drift = k.aiDrift;
  inp.jump = Math.random() < 0.012 && k.y === 0;
  inp.horn = false;
}
function fireWeapon(sim: Sim, k: Kart) {
  /* v38: bina gift ke goli NAHI — ammo khatam toh agla gift box hi reload hai */
  if (k.weapon === "none" || k.ammo <= 0) {
    k.weapon = "none"; k.ammo = 0; k.fireCd = 0.3;
    sim.events.push({ k: "empty", x: k.x, z: k.z, a: k.idx });
    return;
  }
  const D = DIFF[sim.diff];
  let aim = k.angle; /* v38 FINAL: player ki goli seedhi kart direction mein, bend nahi */
  const enemy = k.bot ? nearestEnemy(sim, k) : null;
  if (enemy) {
    const d = Math.sqrt(dist2(k.x, k.z, enemy.x, enemy.z));
    const lead = clamp(d / 860, 0, 0.55);
    const pa = Math.atan2(enemy.z + enemy.vz * lead - k.z, enemy.x + enemy.vx * lead - k.x);
    if (d < 580 && Math.abs(angDiff(pa, k.angle)) < 1.05) aim = pa;
  }
  if (k.bot) aim += (Math.random() * 2 - 1) * D.aimErr;
  const fx = k.x + Math.cos(aim) * 44, fz = k.z + Math.sin(aim) * 44;
  if (k.weapon === "rocket") {
    k.fireCd = 0.55; k.ammo--;
    sim.projs.push({ x: fx, z: fz, y: 34, vx: Math.cos(aim) * 500, vz: Math.sin(aim) * 500, vy: 0, kind: "rocket", owner: k.idx, life: 2.6, angle: aim, dmg: 38 });
    sim.events.push({ k: "rocket", x: fx, z: fz, a: k.idx });
  } else if (k.weapon === "mine") {
    k.fireCd = 0.6; k.ammo--;
    sim.projs.push({ x: fx, z: fz, y: 42 + k.y, vx: Math.cos(aim) * 395, vz: Math.sin(aim) * 395, vy: 430, kind: "mine", owner: k.idx, life: 1.6, angle: aim, dmg: 52 });
    sim.events.push({ k: "mine", x: k.x, z: k.z, a: k.idx });
  } else if (k.weapon === "dhol") {
    k.fireCd = 0.85; k.ammo--;
    sim.events.push({ k: "dhol", x: k.x, z: k.z, r: 245, a: k.idx });
    for (const o of sim.karts) {
      if (o.idx === k.idx || !o.alive || o.y > 95) continue;
      const d = Math.sqrt(dist2(k.x, k.z, o.x, o.z));
      if (d < 245) {
        const ang = Math.atan2(o.z - k.z, o.x - k.x);
        damage(sim, o, 17, k.idx, Math.cos(ang) * 640, Math.sin(ang) * 640);
      }
    }
  } else { /* mg — Barf Blaster, har goli ammo ghataati hai */
    k.fireCd = 0.075; k.ammo--;
    const a = aim; /* seedhi goli, spread zero */
    sim.projs.push({ x: fx, z: fz, y: 34 + k.y, vx: Math.cos(a) * 880, vz: Math.sin(a) * 880, vy: 0, kind: "bullet", owner: k.idx, life: 0.72, angle: a, dmg: 6 });
    sim.events.push({ k: "mg", x: fx, z: fz, a: k.idx });
  }
  if (k.ammo <= 0) {
    k.weapon = "none"; k.ammo = 0;
    sim.events.push({ k: "ammoout", x: k.x, z: k.z, a: k.idx });
  }
}
const GIFT_LOOT: PickupKind[] = [
  "rocket", "rocket", "rocket", "mine", "mine", "mine",
  "mg", "mg", "mg", "dhol", "dhol", "shield", "boost", "repair",
];
const LOOT_AMMO: Partial<Record<PickupKind, number>> = { rocket: 3, mine: 3, mg: 30, dhol: 2 };
function giveLoot(sim: Sim, k: Kart, kind: PickupKind) {
  switch (kind) {
    case "rocket": k.weapon = "rocket"; k.ammo = LOOT_AMMO.rocket!; break;
    case "mine": k.weapon = "mine"; k.ammo = LOOT_AMMO.mine!; break;
    case "mg": k.weapon = "mg"; k.ammo = LOOT_AMMO.mg!; break;
    case "dhol": k.weapon = "dhol"; k.ammo = LOOT_AMMO.dhol!; break;
    case "shield": k.shieldT = Math.max(k.shieldT, 6); break;
    case "boost": k.boostT = Math.max(k.boostT, 4); break;
    case "magnet": k.magnetT = Math.max(k.magnetT, 8); break;
    case "repair": k.hp = Math.min(100, k.hp + 55); break;
    default: break;
  }
  void sim;
}
function applyPickup(sim: Sim, k: Kart, kind: PickupKind) {
  /* v38 GIFT LOOT: har ? box lootne par RANDOM cheez milti hai —
     missile / bomb / blaster / chakra zyada, shield/boost/repair kabhi-kabhi.
     Naya weapon purane ko replace karta hai, ammo fresh milta hai. */
  const got = GIFT_LOOT[Math.floor(Math.random() * GIFT_LOOT.length)];
  giveLoot(sim, k, got);
  const ammoTxt = LOOT_AMMO[got] ? ` x${LOOT_AMMO[got]}` : "";
  if (kind === "surprise") {
    /* sunehra Rahasya Box: loot + 25 HP + 8s OCTO RIDER */
    k.hp = Math.min(100, k.hp + 25);
    k.octoT = 8;
    sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: `Rahasya Box: ${PICK_LABEL[got]}${ammoTxt}!`, color: GOLD });
    sim.events.push({ k: "banner", text: "OCTO RIDER! 8s", color: "#C084FC", a: k.idx });
    sim.events.push({ k: "octo", x: k.x, z: k.z, a: k.idx });
    return;
  }
  sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: `Gift: ${PICK_LABEL[got]}${ammoTxt}!`, color: PICK_COLOR[got] });
}
function stepSim(sim: Sim, dt: number) {
  if (sim.phase === "count") {
    sim.countT -= dt;
    if (sim.countT <= 0) { sim.phase = "race"; sim.events.push({ k: "go" }); }
    return;
  }
  if (sim.phase !== "race") return;
  sim.elapsed += dt; sim.timeLeft -= dt;
  if (sim.tadgaT > 0) sim.tadgaT -= dt;
  if ((sim.tadgaStage === 0 && sim.timeLeft <= 95) || (sim.tadgaStage === 1 && sim.timeLeft <= 32)) {
    sim.tadgaStage++; sim.tadgaT = sim.tadgaStage === 1 ? 22 : 16;
    sim.events.push({ k: "tadga" });
  }
  if (sim.timeLeft <= 0) { sim.timeLeft = 0; sim.phase = "over"; sim.events.push({ k: "over" }); return; }
  const D = DIFF[sim.diff];
  for (const k of sim.karts) {
    k.fireCd -= dt; k.ramCd -= dt; k.hornCd -= dt; k.portalCd -= dt; k.hammerCd -= dt;
    if (k.shieldT > 0) k.shieldT -= dt;
    if (k.boostT > 0) k.boostT -= dt;
    if (k.magnetT > 0) k.magnetT -= dt;
    if (k.octoT > 0) k.octoT -= dt;
    if (k.emoteT > 0) { k.emoteT -= dt; if (k.emoteT <= 0) k.emote = -1; }
    if (k.streakT > 0) { k.streakT -= dt; if (k.streakT <= 0) k.streak = 0; }
    if (!k.alive) { k.respawnT -= dt; if (k.respawnT <= 0) respawn(sim, k); continue; }
    if (k.bot) botThink(sim, k, dt);
    const inp = k.input;
    /* bot unstuck: reverse out if barely moving */
    if (k.bot) {
      if (k.unstuckT > 0) { k.unstuckT -= dt; inp.mx = -Math.cos(k.angle); inp.my = -Math.sin(k.angle); inp.drift = false; }
      else if (Math.hypot(k.vx, k.vz) < 42 && sim.elapsed > 4) { k.stuckT += dt; if (k.stuckT > 0.9) { k.unstuckT = 0.75; k.stuckT = 0; } }
      else k.stuckT = 0;
    }
    /* steering smoothing ~0.1s */
    const smA = 1 - Math.exp(-dt / 0.1);
    k.smMx += (inp.mx - k.smMx) * smA; k.smMy += (inp.my - k.smMy) * smA;
    inp.mx = k.smMx; inp.my = k.smMy;
    const mag = Math.min(1, Math.hypot(inp.mx, inp.my));
    const speed = Math.hypot(k.vx, k.vz);
    const slippery = dist2(k.x, k.z, -430, -430) < 170 ** 2 || dist2(k.x, k.z, 430, 430) < 170 ** 2;
    let throttle = 0.85; /* auto-accelerate: kart always moves forward on its own */
    if (inp.steer !== 0 || inp.gas || inp.brake) {
      /* player controls: steer turns the kart directly, gas = full forward,
         brake = reverse. (Old code chased a camera-relative target heading,
         so holding steer/pedal spun the kart in place.) */
      const turnRate = (inp.drift ? 3.4 : 2.45) * (slippery ? 0.55 : 1) * (k.y > 0 ? 0.55 : 1) * (0.55 + 0.45 * Math.min(1, speed / 200));
      /* butter-smooth steering: exponential ease in/out, no jerk on tap/release */
      k.smSteer += (inp.steer - k.smSteer) * (1 - Math.exp(-dt / 0.07));
      if (Math.abs(k.smSteer) < 0.002 && inp.steer === 0) k.smSteer = 0;
      k.angle += k.smSteer * turnRate * dt;
      k.steer = k.smSteer;
      throttle = inp.brake ? -0.55 : inp.gas ? 1 : 0.85;
    } else if (mag > 0.12) {
      const want = Math.atan2(inp.my, inp.mx);
      const diff = angDiff(want, k.angle);
      const turnRate = (inp.drift ? 4.8 : 3.5) * (slippery ? 0.45 : 1) * (k.y > 0 ? 0.55 : 1);
      const turn = clamp(diff, -turnRate * dt, turnRate * dt);
      k.angle += turn; k.steer = clamp(diff, -1, 1);
      throttle = Math.abs(diff) > 2.45 ? -0.42 : mag;
    } else k.steer *= 0.8;
    const drifting = inp.drift && speed > 150 && k.y === 0;
    if (drifting) { k.driftT += dt; k.driftCharge += dt; }
    else {
      if (k.driftCharge > 0.75 && k.y === 0) { k.boostT = Math.max(k.boostT, 0.95); sim.events.push({ k: "driftboost", x: k.x, z: k.z, a: k.idx }); }
      k.driftT = 0; k.driftCharge = 0;
    }
    const maxSpeed = 365 * (k.boostT > 0 ? 1.52 : 1) * (k.octoT > 0 ? 1.12 : 1) * (k.bot ? D.speed : 1); /* octo 6WD grip/speed */
    const ca = Math.cos(k.angle), sa = Math.sin(k.angle);
    let f = k.vx * ca + k.vz * sa;
    let l = -k.vx * sa + k.vz * ca;
    const targetF = throttle * maxSpeed;
    const tau = k.boostT > 0 ? 0.32 : targetF < f ? 0.28 : 0.5;
    f += (targetF - f) * (1 - Math.exp(-dt / tau));
    const grip = k.y > 0 ? 0.25 : slippery ? 0.65 : drifting ? 1.5 : 7.5;
    l *= Math.exp(-grip * dt);
    k.vx = ca * f - sa * l; k.vz = sa * f + ca * l;
    /* centre lava pit burns karts that sit in it */
    const dc = Math.hypot(k.x, k.z);
    if (Math.abs(k.x) < 185 && Math.abs(k.z) < 125 && k.y === 0 && k.shieldT <= 0) {
      k.hp -= 26 * dt;
      if (Math.random() < dt * 6) sim.events.push({ k: "spark", x: k.x, z: k.z });
      if (k.hp <= 0) { k.hp = 1; damage(sim, k, 5, k.idx, (k.x / (dc || 1)) * 520, (k.z / (dc || 1)) * 520); }
    }
    k.x += k.vx * dt; k.z += k.vz * dt;
    /* player unstuck: pinned on a wall/obstacle while trying to go forward -> shove toward centre */
    if (!k.bot && throttle > 0.5 && speed < 34 && sim.elapsed > 3 && k.y === 0) {
      k.stuckT += dt;
      if (k.stuckT > 0.8) {
        k.stuckT = 0;
        const dc2 = Math.hypot(k.x, k.z) || 1;
        k.angle = Math.atan2(-k.z / dc2, -k.x / dc2);
        k.vx = Math.cos(k.angle) * 300; k.vz = Math.sin(k.angle) * 300;
      }
    } else if (!k.bot) k.stuckT = 0;
    k.wheelSpin += (f * dt) / 17;
    /* jump */
    const gy = groundY(k.x, k.z);
    if (inp.jump && !k.jumpHeld && k.y <= gy + 1) { k.vy = 445; sim.events.push({ k: "jump", x: k.x, z: k.z, a: k.idx }); }
    k.jumpHeld = inp.jump;
    if (k.vy > 0 || k.y > gy) {
      k.y += k.vy * dt; k.vy -= 1180 * dt;
      if (k.y <= gy) { if (k.vy < -260) sim.events.push({ k: "land", x: k.x, z: k.z, a: k.idx }); k.y = gy; k.vy = 0; }
    } else k.y = gy;
    /* ramps launch */
    if (k.y <= groundY(k.x, k.z) + 1 && speed > 165) {
      for (const r of RAMPS) {
        const dx = k.x - r.x, dz = k.z - r.z;
        const lx = dx * Math.cos(-r.angle) - dz * Math.sin(-r.angle);
        const lz = dx * Math.sin(-r.angle) + dz * Math.cos(-r.angle);
        if (Math.abs(lx) < 88 && Math.abs(lz) < 72 && Math.cos(angDiff(k.angle, r.angle)) > 0.5) {
          k.vy = 500 + speed * 0.42; k.y = 1;
          sim.events.push({ k: "jump", x: k.x, z: k.z, a: k.idx });
        }
      }
    }
    /* portals */
    if (k.portalCd <= 0 && k.y < 60) {
      for (let pi = 0; pi < 2; pi++) {
        if (dist2(k.x, k.z, PORTALS[pi].x, PORTALS[pi].z) < 64 ** 2) {
          const o = PORTALS[1 - pi];
          k.x = o.x + (o.x > 0 ? -95 : 95); k.z = o.z; k.portalCd = 1.4;
          sim.events.push({ k: "portal", x: o.x, z: o.z, a: k.idx });
          break;
        }
      }
    }
    /* walls + obstacles */
    const lim = HALF - WALL - 26;
    if (k.x > lim) { k.x = lim; k.vx = Math.min(k.vx, 0); }
    if (k.x < -lim) { k.x = -lim; k.vx = Math.max(k.vx, 0); }
    if (k.z > lim) { k.z = lim; k.vz = Math.min(k.vz, 0); }
    if (k.z < -lim) { k.z = -lim; k.vz = Math.max(k.vz, 0); }
    if (k.y < 85) for (const o of OBSTACLES) {
      const d = Math.sqrt(dist2(k.x, k.z, o.x, o.z));
      const min = o.r + 26;
      if (d < min && d > 0.01) {
        const nx = (k.x - o.x) / d, nz = (k.z - o.z) / d;
        k.x = o.x + nx * min; k.z = o.z + nz * min;
        const vn = k.vx * nx + k.vz * nz;
        if (vn < 0) { k.vx -= vn * nx; k.vz -= vn * nz; }
      }
    }
    /* maze walls: AABB collision — deewar ke paar nahi, saath-saath slide hoga */
    if (k.y < 85) for (const [wx, wz, ww, wd] of MAZE_WALLS) {
      const hw = ww / 2 + 26, hd = wd / 2 + 26;
      const ddx = k.x - wx, ddz = k.z - wz;
      if (Math.abs(ddx) < hw && Math.abs(ddz) < hd) {
        const px = hw - Math.abs(ddx), pz = hd - Math.abs(ddz);
        if (px < pz) { k.x = wx + (ddx >= 0 ? hw : -hw); if ((ddx >= 0 && k.vx < 0) || (ddx < 0 && k.vx > 0)) k.vx = 0; }
        else { k.z = wz + (ddz >= 0 ? hd : -hd); if ((ddz >= 0 && k.vz < 0) || (ddz < 0 && k.vz > 0)) k.vz = 0; }
      }
    }
    /* centre hammer */
    if (false && k.hammerCd <= 0 && k.y < 72) {
      const ha = sim.elapsed * 0.95;
      const hx = Math.cos(ha) * 305, hz = Math.sin(ha) * 305;
      const t = clamp((k.x * hx + k.z * hz) / (305 * 305), 0, 1);
      const px = hx * t, pz = hz * t;
      if (t > 0.18 && dist2(k.x, k.z, px, pz) < 52 ** 2) {
        k.hammerCd = 1.1;
        const tang = ha + Math.PI / 2;
        damage(sim, k, 14, k.idx, Math.cos(tang) * 600, Math.sin(tang) * 600);
        sim.events.push({ k: "hammer", x: k.x, z: k.z, a: k.idx });
      }
    }
    if (inp.horn && k.hornCd <= 0) {
      k.hornCd = 1.2; k.emote = Math.floor(Math.random() * EMOTES.length); k.emoteT = 1.8;
      sim.events.push({ k: "horn", x: k.x, z: k.z, a: k.idx });
    }
    if (inp.fire && k.fireCd <= 0) fireWeapon(sim, k);
  }
  /* kart vs kart */
  for (let i = 0; i < sim.karts.length; i++) for (let j = i + 1; j < sim.karts.length; j++) {
    const a = sim.karts[i], b = sim.karts[j];
    if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 55) continue;
    const d = Math.sqrt(dist2(a.x, a.z, b.x, b.z));
    if (d < 54 && d > 0.01) {
      const nx = (b.x - a.x) / d, nz = (b.z - a.z) / d, push = (54 - d) / 2;
      a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
      if (rel > 0) {
        a.vx -= nx * rel * 0.55; a.vz -= nz * rel * 0.55;
        b.vx += nx * rel * 0.55; b.vz += nz * rel * 0.55;
        if (a.boostT > 0 && rel > 240 && a.ramCd <= 0) { a.ramCd = 0.9; damage(sim, b, 18, a.idx, nx * 420, nz * 420); }
        if (b.boostT > 0 && rel > 240 && b.ramCd <= 0) { b.ramCd = 0.9; damage(sim, a, 18, b.idx, -nx * 420, -nz * 420); }
      }
    }
  }
  /* projectiles */
  const dead = new Set<Proj>();
  for (const p of sim.projs) {
    p.life -= dt;
    if (p.life <= 0) { dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 115, 38, p.owner); continue; }
    if (p.kind === "rocket") {
      const owner = sim.karts[p.owner];
      let best: Kart | null = null, bd = 720 ** 2;
      for (const o of sim.karts) {
        if (o.idx === p.owner || !o.alive) continue;
        const d = dist2(p.x, p.z, o.x, o.z);
        if (d < bd) { bd = d; best = o; }
      }
      if (best) {
        const want = Math.atan2(best.z - p.z, best.x - p.x);
        p.angle += clamp(angDiff(want, p.angle), -3.4 * dt, 3.4 * dt);
      }
      const sp = Math.min(700, Math.hypot(p.vx, p.vz) + 620 * dt);
      p.vx = Math.cos(p.angle) * sp; p.vz = Math.sin(p.angle) * sp;
      if (owner && Math.random() < 0.7) sim.events.push({ k: "smoke", x: p.x, z: p.z });
    }
    if (p.kind === "mine" && (p.vy !== 0 || p.y > 12)) {
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.y += p.vy * dt; p.vy -= 1050 * dt;
      if (p.y <= 12) {
        p.y = 12; p.vx = 0; p.vz = 0; p.vy = 0; p.life = 14;
        sim.events.push({ k: "spark", x: p.x, z: p.z });
      }
    } else if (p.kind !== "mine") { p.x += p.vx * dt; p.z += p.vz * dt; }
    if (Math.abs(p.x) > HALF - WALL || Math.abs(p.z) > HALF - WALL) {
      dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 115, 38, p.owner); continue;
    }
    let hitObs = false;
    if (p.kind !== "mine") for (const o of OBSTACLES) {
      if (dist2(p.x, p.z, o.x, o.z) < (o.r * 0.92) ** 2) { hitObs = true; break; }
    }
    /* goli deewar par rukegi — chhupna asli kaam karega */
    if (!hitObs && p.kind !== "mine" && p.y < 95) for (const [wx, wz, ww, wd] of MAZE_WALLS) {
      if (Math.abs(p.x - wx) < ww / 2 + 6 && Math.abs(p.z - wz) < wd / 2 + 6) { hitObs = true; break; }
    }
    if (hitObs) { dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 115, 38, p.owner); else sim.events.push({ k: "spark", x: p.x, z: p.z }); continue; }
    for (const k of sim.karts) {
      if (!k.alive) continue;
      if (p.kind === "mine") {
        if (k.idx === p.owner || p.life > 13.3 || k.y > 62) continue;
        if (p.y <= 12 && dist2(p.x, p.z, k.x, k.z) < 108 ** 2) { dead.add(p); explode(sim, p.x, p.z, 185, 52, p.owner, true); break; }
      } else {
        if (k.idx === p.owner || Math.abs(k.y + 30 - p.y) > 68) continue;
        if (dist2(p.x, p.z, k.x, k.z) < 40 ** 2) {
          dead.add(p);
          if (p.kind === "rocket") explode(sim, p.x, p.z, 115, 38, p.owner);
          else damage(sim, k, p.dmg, p.owner, p.vx * 0.06, p.vz * 0.06);
          break;
        }
      }
    }
  }
  sim.projs = sim.projs.filter((p) => !dead.has(p));
  /* pickups: magnet pull, collect, respawn */
  for (const p of sim.pickups) {
    if (!p.active) {
      p.respawnT -= dt;
      if (p.respawnT <= 0) {
        p.active = true;
        if (p.kind === "surprise") {
          p.x = (Math.random() * 2 - 1) * 700; p.z = (Math.random() * 2 - 1) * 700;
          
        } else if (Math.random() < 0.35) {
          const pool: PickupKind[] = ["rocket", "mine", "mg", "dhol", "shield", "boost", "magnet", "repair"];
          p.kind = pool[Math.floor(Math.random() * pool.length)];
        }
        if (p.kind !== "surprise") { p.x = p.hx; p.z = p.hz; }
      }
      continue;
    }
    for (const k of sim.karts) {
      if (!k.alive) continue;
      const d = Math.sqrt(dist2(p.x, p.z, k.x, k.z));
      if (k.magnetT > 0 && d < 310 && d > 56) {
        p.x += ((k.x - p.x) / d) * 400 * dt; p.z += ((k.z - p.z) / d) * 400 * dt;
      }
      if (d < 82 && k.y < 85) {
        applyPickup(sim, k, p.kind);
        p.active = false; p.respawnT = p.kind === "surprise" ? 14 : 4 + Math.random() * 2;
        break;
      }
    }
  }
}

/* ---------------- Three.js scene ---------------- */
function radialTexture(inner: string, outer: string) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function floorTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = "#9AA3AD"; g.fillRect(0, 0, 1024, 1024);
  for (let i=0;i<70;i++){ const x=(i*173)%1024,y=(i*289)%1024,r=50+(i%5)*34; g.fillStyle=i%3?"rgba(255,255,255,.16)":"rgba(110,120,132,.35)"; g.beginPath(); g.ellipse(x,y,r,r*.45,(i%7)*.4,0,Math.PI*2); g.fill(); }
  /* baked curved tyre marks in snow */
  g.strokeStyle="rgba(71,85,105,.78)"; g.lineCap="round";
  for (const [cx,cy,r,a0,a1] of [[300,330,210,.2,2.4],[720,700,260,3.4,5.6],[760,260,180,2.8,4.9],[260,780,190,-.4,1.7]] as const){
    for (const off of [-14,14]){ g.lineWidth=14; g.beginPath(); g.arc(cx,cy,r+off,a0,a1); g.stroke(); }
  }
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    if (false) { g.fillStyle = "#D6DAE0"; g.fillRect(i * 128, j * 128, 128, 128); }
  }
  /* zebra crossings */
  const zebra = (x: number, y: number, horiz: boolean) => {
    g.fillStyle = "rgba(255,255,255,.6)";
    for (let i = 0; i < 6; i++) {
      if (horiz) g.fillRect(x, y + i * 52, 340, 36); else g.fillRect(x + i * 52, y, 36, 340);
    }
  };
  zebra(60, 90, true); zebra(660, 660, true); zebra(90, 660, false); zebra(660, 60, false);
  /* coloured zone tints */
  const zones = ["#FF5A5A", "#FFC400", "#37C978", "#4D96FF"];
  zones.forEach((col, i) => {
    g.globalAlpha = 0; g.fillStyle = col;
    g.fillRect(i % 2 ? 768 : 0, i < 2 ? 0 : 768, 256, 256); g.globalAlpha = 1;
  });
  g.strokeStyle = "rgba(255,255,255,0)"; g.lineWidth = 3;
  for (let i = 0; i <= 8; i++) {
    g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 1024); g.stroke();
    g.beginPath(); g.moveTo(0, i * 128); g.lineTo(1024, i * 128); g.stroke();
  }
  for (let i = 0; i < 32; i++) {
    g.fillStyle = i % 2 ? "#ffffff" : "#E8322A";
    g.fillRect(i * 32, 0, 32, 24); g.fillRect(i * 32, 1000, 32, 24);
    g.fillRect(0, i * 32, 24, 32); g.fillRect(1000, i * 32, 24, 32);
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function greenCheckerTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? "#3EDB3E" : "#55E855"; g.fillRect(i * 32, j * 32, 32, 32); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 6); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function platformTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#7C2D12"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 46; i++) {
    const x = (i * 97) % 512, y = (i * 173) % 512, r = 26 + (i % 5) * 17;
    g.fillStyle = i % 3 ? "#EA580C" : "#FBBF24";
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = "#431407"; g.lineWidth = 7;
  for (let i = 0; i < 9; i++) {
    g.beginPath(); g.moveTo((i * 61) % 512, 0);
    g.lineTo((i * 61 + 90) % 512, 256); g.lineTo((i * 61 + 30) % 512, 512); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function skyTexture() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 512;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, "#1E9BF0"); gr.addColorStop(0.45, "#56C2FF");
  gr.addColorStop(0.78, "#AEE6FF"); gr.addColorStop(1, "#E8F8FF");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function buntingTexture() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 64;
  const g = c.getContext("2d")!;
  const cols = ["#FF3355", "#FFC400", "#37C978", "#4D96FF", "#FF4D8D", "#FF7A1A"];
  g.strokeStyle = "rgba(255,255,255,.9)"; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, 6); g.quadraticCurveTo(256, 34, 512, 6); g.stroke();
  for (let i = 0; i < 12; i++) {
    const x = 14 + i * 42, y = 10 + Math.sin((i / 11) * Math.PI) * 16;
    g.fillStyle = cols[i % cols.length];
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 34, y); g.lineTo(x + 17, y + 42); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.repeat.x = 6; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function stripeTexture(a: string, b: string) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = a; g.fillRect(0, 0, 128, 128);
  g.fillStyle = b;
  for (let i = -2; i < 6; i++) {
    g.save(); g.translate(i * 42, 0); g.rotate(0.6); g.fillRect(0, -40, 21, 220); g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
type KartMesh = {
  group: THREE.Group; body: THREE.Group; wheels: THREE.Group[]; frontPivots: THREE.Group[];
  paint: THREE.MeshStandardMaterial[]; paintKey: string; glowMat: THREE.MeshBasicMaterial;
  shield: THREE.Mesh; flames: THREE.Mesh[]; nameSprite: THREE.Sprite; nameCanvas: HTMLCanvasElement;
  nameKey: string; emoteSprite: THREE.Sprite; emoteKey: number; prevY: number; squash: number; pop: number;
  octo: THREE.Group; octoOn: boolean; normalParts: THREE.Object3D[];
};
type ProjView = { x: number; z: number; y: number; kind: "bullet" | "rocket" | "mine"; angle: number; owner: number };
type PickView = { x: number; z: number; kind: PickupKind; active: boolean };

class Scene3D {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera: THREE.PerspectiveCamera;
  karts: KartMesh[] = []; pickups: { group: THREE.Group; holder: THREE.Group; ring: THREE.Mesh; kind: string }[] = [];
  projPool: { group: THREE.Group; bullet: THREE.Group; rocket: THREE.Group; mine: THREE.Group }[] = [];
  hammer = new THREE.Group(); platform: THREE.Mesh; mapTheme: "snow" | "desert" | "candy" = "snow"; themeGroups: Record<string, THREE.Group> = {}; themeTint!: THREE.Mesh; mazeWallMat!: THREE.MeshStandardMaterial; mazeCapMat!: THREE.MeshStandardMaterial; mazeTrimMat!: THREE.MeshStandardMaterial; topView = false; menuBackdrop!: THREE.Mesh; portalDiscs: THREE.Mesh[] = []; arenaObjects: {o:THREE.Object3D;vis:boolean}[] = []; trailMesh!: THREE.InstancedMesh; trailTArr=new Float32Array(180).fill(1); trailHead=0; trailT=0; private trailM=new THREE.Matrix4(); private trailQ=new THREE.Quaternion(); private trailE=new THREE.Euler(); private trailC=new THREE.Color();
  sun: THREE.DirectionalLight; camHeading = 0; camPos = new THREE.Vector3(250, 190, 1560);
  fov = 58; shake = 0; time = 0; mobile = false; pixelRatio = 1; viewW = 844; viewH = 390;
  private tmpA = new THREE.Vector3(); private tmpB = new THREE.Vector3(); private sunCell = "";
  pGeo: THREE.BufferGeometry; pPos: Float32Array; pCol: Float32Array; pSize: Float32Array;
  pVel: Float32Array; pLife: Float32Array; pMax: Float32Array; pGrav: Float32Array; pHead = 0;
  rings: { mesh: THREE.Mesh; t: number; maxR: number }[] = [];
  puffs: { sprite: THREE.Sprite; t: number; life: number; grow: number }[] = [];
  glowTex: THREE.Texture; emoteTex = new Map<string, THREE.Texture>();
  constructor(container: HTMLElement) {
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 820;
    this.mobile = mobile;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 2.0 : 2.0); /* v34 crisp full-HD mobile */
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(58, 1, 5, 4500);
    this.scene.background = new THREE.Color(0x79c7ff);
    this.scene.fog = new THREE.Fog(0xcfe9ff, 3400, 6400);
    this.glowTex = radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
    const hemi = new THREE.HemisphereLight(0xeaf7ff, 0x8b8fe0, 1.2);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff6dd, 2.15);
    this.sun.castShadow = !mobile; /* blob shadows keep karts grounded on mobile */
    this.sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -660; sc.right = 660; sc.top = 660; sc.bottom = -660; sc.near = 100; sc.far = 3400;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    const fill = new THREE.DirectionalLight(0xffffff, 0.45);
    fill.position.set(-900, 700, -600); this.scene.add(fill);
    this.platform = this.buildArena(); this.arenaObjects=[...this.scene.children].filter(o=>!(o instanceof THREE.Light)).map(o=>({o,vis:o.visible}));
    { const c=document.createElement("canvas"); c.width=c.height=128; const g=c.getContext("2d")!;
      g.fillStyle="#0A56D8"; g.fillRect(0,0,128,128); g.fillStyle="#0847B8"; g.fillRect(0,0,64,64); g.fillRect(64,64,64,64);
      const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(30,17); t.colorSpace=THREE.SRGBColorSpace;
      this.menuBackdrop=new THREE.Mesh(new THREE.PlaneGeometry(3400,1900),new THREE.MeshBasicMaterial({map:t}));
      this.menuBackdrop.position.set(0,260,240); this.menuBackdrop.visible=false; this.scene.add(this.menuBackdrop);
      const mf=new THREE.Mesh(new THREE.PlaneGeometry(3400,2200),new THREE.MeshBasicMaterial({map:t}));
      mf.rotation.x=-Math.PI/2; mf.position.set(0,1.5,820); mf.visible=false; mf.name="menuFloor"; this.scene.add(mf); (this as unknown as {menuFloor:THREE.Mesh}).menuFloor=mf; }
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = false; if (o.name === "bridge") o.visible = false; } });
    for (let i = 0; i < TOTAL; i++) this.karts.push(this.buildKart(KART_COLORS[i], i));
    for (let i = 0; i < 16; i++) this.pickups.push(this.buildPickup());
    for (let i = 0; i < 44; i++) this.projPool.push(this.buildProj());
    /* particles */
    const N = 800;
    this.pPos = new Float32Array(N * 3); this.pCol = new Float32Array(N * 3);
    this.pSize = new Float32Array(N); this.pVel = new Float32Array(N * 3);
    this.pLife = new Float32Array(N); this.pMax = new Float32Array(N); this.pGrav = new Float32Array(N);
    for (let i = 0; i < N; i++) this.pPos[i * 3 + 1] = -500;
    this.pGeo = new THREE.BufferGeometry();
    this.pGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute("aColor", new THREE.BufferAttribute(this.pCol, 3));
    this.pGeo.setAttribute("aSize", new THREE.BufferAttribute(this.pSize, 1));
    const pMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute vec3 aColor; attribute float aSize; varying vec3 vC; void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(aSize*430.0/max(1.0,-mv.z),40.0); gl_Position=projectionMatrix*mv; }",
      fragmentShader: "varying vec3 vC; void main(){ vec2 d=gl_PointCoord-0.5; float a=smoothstep(0.5,0.05,length(d)); gl_FragColor=vec4(vC,a*0.55); }",
    });
    const points = new THREE.Points(this.pGeo, pMat);
    points.frustumCulled = false;
    this.scene.add(points);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.82, 1, 40),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
      );
      m.rotation.x = -Math.PI / 2; m.position.y = 6; m.visible = false;
      this.scene.add(m); this.rings.push({ mesh: m, t: 1, maxR: 100 });
    }
    for (let i = 0; i < 36; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false; this.scene.add(s);
      this.puffs.push({ sprite: s, t: 1, life: 0.5, grow: 100 });
    }
    this.initTrails();
  }
  initTrails(){
    this.trailMesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(10,44),
      new THREE.MeshBasicMaterial({transparent:true,opacity:.24,depthWrite:false}),180);
    this.trailMesh.frustumCulled=false; this.trailMesh.renderOrder=2;
    const zero=new THREE.Matrix4().makeScale(0,0,0);
    for(let i=0;i<180;i++){ this.trailMesh.setMatrixAt(i,zero); this.trailMesh.setColorAt(i,this.trailC.set(0x8a94b8)); }
    this.scene.add(this.trailMesh);
  }
  matCache = new Map<string, THREE.MeshStandardMaterial>();
  mat(color: string, rough = 0.55, metal = 0.12) {
    const key = color + "|" + rough + "|" + metal;
    let m = this.matCache.get(key);
    if (!m) { m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal }); this.matCache.set(key, m); }
    return m;
  }
  box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, rough = 0.55) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(color, rough));
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  buildArena(): THREE.Mesh {
    const S = this.scene;
    /* bright daytime sky dome + sun + clouds */
    const sky = new THREE.Mesh(new THREE.SphereGeometry(4300, 24, 14),
      new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false }));
    S.add(sky);
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xfff2a8, transparent: true, opacity: 0.95, fog: false, depthWrite: false }));
    sunSprite.scale.set(520, 520, 1); sunSprite.position.set(1800, 1700, -2400); S.add(sunSprite);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + (i % 3) * 0.22;
      const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0.32, fog: false, depthWrite: false }));
      cloud.scale.set(620 + (i % 4) * 180, 170 + (i % 3) * 50, 1);
      cloud.position.set(Math.cos(a) * 3900, 1550 + (i % 4) * 260, Math.sin(a) * 3900);
      S.add(cloud);
    }
    /* green hills + grass + checker apron */
    const cliffCols=["#4338CA","#3730A3","#5B21B6","#312E81"];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.18, rad = 3300 + (i % 3) * 420, hh = 520 + (i % 4) * 190;
      const cx = Math.cos(a) * rad, cz = Math.sin(a) * rad;
      /* layered cliff: 3 stacked tapered rock shelves + flat snow cap (no pyramid) */
      for (let layer = 0; layer < 4; layer++) {
        const rB = (680 + (i % 3) * 170) * (1 - layer * 0.17);
        const lh = hh * (layer === 3 ? 0.22 : 0.3);
        const shelf = new THREE.Mesh(new THREE.DodecahedronGeometry(rB * 0.42, 0), this.mat(cliffCols[(i + layer) % 4], 1)); shelf.scale.set(1.45 + (layer % 2) * 0.35, lh / (rB * 0.42) * 1.05, 0.95 - (layer % 2) * 0.08);
        shelf.rotation.set(0, a * 2.3 + layer * 0.55, (i%3-1)*0.05);
        shelf.position.set(cx + Math.sin(i * 2.1 + layer) * 110, -40 + hh * (layer * 0.26) + lh / 2, cz + Math.cos(i * 1.7 + layer) * 46); shelf.visible = false; S.add(shelf);
      }
      const snowCap = new THREE.Mesh(new THREE.SphereGeometry(360 + (i % 3) * 70, 14, 10), this.mat("#F5F7FF", 1));
      snowCap.rotation.y = a * 2.3 + 0.7; snowCap.scale.set(1.3, 0.4, 0.85);
      snowCap.position.set(cx, hh - 95, cz); snowCap.visible = false; S.add(snowCap);
    }
    /* in-arena purple cliff platforms with snow tops (depth, open centre) */
    for (const [cx, cz, sc, ry] of [[-1980,-1980,0.95,.5],[1980,-1980,0.85,-.4],[-1980,1980,0.85,-.6],[1980,1980,0.95,.45],[0,-2150,1.05,.1],[0,2150,1.0,-.2],[-2150,0,0.9,.3],[2150,0,0.9,-.3]] /* v34 cliffs arena ke bahar — camera ke saamne purple wedge nahi */ as const) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(300, 0), this.mat("#5B21B6", 0.95));
      rock.scale.set(1.45 * sc, 0.52 * sc, 1.05 * sc); rock.rotation.y = ry; rock.position.set(cx, 80 * sc, cz);
      rock.castShadow = true; rock.receiveShadow = true; rock.visible = false; S.add(rock);
      const capTop = new THREE.Mesh(new THREE.SphereGeometry(300, 16, 12), this.mat("#F2F5FF", 0.95));
      capTop.scale.set(1.35 * sc, 0.3 * sc, 0.98 * sc); capTop.rotation.y = ry; capTop.position.set(cx, 205 * sc, cz); capTop.visible = false; S.add(capTop);
    }
    const grass = new THREE.Mesh(new THREE.CircleGeometry(4600, 44), this.mat("#0FB5E8", 0.35)); /* chaaron taraf neela paani */
    grass.rotation.x = -Math.PI / 2; grass.position.y = -6; grass.receiveShadow = true; S.add(grass);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(WORLD + 260, WORLD + 260),
      new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.95 }));
    apron.rotation.x = -Math.PI / 2; apron.position.y = -2; apron.receiveShadow = true; S.add(apron);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD),
      new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.75, metalness: 0.02 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    /* colourful quadrant pads + spawn pads + centre ring (Smash-style arena feel) */
    const padCols = ["#FF5A5A", "#FFC400", "#37C978", "#4D96FF"];
    [[-450, -450], [450, -450], [-450, 450], [450, 450]].forEach(([px, pz], i) => {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(318, 36),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(padCols[i]), transparent: true, opacity: 0.16, depthWrite: false }));
      pad.rotation.x = -Math.PI / 2; pad.position.set(px, 1.6, pz); pad.visible=false; S.add(pad);
      const edge = new THREE.Mesh(new THREE.RingGeometry(302, 318, 36),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(padCols[i]), transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      edge.rotation.x = -Math.PI / 2; edge.position.set(px, 1.8, pz); edge.visible=false; S.add(edge);
    });
    for (let i = 0; i < TOTAL; i++) {
      const a = (i / TOTAL) * Math.PI * 2 - Math.PI / 2;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(74, 26),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(KART_COLORS[i]), transparent: true, opacity: 0.5, depthWrite: false }));
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(Math.cos(a) * 640, 1.9, Math.sin(a) * 640); pad.visible=false; S.add(pad);
      const ringPad = new THREE.Mesh(new THREE.RingGeometry(74, 84, 26),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      ringPad.rotation.x = -Math.PI / 2;
      ringPad.position.set(Math.cos(a) * 640, 2.1, Math.sin(a) * 640); ringPad.visible=false; S.add(ringPad);
    }
    const centreRing = new THREE.Mesh(new THREE.RingGeometry(238, 292, 44),
      new THREE.MeshStandardMaterial({ map: stripeTexture("#ffffff", "#26303F"), roughness: 0.7 }));
    (centreRing.material as THREE.MeshStandardMaterial).map!.repeat.set(22, 1);
    centreRing.rotation.x = -Math.PI / 2; centreRing.position.y = 2.2;
    centreRing.visible = false; S.add(centreRing);
    /* rainbow rotating centre platform + hammer */
    const lavaMat = new THREE.MeshStandardMaterial({ map: platformTexture(), roughness: 0.4, emissive: 0x312e81, emissiveIntensity: 0.12 });
    const platform = new THREE.Mesh(new THREE.BoxGeometry(150, 8, 104),
      [this.mat("#7F1D1D", 0.6), this.mat("#7F1D1D", 0.6), lavaMat, this.mat("#7F1D1D", 0.6), this.mat("#7F1D1D", 0.6), this.mat("#7F1D1D", 0.6)]);
    platform.scale.set(2.6, 1, 1.4); platform.position.set(0, 4, -560);
    /* red-white chevron kerb frame around lava */
    const kerbTex = stripeTexture("#ffffff", "#E8322A"); kerbTex.repeat.set(10, 1);
    const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.6 });
    for (const sd of [-1, 1]) {
      const k1 = new THREE.Mesh(new THREE.BoxGeometry(238, 9, 26), kerbMat);
      k1.scale.x = 2.4; k1.position.set(0, 5, -560 + sd * 96); k1.receiveShadow = true; S.add(k1);
      const k2 = new THREE.Mesh(new THREE.BoxGeometry(26, 9, 138), kerbMat);
      k2.scale.z = 1.5; k2.position.set(sd * 268, 5, -560); k2.receiveShadow = true; S.add(k2);
    } platform.receiveShadow = true; S.add(platform);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(30, 42, 152, 14), this.mat("#4D96FF", 0.45));
    pillar.visible = false; S.add(pillar);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(36, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0x8a5a00, roughness: 0.3 }));
    cap.visible = false; S.add(cap);
    const arm = this.box(305, 15, 15, "#FF4D8D", 152, 0, 0);
    const head = this.box(60, 74, 60, "#FFC400", 305, -26, 0);
    const headStripe = this.box(62, 17, 62, "#FF3355", 305, -26, 0);
    this.hammer.add(arm, head, headStripe);
    this.hammer.visible = false; this.hammer.position.y = 120; S.add(this.hammer);
    /* ice patches */
    for (const [px, pz] of [[-430, -430], [430, 430]]) {
      const patch = new THREE.Mesh(new THREE.CircleGeometry(172, 30),
        new THREE.MeshStandardMaterial({ color: 0xbfeaff, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.94 }));
      patch.visible=false; S.add(patch);
      const sheen = new THREE.Mesh(new THREE.RingGeometry(150, 170, 30),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
      sheen.visible=false; S.add(sheen);
    }
    /* red/white striped walls + bunting + corner towers with flags */
    const wallCols = ["#4C1D95", "#5B21B6", "#4C1D95", "#5B21B6"];
    const buntTex = buntingTexture();
    for (let i = 0; i < 4; i++) {
      const horiz = i < 2, sgn = i % 2 ? 1 : -1;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(horiz ? WORLD + 96 : 56, 28, horiz ? 56 : WORLD + 96), this.mat(wallCols[i], 0.55));
      wall.position.set(horiz ? 0 : sgn * (HALF + 28), 14, horiz ? sgn * (HALF + 28) : 0);
      wall.castShadow = true; wall.receiveShadow = true; S.add(wall);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(horiz ? WORLD + 96 : 54, 10, horiz ? 54 : WORLD + 96), this.mat("#ffffff", 0.45));
      rail.position.set(wall.position.x, 32, wall.position.z); S.add(rail);
      const bunt = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, 92),
        new THREE.MeshBasicMaterial({ map: buntTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      bunt.position.set(horiz ? 0 : sgn * (HALF + 36), 150, horiz ? sgn * (HALF + 36) : 0);
      if (!horiz) bunt.rotation.y = Math.PI / 2;
      bunt.visible = false; S.add(bunt);
    }
    const towerCols = ["#FF5A5A", "#FFC400", "#37C978", "#4D96FF"];
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([cx, cz], i) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(54, 68, 250, 12), this.mat(towerCols[i], 0.55));
      tower.position.set(cx * (HALF + 46), 125, cz * (HALF + 46)); tower.visible=false; S.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(76, 82, 12), this.mat("#ffffff", 0.5));
      roof.position.set(cx * (HALF + 46), 291, cz * (HALF + 46)); roof.visible=false; S.add(roof);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 92, 8), this.mat("#ffffff", 0.4));
      pole.visible=false; S.add(pole);
      const flag = this.box(58, 34, 4, towerCols[(i + 1) % 4], cx * (HALF + 46) + 30, 398, cz * (HALF + 46), 0.6);
      flag.visible=false; S.add(flag);
    });
    /* colourful obstacles */
    const crateTex = stripeTexture("#E8A85C", "#C97F35");
    const barrierTex = stripeTexture("#FF7A1A", "#ffffff");
    const blockCols = ["#4D96FF", "#FF4D8D", "#37C978", "#FFC400"];
    OBSTACLES.forEach((o, oi) => {
      const g = new THREE.Group(); g.position.set(o.x, 0, o.z); 
      if (o.kind === "block") {
        g.rotation.y = (oi % 2 ? -1 : 1) * 0.42;
        g.add(this.box(270, 48, 150, "#5B21B6", 0, 24, 0, 0.95));
        g.add(this.box(280, 14, 160, "#EEF2FF", 0, 54, 0, 0.95));
        g.add(this.box(262, 26, 132, "#7C3AED", 0, 52, 0, 0.95));
        for (const sd of [-1, 1]) { const end = this.box(110, 70, 190, "#4C1D95", sd * 205, 32, 0, 0.95); end.rotation.z = sd * -0.42; g.add(end); }
        const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textTexture("★", "#ffffff"), transparent: true, depthWrite: false }));
        star.visible=false; g.add(star);
      } else if (o.kind === "crate") {
        const crate = new THREE.Mesh(new THREE.BoxGeometry(126, 126, 126),
          new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8 }));
        crate.position.y = 63; crate.castShadow = true; crate.receiveShadow = true; g.add(crate);
        g.add(this.box(138, 15, 138, "#A96A2B", 0, 133, 0, 0.8));
        g.add(this.box(132, 16, 132, "#FFC400", 0, 63, 0, 0.6));
      } else if (o.kind === "tires") {
        const tireCols = ["#26303F", "#FF3355", "#26303F"];
        for (let i = 0; i < 3; i++) {
          const tire = new THREE.Mesh(new THREE.TorusGeometry(38, 17, 10, 22), this.mat(tireCols[i], 0.85));
          tire.rotation.x = Math.PI / 2; tire.position.y = 18 + i * 32;
          tire.castShadow = true; tire.receiveShadow = true; g.add(tire);
        }
        const top = new THREE.Mesh(new THREE.TorusGeometry(38, 7, 8, 22), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        top.rotation.x = Math.PI / 2; top.position.y = 98; g.add(top);
      } else {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(230, 62, 84),
          new THREE.MeshStandardMaterial({ map: barrierTex, roughness: 0.6 }));
        bar.position.y = 46; bar.castShadow = true; bar.receiveShadow = true;
        bar.rotation.y = Math.atan2(o.x, o.z); g.add(bar);
        g.add(this.box(22, 30, 62, "#4D96FF", -56, 15, 0));
        g.add(this.box(22, 30, 62, "#4D96FF", 56, 15, 0));
      }
      S.add(g);
    });
    /* v38 FINAL exact real map: hare checker island baingani deewar ke saath,
       peela/neela L barrier, side baingani pad — ref-hq-01 jaisa layout. */
    this.mazeWallMat = new THREE.MeshStandardMaterial({ color: 0x8b00e8, roughness: 0.5 });
    this.mazeCapMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    this.mazeTrimMat = new THREE.MeshStandardMaterial({ color: 0xa020f0, roughness: 0.5 });
    const greenMat = new THREE.MeshStandardMaterial({ map: greenCheckerTexture(), roughness: 0.85 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.5 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x2456e8, roughness: 0.5 });
    MAZE_WALLS.forEach(([wx, wz, ww, wd], wi) => {
      const g = new THREE.Group(); g.position.set(wx, 0, wz);
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(ww + 44, 12, wd + 44), kerbMat);
      kerb.position.y = 5; kerb.receiveShadow = true; g.add(kerb);
      if (wi < 3) { /* hara island: baingani deewar + hara checker upar */
        const wall = new THREE.Mesh(new THREE.BoxGeometry(ww + 34, 58, wd + 34), this.mazeWallMat);
        wall.position.y = 32; wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
        const top = new THREE.Mesh(new THREE.BoxGeometry(ww, 16, wd),
          [this.mazeWallMat, this.mazeWallMat, greenMat, this.mazeWallMat, this.mazeWallMat, this.mazeWallMat]);
        top.position.y = 66; top.castShadow = true; top.receiveShadow = true; g.add(top);
      } else if (wi < 7) { /* peela / neela L barrier */
        const mat = wi < 5 ? yellowMat : blueMat;
        const wall = new THREE.Mesh(new THREE.BoxGeometry(ww, 72, wd), mat);
        wall.position.y = 40; wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(ww + 6, 14, wd + 6), mat);
        cap.position.y = 82; cap.castShadow = true; g.add(cap);
      } else { /* side baingani pad */
        const wall = new THREE.Mesh(new THREE.BoxGeometry(ww + 30, 52, wd + 30), this.mazeTrimMat);
        wall.position.y = 29; wall.castShadow = true; wall.receiveShadow = true; g.add(wall);
        const top = new THREE.Mesh(new THREE.BoxGeometry(ww, 14, wd), this.mazeWallMat);
        top.position.y = 60; top.receiveShadow = true; g.add(top);
      }
      S.add(g);
    });
    /* kone wale rangin pad (reference jaise): laal/hara upar, peela/neela neeche */
    for (const [px, pz, col] of [[-1350, -1400, "#FF3B30"], [1350, -1400, "#37C978"], [-1400, 1250, "#FFD400"], [1400, 1250, "#2456E8"]] as const) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(330, 34, 240), this.mat(col, 0.55));
      pad.position.set(px, 17, pz); pad.castShadow = true; pad.receiveShadow = true; S.add(pad);
      const rim = new THREE.Mesh(new THREE.BoxGeometry(356, 10, 266), kerbMat);
      rim.position.set(px, 5, pz); rim.receiveShadow = true; S.add(rim);
    }
    /* ramps */
    const rampTex = stripeTexture("#C7C9F2", "#EEF2FF");
    for (const r of RAMPS) {
      const g = new THREE.Group(); g.position.set(r.x, 0, r.z);
      g.rotation.y = Math.atan2(Math.cos(r.angle), Math.sin(r.angle));
      const slab = new THREE.Mesh(new THREE.BoxGeometry(86, 9, 112),
        new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.55 }));
      slab.position.set(0, 23, 0); slab.rotation.x = -0.30;
      slab.castShadow = true; slab.receiveShadow = true; g.add(slab);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(120, 10, 13), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      lip.position.set(0, 48, 78); g.add(lip);
      S.add(g);
    }
    /* bridge with ramps (drive over the top) */
    {
      const deck = this.box(640, 18, 156, "#5B21B6", 0, 81, -520, 0.5); deck.name = "bridge"; S.add(deck);
      const deckTop = new THREE.Mesh(new THREE.BoxGeometry(640, 6, 156),
        new THREE.MeshStandardMaterial({ map: stripeTexture("#8FB7D9", "#A8CBE8"), roughness: 0.7 }));
      deckTop.position.set(0, 92, -520); deckTop.name = "bridge"; S.add(deckTop);
      for (const sd of [-1, 1]) {
        const rail = this.box(640, 22, 12, "#EEF2FF", 0, 106, -520 + sd * 72, 0.5); rail.name = "bridge"; S.add(rail);
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(196, 14, 156),
          new THREE.MeshStandardMaterial({ map: stripeTexture("#C7C9F2", "#EEF2FF"), roughness: 0.55 }));
        ramp.position.set(sd * 392, 42, -520); ramp.rotation.z = sd * -0.47; ramp.name = "bridge";
        ramp.castShadow = true; ramp.receiveShadow = true; S.add(ramp);
        for (const px of [-280, 280]) { const pil = this.box(34, 82, 34, "#FFC400", px, 41, -520 + sd * 58, 0.6); pil.name = "bridge"; S.add(pil); }
      }
      for (let i = 0; i < 5; i++) {
        const chev = this.box(46, 4, 14, "#ffffff", -240 + i * 120, 97, -538, 0.5);
        chev.rotation.y = 0.65; chev.name = "bridge"; S.add(chev);
        const chev2 = this.box(46, 4, 14, "#ffffff", -240 + i * 120, 97, -502, 0.5);
        chev2.rotation.y = -0.65; chev2.name = "bridge"; S.add(chev2);
      }
    }
    /* portals */
    PORTALS.forEach((p, i) => {
      const col = i === 0 ? 0x8b5cf6 : 0x00b7eb;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(62, 11, 12, 32),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.16, roughness: 0.3 }));
      ring.position.set(p.x, 70, p.z); ring.rotation.y = Math.PI / 2; ring.visible=false; S.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(55, 28),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      disc.position.copy(ring.position); disc.rotation.y = Math.PI / 2; disc.visible=false; S.add(disc);
      this.portalDiscs.push(disc);
      
    });
    /* trees + balloons outside the walls */
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      const r = 1420 + (i % 3) * 230;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(15, 20, 95, 8), this.mat("#8A5A2B", 0.9));
      trunk.visible=false; S.add(trunk);
      const top = new THREE.Mesh(new THREE.SphereGeometry(82 + (i % 3) * 16, 12, 10), this.mat(i % 2 ? "#2FA84F" : "#57C84B", 0.9));
      top.visible=false; S.add(top);
    }
    const balloonCols = ["#FF3355", "#FFC400", "#4D96FF", "#FF4D8D", "#37C978", "#8B5CF6"];
    balloonCols.forEach((col, i) => {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      const b = new THREE.Mesh(new THREE.SphereGeometry(66, 16, 14), this.mat(col, 0.35));
      b.scale.y = 1.18;
      b.visible=false; S.add(b);
      
    });
    S.traverse((o)=>{ if(o.name==="bridge") o.visible=false; });
    /* v30 desert/candy themes: tint + corner props, toggled by setMap */
    this.themeTint = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0, depthWrite: false }));
    this.themeTint.rotation.x = -Math.PI / 2; this.themeTint.position.y = 1.1; this.themeTint.renderOrder = 1; S.add(this.themeTint);
    const desert = new THREE.Group(); const candy = new THREE.Group();
    for (const [cx, cz] of [[-1180,-1180],[1180,-1180],[-1180,1180],[1180,1180]] as const) {
      for (let i = 0; i < 3; i++) { const crate = this.box(120 - i * 22, 92, 120 - i * 22, i % 2 ? "#C97F35" : "#E8A85C", cx + (i - 1) * 46, 46 + i * 88, cz, 0.85); crate.rotation.y = i * 0.4; desert.add(crate); }
      const cont = this.box(330, 120, 130, "#6D28D9", cx * 0.82, 60, cz * 1.04, 0.6); cont.rotation.y = cx > 0 ? 0.5 : -0.5; desert.add(cont);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(16, 22, 150, 10), this.mat("#ffffff", 0.5)); trunk.position.set(cx, 75, cz); candy.add(trunk);
      const top = new THREE.Mesh(new THREE.SphereGeometry(105, 18, 14), this.mat("#EC4899", 0.45)); top.position.set(cx, 205, cz); top.scale.y = 0.82; candy.add(top);
      const top2 = new THREE.Mesh(new THREE.SphereGeometry(64, 16, 12), this.mat("#F472B6", 0.45)); top2.position.set(cx + 78, 160, cz + 30); candy.add(top2);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.31, rr = 1360 + (i % 2) * 180;
      const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(13, 16, 230, 10), this.mat("#ffffff", 0.5)); pole.position.set(lx, 115, lz); candy.add(pole);
      const lolli = new THREE.Mesh(new THREE.SphereGeometry(92, 18, 14), this.mat(i % 2 ? "#EC4899" : "#A855F7", 0.4)); lolli.scale.set(1, 1, 0.42); lolli.position.set(lx, 285, lz); lolli.rotation.y = -a; candy.add(lolli);
      const swirl = new THREE.Mesh(new THREE.TorusGeometry(52, 13, 10, 24), this.mat("#FDE68A", 0.4)); swirl.position.set(lx, 285, lz); swirl.rotation.y = -a + Math.PI / 2; candy.add(swirl);
    }
    for (const [cx, cz] of [[-820, -820], [820, 820], [-820, 820], [820, -820]] as const) {
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(210, 240, 34, 24), this.mat("#F472B6", 0.5)); plat.position.set(cx, 17, cz); candy.add(plat);
      const platTop = new THREE.Mesh(new THREE.CylinderGeometry(196, 196, 10, 24), this.mat("#FBCFE8", 0.5)); platTop.position.set(cx, 38, cz); candy.add(platTop);
    }
    desert.visible = false; candy.visible = false; S.add(desert); S.add(candy);
    this.themeGroups = { desert, candy };
    return platform;
  }
  buildKart(color: string, idx = 0): KartMesh {
    const group = new THREE.Group();
    group.scale.setScalar(0.94);
    const body = new THREE.Group(); group.add(body);
    const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.32, metalness: 0.08 });
    const paintDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.72), roughness: 0.4, metalness: 0.08 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.25 });
    const glowMat = new THREE.MeshBasicMaterial({ map: this.glowTex, color: new THREE.Color(color), transparent: true, opacity: 0.02, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(84, 84), glowMat);
    glow.rotation.x = -Math.PI / 2; glow.position.y = 3; glow.visible = false; group.add(glow);
    const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(52, 22),
      new THREE.MeshBasicMaterial({ color: 0x1a3a5c, transparent: true, opacity: 0.28, depthWrite: false }));
    shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.position.y = 2; shadowBlob.scale.set(1, 1.35, 1); group.add(shadowBlob);
    const pbox = (w: number, h: number, d: number, x: number, y: number, z: number, dark = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark ? paintDark : paint);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
    };
    /* chunky cartoon chassis */
    const chassis = new THREE.Mesh(new THREE.CapsuleGeometry(27, 34, 6, 16), paint);
    chassis.rotation.x = Math.PI / 2; chassis.scale.set(1.05, 1, 0.42); chassis.position.set(0, 20, 2);
    chassis.castShadow = true; body.add(chassis);
    const floorPan = new THREE.Mesh(new THREE.CapsuleGeometry(24, 40, 6, 14), paintDark);
    floorPan.rotation.x = Math.PI / 2; floorPan.scale.set(1.1, 1, 0.3); floorPan.position.set(0, 12, -2); body.add(floorPan);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(27, 20, 16), paint);
    nose.scale.set(0.82, 0.42, 1.62); nose.position.set(0, 16, 50); nose.castShadow = true; body.add(nose);
    const noseStripe = new THREE.Mesh(new THREE.SphereGeometry(24, 18, 14), this.mat("#ffffff",0.32)); noseStripe.scale.set(0.38,0.26,1.7); noseStripe.position.set(0,23,48); body.add(noseStripe);
    for (const sd of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(13, 30, 4, 10), paintDark);
      pod.rotation.x = Math.PI / 2; pod.position.set(sd * 32, 18, -4); pod.castShadow = true; body.add(pod);
      const light = new THREE.Mesh(new THREE.SphereGeometry(6.5, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff6bf }));
      light.position.set(sd * 17, 20, 66); body.add(light);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 52, 12), this.mat("#F8FAFC", 0.3, 0.3));
      pipe.rotation.x = 0.62; pipe.position.set(sd * 40, 54, -54); pipe.castShadow = true; body.add(pipe);
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 11, 34, 16), paintDark);
      tip.rotation.x = 0.62; tip.position.set(sd * 44, 80, -68); tip.castShadow = true; body.add(tip);
      const tipHole = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 5, 14), new THREE.MeshBasicMaterial({ color: 0x26303F }));
      tipHole.rotation.x = 0.62; tipHole.position.set(sd * 44, 88, -76); body.add(tipHole);
    }
    const flames: THREE.Mesh[] = [];
    for (const sd of [-1, 1]) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(4.6, 19, 10),
        new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.rotation.x = -Math.PI / 2; flame.position.set(sd * 19, 24, -62); flame.visible = false;
      body.add(flame); flames.push(flame);
    }
    /* seat + spoiler + number plate */
    const seatBack = new THREE.Mesh(new THREE.CapsuleGeometry(17, 18, 6, 14), paintDark);
    seatBack.scale.set(0.9, 0.55, 0.36); seatBack.position.set(0, 32, -40);
    const seatTrim = new THREE.Mesh(new THREE.CapsuleGeometry(22, 6, 4, 12), paint);
    seatTrim.scale.set(0.85, 0.8, 0.36); seatTrim.position.set(0, 50, -44); body.add(seatTrim); seatBack.rotation.x = -0.18; body.add(seatBack);
    const seatBase = new THREE.Mesh(new THREE.CapsuleGeometry(18, 12, 6, 12), this.mat("#26303F", 0.65));
    seatBase.rotation.x = Math.PI / 2; seatBase.scale.set(1, 1, 0.4); seatBase.position.set(0, 28, -12); body.add(seatBase);
    const bumper = new THREE.Mesh(new THREE.CapsuleGeometry(9, 38, 6, 12), paintDark);
    bumper.rotation.z = Math.PI / 2; bumper.position.set(0, 20, -46); body.add(bumper);
    for (const sd of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.CapsuleGeometry(11, 30, 4, 12), this.mat("#F8FAFC", 0.35));
      panel.rotation.x = Math.PI / 2; panel.scale.set(0.55, 1, 0.8); panel.position.set(sd * 31, 27, -2); body.add(panel);
      const stripe = new THREE.Mesh(new THREE.CapsuleGeometry(3.6, 40, 4, 10), this.mat("#26303F", 0.45)); stripe.rotation.x = Math.PI / 2; stripe.position.set(sd * 37, 27, -2); body.add(stripe);
      const exhHole = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 4, 12), new THREE.MeshBasicMaterial({ color: 0x111827 }));
      exhHole.rotation.x = Math.PI / 2; exhHole.position.set(sd * 15, 18, -59); body.add(exhHole);
    }
    const rearPlate = new THREE.Mesh(new THREE.CapsuleGeometry(9, 30, 4, 12), paint); rearPlate.rotation.z = Math.PI / 2; rearPlate.position.set(0, 30, -47); body.add(rearPlate);
    const rearPanel = new THREE.Mesh(new THREE.SphereGeometry(30, 20, 16), paint); rearPanel.scale.set(1.12, 0.62, 0.5); rearPanel.position.set(0, 26, -42); rearPanel.castShadow = true; body.add(rearPanel);
    const rearStripe = new THREE.Mesh(new THREE.CapsuleGeometry(4, 34, 4, 10), this.mat("#ffffff", 0.35)); rearStripe.rotation.z = Math.PI / 2; rearStripe.position.set(0, 34, -55); body.add(rearStripe);
    for (const sd of [-1, 1]) { const tail = new THREE.Mesh(new THREE.SphereGeometry(6.5, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff3355 })); tail.scale.set(1.25, 0.75, 0.55); tail.position.set(sd * 22, 24, -56); body.add(tail); }
    for (const sd of [-1, 1]) {
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.5, 24, 10), this.mat("#F8FAFC", 0.3, 0.35));
      cannon.rotation.x = Math.PI / 2; cannon.position.set(sd * 36, 28, 6); cannon.castShadow = true; body.add(cannon);
      const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 9, 12), this.mat("#26303F", 0.35, 0.5));
      muzzle.rotation.x = Math.PI / 2; muzzle.position.set(sd * 36, 28, 22); muzzle.scale.setScalar(.65);
      const cannonHole = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 4, 12), new THREE.MeshBasicMaterial({ color: 0x111827 }));
      cannonHole.rotation.x = Math.PI / 2; cannonHole.position.set(sd * 36, 28, 27); cannonHole.scale.setScalar(.65); body.add(cannonHole); muzzle.name = "driver"; body.add(muzzle);
      const mount = new THREE.Mesh(new THREE.SphereGeometry(10, 12, 10), paint);
      mount.position.set(sd * 33, 30, -8); body.add(mount);
    }
    /* driver character v36: har driver alag rang/roop/shakal — peeche se bhi pehchan */
    const DRIVERS = [
      { head:"#8B7CF0", face:"#F6C6E8", earIn:"#FFC7D6", suit:"#2563EB", suitD:"#1D4ED8", hand:"#D9CCF7", eye:"#1C2430", cheek:"#FF9DB0", ear:"round", acc:"tuft", eyeS:1.0, headS:1.1 },
      { head:"#F97316", face:"#FFE8C7", earIn:"#7C2D12", suit:"#DC2626", suitD:"#991B1B", hand:"#FFD9B3", eye:"#92400E", cheek:"#FB923C", ear:"pointy", acc:"mohawk", eyeS:0.82, headS:1.0 },
      { head:"#06B6D4", face:"#E0FAFF", earIn:"#164E63", suit:"#0F766E", suitD:"#134E4A", hand:"#A5F3FC", eye:"#0369A1", cheek:"#67E8F9", ear:"square", acc:"antenna", eyeS:1.12, headS:1.02 },
      { head:"#FACC15", face:"#FFF7CC", earIn:"#F59E0B", suit:"#16A34A", suitD:"#166534", hand:"#FEF08A", eye:"#15803D", cheek:"#FDBA74", ear:"long", acc:"cap", eyeS:0.92, headS:0.96 },
      { head:"#EC4899", face:"#FFE4F1", earIn:"#FBCFE8", suit:"#9333EA", suitD:"#6B21A8", hand:"#FBCFE8", eye:"#7E22CE", cheek:"#F472B6", ear:"round", acc:"bow", eyeS:1.18, headS:1.06 },
      { head:"#34D399", face:"#D1FAE5", earIn:"#065F46", suit:"#111827", suitD:"#000000", hand:"#A7F3D0", eye:"#065F46", cheek:"#6EE7B7", ear:"fin", acc:"phones", eyeS:0.88, headS:1.0 },
    ];
    const D = DRIVERS[idx % DRIVERS.length];
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(13, 14, 4, 14), this.mat(D.suit, 0.45));
    torso.position.set(0, 54, -11); torso.castShadow = true; torso.name = "driver"; body.add(torso);
    const belly = new THREE.Mesh(new THREE.CapsuleGeometry(10, 10, 4, 12), this.mat("#ffffff", 0.5)); belly.scale.set(1, 1, 0.45); belly.position.set(0, 50, 1); belly.name = "driver"; body.add(belly);
    const head = new THREE.Mesh(new THREE.SphereGeometry(34, 24, 20), new THREE.MeshStandardMaterial({ color: new THREE.Color(D.head), roughness: 0.5, emissive: new THREE.Color(D.head), emissiveIntensity: 0.12 }));
    head.scale.set(D.headS,0.98,0.94); head.position.set(0, 94, -4); head.castShadow = true; head.name = "driver"; body.add(head);
    for (const sd of [-1, 1]) {
      let ear: THREE.Mesh;
      if (D.ear === "pointy") { ear = new THREE.Mesh(new THREE.ConeGeometry(13, 34, 12), this.mat(D.head, 0.5)); ear.position.set(sd * 26, 128, -6); ear.rotation.z = sd * -0.28; }
      else if (D.ear === "long") { ear = new THREE.Mesh(new THREE.CapsuleGeometry(8, 30, 4, 10), this.mat(D.head, 0.5)); ear.position.set(sd * 22, 132, -6); ear.rotation.z = sd * -0.18; }
      else if (D.ear === "square") { ear = new THREE.Mesh(new THREE.BoxGeometry(10, 26, 20), this.mat(D.head, 0.45)); ear.position.set(sd * 38, 104, -6); }
      else if (D.ear === "fin") { ear = new THREE.Mesh(new THREE.ConeGeometry(11, 30, 4), this.mat(D.head, 0.5)); ear.scale.set(0.4, 1, 1); ear.position.set(sd * 38, 106, -6); ear.rotation.z = sd * -0.5; }
      else { ear = new THREE.Mesh(new THREE.SphereGeometry(19, 16, 12), this.mat(D.head, 0.55)); ear.scale.set(0.45,1,1); ear.position.set(sd * 39, 102, -6); }
      ear.castShadow = true; ear.name = "driver"; body.add(ear);
      const earIn = new THREE.Mesh(new THREE.SphereGeometry(10, 12, 10), this.mat(D.earIn, 0.6));
      earIn.scale.set(0.3,1,1); earIn.position.set(sd * (D.ear === "pointy" || D.ear === "long" ? 25 : 44), D.ear === "pointy" || D.ear === "long" ? 124 : 102, -2); earIn.name = "driver"; body.add(earIn);
      const eyeW = new THREE.Mesh(new THREE.SphereGeometry(16.5 * D.eyeS, 18, 14), new THREE.MeshBasicMaterial({ color: 0xffffff })); eyeW.scale.set(0.88,1.18,0.6); eyeW.position.set(sd*13,104,26); eyeW.name = "driver"; body.add(eyeW);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(6.4 * D.eyeS, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(D.eye) }));
      eye.scale.set(1,1.25,0.6); eye.position.set(sd * 13, 104, 35); eye.name = "driver"; body.add(eye);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(4.6, 10, 8), this.mat(D.cheek, 0.6));
      cheek.scale.set(1, 0.7, 0.45); cheek.position.set(sd * 20, 82, 18); cheek.name = "driver"; body.add(cheek);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(5.6, 30, 4, 12), this.mat(D.suit, 0.55));
      arm.position.set(sd * 34, 54, 2); arm.rotation.set(1.25, 0, sd * 0.72); arm.castShadow = true; arm.name = "driver"; body.add(arm);
      const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(7, 10, 4, 12), this.mat(D.suitD, 0.5));
      sleeve.position.set(sd * 35, 58, -6); sleeve.rotation.set(1.25, 0, sd * 0.72); sleeve.name = "driver"; body.add(sleeve);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(8, 12, 10), this.mat(D.hand, 0.55)); hand.position.set(sd * 12, 50, 17); hand.name = "driver"; body.add(hand);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(6.5, 24, 4, 12), this.mat(D.suitD, 0.65));
      leg.rotation.x = Math.PI / 2 - 0.12; leg.position.set(sd * 13, 30, 12); leg.name = "driver"; body.add(leg);
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(6, 10, 4, 12), this.mat("#ffffff", 0.45));
      shoe.rotation.x = Math.PI / 2; shoe.scale.set(1, 1, 0.75); shoe.position.set(sd * 13, 27, 31); shoe.name = "driver"; body.add(shoe);
    }
    /* smart accessory — peeche se saaf dikhta hai */
    if (D.acc === "tuft") { for (let i = -1; i <= 1; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(6, 18, 8), this.mat("#6D28D9", 0.5)); t.position.set(i * 9, 130, -6); t.rotation.z = i * -0.35; t.name = "driver"; body.add(t); } }
    else if (D.acc === "mohawk") { for (let i = 0; i < 5; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(7, 24 - Math.abs(i - 2) * 3, 8), this.mat("#DC2626", 0.45)); t.position.set(0, 126, -20 + i * 9); t.rotation.x = -0.15; t.name = "driver"; body.add(t); } }
    else if (D.acc === "antenna") { const rod = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 30, 8), this.mat("#164E63", 0.4)); rod.position.set(0, 136, -6); rod.name = "driver"; body.add(rod); const ball = new THREE.Mesh(new THREE.SphereGeometry(9, 14, 12), new THREE.MeshBasicMaterial({ color: 0xFDE047 })); ball.position.set(0, 154, -6); ball.name = "driver"; body.add(ball); }
    else if (D.acc === "cap") { const cap = new THREE.Mesh(new THREE.SphereGeometry(30, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), this.mat("#16A34A", 0.4)); cap.position.set(0, 102, -6); cap.scale.set(1.05, 0.8, 1); cap.name = "driver"; body.add(cap); const brim = new THREE.Mesh(new THREE.CapsuleGeometry(7, 26, 4, 10), this.mat("#166534", 0.45)); brim.scale.set(1.4, 0.35, 1); brim.position.set(0, 108, -40); brim.name = "driver"; body.add(brim); }
    else if (D.acc === "bow") { for (const sd of [-1, 1]) { const loop = new THREE.Mesh(new THREE.SphereGeometry(13, 14, 10), this.mat("#FDE047", 0.4)); loop.scale.set(1.25, 0.75, 0.5); loop.position.set(18 + sd * 13, 126, -4); loop.rotation.z = sd * 0.5; loop.name = "driver"; body.add(loop); } const knot = new THREE.Mesh(new THREE.SphereGeometry(7, 12, 10), this.mat("#F59E0B", 0.4)); knot.position.set(18, 126, -2); knot.name = "driver"; body.add(knot); }
    else if (D.acc === "phones") { const band = new THREE.Mesh(new THREE.TorusGeometry(36, 4.5, 8, 24, Math.PI), this.mat("#111827", 0.4)); band.position.set(0, 100, -6); band.name = "driver"; body.add(band); for (const sd of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 9, 16), this.mat("#FACC15", 0.4)); cup.rotation.z = Math.PI / 2; cup.position.set(sd * 38, 100, -6); cup.name = "driver"; body.add(cup); } }
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(12.5,16,12), this.mat(D.face,0.55)); muzzle.scale.set(1.15,.78,.75); muzzle.position.set(0,77,21); muzzle.name = "driver"; body.add(muzzle);
    const facePlate = new THREE.Mesh(new THREE.SphereGeometry(27, 20, 16), this.mat(D.face, 0.55)); facePlate.scale.set(0.88,0.84,0.5); facePlate.position.set(0,92,12); facePlate.name = "driver"; body.add(facePlate);
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(13, 16, 12), this.mat("#4C1D95", 0.6)); mouth.scale.set(1.25,0.62,0.45); mouth.position.set(0,73,27); mouth.name = "driver"; body.add(mouth);
    const teeth = this.box(20, 6, 3, "#ffffff", 0, 76, 32, 0.4); teeth.name = "driver"; body.add(teeth);
    const noseD = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), this.mat(D.suitD, 0.5));
    noseD.position.set(0, 83, 31); noseD.name = "driver"; body.add(noseD);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(7.5, 1.8, 6, 16, Math.PI), new THREE.MeshBasicMaterial({ color: 0x6d28d9 }));
    smile.position.set(0, 72, 31); smile.rotation.z = Math.PI; smile.name = "driver"; body.add(smile);
    const wheelT = new THREE.Mesh(new THREE.TorusGeometry(13, 3.4, 8, 20), this.mat("#26303F", 0.45));
    wheelT.position.set(0, 49, 15); wheelT.rotation.x = -0.5; wheelT.name = "driver"; body.add(wheelT);
    const hubC = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 8), paint);
    hubC.position.set(0, 49, 16); hubC.name = "driver"; body.add(hubC);
    /* big cartoon wheels */
    const wheels: THREE.Group[] = [], frontPivots: THREE.Group[] = [];
    for (const [wx, wz, front] of [[-39, 29, 1], [39, 29, 1], [-50, -30, 0], [50, -30, 0]] as const) {
      const r = front ? 17.5 : 29;
      const pivot = new THREE.Group(); pivot.position.set(wx, r, wz); body.add(pivot);
      const wheel = new THREE.Group(); pivot.add(wheel);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(r - 4, r - 4, 19, 28), this.mat("#222A38", 0.9));
      tire.rotation.z = Math.PI / 2; tire.castShadow = true; wheel.add(tire);
      const tireRound = new THREE.Mesh(new THREE.TorusGeometry(r - 6.5, 7.5, 14, 32), this.mat("#1B2432", 0.92));
      tireRound.rotation.y = Math.PI / 2; tireRound.castShadow = true; wheel.add(tireRound);
      const side = wx > 0 ? 1 : -1;
      const ringW = new THREE.Mesh(new THREE.TorusGeometry(r * 0.55, 2.4, 8, 24), wheelMat);
      ringW.rotation.y = Math.PI / 2; ringW.position.x = side * 8; wheel.add(ringW);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.4, 18.5, 14), paint);
      hub.rotation.z = Math.PI / 2; wheel.add(hub);
      for (let i = 0; i < 2; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(3, r * 1.15, 5.5), wheelMat);
        spoke.position.x = side * 8.5;
        spoke.rotation.x = (i / 3) * Math.PI;
        wheel.add(spoke);
      }
      const hubcap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.34, r * 0.34, 5, 18), this.mat("#F8FAFC", 0.3, 0.35));
      hubcap.rotation.z = Math.PI / 2; hubcap.position.x = side * 9; wheel.add(hubcap);
      const capDot = new THREE.Mesh(new THREE.SphereGeometry(5.4, 10, 8), this.mat("#26303F", 0.35));
      capDot.position.x = side * 11; wheel.add(capDot);
      wheels.push(wheel); if (front) frontPivots.push(pivot);
    }
    /* OCTO RIDER gift form: purple/white 6-wheel octopus kart (GPT octopus-kart.png jaisa), bandar driver upar rehta hai */
    const normalParts: THREE.Object3D[] = [...body.children];
    const octo = new THREE.Group(); octo.visible = false; octo.scale.setScalar(1.16); octo.position.y = -3; body.add(octo);
    {
      const pur = this.mat("#8B5CF6", 0.32), purD = this.mat("#6D28D9", 0.38), lav = this.mat("#C4B5FD", 0.35), wht = this.mat("#F8FAFC", 0.3);
      const cyan = new THREE.MeshBasicMaterial({ color: 0x22D3EE });
      const hull = new THREE.Mesh(new THREE.CapsuleGeometry(30, 78, 6, 18), wht);
      hull.rotation.x = Math.PI / 2; hull.scale.set(1.12, 1, 0.5); hull.position.set(0, 26, 0); hull.castShadow = true; octo.add(hull);
      const topShell = new THREE.Mesh(new THREE.CapsuleGeometry(26, 66, 6, 16), pur);
      topShell.rotation.x = Math.PI / 2; topShell.scale.set(1.02, 1, 0.42); topShell.position.set(0, 38, -4); octo.add(topShell);
      const noseO = new THREE.Mesh(new THREE.SphereGeometry(27, 20, 16), lav);
      noseO.scale.set(0.9, 0.55, 1.5); noseO.position.set(0, 30, 58); octo.add(noseO);
      const eyeO = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ color: 0x111827 }));
      eyeO.scale.set(1, 1, 0.55); eyeO.position.set(0, 42, 82); octo.add(eyeO);
      const eyeHi = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      eyeHi.position.set(3.5, 47, 89); octo.add(eyeHi);
      /* front tentacle curl + suckers */
      const curl = new THREE.Mesh(new THREE.TorusGeometry(21, 8.5, 12, 26, Math.PI * 1.35), pur);
      curl.position.set(-16, 62, 66); curl.rotation.set(0.25, 0.35, 2.25); octo.add(curl);
      const curlTip = new THREE.Mesh(new THREE.SphereGeometry(8.5, 14, 12), pur);
      curlTip.position.set(-33, 82, 62); octo.add(curlTip);
      for (let i = 0; i < 4; i++) {
        const suck = new THREE.Mesh(new THREE.TorusGeometry(4.6 - i * 0.5, 1.7, 8, 16), lav);
        suck.position.set(-16 + Math.cos(i * 0.85 + 2.4) * 21, 62 + Math.sin(i * 0.85 + 2.4) * 21, 74);
        octo.add(suck);
      }
      /* side tentacles + cyan light strips + suckers */
      for (const sd of [-1, 1]) {
        const tent = new THREE.Mesh(new THREE.CapsuleGeometry(10, 52, 5, 14), pur);
        tent.rotation.x = Math.PI / 2; tent.scale.set(0.72, 1, 0.72); tent.position.set(sd * 36, 30, -18); octo.add(tent);
        const strip = new THREE.Mesh(new THREE.CapsuleGeometry(2.6, 44, 4, 10), cyan);
        strip.rotation.x = Math.PI / 2; strip.position.set(sd * 43, 30, 6); octo.add(strip);
        for (let i = 0; i < 3; i++) {
          const suck = new THREE.Mesh(new THREE.TorusGeometry(4.2, 1.6, 8, 16), lav);
          suck.rotation.y = Math.PI / 2; suck.position.set(sd * 44, 36, -34 + i * 17); octo.add(suck);
        }
        /* twin silver exhaust, blue tips */
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 12, 42, 18), this.mat("#CBD5E1", 0.25, 0.65));
        exh.rotation.x = 0.95; exh.position.set(sd * 24, 58, -64); exh.castShadow = true; octo.add(exh);
        const exhTip = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 6, 18), cyan);
        exhTip.rotation.x = 0.95; exhTip.position.set(sd * 24, 72, -80); octo.add(exhTip);
        const fin = new THREE.Mesh(new THREE.CapsuleGeometry(7, 22, 4, 12), purD);
        fin.rotation.x = Math.PI / 2 - 0.35; fin.scale.set(0.5, 1, 1); fin.position.set(sd * 27, 52, -42); octo.add(fin);
      }
      const seatO = new THREE.Mesh(new THREE.CapsuleGeometry(18, 20, 6, 14), this.mat("#111827", 0.55));
      seatO.scale.set(1, 0.85, 0.42); seatO.position.set(0, 48, -34); seatO.rotation.x = -0.16; octo.add(seatO);
      const seatGlow = new THREE.Mesh(new THREE.CapsuleGeometry(2.8, 24, 4, 10), cyan);
      seatGlow.position.set(0, 56, -43); seatGlow.rotation.x = -0.16; octo.add(seatGlow);
      /* 6 wheels: 3 per side, cyan glow rings */
      for (const sd of [-1, 1]) for (const wz of [46, 0, -46]) {
        const pivot = new THREE.Group(); pivot.position.set(sd * 46, 25, wz); octo.add(pivot);
        const wheel = new THREE.Group(); pivot.add(wheel);
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(23.5, 23.5, 18, 26), this.mat("#1F2937", 0.9));
        tire.rotation.z = Math.PI / 2; tire.castShadow = true; wheel.add(tire);
        const ringO = new THREE.Mesh(new THREE.TorusGeometry(15.5, 3, 10, 28), cyan);
        ringO.rotation.y = Math.PI / 2; ringO.position.x = sd * 8.6; wheel.add(ringO);
        const hubO = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 8.5, 18, 16), lav);
        hubO.rotation.z = Math.PI / 2; wheel.add(hubO);
        const capO = new THREE.Mesh(new THREE.SphereGeometry(4.6, 12, 10), purD);
        capO.position.x = sd * 9.5; wheel.add(capO);
        wheels.push(wheel); if (wz === 46) frontPivots.push(pivot);
      }
    }
    const shield = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.025, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    shield.position.y = 38; shield.visible = false; group.add(shield);
    const nameCanvas = document.createElement("canvas"); nameCanvas.width = 320; nameCanvas.height = 84;
    const nameTex = new THREE.CanvasTexture(nameCanvas);
    const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthWrite: false, depthTest: false }));
    nameSprite.scale.set(142, 37, 1); nameSprite.position.y = 128; nameSprite.renderOrder = 20; group.add(nameSprite);
    const emoteSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    emoteSprite.scale.set(40, 40, 1); emoteSprite.position.y = 152; emoteSprite.visible = false; group.add(emoteSprite);
    this.scene.add(group);
    return { group, body, wheels, frontPivots, paint: [paint, paintDark, wheelMat], paintKey: color, glowMat, shield, flames, nameSprite, nameCanvas, nameKey: "", emoteSprite, emoteKey: -2, prevY: 0, squash: 0, pop: 0, octo, octoOn: false, normalParts };
  }
  drawName(km: KartMesh, name: string, hp: number, color: string, me: boolean) {
    const key = `${name}|${Math.round(hp / 3)}|${me}|${color}`;
    if (key === km.nameKey) return;
    km.nameKey = key;
    const g = km.nameCanvas.getContext("2d")!;
    g.clearRect(0, 0, 320, 84);
    g.font = "900 34px 'Outfit Variable', sans-serif"; g.textAlign = "center";
    g.lineWidth = 7; g.strokeStyle = "rgba(20,40,70,.9)";
    const label = name.slice(0, 12);
    g.strokeText(label, 160, 36);
    g.fillStyle = me ? "#FDE047" : "#ffffff";
    g.fillText(label, 160, 36);
    g.fillStyle = "rgba(20,40,70,.85)";
    g.beginPath(); g.roundRect(62, 48, 196, 22, 11); g.fill();
    g.strokeStyle = "#ffffff"; g.lineWidth = 3.5;
    g.beginPath(); g.roundRect(62, 48, 196, 22, 11); g.stroke();
    const w = 186 * clamp(hp / 100, 0, 1);
    g.fillStyle = hp > 45 ? "#4ADE2E" : hp > 22 ? "#FFC400" : "#FF3355";
    if (w > 6) { g.beginPath(); g.roundRect(67, 53, w, 12, 6); g.fill(); }
    g.fillStyle = "rgba(255,255,255,.35)";
    if (w > 6) { g.beginPath(); g.roundRect(67, 53, w, 5, 3); g.fill(); }
    (km.nameSprite.material as THREE.SpriteMaterial).map!.needsUpdate = true;
  }
  buildPickup() {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(33, 43, 28),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 4; ring.visible = false; group.add(ring);
    const blob = new THREE.Mesh(new THREE.CircleGeometry(34, 24),
      new THREE.MeshBasicMaterial({ color: 0x1e1b4b, transparent: true, opacity: 0.28, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 2.5; blob.scale.setScalar(0.8); group.add(blob);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(96, 96, 1); glow.position.y = 46; glow.visible = false; group.add(glow);
    const holder = new THREE.Group(); holder.position.y = 40; group.add(holder);
    this.scene.add(group);
    return { group, holder, ring, kind: "" };
  }
  pickupItem(kind: PickupKind): THREE.Group {
    const g = new THREE.Group();
    const col = PICK_COLOR[kind];
    const emis = (c: string, i = 0.55) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), emissive: new THREE.Color(c), emissiveIntensity: i, roughness: 0.35 });
    if (kind === "rocket") {
      const bd = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 44, 12), emis("#f8fafc", 0.15)); g.add(bd);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(11, 22, 12), emis(col)); tip.position.y = 33; g.add(tip);
      for (let i = 0; i < 3; i++) {
        const fin = this.box(3, 18, 14, col, 0, -18, 0);
        fin.position.x = Math.cos(i * 2.1) * 12; fin.position.z = Math.sin(i * 2.1) * 12;
        fin.rotation.y = -i * 2.1; g.add(fin);
      }
      g.rotation.z = 0.5;
    } else if (kind === "mine") {
      const s = new THREE.Mesh(new THREE.SphereGeometry(20, 14, 12), emis("#2a2f45", 0.1)); g.add(s);
      for (let i = 0; i < 8; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(5, 16, 8), emis(col));
        const a = (i / 8) * Math.PI * 2;
        spike.position.set(Math.cos(a) * 22, Math.sin(a * 2) * 8, Math.sin(a) * 22);
        spike.rotation.z = -a + Math.PI / 2; g.add(spike);
      }
      const eye = new THREE.Mesh(new THREE.SphereGeometry(6, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3355 }));
      eye.position.y = 19; g.add(eye);
    } else if (kind === "mg") {
      g.add(this.box(16, 18, 46, "#2a2f45", 0, 0, 0, 0.4));
      for (const s of [-6, 6]) {
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 30, 8), emis(col));
        barrel.rotation.x = Math.PI / 2; barrel.position.set(s, 4, 34); g.add(barrel);
      }
      g.add(this.box(10, 16, 10, col, 0, -15, -8));
    } else if (kind === "dhol") {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 30, 16), emis("#b45309", 0.25));
      drum.rotation.z = Math.PI / 2; g.add(drum);
      for (const s of [-16, 16]) {
        const face = new THREE.Mesh(new THREE.CylinderGeometry(24, 24, 3, 16), emis("#fef3c7", 0.3));
        face.rotation.z = Math.PI / 2; face.position.x = s; g.add(face);
      }
      const stick = this.box(4, 34, 4, "#f5b921", 14, 22, 0); stick.rotation.z = -0.6; g.add(stick);
    } else if (kind === "shield") {
      const lemon = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), emis("#fde047", 0.5));
      lemon.scale.set(1.25, 0.95, 0.95); g.add(lemon);
      const leaf = this.box(16, 4, 9, "#22a94e", 8, 19, 0); leaf.rotation.z = 0.5; g.add(leaf);
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(32, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      g.add(bubble);
    } else if (kind === "boost") {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(15, 11, 26, 14), emis("#f8fafc", 0.2)); g.add(cup);
      const tea = new THREE.Mesh(new THREE.CylinderGeometry(13.5, 13.5, 4, 14), emis("#b45309", 0.35));
      tea.position.y = 12; g.add(tea);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(10, 3.5, 8, 16), emis(col));
      handle.position.x = 17; g.add(handle);
      const bolt = this.box(7, 26, 4, "#A3E635", -4, 26, 0); bolt.rotation.z = 0.35; g.add(bolt);
    } else if (kind === "magnet") {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(19, 8, 10, 20, Math.PI), emis("#ef4444", 0.45));
      arc.rotation.z = Math.PI; g.add(arc);
      g.add(this.box(15, 18, 15, "#f8fafc", -19, -8, 0));
      g.add(this.box(15, 18, 15, "#f8fafc", 19, -8, 0));
    } else if (kind === "repair") {
      g.add(this.box(38, 26, 20, "#0f766e", 0, 0, 0, 0.5));
      g.add(this.box(26, 8, 22, "#34d399", 0, 2, 0));
      g.add(this.box(8, 20, 22, "#ffffff", 0, 2, 0));
      const wrench = this.box(6, 34, 6, "#cbd5e1", 16, 18, 0); wrench.rotation.z = -0.5; g.add(wrench);
    } else {
      const crate = this.box(42, 42, 42, "#b45309", 0, 0, 0, 0.5); g.add(crate);
      g.add(this.box(46, 10, 46, "#f5b921", 0, 16, 0));
      g.add(this.box(46, 10, 46, "#f5b921", 0, -16, 0));
      const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textTexture("?", "#FFD700"), transparent: true, depthWrite: false }));
      q.scale.set(40, 40, 1); q.position.y = 42; g.add(q);
    }
    g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    /* floating weapon box with the item on top (Smash-style pickup) */
    const outer = new THREE.Group();
    const isGift = kind === "surprise";
    const boxMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(isGift ? "#7C3AED" : "#F0441E"), roughness: 0.38, emissive: new THREE.Color(isGift ? "#7C3AED" : "#F0441E"), emissiveIntensity: 0.22 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(54, 54, 54), boxMat);
    crate.castShadow = false; outer.add(crate);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(58, 8, 58), this.mat(isGift ? "#F5B921" : "#FF7A1A", 0.4));
    lid.position.y = 30; lid.castShadow = false; outer.add(lid);
    const rib1 = new THREE.Mesh(new THREE.BoxGeometry(60, 60, 13), this.mat("#F5B921", 0.4));
    rib1.visible = isGift; outer.add(rib1);
    const rib2 = new THREE.Mesh(new THREE.BoxGeometry(13, 60, 60), this.mat("#F5B921", 0.4));
    rib2.visible = isGift; outer.add(rib2);
    const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.boxTexture(), transparent: true, depthWrite: false, depthTest: false }));
    q.scale.set(46, 46, 1); q.position.set(0, 2, 0); outer.add(q);
    g.visible=false; g.scale.setScalar(0.7); g.position.y = 72;
    outer.scale.setScalar(1.6);
    outer.add(g);
    return outer;
  }
  boxTexture() {
    const cached = this.emoteTex.get("boxq"); if (cached) return cached;
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#FFD400"; g.beginPath(); g.roundRect(14, 14, 100, 100, 18); g.fill();
    g.font = "900 84px 'Lilita One', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#1D4ED8"; g.fillText("?", 64, 70);
    const t = new THREE.CanvasTexture(c); this.emoteTex.set("boxq", t); return t;
  }
  textTexture(text: string, color: string) {
    const key = text + color;
    const cached = this.emoteTex.get(key);
    if (cached) return cached;
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.font = "900 92px 'Lilita One', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "rgba(0,0,0,0.8)"; g.shadowBlur = 10;
    g.fillStyle = color; g.fillText(text, 64, 68);
    const t = new THREE.CanvasTexture(c);
    this.emoteTex.set(key, t);
    return t;
  }
  buildProj() {
    const group = new THREE.Group();
    const bullet = new THREE.Group(); /* v34 badi chamakti goli + lamba tracer, door se saaf dikhe */
    const bCore = new THREE.Mesh(new THREE.SphereGeometry(16, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff7cc }));
    bCore.scale.set(1, 1, 1.9); bullet.add(bCore);
    const bShell = new THREE.Mesh(new THREE.SphereGeometry(22, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    bShell.scale.set(1, 1, 1.9); bullet.add(bShell);
    const tracer = new THREE.Mesh(new THREE.CylinderGeometry(9, 1.5, 190, 10),
      new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    tracer.rotation.x = Math.PI / 2; tracer.position.z = -108; bullet.add(tracer);
    const bGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffb03c, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    bGlow.scale.set(135, 135, 1); bullet.add(bGlow);
    group.add(bullet);
    const rocket = new THREE.Group();
    const rb = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 40, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xff5a3c, emissiveIntensity: 0.35, roughness: 0.35 }));
    rb.rotation.x = Math.PI / 2; rocket.add(rb);
    const rt = new THREE.Mesh(new THREE.ConeGeometry(9, 20, 10),
      new THREE.MeshStandardMaterial({ color: 0xff5a3c, emissive: 0xff5a3c, emissiveIntensity: 0.7 }));
    rt.rotation.x = Math.PI / 2; rt.position.z = 29; rocket.add(rt);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(8, 26, 10),
      new THREE.MeshBasicMaterial({ color: 0xffb03c, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    rf.rotation.x = -Math.PI / 2; rf.position.z = -32; rocket.add(rf);
    group.add(rocket);
    const mine = new THREE.Group();
    const ms = new THREE.Mesh(new THREE.SphereGeometry(17, 12, 10), this.mat("#2a2f45", 0.5));
    ms.castShadow = false; mine.add(ms);
    for (let i = 0; i < 6; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(4.5, 14, 8),
        new THREE.MeshStandardMaterial({ color: 0xf5b921, emissive: 0xf5b921, emissiveIntensity: 0.4 }));
      const a = (i / 6) * Math.PI * 2;
      spike.position.set(Math.cos(a) * 18, 4, Math.sin(a) * 18);
      spike.rotation.z = -a + Math.PI / 2; mine.add(spike);
    }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(5.5, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff3355 }));
    eye.position.y = 16; mine.add(eye);
    group.add(mine);
    group.visible = false;
    this.scene.add(group);
    return { group, bullet, rocket, mine };
  }
  burst(x: number, y: number, z: number, color: string, n: number, speed: number, up = 240, size = 15, life = 0.65, grav = 620) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      const idx = this.pHead; this.pHead = (this.pHead + 1) % this.pLife.length;
      const a = Math.random() * Math.PI * 2, r = Math.random() * speed;
      this.pPos[idx * 3] = x; this.pPos[idx * 3 + 1] = y; this.pPos[idx * 3 + 2] = z;
      this.pVel[idx * 3] = Math.cos(a) * r;
      this.pVel[idx * 3 + 1] = Math.random() * up;
      this.pVel[idx * 3 + 2] = Math.sin(a) * r;
      const mix = 0.65 + Math.random() * 0.6;
      this.pCol[idx * 3] = Math.min(1, c.r * mix + 0.25);
      this.pCol[idx * 3 + 1] = Math.min(1, c.g * mix + 0.18);
      this.pCol[idx * 3 + 2] = Math.min(1, c.b * mix + 0.1);
      this.pSize[idx] = size * (0.6 + Math.random() * 0.9);
      this.pLife[idx] = this.pMax[idx] = life * (0.6 + Math.random() * 0.8);
      this.pGrav[idx] = grav;
    }
  }
  ring(x: number, z: number, maxR: number, color: string) {
    const r = this.rings.find((q) => q.t >= 1) || this.rings[0];
    r.t = 0; r.maxR = maxR;
    r.mesh.visible = true;
    r.mesh.position.set(x, 7, z);
    (r.mesh.material as THREE.MeshBasicMaterial).color.set(color);
  }
  puff(x: number, y: number, z: number, color: string, size: number, life = 0.55, opacity = 0.75) {
    const p = this.puffs.find((q) => q.t >= 1) || this.puffs[0];
    p.t = 0; p.life = life; p.grow = size;
    p.sprite.visible = true;
    p.sprite.position.set(x, y, z);
    p.sprite.scale.set(size * 0.4, size * 0.4, 1);
    const m = p.sprite.material as THREE.SpriteMaterial;
    m.color.set(color); m.opacity = opacity;
  }
  stepDownPixelRatio() {
    if (!this.mobile || this.pixelRatio <= 1.3) return false;
    this.pixelRatio = Math.max(1.3, Math.round((this.pixelRatio - 0.18) * 100) / 100);
    this.renderer.setPixelRatio(this.pixelRatio);
    return true;
  }
  resize(w: number, h: number) {
    this.viewW = w; this.viewH = h;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }
  sync(view: ViewKart[], projs: ProjView[], picks: PickView[], opts: {
    myIdx: number; elapsed: number; menu: boolean; heroImg?: boolean; dt: number; countT: number; wheel?: string;
  }) {
    const dt = Math.min(opts.dt, 0.05);
    this.time += dt;
    if (this.menuBackdrop) this.menuBackdrop.visible = opts.menu; const mf=(this as unknown as {menuFloor?:THREE.Mesh}).menuFloor; if(mf) mf.visible=opts.menu; for(const e of this.arenaObjects) e.o.visible=!opts.menu && e.vis;
    this.platform.rotation.y = 0;
    this.hammer.rotation.y = 0;
    this.portalDiscs.forEach((d, i) => {
      d.rotation.z += dt * (i ? -2.4 : 2.4);
      (d.material as THREE.MeshBasicMaterial).opacity = 0.26 + Math.sin(this.time * 4 + i * 2) * 0.1;
    });
    view.forEach((v, i) => {
      const km = this.karts[i];
      if (!km) return;
      km.group.visible = v.alive && (!opts.menu || (i === opts.myIdx && !opts.heroImg));
      if (!v.alive) return;
      if (km.prevY > 26 && v.y === 0) km.squash = 1;
      km.prevY = v.y;
      km.squash = Math.max(0, km.squash - dt * 5);
      if (km.paintKey !== v.color) {
        km.paintKey = v.color;
        km.paint[0].color.set(v.color);
        km.paint[1].color.set(v.color).multiplyScalar(0.72);
        km.glowMat.color.set(v.color);
      }
      if (opts.wheel && i === opts.myIdx) km.paint[2].color.set(opts.wheel);
      if (!!v.octo !== km.octoOn) {
        km.octoOn = !!v.octo; km.pop = 1;
        km.octo.visible = km.octoOn;
        for (const part of km.normalParts) {
          part.visible = !km.octoOn || part.name === "driver"; /* sirf bandar driver octo par dikhe, purani gaadi gayab */
        }
      }
      km.pop = Math.max(0, km.pop - dt * 3.2);
      km.group.scale.setScalar((opts.menu && i === opts.myIdx ? 1.86 : 1.08) * (1 + km.pop * 0.16));
      km.group.position.set(v.x, v.y + (opts.menu && i === opts.myIdx ? 12 : 0), v.z);
      km.group.rotation.y = opts.menu && i === opts.myIdx ? -Math.PI / 2 + 0.66 + Math.sin(this.time * 0.55) * 0.07 : Math.atan2(Math.cos(v.angle), Math.sin(v.angle));
      const sq = 1 - km.squash * 0.22;
      km.body.scale.set(1 + km.squash * 0.14, sq, 1 + km.squash * 0.14);
      km.body.rotation.z = clamp(-v.steer * clamp(v.speed / 380, 0, 1) * 0.16, -0.2, 0.2);
      km.body.rotation.x = v.y > 0 ? -0.1 : clamp((v.boost ? -0.05 : 0), -0.08, 0.08);
      km.body.position.y = Math.sin(this.time * 22 + i * 2) * (v.speed > 30 ? 0.9 : 0.3);
      for (const w of km.wheels) w.rotation.x += (v.speed * dt) / 20;
      for (const p of km.frontPivots) p.rotation.y = v.steer * 0.42;
      km.shield.visible = v.shield;
      if (v.shield) { km.shield.rotation.y += dt * 2.2; const s = 1 + Math.sin(this.time * 6) * 0.05; km.shield.scale.set(s, s, s); }
      for (const f of km.flames) {
        f.visible = v.boost;
        if (v.boost) f.scale.set(1, 0.8 + Math.random() * 0.7, 1);
      }
      km.nameSprite.visible = !opts.menu;
      if (!opts.menu) this.drawName(km, v.name, v.hp, v.color, i === opts.myIdx);
      if (v.emote !== km.emoteKey) {
        km.emoteKey = v.emote;
        if (v.emote >= 0) {
          (km.emoteSprite.material as THREE.SpriteMaterial).map = this.textTexture(EMOTES[v.emote], "#ffffff");
          (km.emoteSprite.material as THREE.SpriteMaterial).needsUpdate = true;
          km.emoteSprite.visible = true;
        } else km.emoteSprite.visible = false;
      }
      if (v.drift && v.speed > 120 && Math.random() < 0.75) {
        this.burst(v.x - Math.cos(v.angle) * 26, 5, v.z - Math.sin(v.angle) * 26, "#475569", 2, 26, 26, 8, 0.9, -30);
      }
      if (!opts.menu && v.speed > 90 && v.y === 0 && this.time - this.trailT > 0.026) { this.trailT = this.time;
        for (const sd of [-1,1]) { const ti=this.trailHead; this.trailHead=(this.trailHead+1)%180; this.trailTArr[ti]=0;
          const px=-Math.sin(v.angle)*sd*30, pz=Math.cos(v.angle)*sd*30;
          this.trailE.set(-Math.PI/2,0,-v.angle+Math.PI/2); this.trailQ.setFromEuler(this.trailE);
          this.trailM.compose(this.tmpA.set(v.x-Math.cos(v.angle)*28+px,2.6,v.z-Math.sin(v.angle)*28+pz),this.trailQ,this.tmpB.set(1,1,1));
          this.trailMesh.setMatrixAt(ti,this.trailM); this.trailMesh.setColorAt(ti,this.trailC.set(0xc9cfe4));
          this.trailMesh.instanceMatrix.needsUpdate=true; if(this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate=true; }
      }
      if (v.boost && Math.random() < 0.12) {
        this.burst(v.x - Math.cos(v.angle) * 46, 16 + v.y, v.z - Math.sin(v.angle) * 46, "#ffb03c", 1, 26, 20, 7, 0.3, 0);
      }
      if (v.magnet && Math.random() < 0.35) {
        const a = Math.random() * Math.PI * 2;
        this.burst(v.x + Math.cos(a) * 90, 30, v.z + Math.sin(a) * 90, "#c084fc", 1, 12, 20, 12, 0.5, 0);
      }
    });
    picks.forEach((p, i) => {
      const slot = this.pickups[i];
      if (!slot) return;
      slot.group.visible = p.active && !opts.menu;
      if (!p.active) return;
      if (slot.kind !== p.kind) {
        slot.kind = p.kind;
        slot.holder.clear();
        slot.holder.add(this.pickupItem(p.kind));
        (slot.ring.material as THREE.MeshBasicMaterial).color.set(PICK_COLOR[p.kind]);
      }
      slot.group.position.set(p.x, 0, p.z);
      slot.holder.position.y = 42 + Math.sin(this.time * 3 + i * 1.3) * 6;
      slot.holder.rotation.y += dt * 2.1;
      const rs = 1 + Math.sin(this.time * 4 + i) * 0.13;
      slot.ring.scale.set(rs, rs, 1);
    });
    this.projPool.forEach((slot, i) => {
      const p = projs[i];
      slot.group.visible = !!p;
      if (!p) return;
      slot.bullet.visible = p.kind === "bullet";
      slot.rocket.visible = p.kind === "rocket";
      slot.mine.visible = p.kind === "mine";
      slot.group.scale.setScalar(p.kind === "mine" ? 1.35 : p.kind === "bullet" ? 1.05 : 0.9);
      slot.group.position.set(p.x, p.kind === "mine" ? Math.max(15, p.y) : p.y, p.z);
      slot.group.rotation.y = Math.atan2(Math.cos(p.angle), Math.sin(p.angle));
      if (p.kind === "mine") {
        const s = 1 + Math.sin(this.time * 10) * 0.1;
        slot.mine.scale.set(s, s, s);
        if (p.y > 16) { slot.mine.rotation.x += dt * 9; if (Math.random() < 0.85) this.burst(p.x, p.y, p.z, "#FF7A1A", 2, 18, 10, 11, 0.42, 0); } else slot.mine.rotation.x = 0;
      }
    });
    /* particles update */
    for (let i = 0; i < this.pLife.length; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) { this.pPos[i * 3 + 1] = -500; continue; }
      this.pVel[i * 3 + 1] -= this.pGrav[i] * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] = Math.max(3, this.pPos[i * 3 + 1] + this.pVel[i * 3 + 1] * dt);
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
    }
    (this.pGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute("aColor") as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute("aSize") as THREE.BufferAttribute).needsUpdate = true;
    for (const r of this.rings) {
      if (r.t >= 1) { r.mesh.visible = false; continue; }
      r.t = Math.min(1, r.t + dt * 2.1);
      const s = 12 + (r.maxR - 12) * (1 - Math.pow(1 - r.t, 2.4));
      r.mesh.scale.set(s, s, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.32 * (1 - r.t);
    }
    for (const p of this.puffs) {
      if (p.t >= 1) { p.sprite.visible = false; continue; }
      p.t = Math.min(1, p.t + dt / p.life);
      const s = p.grow * (0.4 + p.t * 1.15);
      p.sprite.scale.set(s, s, 1);
      p.sprite.position.y += dt * 55;
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.32 * (1 - p.t);
    }
    { let dirty=false; for(let i=0;i<180;i++){ if(this.trailTArr[i]<1){ this.trailTArr[i]=Math.min(1,this.trailTArr[i]+dt/7);
        this.trailMesh.setColorAt(i,this.trailC.set(0xc9cfe4).lerp(new THREE.Color(0xadb4f2),this.trailTArr[i])); dirty=true; } }
      if(dirty && this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate=true; }
    /* camera */
    const me = view[opts.myIdx];
    if (this.topView) { /* map demo: poora arena upar se */
      this.camera.position.set(0, 3650, 1); this.camera.lookAt(0, 0, 0);
      this.renderer.render(this.scene, this.camera); return;
    }
    if (opts.menu || !me) {
      const target = this.tmpA.set(40, 138, 820 + 518);
      this.camPos.lerp(target, 1 - Math.exp(-8 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.clearViewOffset();
      this.camera.lookAt(40, 86, 820);
      if (Math.abs(this.fov - 54) > 0.1) { this.fov += (54 - this.fov) * dt * 3; this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
    } else {
      this.camera.clearViewOffset();
      const turnRate = opts.countT > 0 ? 0.7 : 2.15;
      this.camHeading += clamp(angDiff(me.angle, this.camHeading), -turnRate * dt, turnRate * dt);
      const speed01 = clamp(me.speed / 380, 0, 1.4);
      const aspect = this.viewW / Math.max(1, this.viewH);
      const camScale = aspect < 1.55 ? 1.22 : aspect < 1.9 ? 1.1 : 1;
      const dist = (opts.countT > 0 ? 552 : 540 + speed01 * 36) * camScale;
      const height = (opts.countT > 0 ? 272 : 258 + speed01 * 20) * (aspect < 1.55 ? 1.12 : 1);
      const desired = this.tmpB.set(
        me.x - Math.cos(this.camHeading) * dist,
        height + me.y * 0.55,
        me.z - Math.sin(this.camHeading) * dist,
      );
      this.camPos.lerp(desired, 1 - Math.exp(-7 * dt));
      this.camPos.x = clamp(this.camPos.x, -HALF + 90, HALF - 90); /* v34 camera arena ke andar, purple wall bottom void khatam */
      this.camPos.z = clamp(this.camPos.z, -HALF + 90, HALF - 90);
      this.camera.position.copy(this.camPos);
      if (this.shake > 0.2) {
        this.camera.position.x += (Math.random() * 2 - 1) * this.shake;
        this.camera.position.y += (Math.random() * 2 - 1) * this.shake * 0.7;
        this.shake *= Math.exp(-7.5 * dt);
      }
      this.camera.lookAt(
        me.x + Math.cos(this.camHeading) * 150,
        34 + me.y * 0.6,
        me.z + Math.sin(this.camHeading) * 150,
      );
      const targetFov = 54 + speed01 * 4 + (me.boost ? 3 : 0);
      if (Math.abs(this.fov - targetFov) > 0.08) {
        this.fov += (targetFov - this.fov) * Math.min(1, dt * 4.5);
        this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
      }
      const sx = Math.round(me.x / 60) * 60, sz = Math.round(me.z / 60) * 60;
      const cell = sx + "," + sz;
      if (cell !== this.sunCell) {
        this.sunCell = cell;
        this.sun.position.set(sx + 850, 1500, sz + 520);
        this.sun.target.position.set(sx, 0, sz);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }
  setMap(theme: "snow" | "desert" | "candy") {
    this.mapTheme = theme;
    if (this.themeGroups.desert) this.themeGroups.desert.visible = theme === "desert";
    if (this.themeGroups.candy) this.themeGroups.candy.visible = theme === "candy";
    if (this.themeTint) {
      const m = this.themeTint.material as THREE.MeshBasicMaterial;
      m.color.set(theme === "desert" ? 0xf59e0b : 0xec4899);
      m.opacity = theme === "snow" ? 0 : theme === "desert" ? 0.34 : 0.2;
    }
    if (this.mazeWallMat) {
      this.mazeWallMat.color.set(theme === "desert" ? 0xb45309 : theme === "candy" ? 0xdb2777 : 0x8b00e8);
      this.mazeTrimMat.color.set(theme === "desert" ? 0xd97706 : theme === "candy" ? 0xa855f7 : 0x7c3aed);
      this.mazeCapMat.color.set(theme === "desert" ? 0xfde68a : theme === "candy" ? 0xa7f3d0 : 0xeef2ff);
    }
    this.scene.background = new THREE.Color(theme === "desert" ? 0xffd9a0 : theme === "candy" ? 0xfbcfe8 : 0x79c7ff);
    if (this.scene.fog) this.scene.fog.color.set(theme === "desert" ? 0xfbbf24 : theme === "candy" ? 0xf9a8d4 : 0xcfe9ff);
  }
  dispose() {
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/* ---------------- Component ---------------- */
type Screen = "menu" | "room" | "play" | "over";
type Role = "offline" | "host" | "guest";
type Snap = { at: number; t: number; el: number; count: number; tadga: boolean; k: number[][]; p: number[][]; pk: number[][] };
type BoardRow = { idx: number; name: string; color: string; kills: number; deaths: number; hp: number; alive: boolean };

export default function KartSmashRidge() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [role, setRole] = useState<Role>("offline");
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [name, setName] = useState("Player");
  const [diff, setDiff] = useState<Difficulty>("Medium");
  const [joinCode, setJoinCode] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const [hud, setHud] = useState({ time: RACE_TIME, count: 0, hp: 100, weapon: "none" as Weapon, ammo: 0, shield: false, boost: false, magnet: false, tadga: false, alive: true, respawn: 0, cd: 0, octo: 0 });
  const [board, setBoard] = useState<BoardRow[]>([]);
  const [fps, setFps] = useState(60); const [ping, setPing] = useState(0);
  const [feed, setFeed] = useState<{ id: number; text: string; color: string }[]>([]);
  const [banner, setBanner] = useState<{ text: string; color: string; key: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; color: string; key: number } | null>(null);
  const [results, setResults] = useState<BoardRow[]>([]);
  const [skin, setSkin] = useState(0);
  const [previewSkin, setPreviewSkin] = useState(0);
  const [wheel, setWheel] = useState(0);
  const [previewWheel, setPreviewWheel] = useState(0);
  const [showGarage, setShowGarage] = useState(false);
  const [garageTab, setGarageTab] = useState<(typeof GARAGE_TABS)[number]>("Karts");
  const [showSettings, setShowSettings] = useState(false);
  const [musicVol, setMusicVol] = useState(72);
  const [soundVol, setSoundVol] = useState(85);
  const [controlSize, setControlSize] = useState(100);
  const [language, setLanguage] = useState("English");
  const [roomChat, setRoomChat] = useState("");
  const [mapTheme, setMapTheme] = useState<"snow" | "desert" | "candy">("snow");
  const mapRef = useRef<"snow" | "desert" | "candy">("snow");
  const [roomMessages, setRoomMessages] = useState<{ name: string; text: string }[]>([]);
  const [account, setAccount] = useState<{ provider: string; name: string; email?: string } | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<"in" | "up">("in");
  const [authEmail, setAuthEmail] = useState("");
  const [authName, setAuthName] = useState("");
  const [authError, setAuthError] = useState("");
  const [profile, setProfile] = useState({ coins: 150, gems: 5, xp: 0, skins: [0], wheels: [0] });
  const [reward, setReward] = useState<{ coins: number; xp: number; gems: number } | null>(null);
  const [portrait, setPortrait] = useState(false);
  const [booting, setBooting] = useState(true);
  const bootTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const portraitRef = useRef(false);
  

  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<Scene3D | null>(null);
  const simRef = useRef<Sim | null>(null);
  const screenRef = useRef<Screen>("menu");
  const roleRef = useRef<Role>("offline");
  const pausedRef = useRef(false);
  const myIdxRef = useRef(0);
  const myIdRef = useRef("me-" + Math.random().toString(36).slice(2, 9));
  const rosterRef = useRef<RosterEntry[]>([]);
  const membersRef = useRef<Member[]>([]);
  const codeRef = useRef("");
  const mqttRef = useRef<MiniMqtt | null>(null);
  const startedRef = useRef(false);
  const snapRef = useRef<{ prev: Snap | null; curr: Snap | null }>({ prev: null, curr: null });
  const pendingEvRef = useRef<Ev[]>([]);
  const audioRef = useRef<KartAudio | null>(null);
  const inputRef = useRef({ joyX: 0, joyY: 0, joyId: -1, joyOx: 0, joyOy: 0, keys: new Set<string>(), fire: false, drift: false, jump: false, horn: false, steer: 0, brake: false, gas: false });
  const joyKnobRef = useRef<HTMLDivElement>(null);
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const lastCountRef = useRef(9);
  const fpsRef = useRef(60); const pingRef = useRef(0); const pingEmaRef = useRef(0);
  const feedIdRef = useRef(1);
  const slowRef = useRef(0);
  const nameRef = useRef("Player");
  const diffRef = useRef<Difficulty>("Medium");
  const skinRef = useRef(0);
  const garageRef = useRef(false);
  const wheelRef = useRef(0);
  const profileRef = useRef(profile);
  const rewardedRef = useRef(false);
  skinRef.current = showGarage ? previewSkin : skin; garageRef.current = showGarage;
  wheelRef.current = showGarage ? previewWheel : wheel;
  profileRef.current = profile;
  nameRef.current = name; diffRef.current = diff;
  screenRef.current = screen; roleRef.current = role; pausedRef.current = paused;

  const goLandscape = () => {
    try {
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
      const lock = () => {
        try {
          const so = window.screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
          void so.lock?.("landscape").catch(() => {});
        } catch {}
      };
      if (document.fullscreenElement) { lock(); return; }
      const req = (el.requestFullscreen ? () => el.requestFullscreen({ navigationUI: "hide" } as FullscreenOptions) : el.webkitRequestFullscreen?.bind(el));
      if (req) { const r = req() as unknown as Promise<void> | undefined; if (r && r.then) r.then(() => { lock(); setTimeout(lock, 250); }).catch(lock); else setTimeout(lock, 80); }
      else lock();
      setTimeout(lock, 600);
    } catch {}
  };
  const audio = () => {
    if (!audioRef.current) audioRef.current = new KartAudio();
    return audioRef.current;
  };
  const vibrate = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch {} };
  const showBanner = (text: string, color: string) => {
    setBanner({ text, color, key: Date.now() + Math.random() });
  };
  const pushFeed = (text: string, color: string) => {
    const id = feedIdRef.current++;
    setFeed((f) => [...f.slice(-3), { id, text, color }]);
    setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), 4200);
  };

  function processEvents(evs: Ev[]) {
    const sc = sceneRef.current, au = audioRef.current;
    const roster = rosterRef.current;
    const my = myIdxRef.current;
    for (const e of evs) {
      const near = e.x === undefined || !sc || true;
      void near;
      switch (e.k) {
        case "boom": {
          sc?.burst(e.x!, 34, e.z!, "#ff8a3c", 34, 340, 380, 19, 0.8);
          sc?.burst(e.x!, 30, e.z!, "#ffd23f", 18, 220, 300, 15, 0.6);
          sc?.puff(e.x!, 44, e.z!, "#ffb03c", 190, 0.55, 0.85);
          sc?.ring(e.x!, e.z!, (e.r || 120) * 1.15, "#ff8a3c");
          au?.boom((e.r || 0) > 140);
          if (sc) sc.shake = Math.max(sc.shake, 7);
          break;
        }
        case "hit":
          sc?.burst(e.x!, 40, e.z!, "#ffe27a", 20, 280, 300, 19, 0.55); sc?.burst(e.x!, 40, e.z!, "#ff7a1a", 12, 200, 220, 16, 0.5); sc?.puff(e.x!, 44, e.z!, "#ffb03c", 130, 0.4, 0.9); sc?.ring(e.x!, e.z!, 78, "#ffc400");
          if (e.a === my) { au?.hurt(); vibrate(45); if (sc) sc.shake = Math.max(sc.shake, 5); }
          else if (e.b === my) au?.hit();
          break;
        case "shieldhit": sc?.burst(e.x!, 44, e.z!, "#fde047", 10, 150, 160, 13, 0.45); break;
        case "spark": sc?.burst(e.x!, 36, e.z!, "#ffe27a", 16, 240, 260, 17, 0.5); sc?.puff(e.x!, 40, e.z!, "#ffb03c", 105, 0.38, 0.9); break;
        case "smoke": sc?.burst(e.x!, 34, e.z!, "#cbd5e1", 1, 24, 46, 16, 0.6, -40); break;
        case "shoot": sc?.burst(e.x!, 36, e.z!, "#ffc400", 9, 130, 90, 16, 0.28, 0); sc?.puff(e.x!, 38, e.z!, "#ffdf6b", 92, 0.3, 0.95); if (e.a === my) au?.shoot(); break;
        case "mg": sc?.burst(e.x!, 36, e.z!, "#ffc400", 6, 110, 80, 14, 0.24, 0); sc?.puff(e.x!, 38, e.z!, "#ffdf6b", 76, 0.26, 0.95); if (e.a === my) au?.mg(); break;
        case "rocket": au?.rocket(); sc?.burst(e.x!, 34, e.z!, "#ffb03c", 10, 120, 120, 14, 0.45); break;
        case "mine": if (e.a === my) au?.itemUse(); break;
        case "empty": if (e.a === my) { au?.tone(220, 160, 0.08, "square", 0.05); setToast({ text: "Goli khatam — gift box looto!", color: "#FF5A3C", key: Date.now() }); } break;
        case "ammoout": if (e.a === my) setToast({ text: "Ammo khatam — agla gift box looto!", color: "#FF5A3C", key: Date.now() }); break;
        case "dhol":
          sc?.ring(e.x!, e.z!, e.r || 245, "#fb923c");
          sc?.burst(e.x!, 40, e.z!, "#fb923c", 26, 330, 260, 15, 0.6);
          au?.boom(false); au?.tone(90, 45, 0.4, "sine", 0.5);
          if (e.a !== my && sc) sc.shake = Math.max(sc.shake, 6);
          break;
        case "pickup": {
          sc?.burst(e.x!, 46, e.z!, e.color || GOLD, 16, 150, 300, 14, 0.7);
          sc?.ring(e.x!, e.z!, 86, e.color || GOLD);
          if (e.a === my) {
            au?.pickup();
            if (e.text) setToast({ text: e.text, color: e.color || GOLD, key: Date.now() });
          }
          break;
        }
        case "octo": sc?.burst(e.x!, 52, e.z!, "#C084FC", 30, 240, 360, 16, 0.85); sc?.ring(e.x!, e.z!, 130, "#A855F7"); if (e.a === my) { au?.streak(); vibrate([40, 40, 40]); } break;
        case "jump": if (e.a === my) au?.jump(); sc?.burst(e.x!, 8, e.z!, "#94a3b8", 6, 90, 70, 13, 0.45, -30); break;
        case "land": if (e.a === my) au?.crash(); sc?.burst(e.x!, 8, e.z!, "#94a3b8", 8, 120, 80, 14, 0.45, -30); break;
        case "driftboost": if (e.a === my) { au?.driftSnd(); au?.boost(); vibrate(25); } break;
        case "horn": au?.horn(); break;
        case "portal": au?.portal(); sc?.burst(e.x!, 70, e.z!, "#c084fc", 22, 190, 280, 15, 0.7); break;
        case "hammer": if (e.a === my) { au?.crash(); au?.hurt(); vibrate(70); if (sc) sc.shake = Math.max(sc.shake, 9); } break;
        case "respawn": sc?.burst(e.x!, 50, e.z!, "#a3e635", 20, 160, 320, 14, 0.7); sc?.ring(e.x!, e.z!, 95, "#a3e635"); break;
        case "kill": {
          const atk = roster[e.a ?? -1], vic = roster[e.b ?? -1];
          if (atk && vic) pushFeed(e.a === e.b ? `${vic.name} got smashed!` : `${atk.name} KO'd ${vic.name}`, KART_COLORS[(e.a ?? 0) % TOTAL]);
          if (e.a === my && e.b !== my) { au?.streak(); vibrate([30, 40, 30]); slowRef.current = performance.now() + 650; if (sc) sc.shake = Math.max(sc.shake, 6); }
          if (e.b === my) vibrate(160);
          break;
        }
        case "banner":
          if (e.a === undefined || e.a === my) { showBanner(e.text || "", e.color || GOLD); au?.streak(); }
          break;
        case "tadga":
          showBanner("TADGA MODE — DOUBLE DAMAGE!", GOLD);
          au?.tadga(); vibrate([60, 50, 60]);
          break;
        case "go": showBanner("GO!", LIME); au?.beep(true); break;
        default: break;
      }
    }
  }

  function localInput(): Input {
    const inp = inputRef.current;
    const k = inp.keys;
    let steer = inp.steer;
    if (k.has("a") || k.has("arrowleft")) steer = -1;
    if (k.has("d") || k.has("arrowright")) steer = 1;
    const gas = inp.gas || k.has("w") || k.has("arrowup");
    const brake = inp.brake || k.has("s") || k.has("arrowdown");
    return {
      mx: 0, my: 0, steer, gas, brake,
      fire: inp.fire || k.has(" ") || k.has("f"),
      drift: inp.drift || k.has("shift"),
      jump: inp.jump || k.has("j"),
      horn: inp.horn || k.has("h"),
    };
  }

  function colorFor(idx: number): string {
    const mine = SKINS[skinRef.current]?.color || KART_COLORS[0];
    if (idx === myIdxRef.current) return mine;
    const c = KART_COLORS[idx % TOTAL];
    return c === mine ? KART_COLORS[(idx + 3) % TOTAL] : c;
  }
  function simView(sim: Sim): ViewKart[] {
    return sim.karts.map((k) => ({
      idx: k.idx, name: k.name, color: colorFor(k.idx), x: k.x, z: k.z, y: k.y, angle: k.angle,
      hp: Math.max(0, k.hp), alive: k.alive, kills: k.kills, deaths: k.deaths,
      weapon: k.weapon, ammo: k.ammo, shield: k.shieldT > 0, boost: k.boostT > 0,
      magnet: k.magnetT > 0, drift: k.driftT > 0, emote: k.emote,
      speed: Math.hypot(k.vx, k.vz), steer: k.steer, octo: k.octoT > 0,
    }));
  }
  function guestView(): ViewKart[] {
    const { prev, curr } = snapRef.current;
    const roster = rosterRef.current;
    if (!curr) return roster.map((r, i) => ({
      idx: i, name: r.name, color: colorFor(i), x: Math.cos(i) * 640, z: Math.sin(i) * 640, y: 0,
      angle: 0, hp: 100, alive: true, kills: 0, deaths: 0, weapon: "none" as Weapon, ammo: 0,
      shield: false, boost: false, magnet: false, drift: false, emote: -1, speed: 0, steer: 0, octo: false,
    }));
    const renderAt = performance.now() - clamp(45 + pingRef.current * 0.35, 50, 220);
    let alpha = 1;
    if (prev && curr.at > prev.at) alpha = clamp((renderAt - prev.at) / (curr.at - prev.at), 0, 1.35);
    return curr.k.map((c, i) => {
      const p = prev?.k[i] || c;
      const lerp = (a: number, b: number) => a + (b - a) * alpha;
      const angP = p[3] / 1000, angC = c[3] / 1000;
      return {
        idx: i, name: roster[i]?.name || `Kart ${i + 1}`, color: colorFor(i),
        x: lerp(p[0], c[0]), z: lerp(p[1], c[1]), y: lerp(p[2], c[2]),
        angle: angP + angDiff(angC, angP) * alpha,
        hp: c[4], alive: c[5] === 1, kills: c[6], deaths: c[7],
        weapon: CODE_WEAPON[c[8]] || "none", ammo: c[9],
        shield: (c[10] & 1) !== 0, boost: (c[10] & 2) !== 0, magnet: (c[10] & 4) !== 0,
        drift: (c[10] & 8) !== 0, emote: c[11], speed: c[12], steer: 0, octo: (c[10] & 16) !== 0,
      };
    });
  }
  function menuView(t: number): ViewKart[] {
    const names = [nameRef.current || "Player", ...BOT_NAMES.slice(0, 5)];
    return names.map((n, i) => {
      if (i === 0) {
        return {
          idx: 0, name: n, color: SKINS[skinRef.current]?.color || KART_COLORS[0],
          x: 40, z: 820, y: 0, angle: Math.PI + Math.sin(t * 0.45) * 0.10,
          hp: 100, alive: true, kills: 0, deaths: 0,
          weapon: "none" as Weapon, ammo: 0, shield: false, boost: false, magnet: false,
          drift: false, emote: -1, speed: 0, steer: Math.sin(t * 0.45) * 0.25, octo: false,
        };
      }
      const a = ((i - 1) / 5) * Math.PI * 2 + t * 0.16;
      const botColor = KART_COLORS[i] === (SKINS[skinRef.current]?.color || "") ? KART_COLORS[(i + 3) % TOTAL] : KART_COLORS[i];
      return {
        idx: i, name: n, color: botColor, x: Math.cos(a) * 400, z: Math.sin(a) * 400, y: 0,
        angle: a + Math.PI / 2, hp: 100, alive: true, kills: 0, deaths: 0,
        weapon: "none" as Weapon, ammo: 0, shield: false, boost: false, magnet: false,
        drift: false, emote: -1, speed: 95, steer: 0.3, octo: false,
      };
    });
  }
  function boardOf(view: ViewKart[]): BoardRow[] {
    return view.map((v) => ({ idx: v.idx, name: v.name, color: v.color, kills: v.kills, deaths: v.deaths, hp: Math.round(v.hp), alive: v.alive }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }
  function finishRace(view: ViewKart[]) {
    const rows = boardOf(view);
    setResults(rows);
    if (!rewardedRef.current) {
      rewardedRef.current = true;
      const meRow = rows.find((r) => r.idx === myIdxRef.current);
      const rank = rows.findIndex((r) => r.idx === myIdxRef.current) + 1;
      const ko = meRow?.kills ?? 0;
      const coins = 20 + ko * 15 + (rank === 1 ? 50 : rank === 2 ? 25 : rank === 3 ? 10 : 0);
      const xp = 30 + ko * 20 + (rank === 1 ? 40 : 0);
      const gems = rank === 1 ? 1 : 0;
      setReward({ coins, xp, gems });
      const next = { ...profileRef.current, coins: profileRef.current.coins + coins, gems: profileRef.current.gems + gems, xp: profileRef.current.xp + xp };
      profileRef.current = next; setProfile(next);
      try { localStorage.setItem("playridge:kart-profile", JSON.stringify(next)); } catch {}
    }
    setScreen("over");
    audio().engine(false, 0, false);
    const winner = boardOf(view)[0];
    if (winner && winner.idx === myIdxRef.current) audio().win(); else audio().finish();
  }
  function beginRace(roster: RosterEntry[], myIdx: number, asGuest: boolean) {
    rosterRef.current = roster;
    myIdxRef.current = myIdx;
    startedRef.current = true;
    snapRef.current = { prev: null, curr: null };
    pendingEvRef.current = [];
    setFeed([]); setBanner(null); setToast(null); setPaused(false); setReward(null); rewardedRef.current = false;
    lastCountRef.current = 9;
    if (!asGuest) simRef.current = createSim(roster, diffRef.current);
    else simRef.current = null;
    const sc = sceneRef.current;
    if (sc) {
      const a = (myIdx / TOTAL) * Math.PI * 2 - Math.PI / 2;
      sc.camHeading = Math.atan2(-Math.sin(a), -Math.cos(a));
      sc.camPos.set(Math.cos(a) * 960, 230, Math.sin(a) * 960);
    }
    audio().ensure(); audio().music(true);
    setScreen("play");
  }
  function showLoadingThen(fn: () => void, ms = 900) {
    setBooting(true);
    if (bootTimerRef.current) clearTimeout(bootTimerRef.current);
    bootTimerRef.current = setTimeout(() => { setBooting(false); fn(); }, ms);
  }
  function startOffline() {
    goLandscape();
    showLoadingThen(() => startOfflineNow());
  }
  function startOfflineNow() {
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    const bots = [...BOT_NAMES].sort(() => Math.random() - 0.5).slice(0, TOTAL - 1);
    const roster: RosterEntry[] = [
      { id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), bot: false },
      ...bots.map((n, i) => ({ id: `bot-${i}`, name: n, bot: true })),
    ];
    setRole("offline"); roleRef.current = "offline";
    beginRace(roster, 0, false);
  }
  function topic() { return `playridge/kart/${codeRef.current}/msg`; }
  function publish(obj: unknown) { mqttRef.current?.publish(topic(), JSON.stringify(obj)); }
  function connectMqtt(onOpen: () => void) {
    mqttRef.current?.close();
    const mqtt = new MiniMqtt();
    mqttRef.current = mqtt;
    mqtt.onFail = () => setStatus("Waiting for players…");
    mqtt.onOpen = () => { mqtt.subscribe(topic()); onOpen(); };
    mqtt.onMsg = (_t, payload) => {
      let m: Record<string, unknown>;
      try { m = JSON.parse(payload) as Record<string, unknown>; } catch { return; }
      handleMsg(m);
    };
    mqtt.connect();
  }
  function createRoom() {
    goLandscape();
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    codeRef.current = code; setRoomCode(code);
    setRole("host"); roleRef.current = "host";
    startedRef.current = false;
    const me: Member = { id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12) };
    membersRef.current = [me]; setMembers([me]); setRoomMessages([]);
    setStatus("Connecting…"); setScreen("room");
    connectMqtt(() => setStatus("Room ready — share the code!"));
  }
  function joinRoom() {
    goLandscape();
    let code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      const entered = window.prompt("Enter the 6-character room code") || "";
      code = entered.trim().toUpperCase(); setJoinCode(code);
      if (code.length !== 6) { setStatus("Enter the 6-character room code"); return; }
    }
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    codeRef.current = code; setRoomCode(code);
    setRole("guest"); roleRef.current = "guest";
    startedRef.current = false;
    membersRef.current = []; setMembers([]); setRoomMessages([]);
    setStatus("Connecting…"); setScreen("room");
    let tries = 0;
    connectMqtt(() => {
      setStatus("Joining room…");
      const sendJoin = () => {
        if (membersRef.current.some((x) => x.id === myIdRef.current)) return;
        if (++tries > 9) { setStatus("Room not found — check the code"); return; }
        publish({ type: "join", id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12) });
        setTimeout(sendJoin, 1600);
      };
      sendJoin();
    });
  }
  function sendRoomChat() {
    const text = roomChat.trim().slice(0, 120); if (!text) return;
    setRoomMessages((prev) => [...prev.slice(-29), { name: (nameRef.current || "Player").slice(0, 12), text }]);
    publish({ type: "chat", from: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), text });
    setRoomChat(""); audio().ensure(); audio().click();
  }
  function hostStart() {
    goLandscape();
    if (roleRef.current !== "host") return;
    showLoadingThen(() => hostStartNow());
  }
  function hostStartNow() {
    audio().ensure(); audio().click();
    const humans: RosterEntry[] = membersRef.current.map((m) => ({ id: m.id, name: m.name, bot: false }));
    const bots = [...BOT_NAMES].sort(() => Math.random() - 0.5)
      .slice(0, TOTAL - humans.length)
      .map((n, i) => ({ id: `bot-${i}`, name: n, bot: true }));
    const roster = [...humans, ...bots];
    publish({ type: "start", roster, diff: diffRef.current });
    beginRace(roster, 0, false);
  }
  function leaveToMenu(msg = "") {
    if (mqttRef.current && codeRef.current) publish({ type: "leave", id: myIdRef.current });
    mqttRef.current?.close(); mqttRef.current = null;
    codeRef.current = ""; setRoomCode("");
    membersRef.current = []; setMembers([]);
    startedRef.current = false; simRef.current = null;
    setRole("offline"); roleRef.current = "offline";
    setPaused(false); setStatus(msg); setScreen("menu");
    audio().engine(false, 0, false); audio().music(false);
  }
  function handleMsg(m: Record<string, unknown>) {
    const type = m.type as string;
    if (type === "chat" && m.from !== myIdRef.current) {
      const text = String(m.text || "").slice(0, 120); if (!text) return;
      setRoomMessages((prev) => [...prev.slice(-29), { name: String(m.name || "Player").slice(0, 12), text }]);
      audio().pickup(); return;
    }
    if (type === "ping" && m.from !== myIdRef.current) { publish({ type: "pong", to: m.from, t: m.t }); return; }
    if (type === "pong" && m.to === myIdRef.current) { const rtt = Math.max(1, Math.round(performance.now() - Number(m.t))); pingEmaRef.current = pingEmaRef.current ? pingEmaRef.current * 0.5 + rtt * 0.5 : rtt; pingRef.current = Math.round(pingEmaRef.current); setPing(pingRef.current); return; }
    if (roleRef.current === "host") {
      if (type === "join") {
        const id = m.id as string, nm = String(m.name || "Player").slice(0, 12);
        if (membersRef.current.some((x) => x.id === id)) {
          publish({ type: "welcome", to: id, members: membersRef.current });
          return;
        }
        if (startedRef.current) { publish({ type: "error", to: id, msg: "Race already started" }); return; }
        if (membersRef.current.length >= TOTAL) { publish({ type: "error", to: id, msg: "Room full" }); return; }
        membersRef.current = [...membersRef.current, { id, name: nm }];
        setMembers(membersRef.current);
        publish({ type: "welcome", to: id, members: membersRef.current });
        publish({ type: "lobby", members: membersRef.current });
        audio().pickup();
      } else if (type === "input" && simRef.current) {
        const idx = rosterRef.current.findIndex((r) => r.id === m.from);
        if (idx > 0 && simRef.current.karts[idx]) {
          simRef.current.karts[idx].input = {
            mx: Number(m.mx) || 0, my: Number(m.my) || 0,
            fire: !!m.fire, drift: !!m.drift, jump: !!m.jump, horn: !!m.horn,
            steer: Math.max(-1, Math.min(1, Number(m.steer) || 0)), gas: !!m.gas, brake: !!m.brake,
          };
        }
      } else if (type === "leave") {
        const id = m.id as string;
        membersRef.current = membersRef.current.filter((x) => x.id !== id);
        setMembers(membersRef.current);
        const idx = rosterRef.current.findIndex((r) => r.id === id);
        if (startedRef.current && simRef.current && idx > 0) {
          simRef.current.karts[idx].bot = true;
          simRef.current.karts[idx].personality = "aggressive";
          pushFeed(`${rosterRef.current[idx].name} left — bot took over`, "#94a3b8");
        } else publish({ type: "lobby", members: membersRef.current });
      }
    } else if (roleRef.current === "guest") {
      if (type === "welcome" && m.to === myIdRef.current) {
        membersRef.current = m.members as Member[]; setMembers(membersRef.current);
        setStatus("Joined! Waiting for host to start…");
        audio().pickup();
      } else if (type === "lobby") {
        membersRef.current = m.members as Member[]; setMembers(membersRef.current);
      } else if (type === "error" && m.to === myIdRef.current) {
        leaveToMenu(String(m.msg || "Could not join"));
      } else if (type === "start") {
        const roster = m.roster as RosterEntry[];
        const myIdx = roster.findIndex((r) => r.id === myIdRef.current);
        if (myIdx < 0) return;
        diffRef.current = (m.diff as Difficulty) || "Medium";
        beginRace(roster, myIdx, true);
      } else if (type === "state") {
        const snap: Snap = {
          at: performance.now(), t: Number(m.t), el: Number(m.el), count: Number(m.count),
          tadga: m.tadga === 1, k: m.k as number[][], p: m.p as number[][], pk: m.pk as number[][],
        };
        snapRef.current = { prev: snapRef.current.curr, curr: snap };
        const evs = (m.ev as Ev[]) || [];
        if (evs.length) processEvents(evs);
      } else if (type === "over") {
        finishRace(guestView());
      } else if (type === "leave" && m.id !== myIdRef.current) {
        const host = membersRef.current[0];
        if (host && m.id === host.id) leaveToMenu("Host left the room");
      }
    }
  }
  function broadcastState() {
    const sim = simRef.current;
    if (!sim) return;
    publish({
      type: "state",
      t: Math.round(sim.timeLeft * 10) / 10,
      el: Math.round(sim.elapsed * 100) / 100,
      count: Math.round(sim.countT * 100) / 100,
      tadga: sim.tadgaT > 0 ? 1 : 0,
      k: sim.karts.map((k) => [
        Math.round(k.x), Math.round(k.z), Math.round(k.y), Math.round(k.angle * 1000),
        Math.round(Math.max(0, k.hp)), k.alive ? 1 : 0, k.kills, k.deaths,
        WEAPON_CODE[k.weapon], k.ammo,
        (k.shieldT > 0 ? 1 : 0) | (k.boostT > 0 ? 2 : 0) | (k.magnetT > 0 ? 4 : 0) | (k.driftT > 0 ? 8 : 0) | (k.octoT > 0 ? 16 : 0),
        k.emote, Math.round(Math.hypot(k.vx, k.vz)),
      ]),
      p: sim.projs.slice(0, 44).map((p) => [
        Math.round(p.x), Math.round(p.z), Math.round(p.y),
        p.kind === "bullet" ? 0 : p.kind === "rocket" ? 1 : 2,
        Math.round(p.angle * 1000), p.owner,
      ]),
      pk: sim.pickups.map((p) => [Math.round(p.x), Math.round(p.z), p.active ? PICK_CODE[p.kind] : -1]),
      ev: pendingEvRef.current.splice(0, pendingEvRef.current.length),
    });
  }

  useEffect(() => {
    silence();
    const checkPortrait = () => { const p = window.innerHeight > window.innerWidth && window.innerWidth <= 920; portraitRef.current = p; setPortrait(p); };
    checkPortrait();
    window.addEventListener("resize", checkPortrait);
    window.addEventListener("orientationchange", checkPortrait);
    const firstTap = () => { if (Math.min(window.innerWidth, window.innerHeight) <= 920 && !(document.fullscreenElement && window.innerWidth > window.innerHeight)) goLandscape(); };
    window.addEventListener("pointerdown", firstTap);
    bootTimerRef.current = setTimeout(() => setBooting(false), 1900);
    try {
      const savedName = localStorage.getItem("playridge:kart-name");
      if (savedName) setName(savedName);
      const savedAccount = localStorage.getItem("playridge:kart-account");
      if (savedAccount) { try { const ac = JSON.parse(savedAccount); if (ac && ac.provider && ac.name) { setAccount(ac); setName(ac.name); if (ac.email) setAuthEmail(ac.email); } } catch {} }
      const savedProfile = localStorage.getItem("playridge:kart-profile");
      if (savedProfile) { try { const pr = JSON.parse(savedProfile); if (pr && typeof pr.coins === "number") { setProfile(pr); profileRef.current = pr; } } catch {} }
      const savedWheel = Number(localStorage.getItem("playridge:kart-wheel"));
      if (Number.isInteger(savedWheel) && savedWheel >= 0 && savedWheel < WHEELS.length) { setWheel(savedWheel); setPreviewWheel(savedWheel); wheelRef.current = savedWheel; }
      const savedSkin = Number(localStorage.getItem("playridge:kart-skin"));
      if (Number.isInteger(savedSkin) && savedSkin >= 0 && savedSkin < SKINS.length) { setSkin(savedSkin); setPreviewSkin(savedSkin); skinRef.current = savedSkin; }
      const m = localStorage.getItem("kp:muted") === "1";
      setMuted(m); audio().muted = m;
      const savedSettings = localStorage.getItem("playridge:kart-settings");
      if (savedSettings) { try { const st = JSON.parse(savedSettings); if (typeof st.musicVol === "number") setMusicVol(st.musicVol); if (typeof st.soundVol === "number") setSoundVol(st.soundVol); if (typeof st.controlSize === "number") setControlSize(st.controlSize); if (typeof st.language === "string") setLanguage(st.language); audio().setVolumes((st.musicVol ?? 72) / 100, (st.soundVol ?? 85) / 100); } catch {} }
    } catch {}
    const container = containerRef.current!;
    const scene = new Scene3D(container);
    sceneRef.current = scene;
    try { const sm = localStorage.getItem("playridge:kart-map"); if (sm === "desert" || sm === "candy" || sm === "snow") { setMapTheme(sm); mapRef.current = sm; scene.setMap(sm); } } catch {}
    const doResize = () => scene.resize(container.clientWidth, container.clientHeight);
    doResize();
    const ro = new ResizeObserver(doResize);
    ro.observe(container);
    let raf = 0, last = performance.now(), hudT = 0, netT = 0, menuT = 0, fpsT = 0, physAcc = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const rawDt = (now - last) / 1000;
      fpsRef.current = fpsRef.current * 0.92 + (1 / Math.max(rawDt, 0.001)) * 0.08;
      const dt = clamp(rawDt, 0.001, 0.1);
      last = now;
      fpsT += dt;
      if (fpsT > 2.5) { fpsT = 0; if (fpsRef.current < 45) scene.stepDownPixelRatio(); }
      const scr = screenRef.current;
      const sim = simRef.current;
      let view: ViewKart[];
      let projs: ProjView[] = [];
      let picks: PickView[] = PICK_SPOTS.map((p) => ({ x: p.x, z: p.z, kind: p.kind, active: true }))
        .concat([{ x: 0, z: -760, kind: "surprise" as PickupKind, active: true }]);
      let elapsed = menuT, countT = 0, timeLeft = RACE_TIME, tadga = false;
      if (scr === "play" || scr === "over") {
        if (roleRef.current === "guest") {
          const curr = snapRef.current.curr;
          view = guestView();
          if (curr) {
            elapsed = curr.el + (now - curr.at) / 1000;
            countT = Math.max(0, curr.count - (now - curr.at) / 1000);
            timeLeft = Math.max(0, curr.t - (now - curr.at) / 1000);
            tadga = curr.tadga;
            projs = curr.p.map((p) => ({
              x: p[0], z: p[1], y: p[2],
              kind: p[3] === 0 ? "bullet" : p[3] === 1 ? "rocket" : "mine",
              angle: p[4] / 1000, owner: p[5],
            } as ProjView));
            picks = curr.pk.map((p) => ({
              x: p[0], z: p[1], kind: CODE_PICK[Math.max(0, p[2])] || "rocket", active: p[2] >= 0,
            }));
          }
          netT -= dt;
          if (netT <= 0 && scr === "play" && !pausedRef.current) {
            netT = pingRef.current > 180 ? 1 / 10 : 1 / 20;
            const inp = localInput();
            publish({ type: "input", from: myIdRef.current, ...inp });
          }
        } else if (sim) {
          if (scr === "play" && !pausedRef.current) {
            sim.karts[myIdxRef.current].input = localInput();
            /* fixed 60Hz physics accumulator: same smooth movement at any FPS,
               no speed change on slow/fast screens; cap avoids spiral after tab-switch */
            physAcc = Math.min(physAcc + dt * (performance.now() < slowRef.current ? 0.35 : 1), 0.12);
            while (physAcc >= 1 / 60) { stepSim(sim, 1 / 60); physAcc -= 1 / 60; }
            if (sim.events.length) {
              const evs = sim.events.splice(0, sim.events.length);
              processEvents(evs);
              if (roleRef.current === "host") pendingEvRef.current.push(...evs);
              if (evs.some((e) => e.k === "over")) {
                if (roleRef.current === "host") { broadcastState(); publish({ type: "over" }); }
                finishRace(simView(sim));
              }
            }
            netT -= dt;
            if (roleRef.current === "host" && netT <= 0) { netT = pingRef.current > 180 ? 1 / 10 : 1 / 20; broadcastState(); }
          }
          view = simView(sim);
          projs = sim.projs.map((p) => ({ x: p.x, z: p.z, y: p.y, kind: p.kind, angle: p.angle, owner: p.owner }));
          picks = sim.pickups.map((p) => ({ x: p.x, z: p.z, kind: p.kind, active: p.active }));
          elapsed = sim.elapsed; countT = sim.phase === "count" ? sim.countT : 0;
          timeLeft = sim.timeLeft; tadga = sim.tadgaT > 0;
        } else view = menuView(menuT);
      } else {
        menuT += dt;
        view = menuView(menuT);
        elapsed = menuT;
      }
      /* countdown beeps */
      if (scr === "play" && countT > 0) {
        const c = Math.ceil(countT);
        if (c !== lastCountRef.current && c <= 3) { lastCountRef.current = c; audio().beep(false); }
      }
      /* HUD at ~8Hz */
      hudT -= dt;
      if (hudT <= 0 && roleRef.current !== "offline" && Math.floor(now / 1000) !== Math.floor((now - dt * 1000) / 1000)) publish({ type: "ping", from: myIdRef.current, t: performance.now() });
      if (hudT <= 0 && (scr === "play" || scr === "over")) {
        hudT = 0.12;
        const me = view[myIdxRef.current];
        const simKart = sim?.karts[myIdxRef.current];
        setBoard(boardOf(view)); setFps(Math.min(60,Math.round(fpsRef.current))); 
        setHud({
          time: timeLeft, count: countT, hp: Math.round(me?.hp ?? 100),
          weapon: me?.weapon ?? "none", ammo: me?.ammo ?? 0,
          shield: !!me?.shield, boost: !!me?.boost, magnet: !!me?.magnet,
          tadga, alive: me?.alive ?? true,
          cd: clamp((simKart?.fireCd ?? 0) / (me?.weapon === "dhol" ? 0.85 : me?.weapon === "mine" ? 0.6 : me?.weapon === "rocket" ? 0.55 : 0.17), 0, 1),
          respawn: simKart && !simKart.alive ? Math.ceil(simKart.respawnT) : 0,
          octo: simKart ? Math.max(0, simKart.octoT) : (me?.octo ? 8 : 0),
        });
        const au = audioRef.current;
        if (au && scr === "play" && !pausedRef.current) {
          au.engine(true, clamp((me?.speed ?? 0) / 420, 0, 1.3), !!me?.boost);
        } else au?.engine(false, 0, false);
      }
      scene.sync(view, projs, picks, {
        myIdx: myIdxRef.current, elapsed,
        menu: scr === "menu" || scr === "room", heroImg: scr === "menu" && !garageRef.current, dt, countT,
        wheel: WHEELS[wheelRef.current]?.color,
      });
    };
    raf = requestAnimationFrame(loop);
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key) && screenRef.current === "play") e.preventDefault();
      if (down) inputRef.current.keys.add(key); else inputRef.current.keys.delete(key);
      if (down && key === "escape" && screenRef.current === "play") setPaused((p) => !p);
    };
    const kd = onKey(true), ku = onKey(false);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    (window as unknown as { __kartSmash: unknown }).__kartSmash = {
      state: () => {
        const sim = simRef.current;
        const view = roleRef.current === "guest" ? guestView() : sim ? simView(sim) : menuView(0);
        return {
          screen: screenRef.current, role: roleRef.current, roomCode: codeRef.current,
          members: membersRef.current, myIdx: myIdxRef.current,
          phase: sim?.phase ?? (snapRef.current.curr ? "race" : "menu"),
          timeLeft: sim ? Math.round(sim.timeLeft) : snapRef.current.curr?.t ?? RACE_TIME,
          tadga: sim ? sim.tadgaT > 0 : !!snapRef.current.curr?.tadga,
          karts: view.map((v) => ({ name: v.name, hp: Math.round(v.hp), kills: v.kills, deaths: v.deaths, alive: v.alive, weapon: v.weapon, x: Math.round(v.x), z: Math.round(v.z) })),
          projectiles: sim ? sim.projs.length : snapRef.current.curr?.p.length ?? 0,
          pickupsActive: sim ? sim.pickups.filter((p) => p.active).length : snapRef.current.curr?.pk.filter((p) => p[2] >= 0).length ?? 0,
          myWeapon: sim ? sim.karts[myIdxRef.current].weapon : "none",
          myAmmo: sim ? sim.karts[myIdxRef.current].ammo : 0,
          pickups: sim ? sim.pickups.map((p) => ({ x: Math.round(p.x), z: Math.round(p.z), kind: p.kind, active: p.active })) : [],
          octo: sim ? Math.round(Math.max(0, sim.karts[myIdxRef.current]?.octoT ?? 0) * 10) / 10 : 0,
          fps: Math.round(fpsRef.current), ping: pingRef.current,
          drawCalls: sceneRef.current?.renderer.info.render.calls ?? 0,
          triangles: sceneRef.current?.renderer.info.render.triangles ?? 0, calls: sceneRef.current?.renderer.info.render.calls ?? 0,
        };
      },
      start: () => startOffline(),
      testGift: () => { const sim = simRef.current; if (!sim) return null; const k = sim.karts[myIdxRef.current];
        const p = sim.pickups.find((q) => q.active && q.kind !== "surprise") || sim.pickups.find((q) => q.active);
        if (!p) return null; k.x = p.x; k.z = p.z; k.vx = 0; k.vz = 0; return { x: p.x, z: p.z, kind: p.kind }; },
      octopus: () => { const sim = simRef.current; if (sim) { const k = sim.karts[myIdxRef.current]; k.octoT = 8; processEvents([{ k: "octo", x: k.x, z: k.z, a: k.idx }, { k: "banner", text: "OCTO RIDER! 8s", color: "#C084FC", a: k.idx }]); } },
      createRoom: () => createRoom(),
      topView: (theme: "snow" | "desert" | "candy") => { const sc = sceneRef.current; if (sc) { sc.setMap(theme); sc.topView = true; } },
      setMap: (theme: "snow" | "desert" | "candy") => { sceneRef.current?.setMap(theme); if (sceneRef.current) sceneRef.current.topView = false; },
      finish: () => { const sim = simRef.current; if (sim) finishRace(simView(sim)); },
    };
    return () => {
      window.removeEventListener("resize", checkPortrait);
      window.removeEventListener("orientationchange", checkPortrait);
      window.removeEventListener("pointerdown", firstTap);
      if (bootTimerRef.current) clearTimeout(bootTimerRef.current);
      try { (window.screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.(); } catch {}
      try { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); } catch {}
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      mqttRef.current?.close();
      audioRef.current?.music(false);
      audioRef.current?.engine(false, 0, false);
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Real network ping: timed round-trip to own server every 2s (EMA smoothed).
     Slow internet = high ping + lag feel in online; low ping = butter smooth.
     Online MQTT pong (handleMsg) also feeds the same EMA. */
  useEffect(() => {
    let dead = false;
    const measure = async () => {
      const t0 = performance.now();
      try {
        await fetch(`${window.location.origin}/icon.svg?ping=${Date.now()}`, { method: "HEAD", cache: "no-store" });
        const rtt = Math.max(1, Math.round(performance.now() - t0));
        pingEmaRef.current = pingEmaRef.current ? pingEmaRef.current * 0.5 + rtt * 0.5 : rtt;
      } catch {
        pingEmaRef.current = pingEmaRef.current ? Math.min(999, pingEmaRef.current * 0.6 + 999 * 0.4) : 999;
      }
      if (!dead) { pingRef.current = Math.round(pingEmaRef.current); setPing(pingRef.current); }
    };
    void measure();
    const iv = setInterval(() => { void measure(); }, 2000);
    return () => { dead = true; clearInterval(iv); };
  }, []);
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 1900);
    return () => clearTimeout(t);
  }, [banner]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2100);
    return () => clearTimeout(t);
  }, [toast]);

  const saveProfile = (next: typeof profile) => {
    profileRef.current = next; setProfile(next);
    try { localStorage.setItem("playridge:kart-profile", JSON.stringify(next)); } catch {}
  };
  const signInLocal = (provider: string, displayName?: string, email?: string) => {
    const clean = (displayName || name || "Player").trim().slice(0, 12) || "Player";
    const ac = { provider, name: clean, ...(email ? { email } : {}) };
    setAccount(ac); setName(clean); setShowAuth(false); setAuthError("");
    try {
      localStorage.setItem("playridge:kart-account", JSON.stringify({ ...ac, coins: profileRef.current.coins, gems: profileRef.current.gems, xp: profileRef.current.xp, savedAt: Date.now() }));
      localStorage.setItem("playridge:kart-name", clean);
      localStorage.setItem("playridge:kart-profile", JSON.stringify(profileRef.current));
    } catch {}
    setStatus(`Signed in as ${clean} · ${profileRef.current.coins} coins saved`);
    setToast({ text: `Welcome ${clean}! Signed in with ${provider}`, color: "#A3E635", key: Date.now() });
    audio().ensure(); audio().pickup();
  };
  const signOutLocal = () => {
    try {
      const raw = localStorage.getItem("playridge:kart-account");
      const prev = raw ? JSON.parse(raw) : {};
      localStorage.setItem("playridge:kart-account-backup", JSON.stringify({ ...prev, coins: profileRef.current.coins, gems: profileRef.current.gems, xp: profileRef.current.xp, savedAt: Date.now() }));
      localStorage.removeItem("playridge:kart-account");
      localStorage.setItem("playridge:kart-profile", JSON.stringify(profileRef.current));
    } catch {}
    setAccount(null); setStatus("Signed out · coins saved on this device"); audio().click();
  };
  const submitEmailAuth = () => {
    const email = authEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthError("Enter a valid email address"); return; }
    const fromEmail = email.split("@")[0].replace(/[^a-zA-Z0-9 ]/g, " ").trim();
    signInLocal("Email", authName.trim() || (name !== "Player" ? name : fromEmail) || "Player", email);
  };
  const level = Math.floor(Math.sqrt(profile.xp / 100)) + 1;
  const levelXp = profile.xp - ((level - 1) ** 2) * 100;
  const levelNeed = (level ** 2) * 100 - ((level - 1) ** 2) * 100;
  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    audio().ensure(); audio().setMuted(m);
    try { localStorage.setItem("kp:muted", m ? "1" : "0"); } catch {}
  };
  const saveSettings = (next: { musicVol: number; soundVol: number; controlSize: number; language: string }) => {
    setMusicVol(next.musicVol); setSoundVol(next.soundVol); setControlSize(next.controlSize); setLanguage(next.language);
    audio().ensure(); audio().setVolumes(next.musicVol / 100, next.soundVol / 100);
    try { localStorage.setItem("playridge:kart-settings", JSON.stringify(next)); } catch {}
  };
  const joyHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      const inp = inputRef.current;
      inp.joyId = e.pointerId; inp.joyOx = e.clientX; inp.joyOy = e.clientY;
      const base = joyBaseRef.current, knob = joyKnobRef.current;
      if (base) { base.style.left = `${e.clientX - 54}px`; base.style.top = `${e.clientY - 54}px`; base.style.opacity = "1"; }
      if (knob) knob.style.transform = "translate(0px,0px)";
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const inp = inputRef.current;
      if (e.pointerId !== inp.joyId) return;
      let dx = e.clientX - inp.joyOx, dy = e.clientY - inp.joyOy;
      if (portraitRef.current) { const t = dx; dx = dy; dy = -t; }
      const len = Math.hypot(dx, dy), max = 44;
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      inp.joyX = dx / max; inp.joyY = dy / max;
      const knob = joyKnobRef.current;
      if (knob) knob.style.transform = `translate(${dx}px,${dy}px)`;
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const inp = inputRef.current;
      if (e.pointerId !== inp.joyId) return;
      inp.joyId = -1; inp.joyX = 0; inp.joyY = 0;
      const base = joyBaseRef.current, knob = joyKnobRef.current;
      if (base) base.style.opacity = "0.55";
      if (knob) knob.style.transform = "translate(0px,0px)";
    },
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) => {
      const inp = inputRef.current;
      if (e.pointerId !== inp.joyId) return;
      inp.joyId = -1; inp.joyX = 0; inp.joyY = 0;
    },
  };
  const holdBtn = (field: "fire" | "drift" | "jump" | "horn") => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      inputRef.current[field] = true;
      audio().ensure();
    },
    onPointerUp: () => { inputRef.current[field] = false; },
    onPointerCancel: () => { inputRef.current[field] = false; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const steerBtn = (dir: number) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); inputRef.current.steer = dir; audio().ensure(); },
    onPointerUp: () => { if (inputRef.current.steer === dir) inputRef.current.steer = 0; },
    onPointerCancel: () => { if (inputRef.current.steer === dir) inputRef.current.steer = 0; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const gasBtn = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); inputRef.current.gas = true; audio().ensure(); },
    onPointerUp: () => { inputRef.current.gas = false; },
    onPointerCancel: () => { inputRef.current.gas = false; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  const brakeBtn = {
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); inputRef.current.brake = true; audio().ensure(); },
    onPointerUp: () => { inputRef.current.brake = false; },
    onPointerCancel: () => { inputRef.current.brake = false; },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
  const weaponLabel = hud.weapon === "none" ? "Gift box looto" : PICK_LABEL[hud.weapon as PickupKind];
  const myRank = board.findIndex((b) => b.idx === myIdxRef.current) + 1;

  return (
    <main className="ks-root" style={{ "--ks-ctl": controlSize / 100 } as React.CSSProperties}>
      <div ref={containerRef} className="ks-canvas" />
      <div className={`ks-vignette ${hud.tadga && screen === "play" ? "ks-tadga-vig" : ""}`} />

      {/* top bar — reference HUD: blue/white pills */}
      {screen === "play" ? (
        <div className="ks-hud-top">
          <div className="ks-hud-left">
            <div className="ks-pos-pill"><span className="ks-pos-icon"><Star size={11} fill="#1D7FE0" color="#1D7FE0" /><span className="ks-podium-person"/></span>{myRank > 0 ? `${myRank}${myRank === 1 ? "st" : myRank === 2 ? "nd" : myRank === 3 ? "rd" : "th"}` : "–"}<span>/ {board.length || TOTAL}</span></div>
            <div className="ks-board">
              {[...board.slice(0,3), null, (board.findIndex((b)=>b.idx===myIdxRef.current)>2 ? board[board.findIndex((b)=>b.idx===myIdxRef.current)] : board[3])].filter((b)=>b!==undefined).map((b) => b===null ? <div key="dots" className="ks-board-dots">•••••••</div> : (
                <div key={b.idx} className={`ks-board-row ${b.idx === myIdxRef.current ? "ks-board-me" : ""} ${!b.alive ? "ks-board-dead" : ""}`}>
                  <span className="ks-lvl-badge">{b.idx===myIdxRef.current?level:[137,3,24,16,8,42][b.idx%6]}</span>
                  <span className="ks-board-name">{b.name}</span>
                  <b>{b.kills}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="ks-hud-centre">
            <div className="ks-health-pill">
              <Heart size={34} fill="#ffffff" color="#1D7FE0" strokeWidth={2.6} />
              <div className="ks-hpbar"><i style={{ width: `${hud.hp}%`, background: hud.hp > 22 ? "#ffffff" : "#FF3355" }} /></div>
              <b>{hud.hp}</b>
              {hud.shield && <Shield size={14} color="#B97E00" />}
              {hud.boost && <Zap size={14} color="#65A30D" />}
              {hud.magnet && <Magnet size={14} color="#9333EA" />}
            </div>
            <div className={`ks-timer ${hud.time <= 30 ? "ks-timer-low" : ""}`}>
              <span className="ks-clock"><Timer size={20} /></span> {Math.ceil(hud.time)}
              <span className="ks-info-badge">i</span>{hud.tadga && <span className="ks-tadga-tag">TADGA x2</span>}
            </div>
          </div>
          <div className="ks-hud-right"><div className="ks-hud-icons">
            <button className="ks-sqbtn" aria-label="League"><ShieldCheck size={18} /></button>
            <button className="ks-sqbtn ks-boost-btn" aria-label="XP booster"><span>1x</span></button>
            <button className="ks-sqbtn" aria-label="Add friend"><UserPlus size={18} /></button>
            <button className="ks-sqbtn" aria-label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>{muted ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
            <button className="ks-sqbtn" aria-label="Settings" onClick={() => { audio().click(); setPaused(true); }}><Settings size={18} /></button>
          </div><div className="ks-fps">FPS: {fps}<br/><span style={{color: ping<=80?"#4ADE80":ping<=180?"#FACC15":"#F87171"}}>PING: {ping||"…"}{ping>180?" LAG":""}</span></div></div>
        </div>
      ) : screen === "menu" ? null : (
        <div className="ks-topbar">
          <div className="ks-top-left">
            <Link href="/" className="ks-iconbtn" aria-label="PlayRidge home"><Home size={20} /></Link>
            <button className="ks-iconbtn" aria-label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
              {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
          </div>
        </div>
      )}

      {screen === "play" && feed.length > 0 && (
        <div className="ks-feed">
          {feed.map((f) => <div key={f.id} className="ks-feed-row" style={{ borderColor: f.color }}>{f.text}</div>)}
        </div>
      )}
      {screen === "play" && hud.octo > 0 && (
        <div className="ks-octo-chip"><img src="/kart/octopus-kart.png" alt="" draggable={false} /><b>OCTO RIDER</b><span>{Math.ceil(hud.octo)}s</span></div>
      )}
      {banner && screen === "play" && (
        <div key={banner.key} className="ks-banner" style={{ color: banner.color }}>{banner.text}</div>
      )}
      {toast && (
        <div key={toast.key} className="ks-toast" style={{ borderColor: toast.color, color: toast.color }}>{toast.text}</div>
      )}
      {screen === "play" && hud.count > 0 && (
        <div className="ks-count">{Math.ceil(hud.count)}</div>
      )}
      {screen === "play" && !hud.alive && (
        <div className="ks-respawn">SMASHED!<span>Respawning in {hud.respawn}…</span></div>
      )}

      {/* touch controls — left/right steering + one big weapon button */}
      {screen === "play" && !paused && (
        <>
          <button className="ks-steer-btn ks-steer-l" aria-label="Steer left" {...steerBtn(-1)}><ChevronLeft strokeWidth={4.5} /></button>
          <button className="ks-steer-btn ks-steer-r" aria-label="Steer right" {...steerBtn(1)}><ChevronRight strokeWidth={4.5} /></button>
          <button className="ks-pedal ks-pedal-l" aria-label="Brake reverse" {...brakeBtn}><span>{Array.from({length:7}).map((_,i)=><i key={i}/>)}</span></button>
          <button className="ks-pedal ks-pedal-r" aria-label="Gas accelerate" {...gasBtn}><span>{Array.from({length:7}).map((_,i)=><i key={i}/>)}</span></button>
          <button className={`ks-weapon-btn ${hud.weapon === "none" ? "ks-weapon-dim" : ""}`} aria-label={`Fire ${weaponLabel}`} {...holdBtn("fire")}
            style={{ background: `conic-gradient(rgba(13,60,110,.35) ${hud.cd * 360}deg, transparent ${hud.cd * 360}deg), radial-gradient(circle at 50% 42%,rgba(165,180,252,.88),rgba(99,116,232,.78) 72%)` }}>
            {hud.weapon === "none"
              ? <Gift className="ks-weapon-gift" strokeWidth={2.2} />
              : <img className="ks-weapon-img" src={WEAPON_IMG[hud.weapon]} alt="" draggable={false} />}
            {hud.shield && <img className="ks-shield-img" src={WEAPON_IMG.shield} alt="" draggable={false} />}
            <span className="ks-ammo">{hud.ammo}</span>
          </button>
        </>
      )}

      {/* menu — v10 user screenshot layout, own name/artwork */}
      {screen === "menu" && !showGarage && (
        <div className="ks-menu ks-home10">
          <div className="ks-economy">
            <span className="ks-eco-level"><b>{level}</b> Level Up!</span>
            <span className="ks-eco-season">RIDGE SEASON<b>0/30</b></span>
            <span className="ks-eco-pill"><Gift size={21} color="#F97316" /> 1</span>
            <span className="ks-eco-pill"><Coins size={22} color="#D97706" fill="#FDE047" /> {profile.coins}</span>
            <span className="ks-eco-pill"><Gem size={21} color="#059669" fill="#34D399" /> {profile.gems}</span>
            <button className="ks-eco-shop" onClick={() => { setPreviewSkin(skin); setPreviewWheel(wheel); setShowGarage(true); audio().ensure(); audio().click(); }}><ShoppingBag size={21} /> Shop</button>
          </div>
          <div className="ks-home-left">
            <div className="ks-namebox">
              <input className="ks-name10" value={name} maxLength={12} placeholder="Your name" onChange={(e) => setName(e.target.value)} aria-label="Your name" />
              <span>Aa</span>
            </div>
            <button className="ks-customize10" onClick={() => { setPreviewSkin(skin); setPreviewWheel(wheel); setShowGarage(true); audio().ensure(); audio().click(); }}>
              <Wrench size={20} /> Customize
            </button>
            {account ? (
              <button className="ks-signout10" onClick={signOutLocal}>Sign Out</button>
            ) : (
              <button className="ks-signout10 ks-signin10" onClick={() => { setAuthName(name === "Player" ? "" : name); setAuthError(""); setShowAuth(true); audio().ensure(); audio().click(); }}>
                <LogIn size={18} /> Sign In / Sign Up
              </button>
            )}
            {account && <div className="ks-account10">{account.provider} account · {profile.coins} coins saved</div>}
            {status && <div className="ks-status">{status}</div>}
          </div>
          <div className="ks-news10">
            <div className="ks-news-tabs"><span className="on"><UsersRound size={16} /><i><Info size={11} strokeWidth={3.2} /></i></span><span><Newspaper size={16} /></span><span><Video size={16} /><i><Info size={11} strokeWidth={3.2} /></i></span></div>
            <div className="ks-news-row"><PartyPopper size={16} /> PlayRidge Winter Event</div>
            <div className="ks-news-row"><Trophy size={16} color="#FDE047" /> Kart Smash is live</div>
            <div className="ks-news-row"><Gift size={16} color="#FDBA74" /> Daily Garage rewards</div>
            <div className="ks-news-row"><Snowflake size={16} color="#BAE6FD" /> Snow Ridge season</div>
          </div>
          <div className="ks-right-pills ks-right10">
            <span><b className="ks-pill-ico spin"><Disc3 size={30} /></b> Ridge Spin <i><Info size={11} strokeWidth={3.2} /></i></span>
            <span><b className="ks-pill-ico wheel"><Sparkles size={27} color="#fff" /></b> Free <i><Info size={11} strokeWidth={3.2} /></i></span>
            <span><b className="ks-pill-ico watchico"><CircleHelp size={30} /></b> Watch <i><Info size={11} strokeWidth={3.2} /></i></span>
            <span><b className="ks-pill-ico boost">1x</b> Come back tomorrow! <i><Info size={11} strokeWidth={3.2} /></i></span>
            <span><b className="ks-pill-ico gem"><Gem size={27} fill="#34D399" color="#059669" /></b> {profile.gems} Gems <i><Info size={11} strokeWidth={3.2} /></i></span>
            <span><b className="ks-pill-ico noads"><Ban size={28} color="#DC2626" /></b> Remove Ads! <i><Info size={11} strokeWidth={3.2} /></i></span>
          </div>
          <div className="ks-logo22" aria-label="Kart Smash Ridge — Play at the Top"><img src="/kart/logo.png" alt="Kart Smash Ridge" draggable={false} /></div>
          <div className="ks-hero22" aria-hidden="true"><img src="/kart/hero-kart.png" alt="" draggable={false} /></div>
          <div className="ks-preview" aria-hidden="true" />
          <div className="ks-lobby-bottom ks-bottom10">
            <div className="ks-playrow10">
              <button className="ks-play-big ks-play10" onClick={startOffline}><Play size={34} fill="currentColor" /> PLAY</button>
              <button className="ks-play-seg10" aria-label="Mode" onClick={() => { audio().click(); setStatus("Free For All · 3 mins"); }}><span className="ks-tri10" /></button>
            </div>
            <div className="ks-joinrow">
              <button className="ks-online ks-online-sm" onClick={createRoom}>Create</button>
              <button className="ks-join" onClick={joinRoom}>Join</button>
              <button className="ks-map30" aria-label="Change map" onClick={() => { const next = mapTheme === "snow" ? "desert" : mapTheme === "desert" ? "candy" : "snow"; setMapTheme(next); mapRef.current = next; sceneRef.current?.setMap(next); try { localStorage.setItem("playridge:kart-map", next); } catch {} audio().ensure(); audio().click(); }}>{mapTheme === "snow" ? "Snow" : mapTheme === "desert" ? "Desert" : "Candy"} Map</button>
            </div>
          </div>
          <div className="ks-home-icons10">
            <Link href="/" aria-label="PlayRidge home"><Globe size={22} /><small>IN</small></Link>
            <button aria-label="Settings" onClick={() => { setShowSettings(true); audio().ensure(); audio().click(); }}><Settings size={23} /></button>
            <button aria-label="Sound" onClick={toggleMute}>{muted ? <VolumeX size={22} /> : <MessageCircle size={22} />}</button>
            <span className="ks-brand10">PlayRidge</span>
          </div>
          <div className="ks-version10">Kart Smash Ridge · PlayRidge</div>
        </div>
      )}

      {/* sign in / sign up — local account, no OAuth credentials */}
      {screen === "menu" && showAuth && (
        <div className="ks-auth-backdrop" onClick={() => setShowAuth(false)}>
          <div className="ks-auth-modal" role="dialog" aria-modal="true" aria-label="Sign in" onClick={(e) => e.stopPropagation()}>
            <button className="ks-auth-x" aria-label="Close sign in" onClick={() => setShowAuth(false)}><X size={22} strokeWidth={3.2} /></button>
            <div className="ks-auth-title">Sign In</div>
            <button className="ks-auth-btn" onClick={() => signInLocal("Google")}>
              <span className="ks-google-g">G</span> Sign in with Google
            </button>
            <button className="ks-auth-btn ks-auth-apple" onClick={() => signInLocal("Apple")}>
              <Apple size={21} fill="currentColor" /> Sign in with Apple
            </button>
            <button className="ks-auth-btn ks-auth-discord" onClick={() => signInLocal("Discord")}>
              <Gamepad2 size={22} /> Sign in with Discord
            </button>
            {authError && <div className="ks-auth-error">{authError}</div>}
            <button className="ks-auth-email-btn" onClick={() => signInLocal("Email")}>
              <Mail size={20} /> Sign in with Email
            </button>
          </div>
        </div>
      )}

      {/* online room — GPT result/room/settings layout, real members + chat */}
      {screen === "room" && (
        <div className="ks-room29">
          <div className="ks-room29-card">
            <div className="ks-room29-head">
              <div>
                <div className="ks-room29-eyebrow">PLAYRIDGE MULTIPLAYER</div>
                <div className="ks-room29-title"><Users size={26} /> ONLINE ROOM</div>
                <div className="ks-room29-sub">Invite your crew and get ready to smash.</div>
              </div>
              <button className="ks-room29-code" onClick={() => {
                try { void navigator.clipboard.writeText(roomCode); } catch {}
                setCopied(true); setTimeout(() => setCopied(false), 1600);
              }}>
                <span>ROOM CODE</span>
                <b>{roomCode} {copied ? <Check size={19} /> : <Copy size={19} />}</b>
                <small>{copied ? "Copied!" : "Tap code to copy"}</small>
              </button>
            </div>
            <div className="ks-room29-grid">
              <div>
                <div className="ks-room29-sec"><span><Users size={18} /> PLAYERS <b>{members.length}/{TOTAL}</b></span><span className="ks-room29-online"><i /> ROOM ONLINE</span></div>
                <div className="ks-room29-slots">
                  {Array.from({ length: TOTAL }).map((_, i) => {
                    const m = members[i];
                    return m ? (
                      <div key={m.id} className={`ks-room29-slot ${m.id === myIdRef.current ? "ks-room29-you" : ""}`}>
                        <span className="ks-room29-avatar" style={{ background: KART_COLORS[i % TOTAL] }}>{m.name.slice(0, 1).toUpperCase()}</span>
                        <span className="ks-room29-pname"><b>{m.name}</b><small>LEVEL {m.id === myIdRef.current ? level : [18, 14, 12, 9, 7, 6][i % 6]}</small></span>
                        <span className="ks-room29-ready">{i === 0 ? "HOST" : m.id === myIdRef.current ? "YOU" : "READY"}</span>
                      </div>
                    ) : (
                      <div key={`bot-${i}`} className="ks-room29-slot ks-room29-empty">
                        <span className="ks-room29-avatar ks-room29-botav"><Gauge size={18} /></span>
                        <span className="ks-room29-pname"><b>Bot slot</b><small>WAITING FOR PLAYER</small></span>
                        <span className="ks-room29-ready ks-room29-wait">OPEN</span>
                      </div>
                    );
                  })}
                </div>
                {status && <div className="ks-room29-status">{status}</div>}
                {role === "host" ? (
                  <button className="ks-room29-start" onClick={hostStart}><Play size={23} fill="currentColor" /> START GAME</button>
                ) : (
                  <div className="ks-room29-waiting">Waiting for host to start…</div>
                )}
              </div>
              <div className="ks-room29-chat">
                <div className="ks-room29-sec"><span><MessageCircle size={18} /> ROOM CHAT</span></div>
                <div className="ks-room29-messages">
                  {roomMessages.length === 0
                    ? <div className="ks-room29-nomsg">Say hi to your crew!</div>
                    : roomMessages.map((m, i) => <div key={i} className="ks-room29-msg"><b>{m.name}:</b> {m.text}</div>)}
                </div>
                <div className="ks-room29-chatrow">
                  <input value={roomChat} maxLength={120} onChange={(e) => setRoomChat(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") sendRoomChat(); }}
                    placeholder="Type a message..." aria-label="Room chat message" />
                  <button aria-label="Send message" onClick={sendRoomChat}><Send size={18} /></button>
                </div>
                <button className="ks-room29-leave" onClick={() => leaveToMenu()}><LogOut size={16} /> Leave room</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* garage / shop */}
      {screen === "menu" && showGarage && (
        <div className="ks-garage27">
          <div className="ks-g27-top">
            <button className="ks-g27-back" aria-label="Back" onClick={() => setShowGarage(false)}><ChevronLeft size={26} strokeWidth={3.5} /></button>
            <img className="ks-g27-logo" src="/kart/logo.png" alt="Kart Smash Ridge" draggable={false} />
            <span className="ks-g27-pill"><Coins size={17} color="#B97E00" /> {profile.coins}</span>
            <span className="ks-g27-pill"><Gem size={17} color="#059669" /> {profile.gems}</span>
            <span className="ks-g27-pill ks-g27-shop"><ShoppingBag size={16} /> Shop</span>
            <button className="ks-g27-gear" aria-label="Settings" onClick={() => { setShowGarage(false); setShowSettings(true); }}><Settings size={21} /></button>
          </div>
          <div className="ks-g27-banner"><span className="ks-g28-flag" aria-hidden="true" />GARAGE<span className="ks-g28-flag ks-g28-flag-r" aria-hidden="true" /></div>
          <div className="ks-g27-main">
            <nav className="ks-g27-tabs">
              {GARAGE_TABS.map((t) => (
                <button key={t} className={garageTab === t ? "ks-g27-tab-on" : ""} onClick={() => { setGarageTab(t); audio().click(); }}>
                  {t === "Karts" ? <img src="/kart/kart-green.png" alt="" draggable={false} /> : t === "Colours" ? <Palette size={19} /> : t === "Wheels" ? <Disc3 size={19} /> : t === "Effects" ? <Star size={19} /> : <Rocket size={19} />}
                  {t}
                </button>
              ))}
            </nav>
            <div className="ks-g27-stage">
              <button className="ks-g27-arrow" aria-label="Previous kart" onClick={() => { setPreviewSkin((previewSkin + SKINS.length - 1) % SKINS.length); audio().click(); }}><ChevronLeft size={30} strokeWidth={3.5} /></button>
              <div className="ks-g27-kartwrap">
                <img className="ks-g27-kart" src={SKINS[previewSkin].img} alt={SKINS[previewSkin].name} draggable={false} />
                <div className="ks-g27-platform" aria-hidden="true" />
                <div className="ks-g27-name">{SKINS[previewSkin].name}</div>
              </div>
              <button className="ks-g27-arrow" aria-label="Next kart" onClick={() => { setPreviewSkin((previewSkin + 1) % SKINS.length); audio().click(); }}><ChevronRight size={30} strokeWidth={3.5} /></button>
            </div>
            <aside className="ks-g27-stats">
              {([["Speed", 72 + previewSkin * 4, "#22C55E", Gauge], ["Handling", 84 - previewSkin * 3, "#38BDF8", Disc3], ["Acceleration", 66 + previewSkin * 5, "#FACC15", Zap], ["Boost", 58 + previewSkin * 6, "#C084FC", Rocket]] as const).map(([label, val, col, Icon]) => (
                <div key={label} className="ks-g27-stat"><span className="ks-g28-statlabel"><Icon size={21} color={col} />{label}</span><div className="ks-g27-meter"><i style={{ width: `${Math.min(96, val)}%`, background: col }} /></div></div>
              ))}
            </aside>
          </div>
          <div className="ks-g27-bottom">
            <div className="ks-g27-cards">
              {(garageTab === "Wheels" ? WHEELS.map((w, i) => ({ key: w.name, img: "", color: w.color, label: w.name, owned: profile.wheels.includes(i), price: w.price, on: previewWheel === i, pick: () => setPreviewWheel(i) }))
                : garageTab === "Effects" || garageTab === "Boosts" ? (["rocket", "mg", "mine", "dhol", "shield", "star"] as const).map((w) => ({ key: w, img: WEAPON_IMG[w], color: "", label: w === "mg" ? "Blaster" : w[0].toUpperCase() + w.slice(1), owned: true, price: 0, on: false, pick: () => {} }))
                : SKINS.map((sk, i) => ({ key: sk.name, img: sk.img, color: sk.color, label: sk.name, owned: profile.skins.includes(i), price: SKIN_PRICES[i], on: previewSkin === i, pick: () => setPreviewSkin(i) }))
              ).map((c) => (
                <button key={c.key} aria-label={c.label} onClick={() => { c.pick(); audio().click(); }} className={`ks-g27-card ${c.on ? "ks-g27-card-on" : ""}`}>
                  {c.img ? <img src={c.img} alt="" draggable={false} /> : <span className="ks-g27-wheel" style={{ background: c.color }} />}
                  <span className="ks-g27-price">{c.owned ? <><Check size={13} strokeWidth={3.5} /> Owned</> : <><Lock size={11} /> <Coins size={12} color="#B97E00" /> {c.price}</>}</span>
                </button>
              ))}
            </div>
            {(() => {
              const skinOwned = profile.skins.includes(previewSkin);
              const wheelOwned = profile.wheels.includes(previewWheel);
              const cost = (skinOwned ? 0 : SKIN_PRICES[previewSkin]) + (wheelOwned ? 0 : WHEELS[previewWheel].price);
              const afford = profile.coins >= cost;
              return (
                <button className="ks-g27-select" disabled={!afford}
                  onClick={() => {
                    if (cost > 0) saveProfile({ ...profile, coins: profile.coins - cost,
                      skins: skinOwned ? profile.skins : [...profile.skins, previewSkin],
                      wheels: wheelOwned ? profile.wheels : [...profile.wheels, previewWheel] });
                    setSkin(previewSkin); setWheel(previewWheel);
                    try { localStorage.setItem("playridge:kart-skin", String(previewSkin)); localStorage.setItem("playridge:kart-wheel", String(previewWheel)); } catch {}
                    audio().ensure(); audio().pickup(); setShowGarage(false);
                  }}>
                  {cost > 0 ? (afford ? `BUY · ${cost}` : `NEED ${cost}`) : "SELECT"}
                </button>
              );
            })()}
          </div>
        </div>
      )}

      {screen === "menu" && showSettings && (
        <div className="ks-overlay ks-settings29-wrap">
          <div className="ks-settings29">
            <div className="ks-settings29-head">
              <div>
                <div className="ks-room29-eyebrow">MAKE IT YOURS</div>
                <div className="ks-room29-title"><Settings size={26} /> SETTINGS</div>
              </div>
              <span className="ks-settings29-emblem"><Settings size={30} /></span>
            </div>
            <div className="ks-settings29-rows">
              <label className="ks-settings29-row">
                <span className="ks-settings29-ico"><Music2 size={21} /></span>
                <span className="ks-settings29-label"><b>MUSIC VOLUME</b><small>Race music level</small></span>
                <input aria-label="Music volume" type="range" min="0" max="100" value={musicVol}
                  onChange={(e) => saveSettings({ musicVol: +e.target.value, soundVol, controlSize, language })} />
                <b className="ks-settings29-val">{musicVol}%</b>
              </label>
              <label className="ks-settings29-row">
                <span className="ks-settings29-ico"><Volume2 size={21} /></span>
                <span className="ks-settings29-label"><b>SOUND EFFECTS</b><small>Engine, hits and pickups</small></span>
                <input aria-label="Sound effects volume" type="range" min="0" max="100" value={soundVol}
                  onChange={(e) => saveSettings({ musicVol, soundVol: +e.target.value, controlSize, language })} />
                <b className="ks-settings29-val">{soundVol}%</b>
              </label>
              <label className="ks-settings29-row">
                <span className="ks-settings29-ico"><Gauge size={21} /></span>
                <span className="ks-settings29-label"><b>CONTROL SIZE</b><small>Steering, pedals and weapon</small></span>
                <input aria-label="Control size" type="range" min="70" max="130" value={controlSize}
                  onChange={(e) => saveSettings({ musicVol, soundVol, controlSize: +e.target.value, language })} />
                <b className="ks-settings29-val">{controlSize}%</b>
              </label>
              <div className="ks-settings29-row">
                <span className="ks-settings29-ico"><Globe size={21} /></span>
                <span className="ks-settings29-label"><b>LANGUAGE</b><small>Choose display language</small></span>
                <select aria-label="Language" value={language}
                  onChange={(e) => saveSettings({ musicVol, soundVol, controlSize, language: e.target.value })}>
                  <option>English</option><option>Hindi</option><option>Spanish</option><option>French</option>
                </select>
              </div>
              <div className="ks-settings29-row">
                <span className="ks-settings29-ico"><Gauge size={21} /></span>
                <span className="ks-settings29-label ks-settings29-bots"><b>BOT LEVEL</b><small>Offline and host races</small></span>
                <span className="ks-diffrow ks-settings29-diff">
                  {(["Easy", "Medium", "Hard", "Tadga"] as Difficulty[]).map((d) => (
                    <button key={d} className={`ks-diff ${diff === d ? "ks-diff-on" : ""}`} onClick={() => { setDiff(d); audio().click(); }}>{d === "Tadga" ? "TADGA" : d}</button>
                  ))}
                </span>
              </div>
              <button className="ks-settings29-mute" onClick={toggleMute}>{muted ? <VolumeX size={19} /> : <Volume2 size={19} />} Sound {muted ? "OFF" : "ON"}</button>
              <button className="ks-settings29-back" onClick={() => setShowSettings(false)}><ChevronLeft size={20} strokeWidth={3.2} /> BACK</button>
            </div>
          </div>
        </div>
      )}

      {/* pause */}
      {paused && (screen === "play" || screen === "over") && (
        <div className="ks-overlay">
          <div className="ks-panel">
            <div className="ks-panel-title">PAUSED</div>
            {role === "guest" && <div className="ks-status">Online race continues while paused</div>}
            <button className="ks-play" onClick={() => setPaused(false)}><Play size={22} fill="currentColor" /> RESUME</button>
            {role !== "guest" && (
              <button className="ks-online" onClick={() => { setPaused(false); if (role === "host") hostStart(); else startOffline(); }}>
                <RotateCcw size={18} /> RESTART
              </button>
            )}
            <button className="ks-online" onClick={() => leaveToMenu()}><Home size={18} /> GAME MENU</button>
            <Link href="/" className="ks-leave"><Home size={16} /> PlayRidge Home</Link>
          </div>
        </div>
      )}

      {/* results — GPT victory podium, real results/reward */}
      {screen === "over" && !paused && (
        <div className="ks-overlay ks-result29-wrap">
          <div className="ks-result29">
            <div className="ks-result29-trophy"><Trophy size={40} /></div>
            <div className="ks-result29-eyebrow">MATCH COMPLETE</div>
            <div className="ks-result29-title">{results[0]?.idx === myIdxRef.current ? "VICTORY!" : "RESULTS"}</div>
            {(() => {
              const myPos = results.findIndex((r) => r.idx === myIdxRef.current) + 1;
              return myPos > 0 ? <div className="ks-result29-pos"><Crown size={19} /> {myPos}{myPos === 1 ? "ST" : myPos === 2 ? "ND" : myPos === 3 ? "RD" : "TH"} POSITION</div> : null;
            })()}
            <div className="ks-result29-podium">
              {[results[1], results[0], results[2]].map((r, i) => r ? (
                <div key={r.idx} className={`ks-result29-pod ${i === 1 ? "ks-result29-first" : i === 0 ? "ks-result29-second" : "ks-result29-third"}`}>
                  <img className="ks-result31-kart" src={SKINS[r.idx % SKINS.length].img} alt="" draggable={false} />
                  <span className="ks-result29-avatar" style={{ background: r.color }}>{i === 1 ? <Crown size={24} /> : i === 0 ? 2 : 3}</span>
                  <b>{r.name}</b>
                  <small>{i === 1 ? "CHAMPION" : i === 0 ? "2nd" : "3rd"} · {r.kills} KO</small>
                </div>
              ) : <div key={`empty-${i}`} />)}
            </div>
            <div className="ks-result29-stats">
              <span><Zap size={20} /><small>KNOCKOUTS</small><b>{results.find((r) => r.idx === myIdxRef.current)?.kills ?? 0}</b></span>
              <span><Coins size={20} /><small>COINS EARNED</small><b>+{reward?.coins ?? 0}</b></span>
              <span><Star size={20} /><small>XP EARNED</small><b>+{reward?.xp ?? 0}</b></span>
              {(reward?.gems ?? 0) > 0 && <span><Gem size={20} /><small>GEMS</small><b>+{reward?.gems}</b></span>}
            </div>
            <div className="ks-results ks-result29-list">
              {results.map((r, i) => (
                <div key={r.idx} className={`ks-result-row ${r.idx === myIdxRef.current ? "ks-board-me" : ""}`}>
                  <span className="ks-result-rank">{i === 0 ? <Crown size={19} color={GOLD} /> : i + 1}</span>
                  <span className="ks-dot" style={{ background: r.color }} />
                  <span className="ks-result-name">{r.name}</span>
                  <span className="ks-result-ko">{r.kills} KO</span>
                  <span className="ks-result-deaths">{r.deaths}<X size={13} strokeWidth={3.2} /></span>
                </div>
              ))}
            </div>
            <div className="ks-result29-actions">
              {role === "guest" ? (
                <div className="ks-waiting">Waiting for host…</div>
              ) : (
                <button className="ks-result29-again" onClick={() => { if (role === "host") hostStart(); else startOffline(); }}>
                  <RotateCcw size={21} /> PLAY AGAIN
                </button>
              )}
              <button className="ks-result29-menu" onClick={() => leaveToMenu()}><Home size={19} /> MENU</button>
            </div>
          </div>
        </div>
      )}

      {booting && (
        <div className="ks-bootload" aria-label="Loading">
          <div className="ks-bootload-left">
            <svg className="ks-bootload-tyre" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#0B1220"/><circle cx="50" cy="50" r="38" fill="#1E293B"/><circle cx="50" cy="50" r="24" fill="#334155"/><circle cx="50" cy="50" r="13" fill="#E2E8F0"/><circle cx="50" cy="50" r="6" fill="#F8FAFC"/></svg>
            <span><span className="ks-bootload-text">Loading...</span><span className="ks-bootload-bar"><span /></span></span>
          </div>
          <div className="ks-bootload-brand"><svg width="72" height="28" viewBox="0 0 86 34" aria-hidden="true"><path d="M4 30 L26 8 L38 20 L50 4 L82 30" fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round"/></svg><div>PlayRidge</div></div>
        </div>
      )}

      <style>{KS_CSS}</style>
    </main>
  );
}

const KS_CSS = `
.ks-root{position:fixed;inset:0;z-index:999;background:${NAVY};overflow:hidden;font-family:'Outfit Variable',sans-serif;color:#eef1ff;-webkit-user-select:none;user-select:none;touch-action:none}
.ks-canvas{position:absolute;inset:0}
.ks-canvas canvas{display:block;width:100%;height:100%}
.ks-vignette{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 58%,rgba(5,8,25,.5) 100%);transition:box-shadow .4s}
.ks-tadga-vig{box-shadow:inset 0 0 130px rgba(245,185,33,.55)}
.ks-topbar{position:absolute;top:0;left:0;right:0;display:flex;justify-content:space-between;align-items:flex-start;padding:calc(10px + env(safe-area-inset-top)) 12px 0;pointer-events:none;z-index:20}
.ks-top-left{display:flex;gap:8px;pointer-events:auto}
.ks-iconbtn{width:44px;height:44px;border-radius:14px;border:1px solid rgba(255,255,255,.22);background:rgba(11,16,38,.72);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;backdrop-filter:blur(6px);text-decoration:none}
.ks-iconbtn:active{transform:scale(.93)}
.ks-timer{display:flex;align-items:center;gap:6px;background:rgba(11,16,38,.78);border:1px solid rgba(163,230,53,.5);color:#fff;font-weight:800;font-size:19px;padding:8px 16px;border-radius:999px;backdrop-filter:blur(6px)}
.ks-timer-low{border-color:#FF3355;color:#ffb3c2}
.ks-timer-tadga{border-color:${GOLD};box-shadow:0 0 18px rgba(245,185,33,.6)}
.ks-tadga-tag{background:${GOLD};color:#3a2700;font-size:11px;font-weight:900;padding:2px 8px;border-radius:999px}
.ks-board{background:rgba(11,16,38,.72);border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:6px 8px;min-width:128px;backdrop-filter:blur(6px)}
.ks-board-row{display:flex;align-items:center;gap:6px;font-size:13px;padding:2px 4px;border-radius:8px}
.ks-board-me{background:rgba(163,230,53,.18);font-weight:800}
.ks-board-dead{opacity:.45}
.ks-board-rank{width:14px;text-align:center;color:#aab4e8;font-weight:800}
.ks-board-name{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:78px}
.ks-dot{width:10px;height:10px;border-radius:50%;flex:none;box-shadow:0 0 6px rgba(0,0,0,.5)}
.ks-feed{position:absolute;top:calc(64px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:4px;align-items:center;z-index:19;pointer-events:none}
.ks-feed-row{background:rgba(11,16,38,.78);border-left:4px solid #fff;border-radius:8px;padding:3px 12px;font-size:13px;font-weight:700;animation:ks-pop .25s ease}
.ks-octo-chip{position:absolute;top:16.5%;left:50%;transform:translateX(-50%);z-index:24;display:flex;align-items:center;gap:8px;background:linear-gradient(180deg,rgba(88,28,135,.92),rgba(59,7,100,.92));border:2px solid #C084FC;border-radius:999px;padding:3px 14px 3px 6px;color:#fff;font-family:'Lilita One',sans-serif;font-size:clamp(13px,3.4vh,19px);letter-spacing:.04em;box-shadow:0 4px 0 rgba(46,16,101,.7),0 0 22px rgba(168,85,247,.55);pointer-events:none}
.ks-octo-chip img{height:clamp(26px,6.5vh,40px);width:auto;object-fit:contain}
.ks-octo-chip span{color:#22D3EE}
.ks-banner{position:absolute;top:24%;left:0;right:0;text-align:center;font-family:'Lilita One',sans-serif;font-size:clamp(30px,9vw,54px);letter-spacing:.03em;text-shadow:0 4px 0 rgba(0,0,0,.45),0 0 34px rgba(0,0,0,.4);z-index:22;pointer-events:none;animation:ks-banner .45s cubic-bezier(.2,1.6,.4,1)}
.ks-toast{position:absolute;bottom:24%;left:50%;transform:translateX(-50%);background:rgba(11,16,38,.85);border:2px solid;border-radius:999px;padding:6px 18px;font-weight:900;font-size:16px;z-index:22;pointer-events:none;animation:ks-pop .3s ease;white-space:nowrap}
.ks-count{position:absolute;top:32%;left:0;right:0;text-align:center;font-family:'Lilita One',sans-serif;font-size:110px;color:#fff;text-shadow:0 6px 0 rgba(0,0,0,.4),0 0 50px rgba(163,230,53,.7);z-index:22;pointer-events:none}
.ks-respawn{position:absolute;top:36%;left:0;right:0;text-align:center;font-family:'Lilita One',sans-serif;font-size:44px;color:#FF4D8D;text-shadow:0 4px 0 rgba(0,0,0,.5);z-index:22;pointer-events:none;display:flex;flex-direction:column}
.ks-respawn span{font-family:'Outfit Variable',sans-serif;font-size:16px;font-weight:700;color:#fff}
@keyframes ks-pop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes ks-banner{0%{transform:scale(.4) rotate(-3deg);opacity:0}60%{transform:scale(1.12) rotate(1deg);opacity:1}100%{transform:scale(1)}}
.ks-joyzone{position:absolute;left:0;bottom:0;width:46%;height:62%;z-index:15;touch-action:none}
.ks-joybase{position:fixed;left:26px;top:auto;bottom:96px;width:124px;height:124px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(11,16,38,.4);opacity:.55;z-index:16;pointer-events:none;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(3px)}
.ks-joyknob{width:56px;height:56px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#d9f99d,${LIME} 60%,#65a30d);box-shadow:0 6px 18px rgba(0,0,0,.5),0 0 18px rgba(163,230,53,.55)}
.ks-actions{position:absolute;right:14px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:16;display:grid;grid-template-columns:64px 84px;grid-template-rows:64px 96px;gap:10px;align-items:end;justify-items:end}
.ks-actions button{border-radius:50%;border:2px solid rgba(255,255,255,.35);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;font-family:'Outfit Variable',sans-serif;font-weight:900;cursor:pointer;touch-action:none;backdrop-filter:blur(4px)}
.ks-actions button:active{transform:scale(.92)}
.ks-fire{width:96px;height:96px;background:radial-gradient(circle at 35% 30%,#ff8fa8,#FF3355 62%,#be123c);font-size:14px;box-shadow:0 8px 24px rgba(255,51,85,.5)}
.ks-jump{width:72px;height:72px;background:radial-gradient(circle at 35% 30%,#c4b5fd,${VIOLET} 65%,#4c1d95);font-size:11px;justify-self:start}
.ks-drift{width:72px;height:72px;background:radial-gradient(circle at 35% 30%,#7dd3fc,#0284c7 65%,#075985);font-size:11px}
.ks-horn{width:54px;height:54px;background:rgba(11,16,38,.75);justify-self:start}
.ks-hud-bottom{position:absolute;left:14px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:17;display:flex;flex-direction:column;align-items:flex-start;gap:6px;pointer-events:none}
.ks-hpwrap{display:flex;align-items:center;gap:7px;background:rgba(11,16,38,.78);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:6px 14px;font-size:14px}
.ks-hpbar{width:min(28vw,118px);height:11px;border-radius:99px;background:rgba(255,255,255,.16);overflow:hidden}
.ks-hpbar i{display:block;height:100%;border-radius:99px;transition:width .18s}
.ks-weapon{display:flex;align-items:center;gap:6px;background:rgba(11,16,38,.78);border:1px solid rgba(245,185,33,.55);color:${GOLD};border-radius:999px;padding:4px 14px;font-weight:900;font-size:14px}
.ks-eff{display:flex}
.ks-rank{font-family:'Lilita One',sans-serif;font-size:22px;color:#fff;text-shadow:0 3px 0 rgba(0,0,0,.5)}
.ks-menu{position:absolute;inset:0;z-index:18;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:13px;padding:70px 18px 22px;background:linear-gradient(180deg,rgba(11,16,38,.55),rgba(11,16,38,.25) 42%,rgba(11,16,38,.78));overflow-y:auto}
.ks-title{display:flex;flex-direction:column;align-items:center;line-height:.92;font-family:'Lilita One',sans-serif;text-align:center;filter:drop-shadow(0 6px 0 rgba(0,0,0,.45))}
.ks-title-kart{font-size:clamp(52px,15vw,86px);color:#fff;letter-spacing:.04em}
.ks-title-smash{font-size:clamp(58px,17vw,96px);background:linear-gradient(180deg,#fef08a,${GOLD} 55%,#f97316);-webkit-background-clip:text;background-clip:text;color:transparent}
.ks-title-ridge{font-size:clamp(34px,10vw,56px);color:${LIME};letter-spacing:.34em;margin-left:.34em}
.ks-subtitle{display:flex;align-items:center;gap:7px;background:rgba(124,58,237,.85);border:1px solid rgba(255,255,255,.35);padding:5px 16px;border-radius:999px;font-weight:900;font-size:13px;letter-spacing:.12em}
.ks-card{width:min(92vw,360px);background:rgba(13,18,48,.88);border:1px solid rgba(255,255,255,.18);border-radius:24px;padding:18px;display:flex;flex-direction:column;gap:12px;backdrop-filter:blur(10px);box-shadow:0 24px 60px rgba(0,0,0,.55)}
.ks-name,.ks-code{background:rgba(255,255,255,.09);border:2px solid rgba(255,255,255,.22);border-radius:14px;color:#fff;font-family:'Outfit Variable',sans-serif;font-size:17px;font-weight:700;padding:12px 16px;text-align:center;outline:none;width:100%;box-sizing:border-box}
.ks-name:focus,.ks-code:focus{border-color:${LIME}}
.ks-code{letter-spacing:.3em;text-transform:uppercase}
.ks-diffrow{display:grid;grid-template-columns:repeat(4,1fr);gap:7px}
.ks-diff{padding:9px 0;border-radius:12px;border:2px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#c7cdf5;font-family:'Outfit Variable',sans-serif;font-weight:900;font-size:13px;cursor:pointer}
.ks-diff-on{border-color:${LIME};background:rgba(163,230,53,.2);color:#fff}
.ks-diff-tadga.ks-diff-on{border-color:${GOLD};background:rgba(245,185,33,.25)}
.ks-play{display:flex;align-items:center;justify-content:center;gap:9px;background:linear-gradient(180deg,#bef264,${LIME} 55%,#65a30d);color:#1a2e05;border:none;border-radius:18px;padding:16px;font-family:'Lilita One',sans-serif;font-size:26px;letter-spacing:.06em;cursor:pointer;box-shadow:0 8px 0 #3f6212,0 18px 34px rgba(163,230,53,.35);width:min(92vw,360px)}
.ks-card .ks-play{width:100%}
.ks-play:active{transform:translateY(4px);box-shadow:0 4px 0 #3f6212}
.ks-online{display:flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(180deg,#a78bfa,${VIOLET} 60%,#5b21b6);color:#fff;border:none;border-radius:16px;padding:13px;font-family:'Outfit Variable',sans-serif;font-weight:900;font-size:16px;letter-spacing:.05em;cursor:pointer;box-shadow:0 6px 0 #3b1478;width:min(92vw,360px)}
.ks-card .ks-online{width:100%}
.ks-online:active{transform:translateY(3px);box-shadow:0 3px 0 #3b1478}
.ks-joinrow{display:flex;gap:8px}
.ks-join{flex:none;background:${GOLD};color:#3a2700;border:none;border-radius:14px;padding:0 22px;font-family:'Outfit Variable',sans-serif;font-weight:900;font-size:16px;cursor:pointer}
.ks-status{text-align:center;color:#fda4af;font-weight:700;font-size:14px}
.ks-chips{display:flex;flex-wrap:wrap;gap:7px;justify-content:center;max-width:400px}
.ks-chips span{display:flex;align-items:center;gap:5px;background:rgba(11,16,38,.75);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:5px 12px;font-size:12.5px;font-weight:800}
.ks-room-title{display:flex;align-items:center;gap:9px;font-family:'Lilita One',sans-serif;font-size:34px;color:#fff;text-shadow:0 4px 0 rgba(0,0,0,.45)}
.ks-room-code{display:flex;align-items:center;gap:12px;background:rgba(13,18,48,.9);border:2px dashed ${GOLD};color:${GOLD};font-family:'Lilita One',sans-serif;font-size:44px;letter-spacing:.22em;padding:10px 26px 10px 34px;border-radius:20px;cursor:pointer}
.ks-room-hint{color:#c7cdf5;font-weight:700;font-size:13.5px;margin-top:-6px}
.ks-members{gap:8px}
.ks-member{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.07);border-radius:12px;padding:10px 14px;font-weight:800;font-size:16px}
.ks-member-bot{color:#aab4e8;font-size:14px}
.ks-host-tag{margin-left:auto;display:flex;align-items:center;gap:4px;color:${GOLD};font-size:11px;font-weight:900}
.ks-you-tag{margin-left:auto;color:${LIME};font-size:11px;font-weight:900}
.ks-host-tag+.ks-you-tag{margin-left:8px}
.ks-room-start{width:min(92vw,360px)}
.ks-waiting{font-weight:800;color:#c7cdf5;background:rgba(11,16,38,.7);padding:12px 22px;border-radius:999px;border:1px solid rgba(255,255,255,.2)}
.ks-leave{display:flex;align-items:center;gap:7px;background:none;border:none;color:#aab4e8;font-family:'Outfit Variable',sans-serif;font-weight:800;font-size:15px;cursor:pointer;text-decoration:none;padding:8px}
.ks-overlay{position:absolute;inset:0;z-index:24;display:flex;align-items:center;justify-content:center;background:rgba(5,8,25,.62);backdrop-filter:blur(5px);padding:18px}
.ks-panel{width:min(92vw,380px);background:rgba(13,18,48,.94);border:1px solid rgba(255,255,255,.2);border-radius:26px;padding:24px 20px;display:flex;flex-direction:column;gap:13px;align-items:center;box-shadow:0 30px 70px rgba(0,0,0,.6);animation:ks-pop .3s ease}
.ks-panel .ks-play,.ks-panel .ks-online{width:100%}
.ks-panel-title{display:flex;align-items:center;gap:10px;font-family:'Lilita One',sans-serif;font-size:36px;color:#fff}
.ks-results{width:100%;display:flex;flex-direction:column;gap:7px}
.ks-result-row{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.07);border-radius:13px;padding:10px 14px;font-size:16px}
.ks-result-rank{width:26px;text-align:center;font-family:'Lilita One',sans-serif;font-size:19px;display:flex;justify-content:center}
.ks-result-name{flex:1;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-result-ko{font-weight:900;color:${LIME}}
.ks-result-deaths{color:#fda4af;font-weight:700;font-size:13px}
@media (max-height:560px){.ks-menu{gap:6px}}

/* ---- v2 bright cartoon overrides ---- */
.ks-root{background:#79C7FF;color:#17365D}
.ks-vignette{background:radial-gradient(ellipse at center,transparent 68%,rgba(30,90,160,.18) 100%)}
.ks-iconbtn{background:rgba(255,255,255,.92);border:3px solid #17365D;color:#17365D;box-shadow:0 4px 0 rgba(23,54,93,.85)}
.ks-timer{background:#ffffff;border:3px solid #17365D;color:#17365D;box-shadow:0 4px 0 rgba(23,54,93,.85);font-family:'Lilita One',sans-serif;font-size:21px}
.ks-timer-low{color:#FF3355;border-color:#FF3355}
.ks-board{background:rgba(255,255,255,.92);border:3px solid #17365D;color:#17365D;box-shadow:0 4px 0 rgba(23,54,93,.8);border-radius:16px}
.ks-board-me{background:#D8F7B8}
.ks-board-rank{color:#5B7CA6}
.ks-minimap{position:absolute;top:calc(66px + env(safe-area-inset-top));left:12px;width:96px;height:96px;z-index:18;border-radius:16px;border:3px solid #17365D;background:linear-gradient(135deg,rgba(88,185,71,.9),rgba(143,183,217,.92));box-shadow:0 4px 0 rgba(23,54,93,.8);overflow:hidden;pointer-events:none}
.ks-minimap:before{content:"";position:absolute;inset:16px;border:2px solid rgba(255,255,255,.75);border-radius:8px}
.ks-minimap span{position:absolute;width:11px;height:11px;border-radius:50%;border:2px solid #fff;transform:translate(-50%,-50%);box-shadow:0 1px 4px rgba(0,0,0,.4)}
.ks-minimap span.ks-mini-me{width:15px;height:15px;border-color:#17365D;z-index:2}
.ks-feed{top:calc(172px + env(safe-area-inset-top));left:12px;transform:none;align-items:flex-start}
.ks-feed-row{background:rgba(255,255,255,.94);color:#17365D;border:2.5px solid #17365D;border-left:6px solid #fff;box-shadow:0 3px 0 rgba(23,54,93,.8)}
.ks-toast{background:#ffffff;border:3px solid}
.ks-joybase{border:3px solid rgba(255,255,255,.95);background:rgba(23,54,93,.28)}
.ks-horn{background:rgba(255,255,255,.92);color:#17365D;border-color:#17365D}
.ks-hpwrap{background:#ffffff;border:3px solid #17365D;color:#17365D;box-shadow:0 4px 0 rgba(23,54,93,.8)}
.ks-hpbar{background:#D7E6F5}
.ks-weapon{background:#FFF3C4;border:3px solid #17365D;color:#8a5a00;box-shadow:0 4px 0 rgba(23,54,93,.8)}
.ks-rank{text-shadow:0 3px 0 #17365D}
.ks-menu{justify-content:flex-start;gap:8px;padding:calc(58px + env(safe-area-inset-top)) 16px calc(14px + env(safe-area-inset-bottom));background:linear-gradient(180deg,rgba(47,168,255,.14),transparent 34%,transparent 62%,rgba(23,54,93,.30))}
.ks-title{flex-direction:row;gap:10px;align-items:baseline;filter:drop-shadow(0 5px 0 rgba(23,54,93,.9))}
.ks-title-kart{font-size:clamp(40px,11vw,72px);color:#ffffff;-webkit-text-stroke:2px #17365D}
.ks-title-smash{font-size:clamp(44px,12.5vw,80px)}
.ks-title-ridge{font-size:clamp(30px,8.5vw,54px);color:#65D60F;letter-spacing:.06em;margin-left:0;-webkit-text-stroke:2px #17365D}
.ks-subtitle{background:#FF3355;border:3px solid #ffffff;box-shadow:0 4px 0 rgba(23,54,93,.85);color:#fff}
.ks-preview{flex:1;min-height:120px;width:100%}
.ks-card{width:min(94vw,400px);background:rgba(255,255,255,.94);border:3.5px solid #17365D;border-radius:26px;box-shadow:0 8px 0 rgba(23,54,93,.85);padding:14px;gap:10px}
.ks-name,.ks-code{background:#EEF6FF;border:3px solid #B9D4EE;color:#17365D}
.ks-name:focus,.ks-code:focus{border-color:#65D60F}
.ks-code::placeholder,.ks-name::placeholder{color:#7d9bbd}
.ks-garage{display:flex;align-items:center;gap:10px}
.ks-garage-label{font-family:'Lilita One',sans-serif;font-size:14px;letter-spacing:.08em;color:#17365D}
.ks-skins{display:flex;gap:7px;flex:1;justify-content:space-between}
.ks-skin{width:34px;height:34px;border-radius:50%;border:3px solid #ffffff;box-shadow:0 3px 0 rgba(23,54,93,.75);cursor:pointer;padding:0;transition:transform .12s}
.ks-skin-on{border-color:#17365D;transform:scale(1.22)}
.ks-diff{border:2.5px solid #B9D4EE;background:#EEF6FF;color:#5B7CA6}
.ks-diff-on{border-color:#17365D;background:#D8F7B8;color:#17365D}
.ks-diff-tadga.ks-diff-on{background:#FFE9A8;border-color:#17365D}
.ks-play{background:linear-gradient(180deg,#8FE63A,#4DBD0A);color:#ffffff;text-shadow:0 2px 0 rgba(23,54,93,.55);border:3.5px solid #17365D;border-radius:20px;padding:15px;font-size:31px;box-shadow:0 8px 0 #17365D;width:min(94vw,400px)}
.ks-play:active{box-shadow:0 3px 0 #17365D}
.ks-online{background:linear-gradient(180deg,#5EC8FF,#1E8FE8);border:3.5px solid #17365D;box-shadow:0 6px 0 #17365D;width:min(94vw,400px)}
.ks-online:active{box-shadow:0 2px 0 #17365D}
.ks-join{background:#FFC400;border:3px solid #17365D;color:#17365D;box-shadow:0 4px 0 #17365D}
.ks-room-title{text-shadow:0 4px 0 #17365D}
.ks-room-code{background:#ffffff;border:3.5px dashed #17365D;color:#17365D;box-shadow:0 6px 0 rgba(23,54,93,.85)}
.ks-room-hint{color:#ffffff;text-shadow:0 2px 0 rgba(23,54,93,.8)}
.ks-member{background:#EEF6FF;color:#17365D}
.ks-member-bot{color:#5B7CA6}
.ks-waiting{background:#ffffff;color:#17365D;border:3px solid #17365D}
.ks-leave{color:#ffffff;text-shadow:0 2px 0 rgba(23,54,93,.8)}
.ks-overlay{background:rgba(23,54,93,.45)}
.ks-panel{background:#ffffff;border:3.5px solid #17365D;box-shadow:0 8px 0 rgba(23,54,93,.9)}
.ks-panel-title{color:#17365D}
.ks-result-row{background:#EEF6FF;color:#17365D}
.ks-result-ko{color:#3d9b06}
@media (max-width:420px){.ks-minimap{width:82px;height:82px}.ks-board{min-width:112px}.ks-skin{width:30px;height:30px}}
@media (max-height:640px){.ks-preview{min-height:64px}.ks-title-kart{font-size:34px}.ks-title-smash{font-size:38px}.ks-title-ridge{font-size:26px}.ks-card{padding:10px;gap:8px}.ks-play{padding:10px;font-size:25px}}

/* ---- gulaboo UI ---- */
.ks-menu{backdrop-filter:blur(1.5px)}
.ks-player-chip{position:absolute;top:calc(64px + env(safe-area-inset-top));left:12px;display:flex;gap:9px;align-items:center;background:rgba(255,255,255,.94);border:3px solid #17365D;border-radius:18px;padding:7px 13px 7px 8px;box-shadow:0 4px 0 rgba(23,54,93,.85);z-index:5}
.ks-avatar{width:40px;height:40px;border-radius:50%;border:3px solid #17365D;flex:none}
.ks-player-meta{display:flex;flex-direction:column;line-height:1.15;color:#17365D}
.ks-player-meta b{font-size:15px;max-width:110px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-level{display:flex;align-items:center;gap:3px;font-size:11.5px;font-weight:900;color:#B97E00}
.ks-xpbar{width:86px;height:7px;border-radius:99px;background:#D7E6F5;overflow:hidden;margin-top:3px}
.ks-xpbar i{display:block;height:100%;background:linear-gradient(90deg,#FFC400,#FF7A1A);border-radius:99px}
.ks-wallet{position:absolute;top:calc(64px + env(safe-area-inset-top));right:12px;display:flex;gap:7px;z-index:5}
.ks-wallet-pill{display:flex;align-items:center;gap:5px;background:rgba(255,255,255,.94);border:3px solid #17365D;color:#17365D;font-weight:900;font-size:14.5px;border-radius:999px;padding:6px 13px;box-shadow:0 4px 0 rgba(23,54,93,.85)}
.ks-side-circles{position:absolute;left:12px;top:38%;display:flex;flex-direction:column;gap:12px;z-index:5}
.ks-side-circles button{width:58px;height:58px;border-radius:50%;border:3.5px solid #17365D;background:radial-gradient(circle at 35% 28%,#ffffff,#BFE6FF 70%);color:#17365D;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;cursor:pointer;box-shadow:0 5px 0 rgba(23,54,93,.85);font-family:'Outfit Variable',sans-serif}
.ks-side-circles button span{font-size:7.5px;font-weight:900;letter-spacing:.04em}
.ks-side-circles button:active{transform:translateY(3px);box-shadow:0 2px 0 rgba(23,54,93,.85)}
.ks-garage-screen{position:absolute;inset:0;z-index:21;display:flex;flex-direction:column;align-items:center;padding:calc(14px + env(safe-area-inset-top)) 16px calc(14px + env(safe-area-inset-bottom));background:linear-gradient(180deg,rgba(47,168,255,.16),transparent 40%,rgba(23,54,93,.34));backdrop-filter:blur(2px)}
.ks-garage-head{width:min(94vw,520px);display:flex;align-items:center;justify-content:space-between;gap:10px}
.ks-garage-title{font-family:'Lilita One',sans-serif;font-size:34px;color:#fff;text-shadow:0 4px 0 #17365D;letter-spacing:.05em}
.ks-garage-arrows{width:min(94vw,520px);display:flex;align-items:center;justify-content:space-between;margin-top:8px}
.ks-garage-arrows button{width:56px;height:56px;border-radius:50%;border:3.5px solid #17365D;background:#FFC400;color:#17365D;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 5px 0 #17365D}
.ks-garage-arrows button:active{transform:translateY(3px);box-shadow:0 2px 0 #17365D}
.ks-garage-name{font-family:'Lilita One',sans-serif;font-size:24px;color:#fff;text-shadow:0 3px 0 #17365D}
.ks-garage-card{width:min(94vw,520px)}
.ks-card-row{display:grid;grid-template-columns:repeat(8,1fr);gap:6px}
.ks-wheel-row{grid-template-columns:repeat(4,1fr)}
.ks-item-card{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 2px;border-radius:14px;border:2.5px solid #B9D4EE;background:#EEF6FF;color:#17365D;font-family:'Outfit Variable',sans-serif;font-size:10.5px;font-weight:800;cursor:pointer}
.ks-item-on{border-color:#17365D;background:#D8F7B8;box-shadow:0 3px 0 rgba(23,54,93,.8)}
.ks-item-dot{width:26px;height:26px;border-radius:50%;border:2.5px solid #fff;box-shadow:0 2px 5px rgba(0,0,0,.25)}
.ks-wheel-dot{border:4px solid #26303F}
.ks-price{display:flex;align-items:center;gap:2px;color:#B97E00;font-weight:900}
.ks-select{width:100%}
.ks-select:disabled{opacity:.55}
.ks-rewards{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.ks-rewards span{display:flex;align-items:center;gap:5px;background:#FFF3C4;border:2.5px solid #17365D;color:#17365D;font-weight:900;font-size:14px;border-radius:999px;padding:5px 13px}
.ks-minimap{left:auto;right:12px;top:calc(196px + env(safe-area-inset-top))}
.ks-feed{top:calc(66px + env(safe-area-inset-top));left:12px}
@media (max-width:420px){.ks-side-circles button{width:52px;height:52px}.ks-player-meta b{max-width:82px}.ks-minimap{top:calc(188px + env(safe-area-inset-top))}}
@media (max-height:640px){.ks-side-circles{top:30%;gap:8px}.ks-garage-title{font-size:26px}}

/* ---- v2 layout fixes ---- */
.ks-menu{backdrop-filter:none}
.ks-garage-screen{backdrop-filter:none;background:linear-gradient(180deg,rgba(47,168,255,.22),transparent 42%,rgba(23,54,93,.38))}
.ks-title{flex-wrap:wrap;max-width:96vw;margin-top:56px}
.ks-title-kart{font-size:clamp(34px,9.5vw,64px)}
.ks-title-smash{font-size:clamp(38px,10.5vw,72px)}
.ks-title-ridge{font-size:clamp(26px,7.5vw,48px)}
.ks-card{margin-left:52px;width:min(calc(94vw - 52px),400px)}
.ks-side-circles{top:36%}
.ks-card-row{grid-template-columns:repeat(8,minmax(0,1fr))}
.ks-wheel-row{grid-template-columns:repeat(4,minmax(0,1fr))}
.ks-item-dot{width:23px;height:23px}
@media (min-width:760px){.ks-card{margin-left:0}.ks-side-circles{left:26px}}

.ks-title{margin-top:78px}
.ks-online-sm{width:auto;flex:1;padding:12px 8px;font-size:15px}
.ks-joinrow .ks-code{flex:1.15;min-width:0}
.ks-garage-screen{padding-top:calc(68px + env(safe-area-inset-top))}
.ks-actions .ks-horn{color:#17365D}
@media (max-height:640px){.ks-title{margin-top:64px}}

.ks-card .ks-online-sm{width:auto;flex:1}
.ks-joinrow .ks-join{padding:0 16px}

/* ---- v3 landscape + compact HUD ---- */
.ks-iconbtn{width:40px;height:40px}
.ks-timer{font-size:18px;padding:6px 14px}
.ks-board{min-width:112px;padding:5px 7px}
.ks-board-row{font-size:12px;padding:1.5px 4px}
.ks-board-name{max-width:66px}
.ks-minimap{width:78px;height:78px;top:calc(176px + env(safe-area-inset-top))}
.ks-minimap span{width:9px;height:9px}
.ks-minimap span.ks-mini-me{width:13px;height:13px}
.ks-feed-row{font-size:12px;padding:2px 10px}
.ks-joybase{width:108px;height:108px;left:20px;bottom:82px}
.ks-joyknob{width:48px;height:48px}
.ks-actions{grid-template-columns:56px 74px;grid-template-rows:56px 84px;gap:8px;bottom:calc(72px + env(safe-area-inset-bottom))}
.ks-fire{width:84px;height:84px;font-size:12.5px}
.ks-jump,.ks-drift{width:62px;height:62px;font-size:10px}
.ks-horn{width:46px;height:46px}
.ks-hpwrap{padding:5px 12px;font-size:13px}
.ks-hpbar{width:min(24vw,98px);height:10px}
.ks-weapon{font-size:13px;padding:3px 12px}
.ks-rank{font-size:18px}
.ks-toast{font-size:14px;padding:5px 15px;bottom:20%}
.ks-rotate{position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;background:linear-gradient(180deg,#2FA8FF 0%,#79C7FF 46%,#58B947 130%)}
.ks-rotate-phone{width:92px;height:92px;border-radius:26px;background:#ffffff;border:4px solid #17365D;color:#17365D;display:flex;align-items:center;justify-content:center;box-shadow:0 7px 0 rgba(23,54,93,.9);animation:ks-rotate-wiggle 1.6s ease-in-out infinite}
@keyframes ks-rotate-wiggle{0%,100%{transform:rotate(0deg)}50%{transform:rotate(90deg)}}
.ks-rotate-title{font-family:'Lilita One',sans-serif;font-size:40px;color:#ffffff;letter-spacing:.03em;text-shadow:0 4px 0 #17365D}
.ks-rotate-sub{font-weight:800;font-size:16px;color:#17365D;background:rgba(255,255,255,.9);border:3px solid #17365D;border-radius:999px;padding:7px 18px;box-shadow:0 4px 0 rgba(23,54,93,.85)}
.ks-rotate-btn{font-family:'Lilita One',sans-serif;font-size:23px;letter-spacing:.05em;color:#ffffff;text-shadow:0 2px 0 rgba(23,54,93,.55);background:linear-gradient(180deg,#8FE63A,#4DBD0A);border:3.5px solid #17365D;border-radius:18px;padding:13px 34px;cursor:pointer;box-shadow:0 7px 0 #17365D}
.ks-rotate-btn:active{transform:translateY(4px);box-shadow:0 3px 0 #17365D}
.ks-rotate-home{display:flex;align-items:center;gap:6px;color:#ffffff;font-weight:900;font-size:14px;text-decoration:none;text-shadow:0 2px 0 rgba(23,54,93,.85)}
@media (orientation:landscape) and (max-height:520px){
  .ks-topbar{padding:calc(6px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) 0 calc(10px + env(safe-area-inset-left))}
  .ks-iconbtn{width:36px;height:36px;border-radius:11px}
  .ks-timer{font-size:16px;padding:4px 12px}
  .ks-board{min-width:102px;padding:4px 6px;border-radius:13px}
  .ks-board-row{font-size:11px;padding:1px 3px}
  .ks-board-name{max-width:58px}
  .ks-dot{width:8px;height:8px}
  .ks-minimap{width:68px;height:68px;top:calc(148px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right));border-radius:13px}
  .ks-feed{top:calc(52px + env(safe-area-inset-top));left:calc(10px + env(safe-area-inset-left))}
  .ks-feed-row{font-size:11px}
  .ks-banner{top:17%;font-size:clamp(26px,7vh,40px)}
  .ks-count{top:24%;font-size:76px}
  .ks-respawn{top:28%;font-size:34px}
  .ks-joyzone{width:42%;height:78%}
  .ks-joybase{width:96px;height:96px;bottom:64px}
  .ks-joyknob{width:44px;height:44px}
  .ks-actions{grid-template-columns:50px 68px;grid-template-rows:50px 76px;gap:7px;right:calc(10px + env(safe-area-inset-right));bottom:calc(58px + env(safe-area-inset-bottom))}
  .ks-fire{width:76px;height:76px}
  .ks-jump,.ks-drift{width:56px;height:56px}
  .ks-horn{width:42px;height:42px}
  .ks-hud-bottom{left:calc(10px + env(safe-area-inset-left));bottom:calc(8px + env(safe-area-inset-bottom));gap:4px}
  .ks-hpwrap{padding:4px 11px;font-size:12.5px}
  .ks-hpbar{width:86px}
  .ks-weapon{font-size:12px;padding:2px 11px}
  .ks-rank{font-size:16px}
  .ks-menu{gap:5px;padding:calc(48px + env(safe-area-inset-top)) 14px calc(8px + env(safe-area-inset-bottom))}
  .ks-title{margin-top:0}
  .ks-title-kart{font-size:36px}.ks-title-smash{font-size:40px}.ks-title-ridge{font-size:28px}
  .ks-subtitle{font-size:11px;padding:3px 13px}
  .ks-preview{min-height:34px}
  .ks-card{margin-left:0;padding:10px 12px;gap:8px;border-radius:20px}
  .ks-name,.ks-code{padding:8px 12px;font-size:15px}
  .ks-diff{padding:6px 0;font-size:12px}
  .ks-play{padding:10px;font-size:25px}
  .ks-online{padding:9px;font-size:14.5px}
  .ks-player-chip{top:calc(50px + env(safe-area-inset-top));left:calc(10px + env(safe-area-inset-left));padding:5px 11px 5px 6px;border-radius:15px}
  .ks-avatar{width:32px;height:32px}
  .ks-wallet{top:calc(50px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right))}
  .ks-wallet-pill{font-size:13px;padding:5px 11px}
  .ks-side-circles{top:32%;left:calc(10px + env(safe-area-inset-left));gap:8px}
  .ks-side-circles button{width:48px;height:48px}
  .ks-room-title{font-size:27px}
  .ks-room-code{font-size:34px;padding:7px 20px 7px 26px}
  .ks-member{padding:7px 12px;font-size:14.5px}
  .ks-garage-screen{padding-top:calc(50px + env(safe-area-inset-top));overflow-y:auto}
  .ks-garage-title{font-size:26px}
  .ks-garage-arrows button{width:46px;height:46px}
  .ks-garage-name{font-size:20px}
  .ks-item-card{padding:6px 2px;font-size:10px}
  .ks-item-dot{width:20px;height:20px}
  .ks-panel{padding:16px;gap:10px;max-height:94dvh;overflow-y:auto}
  .ks-panel-title{font-size:29px}
  .ks-result-row{padding:7px 12px;font-size:14.5px}
  .ks-minimap{top:calc(124px + env(safe-area-inset-top));width:64px;height:64px}
  .ks-menu{padding-top:calc(44px + env(safe-area-inset-top));gap:4px}
  .ks-title-kart{font-size:31px}.ks-title-smash{font-size:35px}.ks-title-ridge{font-size:24px}
  .ks-subtitle{font-size:10.5px;padding:2px 12px}
  .ks-preview{min-height:0;flex:none;height:4px}
  .ks-card{padding:9px 12px;gap:7px;width:min(94vw,384px)}
  .ks-name,.ks-code{padding:7px 12px;font-size:14.5px}
  .ks-diff{padding:5px 0}
  .ks-play{padding:9px;font-size:23px}
  .ks-online{padding:8px}
  .ks-side-circles button span{font-size:6.5px}
  .ks-rank{display:none}
  .ks-joybase{opacity:.4}
  .ks-timer{font-size:15px;padding:3px 11px}
  .ks-actions{right:calc(18px + env(safe-area-inset-right));bottom:calc(62px + env(safe-area-inset-bottom))}
  .ks-hud-bottom{left:calc(16px + env(safe-area-inset-left))}
  .ks-board{right:0}
}

/* ===== v4 reference HUD / lobby / garage ===== */
.ks-vignette{background:none}
.ks-hud-top{position:absolute;top:0;left:0;right:0;z-index:20;display:flex;justify-content:space-between;align-items:flex-start;padding:calc(8px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) 0 calc(10px + env(safe-area-inset-left));pointer-events:none}
.ks-hud-left{display:flex;flex-direction:column;gap:5px;width:min(19vw,168px)}
.ks-pos-pill{align-self:flex-start;background:linear-gradient(180deg,#38BDF8,#1D7FE0);border:2.5px solid #fff;border-radius:12px;color:#fff;font-family:'Lilita One',sans-serif;font-size:21px;line-height:1;padding:5px 14px;box-shadow:0 4px 0 rgba(13,60,110,.85);text-shadow:0 2px 0 rgba(13,60,110,.7)}
.ks-pos-pill span{font-size:14px;opacity:.92}
.ks-board{background:rgba(29,111,196,.62);border:2px solid rgba(255,255,255,.75);border-radius:12px;padding:4px 6px;min-width:0;backdrop-filter:blur(4px);color:#fff}
.ks-board-row{font-size:12.5px;padding:1.5px 5px;border-radius:7px;text-shadow:0 1px 0 rgba(13,60,110,.8)}
.ks-board-me{background:#FDE047;color:#17365D;font-weight:900;text-shadow:none}
.ks-board-rank{color:inherit;opacity:.85;width:13px}
.ks-board-name{max-width:none}
.ks-hud-centre{display:flex;align-items:center;gap:8px;margin-top:2px}
.ks-health-pill{display:flex;align-items:center;gap:7px;background:rgba(255,255,255,.94);border:2.5px solid #1D7FE0;border-radius:999px;padding:5px 14px;color:#17365D;font-weight:900;font-size:15px;box-shadow:0 4px 0 rgba(13,60,110,.8)}
.ks-health-pill .ks-hpbar{width:min(17vw,132px);height:12px;background:#DCE9F5;border:1.5px solid #B9D2EA}
.ks-timer{background:linear-gradient(180deg,#38BDF8,#1D7FE0);border:2.5px solid #fff;color:#fff;font-family:'Lilita One',sans-serif;font-weight:400;font-size:19px;padding:5px 16px;box-shadow:0 4px 0 rgba(13,60,110,.85);text-shadow:0 2px 0 rgba(13,60,110,.7)}
.ks-timer-low{background:linear-gradient(180deg,#FB7185,#E11D48)}
.ks-hud-icons{display:flex;gap:6px;pointer-events:auto}
.ks-sqbtn{width:38px;height:38px;border-radius:10px;border:2px solid rgba(255,255,255,.9);background:rgba(71,105,140,.78);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;text-decoration:none;box-shadow:0 3px 0 rgba(13,60,110,.8);touch-action:none}
.ks-sqbtn:active{transform:translateY(2px);box-shadow:0 1px 0 rgba(13,60,110,.8)}
.ks-feed{top:16%;left:0;right:0;transform:none}
.ks-feed-row{background:none;border:none;font-family:'Lilita One',sans-serif;font-size:clamp(18px,4.5vh,27px);color:#fff;text-shadow:0 3px 0 rgba(23,54,93,.9),0 0 22px rgba(23,54,93,.55);padding:0}
.ks-steer{position:absolute;left:calc(14px + env(safe-area-inset-left));bottom:calc(14px + env(safe-area-inset-bottom));z-index:16;display:flex;align-items:flex-end;gap:10px}
.ks-steer-btn{width:min(15vh,86px);height:min(15vh,86px);border-radius:50%;border:3px solid rgba(255,255,255,.9);background:rgba(29,127,224,.55);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:none;backdrop-filter:blur(3px);box-shadow:0 5px 0 rgba(13,60,110,.75)}
.ks-steer-btn:active{background:rgba(56,189,248,.85);transform:scale(.94)}
.ks-brake-btn{width:min(10vh,58px);height:min(10vh,58px);border-radius:50%;border:3px solid rgba(255,255,255,.9);background:rgba(71,105,140,.6);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:none;box-shadow:0 4px 0 rgba(13,60,110,.75)}
.ks-brake-btn:active{background:rgba(225,29,72,.8);transform:scale(.94)}
.ks-weapon-btn{position:absolute;right:calc(16px + env(safe-area-inset-right));bottom:calc(14px + env(safe-area-inset-bottom));z-index:16;width:min(14vw,30vh,124px);height:min(14vw,30vh,124px);border-radius:50%;border:5px solid #fff;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:none;box-shadow:0 7px 0 rgba(13,60,110,.85),0 14px 30px rgba(13,60,110,.4);filter:drop-shadow(0 3px 0 rgba(13,60,110,.65))}
.ks-weapon-btn:active{transform:scale(.93)}
.ks-weapon-dim{opacity:.82}
.ks-weapon-gift{width:58%;height:58%;color:#fff;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35))}
.ks-ammo{position:absolute;left:-4px;bottom:2px;min-width:34px;height:34px;padding:0 6px;border-radius:50%;background:#1D7FE0;border:3px solid #fff;color:#fff;font-family:'Lilita One',sans-serif;font-size:17px;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 0 rgba(13,60,110,.85)}
/* lobby */
.ks-menu{background:linear-gradient(180deg,rgba(23,54,93,.34),transparent 34%,transparent 62%,rgba(23,54,93,.42));justify-content:flex-start;padding-top:calc(52px + env(safe-area-inset-top))}
.ks-title{flex-direction:row;gap:12px;align-items:baseline;filter:drop-shadow(0 5px 0 rgba(23,54,93,.9))}
.ks-title-kart{font-size:clamp(34px,8.5vh,58px);color:#fff;-webkit-text-stroke:2px #17365D}
.ks-title-smash{font-size:clamp(38px,9.5vh,64px)}
.ks-title-ridge{font-size:clamp(30px,7.5vh,50px);letter-spacing:.08em;margin-left:0;color:#A3E635;-webkit-text-stroke:2px #17365D}
.ks-subtitle{display:none}
.ks-preview{flex:1;min-height:0}
.ks-lobby-panel{position:absolute;left:calc(14px + env(safe-area-inset-left));top:24%;width:min(26vw,232px);background:rgba(15,42,78,.72);border:2px solid rgba(255,255,255,.55);border-radius:18px;padding:12px;display:flex;flex-direction:column;gap:9px;backdrop-filter:blur(6px);box-shadow:0 10px 26px rgba(13,60,110,.45)}
.ks-lobby-tabs{display:flex;gap:6px}
.ks-lobby-tabs span{flex:1;text-align:center;font-family:'Lilita One',sans-serif;font-size:13px;letter-spacing:.06em;color:#BFE3FF;background:rgba(255,255,255,.12);border-radius:10px;padding:6px 2px}
.ks-lobby-tabs .ks-lobby-tab-on{background:#F97316;color:#fff;box-shadow:0 3px 0 #9A3412}
.ks-lobby-panel .ks-name{background:#fff;color:#17365D;border:3px solid #1D7FE0;padding:9px 12px;font-size:16px}
.ks-lobby-panel .ks-diff{background:rgba(255,255,255,.14);border-color:rgba(255,255,255,.4);color:#DCEEFF;padding:6px 0;font-size:11.5px}
.ks-lobby-panel .ks-diff-on{background:#22C55E;border-color:#fff;color:#fff}
.ks-lobby-garage{display:flex;align-items:center;justify-content:center;gap:7px;background:linear-gradient(180deg,#38BDF8,#1D7FE0);color:#fff;border:2.5px solid #fff;border-radius:13px;padding:9px;font-family:'Lilita One',sans-serif;font-size:16px;letter-spacing:.06em;cursor:pointer;box-shadow:0 5px 0 rgba(13,60,110,.9)}
.ks-lobby-bottom{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(12px + env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:9px;width:min(46vw,420px)}
.ks-play-big{width:min(24vw,230px);min-width:190px;display:flex;align-items:center;justify-content:center;gap:9px;background:linear-gradient(180deg,#FDBA3C,#F97316 58%,#EA580C);color:#fff;border:3.5px solid #fff;border-radius:18px;padding:13px 20px;font-family:'Lilita One',sans-serif;font-size:clamp(28px,7vh,40px);letter-spacing:.07em;cursor:pointer;text-shadow:0 3px 0 rgba(154,52,18,.8);box-shadow:0 9px 0 #9A3412,0 18px 34px rgba(154,52,18,.45)}
.ks-play-big:active{transform:translateY(5px);box-shadow:0 4px 0 #9A3412}
.ks-lobby-bottom .ks-joinrow{display:flex;gap:7px;width:100%}
.ks-lobby-bottom .ks-online{width:auto;flex:1.1;padding:9px 6px;font-size:14px;border:2.5px solid #fff}
.ks-lobby-bottom .ks-code{flex:1.2;padding:8px 6px;font-size:13px;background:rgba(255,255,255,.94);color:#17365D;border:2.5px solid #1D7FE0}
.ks-lobby-bottom .ks-join{flex:.7}
.ks-player-chip{top:calc(8px + env(safe-area-inset-top));left:calc(64px + env(safe-area-inset-left));background:rgba(15,42,78,.72);border:2px solid rgba(255,255,255,.55)}
.ks-wallet{top:calc(8px + env(safe-area-inset-top))}
.ks-side-circles{display:none}
/* garage */
.ks-garage-screen{background:linear-gradient(180deg,rgba(23,54,93,.4),transparent 40%,rgba(23,54,93,.55))}
.ks-garage-cats{position:absolute;left:calc(14px + env(safe-area-inset-left));top:26%;display:flex;flex-direction:column;gap:7px;z-index:5}
.ks-garage-cats span{background:rgba(15,42,78,.72);border:2px solid rgba(255,255,255,.5);color:#DCEEFF;font-family:'Lilita One',sans-serif;font-size:14px;letter-spacing:.04em;border-radius:12px;padding:8px 16px;text-align:left}
.ks-garage-cats .ks-garage-cat-on{background:#F97316;color:#fff;border-color:#fff;box-shadow:0 4px 0 #9A3412}
.ks-garage-card{width:min(72vw,680px);background:rgba(15,42,78,.78);border:2px solid rgba(255,255,255,.55)}
.ks-garage-card .ks-play{background:linear-gradient(180deg,#FDBA3C,#F97316 58%,#EA580C);color:#fff;border:3px solid #fff;box-shadow:0 7px 0 #9A3412;text-shadow:0 2px 0 rgba(154,52,18,.8)}
@media (max-height:500px){
  .ks-hud-left{width:min(20vw,150px)}
  .ks-pos-pill{font-size:17px;padding:4px 11px}
  .ks-board-row{font-size:11px;padding:1px 4px}
  .ks-health-pill{padding:4px 11px;font-size:13px}
  .ks-timer{font-size:16px;padding:4px 13px}
  .ks-sqbtn{width:33px;height:33px}
  .ks-title-kart{font-size:34px}.ks-title-smash{font-size:38px}.ks-title-ridge{font-size:30px}
  .ks-menu{padding-top:calc(42px + env(safe-area-inset-top))}
  .ks-lobby-panel{top:21%;width:min(27vw,216px);padding:9px;gap:7px}
  .ks-lobby-panel .ks-name{padding:7px 10px;font-size:14.5px}
  .ks-play-big{padding:9px 16px;font-size:31px}
  .ks-garage-cats{top:23%}
  .ks-garage-cats span{font-size:12px;padding:6px 12px}
}

.ks-title{transform:skewX(-7deg)}
.ks-title-kart{color:#38BDF8;-webkit-text-stroke:2.5px #0B1026;text-shadow:0 5px 0 #0B1026}
.ks-title-smash{background:linear-gradient(180deg,#FDBA3C,#F97316 60%,#EA580C);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-stroke:2.5px #0B1026;filter:drop-shadow(0 5px 0 #0B1026)}
.ks-title-ridge{color:#A3E635;-webkit-text-stroke:2.5px #0B1026;text-shadow:0 5px 0 #0B1026}
.ks-health-pill{padding-left:34px;position:relative}
.ks-health-pill>svg:first-child{position:absolute;left:-12px;top:50%;transform:translateY(-50%);width:34px;height:34px;filter:drop-shadow(0 3px 0 rgba(13,60,110,.8))}
.ks-weapon-btn{border-color:#1D9BF0;border-width:7px;color:#B45309}
.ks-ammo{left:-16px;bottom:-8px}

.ks-player-chip{left:calc(112px + env(safe-area-inset-left))}
.ks-garage-card{margin-top:auto}
@media (max-height:500px){.ks-player-chip{top:calc(6px + env(safe-area-inset-top))}}

.ks-player-chip{color:#fff}
.ks-player-chip b{color:#fff}

/* v5 */
.ks-board{background:rgba(29,127,224,.55);border-color:rgba(147,211,252,.9)}
.ks-board-row:nth-child(even){background:rgba(124,58,237,.28)}
.ks-board-me{background:transparent!important;color:#FDE047!important}
.ks-lvl-badge{width:19px;height:19px;flex:none;display:flex;align-items:center;justify-content:center;background:#1D4ED8;border:1.5px solid #BAE6FD;color:#fff;font-size:10px;font-weight:900;clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)}
.ks-health-pill{background:transparent;border:none;box-shadow:none;padding-left:40px}
.ks-health-pill .ks-hpbar{width:min(18vw,150px);height:26px;background:rgba(255,255,255,.35);border:3px solid #1D7FE0;border-radius:999px}
.ks-health-pill b{display:none}
.ks-clock{width:38px;height:38px;margin:-8px 2px -8px -14px;border-radius:50%;background:#fff;color:#1D7FE0;display:flex;align-items:center;justify-content:center;border:3px solid #1D7FE0}
.ks-sqbtn{background:linear-gradient(180deg,#38BDF8,#1D7FE0);border-color:#BAE6FD}
.ks-hud-right{display:flex;flex-direction:column;align-items:flex-end;gap:3px}
.ks-fps{color:#fff;font-weight:900;font-size:13px;line-height:1.15;text-align:right;text-shadow:0 2px 0 rgba(13,60,110,.85)}
.ks-steer-btn{width:min(11vh,62px);height:min(11vh,62px);background:rgba(29,127,224,.42)}
.ks-brake-btn{width:min(8vh,46px);height:min(8vh,46px)}
.ks-weapon-btn{border:4px solid rgba(186,230,253,.95);color:#fff}
.ks-bullets{display:grid;grid-template-columns:repeat(4,1fr);gap:5px 7px;transform:rotate(0deg)}
.ks-bullets i{width:11px;height:30px;background:linear-gradient(180deg,#F97316 0 28%,#FDE047 30%);clip-path:polygon(50% 0,100% 28%,100% 100%,0 100%,0 28%);filter:drop-shadow(0 2px 1px rgba(13,60,110,.6))}
.ks-spiky{font-size:64px;color:#E5E7EB;text-shadow:0 3px 0 #475569}
.ks-menu{background:linear-gradient(180deg,rgba(125,211,252,.12),transparent 45%,rgba(23,54,93,.28))}
.ks-lobby-panel{background:rgba(15,42,78,.55)}
.ks-play-big{width:min(27vw,260px);padding:16px 22px;font-size:clamp(34px,8vh,46px)}

/* v6 */
.ks-pos-pill{display:flex;align-items:center;gap:8px;padding:4px 16px 4px 5px;border-radius:999px}
.ks-pos-icon{width:30px;height:30px;border-radius:9px;background:#fff;color:#1D7FE0;display:flex;align-items:center;justify-content:center}
.ks-health-pill{padding-left:26px}
.ks-health-pill>svg:first-child{left:-16px;width:42px;height:42px}
.ks-health-pill .ks-hpbar{width:min(19vw,164px);height:28px;background:#fff;margin-left:-8px}
.ks-timer{position:relative;padding-right:22px}
.ks-info-badge{position:absolute;right:-9px;top:-9px;width:22px;height:22px;border-radius:50%;background:#1D7FE0;border:2.5px solid #fff;color:#fff;font-size:13px;font-family:Georgia,serif;font-style:italic;display:flex;align-items:center;justify-content:center;text-shadow:none}
.ks-boost-btn span{font-family:'Lilita One',sans-serif;font-size:14px;background:rgba(255,255,255,.28);border-radius:6px;padding:2px 4px}
.ks-lobby-panel{width:min(23vw,204px);top:22%;padding:10px}
.ks-title{margin-left:16vw}
.ks-lobby-bottom{left:58%}
@media (max-height:500px){.ks-lobby-panel{width:min(24vw,196px)}}

/* v7 screenshot-only */
.ks-hud-left{width:min(18vw,154px)}
.ks-board{background:rgba(29,127,224,.48);padding:3px 5px}
.ks-board-row{font-size:11.5px;padding:1px 4px}
.ks-weapon-btn{width:min(15.5vw,34vh,138px);height:min(15.5vw,34vh,138px)}
.ks-bullets{gap:6px 8px}
.ks-bullets i{width:14px;height:40px}
.ks-lobby-panel{background:rgba(15,42,78,.40)}
.ks-title{margin-left:10vw}
.ks-lobby-bottom{left:56%}
@media (max-height:500px){.ks-board-row{font-size:10.5px}.ks-bullets i{width:12px;height:34px}}


/* v9 user-screenshot exact layout */
.ks-right-pills{position:absolute;right:12px;top:19%;display:flex;flex-direction:column;gap:7px;z-index:6}.ks-right-pills span{background:linear-gradient(180deg,#BFE6FF,#7CC4F5);color:#14508F;font-weight:800;font-size:12.5px;border:2.5px solid #fff;border-radius:12px;padding:6px 12px;box-shadow:0 3px 0 rgba(13,60,110,.55);min-width:118px;text-align:left}

.ks-steer-btn{position:absolute;bottom:19%;z-index:16;width:min(20vw,34vh);height:min(20vw,34vh);border-radius:24%;border:none;background:rgba(255,255,255,.34);color:rgba(255,255,255,.55);display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:none;box-shadow:none;backdrop-filter:none}
.ks-steer-btn svg{width:62%;height:62%}
.ks-steer-l{left:3.5%}.ks-steer-r{right:3.5%}
.ks-steer-btn:active{background:rgba(255,255,255,.55);transform:scale(.97)}
.ks-pedal{position:absolute;bottom:2.5%;z-index:16;width:min(15vw,26vh);height:min(11vw,19vh);border:none;cursor:pointer;touch-action:none;background:rgba(255,255,255,.34);clip-path:polygon(6% 0,94% 0,100% 78%,88% 100%,12% 100%,0 78%);display:flex;align-items:center;justify-content:center}
.ks-pedal-l{left:4.5%}.ks-pedal-r{right:4.5%}
.ks-pedal span{display:grid;grid-template-columns:repeat(4,1fr);gap:38% 55%;width:56%;height:44%}
.ks-pedal i{width:100%;aspect-ratio:1;border-radius:50%;background:rgba(255,255,255,.5)}
.ks-pedal:active{background:rgba(255,255,255,.55)}
.ks-weapon-btn{right:2.2%;bottom:auto;top:23%;width:min(12.5vw,27vh,118px);height:min(12.5vw,27vh,118px)}
.ks-board-dots{text-align:center;letter-spacing:3px;font-size:10px;line-height:1;color:#fff;opacity:.9}
.ks-menu{background:transparent}
.ks-title{margin-top:2vh}
.ks-lobby-panel{top:19%;background:rgba(21,101,192,.88);border:3px solid rgba(255,255,255,.75)}
.ks-play-big{background:linear-gradient(180deg,#FFC21C,#FF9E00);border-color:#fff;box-shadow:0 7px 0 #D97706;border-radius:16px}
@media (max-height:500px){.ks-steer-btn{bottom:20%}.ks-weapon-btn{top:22%}}
/* v9 screenshot-only */
.ks-hud-left{width:min(19vw,164px)}
.ks-board{background:rgba(59,154,232,.42);padding:2px 5px;border-radius:10px}
.ks-board-row{font-size:11px;line-height:1.25;padding:1px 4px}
.ks-menu{background:linear-gradient(180deg,rgba(125,211,252,.03),transparent 55%,rgba(23,54,93,.12))}
@media (max-height:500px){.ks-board-row{font-size:10px;line-height:1.2}}
/* v8 screenshot-only */
.ks-weapon-btn{right:calc(26px + env(safe-area-inset-right));bottom:calc(24px + env(safe-area-inset-bottom));width:min(15vw,32vh,132px);height:min(15vw,32vh,132px)}
.ks-ammo{left:-12px;bottom:-4px}
.ks-bullets{grid-template-columns:repeat(5,1fr);gap:7px 6px}
.ks-bullets i{width:16px;height:46px;background:linear-gradient(180deg,#F97316 0 24%,#FDE047 26% 82%,#EAB308 84%);border-radius:3px}
.ks-lobby-panel{background:rgba(15,42,78,.30);border-color:rgba(255,255,255,.42);box-shadow:0 8px 22px rgba(13,60,110,.28)}
.ks-menu{background:linear-gradient(180deg,rgba(125,211,252,.06),transparent 48%,rgba(23,54,93,.20))}
@media (max-height:500px){.ks-bullets i{width:14px;height:40px}.ks-weapon-btn{right:calc(22px + env(safe-area-inset-right));bottom:calc(20px + env(safe-area-inset-bottom))}}

/* ===== v10 user screenshots exact layout (own name/artwork) ===== */
.ks-home10{background:transparent;padding:0;overflow:hidden}
.ks-economy{position:absolute;top:1.2%;left:1%;display:flex;gap:6px;align-items:center;z-index:8;font-weight:900;color:#14508F}
.ks-economy>span,.ks-eco-shop{display:flex;align-items:center;gap:5px;background:linear-gradient(180deg,#BFE6FF,#7CC4F5);border:2.5px solid #fff;border-radius:10px;padding:4px 10px;font-size:12.5px;box-shadow:0 3px 0 rgba(13,60,110,.5)}
.ks-eco-level b{background:#1D7FE0;color:#fff;border-radius:7px;padding:1px 7px;margin-left:-6px}
.ks-eco-season{flex-direction:column;line-height:1.05;font-size:9px!important;letter-spacing:.04em}
.ks-eco-season b{font-size:11px}
.ks-eco-shop{cursor:pointer;font-family:inherit}
.ks-home-left{position:absolute;left:1.6%;top:17%;width:21.5%;z-index:8;background:linear-gradient(180deg,#2E9BE6,#1D7FE0);border:3px solid rgba(255,255,255,.85);border-radius:18px;padding:10px;display:flex;flex-direction:column;gap:8px;box-shadow:0 8px 22px rgba(13,60,110,.4)}
.ks-namebox{display:flex;align-items:center;background:#fff;border-radius:11px;padding:3px 10px 3px 4px}
.ks-name10{flex:1;min-width:0;border:none;outline:none;font:inherit;font-weight:900;color:#1D7FE0;font-size:17px;padding:6px 8px;background:transparent}
.ks-namebox span{color:#7CC4F5;font-weight:900}
.ks-customize10{display:flex;align-items:center;justify-content:center;gap:8px;background:linear-gradient(180deg,#FFC21C,#FF8A00);color:#fff;border:3px solid #fff;border-radius:13px;padding:10px;font-family:'Lilita One',sans-serif;font-size:21px;letter-spacing:.03em;cursor:pointer;text-shadow:0 2px 0 rgba(154,52,18,.7);box-shadow:0 5px 0 #D97706}
.ks-signout10{background:linear-gradient(180deg,#38BDF8,#1D7FE0);color:#fff;border:3px solid rgba(255,255,255,.9);border-radius:13px;padding:9px;font-family:'Lilita One',sans-serif;font-size:19px;cursor:pointer;box-shadow:0 5px 0 rgba(13,60,110,.8)}
.ks-news10{position:absolute;left:1.6%;top:57%;width:21.5%;z-index:8;background:linear-gradient(180deg,#2E9BE6,#1D7FE0);border:3px solid rgba(255,255,255,.85);border-radius:16px;padding:24px 8px 8px;display:flex;flex-direction:column;gap:6px;box-shadow:0 8px 22px rgba(13,60,110,.4)}
.ks-news-tabs{position:absolute;top:-17px;left:12px;display:flex;gap:6px}
.ks-news-tabs span{position:relative;background:#14508F;color:#fff;border:2.5px solid #fff;border-bottom:none;border-radius:10px 10px 0 0;padding:5px 13px;display:flex}
.ks-news-tabs span.on{background:#1D7FE0}
.ks-news-tabs i{position:absolute;right:-7px;top:-7px;width:16px;height:16px;border-radius:50%;background:#F97316;color:#fff;font-size:10px;font-style:italic;display:flex;align-items:center;justify-content:center}
.ks-news-row{background:rgba(191,230,255,.55);color:#fff;font-weight:800;font-size:12px;border-radius:10px;padding:7px 9px;text-shadow:0 1px 0 rgba(13,60,110,.6);white-space:nowrap;overflow:hidden}
.ks-right10{top:8.5%;right:1.2%;gap:6px}
.ks-right10 span{position:relative;display:flex;align-items:center;gap:8px;min-width:158px;padding:5px 26px 5px 6px;font-size:12px;border-radius:12px}
.ks-right10 span>i{position:absolute;right:-5px;top:50%;transform:translateY(-50%);width:17px;height:17px;border-radius:50%;background:#F97316;color:#fff;font-size:10px;font-style:italic;display:flex;align-items:center;justify-content:center}
.ks-pill-ico{width:30px;height:30px;flex:none;border-radius:50%;background:#fff;color:#1D7FE0;display:flex;align-items:center;justify-content:center;font-size:15px}
.ks-pill-ico.wheel{background:conic-gradient(#F97316,#FDE047,#22C55E,#38BDF8,#A855F7,#F97316);color:#fff}
.ks-pill-ico.watchico{background:#1D7FE0;color:#fff;font-family:'Lilita One',sans-serif}
.ks-pill-ico.boost{background:#E5E7EB;color:#6B7280;font-size:12px;border-radius:9px}
.ks-title10{position:absolute;top:5%;left:50%;transform:translateX(-42%) skewX(-8deg);margin:0;display:flex;flex-direction:column;align-items:center;line-height:.92;z-index:7;pointer-events:none}
.ks-title-line1{font-family:'Lilita One',sans-serif;font-size:clamp(34px,9vh,52px);letter-spacing:.02em;background:linear-gradient(180deg,#7DD3FC,#1D7FE0 70%);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-stroke:2.5px #0B1026;filter:drop-shadow(0 5px 0 #0B1026)}
.ks-title-line2{font-family:'Lilita One',sans-serif;font-size:clamp(44px,11.5vh,68px);letter-spacing:.06em;background:linear-gradient(180deg,#FDE047,#F97316 55%,#EA580C);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-stroke:3px #0B1026;filter:drop-shadow(0 6px 0 #0B1026)}
.ks-bottom10{left:52%;bottom:3.5%;width:min(34vw,380px);gap:8px;z-index:8}
.ks-playrow10{display:flex;width:100%}
.ks-play10{flex:1;width:auto;min-width:0;border-radius:16px 6px 6px 16px;padding:12px 10px;font-size:clamp(34px,9vh,48px)}
.ks-play-seg10{width:22%;background:linear-gradient(180deg,#FFC21C,#FF8A00);border:3.5px solid #fff;border-left:3px solid rgba(154,52,18,.45);border-radius:6px 16px 16px 6px;cursor:pointer;box-shadow:0 7px 0 #D97706;display:flex;align-items:center;justify-content:center}
.ks-tri10{width:0;height:0;border-left:17px solid transparent;border-right:17px solid transparent;border-bottom:26px solid #fff;filter:drop-shadow(0 3px 0 rgba(154,52,18,.6))}
.ks-bottom10 .ks-joinrow{width:88%}
.ks-bottom10 .ks-online,.ks-bottom10 .ks-join{background:linear-gradient(180deg,#38BDF8,#1D7FE0);color:#fff;border:3px solid #fff;border-radius:999px;font-family:'Lilita One',sans-serif;font-size:17px;padding:7px 6px;box-shadow:0 5px 0 rgba(13,60,110,.85);cursor:pointer}
.ks-bottom10 .ks-code{border-radius:999px;text-align:center;font-weight:900}
.ks-home-icons10{position:absolute;right:1.2%;bottom:2.5%;display:flex;align-items:center;gap:7px;z-index:8}
.ks-home-icons10 a,.ks-home-icons10 button{position:relative;width:48px;height:48px;border-radius:13px;background:linear-gradient(180deg,#38BDF8,#1D7FE0);border:3px solid #fff;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 5px 0 rgba(13,60,110,.85);text-decoration:none}
.ks-home-icons10 small{position:absolute;bottom:1px;font-size:9px;font-weight:900}
.ks-brand10{color:#fff;font-family:'Lilita One',sans-serif;font-size:17px;line-height:.95;text-shadow:0 3px 0 rgba(13,60,110,.85)}
.ks-version10{display:none;position:absolute;bottom:1.2%;left:52%;transform:translateX(-50%);color:#fff;font-size:11px;font-weight:800;text-shadow:0 2px 0 rgba(13,60,110,.8);z-index:7}
/* controls exact: huge translucent chevron pads + dotted pedals + weapon above right */
.ks-steer-btn{bottom:17%;width:21.5vw;height:min(34vh,20vw);border-radius:18%;background:rgba(255,255,255,.36);color:rgba(255,255,255,.62)}
.ks-steer-btn svg{width:58%;height:58%}
.ks-steer-l{left:3%}.ks-steer-r{right:3%}
.ks-pedal{bottom:2%;width:15.5vw;height:min(15vh,11vw)}
.ks-pedal-l{left:4%}.ks-pedal-r{right:4%}
.ks-weapon-btn{right:2.4%;top:26%;bottom:auto;width:min(13.8vw,29vh,124px);height:min(13.8vw,29vh,124px)}
.ks-pos-icon{flex-direction:column;gap:0;line-height:1}
.ks-podium-person{width:13px;height:10px;background:#1D7FE0;border-radius:6px 6px 2px 2px;margin-top:-2px}
@media (max-height:500px){
 .ks-home-left{top:15%;padding:7px;gap:6px}.ks-customize10{font-size:17px;padding:7px}.ks-signout10{font-size:15px;padding:6px}.ks-name10{font-size:14px}
 .ks-news10{top:58%;padding-top:20px}.ks-news-row{font-size:10.5px;padding:5px 7px}
 .ks-right10 span{min-width:138px;font-size:11px;padding-top:3px;padding-bottom:3px}.ks-pill-ico{width:25px;height:25px}
 .ks-economy>span,.ks-eco-shop{font-size:11px;padding:3px 8px}
 .ks-home-icons10 a,.ks-home-icons10 button{width:40px;height:40px}
 .ks-steer-btn{bottom:18%}.ks-weapon-btn{top:21%}
}

/* sign in modal */
.ks-signin10{display:flex;align-items:center;justify-content:center;gap:7px}
.ks-account10{color:#DCEEFF;font-size:11px;font-weight:800;text-align:center;text-shadow:0 1px 0 rgba(13,60,110,.7)}
.ks-auth-backdrop{position:absolute;inset:0;z-index:40;background:rgba(11,32,74,.58);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:14px}
.ks-auth-modal{position:relative;width:min(92vw,400px);max-height:96dvh;overflow-y:auto;background:linear-gradient(180deg,#2E9BE6,#1D7FE0);border:3.5px solid #fff;border-radius:22px;padding:16px 20px 14px;box-shadow:0 12px 0 rgba(13,60,110,.75),0 26px 50px rgba(11,32,74,.5);display:flex;flex-direction:column;gap:8px;color:#fff}
.ks-auth-x{position:absolute;right:10px;top:10px;width:36px;height:36px;border-radius:50%;border:3px solid #fff;background:#E8322A;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 0 rgba(120,10,10,.8);z-index:2}
.ks-auth-x:active{transform:translateY(2px)}
.ks-auth-title{font-family:'Lilita One',sans-serif;font-size:34px;text-align:center;letter-spacing:.03em;text-shadow:0 3px 0 rgba(13,60,110,.85)}
.ks-auth-sub{text-align:center;font-weight:800;font-size:12.5px;color:#DCEEFF;margin-top:-5px}
.ks-auth-tabs{display:flex;background:rgba(13,60,110,.45);border:2.5px solid rgba(255,255,255,.7);border-radius:12px;padding:3px;gap:3px}
.ks-auth-tabs button{flex:1;border:none;background:transparent;color:#DCEEFF;font-family:'Lilita One',sans-serif;font-size:15px;padding:6px;border-radius:9px;cursor:pointer}
.ks-auth-tabs button.on{background:#FFC21C;color:#7C3F00;box-shadow:0 3px 0 #D97706}
.ks-auth-btn{display:flex;align-items:center;justify-content:center;gap:10px;background:#fff;color:#17365D;border:3px solid #fff;border-radius:13px;padding:10px;font:inherit;font-weight:900;font-size:15.5px;cursor:pointer;box-shadow:0 5px 0 rgba(13,60,110,.85)}
.ks-auth-btn:active,.ks-auth-email-btn:active{transform:translateY(3px);box-shadow:0 2px 0 rgba(13,60,110,.85)}
.ks-google-g{font-size:21px;font-weight:900;background:linear-gradient(90deg,#4285F4,#EA4335,#FBBC05,#34A853);-webkit-background-clip:text;background-clip:text;color:transparent}
.ks-auth-apple{background:#111827;color:#fff}
.ks-auth-discord{background:#5865F2;color:#fff}
.ks-auth-or{display:flex;align-items:center;gap:10px;color:#DCEEFF;font-size:11.5px;font-weight:900;text-transform:uppercase;letter-spacing:.08em}
.ks-auth-or:before,.ks-auth-or:after{content:"";flex:1;height:2px;background:rgba(255,255,255,.55);border-radius:2px}
.ks-auth-fields{display:grid;grid-template-columns:1fr 1.35fr;gap:7px}.ks-auth-fields .ks-auth-input{min-width:0}
.ks-auth-input{border:3px solid #BAE6FD;border-radius:12px;padding:9px 12px;font:inherit;font-weight:800;color:#17365D;outline:none;background:#fff}
.ks-auth-input:focus{border-color:#FFC21C}
.ks-auth-error{background:#FEE2E2;color:#B91C1C;font-weight:900;font-size:12.5px;border-radius:9px;padding:6px 10px;text-align:center}
.ks-auth-email-btn{display:flex;align-items:center;justify-content:center;gap:9px;background:linear-gradient(180deg,#FFC21C,#FF8A00);color:#fff;border:3px solid #fff;border-radius:13px;padding:11px;font-family:'Lilita One',sans-serif;font-size:18px;letter-spacing:.03em;cursor:pointer;text-shadow:0 2px 0 rgba(154,52,18,.7);box-shadow:0 5px 0 #D97706}
.ks-auth-note{text-align:center;font-size:11px;font-weight:800;color:#DCEEFF}
@media (max-height:500px){.ks-auth-modal{gap:5px;padding:9px 16px 8px;width:min(94vw,430px)}.ks-auth-title{font-size:24px}.ks-auth-sub{font-size:11px}.ks-auth-tabs button{padding:4px;font-size:13.5px}.ks-auth-btn{padding:6px;font-size:14px}.ks-auth-input{padding:6px 10px}.ks-auth-email-btn{padding:7px;font-size:15.5px}.ks-auth-note{font-size:10px}}

/* ===== v11 mobile tadga: clear, solid controls, big title, sign-in ===== */
.ks-title10{top:5.5%;left:54%;transform:translateX(-50%) skewX(-8deg)}
.ks-title-line1{font-size:clamp(40px,10.5vh,60px)}
.ks-title-line2{font-size:clamp(52px,13.5vh,78px)}
.ks-bottom10 .ks-joinrow{width:72%;margin:0 auto}
.ks-steer-btn{background:rgba(255,255,255,.52);color:#ffffff;box-shadow:inset 0 0 0 3px rgba(255,255,255,.55)}
.ks-steer-btn svg{filter:drop-shadow(0 3px 3px rgba(76,29,149,.45))}
.ks-steer-btn:active{background:rgba(255,255,255,.72)}
.ks-pedal{background:rgba(255,255,255,.52)}
.ks-pedal i{background:rgba(255,255,255,.92)}
.ks-pedal:active{background:rgba(255,255,255,.72)}
.ks-board-row{font-size:12.5px;line-height:1.45}
.ks-board-dots{font-size:11px;line-height:1.1}
.ks-news-row{display:flex;align-items:center;gap:8px;font-size:12.5px}
.ks-right10 span{font-size:13px}
.ks-economy>span,.ks-eco-shop{font-size:13px}
.ks-auth-backdrop{background:rgba(8,24,60,.72)}
.ks-auth-x{background:linear-gradient(180deg,#38BDF8,#1D7FE0);box-shadow:0 4px 0 rgba(13,60,110,.85)}
.ks-auth-apple{background:#ffffff;color:#17365D}
.ks-auth-email-btn{background:linear-gradient(180deg,#F0441E,#D92D20);box-shadow:0 5px 0 #991B1B;text-shadow:0 2px 0 rgba(120,10,10,.7)}
.ks-auth-modal{gap:9px}
/* ===== v12 chunky solid controls, weapon fills circle ===== */
.ks-steer-btn{background:rgba(255,255,255,.62);color:rgba(76,29,149,.88);box-shadow:inset 0 0 0 4px rgba(255,255,255,.75)}
.ks-steer-btn svg{width:72%;height:72%;stroke-width:5.5;filter:none}
.ks-steer-btn:active{background:rgba(255,255,255,.85);color:#4C1D95}
.ks-pedal{background:rgba(255,255,255,.62)}
.ks-pedal span{gap:30% 42%;width:64%;height:52%}
.ks-pedal i{background:rgba(76,29,149,.55);box-shadow:inset 0 0 0 2px rgba(255,255,255,.8)}
.ks-pedal:active{background:rgba(255,255,255,.85)}
.ks-weapon-btn svg{width:78%;height:78%}
.ks-bullets{transform:scale(1.12)}
@media (max-height:500px){
 .ks-title-line1{font-size:34px}.ks-title-line2{font-size:46px}
 .ks-board-row{font-size:11.5px}
 .ks-news-row{font-size:11px}
 .ks-auth-title{font-size:27px}
}

/* ===== v13 title no overlap, translucent chevron cutout ===== */
.ks-title10{top:8.5%;left:51%;z-index:9}
.ks-title-line1{font-size:clamp(44px,11.5vh,66px);-webkit-text-stroke:2px #17365D;text-shadow:0 5px 0 #17365D}
.ks-title-line2{font-size:clamp(56px,14.5vh,84px);-webkit-text-stroke:2px #17365D;text-shadow:0 6px 0 #7C2D12}
.ks-economy{max-width:62vw;flex-wrap:nowrap;transform:scale(.82);transform-origin:top left}
.ks-steer-btn{background:rgba(255,255,255,.42);color:rgba(255,255,255,.9);box-shadow:inset 0 0 0 3px rgba(255,255,255,.5)}
.ks-steer-btn svg{width:64%;height:64%;stroke-width:6;filter:drop-shadow(0 2px 2px rgba(76,29,149,.35))}
.ks-steer-btn:active{background:rgba(255,255,255,.62);color:#ffffff}
.ks-pedal{background:rgba(255,255,255,.42)}
.ks-pedal i{background:rgba(255,255,255,.85)}
@media (max-height:500px){.ks-title10{top:9%}.ks-title-line1{font-size:36px}.ks-title-line2{font-size:47px}}

/* ===== v14 title-kart gap, clear pedal dots, chunky weapon ===== */
.ks-title10{top:3.5%}
.ks-pedal{background:rgba(255,255,255,.5)}
.ks-pedal span{gap:26% 38%;width:68%;height:56%}
.ks-pedal i{background:rgba(76,29,149,.72);box-shadow:inset 0 0 0 2.5px rgba(255,255,255,.95),0 1px 3px rgba(30,10,80,.35)}
.ks-pedal:active{background:rgba(255,255,255,.78)}
.ks-bullets{gap:7px 6px;transform:scale(1.18)}
.ks-bullets i{width:19px;height:48px;border-radius:4px;background:linear-gradient(180deg,#EA580C 0 22%,#FDE047 24% 80%,#CA8A04 82%);box-shadow:inset -3px 0 0 rgba(146,64,14,.45)}
@media (max-height:500px){.ks-title10{top:3%}.ks-title-line1{font-size:33px}.ks-title-line2{font-size:44px}.ks-bullets i{width:17px;height:42px}}

/* ===== v14 white font contrast: strong shadow + outline ===== */
.ks-position,.ks-timer,.ks-board,.ks-board-row,.ks-fps,.ks-economy,.ks-eco-pill,.ks-eco-level,.ks-eco-season,.ks-news-row,.ks-right10,.ks-home-left,.ks-name10,.ks-play,.ks-create-join button,.ks-banner,.ks-count,.ks-feed-row,.ks-ammo,.ks-auth-title,.ks-auth-btn{text-shadow:0 2px 0 rgba(10,25,70,.85),0 0 6px rgba(10,25,70,.55),1px 0 0 rgba(10,25,70,.45),-1px 0 0 rgba(10,25,70,.45),0 -1px 0 rgba(10,25,70,.45)}
.ks-board{background:rgba(18,64,160,.72)!important;border:2px solid rgba(255,255,255,.85)}
.ks-board-row{color:#fff;font-weight:900}
.ks-fps{color:#fff;font-weight:900}
.ks-position,.ks-timer{color:#fff;font-weight:900}
.ks-news-row{color:#fff;font-weight:800}
.ks-right10 button,.ks-right10 span{color:#0B2A5B;font-weight:900;text-shadow:0 1px 0 rgba(255,255,255,.9)}
.ks-name10{color:#0B2A5B!important;font-weight:900;text-shadow:none}
.ks-title-line1{-webkit-text-stroke:2.5px #0B2A5B;filter:drop-shadow(0 4px 0 rgba(11,42,91,.9)) drop-shadow(0 0 8px rgba(11,42,91,.45))}
.ks-title-line2{-webkit-text-stroke:2.5px #7C2D12;filter:drop-shadow(0 4px 0 rgba(124,45,18,.9)) drop-shadow(0 0 8px rgba(124,45,18,.4))}

.ks-title10{top:10.5%!important}
@media (max-height:500px){.ks-title10{top:10%!important}.ks-title-line1{font-size:30px}.ks-title-line2{font-size:40px}}

/* ===== v15 home kart full, weapon clip, dark font on light pills ===== */
.ks-title10{top:1.5%!important;left:55%}
.ks-title-line1{font-size:27px}.ks-title-line2{font-size:36px}
.ks-weapon-btn{overflow:hidden}
.ks-bullets{transform:none;gap:6px 5px}
.ks-bullets i{width:13px;height:34px}
.ks-ammo{left:3px;bottom:3px;min-width:30px;height:30px;font-size:15px}
.ks-economy,.ks-economy>span,.ks-eco-pill,.ks-eco-level,.ks-eco-season,.ks-eco-shop{color:#0B2A5B!important;font-weight:900;text-shadow:none!important}
.ks-eco-level b{color:#fff}
.ks-news-row{background:rgba(219,240,255,.88);color:#0B2A5B!important;font-weight:900;text-shadow:none!important}
.ks-namebox span{color:#0B2A5B}
.ks-right10 button,.ks-right10 span{color:#0B2A5B!important;font-weight:900}
@media (max-height:500px){.ks-title10{top:1%!important}.ks-title-line1{font-size:25px}.ks-title-line2{font-size:33px}.ks-bullets i{width:12px;height:31px}}

/* ===== v16 title bright, chevron cutout, weapon inside ===== */
.ks-title10{top:2%!important;left:54%}
.ks-title-line1{-webkit-text-stroke:0;text-shadow:none;font-size:36px;background:linear-gradient(180deg,#FFFFFF,#BAE6FD 35%,#38BDF8 75%,#0284C7);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 3px 0 #0B2A5B) drop-shadow(0 0 2px #0B2A5B)}
.ks-title-line2{-webkit-text-stroke:0;text-shadow:none;font-size:48px;background:linear-gradient(180deg,#FEF9C3,#FACC15 40%,#F97316 85%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 4px 0 #7C2D12) drop-shadow(0 0 2px #7C2D12)}
.ks-steer-btn{background:rgba(255,255,255,.38);color:rgba(76,29,149,.55);box-shadow:inset 0 0 0 3px rgba(255,255,255,.65)}
.ks-steer-btn svg{width:66%;height:66%;stroke-width:7;filter:none}
.ks-weapon-btn{right:3.2%;top:24%;overflow:hidden}
@media (max-height:500px){.ks-title10{top:1.5%!important}.ks-title-line1{font-size:33px}.ks-title-line2{font-size:44px}}

/* ===== v17 title-economy gap, kart above PLAY, light chevron cutout, big light pedal dots ===== */
.ks-title10{top:6.5%!important;left:53%}
.ks-economy{z-index:10}
.ks-play10{padding:8px 10px}
.ks-steer-btn{background:rgba(255,255,255,.30);color:rgba(255,255,255,.55);box-shadow:inset 0 0 0 3px rgba(255,255,255,.45)}
.ks-steer-btn:active{background:rgba(255,255,255,.5);color:rgba(255,255,255,.85)}
.ks-pedal{background:rgba(255,255,255,.34)}
.ks-pedal span{gap:24% 34%;width:74%;height:62%}
.ks-pedal i{background:rgba(255,255,255,.92);box-shadow:0 1px 3px rgba(76,29,149,.25)}
@media (max-height:500px){.ks-title10{top:6%!important}.ks-title-line1{font-size:29px}.ks-title-line2{font-size:38px}.ks-play10{font-size:38px;padding:6px 10px}}

/* ===== v18 title/kart separate, chevron cutout, big pedal dots, own yellow, chunky weapon ===== */
.ks-title10{top:2.4%!important;left:56%}
.ks-title-line1{font-size:30px}.ks-title-line2{font-size:40px}
.ks-steer-btn{background:rgba(255,255,255,.46);color:rgba(196,181,253,.95);box-shadow:none}
.ks-steer-btn svg{width:70%;height:70%;stroke-width:8;filter:none}
.ks-steer-btn:active{background:rgba(255,255,255,.66);color:#DDD6FE}
.ks-pedal{background:rgba(255,255,255,.46)}
.ks-pedal span{gap:20% 30%;width:80%;height:68%}
.ks-pedal i{background:rgba(255,255,255,.95);box-shadow:none}
.ks-board-me,.ks-board-me .ks-board-name,.ks-board-me b{color:#FDE047!important;font-weight:900}
.ks-weapon-btn svg{width:86%;height:86%;stroke-width:1.6}
.ks-bullets{gap:6px 5px;transform:scale(1.08)}
.ks-bullets i{width:15px;height:40px}
@media (max-height:500px){.ks-title10{top:2%!important;left:56%}.ks-title-line1{font-size:25px}.ks-title-line2{font-size:36px}.ks-bullets i{width:14px;height:36px}}

/* ===== v19 chevron cutout, big pedal dots ===== */
.ks-steer-btn{background:rgba(255,255,255,.40);color:rgba(167,139,250,.85);box-shadow:none;border-radius:22%}
.ks-steer-btn svg{width:74%;height:74%;stroke-width:8.5;filter:none}
.ks-steer-btn:active{background:rgba(255,255,255,.62);color:#C4B5FD}
.ks-pedal{background:rgba(255,255,255,.40)}
.ks-pedal span{gap:18% 26%;width:86%;height:74%}
.ks-pedal i{background:rgba(255,255,255,.97);box-shadow:0 1px 4px rgba(76,29,149,.30)}
.ks-pedal:active{background:rgba(255,255,255,.62)}

/* ===== v20 title gap, chevron cutout (no solid purple), big pedal dots ===== */
.ks-title10{top:0.6%!important;left:54%}
.ks-title-line1{font-size:27px}.ks-title-line2{font-size:37px}
.ks-steer-btn{background:rgba(255,255,255,.52);color:rgba(165,180,252,.42);box-shadow:none;border-radius:24%}
.ks-steer-btn svg{width:68%;height:68%;stroke-width:9;filter:none}
.ks-steer-btn:active{background:rgba(255,255,255,.72);color:rgba(165,180,252,.65)}
.ks-pedal{background:rgba(255,255,255,.48)}
.ks-pedal span{gap:16% 24%;width:92%;height:80%}
.ks-pedal i{background:rgba(255,255,255,.98);box-shadow:0 1px 4px rgba(76,29,149,.22)}
.ks-pedal:active{background:rgba(255,255,255,.7)}
@media (max-height:500px){.ks-title10{top:0.4%!important}.ks-title-line1{font-size:24px}.ks-title-line2{font-size:33px}}
/* ===== v21 GPT layout: big chunky title gap, chevron cutout, trapezoid pedals ===== */
.ks-title10{top:1.2%!important;left:54%}
.ks-title-line1{font-size:clamp(30px,8.6vh,46px);letter-spacing:.03em}
.ks-title-line2{font-size:clamp(40px,11vh,60px);letter-spacing:.08em}
.ks-steer-btn{background:rgba(255,255,255,.40);color:rgba(129,140,248,.30);border-radius:26%;box-shadow:none}
.ks-steer-btn svg{width:64%;height:64%;stroke-width:10}
.ks-steer-btn:active{background:rgba(255,255,255,.58);color:rgba(99,102,241,.45)}
.ks-pedal{background:rgba(255,255,255,.36);clip-path:polygon(2% 0,98% 0,86% 100%,14% 100%);border-radius:0}
.ks-pedal span{gap:18% 28%;width:72%;height:66%}
.ks-pedal i{background:rgba(255,255,255,.88);box-shadow:none}
.ks-pedal:active{background:rgba(255,255,255,.55)}
@media (max-height:500px){.ks-title10{top:0.6%!important}.ks-title-line1{font-size:28px}.ks-title-line2{font-size:38px}}

/* ===== v22 GPT lobby: logo image, hero kart 28%, deep royal checker, translucent controls ===== */
.ks-logo22{position:absolute;top:4.5%;left:50%;transform:translateX(-50%);width:min(38vw,560px);z-index:8;pointer-events:none;filter:drop-shadow(0 8px 14px rgba(4,32,96,.45))}
.ks-logo22 img{width:100%;height:auto;display:block}
.ks-hero22{position:absolute;left:50%;bottom:28%;transform:translateX(-50%);width:min(25.5vw,400px);z-index:7;pointer-events:none;animation:ksHeroBob 2.6s ease-in-out infinite;filter:drop-shadow(0 14px 16px rgba(4,32,96,.40))}
.ks-hero22 img{width:100%;height:auto;display:block}
@keyframes ksHeroBob{0%,100%{transform:translateX(-50%) translateY(0) rotate(-.6deg)}50%{transform:translateX(-50%) translateY(-7px) rotate(.6deg)}}
.ks-steer-btn{background:rgba(255,255,255,.34);color:rgba(129,140,248,.28)}
.ks-pedal{background:rgba(255,255,255,.30)}
@media (max-height:500px){.ks-logo22{top:4%;width:min(35vw,480px)}.ks-hero22{bottom:27.5%;width:min(24.5vw,370px)}}
/* ===== v23 GPT: hero full above PLAY 28%, big pills/economy, PlayRidge one line, light leaderboard ===== */
.ks-logo22{top:11%;width:min(25.5vw,400px)}
.ks-hero22{bottom:30.5%;width:min(28vw,430px)}
.ks-economy{transform:none;gap:7px}
.ks-economy>span,.ks-eco-shop{font-size:15px;padding:6px 13px;border-radius:12px}
.ks-eco-season{font-size:10.5px!important}.ks-eco-season b{font-size:13px}
.ks-right10{top:7.5%;gap:7px}
.ks-right10 span{min-width:196px;font-size:15px;padding:6px 30px 6px 7px;border-radius:14px}
.ks-pill-ico{width:40px;height:40px;font-size:19px}
.ks-right10 span>i{width:21px;height:21px;font-size:12px;right:-6px}
.ks-brand10{white-space:nowrap;font-size:19px}
.ks-board{background:rgba(125,196,245,.55)!important;border:2px solid rgba(255,255,255,.8)}
@media (max-height:500px){
 .ks-logo22{top:11%;width:min(25vw,390px)}
 .ks-hero22{bottom:30%;width:min(27.5vw,410px)}
 .ks-economy>span,.ks-eco-shop{font-size:13.5px;padding:5px 11px}
 .ks-right10 span{min-width:182px;font-size:13.5px;padding-top:4px;padding-bottom:4px}
 .ks-pill-ico{width:34px;height:34px}
 .ks-brand10{font-size:17px}
}

/* ===== v24 GPT: logo35% kart28% PLAY gap, slim sides, glossy economy, clear controls ===== */
.ks-logo22{top:0.8%;width:min(35vw,620px)}
.ks-hero22{bottom:28.5%;width:min(28vw,450px)}
.ks-bottom10{bottom:2.2%;width:min(33vw,410px);gap:6px}
.ks-play10{padding:7px 10px;font-size:clamp(32px,8.4vh,44px)}
.ks-bottom10 .ks-online,.ks-bottom10 .ks-join{font-size:16px;padding:5px 6px}
.ks-home-left{width:19.5%;top:16%}
.ks-news10{width:19.5%;top:59%}
.ks-economy{gap:5px;max-width:60vw}
.ks-economy>span,.ks-eco-shop{background:linear-gradient(180deg,#DFF3FF,#8FD0F8 55%,#5FB2EE);font-size:14px;padding:5px 11px;border-radius:12px;box-shadow:0 3px 0 rgba(13,60,110,.55),inset 0 2px 0 rgba(255,255,255,.85)}
.ks-right10{top:8%;right:2.4%;gap:6px}
.ks-right10 span{min-width:172px;font-size:14px;padding:4px 28px 4px 20px}
.ks-pill-ico{width:38px;height:38px;margin-left:-24px;box-shadow:0 3px 6px rgba(13,60,110,.4),inset 0 2px 0 rgba(255,255,255,.8)}
.ks-steer-btn{background:rgba(255,255,255,.44);color:rgba(99,102,241,.55);box-shadow:inset 0 0 0 3px rgba(255,255,255,.55)}
.ks-steer-btn svg{width:68%;height:68%;stroke-width:9}
.ks-steer-btn:active{background:rgba(255,255,255,.66);color:rgba(79,70,229,.8)}
.ks-pedal{background:rgba(255,255,255,.42)}
.ks-pedal span{gap:16% 22%;width:90%;height:82%}
.ks-pedal i{background:rgba(255,255,255,.98);box-shadow:0 2px 5px rgba(76,29,149,.35)}
.ks-weapon-btn{width:min(14.5vw,30vh,130px);height:min(14.5vw,30vh,130px)}
.ks-bullets{gap:7px 6px;transform:scale(1.14)}
.ks-bullets i{width:16px;height:42px}
@media (max-height:500px){
 .ks-logo22{top:0.6%;width:min(35vw,600px)}
 .ks-hero22{bottom:28.5%;width:min(28vw,440px)}
 .ks-economy>span,.ks-eco-shop{font-size:13px;padding:4px 10px}
 .ks-right10 span{min-width:166px;font-size:13px}
 .ks-pill-ico{width:36px;height:36px}
 .ks-play10{font-size:36px;padding:6px 10px}
}

/* v24b logo below economy, hero above logo, left text fits */
.ks-logo22{top:7.5%;z-index:7}
.ks-hero22{bottom:27%;z-index:9}
.ks-home-left{width:21%}
.ks-news10{width:21%}
.ks-signout10{font-size:16px}
@media (max-height:500px){.ks-logo22{top:7.5%}.ks-hero22{bottom:27%}.ks-signout10{font-size:14.5px}}
/* ===== v25 GPT: tagline clear logo35 kart28 PLAY gap, big pill icons, news fits, chevron cutout, light leaderboard ===== */
.ks-logo22{top:5.2%;width:min(35vw,620px);z-index:9}
.ks-hero22{bottom:24%;width:min(28vw,450px);z-index:7}
.ks-bottom10{bottom:2%;gap:5px}
.ks-play10{padding:5px 10px;font-size:clamp(30px,7.8vh,42px)}
.ks-bottom10 .ks-online,.ks-bottom10 .ks-join{font-size:15px;padding:4px 6px}
.ks-home-left{width:20.5%;top:15%}
.ks-news10{width:20.5%;top:60%}
.ks-news-row{font-size:11.5px;padding:6px 8px;gap:6px}
.ks-economy{transform:scale(.94);transform-origin:top left}
.ks-right10{top:8.5%;right:2.8%;gap:5px}
.ks-right10 span{min-width:178px;font-size:14.5px;padding:4px 28px 4px 26px;overflow:visible}
.ks-pill-ico{width:42px;height:42px;margin-left:-30px}
.ks-right10 span>i{right:-4px}
.ks-steer-btn{background:rgba(255,255,255,.42);color:rgba(148,163,255,.40);box-shadow:inset 0 0 0 3px rgba(255,255,255,.5)}
.ks-steer-btn svg{width:66%;height:66%;stroke-width:8}
.ks-steer-btn:active{background:rgba(255,255,255,.62);color:rgba(129,140,248,.65)}
.ks-board{background:rgba(147,197,253,.50)!important}
@media (max-height:500px){
 .ks-logo22{top:5%;width:min(35vw,600px)}
 .ks-hero22{bottom:24%;width:min(28vw,440px)}
 .ks-news-row{font-size:10.5px;padding:5px 7px}
 .ks-right10 span{min-width:172px;font-size:13.5px}
 .ks-pill-ico{width:40px;height:40px}
 .ks-play10{font-size:34px;padding:5px 10px}
}


/* ===== v26 GPT: logo35 kart28+ PLAY gap, pills no overlap, glossy economy, rounded translucent controls pedal gap ===== */
.ks-logo22{top:3.2%;width:min(35vw,620px);z-index:8}
.ks-hero22{bottom:25.5%;width:min(29vw,460px);z-index:9}
.ks-bottom10{bottom:1.6%}
.ks-economy{transform:none;gap:5px;top:1.4%;left:1.2%}
.ks-economy>span,.ks-eco-shop{background:linear-gradient(180deg,#EAF7FF,#9AD6FA 52%,#5FB2EE);border:2.5px solid #fff;font-size:14px;padding:5px 11px;border-radius:12px;box-shadow:0 3px 0 rgba(13,60,110,.55),inset 0 2px 0 rgba(255,255,255,.95),inset 0 -3px 0 rgba(29,127,224,.35)}
.ks-home-left{width:20%;top:15.5%}
.ks-news10{width:20%;top:60.5%}
.ks-right10{top:6%;right:2.6%;gap:4px;z-index:8}
.ks-right10 span{min-width:170px;font-size:13.5px;padding:2px 26px 2px 24px;border-radius:13px;overflow:visible}
.ks-pill-ico{width:38px;height:38px;margin-left:-28px;flex:none;order:-1;box-shadow:0 3px 6px rgba(13,60,110,.4),inset 0 2px 0 rgba(255,255,255,.85)}
.ks-right10 span>i{right:-4px;width:19px;height:19px}
.ks-home-icons10{bottom:2%;right:1.4%}
.ks-steer-btn{bottom:19.5%;width:20.5vw;height:min(31vh,19vw);border-radius:26%;background:rgba(255,255,255,.40);color:rgba(129,140,248,.38);box-shadow:inset 0 0 0 3px rgba(255,255,255,.55)}
.ks-steer-l{left:3.2%}.ks-steer-r{right:3.2%}
.ks-pedal{bottom:1.8%;width:15vw;height:min(13.5vh,10vw)}
.ks-pedal-l{left:4.6%}.ks-pedal-r{right:4.6%}
@media (max-height:500px){
 .ks-logo22{top:3%;width:min(35vw,600px)}
 .ks-hero22{bottom:25.5%;width:min(29vw,450px)}
 .ks-economy>span,.ks-eco-shop{font-size:13px;padding:4px 10px}
 .ks-right10{top:6%}
 .ks-right10 span{min-width:166px;font-size:13px;padding-top:2px;padding-bottom:2px}
 .ks-pill-ico{width:36px;height:36px}
 .ks-steer-btn{bottom:19.5%}
}


/* v26b logo below economy, hero PLAY gap */
.ks-logo22{top:8.2%;left:52%}
.ks-hero22{bottom:21.5%;width:min(28vw,450px)}
.ks-economy{transform:scale(.92);transform-origin:top left}
.ks-play10{padding:4px 10px;font-size:clamp(30px,7.6vh,40px)}
.ks-bottom10 .ks-online,.ks-bottom10 .ks-join{padding:3px 6px}
@media (max-height:500px){.ks-logo22{top:8%}.ks-hero22{bottom:21.5%;width:min(28vw,440px)}.ks-play10{font-size:33px;padding:4px 10px}}


/* v27 GPT garage + weapon images */
.ks-weapon-img{width:82%;height:82%;object-fit:contain;pointer-events:none;filter:drop-shadow(0 4px 5px rgba(13,60,110,.45))}
.ks-shield-img{position:absolute;right:2%;bottom:2%;width:34%;height:34%;object-fit:contain;pointer-events:none}
.ks-garage27{position:absolute;inset:0;z-index:24;display:flex;flex-direction:column;padding:calc(8px + env(safe-area-inset-top)) 14px calc(10px + env(safe-area-inset-bottom));background:repeating-conic-gradient(#0A56D8 0% 25%,#0847B8 0% 50%) 0 0/56px 56px;font-family:'Outfit Variable',sans-serif}
.ks-g27-top{display:flex;align-items:center;gap:10px}
.ks-g27-back,.ks-g27-gear{width:42px;height:42px;flex:none;border-radius:50%;border:3px solid #7DD3FC;background:linear-gradient(180deg,#38BDF8,#0369A1);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 0 rgba(4,32,96,.6)}
.ks-g27-logo{height:52px;width:auto;filter:drop-shadow(0 4px 6px rgba(4,32,96,.5))}
.ks-g27-pill{margin-left:auto;display:flex;align-items:center;gap:6px;background:linear-gradient(180deg,#1D9BF0,#0369A1);border:2px solid #7DD3FC;color:#fff;font-weight:900;font-size:16px;padding:5px 16px;border-radius:999px;box-shadow:inset 0 2px 0 rgba(255,255,255,.5)}
.ks-g27-pill+.ks-g27-pill{margin-left:0}
.ks-g27-banner{align-self:center;margin-top:2px;background:linear-gradient(180deg,#0B2A5B,#071C3F);border:3px solid #38BDF8;color:#fff;font-family:'Lilita One',sans-serif;font-size:clamp(24px,6vh,38px);letter-spacing:.06em;padding:1px 54px;border-radius:14px;box-shadow:0 5px 0 rgba(4,32,96,.65);text-shadow:0 3px 0 rgba(0,0,0,.4)}
.ks-g27-main{flex:1;display:flex;align-items:center;gap:12px;min-height:0}
.ks-g27-tabs{display:flex;flex-direction:column;gap:8px;width:150px;flex:none}
.ks-g27-tabs button{display:flex;align-items:center;gap:9px;background:linear-gradient(180deg,#1D9BF0,#0369A1);border:2px solid #7DD3FC;color:#fff;font-weight:900;font-size:16px;padding:8px 14px;border-radius:999px;cursor:pointer;box-shadow:0 4px 0 rgba(4,32,96,.55);font-family:inherit}
.ks-g27-tabs button img{width:34px;height:26px;object-fit:contain}
.ks-g27-tabs .ks-g27-tab-on{background:linear-gradient(180deg,#FDE047,#F59E0B);border-color:#FEF08A;color:#7C2D12}
.ks-g27-stage{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;min-width:0}
.ks-g27-arrow{width:52px;height:52px;flex:none;border-radius:50%;border:3px solid #7DD3FC;background:linear-gradient(180deg,#38BDF8,#0369A1);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 0 rgba(4,32,96,.6)}
.ks-g27-kartwrap{position:relative;display:flex;flex-direction:column;align-items:center}
.ks-g27-kart{width:min(34vw,430px);max-height:38vh;object-fit:contain;position:relative;z-index:2;animation:ks-g27-bob 2.2s ease-in-out infinite;filter:drop-shadow(0 10px 12px rgba(4,32,96,.45))}
@keyframes ks-g27-bob{0%,100%{transform:translateY(0) rotate(-1deg)}50%{transform:translateY(-7px) rotate(1deg)}}
.ks-g27-platform{width:min(36vw,460px);height:52px;margin-top:-30px;border-radius:50%;background:radial-gradient(ellipse at 50% 38%,#38BDF8 0 34%,#0369A1 36% 58%,#0B2A5B 60% 100%);box-shadow:0 0 0 4px rgba(125,211,252,.65),0 14px 24px rgba(4,32,96,.55)}
.ks-g27-name{margin-top:6px;color:#fff;font-weight:900;font-size:16px;text-shadow:0 2px 0 rgba(4,32,96,.7)}
.ks-g27-stats{width:190px;flex:none;background:rgba(7,28,63,.88);border:3px solid #38BDF8;border-radius:18px;padding:14px 16px;display:flex;flex-direction:column;gap:12px}
.ks-g27-stat span{color:#fff;font-weight:900;font-size:15px}
.ks-g27-meter{height:12px;border-radius:99px;background:rgba(255,255,255,.22);overflow:hidden;margin-top:4px}
.ks-g27-meter i{display:block;height:100%;border-radius:99px;transition:width .25s}
.ks-g27-bottom{display:flex;align-items:stretch;gap:14px}
.ks-g27-cards{flex:1;display:grid;grid-template-columns:repeat(6,1fr);gap:10px}
.ks-g27-card{background:linear-gradient(180deg,#0B3D91,#071C3F);border:3px solid #1D9BF0;border-radius:16px;padding:6px 4px 5px;display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;font-family:inherit}
.ks-g27-card img{height:52px;width:100%;object-fit:contain}
.ks-g27-card-on{border-color:#A3E635;box-shadow:0 0 0 3px rgba(163,230,53,.55),0 0 18px rgba(163,230,53,.5)}
.ks-g27-wheel{width:44px;height:44px;border-radius:50%;border:7px solid #1F2937;box-shadow:inset 0 0 0 3px rgba(255,255,255,.7)}
.ks-g27-price{display:flex;align-items:center;gap:4px;color:#FDE047;font-weight:900;font-size:14px}
.ks-g27-select{flex:none;width:210px;border:none;border-radius:20px;background:linear-gradient(180deg,#FDE047,#F97316);color:#fff;font-family:'Lilita One',sans-serif;font-size:34px;letter-spacing:.04em;cursor:pointer;box-shadow:0 6px 0 #9A3412,0 12px 22px rgba(4,32,96,.5);text-shadow:0 3px 0 rgba(154,52,18,.65)}
.ks-g27-select:disabled{filter:grayscale(.55);opacity:.75}
@media (max-height:500px){.ks-g27-logo{height:40px}.ks-g27-banner{font-size:24px;padding:0 40px}.ks-g27-tabs{width:128px;gap:6px}.ks-g27-tabs button{font-size:14px;padding:5px 11px}.ks-g27-kart{max-height:34vh}.ks-g27-card img{height:40px}.ks-g27-select{font-size:27px;width:180px}.ks-g27-stats{width:164px;padding:10px 12px;gap:8px}}

/* ===== v28 GPT garage/home/loading/map/controls ===== */
.ks-logo22{top:6.5%;width:min(37vw,640px)}
.ks-hero22{bottom:22.5%;width:min(31vw,480px)}
.ks-pill-ico{width:44px;height:44px;margin-left:-32px}
.ks-right10 span{padding-left:28px}
.ks-g27-logo{height:74px}
.ks-g27-gear{width:52px;height:52px;border-radius:16px}
.ks-g27-banner{display:flex;align-items:center;gap:16px;font-size:clamp(30px,7.5vh,46px);padding:2px 30px;margin-top:-6px}
.ks-g28-flag{width:64px;height:38px;flex:none;border-radius:6px;transform:rotate(-7deg);background:repeating-conic-gradient(#111827 0% 25%,#fff 0% 50%) 0 0/19px 19px;box-shadow:0 4px 8px rgba(4,32,96,.5),inset 0 0 0 2px rgba(255,255,255,.65)}
.ks-g28-flag-r{transform:rotate(7deg) scaleX(-1)}
.ks-g27-kart{width:min(40vw,520px);max-height:43vh}
.ks-g27-platform{width:min(42vw,540px);height:60px;margin-top:-36px}
.ks-g28-statlabel{display:flex;align-items:center;gap:8px}
.ks-g27-stats{gap:11px}
.ks-g27-meter{margin-left:29px}
.ks-board{background:rgba(125,190,248,.38)!important;border-color:rgba(255,255,255,.8)}
.ks-steer-btn{border-radius:30%;background:rgba(255,255,255,.34);color:rgba(148,163,255,.42);box-shadow:inset 0 0 0 3px rgba(255,255,255,.55)}
.ks-pedal{border-radius:22px;background:rgba(255,255,255,.38)}
.ks-pedal span{gap:14% 20%;width:94%;height:86%}
.ks-pedal i{background:rgba(255,255,255,.98);box-shadow:0 2px 6px rgba(76,29,149,.4)}
@media (max-height:500px){
 .ks-logo22{top:6%;width:min(37vw,620px)}
 .ks-hero22{bottom:22%;width:min(31vw,470px)}
 .ks-pill-ico{width:42px;height:42px}
 .ks-g27-logo{height:56px}
 .ks-g27-gear{width:46px;height:46px}
 .ks-g27-banner{font-size:30px;padding:1px 22px;gap:12px}
 .ks-g28-flag{width:50px;height:30px}
 .ks-g27-kart{width:min(40vw,500px);max-height:40vh}
 .ks-g27-platform{width:min(42vw,520px);height:50px;margin-top:-30px}
 .ks-g27-card img{height:36px}
}

/* v28b scale fixes */
.ks-logo22{top:4.2%;width:min(36vw,630px)}
.ks-hero22{bottom:20.8%;width:min(29vw,460px)}
.ks-g27-kart{max-height:47vh}
.ks-g27-name{margin-top:2px;font-size:14px}
@media (max-height:500px){
 .ks-logo22{top:4%;width:min(36vw,610px)}
 .ks-hero22{bottom:20.5%;width:min(29vw,450px)}
 .ks-g27-kart{max-height:46vh}
 .ks-g27-banner{margin-top:-10px}
 .ks-g27-card{padding:4px 4px 3px}
 .ks-g27-card img{height:32px}
 .ks-g27-tabs button{padding:4px 11px}
}

/* ===== v29 GPT result/room/settings + scale/podium/controls ===== */
.ks-logo22{top:3.6%;width:min(35vw,620px)}
.ks-hero22{bottom:23.5%;width:min(28vw,450px)}
.ks-pill-ico{width:46px;height:46px;margin-left:-34px;background:radial-gradient(circle at 32% 28%,#fff,#BAE6FD 58%,#38BDF8);box-shadow:0 4px 8px rgba(4,32,96,.45),inset 0 2px 0 #fff,inset 0 -4px 0 rgba(3,105,161,.35)}
.ks-g27-kart{width:min(40vw,520px)}
.ks-g27-platform{background:radial-gradient(ellipse at 50% 34%,#7DD3FC 0 26%,#1D9BF0 28% 48%,#0369A1 50% 68%,#0B2A5B 70% 100%);box-shadow:0 0 0 5px rgba(125,211,252,.75),0 0 34px rgba(56,189,248,.65),0 18px 28px rgba(4,32,96,.6),inset 0 6px 0 rgba(255,255,255,.55)}
.ks-steer-btn{transform:scale(var(--ks-ctl,1))}
.ks-steer-l{transform-origin:bottom left}.ks-steer-r{transform-origin:bottom right}
.ks-pedal{transform:scale(var(--ks-ctl,1))}
.ks-pedal-l{transform-origin:bottom left}.ks-pedal-r{transform-origin:bottom right}
.ks-pedal span{gap:12% 18%;width:96%;height:90%}
.ks-pedal i{box-shadow:0 2px 7px rgba(76,29,149,.45),inset 0 2px 0 #fff}
.ks-weapon-btn{transform:scale(var(--ks-ctl,1));transform-origin:top right}
.ks-weapon-img{width:88%;height:88%}
.ks-room29{position:absolute;inset:0;z-index:24;display:flex;align-items:center;justify-content:center;padding:14px;background:repeating-conic-gradient(#0A56D8 0% 25%,#0847B8 0% 50%) 0 0/56px 56px}
.ks-room29-card{width:min(96vw,1060px);max-height:96dvh;overflow:auto;background:linear-gradient(180deg,rgba(11,61,145,.96),rgba(7,28,63,.97));border:3px solid #38BDF8;border-radius:26px;padding:18px 22px;box-shadow:0 18px 44px rgba(4,32,96,.6),inset 0 2px 0 rgba(255,255,255,.35)}
.ks-room29-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}
.ks-room29-eyebrow{font-size:11px;font-weight:900;letter-spacing:.32em;color:#A3E635}
.ks-room29-title{display:flex;align-items:center;gap:9px;font-family:'Lilita One',sans-serif;font-size:clamp(28px,6.5vh,44px);color:#fff;text-shadow:0 4px 0 rgba(4,32,96,.65);line-height:1.05}
.ks-room29-sub{color:#BAE6FD;font-weight:700;font-size:13.5px}
.ks-room29-code{flex:none;background:rgba(4,32,96,.75);border:2px solid #38BDF8;border-radius:16px;color:#fff;padding:7px 16px;cursor:pointer;font-family:inherit;text-align:right}
.ks-room29-code span{display:block;font-size:10px;font-weight:900;letter-spacing:.24em;color:#7DD3FC}
.ks-room29-code b{display:flex;align-items:center;gap:10px;font-size:27px;letter-spacing:.18em}
.ks-room29-code small{color:#BAE6FD;font-weight:700}
.ks-room29-grid{display:grid;grid-template-columns:1.3fr .75fr;gap:18px;margin-top:14px}
.ks-room29-sec{display:flex;justify-content:space-between;align-items:center;color:#fff;font-weight:900;font-size:15px;margin-bottom:9px}
.ks-room29-sec span{display:flex;align-items:center;gap:7px}
.ks-room29-sec b{color:#7DD3FC}
.ks-room29-online{font-size:11px;letter-spacing:.14em;color:#A3E635}
.ks-room29-online i{width:9px;height:9px;border-radius:50%;background:#A3E635;box-shadow:0 0 10px #A3E635}
.ks-room29-slots{display:grid;grid-template-columns:1fr 1fr;gap:9px}
.ks-room29-slot{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.1);border:2px solid rgba(125,211,252,.55);border-radius:15px;padding:8px 11px;color:#fff}
.ks-room29-you{border-color:#FDE047;background:rgba(253,224,71,.16)}
.ks-room29-empty{opacity:.72;border-style:dashed}
.ks-room29-avatar{width:40px;height:40px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:'Lilita One',sans-serif;font-size:19px;color:#fff;text-shadow:0 2px 0 rgba(4,32,96,.6);border:3px solid #fff;box-shadow:0 4px 8px rgba(4,32,96,.45)}
.ks-room29-botav{background:linear-gradient(180deg,#38BDF8,#0369A1)}
.ks-room29-pname{flex:1;min-width:0;display:flex;flex-direction:column}
.ks-room29-pname b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-room29-pname small{font-size:10px;font-weight:900;letter-spacing:.12em;color:#BAE6FD}
.ks-room29-ready{background:#A3E635;color:#14532D;font-size:10.5px;font-weight:900;padding:3px 9px;border-radius:999px}
.ks-room29-wait{background:#E2E8F0;color:#475569}
.ks-room29-status{margin-top:10px;color:#FDE047;font-weight:800;font-size:13.5px}
.ks-room29-start{margin-top:12px;width:100%;border:none;border-radius:16px;background:linear-gradient(180deg,#FDE047,#F97316);color:#fff;font-family:'Lilita One',sans-serif;font-size:25px;padding:10px;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:9px;box-shadow:0 6px 0 #9A3412;text-shadow:0 3px 0 rgba(154,52,18,.6)}
.ks-room29-waiting{margin-top:12px;text-align:center;color:#BAE6FD;font-weight:900;padding:12px}
.ks-room29-chat{background:rgba(4,32,96,.55);border:2px solid rgba(125,211,252,.45);border-radius:18px;padding:13px;display:flex;flex-direction:column}
.ks-room29-messages{flex:1;min-height:104px;max-height:190px;overflow:auto;display:flex;flex-direction:column;gap:7px}
.ks-room29-msg{background:rgba(255,255,255,.12);color:#fff;border-radius:11px;padding:7px 10px;font-size:13.5px;font-weight:650;word-break:break-word}
.ks-room29-msg b{color:#FDE047}
.ks-room29-nomsg{color:#BAE6FD;font-weight:700;font-size:13.5px}
.ks-room29-chatrow{display:flex;gap:8px;margin-top:10px}
.ks-room29-chatrow input{flex:1;min-width:0;border:2px solid #38BDF8;border-radius:12px;background:#fff;color:#0B2A5B;font-weight:700;padding:9px 12px;font-family:inherit;outline:none}
.ks-room29-chatrow button{width:44px;flex:none;border:none;border-radius:12px;background:linear-gradient(180deg,#38BDF8,#0369A1);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}
.ks-room29-leave{margin-top:10px;background:none;border:none;color:#FCA5A5;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:7px;font-family:inherit}
.ks-settings29-wrap,.ks-result29-wrap{background:repeating-conic-gradient(rgba(10,86,216,.94) 0% 25%,rgba(8,71,184,.94) 0% 50%) 0 0/56px 56px}
.ks-settings29{width:min(94vw,780px);max-height:96dvh;overflow:auto;background:linear-gradient(180deg,rgba(11,61,145,.97),rgba(7,28,63,.98));border:3px solid #38BDF8;border-radius:26px;padding:18px 22px;box-shadow:0 18px 44px rgba(4,32,96,.6)}
.ks-settings29-head{display:flex;justify-content:space-between;align-items:flex-start}
.ks-settings29-emblem{width:58px;height:58px;border-radius:18px;background:linear-gradient(180deg,#38BDF8,#0369A1);border:3px solid #7DD3FC;color:#fff;display:flex;align-items:center;justify-content:center}
.ks-settings29-rows{display:flex;flex-direction:column;gap:10px;margin-top:14px}
.ks-settings29-row{display:flex;align-items:center;gap:13px;background:rgba(255,255,255,.1);border:2px solid rgba(125,211,252,.45);border-radius:16px;padding:10px 14px;color:#fff}
.ks-settings29-ico{width:42px;height:42px;flex:none;border-radius:13px;background:linear-gradient(180deg,#38BDF8,#0369A1);display:flex;align-items:center;justify-content:center}
.ks-settings29-label{flex:1;display:flex;flex-direction:column;min-width:120px}
.ks-settings29-label small{color:#BAE6FD;font-weight:650}
.ks-settings29-row input[type=range]{flex:1;min-width:110px;accent-color:#A3E635;height:26px;cursor:pointer}
.ks-settings29-val{width:52px;text-align:right;color:#A3E635}
.ks-settings29-row select{background:#fff;color:#0B2A5B;border:2px solid #38BDF8;border-radius:11px;font-weight:900;padding:8px 10px;font-family:inherit}
.ks-settings29-diff{flex-wrap:wrap;justify-content:flex-end}
.ks-settings29-mute{border:2px solid #38BDF8;background:rgba(255,255,255,.12);color:#fff;border-radius:14px;padding:10px;font-weight:900;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;font-family:inherit}
.ks-settings29-back{margin-top:14px;border:none;border-radius:14px;background:linear-gradient(180deg,#38BDF8,#0369A1);color:#fff;font-family:'Lilita One',sans-serif;font-size:19px;padding:9px 22px;cursor:pointer;display:flex;align-items:center;gap:6px;box-shadow:0 5px 0 rgba(4,32,96,.65)}
.ks-result29{position:relative;width:min(94vw,860px);max-height:96dvh;overflow:auto;background:linear-gradient(180deg,rgba(11,61,145,.97),rgba(7,28,63,.98));border:3px solid #38BDF8;border-radius:28px;padding:24px 26px 18px;text-align:center;box-shadow:0 18px 44px rgba(4,32,96,.6)}
.ks-result29-trophy{position:absolute;top:-4px;left:50%;transform:translate(-50%,-38%);width:74px;height:74px;border-radius:50%;background:linear-gradient(180deg,#FDE047,#F59E0B);border:5px solid #FEF08A;color:#92400E;display:flex;align-items:center;justify-content:center;box-shadow:0 0 42px rgba(251,191,36,.75)}
.ks-result29-eyebrow{margin-top:30px;font-size:11px;font-weight:900;letter-spacing:.34em;color:#A3E635}
.ks-result29-title{font-family:'Lilita One',sans-serif;font-size:clamp(38px,9vh,62px);color:#fff;line-height:1;text-shadow:0 5px 0 rgba(4,32,96,.65)}
.ks-result29-pos{display:inline-flex;align-items:center;gap:7px;margin-top:8px;background:rgba(253,224,71,.2);border:2px solid #FDE047;color:#FDE047;font-weight:900;border-radius:999px;padding:5px 16px}
.ks-result29-podium{display:grid;grid-template-columns:1fr 1.18fr 1fr;align-items:end;gap:12px;margin-top:16px}
.ks-result29-pod{display:flex;flex-direction:column;align-items:center;gap:2px;color:#fff;border-radius:18px 18px 10px 10px;padding:14px 8px 10px;background:linear-gradient(180deg,rgba(226,232,240,.32),rgba(100,116,139,.35));border:2px solid rgba(255,255,255,.55)}
.ks-result29-first{padding-top:24px;background:linear-gradient(180deg,rgba(253,224,71,.5),rgba(245,158,11,.42));border-color:#FDE047;box-shadow:0 0 30px rgba(251,191,36,.45)}
.ks-result29-third{background:linear-gradient(180deg,rgba(251,146,60,.36),rgba(154,52,18,.36))}
.ks-result29-avatar{width:52px;height:52px;border-radius:50%;border:4px solid #fff;display:flex;align-items:center;justify-content:center;font-family:'Lilita One',sans-serif;font-size:22px;color:#fff;text-shadow:0 2px 0 rgba(4,32,96,.6);box-shadow:0 5px 10px rgba(4,32,96,.45)}
.ks-result29-first .ks-result29-avatar{width:64px;height:64px}
.ks-result29-pod b{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-result29-pod small{color:#E0F2FE;font-weight:800}
.ks-result29-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:14px}
.ks-result29-stats span{background:rgba(255,255,255,.12);border:2px solid rgba(125,211,252,.5);border-radius:15px;color:#fff;padding:8px;display:flex;flex-direction:column;align-items:center;gap:1px}
.ks-result29-stats small{font-size:9.5px;font-weight:900;letter-spacing:.16em;color:#BAE6FD}
.ks-result29-stats b{font-size:23px}
.ks-result29-list{margin-top:12px;text-align:left}
.ks-result29-list .ks-result-row{background:rgba(255,255,255,.1);color:#fff;padding:7px 12px}
.ks-result29-actions{display:flex;justify-content:center;gap:12px;margin-top:14px;flex-wrap:wrap}
.ks-result29-again{border:none;border-radius:16px;background:linear-gradient(180deg,#FDE047,#F97316);color:#fff;font-family:'Lilita One',sans-serif;font-size:23px;padding:10px 30px;cursor:pointer;display:flex;align-items:center;gap:9px;box-shadow:0 6px 0 #9A3412;text-shadow:0 3px 0 rgba(154,52,18,.6)}
.ks-result29-menu{border:3px solid #38BDF8;border-radius:16px;background:linear-gradient(180deg,#38BDF8,#0369A1);color:#fff;font-family:'Lilita One',sans-serif;font-size:21px;padding:10px 28px;cursor:pointer;display:flex;align-items:center;gap:8px;box-shadow:0 6px 0 rgba(4,32,96,.65)}
@media (max-height:500px){
 .ks-logo22{top:3.4%;width:min(35vw,600px)}
 .ks-hero22{bottom:23%;width:min(28vw,440px)}
 .ks-pill-ico{width:42px;height:42px}
 .ks-room29-card{padding:12px 16px}
 .ks-room29-title{font-size:30px}
 .ks-room29-slots{gap:7px}
 .ks-room29-slot{padding:6px 9px}
 .ks-room29-avatar{width:34px;height:34px}
 .ks-room29-messages{min-height:70px;max-height:120px}
 .ks-settings29{padding:13px 17px}
 .ks-settings29-row{padding:7px 11px}
 .ks-result29{padding:18px 20px 13px}
 .ks-result29-eyebrow{margin-top:24px}
 .ks-result29-podium{margin-top:10px}
 .ks-result29-pod{padding-top:9px}
 .ks-result29-first{padding-top:16px}
 .ks-result29-list .ks-result-row{padding:5px 11px}
}


/* v29b compact result/room/settings + logo/hero gap */
.ks-logo22{top:5.4%}
.ks-hero22{bottom:22.2%}
@media (max-height:500px){
 .ks-logo22{top:5.2%}
 .ks-hero22{bottom:22%}
 .ks-room29{padding:8px}
 .ks-room29-card{padding:10px 16px}
 .ks-room29-title{font-size:27px}
 .ks-room29-sub{font-size:12px}
 .ks-room29-code b{font-size:22px}
 .ks-room29-grid{margin-top:8px;gap:14px}
 .ks-room29-sec{margin-bottom:6px;font-size:13.5px}
 .ks-room29-slots{gap:6px}
 .ks-room29-slot{padding:5px 9px}
 .ks-room29-avatar{width:31px;height:31px;font-size:16px}
 .ks-room29-pname b{font-size:13.5px}
 .ks-room29-start{margin-top:8px;font-size:21px;padding:7px}
 .ks-room29-chat{padding:10px}
 .ks-room29-messages{min-height:58px;max-height:96px}
 .ks-room29-chatrow input{padding:7px 10px}
 .ks-room29-leave{margin-top:6px}
 .ks-settings29{padding:11px 17px}
 .ks-settings29-emblem{width:46px;height:46px}
 .ks-settings29-rows{gap:7px;margin-top:9px}
 .ks-settings29-row{padding:6px 11px}
 .ks-settings29-ico{width:35px;height:35px}
 .ks-settings29-label b{font-size:13.5px}
 .ks-settings29-label small{font-size:11px}
 .ks-settings29-back{margin-top:9px;padding:7px 20px;font-size:17px}
 .ks-result29{padding:14px 20px 11px}
 .ks-result29-trophy{width:58px;height:58px;transform:translate(-50%,-30%)}
 .ks-result29-eyebrow{margin-top:18px}
 .ks-result29-title{font-size:40px}
 .ks-result29-pos{margin-top:5px;padding:3px 13px;font-size:13px}
 .ks-result29-podium{margin-top:9px;gap:9px}
 .ks-result29-pod{padding:8px 6px 7px}
 .ks-result29-first{padding-top:12px}
 .ks-result29-avatar{width:40px;height:40px;font-size:18px}
 .ks-result29-first .ks-result29-avatar{width:48px;height:48px}
 .ks-result29-stats{margin-top:9px;gap:8px}
 .ks-result29-stats span{padding:5px}
 .ks-result29-stats b{font-size:19px}
 .ks-result29-list{margin-top:8px;display:grid;grid-template-columns:1fr 1fr;gap:5px}
 .ks-result29-list .ks-result-row{padding:4px 10px;font-size:13.5px}
 .ks-result29-actions{margin-top:10px}
 .ks-result29-again{font-size:20px;padding:8px 26px}
 .ks-result29-menu{font-size:18px;padding:8px 24px}
}


/* v29c fit 844x390 */
@media (max-height:500px){
 .ks-room29-head{align-items:center}
 .ks-room29-eyebrow{font-size:9.5px}
 .ks-room29-title{font-size:24px}
 .ks-room29-sub{display:none}
 .ks-room29-code{padding:5px 13px}
 .ks-room29-code b{font-size:20px}
 .ks-room29-code small{display:none}
 .ks-room29-grid{margin-top:6px}
 .ks-room29-slot{padding:4px 8px}
 .ks-room29-avatar{width:28px;height:28px;font-size:14px;border-width:2px}
 .ks-room29-pname{flex-direction:row;align-items:center;gap:7px}
 .ks-room29-pname small{font-size:9px}
 .ks-room29-status{margin-top:6px;font-size:12px}
 .ks-room29-start{margin-top:6px;font-size:19px;padding:6px}
 .ks-room29-messages{min-height:48px;max-height:78px}
 .ks-settings29-rows{gap:6px;margin-top:7px}
 .ks-settings29-row{padding:5px 10px}
 .ks-settings29-ico{width:31px;height:31px;border-radius:10px}
 .ks-settings29-label small{display:none}
 .ks-settings29-mute{padding:7px}
 .ks-settings29-back{margin-top:7px;padding:6px 18px}
 .ks-result29{padding:12px 18px 10px}
 .ks-result29-trophy{width:50px;height:50px;border-width:4px}
 .ks-result29-eyebrow{margin-top:14px;font-size:9.5px}
 .ks-result29-title{font-size:34px}
 .ks-result29-podium{margin-top:7px}
 .ks-result29-pod{padding:6px 6px 5px}
 .ks-result29-first{padding-top:9px}
 .ks-result29-avatar{width:34px;height:34px;font-size:16px;border-width:3px}
 .ks-result29-first .ks-result29-avatar{width:42px;height:42px}
 .ks-result29-pod b{font-size:13.5px}
 .ks-result29-pod small{font-size:11px}
 .ks-result29-stats{margin-top:7px}
 .ks-result29-stats span{padding:4px;flex-direction:row;justify-content:center;gap:6px}
 .ks-result29-stats b{font-size:17px}
 .ks-result29-list{margin-top:7px;gap:4px}
 .ks-result29-list .ks-result-row{padding:3px 10px;font-size:12.5px}
 .ks-result29-actions{margin-top:8px}
 .ks-result29-again{font-size:18px;padding:7px 24px}
 .ks-result29-menu{font-size:16px;padding:7px 22px}
}


/* v29d fit actions/back */
@media (max-height:500px){
 .ks-result29-list{display:none}
 .ks-settings29-rows{display:grid;grid-template-columns:1fr 1fr}
 .ks-settings29-row{grid-column:1/-1}
 .ks-settings29-row:nth-child(4),.ks-settings29-row:nth-child(5){grid-column:auto}
 .ks-settings29-mute{grid-column:1/2}
 .ks-settings29-back{grid-column:2/3;margin-top:0;justify-content:center}
 .ks-settings29-label{min-width:0}
 .ks-settings29-row select{flex:1;min-width:0}
 .ks-settings29-diff{flex-wrap:nowrap}
 .ks-settings29-diff .ks-diff{padding:5px 8px;font-size:12px}
}

.ks-result29-trophy{transform:translate(-50%,-18%)}

/* ===== v30 weapon gap / result trophy / room names / settings / garage / home gap ===== */
.ks-weapon-btn{top:18.5%;right:4.4%;bottom:auto;width:min(13vw,27vh,122px);height:min(13vw,27vh,122px);overflow:hidden}
.ks-steer-btn{bottom:16.5%;width:min(19vw,30vh);height:min(27vh,17vw)}
.ks-ammo{left:2px;bottom:2px}
.ks-result29{overflow:visible;padding-top:44px}
.ks-result29-trophy{top:0;transform:translate(-50%,-52%);z-index:3}
.ks-result29-eyebrow{margin-top:2px}
.ks-room29-pname{flex-direction:column;align-items:flex-start;gap:1px;min-width:0}
.ks-room29-pname b{white-space:normal;overflow:visible;text-overflow:clip;font-size:14px;line-height:1.15}
.ks-room29-slot{gap:8px;padding:8px 10px}
.ks-room29-avatar{flex:none}
.ks-room29-ready{flex:none}
.ks-settings29-bots{min-width:86px;flex:none}
.ks-settings29-diff{flex-wrap:nowrap;gap:5px}
.ks-settings29-diff .ks-diff{padding:5px 7px;font-size:11.5px;white-space:nowrap}
.ks-g27-kart{width:min(40vw,540px);max-height:44vh}
.ks-hero22{bottom:25.5%}
.ks-map30{background:linear-gradient(180deg,#38BDF8,#0284C7);color:#fff;border:2.5px solid #fff;border-radius:12px;padding:7px 12px;font-family:'Lilita One',sans-serif;font-size:14px;letter-spacing:.04em;cursor:pointer;box-shadow:0 4px 0 rgba(13,60,110,.65);white-space:nowrap}
.ks-joinrow{display:flex;gap:8px;align-items:center;justify-content:center}
@media (max-height:500px){
 .ks-weapon-btn{top:17.5%;width:min(13vw,26vh,118px);height:min(13vw,26vh,118px)}
 .ks-steer-btn{bottom:15.5%;height:min(26vh,16.5vw)}
 .ks-result29{padding-top:38px}
 .ks-result29-trophy{width:54px;height:54px}
 .ks-hero22{bottom:25%}
 .ks-g27-kart{max-height:47vh}
 .ks-map30{font-size:12.5px;padding:6px 9px}
}

/* ===== v31 home gap/news/pill icons, garage podium, result podium kart ===== */
.ks-hero22{bottom:27.5%;width:min(26.5vw,430px)}
.ks-news10{width:23%}
.ks-news-row{font-size:11.5px;letter-spacing:-.02em;gap:6px;padding:6px 8px}
.ks-news-row svg{flex:none}
.ks-right10 span{font-size:13.5px;padding-top:7px;padding-bottom:7px}
.ks-pill-ico{width:50px;height:50px;margin-left:-38px}
.ks-pill-ico svg{width:34px;height:34px}
.ks-pill-ico.boost{font-size:17px}
.ks-g27-kart{width:min(42vw,560px);max-height:46vh}
.ks-g27-platform{position:relative}
.ks-g27-platform::before{content:"";position:absolute;inset:12% 6%;border-radius:50%;background:radial-gradient(ellipse at 50% 38%,rgba(255,255,255,.75),rgba(125,211,252,.25) 55%,transparent 72%);box-shadow:inset 0 0 0 4px rgba(255,255,255,.55)}
.ks-g27-platform::after{content:"";position:absolute;left:4%;right:4%;bottom:-16%;height:34%;border-radius:50%;background:linear-gradient(180deg,#0369A1,#0B2A5B);box-shadow:0 14px 22px rgba(4,32,96,.55),inset 0 4px 0 rgba(125,211,252,.8)}
.ks-result31-kart{width:min(150px,88%);max-height:74px;object-fit:contain;filter:drop-shadow(0 8px 10px rgba(4,32,96,.55))}
.ks-result29-first .ks-result31-kart{width:min(180px,94%);max-height:88px}
.ks-result29-pod{gap:1px}
.ks-weapon-img{width:92%;height:92%}
@media (max-height:500px){
 .ks-hero22{bottom:27%;width:min(26vw,420px)}
 .ks-news-row{font-size:10.5px;padding:5px 7px}
 .ks-pill-ico{width:44px;height:44px;margin-left:-33px}
 .ks-pill-ico svg{width:30px;height:30px}
 .ks-g27-kart{max-height:48vh}
 .ks-result31-kart{max-height:52px}
 .ks-result29-first .ks-result31-kart{max-height:62px}
}

/* v31b right pills fit */
.ks-right10{top:15.5%;gap:5px}
.ks-right10 span{padding-top:4px;padding-bottom:4px}
@media (max-height:500px){.ks-right10{top:14.5%;gap:4px}.ks-pill-ico{width:40px;height:40px}.ks-pill-ico svg{width:27px;height:27px}}

/* v31c pills fit + garage name above podium */
.ks-right10{top:12.5%}
@media (max-height:500px){
 .ks-right10{top:12%;gap:3px}
 .ks-right10 span{font-size:12px;padding-top:2px;padding-bottom:2px}
 .ks-pill-ico{width:36px;height:36px;margin-left:-28px}
 .ks-pill-ico svg{width:24px;height:24px}
 .ks-g27-name{position:relative;z-index:3;margin-top:14px;text-shadow:0 2px 0 rgba(4,32,96,.8)}
}

/* ===== v33 urgent: smaller pads, mobile fit, login toast ===== */
.ks-steer-btn{bottom:16%;width:min(12vw,20vh,200px);height:min(17vh,11vw,160px)}
.ks-pedal{bottom:2%;width:min(11vw,150px);height:min(10.5vh,8vw,110px)}
.ks-weapon-btn{top:16%;right:3.5%;width:min(10.5vw,22vh,108px);height:min(10.5vw,22vh,108px)}
.ks-toast{bottom:auto;top:12%;z-index:60;font-size:17px;background:#14532D;color:#fff!important;border-color:#A3E635;box-shadow:0 8px 24px rgba(4,32,96,.55)}
.ks-logo22 img,.ks-hero22 img{width:100%;height:auto;display:block}
@media (max-height:500px){
 .ks-logo22{top:2.5%;width:min(29vw,360px)}
 .ks-hero22{bottom:25%;width:min(22vw,260px)}
 .ks-economy{transform:scale(.78);transform-origin:top left}
 .ks-home-left{top:14%;width:20%;padding:6px;gap:5px}
 .ks-news10{width:21%;bottom:2%}
 .ks-news-row{font-size:9.5px;padding:4px 6px}
 .ks-right10{top:11%;gap:3px}
 .ks-right10 span{font-size:11px;padding-top:2px;padding-bottom:2px}
 .ks-pill-ico{width:32px;height:32px;margin-left:-24px}
 .ks-pill-ico svg{width:21px;height:21px}
 .ks-play10{font-size:27px;padding:3px 8px}
 .ks-steer-btn{width:min(13vw,24vh);height:min(19vh,12vw)}
 .ks-auth-modal{width:min(94vw,400px);max-height:94dvh}
 .ks-toast{top:9%;font-size:14px}
}
@media (max-width:760px){
 .ks-home-left{width:23%}
 .ks-news10{display:none}
 .ks-right10 span{font-size:10.5px}
}

/* ---- v35 auto landscape + instant loading, no rotate prompt ---- */
.ks-bootload{position:absolute;inset:0;z-index:90;overflow:hidden;background:repeating-conic-gradient(#0A56D8 0% 25%,#0847B8 0% 50%) 0 0/84px 84px;font-family:'Lilita One',sans-serif}
.ks-bootload-left{position:absolute;left:5%;bottom:6.5%;display:flex;align-items:flex-end;gap:16px;color:#fff;max-width:72%}
.ks-bootload-tyre{width:78px;height:78px;flex:none;animation:ksloadspin .9s linear infinite;filter:drop-shadow(6px 8px 0 rgba(125,211,252,.55))}
@keyframes ksloadspin{to{transform:rotate(360deg)}}
.ks-bootload-text{display:block;font-size:clamp(26px,7vh,38px);font-style:italic;letter-spacing:.02em;white-space:nowrap;text-shadow:0 3px 0 rgba(4,32,96,.55)}
.ks-bootload-bar{display:block;width:min(48vw,430px);height:15px;margin-top:8px;border-radius:999px;border:3px solid rgba(125,211,252,.95);background:rgba(7,28,63,.85);overflow:hidden}
.ks-bootload-bar span{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#22D3EE,#A3E635,#FDE047);animation:ksloadbar 1.2s ease-in-out infinite}
@keyframes ksloadbar{0%{width:18%}55%{width:62%}100%{width:92%}}
.ks-bootload-brand{position:absolute;right:26px;bottom:20px;color:#fff;line-height:1;text-shadow:0 3px 0 rgba(4,32,96,.55);font-size:25px}
@media (orientation:portrait) and (max-width:920px){
  .ks-root{width:100vh;height:100vw;width:100dvh;height:100dvw;inset:auto;top:0;left:0;transform-origin:top left;transform:rotate(90deg) translateY(-100%)}
}

@media (orientation:portrait) and (max-width:920px){
 .ks-logo22{top:2.5%;width:min(29vh,360px)}
 .ks-hero22{bottom:25%;width:min(22vh,260px)}
 .ks-play10{font-size:27px;padding:3px 8px}
 .ks-steer-btn{bottom:16%;width:min(12vh,20vw,200px);height:min(17vw,11vh,160px)}
 .ks-pedal{bottom:2%;width:min(11vh,150px);height:min(10.5vw,8vh,110px)}
 .ks-weapon-btn{top:16%;right:3.5%;width:min(10.5vh,22vw,108px);height:min(10.5vh,22vw,108px)}
 .ks-bootload-text{font-size:clamp(26px,7vw,38px)}
 .ks-bootload-bar{width:min(48vh,430px)}
}
@media (orientation:portrait) and (max-width:920px){

  .ks-topbar{padding:calc(6px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) 0 calc(10px + env(safe-area-inset-left))}
  .ks-iconbtn{width:36px;height:36px;border-radius:11px}
  .ks-timer{font-size:16px;padding:4px 12px}
  .ks-board{min-width:102px;padding:4px 6px;border-radius:13px}
  .ks-board-row{font-size:11px;padding:1px 3px}
  .ks-board-name{max-width:58px}
  .ks-dot{width:8px;height:8px}
  .ks-minimap{width:68px;height:68px;top:calc(148px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right));border-radius:13px}
  .ks-feed{top:calc(52px + env(safe-area-inset-top));left:calc(10px + env(safe-area-inset-left))}
  .ks-feed-row{font-size:11px}
  .ks-banner{top:17%;font-size:clamp(26px,7vw,40px)}
  .ks-count{top:24%;font-size:76px}
  .ks-respawn{top:28%;font-size:34px}
  .ks-joyzone{width:42%;height:78%}
  .ks-joybase{width:96px;height:96px;bottom:64px}
  .ks-joyknob{width:44px;height:44px}
  .ks-actions{grid-template-columns:50px 68px;grid-template-rows:50px 76px;gap:7px;right:calc(10px + env(safe-area-inset-right));bottom:calc(58px + env(safe-area-inset-bottom))}
  .ks-fire{width:76px;height:76px}
  .ks-jump,.ks-drift{width:56px;height:56px}
  .ks-horn{width:42px;height:42px}
  .ks-hud-bottom{left:calc(10px + env(safe-area-inset-left));bottom:calc(8px + env(safe-area-inset-bottom));gap:4px}
  .ks-hpwrap{padding:4px 11px;font-size:12.5px}
  .ks-hpbar{width:86px}
  .ks-weapon{font-size:12px;padding:2px 11px}
  .ks-rank{font-size:16px}
  .ks-menu{gap:5px;padding:calc(48px + env(safe-area-inset-top)) 14px calc(8px + env(safe-area-inset-bottom))}
  .ks-title{margin-top:0}
  .ks-title-kart{font-size:36px}.ks-title-smash{font-size:40px}.ks-title-ridge{font-size:28px}
  .ks-subtitle{font-size:11px;padding:3px 13px}
  .ks-preview{min-height:34px}
  .ks-card{margin-left:0;padding:10px 12px;gap:8px;border-radius:20px}
  .ks-name,.ks-code{padding:8px 12px;font-size:15px}
  .ks-diff{padding:6px 0;font-size:12px}
  .ks-play{padding:10px;font-size:25px}
  .ks-online{padding:9px;font-size:14.5px}
  .ks-player-chip{top:calc(50px + env(safe-area-inset-top));left:calc(10px + env(safe-area-inset-left));padding:5px 11px 5px 6px;border-radius:15px}
  .ks-avatar{width:32px;height:32px}
  .ks-wallet{top:calc(50px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right))}
  .ks-wallet-pill{font-size:13px;padding:5px 11px}
  .ks-side-circles{top:32%;left:calc(10px + env(safe-area-inset-left));gap:8px}
  .ks-side-circles button{width:48px;height:48px}
  .ks-room-title{font-size:27px}
  .ks-room-code{font-size:34px;padding:7px 20px 7px 26px}
  .ks-member{padding:7px 12px;font-size:14.5px}
  .ks-garage-screen{padding-top:calc(50px + env(safe-area-inset-top));overflow-y:auto}
  .ks-garage-title{font-size:26px}
  .ks-garage-arrows button{width:46px;height:46px}
  .ks-garage-name{font-size:20px}
  .ks-item-card{padding:6px 2px;font-size:10px}
  .ks-item-dot{width:20px;height:20px}
  .ks-panel{padding:16px;gap:10px;max-height:94dvw;overflow-y:auto}
  .ks-panel-title{font-size:29px}
  .ks-result-row{padding:7px 12px;font-size:14.5px}
  .ks-minimap{top:calc(124px + env(safe-area-inset-top));width:64px;height:64px}
  .ks-menu{padding-top:calc(44px + env(safe-area-inset-top));gap:4px}
  .ks-title-kart{font-size:31px}.ks-title-smash{font-size:35px}.ks-title-ridge{font-size:24px}
  .ks-subtitle{font-size:10.5px;padding:2px 12px}
  .ks-preview{min-height:0;flex:none;height:4px}
  .ks-card{padding:9px 12px;gap:7px;width:min(94vh,384px)}
  .ks-name,.ks-code{padding:7px 12px;font-size:14.5px}
  .ks-diff{padding:5px 0}
  .ks-play{padding:9px;font-size:23px}
  .ks-online{padding:8px}
  .ks-side-circles button span{font-size:6.5px}
  .ks-rank{display:none}
  .ks-joybase{opacity:.4}
  .ks-timer{font-size:15px;padding:3px 11px}
  .ks-actions{right:calc(18px + env(safe-area-inset-right));bottom:calc(62px + env(safe-area-inset-bottom))}
  .ks-hud-bottom{left:calc(16px + env(safe-area-inset-left))}
  .ks-board{right:0}


  .ks-hud-left{width:min(20vh,150px)}
  .ks-pos-pill{font-size:17px;padding:4px 11px}
  .ks-board-row{font-size:11px;padding:1px 4px}
  .ks-health-pill{padding:4px 11px;font-size:13px}
  .ks-timer{font-size:16px;padding:4px 13px}
  .ks-sqbtn{width:33px;height:33px}
  .ks-title-kart{font-size:34px}.ks-title-smash{font-size:38px}.ks-title-ridge{font-size:30px}
  .ks-menu{padding-top:calc(42px + env(safe-area-inset-top))}
  .ks-lobby-panel{top:21%;width:min(27vh,216px);padding:9px;gap:7px}
  .ks-lobby-panel .ks-name{padding:7px 10px;font-size:14.5px}
  .ks-play-big{padding:9px 16px;font-size:31px}
  .ks-garage-cats{top:23%}
  .ks-garage-cats span{font-size:12px;padding:6px 12px}

.ks-player-chip{top:calc(6px + env(safe-area-inset-top))}
.ks-lobby-panel{width:min(24vh,196px)}
.ks-board-row{font-size:10.5px}.ks-bullets i{width:12px;height:34px}
.ks-steer-btn{bottom:20%}.ks-weapon-btn{top:22%}
.ks-board-row{font-size:10px;line-height:1.2}
.ks-bullets i{width:14px;height:40px}.ks-weapon-btn{right:calc(22px + env(safe-area-inset-right));bottom:calc(20px + env(safe-area-inset-bottom))}

 .ks-home-left{top:15%;padding:7px;gap:6px}.ks-customize10{font-size:17px;padding:7px}.ks-signout10{font-size:15px;padding:6px}.ks-name10{font-size:14px}
 .ks-news10{top:58%;padding-top:20px}.ks-news-row{font-size:10.5px;padding:5px 7px}
 .ks-right10 span{min-width:138px;font-size:11px;padding-top:3px;padding-bottom:3px}.ks-pill-ico{width:25px;height:25px}
 .ks-economy>span,.ks-eco-shop{font-size:11px;padding:3px 8px}
 .ks-home-icons10 a,.ks-home-icons10 button{width:40px;height:40px}
 .ks-steer-btn{bottom:18%}.ks-weapon-btn{top:21%}

.ks-auth-modal{gap:5px;padding:9px 16px 8px;width:min(94vh,430px)}.ks-auth-title{font-size:24px}.ks-auth-sub{font-size:11px}.ks-auth-tabs button{padding:4px;font-size:13.5px}.ks-auth-btn{padding:6px;font-size:14px}.ks-auth-input{padding:6px 10px}.ks-auth-email-btn{padding:7px;font-size:15.5px}.ks-auth-note{font-size:10px}

 .ks-title-line1{font-size:34px}.ks-title-line2{font-size:46px}
 .ks-board-row{font-size:11.5px}
 .ks-news-row{font-size:11px}
 .ks-auth-title{font-size:27px}

.ks-title10{top:9%}.ks-title-line1{font-size:36px}.ks-title-line2{font-size:47px}
.ks-title10{top:3%}.ks-title-line1{font-size:33px}.ks-title-line2{font-size:44px}.ks-bullets i{width:17px;height:42px}
.ks-title10{top:10%!important}.ks-title-line1{font-size:30px}.ks-title-line2{font-size:40px}
.ks-title10{top:1%!important}.ks-title-line1{font-size:25px}.ks-title-line2{font-size:33px}.ks-bullets i{width:12px;height:31px}
.ks-title10{top:1.5%!important}.ks-title-line1{font-size:33px}.ks-title-line2{font-size:44px}
.ks-title10{top:6%!important}.ks-title-line1{font-size:29px}.ks-title-line2{font-size:38px}.ks-play10{font-size:38px;padding:6px 10px}
.ks-title10{top:2%!important;left:56%}.ks-title-line1{font-size:25px}.ks-title-line2{font-size:36px}.ks-bullets i{width:14px;height:36px}
.ks-title10{top:0.4%!important}.ks-title-line1{font-size:24px}.ks-title-line2{font-size:33px}
.ks-title10{top:0.6%!important}.ks-title-line1{font-size:28px}.ks-title-line2{font-size:38px}
.ks-logo22{top:4%;width:min(35vh,480px)}.ks-hero22{bottom:27.5%;width:min(24.5vh,370px)}

 .ks-logo22{top:11%;width:min(25vh,390px)}
 .ks-hero22{bottom:30%;width:min(27.5vh,410px)}
 .ks-economy>span,.ks-eco-shop{font-size:13.5px;padding:5px 11px}
 .ks-right10 span{min-width:182px;font-size:13.5px;padding-top:4px;padding-bottom:4px}
 .ks-pill-ico{width:34px;height:34px}
 .ks-brand10{font-size:17px}


 .ks-logo22{top:0.6%;width:min(35vh,600px)}
 .ks-hero22{bottom:28.5%;width:min(28vh,440px)}
 .ks-economy>span,.ks-eco-shop{font-size:13px;padding:4px 10px}
 .ks-right10 span{min-width:166px;font-size:13px}
 .ks-pill-ico{width:36px;height:36px}
 .ks-play10{font-size:36px;padding:6px 10px}

.ks-logo22{top:7.5%}.ks-hero22{bottom:27%}.ks-signout10{font-size:14.5px}

 .ks-logo22{top:5%;width:min(35vh,600px)}
 .ks-hero22{bottom:24%;width:min(28vh,440px)}
 .ks-news-row{font-size:10.5px;padding:5px 7px}
 .ks-right10 span{min-width:172px;font-size:13.5px}
 .ks-pill-ico{width:40px;height:40px}
 .ks-play10{font-size:34px;padding:5px 10px}


 .ks-logo22{top:3%;width:min(35vh,600px)}
 .ks-hero22{bottom:25.5%;width:min(29vh,450px)}
 .ks-economy>span,.ks-eco-shop{font-size:13px;padding:4px 10px}
 .ks-right10{top:6%}
 .ks-right10 span{min-width:166px;font-size:13px;padding-top:2px;padding-bottom:2px}
 .ks-pill-ico{width:36px;height:36px}
 .ks-steer-btn{bottom:19.5%}

.ks-logo22{top:8%}.ks-hero22{bottom:21.5%;width:min(28vh,440px)}.ks-play10{font-size:33px;padding:4px 10px}
.ks-g27-logo{height:40px}.ks-g27-banner{font-size:24px;padding:0 40px}.ks-g27-tabs{width:128px;gap:6px}.ks-g27-tabs button{font-size:14px;padding:5px 11px}.ks-g27-kart{max-height:34vw}.ks-g27-card img{height:40px}.ks-g27-select{font-size:27px;width:180px}.ks-g27-stats{width:164px;padding:10px 12px;gap:8px}

 .ks-logo22{top:6%;width:min(37vh,620px)}
 .ks-hero22{bottom:22%;width:min(31vh,470px)}
 .ks-pill-ico{width:42px;height:42px}
 .ks-g27-logo{height:56px}
 .ks-g27-gear{width:46px;height:46px}
 .ks-g27-banner{font-size:30px;padding:1px 22px;gap:12px}
 .ks-g28-flag{width:50px;height:30px}
 .ks-g27-kart{width:min(40vh,500px);max-height:40vw}
 .ks-g27-platform{width:min(42vh,520px);height:50px;margin-top:-30px}
 .ks-g27-card img{height:36px}


 .ks-logo22{top:4%;width:min(36vh,610px)}
 .ks-hero22{bottom:20.5%;width:min(29vh,450px)}
 .ks-g27-kart{max-height:46vw}
 .ks-g27-banner{margin-top:-10px}
 .ks-g27-card{padding:4px 4px 3px}
 .ks-g27-card img{height:32px}
 .ks-g27-tabs button{padding:4px 11px}


 .ks-logo22{top:3.4%;width:min(35vh,600px)}
 .ks-hero22{bottom:23%;width:min(28vh,440px)}
 .ks-pill-ico{width:42px;height:42px}
 .ks-room29-card{padding:12px 16px}
 .ks-room29-title{font-size:30px}
 .ks-room29-slots{gap:7px}
 .ks-room29-slot{padding:6px 9px}
 .ks-room29-avatar{width:34px;height:34px}
 .ks-room29-messages{min-height:70px;max-height:120px}
 .ks-settings29{padding:13px 17px}
 .ks-settings29-row{padding:7px 11px}
 .ks-result29{padding:18px 20px 13px}
 .ks-result29-eyebrow{margin-top:24px}
 .ks-result29-podium{margin-top:10px}
 .ks-result29-pod{padding-top:9px}
 .ks-result29-first{padding-top:16px}
 .ks-result29-list .ks-result-row{padding:5px 11px}


 .ks-logo22{top:5.2%}
 .ks-hero22{bottom:22%}
 .ks-room29{padding:8px}
 .ks-room29-card{padding:10px 16px}
 .ks-room29-title{font-size:27px}
 .ks-room29-sub{font-size:12px}
 .ks-room29-code b{font-size:22px}
 .ks-room29-grid{margin-top:8px;gap:14px}
 .ks-room29-sec{margin-bottom:6px;font-size:13.5px}
 .ks-room29-slots{gap:6px}
 .ks-room29-slot{padding:5px 9px}
 .ks-room29-avatar{width:31px;height:31px;font-size:16px}
 .ks-room29-pname b{font-size:13.5px}
 .ks-room29-start{margin-top:8px;font-size:21px;padding:7px}
 .ks-room29-chat{padding:10px}
 .ks-room29-messages{min-height:58px;max-height:96px}
 .ks-room29-chatrow input{padding:7px 10px}
 .ks-room29-leave{margin-top:6px}
 .ks-settings29{padding:11px 17px}
 .ks-settings29-emblem{width:46px;height:46px}
 .ks-settings29-rows{gap:7px;margin-top:9px}
 .ks-settings29-row{padding:6px 11px}
 .ks-settings29-ico{width:35px;height:35px}
 .ks-settings29-label b{font-size:13.5px}
 .ks-settings29-label small{font-size:11px}
 .ks-settings29-back{margin-top:9px;padding:7px 20px;font-size:17px}
 .ks-result29{padding:14px 20px 11px}
 .ks-result29-trophy{width:58px;height:58px;transform:translate(-50%,-30%)}
 .ks-result29-eyebrow{margin-top:18px}
 .ks-result29-title{font-size:40px}
 .ks-result29-pos{margin-top:5px;padding:3px 13px;font-size:13px}
 .ks-result29-podium{margin-top:9px;gap:9px}
 .ks-result29-pod{padding:8px 6px 7px}
 .ks-result29-first{padding-top:12px}
 .ks-result29-avatar{width:40px;height:40px;font-size:18px}
 .ks-result29-first .ks-result29-avatar{width:48px;height:48px}
 .ks-result29-stats{margin-top:9px;gap:8px}
 .ks-result29-stats span{padding:5px}
 .ks-result29-stats b{font-size:19px}
 .ks-result29-list{margin-top:8px;display:grid;grid-template-columns:1fr 1fr;gap:5px}
 .ks-result29-list .ks-result-row{padding:4px 10px;font-size:13.5px}
 .ks-result29-actions{margin-top:10px}
 .ks-result29-again{font-size:20px;padding:8px 26px}
 .ks-result29-menu{font-size:18px;padding:8px 24px}


 .ks-room29-head{align-items:center}
 .ks-room29-eyebrow{font-size:9.5px}
 .ks-room29-title{font-size:24px}
 .ks-room29-sub{display:none}
 .ks-room29-code{padding:5px 13px}
 .ks-room29-code b{font-size:20px}
 .ks-room29-code small{display:none}
 .ks-room29-grid{margin-top:6px}
 .ks-room29-slot{padding:4px 8px}
 .ks-room29-avatar{width:28px;height:28px;font-size:14px;border-width:2px}
 .ks-room29-pname{flex-direction:row;align-items:center;gap:7px}
 .ks-room29-pname small{font-size:9px}
 .ks-room29-status{margin-top:6px;font-size:12px}
 .ks-room29-start{margin-top:6px;font-size:19px;padding:6px}
 .ks-room29-messages{min-height:48px;max-height:78px}
 .ks-settings29-rows{gap:6px;margin-top:7px}
 .ks-settings29-row{padding:5px 10px}
 .ks-settings29-ico{width:31px;height:31px;border-radius:10px}
 .ks-settings29-label small{display:none}
 .ks-settings29-mute{padding:7px}
 .ks-settings29-back{margin-top:7px;padding:6px 18px}
 .ks-result29{padding:12px 18px 10px}
 .ks-result29-trophy{width:50px;height:50px;border-width:4px}
 .ks-result29-eyebrow{margin-top:14px;font-size:9.5px}
 .ks-result29-title{font-size:34px}
 .ks-result29-podium{margin-top:7px}
 .ks-result29-pod{padding:6px 6px 5px}
 .ks-result29-first{padding-top:9px}
 .ks-result29-avatar{width:34px;height:34px;font-size:16px;border-width:3px}
 .ks-result29-first .ks-result29-avatar{width:42px;height:42px}
 .ks-result29-pod b{font-size:13.5px}
 .ks-result29-pod small{font-size:11px}
 .ks-result29-stats{margin-top:7px}
 .ks-result29-stats span{padding:4px;flex-direction:row;justify-content:center;gap:6px}
 .ks-result29-stats b{font-size:17px}
 .ks-result29-list{margin-top:7px;gap:4px}
 .ks-result29-list .ks-result-row{padding:3px 10px;font-size:12.5px}
 .ks-result29-actions{margin-top:8px}
 .ks-result29-again{font-size:18px;padding:7px 24px}
 .ks-result29-menu{font-size:16px;padding:7px 22px}


 .ks-result29-list{display:none}
 .ks-settings29-rows{display:grid;grid-template-columns:1fr 1fr}
 .ks-settings29-row{grid-column:1/-1}
 .ks-settings29-row:nth-child(4),.ks-settings29-row:nth-child(5){grid-column:auto}
 .ks-settings29-mute{grid-column:1/2}
 .ks-settings29-back{grid-column:2/3;margin-top:0;justify-content:center}
 .ks-settings29-label{min-width:0}
 .ks-settings29-row select{flex:1;min-width:0}
 .ks-settings29-diff{flex-wrap:nowrap}
 .ks-settings29-diff .ks-diff{padding:5px 8px;font-size:12px}


 .ks-weapon-btn{top:17.5%;width:min(13vh,26vw,118px);height:min(13vh,26vw,118px)}
 .ks-steer-btn{bottom:15.5%;height:min(26vw,16.5vh)}
 .ks-result29{padding-top:38px}
 .ks-result29-trophy{width:54px;height:54px}
 .ks-hero22{bottom:25%}
 .ks-g27-kart{max-height:47vw}
 .ks-map30{font-size:12.5px;padding:6px 9px}


 .ks-hero22{bottom:27%;width:min(26vh,420px)}
 .ks-news-row{font-size:10.5px;padding:5px 7px}
 .ks-pill-ico{width:44px;height:44px;margin-left:-33px}
 .ks-pill-ico svg{width:30px;height:30px}
 .ks-g27-kart{max-height:48vw}
 .ks-result31-kart{max-height:52px}
 .ks-result29-first .ks-result31-kart{max-height:62px}

.ks-right10{top:14.5%;gap:4px}.ks-pill-ico{width:40px;height:40px}.ks-pill-ico svg{width:27px;height:27px}

 .ks-right10{top:12%;gap:3px}
 .ks-right10 span{font-size:12px;padding-top:2px;padding-bottom:2px}
 .ks-pill-ico{width:36px;height:36px;margin-left:-28px}
 .ks-pill-ico svg{width:24px;height:24px}
 .ks-g27-name{position:relative;z-index:3;margin-top:14px;text-shadow:0 2px 0 rgba(4,32,96,.8)}


 .ks-logo22{top:2.5%;width:min(29vh,360px)}
 .ks-hero22{bottom:25%;width:min(22vh,260px)}
 .ks-economy{transform:scale(.78);transform-origin:top left}
 .ks-home-left{top:14%;width:20%;padding:6px;gap:5px}
 .ks-news10{width:21%;bottom:2%}
 .ks-news-row{font-size:9.5px;padding:4px 6px}
 .ks-right10{top:11%;gap:3px}
 .ks-right10 span{font-size:11px;padding-top:2px;padding-bottom:2px}
 .ks-pill-ico{width:32px;height:32px;margin-left:-24px}
 .ks-pill-ico svg{width:21px;height:21px}
 .ks-play10{font-size:27px;padding:3px 8px}
 .ks-steer-btn{width:min(13vh,24vw);height:min(19vw,12vh)}
 .ks-auth-modal{width:min(94vh,400px);max-height:94dvw}
 .ks-toast{top:9%;font-size:14px}

}

/* ===== v38 FINAL mobile: result fit all pages + big 4 buttons ===== */
.ks-steer-btn{bottom:28%;width:min(15vw,190px);height:min(11vw,150px);border-radius:26px;background:rgba(255,255,255,.46);color:rgba(76,29,149,.82);box-shadow:inset 0 0 0 4px rgba(255,255,255,.8),0 8px 22px rgba(4,32,96,.28)}
.ks-steer-btn svg{width:72%;height:72%}
.ks-steer-l{left:2.2%}.ks-steer-r{right:2.2%}
.ks-pedal{bottom:2.2%;width:min(14vw,190px);height:min(9.5vw,118px);border-radius:22px;clip-path:none;box-shadow:inset 0 0 0 4px rgba(255,255,255,.8),0 8px 22px rgba(4,32,96,.28)}
.ks-pedal-l{left:2.6%;background:rgba(254,202,202,.58)}
.ks-pedal-r{right:2.6%;width:min(17vw,230px);height:min(11.5vw,140px);background:rgba(187,247,208,.66)} /* accelerator sabse bada */
.ks-pedal span{width:64%;height:56%;gap:14% 12%}
.ks-pedal i{background:rgba(76,29,149,.78);box-shadow:inset 0 0 0 3px rgba(255,255,255,.95)}
.ks-pedal-r i{background:rgba(21,101,52,.85)}
.ks-weapon-btn{top:15%;right:3%;width:min(12vw,24vh,126px);height:min(12vw,24vh,126px)}
.ks-result29-wrap{padding:10px;overflow:hidden}
.ks-result29{width:min(96%,900px);max-height:96%;overflow:hidden;padding:40px 22px 14px}
.ks-result29-trophy{transform:translate(-50%,-24%)}
@media (max-height:520px){
 .ks-result29{padding:30px 18px 10px;border-radius:22px}
 .ks-result29-trophy{width:52px;height:52px;transform:translate(-50%,-24%)}
 .ks-result29-eyebrow{margin-top:0;font-size:9px}
 .ks-result29-title{font-size:clamp(28px,8.5vh,40px)}
 .ks-result29-pos{margin-top:4px;padding:2px 12px;font-size:12px}
 .ks-result29-podium{margin-top:7px;gap:8px}
 .ks-result29-pod{padding:5px 5px 5px;border-radius:14px}
 .ks-result31-kart{max-height:44px}.ks-result29-first .ks-result31-kart{max-height:54px}
 .ks-result29-avatar{width:30px;height:30px;font-size:14px;border-width:3px}
 .ks-result29-first .ks-result29-avatar{width:36px;height:36px}
 .ks-result29-pod b{font-size:12.5px}.ks-result29-pod small{font-size:10px}
 .ks-result29-stats{grid-template-columns:repeat(4,1fr);margin-top:7px;gap:7px}
 .ks-result29-stats span{padding:4px 2px;border-radius:12px}
 .ks-result29-stats b{font-size:16px}.ks-result29-stats small{font-size:8px}
 .ks-result29-list{display:none}
 .ks-result29-actions{margin-top:8px;gap:9px;flex-wrap:nowrap}
 .ks-result29-again{font-size:18px;padding:7px 24px}.ks-result29-menu{font-size:16px;padding:7px 22px}
 .ks-room29-card,.ks-settings29,.ks-auth-modal,.ks-panel{max-height:96dvh;overflow-y:auto}
 .ks-steer-btn{bottom:28%;width:15vw;height:11vw}
 .ks-pedal{width:14vw;height:9.5vw}
 .ks-pedal-r{width:17vw;height:11.5vw}
}
@media (orientation:portrait) and (max-width:920px){
 .ks-steer-btn{bottom:28%;width:min(15vh,190px);height:min(11vh,150px)}
 .ks-pedal{width:min(14vh,190px);height:min(9.5vh,118px)}
 .ks-pedal-r{width:min(17vh,230px);height:min(11.5vh,140px)}
 .ks-weapon-btn{top:15%;width:min(12vh,24vw,126px);height:min(12vh,24vw,126px)}
 .ks-result29{width:96%;max-height:96%;overflow:hidden;padding:30px 18px 10px}
 .ks-result29-trophy{width:52px;height:52px}
 .ks-result29-title{font-size:36px}
 .ks-result29-podium{margin-top:7px;gap:8px}
 .ks-result31-kart{max-height:44px}.ks-result29-first .ks-result31-kart{max-height:54px}
 .ks-result29-avatar{width:30px;height:30px}.ks-result29-first .ks-result29-avatar{width:36px;height:36px}
 .ks-result29-stats{grid-template-columns:repeat(4,1fr);margin-top:7px;gap:7px}
 .ks-result29-list{display:none}
 .ks-result29-actions{margin-top:8px;flex-wrap:nowrap}
 .ks-room29-card,.ks-settings29,.ks-auth-modal,.ks-panel{max-height:96dvw;overflow-y:auto}
}
`;
