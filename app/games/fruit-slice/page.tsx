"use client";
import Link from "next/link";
import { silence } from "@/lib/sound";
import { useCallback, useEffect, useRef, useState } from "react";

/* Fruit Slice — PlayRidge. Rules: Basanti GDD v1.0 (720x1280 ref px). */
type Mode = "easy" | "classic" | "turbo";
type Screen = "menu" | "how" | "mode" | "count" | "play" | "pause" | "ready" | "over" | "results";
const W = 720, H = 1280;
const MODES: Record<Mode, { name: string; desc: string; hearts: number; color: string; icon: string;
  gravity: number; vy: [number, number]; bombAt: number; bombChance: number; maxBombs: number; cap: number;
  interval: (t: number) => number; waves: [number, number, number, number][] }> = {
  easy: { name: "EASY", desc: "Slow & Relaxed", hearts: 5, color: "#2FBF71", icon: "orange",
    gravity: 1250, vy: [-1500, -1350], bombAt: 8, bombChance: 0.16, maxBombs: 1, cap: 8,
    interval: (t) => Math.max(1.05, 1.60 - 0.006 * t),
    waves: [[70, 30, 0, 0], [40, 50, 10, 0], [20, 55, 25, 0]] },
  classic: { name: "CLASSIC", desc: "The Original Game", hearts: 3, color: "#FF8A3D", icon: "watermelon",
    gravity: 1500, vy: [-1650, -1450], bombAt: 5, bombChance: 0.22, maxBombs: 1, cap: 10,
    interval: (t) => Math.max(0.80, 1.35 - 0.006 * t),
    waves: [[50, 40, 10, 0], [25, 50, 25, 0], [10, 45, 35, 10]] },
  turbo: { name: "TURBO", desc: "Fast & Furious", hearts: 3, color: "#8B5CF6", icon: "strawberry",
    gravity: 1750, vy: [-1850, -1600], bombAt: 3, bombChance: 0.30, maxBombs: 2, cap: 12,
    interval: (t) => Math.max(0.65, 1.10 - 0.005 * t),
    waves: [[30, 45, 25, 0], [15, 40, 35, 10], [0, 30, 45, 25]] },
};
type FruitDef = { size: number; hit: number; points: number; weight: number; juice: string; splash: string };
const FRUITS: Record<string, FruitDef> = {
  watermelon: { size: 108, hit: 58, points: 10, weight: 18, juice: "#FF4D6D", splash: "juice-splash-red" },
  orange: { size: 84, hit: 45, points: 10, weight: 18, juice: "#FF9F1C", splash: "juice-splash-orange" },
  mango: { size: 88, hit: 47, points: 15, weight: 12, juice: "#FFB703", splash: "juice-splash-yellow" },
  pineapple: { size: 108, hit: 55, points: 20, weight: 9, juice: "#FFD60A", splash: "juice-splash-yellow" },
  kiwi: { size: 68, hit: 36, points: 20, weight: 7, juice: "#8AC926", splash: "juice-splash-green" },
  strawberry: { size: 64, hit: 34, points: 25, weight: 6, juice: "#FF3355", splash: "juice-splash-pink" },
  golden: { size: 74, hit: 40, points: 50, weight: 0, juice: "#FFC93C", splash: "juice-splash-yellow" },
  bomb: { size: 82, hit: 42, points: 0, weight: 0, juice: "#FF6B35", splash: "explosion" },
};
const FRUIT_KEYS = Object.keys(FRUITS).filter((k) => FRUITS[k].weight > 0);
const TOTAL_WEIGHT = FRUIT_KEYS.reduce((s, k) => s + FRUITS[k].weight, 0);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

type Obj = { id: number; type: string; x: number; y: number; vx: number; vy: number; rot: number; vr: number; sliced: boolean };
type Half = { type: string; x: number; y: number; vx: number; vy: number; rot: number; vr: number; flip: boolean; size: number };
type Particle = { x: number; y: number; vx: number; vy: number; r: number; color: string; life: number; max: number; spark?: boolean };
type FloatText = { x: number; y: number; text: string; color: string; t: number; size: number };
type Splat = { x: number; y: number; img: string; t: number; size: number; rot: number };
type TrailPt = { x: number; y: number; t: number };

