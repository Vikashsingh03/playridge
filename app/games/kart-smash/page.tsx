"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  Play, Users, Volume2, VolumeX, Home, Pause, Trophy, Crosshair, Rocket,
  Bomb, Shield, Zap, Heart, Copy, RotateCcw, Crown, Timer, Wind,
  ArrowBigUp, Megaphone, Magnet, LogOut, Swords, Gauge,
  Coins, Gem, Settings, ShoppingBag, Wrench, ChevronLeft, ChevronRight, Lock, Star, X, Check, RotateCw,
} from "lucide-react";
import { silence } from "@/lib/sound";

/* Kart Smash Ridge — PlayRidge 3D arena kart battle (original).
   Sim: 2D physics on XZ plane. Render: Three.js low-poly.
   Online: public MQTT broker over WSS, host-authoritative (same pattern as Ludo Ridge). */

const WORLD = 1800, HALF = WORLD / 2, WALL = 54;
const RACE_TIME = 180, TOTAL = 6;
const NAVY = "#0B1026", LIME = "#A3E635", VIOLET = "#7C3AED", GOLD = "#F5B921";
const KART_COLORS = ["#65D60F", "#8B5CF6", "#FFC400", "#FF4D8D", "#00B7EB", "#FF7A1A"];
const SKINS = [
  { name: "Lime", color: "#65D60F" }, { name: "Violet", color: "#8B5CF6" },
  { name: "Sunny", color: "#FFC400" }, { name: "Pink", color: "#FF4D8D" },
  { name: "Sky", color: "#00B7EB" }, { name: "Orange", color: "#FF7A1A" },
  { name: "Red", color: "#FF3355" }, { name: "Teal", color: "#00C9A7" },
];
const SKIN_PRICES = [0, 100, 150, 200, 250, 300, 400, 500];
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
const EMOTES = ["😎", "🔥", "😂", "👑", "💥", "🚀"];

type Input = { mx: number; my: number; fire: boolean; drift: boolean; jump: boolean; horn: boolean };
const blankInput = (): Input => ({ mx: 0, my: 0, fire: false, drift: false, jump: false, horn: false });
type Personality = "aggressive" | "hunter" | "camper" | "coward" | "human";
type Kart = {
  idx: number; id: string; name: string; color: string; bot: boolean; personality: Personality;
  x: number; z: number; y: number; vy: number; vx: number; vz: number; angle: number; steer: number;
  hp: number; alive: boolean; respawnT: number; kills: number; deaths: number;
  weapon: Weapon; ammo: number; shieldT: number; boostT: number; magnetT: number;
  fireCd: number; ramCd: number; hornCd: number; emote: number; emoteT: number;
  driftT: number; driftCharge: number; streak: number; streakT: number;
  input: Input; aiT: number; aiMx: number; aiMy: number; aiFire: boolean; aiDrift: boolean;
  strafe: number; stuckT: number; jumpHeld: boolean; portalCd: number; hammerCd: number; lastX: number; lastZ: number; wheelSpin: number;
  smMx: number; smMy: number; unstuckT: number;
};
type Proj = { x: number; z: number; y: number; vx: number; vz: number; vy: number; kind: "bullet" | "rocket" | "mine"; owner: number; life: number; angle: number; dmg: number };
type Pickup = { x: number; z: number; hx: number; hz: number; kind: PickupKind; active: boolean; respawnT: number };
type Ev = { k: string; x?: number; z?: number; r?: number; a?: number; b?: number; text?: string; color?: string };
type Member = { id: string; name: string };
type RosterEntry = { id: string; name: string; bot: boolean };
type ViewKart = {
  idx: number; name: string; color: string; x: number; z: number; y: number; angle: number;
  hp: number; alive: boolean; kills: number; deaths: number; weapon: Weapon; ammo: number;
  shield: boolean; boost: boolean; magnet: boolean; drift: boolean; emote: number; speed: number; steer: number;
};