export default function FruitSlice() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [mode, setMode] = useState<Mode>("classic");
  const [count, setCount] = useState(3);
  const [score, setScore] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [mult, setMult] = useState(1);
  const [bests, setBests] = useState<Record<Mode, number>>({ easy: 0, classic: 0, turbo: 0 });
  const [soundOn, setSoundOn] = useState(true);
  const [overReason, setOverReason] = useState("");
  const [result, setResult] = useState({ score: 0, best: 0, sliced: 0, bestCombo: 0, accuracy: -1, newBest: false, mode: "classic" as Mode });
  const [shownScore, setShownScore] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const screenRef = useRef<Screen>("menu");
  const modeRef = useRef<Mode>("classic");
  const imgs = useRef<Record<string, HTMLImageElement>>({});
  const g = useRef({
    objects: [] as Obj[], halves: [] as Half[], particles: [] as Particle[],
    texts: [] as FloatText[], splats: [] as Splat[], trail: [] as TrailPt[],
    pending: [] as { type: string; x: number; delay: number }[],
    time: 0, nextWave: 0.4, score: 0, hearts: 3, streak: 0,
    sliced: 0, missed: 0, bestCombo: 0, lastGolden: -99,
    combo: { count: 0, start: 0, cancelled: false },
    pointer: null as null | { id: number; x: number; y: number; t: number; dead: boolean },
    freeze: 0, shake: 0, flash: 0, comboText: { text: "", t: 0 },
    idSeq: 1, overAt: 0, confetti: false,
  });
  const audio = useRef<{ ctx: AudioContext; master: GainNode; music: GainNode; timer?: number; step: number } | null>(null);
  const soundRef = useRef(true);
  const musicEl = useRef<HTMLAudioElement | null>(null);
  const sfxCache = useRef<Record<string, HTMLAudioElement>>({});
  function playFile(name: string, vol = 0.85, fallback?: () => void) {
    if (!soundRef.current) return;
    try {
      let base = sfxCache.current[name];
      if (!base) { base = new Audio(`/fruit/sound/${name}.mp3`); base.preload = "auto"; sfxCache.current[name] = base; }
      const el = base.cloneNode() as HTMLAudioElement;
      el.volume = vol;
      el.onerror = () => fallback?.();
      void el.play().catch(() => fallback?.());
    } catch { fallback?.(); }
  }

  const setScr = useCallback((s: Screen) => { screenRef.current = s; setScreen(s); }, []);

  useEffect(() => {
    const b = { easy: 0, classic: 0, turbo: 0 } as Record<Mode, number>;
    (Object.keys(b) as Mode[]).forEach((m) => { b[m] = Math.max(0, Number(localStorage.getItem(`playridge.fruitSlice.best.${m}`) || 0) || 0); });
    setBests(b);
    const so = localStorage.getItem("playridge.fruitSlice.soundOn") !== "0";
    setSoundOn(so); soundRef.current = so;
    try { localStorage.setItem("kp:muted", "1"); } catch {} silence();
    const names = [...FRUIT_KEYS, "golden", "bomb", ...FRUIT_KEYS.map((k) => k + "-half"), "golden-half",
      "heart", "heart-grey", "star", "trophy", "crown", "explosion", "sparkle", "logo", "bg-menu", "bg-game",
      "juice-splash-red", "juice-splash-orange", "juice-splash-pink", "juice-splash-yellow", "juice-splash-green"];
    names.forEach((n) => { const im = new Image(); im.src = `/fruit/${n}.webp`; imgs.current[n] = im; });
    window.scrollTo(0, 0);
    (window as unknown as { __fruitSlice?: unknown }).__fruitSlice = {
      state: () => ({ screen: screenRef.current, mode: modeRef.current, score: g.current.score,
        hearts: g.current.hearts, streak: g.current.streak, sliced: g.current.sliced, missed: g.current.missed,
        time: g.current.time, objects: g.current.objects.map((o) => ({ type: o.type, x: o.x, y: o.y })) }),
    };
    return () => { stopMusic(); musicEl.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- audio (synthesized, no files) ---------- */
  function ensureAudio() {
    if (audio.current) { if (audio.current.ctx.state === "suspended") void audio.current.ctx.resume(); return audio.current; }
    try {
      const ctx = new AudioContext();
      const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      const music = ctx.createGain(); music.gain.value = 0.16; music.connect(master);
      audio.current = { ctx, master, music, step: 0 };
    } catch { return null; }
    return audio.current;
  }
  function tone(freq: number, dur = 0.15, type: OscillatorType = "sine", vol = 0.2, delay = 0, slideTo?: number, dest?: GainNode) {
    const a = audio.current; if (!a || !soundRef.current) return;
    const t = a.ctx.currentTime + delay;
    const o = a.ctx.createOscillator(), gn = a.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(gn).connect(dest ?? a.master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur = 0.18, vol = 0.25, freq = 1800, delay = 0) {
    const a = audio.current; if (!a || !soundRef.current) return;
    const t = a.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(a.ctx.sampleRate * dur));
    const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.ctx.createBufferSource(); src.buffer = buf;
    const f = a.ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.8;
    const gn = a.ctx.createGain(); gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(gn).connect(a.master); src.start(t);
  }
  const sfx = {
    pop: () => playFile("button", 0.7, () => tone(520, 0.09, "triangle", 0.18, 0, 760)),
    beep: () => playFile("countdown-tick", 0.8, () => tone(660, 0.13, "triangle", 0.2)),
    go: () => playFile("go", 0.9, () => { tone(990, 0.28, "triangle", 0.24); tone(1320, 0.3, "sine", 0.14, 0.06); }),
    slice: (type?: string) => playFile(type === "watermelon" ? "slice-watermelon" : type === "orange" ? "slice-orange" : "slice", 0.9,
      () => { noise(0.16, 0.3, rand(1400, 2400)); tone(rand(700, 900), 0.12, "sine", 0.08, 0, 300); }),
    combo: (n: number) => playFile("combo", Math.min(1, 0.7 + n * 0.06),
      () => { for (let i = 0; i < Math.min(6, n); i++) tone(660 * Math.pow(1.189, i), 0.16, "triangle", 0.16, i * 0.07); }),
    multUp: () => { tone(784, 0.16, "triangle", 0.18); tone(1175, 0.24, "triangle", 0.18, 0.1); },
    miss: () => playFile("miss", 0.8, () => { tone(220, 0.3, "sine", 0.16, 0, 130); noise(0.12, 0.08, 300); }),
    bomb: () => playFile("bomb", 1, () => { tone(120, 0.65, "sine", 0.5, 0, 38); noise(0.55, 0.4, 220); }),
    heart: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, "sine", 0.14, i * 0.08)); },
    golden: () => playFile("golden", 0.9, () => { [880, 1109, 1319, 1760].forEach((f, i) => tone(f, 0.3, "sine", 0.15, i * 0.07)); }),
    over: () => playFile("gameover", 0.9, () => { [659, 587, 523, 440].forEach((f, i) => tone(f, 0.32, "triangle", 0.18, i * 0.18)); }),
    fanfare: () => playFile("highscore", 0.9, () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, "triangle", 0.18, i * 0.1)); }),
    results: () => playFile("results", 0.8),
  };
  function startSynthMusic() {
    const a = ensureAudio(); if (!a || a.timer || !soundRef.current) return;
    const chords = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]];
    const melody = [523, 587, 659, 784, 659, 587, 523, 587, 440, 523, 587, 659, 587, 523, 440, 392,
      349, 440, 523, 587, 523, 440, 349, 440, 392, 494, 587, 659, 587, 494, 392, 0];
    a.timer = window.setInterval(() => {
      if (!soundRef.current) return;
      const s2 = a.step++;
      const bar = Math.floor(s2 / 8) % 4;
      if (s2 % 8 === 0) tone(chords[bar][0] / 2, 0.55, "sine", 0.5, 0, undefined, a.music);
      if (s2 % 2 === 0) chords[bar].forEach((f, i) => tone(f, 0.28, "triangle", 0.16, i * 0.03, undefined, a.music));
      const m = melody[s2 % 32];
      if (m) tone(m, 0.3, "sine", 0.34, 0, undefined, a.music);
      if (s2 % 2 === 1) tone(6000, 0.03, "square", 0.012, 0, undefined, a.music);
    }, 300);
  }
  function startMusic() {
    if (!soundRef.current) return;
    ensureAudio();
    if (!musicEl.current) {
      const el = new Audio("/fruit/sound/bg-music.mp3");
      el.loop = true; el.volume = 0.38; el.preload = "auto";
      el.onerror = () => startSynthMusic();
      musicEl.current = el;
    }
    void musicEl.current.play().catch(() => startSynthMusic());
  }
  function stopMusic() {
    musicEl.current?.pause();
    if (audio.current?.timer) { window.clearInterval(audio.current.timer); audio.current.timer = undefined; }
  }
  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next); soundRef.current = next;
    try { localStorage.setItem("playridge.fruitSlice.soundOn", next ? "1" : "0"); } catch {}
    if (next) { ensureAudio(); startMusic(); sfx.pop(); } else stopMusic();
  }

  /* ---------- game flow ---------- */
  function syncHud() {
    setScore(g.current.score); setHearts(g.current.hearts);
    setMult(g.current.streak >= 20 ? 3 : g.current.streak >= 10 ? 2 : 1);
  }
  function startRun(m: Mode) {
    ensureAudio(); startMusic(); silence();
    try { localStorage.setItem("kp:muted", "1"); } catch {}
    modeRef.current = m; setMode(m);
    const s = g.current;
    s.objects = []; s.halves = []; s.particles = []; s.texts = []; s.splats = []; s.trail = []; s.pending = [];
    s.time = 0; s.nextWave = 0.4; s.score = 0; s.hearts = MODES[m].hearts; s.streak = 0;
    s.sliced = 0; s.missed = 0; s.bestCombo = 0; s.lastGolden = -99;
    s.combo = { count: 0, start: 0, cancelled: false }; s.pointer = null;
    s.freeze = 0; s.shake = 0; s.flash = 0; s.comboText = { text: "", t: 0 }; s.confetti = false;
    syncHud();
    setScr("count"); setCount(3); sfx.beep();
    let n = 3;
    const iv = window.setInterval(() => {
      if (document.hidden) return; // freeze countdown while backgrounded
      n--;
      if (n > 0) { setCount(n); sfx.beep(); }
      else if (n === 0) { setCount(0); sfx.go(); setScr("play"); }
      else window.clearInterval(iv);
    }, 650);
  }
  function endRun(reason: string) {
    const s = g.current, m = modeRef.current;
    setOverReason(reason);
    const prevBest = bests[m];
    const newBest = s.score > prevBest;
    if (newBest) {
      try { localStorage.setItem(`playridge.fruitSlice.best.${m}`, String(s.score)); } catch {}
      setBests((b) => ({ ...b, [m]: s.score }));
    }
    setResult({ score: s.score, best: Math.max(prevBest, s.score), sliced: s.sliced, bestCombo: s.bestCombo,
      accuracy: s.sliced + s.missed > 0 ? Math.round((100 * s.sliced) / (s.sliced + s.missed)) : -1,
      newBest, mode: m });
    s.overAt = performance.now(); s.pointer = null; s.trail = [];
    setScr("over"); sfx.over();
    window.setTimeout(() => { if (screenRef.current === "over") showResults(newBest); }, 1400);
  }
  function showResults(newBest?: boolean) {
    setScr("results");
    const target = g.current.score;
    const t0 = performance.now();
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / 800);
      setShownScore(Math.round(target * p));
      if (p < 1 && screenRef.current === "results") requestAnimationFrame(tick);
    };
    setShownScore(0); requestAnimationFrame(tick);
    if (newBest ?? result.newBest) { g.current.confetti = true; sfx.fanfare(); spawnConfetti(); } else sfx.results();
  }
  function spawnConfetti() {
    const colors = ["#FF4D6D", "#FF9F1C", "#FFC93C", "#8AC926", "#35E0FF", "#FF3355"];
    for (let i = 0; i < 70; i++) g.current.particles.push({
      x: rand(60, W - 60), y: rand(-80, 240), vx: rand(-90, 90), vy: rand(60, 260),
      r: rand(5, 11), color: colors[i % colors.length], life: 0, max: rand(1.1, 1.7) });
  }
  function loseHeart(reason: "miss" | "bomb") {
    const s = g.current;
    s.hearts = Math.max(0, s.hearts - 1);
    s.streak = 0; syncHud();
    if (navigator.vibrate) navigator.vibrate(reason === "bomb" ? 120 : 40);
    if (s.hearts <= 0) {
      const r = reason === "bomb" ? "That bomb took your last heart!" : "You ran out of hearts!";
      if (reason === "bomb") window.setTimeout(() => { if (screenRef.current === "play") endRun(r); }, 900);
      else endRun(r);
    }
  }

  /* ---------- spawning (GDD 3.2) ---------- */
  function rollFruit() {
    let r = Math.random() * TOTAL_WEIGHT;
    for (const k of FRUIT_KEYS) { r -= FRUITS[k].weight; if (r <= 0) return k; }
    return "orange";
  }
  function spawnWave() {
    const s = g.current, cfg = MODES[modeRef.current], t = s.time;
    const band = t < 20 ? 0 : t < 45 ? 1 : 2;
    const table = cfg.waves[band];
    let r = Math.random() * 100, size = 1;
    for (let i = 0; i < 4; i++) { r -= table[i]; if (r <= 0) { size = i + 1; break; } size = i + 1; }
    size = Math.min(size, cfg.cap - s.objects.length - s.pending.length);
    if (size <= 0) return;
    const types: string[] = [];
    let bombs = 0;
    for (let i = 0; i < size; i++) {
      if (t >= cfg.bombAt && bombs < cfg.maxBombs && Math.random() < cfg.bombChance) { types.push("bomb"); bombs++; }
      else if (t >= 20 && t - s.lastGolden >= 20 && !s.objects.some((o) => o.type === "golden")
        && !types.includes("golden") && Math.random() < 0.015) { types.push("golden"); s.lastGolden = t; }
      else types.push(rollFruit());
    }
    if (!types.some((x) => x !== "bomb")) types[0] = rollFruit();
    const xs: number[] = [];
    types.forEach((type, i) => {
      let x = rand(88, 632);
      for (let k = 0; k < 10 && xs.some((o) => Math.abs(o - x) < 100); k++) x = rand(88, 632);
      xs.push(x);
      s.pending.push({ type, x, delay: i * 0.09 });
    });
  }
  function launch(type: string, x: number) {
    const cfg = MODES[modeRef.current];
    g.current.objects.push({ id: g.current.idSeq++, type, x, y: 1340,
      vx: Math.max(-220, Math.min(220, rand(-120, 120) + (360 - x) * 0.22)),
      vy: rand(cfg.vy[0], cfg.vy[1]), rot: rand(-0.44, 0.44), vr: rand(-2.44, 2.44), sliced: false });
  }

  /* ---------- slicing (GDD 3.4 / 3.6 / 3.7 / 3.8) ---------- */
  function endCombo() {
    const s = g.current, c = s.combo;
    if (!c.cancelled && c.count >= 3) {
      const bonus = (c.count - 2) * 10;
      s.score += bonus;
      s.bestCombo = Math.max(s.bestCombo, c.count);
      s.comboText = { text: `${c.count} FRUIT COMBO +${bonus}`, t: 0 };
      sfx.combo(c.count);
      if (c.count >= 5 && navigator.vibrate) navigator.vibrate([15, 40, 15]);
      syncHud();
    }
    s.combo = { count: 0, start: 0, cancelled: false };
  }
  function burst(x: number, y: number, color: string, n: number, speed: [number, number]) {
    const s = g.current;
    for (let i = 0; i < n && s.particles.length < 300; i++) {
      const a = Math.random() * Math.PI * 2, v = rand(speed[0], speed[1]);
      s.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: rand(3, 9),
        color, life: 0, max: rand(0.5, 0.8), spark: Math.random() < 0.3 });
    }
  }
  function sliceFruit(o: Obj, angle: number) {
    const s = g.current, def = FRUITS[o.type];
    o.sliced = true; s.sliced++;
    const prevMult = s.streak >= 20 ? 3 : s.streak >= 10 ? 2 : 1;
    s.streak++;
    const multNow = s.streak >= 20 ? 3 : s.streak >= 10 ? 2 : 1;
    if (multNow > prevMult) sfx.multUp();
    if (s.combo.count === 0) s.combo.start = s.time;
    s.combo.count++;
    let pts: number;
    if (o.type === "golden") {
      if (s.hearts < MODES[modeRef.current].hearts) {
        s.hearts++; pts = 50;
        s.texts.push({ x: o.x, y: o.y - 56, text: "+1 HEART", color: "#FFC93C", t: 0, size: 44 });
      } else pts = 75;
      sfx.golden();
    } else { pts = def.points * multNow; sfx.slice(o.type); }
    s.score += pts;
    s.texts.push({ x: o.x + rand(-16, 16), y: o.y, text: `+${pts}`,
      color: multNow > 1 || o.type === "golden" ? "#FFC93C" : "#FFFFFF", t: 0, size: 52 });
    const px = Math.cos(angle + Math.PI / 2), py = Math.sin(angle + Math.PI / 2);
    [1, -1].forEach((dir) => {
      const push = rand(140, 220) * dir;
      s.halves.push({ type: o.type, x: o.x + px * 14 * dir, y: o.y + py * 14 * dir,
        vx: o.vx + px * push, vy: o.vy + py * push, rot: o.rot, vr: rand(3.1, 5.2) * dir,
        flip: dir < 0, size: def.size });
    });
    burst(o.x, o.y, def.juice, 18, [120, 520]);
    s.splats.push({ x: o.x, y: o.y, img: def.splash, t: 0, size: rand(150, 240), rot: rand(0, 6.28) });
    if (s.splats.length > 12) s.splats.shift();
    syncHud();
  }
  function sliceBomb(o: Obj) {
    const s = g.current;
    o.sliced = true;
    s.score = Math.max(0, s.score - 25);
    s.texts.push({ x: o.x, y: o.y, text: "-25", color: "#FF4757", t: 0, size: 56 });
    s.combo.cancelled = true; endCombo();
    if (s.pointer) s.pointer.dead = true;
    s.freeze = 0.35; s.shake = 0.3; s.flash = 0.25;
    burst(o.x, o.y, "#FF6B35", 26, [200, 700]);
    burst(o.x, o.y, "#2B2D42", 14, [120, 420]);
    s.splats.push({ x: o.x, y: o.y, img: "explosion", t: 0, size: 320, rot: 0 });
    sfx.bomb();
    if (musicEl.current) { musicEl.current.volume = 0.15;
      window.setTimeout(() => { if (musicEl.current) musicEl.current.volume = 0.38; }, 800); }
    syncHud();
    loseHeart("bomb");
  }
  function segCircle(x1: number, y1: number, x2: number, y2: number, cx: number, cy: number, r: number) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / len2));
    const px = x1 + t * dx - cx, py = y1 + t * dy - cy;
    return px * px + py * py <= r * r ? t : -1;
  }
  function bladeMove(x: number, y: number) {
    const s = g.current, p = s.pointer;
    if (!p || p.dead || screenRef.current !== "play" || s.freeze > 0) return;
    const now = performance.now();
    const dt = Math.max(1, now - p.t) / 1000;
    const dist = Math.hypot(x - p.x, y - p.y);
    const speed = dist / dt;
    s.trail.push({ x, y, t: now });
    if (dist >= 8 && speed >= 120) {
      const angle = Math.atan2(y - p.y, x - p.x);
      const hits = s.objects.filter((o) => !o.sliced)
        .map((o) => ({ o, t: segCircle(p.x, p.y, x, y, o.x, o.y, FRUITS[o.type].hit) }))
        .filter((h) => h.t >= 0).sort((a, b) => a.t - b.t);
      let slicedNow = 0;
      for (const h of hits) {
        if (h.o.type === "bomb") { sliceBomb(h.o); break; }
        sliceFruit(h.o, angle); slicedNow++;
      }
      if (slicedNow >= 3) s.freeze = Math.max(s.freeze, 0.04);
      s.objects = s.objects.filter((o) => !o.sliced);
    }
    p.x = x; p.y = y; p.t = now;
  }

  /* ---------- update + render ---------- */
  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr;
    let raf = 0, last = performance.now();
    const drawImg = (name: string, x: number, y: number, size: number, rot = 0, flip = false, alpha = 1) => {
      const im = imgs.current[name];
      if (!im || !im.complete || !im.naturalWidth) return;
      const scale = size / Math.max(im.naturalWidth, im.naturalHeight);
      const w = im.naturalWidth * scale, h = im.naturalHeight * scale;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); if (flip) ctx.scale(-1, 1);
      ctx.globalAlpha = alpha; ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore();
    };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.033, (now - last) / 1000); last = now;
      const s = g.current, scr = screenRef.current, cfg = MODES[modeRef.current];
      const playing = scr === "play";
      if (s.freeze > 0) s.freeze -= dt;
      const frozen = s.freeze > 0;
      if (playing && !frozen) {
        s.time += dt;
        if (s.time >= s.nextWave) {
          spawnWave();
          s.nextWave = s.time + cfg.interval(s.time) * rand(0.85, 1.15);
        }
        s.pending.forEach((p) => { p.delay -= dt; if (p.delay <= 0) launch(p.type, p.x); });
        s.pending = s.pending.filter((p) => p.delay > 0);
        if (s.combo.count > 0 && s.time - s.combo.start > 1.2) endCombo();
        for (const o of s.objects) {
          o.vy += cfg.gravity * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.rot += o.vr * dt;
          if (o.x < 45) { o.x = 45; o.vx = Math.abs(o.vx) * 0.7; }
          if (o.x > 675) { o.x = 675; o.vx = -Math.abs(o.vx) * 0.7; }
          if (o.type === "golden" && Math.random() < 0.25)
            s.particles.push({ x: o.x + rand(-40, 40), y: o.y + rand(-40, 40), vx: 0, vy: 40, r: rand(3, 6), color: "#FFC93C", life: 0, max: 0.5, spark: true });
        }
        const fallen = s.objects.filter((o) => o.y > 1360 && o.vy > 0);
        if (fallen.length) {
          s.objects = s.objects.filter((o) => !(o.y > 1360 && o.vy > 0));
          for (const o of fallen) {
            if (o.type === "bomb") continue;
            s.missed++;
            s.texts.push({ x: Math.max(90, Math.min(W - 90, o.x)), y: H - 70, text: "MISS", color: "#FF4757", t: 0, size: 48 });
            sfx.miss(); loseHeart("miss");
            if (screenRef.current !== "play") break;
          }
        }
      }
      if (scr === "over" && !frozen) {
        for (const o of s.objects) { o.vy += cfg.gravity * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.rot += o.vr * dt; }
        s.objects = s.objects.filter((o) => o.y < 1500);
      }
      if (scr !== "pause" && scr !== "ready") {
        for (const h of s.halves) { h.vy += cfg.gravity * dt; h.x += h.vx * dt; h.y += h.vy * dt; h.rot += h.vr * dt; }
        s.halves = s.halves.filter((h) => h.y < 1450);
        for (const p of s.particles) { p.life += dt; p.vy += (s.confetti && scr === "results" ? 220 : 900) * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
        s.particles = s.particles.filter((p) => p.life < p.max);
        s.texts.forEach((t) => { t.t += dt; t.y -= 100 * dt; });
        s.texts = s.texts.filter((t) => t.t < 0.85);
        s.splats.forEach((sp) => { sp.t += dt; });
        s.splats = s.splats.filter((sp) => sp.t < 0.9);
        if (s.comboText.t < 1.4) s.comboText.t += dt;
        if (s.shake > 0) s.shake -= dt;
        if (s.flash > 0) s.flash -= dt;
      }
      s.trail = s.trail.filter((p) => now - p.t < 160);

      /* draw */
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (s.shake > 0) ctx.translate(rand(-14, 14) * (s.shake / 0.3), rand(-14, 14) * (s.shake / 0.3));
      const bg = imgs.current["bg-menu"];
      if (bg?.complete && bg.naturalWidth) ctx.drawImage(bg, 0, 0, W, H);
      else { const gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#073B4C"); gr.addColorStop(0.55, "#0E5A6D"); gr.addColorStop(1, "#F4A259"); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
      if (playing || scr === "count" || scr === "pause" || scr === "ready" || scr === "over") {
        const dim = ctx.createRadialGradient(360, 640, 120, 360, 640, 760);
        dim.addColorStop(0, "rgba(4,32,44,0.42)"); dim.addColorStop(1, "rgba(4,32,44,0)");
        ctx.fillStyle = dim; ctx.fillRect(0, 0, W, H);
      }
      for (const sp of s.splats) drawImg(sp.img, sp.x, sp.y, sp.size, sp.rot, false, 0.4 * (1 - sp.t / 0.9));
      for (const o of s.objects) {
        const def = FRUITS[o.type];
        ctx.save(); ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath(); ctx.ellipse(o.x, o.y + def.size * 0.42, def.size * 0.34, def.size * 0.1, 0, 0, 6.29); ctx.fill(); ctx.restore();
        if (o.type === "bomb") {
          const pulse = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(now / 160));
          ctx.save(); ctx.strokeStyle = `rgba(255,71,87,${pulse})`; ctx.lineWidth = 7;
          ctx.beginPath(); ctx.arc(o.x, o.y, def.hit + 12, 0, 6.29); ctx.stroke(); ctx.restore();
        }
        if (o.type === "golden") {
          const gl = ctx.createRadialGradient(o.x, o.y, 8, o.x, o.y, 95);
          gl.addColorStop(0, "rgba(255,201,60,0.5)"); gl.addColorStop(1, "rgba(255,201,60,0)");
          ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(o.x, o.y, 95, 0, 6.29); ctx.fill();
        }
        drawImg(o.type, o.x, o.y, def.size * 1.55, o.rot);
      }
      for (const h of s.halves) drawImg(h.type + "-half", h.x, h.y, h.size * 1.35, h.rot, h.flip);
      for (const p of s.particles) {
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - p.life / p.max); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill(); ctx.restore();
      }
      if (s.trail.length > 1) {
        const gold = s.streak >= 20;
        for (const pass of [0, 1]) {
          ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
          ctx.strokeStyle = pass === 0 ? (gold ? "rgba(255,201,60,0.55)" : "rgba(53,224,255,0.55)") : "rgba(255,255,255,0.95)";
          ctx.shadowColor = gold ? "#FFC93C" : "#35E0FF"; ctx.shadowBlur = pass === 0 ? 22 : 8;
          for (let i = 1; i < s.trail.length; i++) {
            const age = (now - s.trail[i].t) / 160;
            ctx.lineWidth = (pass === 0 ? 26 : 11) * Math.max(0.08, 1 - age);
            ctx.beginPath(); ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y);
            ctx.lineTo(s.trail[i].x, s.trail[i].y); ctx.stroke();
          }
          ctx.restore();
        }
      }
      ctx.textAlign = "center";
      for (const t of s.texts) {
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - t.t / 0.85);
        ctx.font = `900 ${t.size}px 'Baloo 2','Fredoka',system-ui,sans-serif`;
        ctx.lineWidth = 7; ctx.strokeStyle = "rgba(7,40,55,0.85)";
        ctx.strokeText(t.text, t.x, t.y); ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
      }
      if (s.comboText.text && s.comboText.t < 1.3) {
        const pop = s.comboText.t < 0.15 ? 0.7 + (s.comboText.t / 0.15) * 0.3 : 1;
        ctx.save(); ctx.translate(360, 300); ctx.scale(pop, pop);
        ctx.globalAlpha = s.comboText.t > 0.95 ? Math.max(0, 1 - (s.comboText.t - 0.95) / 0.35) : 1;
        ctx.font = "900 58px 'Baloo 2','Fredoka',system-ui,sans-serif";
        ctx.lineWidth = 10; ctx.strokeStyle = "rgba(90,30,140,0.9)";
        ctx.strokeText(s.comboText.text, 0, 0); ctx.fillStyle = "#FFC93C"; ctx.fillText(s.comboText.text, 0, 0);
        ctx.restore();
      }
      if (s.flash > 0) { ctx.fillStyle = `rgba(255,60,60,${0.35 * (s.flash / 0.25)})`; ctx.fillRect(0, 0, W, H); }
    };
    raf = requestAnimationFrame(frame);
    const onVis = () => { if (document.hidden && screenRef.current === "play") pauseGame(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pauseGame() {
    if (screenRef.current !== "play") return;
    g.current.pointer = null; g.current.trail = [];
    setScr("pause"); sfx.pop();
  }
  function resumeGame() {
    setScr("ready"); sfx.pop();
    window.setTimeout(() => { if (screenRef.current === "ready") setScr("play"); }, 700);
  }
  function toStage(e: React.PointerEvent) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * W, y: ((e.clientY - rect.top) / rect.height) * H };
  }
  const maxBest = Math.max(bests.easy, bests.classic, bests.turbo);
  const cfg = MODES[mode];

  return (
    <main className="fs">
      <style>{`
        body:has(.fs) footer,body:has(.fs) .bottom{display:none!important}
        .fs{min-height:calc(100dvh - 70px);display:flex;align-items:center;justify-content:center;
          background:linear-gradient(180deg,#052A38,#073B4C 55%,#0E5A6D);padding:6px;
          font-family:'Baloo 2','Fredoka',ui-rounded,system-ui,sans-serif;color:#fff;
          user-select:none;-webkit-user-select:none;overflow:hidden}
        .fs-stage{position:relative;width:min(480px,96vw,calc((100dvh - 152px)*0.5625));aspect-ratio:9/16;
          border-radius:22px;overflow:hidden;box-shadow:0 24px 60px #000a,0 0 0 3px #ffffff2a;touch-action:none;background:#073B4C}
        .fs-stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
        .fs-ui{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;padding:4.5% 6%;
          animation:fsfade .25s ease}
        @keyframes fsfade{from{opacity:0;transform:scale(.985)}to{opacity:1;transform:scale(1)}}
        .fs-word{font-weight:800;letter-spacing:2px;opacity:.92;font-size:clamp(13px,3.4vw,17px);text-shadow:0 2px 8px #0009}
        .fs-word b{color:#A3E635}
        .fs-logo{width:88%;margin-top:1%;filter:drop-shadow(0 12px 22px #0008)}
        .fs-tag{font-size:clamp(17px,4.6vw,23px);font-weight:800;color:#FFF3D6;text-shadow:0 3px 10px #000a;margin-top:-2%}
        .fs-hero{display:flex;align-items:flex-end;justify-content:center;margin-top:2%;height:21%}
        .fs-hero img{height:100%;filter:drop-shadow(0 14px 16px #0007);animation:fsbob 2.4s ease-in-out infinite}
        .fs-hero img:nth-child(2){height:82%;animation-delay:.4s;margin:0 -4%}
        .fs-hero img:nth-child(3){height:70%;animation-delay:.8s}
        @keyframes fsbob{0%,100%{transform:translateY(0)}50%{transform:translateY(-9px)}}
        .fs-bestcard{background:#ffffff1f;border:2px solid #ffffff59;border-radius:18px;padding:8px 34px;text-align:center;
          backdrop-filter:blur(4px);margin-top:2%}
        .fs-bestcard span{display:block;font-size:12px;letter-spacing:3px;color:#FFF3D6;font-weight:800}
        .fs-bestcard b{font-size:clamp(24px,6vw,32px);line-height:1.05}
        .fs-btn{border:0;cursor:pointer;color:#fff;font-family:inherit;font-weight:900;border-radius:999px;
          width:82%;padding:15px;font-size:clamp(21px,5.6vw,28px);letter-spacing:1px;
          background:linear-gradient(180deg,#FF8A3D,#FF6B35);box-shadow:0 7px 0 #D94F1E,0 16px 28px #0007;
          text-shadow:0 2px 3px #0006;transition:transform .08s}
        .fs-btn:active{transform:translateY(4px) scale(.98);box-shadow:0 3px 0 #D94F1E,0 8px 16px #0007}
        .fs-btn.blue{background:linear-gradient(180deg,#1B7FB8,#0E5A6D);box-shadow:0 6px 0 #08404F,0 14px 24px #0006;
          font-size:clamp(17px,4.6vw,22px);padding:12px}
        .fs-btn.blue:active{box-shadow:0 2px 0 #08404F}
        .fs-btn.slate{background:linear-gradient(180deg,#5A6B72,#42525A);box-shadow:0 6px 0 #2E3B42,0 14px 24px #0006;
          font-size:clamp(17px,4.6vw,22px);padding:12px}
        .fs-spacer{flex:1}
        .fs-corner{position:absolute;top:3%;width:52px;height:52px;border-radius:50%;border:0;cursor:pointer;z-index:6;
          background:#ffffff2b;color:#fff;font-size:23px;display:flex;align-items:center;justify-content:center;
          text-decoration:none;backdrop-filter:blur(4px);box-shadow:0 6px 16px #0006}
        .fs-title{font-size:clamp(24px,6.4vw,32px);font-weight:900;text-shadow:0 4px 0 #0005,0 8px 22px #0008;margin:2% 0 0;text-align:center}
        .fs-sub{color:#FFF3D6;font-weight:700;font-size:clamp(15px,4vw,19px);text-shadow:0 2px 8px #0009}
        .fs-card{width:100%;background:#FFF8EC;color:#14323F;border:0;border-radius:22px;cursor:pointer;font-family:inherit;
          display:flex;align-items:center;gap:14px;padding:10px 14px 10px 20px;margin-top:10px;text-align:left;position:relative;
          box-shadow:0 14px 30px #0007;transition:transform .08s}
        .fs-card:active{transform:scale(.98)}
        .fs-card .stripe{position:absolute;left:0;top:0;bottom:0;width:11px;border-radius:22px 0 0 22px}
        .fs-card .ic{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none}
        .fs-card .ic img{width:88%;height:88%;object-fit:contain;filter:drop-shadow(0 5px 6px #0005)}
        .fs-card h3{margin:0;font-size:clamp(18px,4.8vw,22px);color:#073B4C;letter-spacing:1px}
        .fs-card p{margin:0;font-weight:700;opacity:.8;font-size:clamp(12.5px,3.4vw,15px)}
        .fs-card .row{display:flex;align-items:center;gap:3px;margin-top:4px}
        .fs-card .row img{width:13px;height:12px}
        .fs-card .best{margin-left:auto;font-weight:900}
        .fs-card .chev{font-size:32px;color:#7d99a3;font-weight:900}
        .fs-back{align-self:flex-start;background:#ffffff2b;color:#fff;border:0;border-radius:999px;padding:10px 22px;
          font-family:inherit;font-weight:900;font-size:16px;cursor:pointer;backdrop-filter:blur(4px)}
        .fs-dim{position:absolute;inset:0;background:rgba(0,0,0,.55);backdrop-filter:blur(5px);z-index:5;
          display:flex;align-items:center;justify-content:center;padding:6%;animation:fsfade .2s ease}
        .fs-panel{background:#FFF8EC;color:#14323F;border-radius:26px;width:100%;padding:22px 20px;text-align:center;
          box-shadow:0 24px 50px #0009;max-height:94%;overflow:auto}
        .fs-panel h2{margin:0 0 4px;color:#073B4C;font-size:clamp(26px,7vw,34px);letter-spacing:1px}
        .fs-panel .fs-btn{width:100%;margin-top:12px}
        .fs-howrow{display:flex;align-items:center;gap:14px;text-align:left;margin:14px 0;font-weight:700;font-size:clamp(15px,4vw,18px)}
        .fs-howrow img{width:62px;height:62px;object-fit:contain;flex:none;filter:drop-shadow(0 5px 6px #0004)}
        .fs-hud{position:absolute;inset:0;pointer-events:none;z-index:4;
          background:linear-gradient(180deg,rgba(4,32,44,.55),transparent 17%)}
        .fs-score{position:absolute;top:2.2%;left:5%}
        .fs-score span{display:block;font-size:11px;letter-spacing:3px;color:#FFF3D6;font-weight:800}
        .fs-score b{font-size:clamp(28px,7.6vw,38px);line-height:1;text-shadow:0 3px 10px #000a;font-variant-numeric:tabular-nums}
        .fs-hearts{position:absolute;top:11.5%;left:5%;display:flex;align-items:center;gap:3px}
        .fs-hearts img{width:clamp(15px,4vw,19px);height:auto;filter:drop-shadow(0 3px 5px #0007)}
        .fs-hearts b{margin-left:5px;font-size:18px;text-shadow:0 2px 6px #000a}
        .fs-bestpill{position:absolute;top:2.6%;left:50%;transform:translateX(-50%);background:#ffffff24;border-radius:999px;
          padding:6px 18px;font-weight:900;letter-spacing:1px;font-size:clamp(13px,3.6vw,16px);color:#FFF3D6;backdrop-filter:blur(3px)}
        .fs-mult{position:absolute;top:9.5%;left:50%;transform:translateX(-50%);background:#FFC93C;color:#14323F;
          border-radius:999px;padding:3px 18px;font-weight:900;font-size:19px;box-shadow:0 6px 16px #0006;animation:fspop .25s ease}
        @keyframes fspop{0%{transform:translateX(-50%) scale(1.35)}100%{transform:translateX(-50%) scale(1)}}
        .fs-pausebtn{position:absolute;top:2.2%;right:5%;width:52px;height:52px;border-radius:50%;border:0;cursor:pointer;
          background:#ffffff2e;color:#fff;font-size:19px;font-weight:900;pointer-events:auto;backdrop-filter:blur(3px);
          box-shadow:0 6px 16px #0006}
        .fs-modepill{position:absolute;bottom:2.4%;left:5%;background:#ffffff1f;border-radius:999px;padding:4px 16px;
          font-weight:800;letter-spacing:2px;font-size:13px;color:#FFF3D6;opacity:.85}
        .fs-count{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:5;pointer-events:none}
        .fs-count .mname{color:#FFC93C;font-weight:900;letter-spacing:5px;font-size:clamp(20px,5.4vw,27px);text-shadow:0 3px 12px #000a}
        .fs-count .ready{font-weight:800;font-size:clamp(20px,5.4vw,27px);text-shadow:0 3px 12px #000a}
        .fs-count .num{font-size:clamp(110px,32vw,160px);font-weight:900;line-height:1.05;color:#fff;
          text-shadow:0 6px 0 #E0A81E,0 18px 40px #000a;animation:fscount .6s ease}
        .fs-count .num.go{color:#2FBF71;font-size:clamp(84px,24vw,120px)}
        @keyframes fscount{0%{transform:scale(1.35);opacity:0}45%{transform:scale(1);opacity:1}100%{transform:scale(1)}}
        .fs-over{position:absolute;inset:0;background:rgba(0,0,0,.45);z-index:5;display:flex;flex-direction:column;
          align-items:center;justify-content:center;text-align:center;cursor:pointer;animation:fsfade .3s ease}
        .fs-over h2{font-size:clamp(44px,12vw,62px);margin:0;font-weight:900;color:#fff;
          text-shadow:0 5px 0 #FF4757,0 16px 36px #000b;animation:fscount .5s ease}
        .fs-over p{color:#FFF3D6;font-weight:800;font-size:clamp(16px,4.4vw,20px)}
        .fs-over .lbl{letter-spacing:3px;font-size:13px;color:#FFF3D6;font-weight:800}
        .fs-over .val{font-size:clamp(44px,12vw,60px);color:#FFC93C;font-weight:900;line-height:1}
        .fs-stats{margin:12px 4px 2px;border-top:2px solid #E4DCC8;padding-top:8px}
        .fs-stats div{display:flex;justify-content:space-between;font-weight:800;font-size:clamp(16px,4.4vw,19px);padding:5px 2px}
        .fs-newbest{display:inline-block;background:#FFC93C;color:#14323F;font-weight:900;border-radius:999px;
          padding:6px 22px;margin:6px 0;animation:fsbob 1.2s ease-in-out infinite}
        .fs-stars{display:flex;justify-content:center;gap:6px}
        .fs-stars img{width:38px;height:36px;filter:drop-shadow(0 5px 7px #0005)}
        .fs-soundrow{display:flex;align-items:center;justify-content:space-between;width:100%;margin-top:14px;
          background:#073B4C14;border:0;border-radius:16px;padding:13px 18px;font-family:inherit;font-weight:900;
          font-size:17px;color:#14323F;cursor:pointer}
        .fs-toggle{width:56px;height:30px;border-radius:999px;background:#b9c6cb;position:relative;flex:none;transition:background .15s}
        .fs-toggle i{position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;
          box-shadow:0 2px 6px #0005;transition:left .15s}
        .fs-toggle.on{background:#2FBF71}.fs-toggle.on i{left:29px}
        .fs-twobtns{display:flex;gap:12px;width:100%}
        .fs-twobtns .fs-btn{flex:1;white-space:nowrap;font-size:clamp(15px,4.2vw,20px)}
        .fs-panel h2{text-align:center}
        @media (max-width:640px){
          body:has(.fs) header,body:has(.fs) nav{display:none!important}
          .fs{position:fixed;inset:0;z-index:999;min-height:100dvh;padding:0}
          .fs-stage{width:100vw;height:100dvh;aspect-ratio:auto;border-radius:0;box-shadow:none}
        }
      `}</style>
      <div className="fs-stage"
        onPointerDown={(e) => {
          ensureAudio(); if (soundRef.current) startMusic();
          if (screenRef.current === "over" && performance.now() - g.current.overAt > 400) { showResults(); return; }
          if (screenRef.current !== "play" || g.current.pointer) return;
          const p = toStage(e);
          g.current.pointer = { id: e.pointerId, x: p.x, y: p.y, t: performance.now(), dead: false };
          g.current.trail.push({ x: p.x, y: p.y, t: performance.now() });
        }}
        onPointerMove={(e) => {
          if (g.current.pointer?.id !== e.pointerId) return;
          const p = toStage(e); bladeMove(p.x, p.y);
        }}
        onPointerUp={(e) => {
          if (g.current.pointer?.id !== e.pointerId) return;
          g.current.pointer = null; endCombo();
        }}
        onPointerCancel={() => { g.current.pointer = null; endCombo(); }}>
        <canvas ref={canvasRef} aria-label="Fruit Slice game" />

        {(screen === "play" || screen === "count" || screen === "pause" || screen === "ready" || screen === "over") && (
          <div className="fs-hud" style={screen === "count" ? { opacity: 0.6 } : undefined}>
            <div className="fs-score"><span>SCORE</span><b>{score.toLocaleString("en-IN")}</b></div>
            <div className="fs-bestpill">BEST {Math.max(bests[mode], score).toLocaleString("en-IN")}</div>
            {mult > 1 && <div className="fs-mult" key={mult}>🔥 ×{mult}</div>}
            <div className="fs-hearts">
              {Array.from({ length: cfg.hearts }, (_, i) => (
                <img key={i} src={`/fruit/${i < hearts ? "heart" : "heart-grey"}.webp`} alt="" />
              ))}
              <b>×{hearts}</b>
            </div>
            {screen === "play" && (
              <button className="fs-pausebtn" aria-label="Pause"
                onPointerDown={(e) => e.stopPropagation()} onClick={pauseGame}>❚❚</button>
            )}
            <div className="fs-modepill">{cfg.name}</div>
          </div>
        )}

        {screen === "count" && (
          <div className="fs-count">
            <div className="mname">{cfg.name}</div>
            <div className="ready">Get Ready!</div>
            <div className={"num" + (count === 0 ? " go" : "")} key={count}>{count === 0 ? "GO!" : count}</div>
          </div>
        )}
        {screen === "ready" && (
          <div className="fs-count"><div className="num" style={{ fontSize: 64 }}>READY</div></div>
        )}

        {screen === "menu" && (
          <div className="fs-ui">
            <Link href="/" className="fs-corner" style={{ left: "4%" }} aria-label="PlayRidge home">⌂</Link>
            <button className="fs-corner" style={{ right: "4%" }} aria-label="Sound on or off" onClick={toggleSound}>
              {soundOn ? "🔔" : "🔕"}
            </button>
            <div className="fs-word">Play<b>Ridge</b></div>
            <img className="fs-logo" src="/fruit/logo.webp" alt="Fruit Slice" />
            <div className="fs-tag">Swipe. Slice. Smile!</div>
            <div className="fs-hero">
              <img src="/fruit/watermelon-half.webp" alt="" />
              <img src="/fruit/orange-half.webp" alt="" />
              <img src="/fruit/strawberry.webp" alt="" />
            </div>
            <div className="fs-bestcard"><span>BEST SCORE</span><b>{maxBest.toLocaleString("en-IN")}</b></div>
            <div className="fs-spacer" />
            <button className="fs-btn" onClick={() => { ensureAudio(); startMusic(); sfx.pop(); setScr("mode"); }}>▶ PLAY</button>
            <button className="fs-btn blue" style={{ marginTop: 13 }} onClick={() => { sfx.pop(); setScr("how"); }}>HOW TO PLAY</button>
            <div style={{ height: "2%" }} />
          </div>
        )}

        {screen === "how" && (
          <div className="fs-dim" onClick={() => setScr("menu")}>
            <div className="fs-panel" onClick={(e) => e.stopPropagation()}>
              <h2>How to Play</h2>
              <div className="fs-howrow"><img src="/fruit/orange-half.webp" alt="" /><span>Swipe your finger to slice the fruit.</span></div>
              <div className="fs-howrow"><img src="/fruit/bomb.webp" alt="" /><span>Don&apos;t slice the bomb! It takes 1 heart.</span></div>
              <div className="fs-howrow"><img src="/fruit/heart-grey.webp" alt="" /><span>Don&apos;t let fruit fall. You lose 1 heart.</span></div>
              <div className="fs-howrow"><img src="/fruit/golden.webp" alt="" /><span>Slice a Golden Apple to win a heart back!</span></div>
              <button className="fs-btn" onClick={() => { sfx.pop(); setScr("menu"); }}>GOT IT!</button>
            </div>
          </div>
        )}

        {screen === "mode" && (
          <div className="fs-ui">
            <button className="fs-back" onClick={() => { sfx.pop(); setScr("menu"); }}>← BACK</button>
            <div className="fs-title">Choose Your Speed</div>
            <div className="fs-sub">Tap a card to start</div>
            {(Object.keys(MODES) as Mode[]).map((m) => (
              <button key={m} className="fs-card" aria-label={`${MODES[m].name} ${MODES[m].desc} ${MODES[m].hearts} hearts`}
                onClick={() => startRun(m)}>
                <span className="stripe" style={{ background: MODES[m].color }} />
                <span className="ic" style={{ background: MODES[m].color + "33" }}>
                  <img src={`/fruit/${MODES[m].icon}.webp`} alt="" />
                </span>
                <span style={{ flex: 1 }}>
                  <h3>{MODES[m].name}</h3>
                  <p>{MODES[m].desc}</p>
                  <span className="row">
                    {Array.from({ length: MODES[m].hearts }, (_, i) => <img key={i} src="/fruit/heart.webp" alt="" />)}
                    <span className="best">Best: {bests[m].toLocaleString("en-IN")}</span>
                  </span>
                </span>
                <span className="chev">›</span>
              </button>
            ))}
            <div className="fs-spacer" />
            <div className="fs-sub" style={{ opacity: 0.9 }}>Easy is best for first-time players.</div>
            <div style={{ height: "2%" }} />
          </div>
        )}

        {screen === "pause" && (
          <div className="fs-dim">
            <div className="fs-panel">
              <h2>PAUSED</h2>
              <div style={{ fontWeight: 800, fontSize: 19 }}>Score: {score.toLocaleString("en-IN")}</div>
              <button className="fs-btn" onClick={resumeGame}>RESUME</button>
              <button className="fs-btn blue" onClick={() => startRun(mode)}>RESTART</button>
              <button className="fs-btn blue" onClick={() => { sfx.pop(); setScr("mode"); }}>CHANGE MODE</button>
              <button className="fs-btn slate" onClick={() => { sfx.pop(); setScr("menu"); }}>HOME</button>
              <button className="fs-soundrow" onClick={toggleSound}>
                <span>{soundOn ? "🔔" : "🔕"} SOUND: {soundOn ? "ON" : "OFF"}</span>
                <span className={"fs-toggle" + (soundOn ? " on" : "")}><i /></span>
              </button>
            </div>
          </div>
        )}

        {screen === "over" && (
          <div className="fs-over">
            <h2>GAME OVER</h2>
            <p>{overReason}</p>
            <div className="lbl">YOUR SCORE</div>
            <div className="val">{result.score.toLocaleString("en-IN")}</div>
          </div>
        )}

        {screen === "results" && (
          <div className="fs-ui">
            <div className="fs-panel" style={{ marginTop: "3%" }}>
              <div className="fs-stars">
                <img src="/fruit/star.webp" alt="" /><img src="/fruit/trophy.webp" alt="" /><img src="/fruit/star.webp" alt="" />
              </div>
              <h2>{result.score === 0 ? "Good Try!" : "Well Played!"}</h2>
              {result.newBest && <div className="fs-newbest">★ NEW BEST! ★</div>}
              <div style={{ letterSpacing: 3, fontSize: 13, fontWeight: 800, color: "#5A7A85" }}>YOUR SCORE</div>
              <div style={{ fontSize: 56, fontWeight: 900, color: "#073B4C", lineHeight: 1.05 }}>
                {shownScore.toLocaleString("en-IN")}
              </div>
              <div style={{ fontWeight: 800 }}>BEST SCORE&nbsp;&nbsp;{result.best.toLocaleString("en-IN")}</div>
              <div className="fs-stats">
                <div><span>Fruit Sliced</span><span>{result.sliced}</span></div>
                <div><span>Best Combo</span><span>{result.bestCombo >= 3 ? `×${result.bestCombo}` : "—"}</span></div>
                <div><span>Accuracy</span><span>{result.accuracy < 0 ? "—" : `${result.accuracy}%`}</span></div>
                <div><span>Mode</span><span>{result.mode[0].toUpperCase() + result.mode.slice(1)}</span></div>
              </div>
            </div>
            <div className="fs-spacer" />
            <button className="fs-btn" onClick={() => startRun(result.mode)}>▶ PLAY AGAIN</button>
            <div className="fs-twobtns" style={{ marginTop: 13 }}>
              <button className="fs-btn blue" onClick={() => { sfx.pop(); setScr("mode"); }}>CHANGE MODE</button>
              <button className="fs-btn blue" onClick={() => { sfx.pop(); setScr("menu"); }}>HOME</button>
            </div>
            <div style={{ height: "2%" }} />
          </div>
        )}
      </div>
    </main>
  );
}