const OBSTACLES: { x: number; z: number; r: number; kind: "crate" | "block" | "tires" | "barrier" }[] = [
  { x: -520, z: -520, r: 95, kind: "block" }, { x: 520, z: -520, r: 95, kind: "block" },
  { x: -520, z: 520, r: 95, kind: "block" }, { x: 520, z: 520, r: 95, kind: "block" },
  { x: -330, z: -760, r: 74, kind: "crate" }, { x: 330, z: 760, r: 74, kind: "crate" },
  { x: -760, z: 330, r: 74, kind: "crate" }, { x: 760, z: -330, r: 74, kind: "crate" },
  { x: -300, z: 0, r: 62, kind: "tires" }, { x: 300, z: 0, r: 62, kind: "tires" },
  { x: 0, z: -300, r: 62, kind: "tires" }, { x: 0, z: 300, r: 62, kind: "tires" },
  { x: -760, z: -760, r: 70, kind: "barrier" }, { x: 760, z: 760, r: 70, kind: "barrier" },
  { x: 760, z: -760, r: 70, kind: "barrier" }, { x: -760, z: 760, r: 70, kind: "barrier" },
];
const PICK_SPOTS: { x: number; z: number; kind: PickupKind }[] = [
  { x: 0, z: -365, kind: "rocket" }, { x: 0, z: 460, kind: "rocket" },
  { x: -460, z: 0, kind: "mine" }, { x: 460, z: 0, kind: "dhol" },
  { x: -680, z: -680, kind: "mg" }, { x: 680, z: 680, kind: "mg" },
  { x: 680, z: -680, kind: "shield" }, { x: -680, z: 680, kind: "boost" },
  { x: -190, z: -190, kind: "magnet" }, { x: 190, z: 190, kind: "repair" },
  { x: 190, z: -190, kind: "boost" }, { x: -190, z: 190, kind: "shield" },
];
const RAMPS = [
  { x: -430, z: 430, angle: -Math.PI / 4 }, { x: 430, z: -430, angle: (3 * Math.PI) / 4 },
];
const PORTALS = [{ x: -800, z: 0 }, { x: 800, z: 0 }];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist2 = (ax: number, az: number, bx: number, bz: number) => (ax - bx) ** 2 + (az - bz) ** 2;
function angDiff(a: number, b: number) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
const fmtTime = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
/* bridge deck along z=-520: flat top y=90, ramps at both ends */
function groundY(x: number, z: number): number {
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
  musicTimer: ReturnType<typeof setInterval> | null = null; step = 0; muted = false;
  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
    } catch {}
  }
  setMuted(m: boolean) { this.muted = m; if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02); }
  tone(f0: number, f1: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noise(dur: number, vol: number, freq: number, delay = 0) {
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
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
  }
  click() { this.tone(700, 500, 0.07, "triangle", 0.15); }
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
  win() { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, f, 0.28, "triangle", 0.16, i * 0.15)); }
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
        if (s % 2 === 0) this.tone(bass[(s / 2) % 8], bass[(s / 2) % 8], 0.22, "triangle", 0.075);
        this.tone(arp[s % 8], arp[s % 8], 0.12, "square", 0.022);
        if (s % 4 === 2) this.noise(0.04, 0.03, 6000);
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
  const a = (idx / TOTAL) * Math.PI * 2 - Math.PI / 2;
  const pers: Personality[] = ["aggressive", "hunter", "camper", "coward", "aggressive", "hunter"];
  return {
    idx, id: e.id, name: e.name, color: KART_COLORS[idx % TOTAL], bot: e.bot,
    personality: e.bot ? pers[idx % pers.length] : "human",
    x: Math.cos(a) * 640, z: Math.sin(a) * 640, y: 0, vy: 0, vx: 0, vz: 0,
    angle: Math.atan2(-Math.sin(a), -Math.cos(a)), steer: 0,
    hp: 100, alive: true, respawnT: 0, kills: 0, deaths: 0,
    weapon: "none", ammo: 0, shieldT: 0, boostT: 0, magnetT: 0,
    fireCd: 0, ramCd: 0, hornCd: 0, emote: -1, emoteT: 0,
    driftT: 0, driftCharge: 0, streak: 0, streakT: 0,
    input: blankInput(), aiT: Math.random() * 0.2, aiMx: 0, aiMy: 0, aiFire: false, aiDrift: false,
    strafe: Math.random() < 0.5 ? 1 : -1, stuckT: 0, lastX: 0, lastZ: 0, wheelSpin: 0,
    jumpHeld: false, portalCd: 0, hammerCd: 0, smMx: 0, smMy: 0, unstuckT: 0,
  };
}
function createSim(roster: RosterEntry[], diff: Difficulty): Sim {
  const pickups: Pickup[] = PICK_SPOTS.map((p) => ({ x: p.x, z: p.z, hx: p.x, hz: p.z, kind: p.kind, active: true, respawnT: 0 }));
  pickups.push({ x: 0, z: -760, hx: 0, hz: -760, kind: "surprise", active: true, respawnT: 0 });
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
  k.hp = 0; k.alive = false; k.respawnT = 2.5; k.deaths++; k.weapon = "none"; k.ammo = 0;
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
  let best = { x: 0, z: 640 }, bestD = -1;
  for (let i = 0; i < TOTAL; i++) {
    const a = (i / TOTAL) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(a) * 640, pz = Math.sin(a) * 640;
    let md = 1e12;
    for (const o of sim.karts) if (o.alive && o.idx !== k.idx) md = Math.min(md, dist2(px, pz, o.x, o.z));
    if (md > bestD) { bestD = md; best = { x: px, z: pz }; }
  }
  k.x = best.x; k.z = best.z; k.y = 0; k.vy = 0; k.vx = 0; k.vz = 0;
  k.angle = Math.atan2(-best.z, -best.x); k.hp = 100; k.alive = true;
  k.shieldT = 2; k.boostT = 0; k.magnetT = 0; k.weapon = "none"; k.ammo = 0;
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
    p.kind === "surprise" || (k.weapon === "none" && ["rocket", "mine", "mg", "dhol"].includes(p.kind)) ||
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
  const D = DIFF[sim.diff];
  let aim = k.angle;
  const enemy = nearestEnemy(sim, k);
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
  } else {
    const mg = k.weapon === "mg";
    k.fireCd = mg ? 0.075 : 0.17;
    if (mg) k.ammo--;
    const spread = (Math.random() * 2 - 1) * (mg ? 0.075 : 0.028);
    const a = aim + spread;
    sim.projs.push({ x: fx, z: fz, y: 34 + k.y, vx: Math.cos(a) * 880, vz: Math.sin(a) * 880, vy: 0, kind: "bullet", owner: k.idx, life: 0.72, angle: a, dmg: mg ? 6 : 9 });
    sim.events.push({ k: mg ? "mg" : "shoot", x: fx, z: fz, a: k.idx });
  }
  if (k.ammo <= 0 && k.weapon !== "none") k.weapon = "none";
}
function applyPickup(sim: Sim, k: Kart, kind: PickupKind) {
  switch (kind) {
    case "rocket": k.weapon = "rocket"; k.ammo = 3; break;
    case "mine": k.weapon = "mine"; k.ammo = 3; break;
    case "mg": k.weapon = "mg"; k.ammo = 42; break;
    case "dhol": k.weapon = "dhol"; k.ammo = 2; break;
    case "shield": k.shieldT = Math.max(k.shieldT, 6); break;
    case "boost": k.boostT = Math.max(k.boostT, 4); break;
    case "magnet": k.magnetT = Math.max(k.magnetT, 8); break;
    case "repair": k.hp = Math.min(100, k.hp + 55); break;
    case "surprise": {
      const pool: PickupKind[] = ["rocket", "mine", "mg", "dhol", "shield", "boost", "magnet", "repair"];
      const got = pool[Math.floor(Math.random() * pool.length)];
      applyPickup(sim, k, got); k.hp = Math.min(100, k.hp + 25);
      sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: `Rahasya Box: ${PICK_LABEL[got]}!`, color: GOLD });
      return;
    }
  }
  sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: PICK_LABEL[kind], color: PICK_COLOR[kind] });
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
    let throttle = 0.52; /* auto-accelerate cruise */
    if (mag > 0.12) {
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
    const maxSpeed = 365 * (k.boostT > 0 ? 1.52 : 1) * (k.bot ? D.speed : 1);
    const ca = Math.cos(k.angle), sa = Math.sin(k.angle);
    let f = k.vx * ca + k.vz * sa;
    let l = -k.vx * sa + k.vz * ca;
    const targetF = throttle * maxSpeed;
    const tau = k.boostT > 0 ? 0.32 : targetF < f ? 0.28 : 0.5;
    f += (targetF - f) * (1 - Math.exp(-dt / tau));
    const grip = k.y > 0 ? 0.25 : slippery ? 0.65 : drifting ? 1.5 : 7.5;
    l *= Math.exp(-grip * dt);
    k.vx = ca * f - sa * l; k.vz = sa * f + ca * l;
    /* rotating centre platform drags karts around */
    const dc = Math.hypot(k.x, k.z);
    if (dc < 252 && dc > 30 && k.y === 0) {
      const om = 0.52;
      k.vx += (-k.z / dc) * om * dc * dt * 2.4;
      k.vz += (k.x / dc) * om * dc * dt * 2.4;
    }
    k.x += k.vx * dt; k.z += k.vz * dt;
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
    /* centre hammer */
    if (k.hammerCd <= 0 && k.y < 72) {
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
          sim.events.push({ k: "banner", text: "RAHASYA BOX!", color: GOLD });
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
      if (d < 60 && k.y < 85) {
        applyPickup(sim, k, p.kind);
        p.active = false; p.respawnT = p.kind === "surprise" ? 14 : 5 + Math.random() * 3;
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
  g.fillStyle = "#8FB7D9"; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
    if ((i + j) % 2 === 0) { g.fillStyle = "#A8CBE8"; g.fillRect(i * 64, j * 64, 64, 64); }
  }
  const zones = ["#FF5A5A", "#FFC400", "#37C978", "#4D96FF"];
  zones.forEach((col, i) => {
    g.globalAlpha = 0.30; g.fillStyle = col;
    const x = i % 2 ? 768 : 0, y = i < 2 ? 0 : 768;
    g.fillRect(x, y, 256, 256); g.globalAlpha = 1;
    g.strokeStyle = "#ffffff"; g.lineWidth = 7; g.strokeRect(x + 10, y + 10, 236, 236);
  });
  g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 3;
  for (let i = 0; i <= 16; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 1024); g.stroke();
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(1024, i * 64); g.stroke();
  }
  for (let i = 0; i < 32; i++) {
    g.fillStyle = i % 2 ? "#ffffff" : "#FF3355";
    g.fillRect(i * 32, 0, 32, 26); g.fillRect(i * 32, 998, 32, 26);
    g.fillRect(0, i * 32, 26, 32); g.fillRect(998, i * 32, 26, 32);
  }
  g.beginPath(); g.arc(512, 512, 205, 0, Math.PI * 2);
  g.strokeStyle = "#ffffff"; g.lineWidth = 14; g.stroke();
  g.beginPath(); g.arc(512, 512, 178, 0, Math.PI * 2);
  g.strokeStyle = "#FFC400"; g.lineWidth = 8; g.stroke();
  g.fillStyle = "rgba(255,255,255,.20)";
  g.font = "900 84px 'Lilita One', sans-serif"; g.textAlign = "center";
  g.fillText("KART SMASH", 512, 540);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function platformTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d")!;
  const cols = ["#FF5A5A", "#FFC400", "#37C978", "#4D96FF", "#FF4D8D", "#00B7EB", "#FF7A1A", "#8B5CF6"];
  for (let i = 0; i < 8; i++) {
    g.fillStyle = cols[i];
    g.beginPath(); g.moveTo(256, 256);
    g.arc(256, 256, 256, (i / 8) * Math.PI * 2, ((i + 1) / 8) * Math.PI * 2);
    g.closePath(); g.fill();
  }
  g.beginPath(); g.arc(256, 256, 105, 0, Math.PI * 2); g.fillStyle = "#ffffff"; g.fill();
  g.strokeStyle = "#FF3355"; g.lineWidth = 12; g.stroke();
  g.fillStyle = "#FFC400"; g.font = "900 92px 'Lilita One', sans-serif"; g.textAlign = "center";
  g.fillText("★", 256, 290);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function skyTexture() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 512;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, "#2FA8FF"); gr.addColorStop(0.45, "#79C7FF");
  gr.addColorStop(0.78, "#CDEFFF"); gr.addColorStop(1, "#FFF3C4");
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
};
type ProjView = { x: number; z: number; y: number; kind: "bullet" | "rocket" | "mine"; angle: number; owner: number };
type PickView = { x: number; z: number; kind: PickupKind; active: boolean };

class Scene3D {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera: THREE.PerspectiveCamera;
  karts: KartMesh[] = []; pickups: { group: THREE.Group; holder: THREE.Group; ring: THREE.Mesh; kind: string }[] = [];
  projPool: { group: THREE.Group; bullet: THREE.Mesh; rocket: THREE.Group; mine: THREE.Group }[] = [];
  hammer = new THREE.Group(); platform: THREE.Mesh; portalDiscs: THREE.Mesh[] = [];
  sun: THREE.DirectionalLight; camHeading = 0; camPos = new THREE.Vector3(0, 700, 1100);
  fov = 58; shake = 0; time = 0; mobile = false; pixelRatio = 1;
  private tmpA = new THREE.Vector3(); private tmpB = new THREE.Vector3(); private sunCell = "";
  pGeo: THREE.BufferGeometry; pPos: Float32Array; pCol: Float32Array; pSize: Float32Array;
  pVel: Float32Array; pLife: Float32Array; pMax: Float32Array; pGrav: Float32Array; pHead = 0;
  rings: { mesh: THREE.Mesh; t: number; maxR: number }[] = [];
  puffs: { sprite: THREE.Sprite; t: number; life: number; grow: number }[] = [];
  glowTex: THREE.Texture; emoteTex = new Map<string, THREE.Texture>();
  constructor(container: HTMLElement) {
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 820;
    this.mobile = mobile;
    this.renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: "high-performance" });
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.15 : 1.75);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(58, 1, 5, 4500);
    this.scene.background = new THREE.Color(0x79c7ff);
    this.scene.fog = new THREE.Fog(0xcdefff, 2600, 4400);
    this.glowTex = radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
    const hemi = new THREE.HemisphereLight(0xeaf7ff, 0x7ec850, 1.55);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff6dd, 2.7);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -660; sc.right = 660; sc.top = 660; sc.bottom = -660; sc.near = 100; sc.far = 3400;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    const fill = new THREE.DirectionalLight(0xffffff, 0.45);
    fill.position.set(-900, 700, -600); this.scene.add(fill);
    this.platform = this.buildArena();
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh && o.name !== "bridge") o.castShadow = false; });
    for (let i = 0; i < TOTAL; i++) this.karts.push(this.buildKart(KART_COLORS[i], i));
    for (let i = 0; i < 13; i++) this.pickups.push(this.buildPickup());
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
      vertexShader: "attribute vec3 aColor; attribute float aSize; varying vec3 vC; void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=aSize*900.0/max(1.0,-mv.z); gl_Position=projectionMatrix*mv; }",
      fragmentShader: "varying vec3 vC; void main(){ vec2 d=gl_PointCoord-0.5; float a=smoothstep(0.5,0.05,length(d)); gl_FragColor=vec4(vC,a); }",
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
    sunSprite.scale.set(1100, 1100, 1); sunSprite.position.set(1800, 1700, -2400); S.add(sunSprite);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (i % 3) * 0.22;
      const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0.92, fog: false, depthWrite: false }));
      cloud.scale.set(1050 + (i % 4) * 300, 320 + (i % 3) * 90, 1);
      cloud.position.set(Math.cos(a) * 3800, 1150 + (i % 4) * 320, Math.sin(a) * 3800);
      S.add(cloud);
    }
    /* green hills + grass + checker apron */
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.18, h = 380 + (i % 4) * 130;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(1050 + (i % 3) * 300, h, 9), this.mat(i % 2 ? "#63C96B" : "#7ED37E", 1));
      hill.position.set(Math.cos(a) * 3550, h / 2 - 60, Math.sin(a) * 3550); S.add(hill);
    }
    const grass = new THREE.Mesh(new THREE.CircleGeometry(4600, 44), this.mat("#58B947", 1));
    grass.rotation.x = -Math.PI / 2; grass.position.y = -6; grass.receiveShadow = true; S.add(grass);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(WORLD + 430, WORLD + 430),
      new THREE.MeshStandardMaterial({ map: stripeTexture("#ffffff", "#FF3355"), roughness: 0.8 }));
    (apron.material as THREE.MeshStandardMaterial).map!.repeat.set(18, 18);
    apron.rotation.x = -Math.PI / 2; apron.position.y = -2; apron.receiveShadow = true; S.add(apron);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, WORLD),
      new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.75, metalness: 0.02 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor);
    /* colourful quadrant pads + spawn pads + centre ring (Smash-style arena feel) */
    const padCols = ["#FF5A5A", "#FFC400", "#37C978", "#4D96FF"];
    [[-450, -450], [450, -450], [-450, 450], [450, 450]].forEach(([px, pz], i) => {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(318, 36),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(padCols[i]), transparent: true, opacity: 0.16, depthWrite: false }));
      pad.rotation.x = -Math.PI / 2; pad.position.set(px, 1.6, pz); S.add(pad);
      const edge = new THREE.Mesh(new THREE.RingGeometry(302, 318, 36),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(padCols[i]), transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      edge.rotation.x = -Math.PI / 2; edge.position.set(px, 1.8, pz); S.add(edge);
    });
    for (let i = 0; i < TOTAL; i++) {
      const a = (i / TOTAL) * Math.PI * 2 - Math.PI / 2;
      const pad = new THREE.Mesh(new THREE.CircleGeometry(74, 26),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(KART_COLORS[i]), transparent: true, opacity: 0.5, depthWrite: false }));
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(Math.cos(a) * 640, 1.9, Math.sin(a) * 640); S.add(pad);
      const ringPad = new THREE.Mesh(new THREE.RingGeometry(74, 84, 26),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
      ringPad.rotation.x = -Math.PI / 2;
      ringPad.position.set(Math.cos(a) * 640, 2.1, Math.sin(a) * 640); S.add(ringPad);
    }
    const centreRing = new THREE.Mesh(new THREE.RingGeometry(272, 306, 44),
      new THREE.MeshStandardMaterial({ map: stripeTexture("#ffffff", "#26303F"), roughness: 0.7 }));
    (centreRing.material as THREE.MeshStandardMaterial).map!.repeat.set(22, 1);
    centreRing.rotation.x = -Math.PI / 2; centreRing.position.y = 2.2;
    centreRing.receiveShadow = true; S.add(centreRing);
    /* rainbow rotating centre platform + hammer */
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(252, 266, 16, 40),
      [this.mat("#FF3355", 0.5), new THREE.MeshStandardMaterial({ map: platformTexture(), roughness: 0.55 }), this.mat("#FF3355", 0.5)]);
    platform.position.y = 8; platform.receiveShadow = true; S.add(platform);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(30, 42, 152, 14), this.mat("#4D96FF", 0.45));
    pillar.position.y = 76; pillar.castShadow = true; S.add(pillar);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(36, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xffc400, emissive: 0x8a5a00, roughness: 0.3 }));
    cap.position.y = 166; cap.castShadow = true; S.add(cap);
    const arm = this.box(305, 15, 15, "#FF4D8D", 152, 0, 0);
    const head = this.box(60, 74, 60, "#FFC400", 305, -26, 0);
    const headStripe = this.box(62, 17, 62, "#FF3355", 305, -26, 0);
    this.hammer.add(arm, head, headStripe);
    this.hammer.position.y = 120; S.add(this.hammer);
    /* ice patches */
    for (const [px, pz] of [[-430, -430], [430, 430]]) {
      const patch = new THREE.Mesh(new THREE.CircleGeometry(172, 30),
        new THREE.MeshStandardMaterial({ color: 0xbfeaff, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.94 }));
      patch.rotation.x = -Math.PI / 2; patch.position.set(px, 2.5, pz); patch.receiveShadow = true; S.add(patch);
      const sheen = new THREE.Mesh(new THREE.RingGeometry(150, 170, 30),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
      sheen.rotation.x = -Math.PI / 2; sheen.position.set(px, 3.5, pz); S.add(sheen);
    }
    /* red/white striped walls + bunting + corner towers with flags */
    const wallTex = stripeTexture("#ffffff", "#FF3355"); wallTex.repeat.set(16, 1);
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.6 });
    const buntTex = buntingTexture();
    for (let i = 0; i < 4; i++) {
      const horiz = i < 2, sgn = i % 2 ? 1 : -1;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(horiz ? WORLD + 96 : 48, 78, horiz ? 48 : WORLD + 96), wallMat);
      wall.position.set(horiz ? 0 : sgn * (HALF + 24), 39, horiz ? sgn * (HALF + 24) : 0);
      wall.castShadow = true; wall.receiveShadow = true; S.add(wall);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(horiz ? WORLD + 96 : 54, 10, horiz ? 54 : WORLD + 96), this.mat("#FFC400", 0.45));
      rail.position.set(wall.position.x, 83, wall.position.z); S.add(rail);
      const bunt = new THREE.Mesh(new THREE.PlaneGeometry(WORLD, 92),
        new THREE.MeshBasicMaterial({ map: buntTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      bunt.position.set(horiz ? 0 : sgn * (HALF + 36), 150, horiz ? sgn * (HALF + 36) : 0);
      if (!horiz) bunt.rotation.y = Math.PI / 2;
      S.add(bunt);
    }
    const towerCols = ["#FF5A5A", "#FFC400", "#37C978", "#4D96FF"];
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([cx, cz], i) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(54, 68, 250, 12), this.mat(towerCols[i], 0.55));
      tower.position.set(cx * (HALF + 46), 125, cz * (HALF + 46)); tower.castShadow = true; S.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(76, 82, 12), this.mat("#ffffff", 0.5));
      roof.position.set(cx * (HALF + 46), 291, cz * (HALF + 46)); roof.castShadow = true; S.add(roof);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 92, 8), this.mat("#ffffff", 0.4));
      pole.position.set(cx * (HALF + 46), 372, cz * (HALF + 46)); S.add(pole);
      const flag = this.box(58, 34, 4, towerCols[(i + 1) % 4], cx * (HALF + 46) + 30, 398, cz * (HALF + 46), 0.6);
      S.add(flag);
    });
    /* colourful obstacles */
    const crateTex = stripeTexture("#E8A85C", "#C97F35");
    const barrierTex = stripeTexture("#FF7A1A", "#ffffff");
    const blockCols = ["#4D96FF", "#FF4D8D", "#37C978", "#FFC400"];
    OBSTACLES.forEach((o, oi) => {
      const g = new THREE.Group(); g.position.set(o.x, 0, o.z);
      if (o.kind === "block") {
        g.add(this.box(150, 104, 150, blockCols[oi % 4], 0, 52, 0, 0.5));
        g.add(this.box(168, 20, 168, "#ffffff", 0, 113, 0, 0.5));
        g.add(this.box(154, 10, 154, "#FF3355", 0, 94, 0, 0.5));
        const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textTexture("★", "#ffffff"), transparent: true, depthWrite: false }));
        star.scale.set(74, 74, 1); star.position.y = 150; g.add(star);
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
        const bar = new THREE.Mesh(new THREE.BoxGeometry(152, 68, 46),
          new THREE.MeshStandardMaterial({ map: barrierTex, roughness: 0.6 }));
        bar.position.y = 46; bar.castShadow = true; bar.receiveShadow = true;
        bar.rotation.y = Math.atan2(o.x, o.z); g.add(bar);
        g.add(this.box(22, 30, 62, "#4D96FF", -56, 15, 0));
        g.add(this.box(22, 30, 62, "#4D96FF", 56, 15, 0));
      }
      S.add(g);
    });
    /* ramps */
    const rampTex = stripeTexture("#FF7A1A", "#ffffff");
    for (const r of RAMPS) {
      const g = new THREE.Group(); g.position.set(r.x, 0, r.z);
      g.rotation.y = Math.atan2(Math.cos(r.angle), Math.sin(r.angle));
      const slab = new THREE.Mesh(new THREE.BoxGeometry(186, 16, 216),
        new THREE.MeshStandardMaterial({ map: rampTex, roughness: 0.55 }));
      slab.position.set(0, 23, 0); slab.rotation.x = -0.30;
      slab.castShadow = true; slab.receiveShadow = true; g.add(slab);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(186, 11, 15), new THREE.MeshBasicMaterial({ color: 0xffc400 }));
      lip.position.set(0, 58, 100); g.add(lip);
      S.add(g);
    }
    /* bridge with ramps (drive over the top) */
    {
      const deck = this.box(640, 18, 156, "#4D96FF", 0, 81, -520, 0.5); deck.name = "bridge"; S.add(deck);
      const deckTop = new THREE.Mesh(new THREE.BoxGeometry(640, 6, 156),
        new THREE.MeshStandardMaterial({ map: stripeTexture("#8FB7D9", "#A8CBE8"), roughness: 0.7 }));
      deckTop.position.set(0, 92, -520); deckTop.receiveShadow = true; S.add(deckTop);
      for (const sd of [-1, 1]) {
        const rail = this.box(640, 22, 12, "#FF3355", 0, 106, -520 + sd * 72, 0.5); rail.name = "bridge"; S.add(rail);
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(196, 14, 156),
          new THREE.MeshStandardMaterial({ map: stripeTexture("#FF7A1A", "#ffffff"), roughness: 0.55 }));
        ramp.position.set(sd * 392, 42, -520); ramp.rotation.z = sd * -0.47; ramp.name = "bridge";
        ramp.castShadow = true; ramp.receiveShadow = true; S.add(ramp);
        for (const px of [-280, 280]) S.add(this.box(34, 82, 34, "#FFC400", px, 41, -520 + sd * 58, 0.6));
      }
      for (let i = 0; i < 5; i++) {
        const chev = this.box(46, 4, 14, "#ffffff", -240 + i * 120, 97, -538, 0.5);
        chev.rotation.y = 0.65; S.add(chev);
        const chev2 = this.box(46, 4, 14, "#ffffff", -240 + i * 120, 97, -502, 0.5);
        chev2.rotation.y = -0.65; S.add(chev2);
      }
    }
    /* portals */
    PORTALS.forEach((p, i) => {
      const col = i === 0 ? 0x8b5cf6 : 0x00b7eb;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(62, 11, 12, 32),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, roughness: 0.3 }));
      ring.position.set(p.x, 70, p.z); ring.rotation.y = Math.PI / 2; ring.castShadow = true; S.add(ring);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(55, 28),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      disc.position.copy(ring.position); disc.rotation.y = Math.PI / 2; S.add(disc);
      this.portalDiscs.push(disc);
      S.add(this.box(48, 16, 134, "#ffffff", p.x, 8, p.z));
    });
    /* trees + balloons outside the walls */
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + 0.13;
      const r = 1420 + (i % 3) * 230;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(15, 20, 95, 8), this.mat("#8A5A2B", 0.9));
      trunk.position.set(x, 47, z); trunk.castShadow = true; S.add(trunk);
      const top = new THREE.Mesh(new THREE.SphereGeometry(82 + (i % 3) * 16, 12, 10), this.mat(i % 2 ? "#2FA84F" : "#57C84B", 0.9));
      top.position.set(x, 165 + (i % 3) * 22, z); top.castShadow = true; S.add(top);
    }
    const balloonCols = ["#FF3355", "#FFC400", "#4D96FF", "#FF4D8D", "#37C978", "#8B5CF6"];
    balloonCols.forEach((col, i) => {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      const b = new THREE.Mesh(new THREE.SphereGeometry(66, 16, 14), this.mat(col, 0.35));
      b.scale.y = 1.18;
      b.position.set(Math.cos(a) * 2150, 760 + (i % 3) * 150, Math.sin(a) * 2150);
      S.add(b);
      S.add(this.box(34, 30, 34, "#A96A2B", b.position.x, b.position.y - 118, b.position.z, 0.85));
    });
    return platform;
  }
  buildKart(color: string, idx = 0): KartMesh {
    const group = new THREE.Group();
    group.scale.setScalar(0.82);
    const body = new THREE.Group(); group.add(body);
    const paint = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.32, metalness: 0.08 });
    const paintDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.72), roughness: 0.4, metalness: 0.08 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.25 });
    const glowMat = new THREE.MeshBasicMaterial({ map: this.glowTex, color: new THREE.Color(color), transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(126, 126), glowMat);
    glow.rotation.x = -Math.PI / 2; glow.position.y = 3; group.add(glow);
    const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(52, 22),
      new THREE.MeshBasicMaterial({ color: 0x1a3a5c, transparent: true, opacity: 0.28, depthWrite: false }));
    shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.position.y = 2; shadowBlob.scale.set(1, 1.35, 1); group.add(shadowBlob);
    const pbox = (w: number, h: number, d: number, x: number, y: number, z: number, dark = false) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark ? paintDark : paint);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
    };
    /* chunky cartoon chassis */
    pbox(54, 17, 76, 0, 19, 0);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(27, 18, 14), paint);
    nose.scale.set(1, 0.55, 1.15); nose.position.set(0, 18, 42); nose.castShadow = true; body.add(nose);
    body.add(this.box(16, 6, 66, "#ffffff", 0, 29, 4, 0.35));
    for (const sd of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(13, 30, 4, 10), paintDark);
      pod.rotation.x = Math.PI / 2; pod.position.set(sd * 32, 18, -4); pod.castShadow = true; body.add(pod);
      const light = new THREE.Mesh(new THREE.SphereGeometry(6.5, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff6bf }));
      light.position.set(sd * 17, 20, 66); body.add(light);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(5, 6, 16, 10), this.mat("#C7D2E0", 0.25, 0.75));
      pipe.rotation.x = Math.PI / 2; pipe.position.set(sd * 14, 17, -43); body.add(pipe);
    }
    const flames: THREE.Mesh[] = [];
    for (const sd of [-1, 1]) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(9, 38, 10),
        new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.rotation.x = -Math.PI / 2; flame.position.set(sd * 14, 17, -66); flame.visible = false;
      body.add(flame); flames.push(flame);
    }
    /* seat + spoiler + number plate */
    body.add(this.box(38, 20, 13, "#26303F", 0, 31, -20, 0.65));
    pbox(62, 6, 17, 0, 52, -43);
    body.add(this.box(7, 20, 7, "#26303F", -20, 39, -41));
    body.add(this.box(7, 20, 7, "#26303F", 20, 39, -41));
    body.add(this.box(30, 22, 4, "#ffffff", 0, 27, -42, 0.4));
    body.add(this.box(20, 6, 5, "#26303F", 0, 27, -42, 0.4));
    /* driver character */
    const skins = ["#F2C49B", "#C68863", "#8D5524", "#FFDBB4", "#E0AC82", "#A9714B"];
    const skin = skins[idx % skins.length];
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(14, 17, 4, 12), paint);
    torso.position.set(0, 46, -11); torso.castShadow = true; body.add(torso);
    body.add(this.box(20, 16, 5, "#ffffff", 0, 47, 2, 0.5));
    const head = new THREE.Mesh(new THREE.SphereGeometry(17.5, 20, 16), this.mat(skin, 0.55));
    head.position.set(0, 74, -9); head.castShadow = true; body.add(head);
    for (const sd of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(5, 10, 8), this.mat(skin, 0.55));
      ear.position.set(sd * 17, 73, -9); body.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(2.6, 8, 8), new THREE.MeshBasicMaterial({ color: 0x1c2430 }));
      eye.position.set(sd * 6.5, 76, 7.5); body.add(eye);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(4.2, 10, 8), this.mat("#FF9DB0", 0.6));
      cheek.scale.set(1, 0.7, 0.45); cheek.position.set(sd * 11, 69, 5); body.add(cheek);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5, 34, 10), this.mat(skin, 0.55));
      arm.position.set(sd * 16, 51, 4); arm.rotation.set(1.08, 0, sd * 0.48); arm.castShadow = true; body.add(arm);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 15, 10), paint);
      sleeve.position.set(sd * 15, 56, -4); sleeve.rotation.set(1.08, 0, sd * 0.48); body.add(sleeve);
      const leg = this.box(11, 11, 34, "#2B4C9B", sd * 13, 30, 12, 0.65);
      leg.rotation.x = -0.12; body.add(leg);
      body.add(this.box(13, 8, 16, "#ffffff", sd * 13, 27, 31, 0.45));
    }
    const noseD = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), this.mat(skin, 0.5));
    noseD.position.set(0, 71, 8.5); body.add(noseD);
    const smile = new THREE.Mesh(new THREE.TorusGeometry(6, 1.5, 6, 14, Math.PI), new THREE.MeshBasicMaterial({ color: 0x7c3f21 }));
    smile.position.set(0, 66.5, 7.8); smile.rotation.z = Math.PI; body.add(smile);
    /* cap in kart colour */
    const capTop = new THREE.Mesh(new THREE.SphereGeometry(18.5, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), paint);
    capTop.position.set(0, 77, -9); capTop.castShadow = true; body.add(capTop);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(15, 17, 3.5, 16), paintDark);
    brim.scale.set(1, 1, 0.72); brim.position.set(0, 82, 8); body.add(brim);
    const button = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 8), this.mat("#ffffff", 0.4));
    button.position.set(0, 95, -9); body.add(button);
    const wheelT = new THREE.Mesh(new THREE.TorusGeometry(13, 3.4, 8, 20), this.mat("#26303F", 0.45));
    wheelT.position.set(0, 49, 15); wheelT.rotation.x = -0.5; body.add(wheelT);
    const hubC = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 8), paint);
    hubC.position.set(0, 49, 16); body.add(hubC);
    /* big cartoon wheels */
    const wheels: THREE.Group[] = [], frontPivots: THREE.Group[] = [];
    for (const [wx, wz, front] of [[-34, 27, 1], [34, 27, 1], [-35, -27, 0], [35, -27, 0]] as const) {
      const r = front ? 19 : 23;
      const pivot = new THREE.Group(); pivot.position.set(wx, r, wz); body.add(pivot);
      const wheel = new THREE.Group(); pivot.add(wheel);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 17, 24), this.mat("#222A38", 0.9));
      tire.rotation.z = Math.PI / 2; tire.castShadow = true; wheel.add(tire);
      const side = wx > 0 ? 1 : -1;
      const ringW = new THREE.Mesh(new THREE.TorusGeometry(r * 0.68, 3.6, 8, 24), wheelMat);
      ringW.rotation.y = Math.PI / 2; ringW.position.x = side * 9; wheel.add(ringW);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.4, 18.5, 14), paint);
      hub.rotation.z = Math.PI / 2; wheel.add(hub);
      for (let i = 0; i < 3; i++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(3.5, r * 1.32, 7), wheelMat);
        spoke.position.x = side * 9.5;
        spoke.rotation.x = (i / 3) * Math.PI;
        wheel.add(spoke);
      }
      const capDot = new THREE.Mesh(new THREE.SphereGeometry(4.6, 10, 8), this.mat("#ffffff", 0.35));
      capDot.position.x = side * 10; wheel.add(capDot);
      wheels.push(wheel); if (front) frontPivots.push(pivot);
    }
    const shield = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.20, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    shield.position.y = 38; shield.visible = false; group.add(shield);
    const nameCanvas = document.createElement("canvas"); nameCanvas.width = 320; nameCanvas.height = 84;
    const nameTex = new THREE.CanvasTexture(nameCanvas);
    const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthWrite: false }));
    nameSprite.scale.set(84, 22, 1); nameSprite.position.y = 100; group.add(nameSprite);
    const emoteSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    emoteSprite.scale.set(40, 40, 1); emoteSprite.position.y = 152; emoteSprite.visible = false; group.add(emoteSprite);
    this.scene.add(group);
    return { group, body, wheels, frontPivots, paint: [paint, paintDark, wheelMat], paintKey: color, glowMat, shield, flames, nameSprite, nameCanvas, nameKey: "", emoteSprite, emoteKey: -2, prevY: 0, squash: 0, pop: 0 };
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
    g.fillStyle = me ? "#B6F09C" : "#ffffff";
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
    ring.rotation.x = -Math.PI / 2; ring.position.y = 4; group.add(ring);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(138, 138, 1); glow.position.y = 46; group.add(glow);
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
    const boxMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(col), roughness: 0.38, emissive: new THREE.Color(col), emissiveIntensity: 0.22 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(58, 58, 58), boxMat);
    crate.castShadow = false; outer.add(crate);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(66, 13, 66), this.mat("#ffffff", 0.4));
    lid.position.y = 33; lid.castShadow = false; outer.add(lid);
    const rib1 = new THREE.Mesh(new THREE.BoxGeometry(60, 60, 13), this.mat("#ffffff", 0.45));
    outer.add(rib1);
    const rib2 = new THREE.Mesh(new THREE.BoxGeometry(13, 60, 60), this.mat("#ffffff", 0.45));
    outer.add(rib2);
    const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.textTexture("?", "#ffffff"), transparent: true, depthWrite: false }));
    q.scale.set(46, 46, 1); q.position.set(0, 2, 0); outer.add(q);
    g.scale.setScalar(0.7); g.position.y = 72;
    outer.scale.setScalar(0.78);
    outer.add(g);
    return outer;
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
    const bullet = new THREE.Mesh(new THREE.SphereGeometry(7.5, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xeaf7ff }));
    bullet.scale.set(1, 1, 1.5); group.add(bullet);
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
    if (!this.mobile || this.pixelRatio <= 1.0) return false;
    this.pixelRatio = Math.max(1.0, Math.round((this.pixelRatio - 0.15) * 100) / 100);
    this.renderer.setPixelRatio(this.pixelRatio);
    return true;
  }
  resize(w: number, h: number) {
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }
  sync(view: ViewKart[], projs: ProjView[], picks: PickView[], opts: {
    myIdx: number; elapsed: number; menu: boolean; dt: number; countT: number; wheel?: string;
  }) {
    const dt = Math.min(opts.dt, 0.05);
    this.time += dt;
    this.platform.rotation.y = -opts.elapsed * 0.52;
    this.hammer.rotation.y = -opts.elapsed * 0.95;
    this.portalDiscs.forEach((d, i) => {
      d.rotation.z += dt * (i ? -2.4 : 2.4);
      (d.material as THREE.MeshBasicMaterial).opacity = 0.26 + Math.sin(this.time * 4 + i * 2) * 0.1;
    });
    view.forEach((v, i) => {
      const km = this.karts[i];
      if (!km) return;
      km.group.visible = v.alive;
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
      km.group.position.set(v.x, v.y, v.z);
      km.group.rotation.y = Math.atan2(Math.cos(v.angle), Math.sin(v.angle));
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
        this.burst(v.x - Math.cos(v.angle) * 26, 8, v.z - Math.sin(v.angle) * 26, "#cbd5e1", 2, 60, 90, 17, 0.55, -60);
      }
      if (v.boost && Math.random() < 0.8) {
        this.burst(v.x - Math.cos(v.angle) * 46, 16 + v.y, v.z - Math.sin(v.angle) * 46, "#ffb03c", 2, 50, 40, 15, 0.35, 0);
      }
      if (v.magnet && Math.random() < 0.35) {
        const a = Math.random() * Math.PI * 2;
        this.burst(v.x + Math.cos(a) * 90, 30, v.z + Math.sin(a) * 90, "#c084fc", 1, 12, 20, 12, 0.5, 0);
      }
    });
    picks.forEach((p, i) => {
      const slot = this.pickups[i];
      if (!slot) return;
      slot.group.visible = p.active;
      if (!p.active) return;
      if (slot.kind !== p.kind) {
        slot.kind = p.kind;
        slot.holder.clear();
        slot.holder.add(this.pickupItem(p.kind));
        (slot.ring.material as THREE.MeshBasicMaterial).color.set(PICK_COLOR[p.kind]);
      }
      slot.group.position.set(p.x, 0, p.z);
      slot.holder.position.y = 44 + Math.sin(this.time * 3 + i * 1.3) * 7;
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
      slot.group.scale.setScalar(p.kind === "mine" ? 0.82 : 0.78);
      slot.group.position.set(p.x, p.kind === "mine" ? Math.max(15, p.y) : p.y, p.z);
      slot.group.rotation.y = Math.atan2(Math.cos(p.angle), Math.sin(p.angle));
      if (p.kind === "mine") {
        const s = 1 + Math.sin(this.time * 10) * 0.1;
        slot.mine.scale.set(s, s, s);
        if (p.y > 16) slot.mine.rotation.x += dt * 9; else slot.mine.rotation.x = 0;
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
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - r.t);
    }
    for (const p of this.puffs) {
      if (p.t >= 1) { p.sprite.visible = false; continue; }
      p.t = Math.min(1, p.t + dt / p.life);
      const s = p.grow * (0.4 + p.t * 1.15);
      p.sprite.scale.set(s, s, 1);
      p.sprite.position.y += dt * 55;
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.75 * (1 - p.t);
    }
    /* camera */
    const me = view[opts.myIdx];
    if (opts.menu || !me) {
      const a = this.time * 0.32;
      const target = this.tmpA.set(-260 + Math.sin(a) * 440, 215, 580 + Math.cos(a) * 440);
      this.camPos.lerp(target, 1 - Math.exp(-3.2 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(-260, 56, 580);
      if (Math.abs(this.fov - 54) > 0.1) { this.fov += (54 - this.fov) * dt * 3; this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
    } else {
      const turnRate = opts.countT > 0 ? 0.7 : 2.15;
      this.camHeading += clamp(angDiff(me.angle, this.camHeading), -turnRate * dt, turnRate * dt);
      const speed01 = clamp(me.speed / 380, 0, 1.4);
      const dist = opts.countT > 0 ? 575 : 565 + speed01 * 62;
      const height = opts.countT > 0 ? 405 : 392 + speed01 * 42;
      const desired = this.tmpB.set(
        me.x - Math.cos(this.camHeading) * dist,
        height + me.y * 0.55,
        me.z - Math.sin(this.camHeading) * dist,
      );
      this.camPos.lerp(desired, 1 - Math.exp(-7 * dt));
      this.camPos.x = clamp(this.camPos.x, -985, 985);
      this.camPos.z = clamp(this.camPos.z, -985, 985);
      this.camera.position.copy(this.camPos);
      if (this.shake > 0.2) {
        this.camera.position.x += (Math.random() * 2 - 1) * this.shake;
        this.camera.position.y += (Math.random() * 2 - 1) * this.shake * 0.7;
        this.shake *= Math.exp(-7.5 * dt);
      }
      this.camera.lookAt(
        me.x + Math.cos(this.camHeading) * 235,
        38 + me.y * 0.6,
        me.z + Math.sin(this.camHeading) * 235,
      );
      const targetFov = 58 + speed01 * 5 + (me.boost ? 3 : 0);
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
  const [hud, setHud] = useState({ time: RACE_TIME, count: 0, hp: 100, weapon: "none" as Weapon, ammo: 0, shield: false, boost: false, magnet: false, tadga: false, alive: true, respawn: 0, cd: 0 });
  const [board, setBoard] = useState<BoardRow[]>([]);
  const [feed, setFeed] = useState<{ id: number; text: string; color: string }[]>([]);
  const [banner, setBanner] = useState<{ text: string; color: string; key: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; color: string; key: number } | null>(null);
  const [results, setResults] = useState<BoardRow[]>([]);
  const [skin, setSkin] = useState(0);
  const [previewSkin, setPreviewSkin] = useState(0);
  const [wheel, setWheel] = useState(0);
  const [previewWheel, setPreviewWheel] = useState(0);
  const [showGarage, setShowGarage] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [profile, setProfile] = useState({ coins: 150, gems: 5, xp: 0, skins: [0], wheels: [0] });
  const [reward, setReward] = useState<{ coins: number; xp: number; gems: number } | null>(null);
  const [portrait, setPortrait] = useState(false);
  const portraitRef = useRef(false);
  const [mini, setMini] = useState<{ x: number; z: number; color: string; me: boolean; alive: boolean }[]>([]);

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
  const inputRef = useRef({ joyX: 0, joyY: 0, joyId: -1, joyOx: 0, joyOy: 0, keys: new Set<string>(), fire: false, drift: false, jump: false, horn: false });
  const joyKnobRef = useRef<HTMLDivElement>(null);
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const lastCountRef = useRef(9);
  const fpsRef = useRef(60);
  const feedIdRef = useRef(1);
  const slowRef = useRef(0);
  const nameRef = useRef("Player");
  const diffRef = useRef<Difficulty>("Medium");
  const skinRef = useRef(0);
  const wheelRef = useRef(0);
  const profileRef = useRef(profile);
  const rewardedRef = useRef(false);
  skinRef.current = showGarage ? previewSkin : skin;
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
      const req = el.requestFullscreen?.bind(el) || el.webkitRequestFullscreen?.bind(el);
      if (req) { const r = req() as unknown as Promise<void> | undefined; if (r && r.then) r.then(lock).catch(lock); else setTimeout(lock, 80); }
      else lock();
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
          sc?.burst(e.x!, 38, e.z!, "#ffe27a", 7, 170, 190, 12, 0.4);
          if (e.a === my) { au?.hurt(); vibrate(45); if (sc) sc.shake = Math.max(sc.shake, 5); }
          else if (e.b === my) au?.hit();
          break;
        case "shieldhit": sc?.burst(e.x!, 44, e.z!, "#fde047", 10, 150, 160, 13, 0.45); break;
        case "spark": sc?.burst(e.x!, 34, e.z!, "#ffe27a", 5, 140, 150, 10, 0.35); break;
        case "smoke": sc?.burst(e.x!, 34, e.z!, "#cbd5e1", 1, 24, 46, 16, 0.6, -40); break;
        case "shoot": if (e.a === my) au?.shoot(); break;
        case "mg": if (e.a === my) au?.mg(); break;
        case "rocket": au?.rocket(); sc?.burst(e.x!, 34, e.z!, "#ffb03c", 10, 120, 120, 14, 0.45); break;
        case "mine": if (e.a === my) au?.click(); break;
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
            setToast({ text: e.text || "Powerup!", color: e.color || GOLD, key: Date.now() });
          }
          break;
        }
        case "jump": if (e.a === my) au?.jump(); sc?.burst(e.x!, 8, e.z!, "#94a3b8", 6, 90, 70, 13, 0.45, -30); break;
        case "land": sc?.burst(e.x!, 8, e.z!, "#94a3b8", 8, 120, 80, 14, 0.45, -30); break;
        case "driftboost": if (e.a === my) { au?.boost(); vibrate(25); } break;
        case "horn": au?.horn(); break;
        case "portal": au?.portal(); sc?.burst(e.x!, 70, e.z!, "#c084fc", 22, 190, 280, 15, 0.7); break;
        case "hammer": if (e.a === my) { au?.hurt(); vibrate(70); if (sc) sc.shake = Math.max(sc.shake, 9); } break;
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
    let jx = inp.joyX, jy = inp.joyY;
    const k = inp.keys;
    if (k.has("a") || k.has("arrowleft")) jx -= 1;
    if (k.has("d") || k.has("arrowright")) jx += 1;
    if (k.has("w") || k.has("arrowup")) jy -= 1;
    if (k.has("s") || k.has("arrowdown")) jy += 1;
    const len = Math.hypot(jx, jy);
    if (len > 1) { jx /= len; jy /= len; }
    const h = sceneRef.current?.camHeading ?? 0;
    const fx = Math.cos(h), fz = Math.sin(h);
    const rx = -Math.sin(h), rz = Math.cos(h);
    return {
      mx: fx * -jy + rx * jx,
      my: fz * -jy + rz * jx,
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
      speed: Math.hypot(k.vx, k.vz), steer: k.steer,
    }));
  }
  function guestView(): ViewKart[] {
    const { prev, curr } = snapRef.current;
    const roster = rosterRef.current;
    if (!curr) return roster.map((r, i) => ({
      idx: i, name: r.name, color: colorFor(i), x: Math.cos(i) * 640, z: Math.sin(i) * 640, y: 0,
      angle: 0, hp: 100, alive: true, kills: 0, deaths: 0, weapon: "none" as Weapon, ammo: 0,
      shield: false, boost: false, magnet: false, drift: false, emote: -1, speed: 0, steer: 0,
    }));
    const renderAt = performance.now() - 105;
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
        drift: (c[10] & 8) !== 0, emote: c[11], speed: c[12], steer: 0,
      };
    });
  }
  function menuView(t: number): ViewKart[] {
    const names = [nameRef.current || "Player", ...BOT_NAMES.slice(0, 5)];
    return names.map((n, i) => {
      if (i === 0) {
        return {
          idx: 0, name: n, color: SKINS[skinRef.current]?.color || KART_COLORS[0],
          x: -260, z: 580, y: 0, angle: Math.PI / 2 + t * 0.55,
          hp: 100, alive: true, kills: 0, deaths: 0,
          weapon: "none" as Weapon, ammo: 0, shield: false, boost: false, magnet: false,
          drift: false, emote: -1, speed: 0, steer: Math.sin(t * 0.45) * 0.7,
        };
      }
      const a = ((i - 1) / 5) * Math.PI * 2 + t * 0.16;
      const botColor = KART_COLORS[i] === (SKINS[skinRef.current]?.color || "") ? KART_COLORS[(i + 3) % TOTAL] : KART_COLORS[i];
      return {
        idx: i, name: n, color: botColor, x: Math.cos(a) * 400, z: Math.sin(a) * 400, y: 0,
        angle: a + Math.PI / 2, hp: 100, alive: true, kills: 0, deaths: 0,
        weapon: "none" as Weapon, ammo: 0, shield: false, boost: false, magnet: false,
        drift: false, emote: -1, speed: 95, steer: 0.3,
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
    if (winner && winner.idx === myIdxRef.current) audio().win();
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
      sc.camPos.set(Math.cos(a) * 1220, 640, Math.sin(a) * 1220);
    }
    audio().ensure(); audio().music(true);
    setScreen("play");
  }
  function startOffline() {
    goLandscape();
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
    mqtt.onFail = () => setStatus("Connection failed — check internet and retry");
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
    membersRef.current = [me]; setMembers([me]);
    setStatus("Connecting…"); setScreen("room");
    connectMqtt(() => setStatus("Room ready — share the code!"));
  }
  function joinRoom() {
    goLandscape();
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) { setStatus("Enter the 6-character room code"); return; }
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    codeRef.current = code; setRoomCode(code);
    setRole("guest"); roleRef.current = "guest";
    startedRef.current = false;
    membersRef.current = []; setMembers([]);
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
  function hostStart() {
    goLandscape();
    if (roleRef.current !== "host") return;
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
        (k.shieldT > 0 ? 1 : 0) | (k.boostT > 0 ? 2 : 0) | (k.magnetT > 0 ? 4 : 0) | (k.driftT > 0 ? 8 : 0),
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
    const firstTap = () => { if (Math.min(window.innerWidth, window.innerHeight) <= 920) goLandscape(); };
    window.addEventListener("pointerdown", firstTap, { once: true });
    try {
      const savedName = localStorage.getItem("playridge:kart-name");
      if (savedName) setName(savedName);
      const savedProfile = localStorage.getItem("playridge:kart-profile");
      if (savedProfile) { try { const pr = JSON.parse(savedProfile); if (pr && typeof pr.coins === "number") { setProfile(pr); profileRef.current = pr; } } catch {} }
      const savedWheel = Number(localStorage.getItem("playridge:kart-wheel"));
      if (Number.isInteger(savedWheel) && savedWheel >= 0 && savedWheel < WHEELS.length) { setWheel(savedWheel); setPreviewWheel(savedWheel); wheelRef.current = savedWheel; }
      const savedSkin = Number(localStorage.getItem("playridge:kart-skin"));
      if (Number.isInteger(savedSkin) && savedSkin >= 0 && savedSkin < SKINS.length) { setSkin(savedSkin); setPreviewSkin(savedSkin); skinRef.current = savedSkin; }
      const m = localStorage.getItem("kp:muted") === "1";
      setMuted(m); audio().muted = m;
    } catch {}
    const container = containerRef.current!;
    const scene = new Scene3D(container);
    sceneRef.current = scene;
    const doResize = () => scene.resize(container.clientWidth, container.clientHeight);
    doResize();
    const ro = new ResizeObserver(doResize);
    ro.observe(container);
    let raf = 0, last = performance.now(), hudT = 0, netT = 0, menuT = 0, fpsT = 0;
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
          if (netT <= 0 && scr === "play" && !pausedRef.current && !portraitRef.current) {
            netT = 1 / 15;
            const inp = localInput();
            publish({ type: "input", from: myIdRef.current, ...inp });
          }
        } else if (sim) {
          if (scr === "play" && !pausedRef.current && !portraitRef.current) {
            sim.karts[myIdxRef.current].input = localInput();
            let remain = dt * (performance.now() < slowRef.current ? 0.35 : 1);
            while (remain > 0) {
              const step = Math.min(remain, 1 / 45);
              stepSim(sim, step);
              remain -= step;
            }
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
            if (roleRef.current === "host" && netT <= 0) { netT = 1 / 15; broadcastState(); }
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
      if (hudT <= 0 && (scr === "play" || scr === "over")) {
        hudT = 0.12;
        const me = view[myIdxRef.current];
        const simKart = sim?.karts[myIdxRef.current];
        setBoard(boardOf(view));
        setMini(view.map((v) => ({ x: v.x, z: v.z, color: v.color, me: v.idx === myIdxRef.current, alive: v.alive })));
        setHud({
          time: timeLeft, count: countT, hp: Math.round(me?.hp ?? 100),
          weapon: me?.weapon ?? "none", ammo: me?.ammo ?? 0,
          shield: !!me?.shield, boost: !!me?.boost, magnet: !!me?.magnet,
          tadga, alive: me?.alive ?? true,
          cd: clamp((simKart?.fireCd ?? 0) / (me?.weapon === "dhol" ? 0.85 : me?.weapon === "mine" ? 0.6 : me?.weapon === "rocket" ? 0.55 : 0.17), 0, 1),
          respawn: simKart && !simKart.alive ? Math.ceil(simKart.respawnT) : 0,
        });
        const au = audioRef.current;
        if (au && scr === "play" && !pausedRef.current) {
          au.engine(true, clamp((me?.speed ?? 0) / 420, 0, 1.3), !!me?.boost);
        } else au?.engine(false, 0, false);
      }
      scene.sync(view, projs, picks, {
        myIdx: myIdxRef.current, elapsed,
        menu: scr === "menu" || scr === "room", dt, countT,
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
          fps: Math.round(fpsRef.current),
          drawCalls: sceneRef.current?.renderer.info.render.calls ?? 0,
          triangles: sceneRef.current?.renderer.info.render.triangles ?? 0,
        };
      },
      start: () => startOffline(),
      createRoom: () => createRoom(),
    };
    return () => {
      window.removeEventListener("resize", checkPortrait);
      window.removeEventListener("orientationchange", checkPortrait);
      window.removeEventListener("pointerdown", firstTap);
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
  const level = Math.floor(Math.sqrt(profile.xp / 100)) + 1;
  const levelXp = profile.xp - ((level - 1) ** 2) * 100;
  const levelNeed = (level ** 2) * 100 - ((level - 1) ** 2) * 100;
  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    audio().ensure(); audio().setMuted(m);
    try { localStorage.setItem("kp:muted", m ? "1" : "0"); } catch {}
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
  const weaponLabel = hud.weapon === "none" ? "Barf Blaster" : PICK_LABEL[hud.weapon as PickupKind];
  const myRank = board.findIndex((b) => b.idx === myIdxRef.current) + 1;

  return (
    <main className="ks-root">
      <div ref={containerRef} className="ks-canvas" />
      <div className={`ks-vignette ${hud.tadga && screen === "play" ? "ks-tadga-vig" : ""}`} />

      {/* top bar */}
      <div className="ks-topbar">
        <div className="ks-top-left">
          {screen === "play" || screen === "over" ? (
            <button className="ks-iconbtn" aria-label="Pause" onClick={() => { audio().click(); setPaused(true); }}>
              <Pause size={20} />
            </button>
          ) : (
            <Link href="/" className="ks-iconbtn" aria-label="PlayRidge home"><Home size={20} /></Link>
          )}
          {screen !== "play" && screen !== "over" && (
            <button className="ks-iconbtn" aria-label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
              {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
          )}
        </div>
        {screen === "play" && (
          <div className={`ks-timer ${hud.time <= 30 ? "ks-timer-low" : ""} ${hud.tadga ? "ks-timer-tadga" : ""}`}>
            <Timer size={16} /> {fmtTime(hud.time)}
            {hud.tadga && <span className="ks-tadga-tag">TADGA x2</span>}
          </div>
        )}
        {screen === "play" && (
          <div className="ks-board">
            {board.map((b, i) => (
              <div key={b.idx} className={`ks-board-row ${b.idx === myIdxRef.current ? "ks-board-me" : ""} ${!b.alive ? "ks-board-dead" : ""}`}>
                <span className="ks-board-rank">{i + 1}</span>
                <span className="ks-dot" style={{ background: b.color }} />
                <span className="ks-board-name">{b.name}</span>
                <b>{b.kills}</b>
              </div>
            ))}
          </div>
        )}
      </div>

      {screen === "play" && feed.length > 0 && (
        <div className="ks-feed">
          {feed.map((f) => <div key={f.id} className="ks-feed-row" style={{ borderColor: f.color }}>{f.text}</div>)}
        </div>
      )}
      {screen === "play" && (
        <div className="ks-minimap" aria-hidden="true">
          {mini.filter((m) => m.alive).map((m, i) => (
            <span key={i} className={m.me ? "ks-mini-me" : ""}
              style={{ left: `${50 + (m.x / WORLD) * 100}%`, top: `${50 + (m.z / WORLD) * 100}%`, background: m.color }} />
          ))}
        </div>
      )}
      {banner && screen === "play" && (
        <div key={banner.key} className="ks-banner" style={{ color: banner.color }}>{banner.text}</div>
      )}
      {toast && screen === "play" && (
        <div key={toast.key} className="ks-toast" style={{ borderColor: toast.color, color: toast.color }}>{toast.text}</div>
      )}
      {screen === "play" && hud.count > 0 && (
        <div className="ks-count">{Math.ceil(hud.count)}</div>
      )}
      {screen === "play" && !hud.alive && (
        <div className="ks-respawn">SMASHED!<span>Respawning in {hud.respawn}…</span></div>
      )}

      {/* touch controls */}
      {screen === "play" && !paused && (
        <>
          <div className="ks-joyzone" {...joyHandlers} />
          <div ref={joyBaseRef} className="ks-joybase">
            <div ref={joyKnobRef} className="ks-joyknob" />
          </div>
          <div className="ks-actions">
            <button className="ks-horn" aria-label="Horn" {...holdBtn("horn")}><Megaphone size={20} /></button>
            <button className="ks-drift" aria-label="Drift" {...holdBtn("drift")}><Wind size={22} /><span>DRIFT</span></button>
            <button className="ks-jump" aria-label="Jump" {...holdBtn("jump")}><ArrowBigUp size={24} /><span>JUMP</span></button>
            <button className="ks-fire" aria-label="Fire" {...holdBtn("fire")} style={{ background: `conic-gradient(rgba(23,54,93,.55) ${hud.cd * 360}deg, transparent ${hud.cd * 360}deg), radial-gradient(circle at 35% 30%,#ff8fa8,#FF3355 62%,#be123c)` }}><Crosshair size={34} /><span>FIRE</span></button>
          </div>
          <div className="ks-hud-bottom">
            <div className="ks-hpwrap">
              <Heart size={15} color={hud.hp > 30 ? LIME : "#FF3355"} />
              <div className="ks-hpbar"><i style={{ width: `${hud.hp}%`, background: hud.hp > 45 ? LIME : hud.hp > 22 ? GOLD : "#FF3355" }} /></div>
              <b>{hud.hp}</b>
            </div>
            <div className="ks-weapon">
              {hud.weapon === "rocket" ? <Rocket size={16} /> : hud.weapon === "mine" ? <Bomb size={16} /> : hud.weapon === "dhol" ? <Megaphone size={16} /> : <Crosshair size={16} />}
              {weaponLabel}{hud.weapon !== "none" && <b>×{hud.ammo}</b>}
              {hud.shield && <span className="ks-eff" style={{ color: "#FDE047" }}><Shield size={13} /></span>}
              {hud.boost && <span className="ks-eff" style={{ color: LIME }}><Zap size={13} /></span>}
              {hud.magnet && <span className="ks-eff" style={{ color: "#C084FC" }}><Magnet size={13} /></span>}
            </div>
            {myRank > 0 && <div className="ks-rank">#{myRank} of {board.length}</div>}
          </div>
        </>
      )}

      {/* menu */}
      {screen === "menu" && !showGarage && (
        <div className="ks-menu">
          <div className="ks-player-chip">
            <span className="ks-avatar" style={{ background: SKINS[skin].color }} />
            <span className="ks-player-meta">
              <b>{name || "Player"}</b>
              <span className="ks-level"><Star size={11} fill="currentColor" /> Lv {level}</span>
              <span className="ks-xpbar"><i style={{ width: `${Math.min(100, (levelXp / Math.max(1, levelNeed)) * 100)}%` }} /></span>
            </span>
          </div>
          <div className="ks-wallet">
            <span className="ks-wallet-pill"><Coins size={16} color="#B97E00" /> {profile.coins}</span>
            <span className="ks-wallet-pill"><Gem size={15} color="#00A8C8" /> {profile.gems}</span>
          </div>
          <div className="ks-side-circles">
            <button aria-label="Garage" onClick={() => { setPreviewSkin(skin); setPreviewWheel(wheel); setShowGarage(true); audio().ensure(); audio().click(); }}><Wrench size={21} /><span>GARAGE</span></button>
            <button aria-label="Shop" onClick={() => { setPreviewSkin(skin); setPreviewWheel(wheel); setShowGarage(true); audio().ensure(); audio().click(); }}><ShoppingBag size={21} /><span>SHOP</span></button>
            <button aria-label="Settings" onClick={() => { setShowSettings(true); audio().ensure(); audio().click(); }}><Settings size={21} /><span>SETTINGS</span></button>
          </div>
          <div className="ks-title">
            <span className="ks-title-kart">KART</span>
            <span className="ks-title-smash">SMASH</span>
            <span className="ks-title-ridge">RIDGE</span>
          </div>
          <div className="ks-subtitle"><Swords size={14} /> 3-MIN ARENA KO BATTLE</div>
          <div className="ks-preview" aria-hidden="true" />
          <div className="ks-card">
            <input
              className="ks-name" value={name} maxLength={12} placeholder="Your name"
              onChange={(e) => setName(e.target.value)} aria-label="Your name"
            />
            <div className="ks-diffrow">
              {(["Easy", "Medium", "Hard", "Tadga"] as Difficulty[]).map((d) => (
                <button key={d} className={`ks-diff ${diff === d ? "ks-diff-on" : ""} ${d === "Tadga" ? "ks-diff-tadga" : ""}`}
                  onClick={() => { setDiff(d); audio().ensure(); audio().click(); }}>
                  {d === "Tadga" ? "TADGA" : d}
                </button>
              ))}
            </div>
            <button className="ks-play" onClick={startOffline}><Play size={26} fill="currentColor" /> PLAY</button>
            <div className="ks-joinrow">
              <button className="ks-online ks-online-sm" onClick={createRoom}><Users size={18} /> ONLINE</button>
              <input
                className="ks-code" value={joinCode} maxLength={6} placeholder="ROOM CODE"
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())} aria-label="Room code"
              />
              <button className="ks-join" onClick={joinRoom}>JOIN</button>
            </div>
            {status && <div className="ks-status">{status}</div>}
          </div>
        </div>
      )}

      {/* online room */}
      {screen === "room" && (
        <div className="ks-menu">
          <div className="ks-room-title"><Users size={22} /> ONLINE ROOM</div>
          <button className="ks-room-code" onClick={() => {
            try { void navigator.clipboard.writeText(roomCode); } catch {}
            setCopied(true); setTimeout(() => setCopied(false), 1600);
          }}>
            {roomCode} <Copy size={18} />
          </button>
          <div className="ks-room-hint">{copied ? "Copied!" : "Tap code to copy — share with friends"}</div>
          <div className="ks-card ks-members">
            {members.map((m, i) => (
              <div key={m.id} className="ks-member">
                <span className="ks-dot" style={{ background: KART_COLORS[i % TOTAL] }} />
                <span>{m.name}</span>
                {i === 0 && <span className="ks-host-tag"><Crown size={13} /> HOST</span>}
                {m.id === myIdRef.current && <span className="ks-you-tag">YOU</span>}
              </div>
            ))}
            {members.length < TOTAL && (
              <div className="ks-member ks-member-bot"><Gauge size={15} /> Bots fill up to {TOTAL} karts</div>
            )}
          </div>
          {status && <div className="ks-status">{status}</div>}
          {role === "host" ? (
            <button className="ks-play ks-room-start" onClick={hostStart}><Play size={24} fill="currentColor" /> START RACE</button>
          ) : (
            <div className="ks-waiting">Waiting for host to start…</div>
          )}
          <button className="ks-leave" onClick={() => leaveToMenu()}><LogOut size={16} /> Leave room</button>
        </div>
      )}

      {/* garage / shop */}
      {screen === "menu" && showGarage && (
        <div className="ks-garage-screen">
          <div className="ks-garage-head">
            <button className="ks-iconbtn" aria-label="Back" onClick={() => setShowGarage(false)}><ChevronLeft size={22} /></button>
            <span className="ks-garage-title">GARAGE</span>
            <span className="ks-wallet-pill"><Coins size={16} color="#B97E00" /> {profile.coins}</span>
          </div>
          <div className="ks-garage-arrows">
            <button aria-label="Previous kart" onClick={() => { setPreviewSkin((previewSkin + SKINS.length - 1) % SKINS.length); audio().click(); }}><ChevronLeft size={34} /></button>
            <span className="ks-garage-name">{SKINS[previewSkin].name} Kart</span>
            <button aria-label="Next kart" onClick={() => { setPreviewSkin((previewSkin + 1) % SKINS.length); audio().click(); }}><ChevronRight size={34} /></button>
          </div>
          <div className="ks-preview" aria-hidden="true" />
          <div className="ks-card ks-garage-card">
            <div className="ks-card-row">
              {SKINS.map((sk, i) => {
                const owned = profile.skins.includes(i);
                return (
                  <button key={sk.name} aria-label={`${sk.name} kart`} onClick={() => { setPreviewSkin(i); audio().click(); }}
                    className={`ks-item-card ${previewSkin === i ? "ks-item-on" : ""}`}>
                    <span className="ks-item-dot" style={{ background: sk.color }} />
                    {owned ? (skin === i ? <Check size={13} /> : <span>Owned</span>) : <span className="ks-price"><Lock size={11} /> {SKIN_PRICES[i]}</span>}
                  </button>
                );
              })}
            </div>
            <div className="ks-card-row ks-wheel-row">
              {WHEELS.map((w, i) => {
                const owned = profile.wheels.includes(i);
                return (
                  <button key={w.name} aria-label={`${w.name} wheels`} onClick={() => { setPreviewWheel(i); audio().click(); }}
                    className={`ks-item-card ${previewWheel === i ? "ks-item-on" : ""}`}>
                    <span className="ks-item-dot ks-wheel-dot" style={{ background: w.color }} />
                    <span>{w.name}</span>
                    {!owned && <span className="ks-price"><Lock size={11} /> {w.price}</span>}
                  </button>
                );
              })}
            </div>
            {(() => {
              const skinOwned = profile.skins.includes(previewSkin);
              const wheelOwned = profile.wheels.includes(previewWheel);
              const cost = (skinOwned ? 0 : SKIN_PRICES[previewSkin]) + (wheelOwned ? 0 : WHEELS[previewWheel].price);
              const afford = profile.coins >= cost;
              return (
                <button className="ks-play ks-select" disabled={!afford}
                  onClick={() => {
                    if (cost > 0) saveProfile({ ...profile, coins: profile.coins - cost,
                      skins: skinOwned ? profile.skins : [...profile.skins, previewSkin],
                      wheels: wheelOwned ? profile.wheels : [...profile.wheels, previewWheel] });
                    setSkin(previewSkin); setWheel(previewWheel);
                    try { localStorage.setItem("playridge:kart-skin", String(previewSkin)); localStorage.setItem("playridge:kart-wheel", String(previewWheel)); } catch {}
                    audio().ensure(); audio().pickup(); setShowGarage(false);
                  }}>
                  {cost > 0 ? <><Coins size={22} /> {afford ? `BUY · ${cost}` : `NEED ${cost}`}</> : "SELECT"}
                </button>
              );
            })()}
          </div>
        </div>
      )}

      {/* settings */}
      {screen === "menu" && showSettings && (
        <div className="ks-overlay">
          <div className="ks-panel">
            <div className="ks-panel-title"><Settings size={26} /> SETTINGS</div>
            <button className="ks-online" onClick={toggleMute}>{muted ? <VolumeX size={19} /> : <Volume2 size={19} />} Sound {muted ? "OFF" : "ON"}</button>
            <div className="ks-diffrow" style={{ width: "100%" }}>
              {(["Easy", "Medium", "Hard", "Tadga"] as Difficulty[]).map((d) => (
                <button key={d} className={`ks-diff ${diff === d ? "ks-diff-on" : ""}`} onClick={() => { setDiff(d); audio().click(); }}>{d === "Tadga" ? "TADGA" : d}</button>
              ))}
            </div>
            <button className="ks-online" onClick={() => setShowSettings(false)}><X size={19} /> CLOSE</button>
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

      {/* results */}
      {screen === "over" && !paused && (
        <div className="ks-overlay">
          <div className="ks-panel">
            <div className="ks-panel-title"><Trophy size={26} color={GOLD} /> {results[0]?.idx === myIdxRef.current ? "VICTORY!" : "RESULTS"}</div>
            {reward && (
              <div className="ks-rewards">
                <span><Swords size={15} /> {results.find((r) => r.idx === myIdxRef.current)?.kills ?? 0} KO</span>
                <span><Coins size={15} color="#B97E00" /> +{reward.coins}</span>
                <span><Star size={15} color="#FFC400" /> +{reward.xp} XP</span>
                {reward.gems > 0 && <span><Gem size={15} color="#00A8C8" /> +{reward.gems}</span>}
              </div>
            )}
            <div className="ks-results">
              {results.map((r, i) => (
                <div key={r.idx} className={`ks-result-row ${r.idx === myIdxRef.current ? "ks-board-me" : ""}`}>
                  <span className="ks-result-rank">{i === 0 ? <Crown size={20} color={GOLD} /> : i + 1}</span>
                  <span className="ks-dot" style={{ background: r.color }} />
                  <span className="ks-result-name">{r.name}</span>
                  <span className="ks-result-ko">{r.kills} KO</span>
                  <span className="ks-result-deaths">{r.deaths}✕</span>
                </div>
              ))}
            </div>
            {role === "guest" ? (
              <div className="ks-waiting">Waiting for host…</div>
            ) : (
              <button className="ks-play" onClick={() => { if (role === "host") hostStart(); else startOffline(); }}>
                <RotateCcw size={22} /> PLAY AGAIN
              </button>
            )}
            <button className="ks-online" onClick={() => leaveToMenu()}><Home size={18} /> GAME MENU</button>
          </div>
        </div>
      )}

      {portrait && (
        <div className="ks-rotate" role="dialog" aria-label="Rotate your phone" onClick={goLandscape}>
          <div className="ks-rotate-phone"><RotateCw size={34} /></div>
          <div className="ks-rotate-title">PHONE GHUMAO</div>
          <div className="ks-rotate-sub">Kart Smash Ridge landscape mein khelo</div>
          <button className="ks-rotate-btn" onClick={goLandscape}>LANDSCAPE KARO</button>
          <Link href="/" className="ks-rotate-home"><Home size={15} /> PlayRidge Home</Link>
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
`;
