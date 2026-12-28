"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  Play, Users, Volume2, VolumeX, Home, Trophy, Rocket,
  Bomb, Shield, Zap, Heart, Copy, RotateCcw, Crown, Timer, ArrowBigUp, Magnet, LogOut, Swords, Gauge,
  Coins, Gem, Settings, Waves, ShoppingBag, Wrench, ChevronLeft, ChevronRight, Lock, Star, X, Check, Snowflake, Globe, MessageCircle, Gift, Ban, ShieldCheck, UserPlus, Newspaper, Video, UsersRound, Mail, Apple, Gamepad2, LogIn, PartyPopper, Disc3, Sparkles, Info, CircleHelp, Palette, Send, Music2, Flame, Bot, Rabbit, Cat, Wind,
} from "lucide-react";
import { silence } from "@/lib/sound";
import {
  clamp, dist2, angDiff, normalizeRoomCode, brokerFromCode as brokerIdxFromCode,
  sanitizeName, sanitizeChar, sanitizeMembers, sanitizeRoster, assignCharacters,
  sanitizeInput, sanitizeKartRow, migrationRank, shouldMigrate, interpAlpha,
  interpPos, pingQuality, streakToast, sanitizeEvents, sanitizeBoardRows,
  sanitizeChat, acceptHostChange, nextEpoch, isCurrentEpoch, isNewerEpoch, parseEpoch,
  RateLimiter, rateKindFor,
} from "./lib";
import { buildRacer } from "./racers";
import KartHome from "./KartHome";
import { buildGiftBox as buildApprovedGiftBox } from "./giftbox";
import {
  WEAPON_HUD_CSS, animateWeaponMount, buildProjectile, buildShockwaveBlast,
  buildWeaponMount, type BuiltProjectile, type BuiltShockwave, type BuiltWeaponMount,
} from "./weapons-visual";
import {
  CAMERA_CLOSE, GIFT_HOLDER_Y, PEDAL_CLEAN_CSS, buildGroundPlane,
  buildMapProps, buildPerimeterKerb, buildRoadStrip, buildTunnelDressing, buildWallRun,
  defaultPerimeterProps, groundTexture, wallPanelMaterial, wallPanelTexture,
} from "./map-visuals";
import {
  PHYS, addKnockback, bounceVelocity, crestLaunch, decayKnockback,
  explosionImpulse, jumpTimers, jumpVelocity, kartKartCollision, kartTilt,
  landingSpeedKeep, moveKartSubsteps, resolveCircleAabb, stepDrive, stepVertical,
  surfaceFor, turnRate as physTurnRate, updateDrift,
} from "./physics";

/* Kart Smash Ridge — PlayRidge 3D arena kart battle (original).
   Sim: 2D physics on XZ plane. Render: Three.js low-poly.
   Online: public MQTT broker over WSS, host-authoritative (same pattern as Ludo Ridge). */

const WORLD = 3200, HALF = WORLD / 2, WALL = 54;
const RACE_TIME = 180, TOTAL = 6;
type MatchLength = 90 | 180;
const WIN_KILLS = 8; /* first to 8 KOs finishes the match early */
const AFK_MS = 20000; /* online: 20s no input -> bot drives until the player moves again */
const NAVY = "#0B1026", LIME = "#A3E635", VIOLET = "#7C3AED", GOLD = "#F5B921";
/* Approved character lineup (demo2): 6 distinct small drivers + karts.
   paint = kart body, accent = trim / wheel ring / UI plate. */
const CHARACTERS = [
  { name: "NOVA", kart: "Royal GT", paint: "#7C3AED", accent: "#F5B921" },
  { name: "BLAZE", kart: "Inferno GT", paint: "#1C0E12", accent: "#FF6A00" },
  { name: "PIXEL", kart: "Cyber X1", paint: "#E8F4FF", accent: "#00D5FF" },
  { name: "DASH", kart: "Velocity R", paint: "#FFC400", accent: "#111827" },
  { name: "TURBO", kart: "Blossom S", paint: "#FF7EB6", accent: "#FFD1E8" },
  { name: "VORTEX", kart: "Phantom V8", paint: "#123524", accent: "#39FF6A" },
] as const;
const KART_COLORS = CHARACTERS.map((c) => c.paint);
const SKINS = CHARACTERS.map((c) => ({ name: `${c.name} · ${c.kart}`, color: c.paint, img: "" }));
const SKIN_PRICES = [0, 150, 200, 250, 300, 400];
const GARAGE_TABS = ["Karts", "Wheels", "Weapons"] as const;
const WEAPON_IMG: Record<string, string> = { rocket: "/kart/weapon-rocket.png", mine: "/kart/weapon-bomb.png", mg: "/kart/weapon-mg.png", dhol: "/kart/weapon-mine.png", shield: "/kart/weapon-shield.png", star: "/kart/weapon-star.png" };
const WHEELS = [
  { name: "Classic", color: "#ffffff", price: 0 }, { name: "Gold", color: "#FFC400", price: 120 },
  { name: "Neon", color: "#00E5FF", price: 200 }, { name: "Candy", color: "#FF4D8D", price: 300 },
];
const BOT_NAMES = CHARACTERS.map((c) => c.name); /* exact list name: sir ke upar = leaderboard = garage */
type Difficulty = "Easy" | "Medium" | "Hard" | "Extreme";
const DIFF: Record<Difficulty, { speed: number; aimErr: number; fireGap: number; react: number; dmg: number }> = {
  Easy: { speed: 0.78, aimErr: 0.38, fireGap: 2.1, react: 0.42, dmg: 0.55 },
  Medium: { speed: 0.88, aimErr: 0.24, fireGap: 1.5, react: 0.3, dmg: 0.72 },
  Hard: { speed: 1.02, aimErr: 0.07, fireGap: 0.8, react: 0.14, dmg: 1.0 },
  Extreme: { speed: 1.10, aimErr: 0.03, fireGap: 0.55, react: 0.09, dmg: 1.15 },
};
type Weapon = "none" | "rocket" | "mine" | "mg" | "dhol";
type PickupKind = "rocket" | "mine" | "mg" | "dhol" | "shield" | "boost" | "magnet" | "repair" | "surprise";
const PICK_COLOR: Record<PickupKind, string> = {
  rocket: "#FF5A3C", mine: "#F5B921", mg: "#FF4D8D", dhol: "#FB923C", shield: "#FDE047",
  boost: "#A3E635", magnet: "#C084FC", repair: "#34D399", surprise: "#FFD700",
};
const PICK_LABEL: Record<PickupKind, string> = {
  rocket: "Seeker Rocket", mine: "Lob Bomb", mg: "Rapid Blaster", dhol: "Shockwave Ring",
  shield: "Energy Shield", boost: "Turbo Boost", magnet: "Loot Magnet",
  repair: "Repair Kit", surprise: "Mystery Box",
};
const WEAPON_CODE: Record<Weapon, number> = { none: 0, rocket: 1, mine: 2, mg: 3, dhol: 4 };
const CODE_WEAPON: Weapon[] = ["none", "rocket", "mine", "mg", "dhol"];
const PICK_CODE: Record<PickupKind, number> = { rocket: 0, mine: 1, mg: 2, shield: 3, boost: 4, magnet: 5, repair: 6, dhol: 7, surprise: 8 };
const CODE_PICK: PickupKind[] = ["rocket", "mine", "mg", "shield", "boost", "magnet", "repair", "dhol", "surprise"];
const EMOTE_COUNT = 6; /* emotes are drawn vector shapes, never emoji/glyphs */
const CHAR_ICONS = [Crown, Flame, Bot, Rabbit, Cat, Wind] as const;

type Input = { mx: number; my: number; fire: boolean; drift: boolean; jump: boolean; horn: boolean; steer: number; gas: boolean; brake: boolean; swap: boolean };
const blankInput = (): Input => ({ mx: 0, my: 0, fire: false, drift: false, jump: false, horn: false, steer: 0, gas: false, brake: false, swap: false });
type Personality = "aggressive" | "hunter" | "camper" | "coward" | "human";
type Kart = {
  idx: number; id: string; name: string; color: string; bot: boolean; personality: Personality;
  x: number; z: number; y: number; vy: number; vx: number; vz: number; angle: number; steer: number; lvl: number; grounded: boolean;
  hp: number; alive: boolean; respawnT: number; kills: number; deaths: number; dmgDealt: number;
  weapon: Weapon; ammo: number; reserve: Weapon; reserveAmmo: number; swapHeld: boolean; shieldT: number; boostT: number; magnetT: number; octoT: number; beastT: number;
  fireCd: number; ramCd: number; hornCd: number; emote: number; emoteT: number;
  driftT: number; driftCharge: number; streak: number; streakT: number;
  input: Input; aiT: number; aiMx: number; aiMy: number; aiFire: boolean; aiDrift: boolean;
  strafe: number; stuckT: number; jumpHeld: boolean; portalCd: number; lastX: number; lastZ: number; wheelSpin: number;
  smMx: number; smMy: number; smSteer: number; smThrottle: number; smGas: number; driftBlend: number; unstuckT: number;
  kbx: number; kbz: number; coyote: number; jumpBuffer: number; prevGroundY: number; lootBag: PickupKind[]; lootCount: number; lootTier: number;
};
type Proj = { x: number; z: number; y: number; vx: number; vz: number; vy: number; kind: "bullet" | "rocket" | "mine"; owner: number; life: number; angle: number; dmg: number };
type Pickup = { x: number; z: number; y: number; lvl: number; hx: number; hz: number; hlvl: number; kind: PickupKind; active: boolean; respawnT: number };
type Ev = { k: string; x?: number; z?: number; r?: number; a?: number; b?: number; text?: string; color?: string };
type Member = { id: string; name: string; char?: number };
type RosterEntry = { id: string; name: string; bot: boolean; char?: number };
type ViewKart = {
  idx: number; name: string; color: string; x: number; z: number; y: number; angle: number;
  hp: number; alive: boolean; kills: number; deaths: number; dmg: number; weapon: Weapon; ammo: number; reserve: Weapon; reserveAmmo: number; lvl: number;
  shield: boolean; boost: boolean; magnet: boolean; drift: boolean; emote: number; speed: number; steer: number; octo: boolean; beast: boolean;
  vy: number; lateral: number; grounded: boolean;
};

/* v38: har red ? box ek GIFT hai — loot random milta hai (missile/bomb/blaster/...).
   kind sirf visual/code ke liye hai, asli loot applyPickup mein random hota hai. */
/* ===== Level5+ : 3 BIG original multi-level maps (own design) =====
   Har map: open ground maidan (y=0) + bypass flyover deck (y=+150, wide
   340 roads, rails, drop-gap shortcut) + underground tunnel road (y=-135,
   360 wide, roof fades when the local player is inside). Ramps 520 long
   (~16deg flyover / ~15deg tunnel) — har area reachable, koi dead end nahi:
   deck loop/cross/S hai, tunnel straight/L/U hai, dono ke 2+ entry/exit.
   Height model: kart carries lvl 0 ground / 1 flyover / 2 tunnel; overlapping
   footprints (deck over ground, tunnel under ground) resolve by lvl hint,
   ramps interpolate y along their axis. Walls carry a level tag:
   0 ground, 1 deck, 2 tunnel, 3 ground+deck (flyover-ramp sides),
   4 ground+tunnel (tunnel-ramp sides) — opposite level kabhi block nahi. */
type MapId = "snow" | "desert" | "candy";
type Lvl = 0 | 1 | 2;
const DECK_Y = 150, TUN_Y = -135;
const lvlY = (l: number) => (l === 1 ? DECK_Y : l === 2 ? TUN_Y : 0);
type Seg = { k: "deck" | "framp" | "tunnel" | "tramp"; x: number; z: number; w: number; d: number; ax: "x" | "z"; y0: number; y1: number };
type MapWall = { x: number; z: number; w: number; d: number; l: number };
type MapDef = {
  name: string; segs: Seg[]; walls: MapWall[]; blocks: MapWall[];
  picks: { x: number; z: number; l: Lvl; kind: PickupKind }[];
  spawns: [number, number][]; nodes: { x: number; z: number; l: Lvl }[]; edges: [number, number][];
  pal: { deck: string; deckTop: string; rail: string; ramp: string; tunnel: string; tunWall: string; roof: string; block: string; accent: string; pillar: string };
};
const SG = (k: Seg["k"], x: number, z: number, w: number, d: number, ax: "x" | "z", y0: number, y1: number): Seg => ({ k, x, z, w, d, ax, y0, y1 });
const DK = (x: number, z: number, w: number, d: number) => SG("deck", x, z, w, d, w >= d ? "x" : "z", DECK_Y, DECK_Y);
const TN = (x: number, z: number, w: number, d: number) => SG("tunnel", x, z, w, d, w >= d ? "x" : "z", TUN_Y, TUN_Y);
const Wl = (x: number, z: number, w: number, d: number, l: number): MapWall => ({ x, z, w, d, l });
/* rail/wall along a line: horizontal (constant z, x from a..b) or vertical */
const RH = (a: number, b: number, z: number, l: number) => Wl((a + b) / 2, z, Math.abs(b - a), 26, l);
const RV = (x: number, a: number, b: number, l: number) => Wl(x, (a + b) / 2, 26, Math.abs(b - a), l);
const PK = (x: number, z: number, l: Lvl, kind: PickupKind) => ({ x, z, l, kind });
const ND = (x: number, z: number, l: Lvl) => ({ x, z, l });

const MAPS: Record<MapId, MapDef> = {
  snow: { /* Frost Ring: flyover LOOP around the maidan + straight E-W tunnel */
    name: "Frost Ring",
    segs: [
      DK(0, -950, 1800, 340), DK(0, 950, 1800, 340), DK(-900, 0, 340, 1900), DK(900, 0, 340, 1900),
      SG("framp", -900, 1210, 340, 520, "z", DECK_Y, 0), SG("framp", 900, -1210, 340, 520, "z", 0, DECK_Y),
      TN(0, 0, 1400, 360),
      SG("tramp", -960, 0, 520, 360, "x", 0, TUN_Y), SG("tramp", 960, 0, 520, 360, "x", TUN_Y, 0),
    ],
    walls: [ /* deck rails (inner rails stop at the corner decks; S rail has a drop gap x200..420) */
      RH(-1070, 730, -1120, 1), RH(-730, 730, -780, 1), /* E ramp opening x730..1070 */
      RH(-730, 200, 1120, 1), RH(420, 1070, 1120, 1), RH(-730, 730, 780, 1), /* W ramp opening + drop gap */
      RV(-1070, -950, 950, 1), RV(-730, -780, 780, 1), RV(1070, -950, 950, 1), RV(730, -780, 780, 1),
      RH(-700, 700, -180, 2), RH(-700, 700, 180, 2), /* tunnel side walls */
    ],
    blocks: [
      Wl(-380, -470, 300, 180, 0), Wl(380, 470, 300, 180, 0),
      Wl(-1350, -1350, 260, 260, 0), Wl(1350, 1350, 260, 260, 0), Wl(1350, -1350, 260, 260, 0), Wl(-1350, 1350, 260, 260, 0),
      Wl(-900, 0, 90, 240, 1), Wl(900, 0, 90, 240, 1),
      Wl(-350, 0, 200, 110, 2), Wl(350, 0, 200, 110, 2),
    ],
    picks: [
      PK(-1350, 0, 0, "rocket"), PK(1350, 0, 0, "mine"), PK(-450, 1350, 0, "mg"), PK(-500, 650, 0, "dhol"), PK(500, -650, 0, "shield"),
      PK(-900, -950, 1, "rocket"), PK(900, 950, 1, "mine"), PK(450, -950, 1, "mg"), PK(-450, 950, 1, "boost"), PK(900, -450, 1, "repair"), PK(-900, 450, 1, "magnet"),
      PK(-580, 0, 2, "rocket"), PK(580, 0, 2, "mg"), PK(0, 0, 2, "surprise"),
    ],
    spawns: [[0, -1380], [1380, -450], [1380, 650], [0, 1380], [-1380, 650], [-1380, -450]],
    nodes: [ /* 0-5 ground, 6-11 deck, 12-14 tunnel */
      ND(-900, 1400, 0), ND(900, -1400, 0), ND(-1320, 0, 0), ND(1320, 0, 0), ND(0, -480, 0), ND(0, 480, 0),
      ND(-900, -950, 1), ND(900, -950, 1), ND(900, 950, 1), ND(-900, 950, 1), ND(450, -950, 1), ND(-450, 950, 1),
      ND(-580, 0, 2), ND(0, 0, 2), ND(580, 0, 2),
    ],
    edges: [[0, 5], [0, 3], [1, 4], [1, 2], [2, 4], [2, 5], [3, 4], [3, 5], [4, 5],
      [6, 10], [10, 7], [7, 8], [8, 11], [11, 9], [9, 6],
      [0, 9], [1, 7], [2, 12], [3, 14], [12, 13], [13, 14]],
    pal: { deck: "#5B21B6", deckTop: "#8FB7D9", rail: "#EEF2FF", ramp: "#C7C9F2", tunnel: "#2E2A4A", tunWall: "#4C1D95", roof: "#8E9BB0", block: "#37C978", accent: "#FFC400", pillar: "#F5F7FF" },
  },
  desert: { /* Canyon Cross: flyover CROSS (3 ramps + north drop gap) + L tunnel */
    name: "Canyon Cross",
    segs: [
      DK(0, -350, 1800, 340), DK(350, 0, 340, 1800),
      SG("framp", -1160, -350, 520, 340, "x", 0, DECK_Y), SG("framp", 1160, -350, 520, 340, "x", DECK_Y, 0),
      SG("framp", 350, 1160, 340, 520, "z", DECK_Y, 0),
      TN(-200, 850, 1400, 360), TN(500, 375, 360, 950),
      SG("tramp", -1160, 850, 520, 360, "x", 0, TUN_Y), SG("tramp", 500, -360, 360, 520, "z", 0, TUN_Y),
    ],
    walls: [
      RH(-900, 180, -520, 1), RH(520, 900, -520, 1), RH(-900, 180, -180, 1), RH(520, 900, -180, 1),
      RV(180, -900, -520, 1), RV(180, -180, 900, 1), RV(520, -900, -520, 1), RV(520, -180, 900, 1),
      RH(180, 260, -900, 1), RH(440, 520, -900, 1), /* north end: drop gap x260..440 */
      RH(-900, 320, 670, 2), RH(-900, 680, 1030, 2), RV(320, -100, 670, 2), RV(680, -100, 1030, 2),
    ],
    blocks: [
      Wl(-1000, -1000, 300, 220, 0), Wl(1050, 350, 280, 300, 0), Wl(-1050, 250, 300, 240, 0),
      Wl(1050, -1050, 300, 220, 0), Wl(-350, 1250, 320, 200, 0), Wl(1150, 1150, 260, 260, 0),
      Wl(-450, -350, 240, 100, 1), Wl(350, 450, 100, 240, 1),
      Wl(-450, 850, 220, 110, 2), Wl(500, 350, 110, 220, 2),
    ],
    picks: [
      PK(-1350, -1350, 0, "rocket"), PK(1350, -700, 0, "mine"), PK(-1350, 450, 0, "mg"), PK(0, 1350, 0, "dhol"), PK(1350, 600, 0, "shield"),
      PK(-750, -350, 1, "rocket"), PK(750, -350, 1, "mine"), PK(350, -750, 1, "mg"), PK(350, 750, 1, "boost"),
      PK(-700, 850, 2, "rocket"), PK(100, 850, 2, "repair"), PK(500, 500, 2, "mg"), PK(500, -20, 2, "magnet"),
      PK(350, -350, 1, "surprise"),
    ],
    spawns: [[-1350, -900], [1250, -1250], [1350, 200], [1000, 1350], [-700, 1380], [-1350, 1350]],
    nodes: [ /* 0-6 ground, 7-11 deck, 12-15 tunnel */
      ND(-1350, -350, 0), ND(1350, -350, 0), ND(350, 1350, 0), ND(-1350, 850, 0), ND(500, -720, 0), ND(-700, 150, 0), ND(-700, -950, 0),
      ND(-750, -350, 1), ND(350, -350, 1), ND(750, -350, 1), ND(350, -750, 1), ND(350, 750, 1),
      ND(-750, 850, 2), ND(100, 850, 2), ND(500, 700, 2), ND(500, 100, 2),
    ],
    edges: [[0, 5], [0, 6], [1, 5], [2, 5], [3, 5], [4, 6], [4, 1], [5, 6],
      [7, 8], [8, 9], [8, 10], [8, 11],
      [0, 7], [1, 9], [2, 11], [3, 12], [4, 15], [12, 13], [13, 14], [14, 15]],
    pal: { deck: "#92400E", deckTop: "#E8A85C", rail: "#FDE68A", ramp: "#D97706", tunnel: "#3A2A1A", tunWall: "#78350F", roof: "#C99A5B", block: "#B45309", accent: "#0EA5E9", pillar: "#FDE68A" },
  },
  candy: { /* Sugar S-Curve: S flyover (2 west ramps + drop gap) + U tunnel */
    name: "Sugar S-Curve",
    segs: [
      DK(-200, -950, 1500, 340), DK(550, -300, 340, 1300), DK(0, 350, 1100, 340),
      SG("framp", -1210, -950, 520, 340, "x", 0, DECK_Y), SG("framp", -810, 350, 520, 340, "x", 0, DECK_Y),
      TN(-950, 400, 360, 1000), TN(0, 900, 1900, 360), TN(950, 400, 360, 1000),
      SG("tramp", -950, -360, 360, 520, "z", 0, TUN_Y), SG("tramp", 950, -360, 360, 520, "z", 0, TUN_Y),
    ],
    walls: [
      RH(-950, 720, -1120, 1), RH(-950, 380, -780, 1), RV(720, -950, 350, 1),
      RV(380, -780, 180, 1), RH(-550, 380, 180, 1),
      RH(-550, -100, 520, 1), RH(120, 550, 520, 1), /* south rail drop gap x-100..120 */
      RV(-1130, -100, 720, 2), RV(-770, -100, 720, 2), RV(1130, -100, 720, 2), RV(770, -100, 720, 2),
      RH(-1130, 1130, 1080, 2), RH(-770, 770, 720, 2),
    ],
    blocks: [
      Wl(-250, -350, 320, 220, 0), Wl(0, 620, 300, 160, 0), Wl(-1300, -300, 220, 300, 0),
      Wl(1300, -300, 220, 300, 0), Wl(1150, -950, 300, 260, 0), Wl(-1350, 1350, 240, 240, 0), Wl(1350, 1350, 240, 240, 0),
      Wl(-200, -950, 240, 110, 1), Wl(600, -300, 80, 220, 1), Wl(-100, 350, 240, 100, 1),
      Wl(-950, 400, 110, 220, 2), Wl(0, 900, 240, 110, 2), Wl(950, 400, 110, 220, 2),
    ],
    picks: [
      PK(-1350, -650, 0, "rocket"), PK(1350, -650, 0, "mine"), PK(-450, -500, 0, "mg"), PK(1350, 350, 0, "dhol"), PK(-450, 1350, 0, "shield"),
      PK(-750, -950, 1, "rocket"), PK(150, -950, 1, "mine"), PK(550, -650, 1, "mg"), PK(-350, 350, 1, "boost"),
      PK(-950, 150, 2, "rocket"), PK(-450, 900, 2, "repair"), PK(450, 900, 2, "mg"), PK(950, 150, 2, "magnet"),
      PK(470, -300, 1, "surprise"),
    ],
    spawns: [[-1350, -1250], [1250, -1250], [1350, 650], [0, 1400], [-1350, 650], [-450, -1250]],
    nodes: [ /* 0-6 ground, 7-11 deck, 12-16 tunnel */
      ND(-1400, -950, 0), ND(-1150, 350, 0), ND(-950, -720, 0), ND(950, -720, 0), ND(0, -520, 0), ND(1250, 0, 0), ND(-1250, 0, 0),
      ND(-800, -950, 1), ND(550, -950, 1), ND(550, -300, 1), ND(550, 350, 1), ND(-400, 350, 1),
      ND(-950, 100, 2), ND(-950, 900, 2), ND(0, 900, 2), ND(950, 900, 2), ND(950, 100, 2),
    ],
    edges: [[0, 6], [0, 4], [1, 6], [2, 4], [2, 6], [3, 4], [3, 5], [4, 5], [4, 6],
      [7, 8], [8, 9], [9, 10], [10, 11],
      [0, 7], [1, 11], [2, 12], [3, 16], [12, 13], [13, 14], [14, 15], [15, 16]],
    pal: { deck: "#9D174D", deckTop: "#F9A8D4", rail: "#FFFFFF", ramp: "#EC4899", tunnel: "#3B1030", tunWall: "#831843", roof: "#D8A7BC", block: "#DB2777", accent: "#A3E635", pillar: "#FBCFE8" },
  },
};
/* clamp/dist2/angDiff live in ./lib (pure, unit-tested) */
const fmtTime = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
const inSeg = (s: Seg, x: number, z: number, pad = 0) => Math.abs(x - s.x) <= s.w / 2 + pad && Math.abs(z - s.z) <= s.d / 2 + pad;
function segY(s: Seg, x: number, z: number): number {
  const t = s.ax === "x" ? (x - (s.x - s.w / 2)) / s.w : (z - (s.z - s.d / 2)) / s.d;
  return s.y0 + (s.y1 - s.y0) * clamp(t, 0, 1);
}
/* floor height + level at (x,z). hint = kart's current lvl (resolves overlaps);
   y = kart's current height (airborne over a deck/tunnel keeps that level). */
function groundHeight(map: MapId, x: number, z: number, hint: number, y: number): { y: number; l: Lvl; ramp: boolean } {
  const segs = MAPS[map].segs;
  const order: Seg["k"][] = hint === 2 || y < -60 ? ["tramp", "tunnel", "framp", "deck"]
    : hint === 1 || y > 80 ? ["framp", "deck", "tramp", "tunnel"]
    : ["framp", "tramp", "deck", "tunnel"]; /* ground: ramps are entries, deck/tunnel footprints stay ground */
  for (const kind of order) {
    if (kind === "deck" && hint !== 1 && y <= 80) continue;
    if (kind === "tunnel" && hint !== 2 && y >= -60) continue;
    for (const s of segs) {
      if (s.k !== kind || !inSeg(s, x, z)) continue;
      const l: Lvl = kind === "deck" || kind === "framp" ? 1 : 2;
      return { y: segY(s, x, z), l, ramp: kind === "framp" || kind === "tramp" };
    }
  }
  return { y: 0, l: 0, ramp: false };
}
const wallApplies = (w: MapWall, lvl: number) =>
  w.l === lvl || (w.l === 3 && (lvl === 0 || lvl === 1)) || (w.l === 4 && (lvl === 0 || lvl === 2));
/* flyover pillars: deterministic spots under deck edges (ground collision +
   hiding spots), skipped on ramps / in blocks / near spawns+gifts */
function pillarSpots(map: MapId): [number, number][] {
  const m = MAPS[map], out: [number, number][] = [];
  for (const s of m.segs) {
    if (s.k !== "deck") continue;
    const alongX = s.w >= s.d, L = alongX ? s.w : s.d, off = (alongX ? s.d : s.w) / 2 - 48;
    for (let t = -L / 2 + 230; t <= L / 2 - 200; t += 460) {
      for (const sd of [-1, 1]) {
        const px = alongX ? s.x + t : s.x + sd * off, pz = alongX ? s.z + sd * off : s.z + t;
        if (out.some(([qx, qz]) => dist2(px, pz, qx, qz) < 150 ** 2)) continue;
        if (m.segs.some((r) => (r.k === "framp" || r.k === "tramp") && inSeg(r, px, pz, 55))) continue;
        if (m.blocks.some((b) => b.l === 0 && Math.abs(px - b.x) < b.w / 2 + 60 && Math.abs(pz - b.z) < b.d / 2 + 60)) continue;
        if (m.spawns.some(([qx, qz]) => dist2(px, pz, qx, qz) < 190 ** 2)) continue;
        if (m.picks.some((p) => p.l === 0 && dist2(px, pz, p.x, p.z) < 170 ** 2)) continue;
        out.push([px, pz]);
      }
    }
  }
  return out;
}
const wallCache = new Map<MapId, MapWall[]>();
function allWalls(map: MapId): MapWall[] {
  const hit = wallCache.get(map); if (hit) return hit;
  const m = MAPS[map], walls: MapWall[] = [...m.walls, ...m.blocks];
  for (const s of m.segs) { /* ramp side walls: entry sirf ends se, side se snap-up/fall nahi */
    if (s.k !== "framp" && s.k !== "tramp") continue;
    const l = s.k === "framp" ? 3 : 4;
    if (s.ax === "x") { walls.push(RH(s.x - s.w / 2, s.x + s.w / 2, s.z - s.d / 2, l), RH(s.x - s.w / 2, s.x + s.w / 2, s.z + s.d / 2, l)); }
    else { walls.push(RV(s.x - s.w / 2, s.z - s.d / 2, s.z + s.d / 2, l), RV(s.x + s.w / 2, s.z - s.d / 2, s.z + s.d / 2, l)); }
  }
  for (const [px, pz] of pillarSpots(map)) walls.push(Wl(px, pz, 48, 48, 0));
  wallCache.set(map, walls);
  return walls;
}
/* bot routing across levels: BFS over the map's waypoint graph.
   Returns the next waypoint to drive to, or null = drive direct. */
function routeTarget(map: MapId, fx: number, fz: number, fl: number, tx: number, tz: number, tl: number): { x: number; z: number } | null {
  if (fl === tl && (fl === 0 || dist2(fx, fz, tx, tz) < 620 ** 2)) return null;
  const nodes = MAPS[map].nodes;
  const nearest = (x: number, z: number, l: number) => {
    let bi = -1, bd = Infinity;
    nodes.forEach((n, i) => { if (n.l === l) { const d = dist2(x, z, n.x, n.z); if (d < bd) { bd = d; bi = i; } } });
    return bi;
  };
  const start = nearest(fx, fz, fl), goal = nearest(tx, tz, tl);
  if (start < 0 || goal < 0 || start === goal) return null;
  const adj: number[][] = nodes.map(() => []);
  for (const [a, b] of MAPS[map].edges) { adj[a].push(b); adj[b].push(a); }
  const prev = new Array<number>(nodes.length).fill(-1); prev[start] = start;
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === goal) break;
    for (const nb of adj[cur]) if (prev[nb] < 0) { prev[nb] = cur; queue.push(nb); }
  }
  if (prev[goal] < 0) return null;
  const path: number[] = [];
  for (let c = goal; c !== start; c = prev[c]) path.unshift(c);
  for (const idx of path) {
    const n = nodes[idx];
    if (dist2(fx, fz, n.x, n.z) > 115 ** 2) return { x: n.x, z: n.z };
  }
  return null; /* graph done — final approach direct */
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
/* Broker pinning: room code ka pehla character broker index hai ("1".."3"),
   taaki host aur guest hamesha SAME broker par milein — pehle dono apni-apni
   fallback list se alag broker par ja sakte the aur room kabhi milta hi nahi.
   Purane (letter se shuru) code legacy list se chalte hain. */
function preferredBroker(): number {
  try {
    const o = localStorage.getItem("playridge:kart-broker") || localStorage.getItem("playridge:ludo-broker");
    const i = o ? BROKERS.indexOf(o) : -1;
    if (i >= 0) return i;
  } catch {}
  return 0;
}
const brokerFromCode = (code: string): number | null => brokerIdxFromCode(code, BROKERS.length);
class MiniMqtt {
  pinnedBroker: number | null = null; /* set = sirf isi broker par jao, fallback nahi */
  ws: WebSocket | null = null; buf = new Uint8Array(0); ping: ReturnType<typeof setInterval> | null = null;
  onMsg: (topic: string, payload: string) => void = () => {};
  onOpen: () => void = () => {}; onFail: () => void = () => {}; onClose: () => void = () => {}; closed = false;
  failTimer: ReturnType<typeof setTimeout> | null = null;
  connect(idx = 0) {
    const list = this.pinnedBroker !== null ? [BROKERS[this.pinnedBroker]] : brokerList(); if (idx >= list.length) { this.onFail(); return; }
    const ws = new WebSocket(list[idx], "mqtt");
    ws.binaryType = "arraybuffer"; this.ws = ws;
    let opened = false;
    const failTimer = setTimeout(() => { if (!opened && !this.closed) { try { ws.close(); } catch {} this.connect(idx + 1); } }, 7000);
    this.failTimer = failTimer;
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
    ws.onerror = () => { if (!opened && !this.closed) { clearTimeout(failTimer); this.connect(idx + 1); } };
    ws.onclose = () => { if (this.ping) clearInterval(this.ping); clearTimeout(failTimer); if (opened && !this.closed) this.onClose(); };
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
  close() { this.closed = true; if (this.ping) clearInterval(this.ping); this.ping = null; if (this.failTimer) clearTimeout(this.failTimer); this.failTimer = null; try { this.ws?.close(); } catch {} this.ws = null; }
}

/* --- Synthesized audio: SFX + engine + music loop, no files. --- */
/* User-supplied final sound pack (OGG set in public/kart/sound, 628 KB).
   Volumes follow the pack README: music .5 engine .35 gift .55 fire/hit/bomb/win .7-.8. */
const SOUND_FILES = {
  music: "01_music_loop", engine: "02_engine_loop", fire: "03_fire", bomb: "04_bomb",
  bombFall: "05_bomb_falling", gift: "06_gift", hit: "07_hit", crash: "08_hit_crash",
  win: "09_win", burst: "10_fire_burst",
} as const;
type SoundName = keyof typeof SOUND_FILES;
class KartAudio {
  ctx: AudioContext | null = null; master: GainNode | null = null;
  engineOsc: OscillatorNode | null = null; engineGain: GainNode | null = null;
  engineSrc: AudioBufferSourceNode | null = null;
  musicTimer: ReturnType<typeof setInterval> | null = null; step = 0; muted = false; musicVol = 0.72; sfxVol = 0.85; musicGain: GainNode | null = null;
  buffers = new Map<SoundName, AudioBuffer>(); loadingSamples = false;
  private lastVoice = new Map<string, number>(); private voices = 0;
  musicSrc: AudioBufferSourceNode | null = null; musicOn = false;
  loadSamples() {
    if (!this.ctx || this.loadingSamples || this.buffers.size >= Object.keys(SOUND_FILES).length) return;
    this.loadingSamples = true;
    const ctx = this.ctx;
    void Promise.all((Object.entries(SOUND_FILES) as [SoundName, string][]).map(async ([name, file]) => {
      try {
        const res = await fetch(`/kart/sound/${file}.ogg`);
        if (!res.ok) return;
        this.buffers.set(name, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch { /* synth fallback stays live */ }
    })).then(() => {
      this.loadingSamples = false;
      if (this.musicOn) this.startMusicLoop();
      if (this.engineSrc === null && this.engineOsc && this.buffers.has("engine")) {
        try { this.engineOsc.stop(); } catch {}
        this.engineOsc = null; /* next engine() tick starts the sampled loop */
      }
    });
  }
  sample(name: SoundName, vol: number, rate = 1, music = false, pan = 0): boolean {
    if (!this.ctx || !this.master) return false;
    /* voice throttle: same-sample spam (mg/hits) capped, total voices capped */
    const gap: Partial<Record<SoundName, number>> = { fire: 45, burst: 45, hit: 70, crash: 120, bomb: 90, gift: 80 };
    const now = performance.now(), minGap = gap[name] ?? 0;
    if (minGap && now - (this.lastVoice.get(name) ?? 0) < minGap) return true;
    if (this.voices >= 24) return true;
    this.lastVoice.set(name, now);
    const buf = this.buffers.get(name);
    if (!buf) { this.loadSamples(); return false; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(g);
    if (pan && this.ctx.createStereoPanner) { const pn = this.ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(pn); pn.connect(music && this.musicGain ? this.musicGain : this.master); }
    else g.connect(music && this.musicGain ? this.musicGain : this.master);
    this.voices++; src.onended = () => { this.voices = Math.max(0, this.voices - 1); };
    src.start();
    return true;
  }
  ensure() {
    if (this.ctx && this.ctx.state === "closed") { this.ctx = null; this.master = null; this.musicGain = null; this.engineOsc = null; this.engineGain = null; }
    if (this.ctx) { if (this.ctx.state === "suspended") void this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      /* master compressor: stacked blasts/hits glue instead of clipping */
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 12; /* limiter: stacked blasts clip nahi karenge */
      comp.attack.value = 0.004; comp.release.value = 0.18;
      comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.9 * this.sfxVol;
      this.master.connect(comp);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = this.muted ? 0 : 0.9 * this.musicVol;
      this.musicGain.connect(comp);
      this.loadSamples();
      this.music(true); /* premium menu music from the first tap */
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
  click() { this.ensure(); this.tone(760, 520, 0.07, "triangle", 0.15); this.noise(0.03, 0.03, 5200); }
  crash() { if (!this.sample("crash", 0.7)) { this.noise(0.32, 0.3, 900); this.tone(180, 55, 0.3, "sawtooth", 0.18); } }
  driftSnd() { this.noise(0.28, 0.07, 2600); this.tone(620, 940, 0.24, "sine", 0.045); }
  finish() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.22, "triangle", 0.15, i * 0.11)); }
  itemUse() { this.tone(520, 980, 0.14, "square", 0.08); }
  shoot(scale = 1, pan = 0) { if (scale <= 0.02) return; if (!this.sample("fire", 0.75 * scale, 1, false, pan)) this.tone(880, 220, 0.09, "square", 0.07); }
  mg(scale = 1, pan = 0) { if (scale <= 0.02) return; if (!this.sample("burst", 0.5 * scale, 1.18, false, pan)) this.tone(1100, 300, 0.05, "square", 0.05); }
  rocket(scale = 1, pan = 0) { if (scale <= 0.02) return; if (!this.sample("burst", 0.72 * scale, 0.82, false, pan)) { this.noise(0.45, 0.16, 2400); this.tone(300, 900, 0.4, "sawtooth", 0.05); } }
  boom(big = false, scale = 1, pan = 0) { if (scale <= 0.02) return; if (!this.sample("bomb", (big ? 0.85 : 0.75) * scale, big ? 0.85 : 1, false, pan)) { this.noise(big ? 0.8 : 0.45, big ? 0.5 : 0.3, 500); this.tone(big ? 110 : 140, 32, big ? 0.7 : 0.45, "sine", 0.5); } }
  bombFall() { if (!this.sample("bombFall", 0.7)) this.tone(900, 240, 0.5, "sine", 0.1); }
  hit() { if (!this.sample("hit", 0.75)) this.tone(240, 120, 0.08, "triangle", 0.14); }
  hurt() { if (!this.sample("crash", 0.8)) this.tone(320, 90, 0.18, "sawtooth", 0.16); }
  pickup() { if (!this.sample("gift", 0.55)) [660, 880, 1320].forEach((f, i) => this.tone(f, f, 0.12, "triangle", 0.14, i * 0.06)); }
  shieldUp() { this.tone(420, 840, 0.25, "sine", 0.14); }
  shieldHit(scale = 1) { if (scale > 0.02) this.tone(980, 620, 0.12, "sine", 0.12 * scale); }
  land() { this.noise(0.12, 0.10, 700); this.tone(140, 70, 0.12, "sine", 0.08); }
  boost() { this.noise(0.5, 0.14, 3200); this.tone(200, 700, 0.45, "sawtooth", 0.06); }
  jump() { this.tone(300, 720, 0.18, "triangle", 0.12); }
  horn(scale = 1) { if (scale <= 0.02) return; this.tone(466, 466, 0.22, "square", 0.12 * scale); this.tone(587, 587, 0.22, "square", 0.10 * scale); this.tone(466, 466, 0.3, "square", 0.12 * scale, 0.26); this.tone(587, 587, 0.3, "square", 0.10 * scale, 0.26); }
  portal(scale = 1) { if (scale <= 0.02) return; this.tone(1200, 240, 0.35, "sine", 0.16 * scale); this.tone(240, 1200, 0.35, "sine", 0.10 * scale, 0.1); }
  beep(final: boolean) { this.tone(final ? 880 : 520, final ? 880 : 520, final ? 0.42 : 0.16, "triangle", final ? 0.11 : 0.07); } /* countdown softer */
  streak() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f, 0.16, "square", 0.10, i * 0.08)); }
  tadga() { [392, 392, 523, 659, 784].forEach((f, i) => this.tone(f, f * 1.01, 0.22, "sawtooth", 0.11, i * 0.11)); this.noise(0.6, 0.1, 4000, 0.4); }
  win() { if (!this.sample("win", 0.8)) { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, f, 0.3, "triangle", 0.16, i * 0.14)); this.noise(0.5, 0.04, 6000, 0.7); } }
  engine(on: boolean, speed01: number, boosting: boolean) {
    if (!this.ctx || !this.master) return;
    const buf = this.buffers.get("engine");
    if (buf) {
      if (on && !this.engineSrc) {
        this.engineSrc = this.ctx.createBufferSource();
        this.engineSrc.buffer = buf; this.engineSrc.loop = true;
        this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
        this.engineSrc.connect(this.engineGain); this.engineGain.connect(this.master);
        this.engineSrc.start();
      }
      if (this.engineSrc && this.engineGain) {
        const t = this.ctx.currentTime;
        this.engineSrc.playbackRate.setTargetAtTime(0.72 + speed01 * 0.85 + (boosting ? 0.22 : 0), t, 0.09);
        this.engineGain.gain.setTargetAtTime(on ? 0.35 * (0.45 + speed01 * 0.55) : 0, t, 0.1);
      }
      return;
    }
    this.loadSamples();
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
  startMusicLoop() {
    if (!this.ctx || !this.musicGain || this.musicSrc || !this.musicOn) return;
    const buf = this.buffers.get("music");
    if (!buf) return;
    if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
    this.musicSrc = this.ctx.createBufferSource();
    this.musicSrc.buffer = buf; this.musicSrc.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0.5;
    this.musicSrc.connect(g); g.connect(this.musicGain);
    this.musicSrc.start();
  }
  music(on: boolean) {
    this.musicOn = on;
    if (!on) {
      if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
      try { this.musicSrc?.stop(); } catch {}
      this.musicSrc = null;
      return;
    }
    this.loadSamples();
    this.startMusicLoop();
    if (!this.musicSrc && !this.musicTimer) { /* synth loop only until the pack decodes */
      const bass = [110, 110, 131, 110, 98, 98, 147, 131];
      const arp = [440, 523, 659, 523, 392, 494, 587, 494];
      this.musicTimer = setInterval(() => {
        if (!this.ctx || this.muted) return;
        const s = this.step++;
        if (s % 2 === 0) this.tone(bass[(s / 2) % 8], bass[(s / 2) % 8], 0.22, "triangle", 0.075, 0, true);
        this.tone(arp[s % 8], arp[s % 8], 0.12, "square", 0.022, 0, true);
        if (s % 4 === 2) this.noise(0.04, 0.03, 6000, 0, true);
      }, 205);
    }
  }
  close() { /* unmount: stop timers/oscillator and release the AudioContext (browsers cap live contexts) */
    this.music(false);
    try { this.engineOsc?.stop(); } catch {}
    try { this.engineOsc?.disconnect(); } catch {}
    try { this.engineSrc?.stop(); } catch {}
    this.engineOsc = null; this.engineSrc = null; this.engineGain = null;
    this.buffers.clear();
    const ctx = this.ctx;
    this.ctx = null; this.master = null; this.musicGain = null;
    if (ctx && ctx.state !== "closed") { try { void ctx.close().catch(() => {}); } catch {} }
  }
}

/* ---------------- Simulation (host / offline) ---------------- */
type Sim = {
  map: MapId; karts: Kart[]; projs: Proj[]; pickups: Pickup[];
  phase: "count" | "race" | "over"; countT: number; timeLeft: number; elapsed: number; duration: MatchLength;
  tadgaT: number; tadgaStage: number; firstBlood: boolean; events: Ev[]; diff: Difficulty;
};
function makeKart(idx: number, e: RosterEntry, map: MapId): Kart {
  const [sx, sz] = MAPS[map].spawns[idx % TOTAL];
  const pers: Personality[] = ["aggressive", "hunter", "aggressive", "hunter", "aggressive", "hunter"]; /* passive camper/coward hata diye */
  return {
    idx, id: e.id, name: e.name, color: KART_COLORS[idx % TOTAL], bot: e.bot,
    personality: e.bot ? pers[idx % pers.length] : "human",
    x: sx, z: sz, y: 0, vy: 0, vx: 0, vz: 0, lvl: 0, grounded: true,
    angle: Math.atan2(-sz, -sx), steer: 0,
    hp: 100, alive: true, respawnT: 0, kills: 0, deaths: 0, dmgDealt: 0,
    weapon: "none", ammo: 0, reserve: "none", reserveAmmo: 0, swapHeld: false, shieldT: 0, boostT: 0, magnetT: 0, octoT: 0, beastT: 0,
    fireCd: 0, ramCd: 0, hornCd: 0, emote: -1, emoteT: 0,
    driftT: 0, driftCharge: 0, streak: 0, streakT: 0,
    input: blankInput(), aiT: Math.random() * 0.2, aiMx: 0, aiMy: 0, aiFire: false, aiDrift: false,
    strafe: Math.random() < 0.5 ? 1 : -1, stuckT: 0, lastX: 0, lastZ: 0, wheelSpin: 0,
    jumpHeld: false, portalCd: 0, smMx: 0, smMy: 0, smSteer: 0, smThrottle: 0, smGas: 0, driftBlend: 0, unstuckT: 0, kbx: 0, kbz: 0, coyote: 0, jumpBuffer: 0, prevGroundY: 0, lootBag: [], lootCount: 0, lootTier: 0,
  };
}
function createSim(roster: RosterEntry[], diff: Difficulty, duration: MatchLength = RACE_TIME, map: MapId = "snow"): Sim {
  /* gifts har level par: ground + flyover + tunnel (surprise bhi ek level par) */
  const pickups: Pickup[] = MAPS[map].picks.map((p) => ({ x: p.x, z: p.z, y: lvlY(p.l), lvl: p.l, hx: p.x, hz: p.z, hlvl: p.l, kind: p.kind, active: true, respawnT: 0 }));
  /* pehla gift har spawn ke saamne (centre ki taraf) — race shuru hote hi loot */
  for (const [sx, sz] of MAPS[map].spawns) {
    const dl = Math.hypot(sx, sz) || 1, gx = sx - (sx / dl) * 250, gz = sz - (sz / dl) * 250;
    pickups.push({ x: gx, z: gz, y: 0, lvl: 0, hx: gx, hz: gz, hlvl: 0, kind: "rocket", active: true, respawnT: 0 });
  }
  return {
    map, karts: roster.map((e, i) => makeKart(i, e, map)), projs: [], pickups,
    phase: "count", countT: 3.4, timeLeft: duration, elapsed: 0, duration,
    tadgaT: 0, tadgaStage: 0, firstBlood: false, events: [], diff,
  };
}
function explode(sim: Sim, x: number, z: number, r: number, dmg: number, owner: number, big = false, ey = 0) {
  sim.events.push({ k: "boom", x, z, r, a: owner });
  for (const k of sim.karts) {
    if (!k.alive || Math.abs(k.y - ey) > 115) continue; /* doosre level par blast nahi lagta */
    const d = Math.sqrt(dist2(x, z, k.x, k.z));
    if (d > r + 26) continue;
    const self = k.idx === owner;
    const imp = explosionImpulse({ dx: k.x - x, dz: k.z - z, dist: d, radius: r, big, self });
    damage(sim, k, dmg * imp.fall * (self ? 0.45 : 1), owner, imp.x, imp.z, imp.vy);
  }
}
/* CROWN: clear leader (2+ KOs, strictly ahead) wears it; KO'ing them pays bounty coins */
function crownIdx(sim: Sim): number {
  /* same order as the board: KO > damage > fewest deaths. Crown needs 2+ KO
     and a clear lead — strictly more KO, or tied KO with strictly more damage. */
  const sorted = [...sim.karts].sort((a, b) => b.kills - a.kills || b.dmgDealt - a.dmgDealt || a.deaths - b.deaths || a.idx - b.idx);
  const top = sorted[0], next = sorted[1];
  if (!top || top.kills < 2) return -1;
  if (!next) return top.idx;
  return top.kills > next.kills || (top.kills === next.kills && top.dmgDealt > next.dmgDealt) ? top.idx : -1;
}
const bountyFor = (victimKills: number) => Math.min(80, 30 + 10 * victimKills);
function damage(sim: Sim, k: Kart, dmg: number, attacker: number, kx = 0, kz = 0, vyPop = 0) {
  if (!k.alive || sim.phase !== "race") return;
  if (k.shieldT > 0) { sim.events.push({ k: "shieldhit", x: k.x, z: k.z, a: k.idx }); const kb = addKnockback({ x: k.kbx, z: k.kbz }, kx, kz, true); k.kbx = kb.x; k.kbz = kb.z; return; }
  let d = dmg;
  if (sim.tadgaT > 0) d *= 2;
  const atk = sim.karts[attacker];
  if (atk && atk.bot) d *= DIFF[sim.diff].dmg; else if (atk && !atk.bot) d *= 1.3;
  if (atk && atk.bot && !k.bot) d = Math.min(d, 45); /* guard: no bot one-shot on a human (surge double-dmg rocket/bomb) */
  if (atk && attacker !== k.idx) atk.dmgDealt += Math.min(d, Math.max(0, k.hp)); /* tiebreak damage: actual HP removed, no self/shield credit */
  k.hp -= d;
  { const kb = addKnockback({ x: k.kbx, z: k.kbz }, kx, kz); k.kbx = kb.x; k.kbz = kb.z; }
  if (vyPop > 0 && k.hp > 0) { k.vy = Math.max(k.vy, vyPop); k.grounded = false; }
  sim.events.push({ k: "hit", x: k.x, z: k.z, a: k.idx, b: attacker, r: atk && attacker !== k.idx ? Math.atan2(atk.z - k.z, atk.x - k.x) : undefined });
  if (k.hp > 0) return;
  const crownBounty = atk && attacker !== k.idx && crownIdx(sim) === k.idx ? bountyFor(k.kills) : 0; /* before deaths++/kills++ mutate the tiebreak */
  k.hp = 0; k.alive = false; k.respawnT = 2.5; k.deaths++; k.weapon = "none"; k.ammo = 0; k.reserve = "none"; k.reserveAmmo = 0; k.octoT = 0; k.beastT = 0;
  sim.events.push({ k: "boom", x: k.x, z: k.z, r: 130, a: attacker });
  sim.events.push({ k: "kill", a: attacker, b: k.idx });
  if (atk && attacker !== k.idx) {
    const bounty = crownBounty;
    atk.kills++;
    if (atk.kills >= WIN_KILLS && sim.phase === "race") {
      sim.phase = "over";
      sim.events.push({ k: "banner", text: `FIRST TO ${WIN_KILLS} — ${atk.name} WINS!`, color: GOLD, a: attacker });
      sim.events.push({ k: "over" });
    }
    if (bounty > 0) sim.events.push({ k: "bounty", a: attacker, b: k.idx, r: bounty });
    atk.streak = atk.streakT > 0 ? atk.streak + 1 : 1; atk.streakT = 6;
    if (!sim.firstBlood) { sim.firstBlood = true; sim.events.push({ k: "banner", text: "FIRST KO!", color: GOLD, a: attacker }); }
    else if (atk.streak === 2) sim.events.push({ k: "banner", text: "DOUBLE KO!", color: "#FF7A29", a: attacker });
    else if (atk.streak === 3) sim.events.push({ k: "banner", text: "TRIPLE KO!", color: "#FF4D8D", a: attacker });
    else if (atk.streak >= 4) sim.events.push({ k: "banner", text: "RAMPAGE!", color: "#FF3355", a: attacker });
    if (k.streak >= 3) sim.events.push({ k: "banner", text: "SHUTDOWN!", color: "#22D3EE", a: attacker });
    if (atk.bot && Math.random() < 0.5) { atk.emote = Math.floor(Math.random() * EMOTE_COUNT); atk.emoteT = 2; }
  }
  k.streak = 0; k.streakT = 0;
}
function respawn(sim: Sim, k: Kart) {
  let best = { x: 0, z: 470 }, bestD = -1;
  for (let i = 0; i < TOTAL; i++) {
    const [px, pz] = MAPS[sim.map].spawns[i];
    let md = 1e12;
    for (const o of sim.karts) if (o.alive && o.idx !== k.idx) md = Math.min(md, dist2(px, pz, o.x, o.z));
    if (md > bestD) { bestD = md; best = { x: px, z: pz }; }
  }
  k.x = best.x; k.z = best.z; k.y = 0; k.vy = 0; k.vx = 0; k.vz = 0; k.kbx = 0; k.kbz = 0; k.prevGroundY = 0; k.lvl = 0; k.grounded = true;
  k.angle = Math.atan2(-best.z, -best.x); k.hp = 100; k.alive = true;
  k.smSteer = 0; k.smThrottle = 0.85; k.smGas = 0; k.driftBlend = 0; k.steer = 0; k.stuckT = 0; k.unstuckT = 0; k.smMx = 0; k.smMy = 0; k.driftCharge = 0; k.driftT = 0; k.lastX = k.x; k.lastZ = k.z;
  k.shieldT = 2; k.boostT = 0; k.magnetT = 0; k.octoT = 0; k.beastT = 0; k.weapon = "none"; k.ammo = 0; k.reserve = "none"; k.reserveAmmo = 0;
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
  let tx = 0, tz = 0, tlvl = k.lvl, wantFire = false;
  const leader = [...sim.karts].filter((o) => o.idx !== k.idx && o.alive).sort((a, b) => b.kills - a.kills || b.dmgDealt - a.dmgDealt || a.deaths - b.deaths)[0];
  const useful = sim.pickups.filter((p) => p.active && (
    p.kind === "surprise" || k.weapon === "none" ||
    (k.hp < 55 && (p.kind === "repair" || p.kind === "shield")) || p.kind === "boost" || p.kind === "magnet"
  )).sort((a, b) => (dist2(k.x, k.z, a.x, a.z) + (a.lvl !== k.lvl ? 750 ** 2 : 0)) - (dist2(k.x, k.z, b.x, b.z) + (b.lvl !== k.lvl ? 750 ** 2 : 0)))[0]; /* doosre level ka gift door mana jayega, par bots flyover/tunnel bhi jayenge */
  const ed = enemy ? Math.sqrt(dist2(k.x, k.z, enemy.x, enemy.z)) : 1e9;
  /* level-aware target: same-level enemy beats a closer kart on deck/tunnel */
  const lvlEnemy = [...sim.karts].filter((o) => o.idx !== k.idx && o.alive)
    .sort((a, b) => (dist2(k.x, k.z, a.x, a.z) + (a.lvl !== k.lvl ? 900 ** 2 : 0)) - (dist2(k.x, k.z, b.x, b.z) + (b.lvl !== k.lvl ? 900 ** 2 : 0)))[0] ?? enemy;
  /* bots swap reserve when it fits the range better */
  inp.swap = k.reserve !== "none" && k.reserveAmmo > 0 && (
    (k.ammo <= 1) ||
    (k.weapon === "rocket" && ed < 240 && (k.reserve === "mg" || k.reserve === "dhol")) ||
    (k.weapon === "mg" && ed > 460 && (k.reserve === "rocket" || k.reserve === "mine")));
  if (k.personality === "coward" && k.hp < 30 && enemy) {
    if (useful && (useful.kind === "repair" || useful.kind === "shield")) { tx = useful.x; tz = useful.z; tlvl = useful.lvl; }
    else { tx = k.x + (k.x - enemy.x); tz = k.z + (k.z - enemy.z); }
  } else if (k.weapon !== "none" && k.ammo <= 1 && k.reserve === "none" && useful && ed > 340) {
    tx = useful.x; tz = useful.z; tlvl = useful.lvl; /* armed but nearly empty: reload gift seek */
  } else if (k.weapon === "none" && useful) { /* unarmed bot kabhi passive orbit nahi — gift hi target hai */
    tx = useful.x; tz = useful.z; tlvl = useful.lvl;
  } else if (k.personality === "camper" && ed > 560 && useful) { tx = useful.x; tz = useful.z; tlvl = useful.lvl; }
  else if (k.hp < 50 && useful && Math.sqrt(dist2(k.x, k.z, useful.x, useful.z)) < 900 && ed > 300) {
    tx = useful.x; tz = useful.z; tlvl = useful.lvl;
  } else {
    const target = k.personality === "hunter" && leader && leader.lvl === k.lvl ? leader : lvlEnemy;
    if (target) {
      const d = Math.sqrt(dist2(k.x, k.z, target.x, target.z));
      const ang = Math.atan2(target.z - k.z, target.x - k.x);
      if (Math.random() < 0.06) k.strafe *= -1;
      const orbit = k.personality === "aggressive" ? 200 : 260;
      tlvl = target.lvl;
      if (d > orbit + 60 || target.lvl !== k.lvl) { tx = target.x; tz = target.z; }
      else if (d < orbit - 70) { tx = k.x - Math.cos(ang) * 200 + Math.cos(ang + Math.PI / 2) * k.strafe * 160; tz = k.z - Math.sin(ang) * 200 + Math.sin(ang + Math.PI / 2) * k.strafe * 160; }
      else { tx = k.x + Math.cos(ang + (Math.PI / 2) * k.strafe) * 220; tz = k.z + Math.sin(ang + (Math.PI / 2) * k.strafe) * 220; }
      /* balance guard: 4s opening grace (player loots first gift unshot) +
         mercy vs a human who is low HP or 3+ KOs behind the leader — bots
         still chase/loot, they just shoot less, so a bad start can recover. */
    }
  }
  /* fire decision movement branch se bahar: flee/loot karte hue bhi bot
     goli chalata hai (pehle sirf chase branch mein fire hota tha) */
  {
    const target = k.personality === "hunter" && leader && leader.lvl === k.lvl ? leader : lvlEnemy;
    if (target && k.weapon !== "none") {
      const d = Math.sqrt(dist2(k.x, k.z, target.x, target.z));
      const ang = Math.atan2(target.z - k.z, target.x - k.x);
      const mercy = !target.bot && (target.hp < 30 || (!!leader && leader.kills - target.kills >= 3));
      const fireP = sim.elapsed < 2.5 ? 0 : Math.min(1, 1.35 / D.fireGap) * (mercy ? 0.6 : 1);
      const sameLvl = Math.abs(target.y - k.y) < 95;
      wantFire = sameLvl && d < 640 && Math.abs(angDiff(ang, k.angle)) < 1.2 && Math.random() < fireP;
      if (sameLvl && k.weapon === "dhol" && d < 250 && Math.random() < (mercy ? 0.6 : 1) && sim.elapsed >= 2.5) wantFire = true;
      if (sameLvl && k.weapon === "mine" && d > 160 && d < 520 && Math.random() < 0.65 * (mercy ? 0.6 : 1) && sim.elapsed >= 2.5) wantFire = true;
    }
  }
  /* level badalna hai ya deck/tunnel ke doosre hisse mein jana hai:
     waypoint graph se ramp/route pakdo, rail/tunnel-deewar se takra ke phasein nahi */
  const wp = routeTarget(sim.map, k.x, k.z, k.lvl, tx, tz, tlvl);
  if (wp) { tx = wp.x; tz = wp.z; }
  { /* waypoint edge through a block -> detour lane around its nearest corner */
    for (const b of MAPS[sim.map].blocks) {
      if (b.l !== k.lvl) continue;
      let blocked = false;
      for (let t = 0.15; t < 0.9; t += 0.12) {
        const px = k.x + (tx - k.x) * t, pz = k.z + (tz - k.z) * t;
        if (Math.abs(px - b.x) < b.w / 2 + 34 && Math.abs(pz - b.z) < b.d / 2 + 34) { blocked = true; break; }
      }
      if (!blocked) continue;
      const cx = b.x + (k.x >= b.x ? 1 : -1) * (b.w / 2 + 120);
      const cz = b.z + (k.z >= b.z ? 1 : -1) * (b.d / 2 + 120);
      /* lane point on the side the bot already is, past the block edge */
      if (Math.abs(tx - k.x) > Math.abs(tz - k.z)) { tx = cx; tz = cz; } else { tx = cx; tz = cz; }
      break;
    }
  }
  let dx = tx - k.x, dz = tz - k.z;
  const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
  /* apne level ki deewaron se takra ke na phasein — nearest point se door dhakelo */
  for (const w of allWalls(sim.map)) {
    if (!wallApplies(w, k.lvl)) continue; /* long rails included, gentler push below */
    const wx = w.x, wz = w.z, ww = w.w, wd = w.d;
    const nx = clamp(k.x, wx - ww / 2, wx + ww / 2), nz = clamp(k.z, wz - wd / 2, wz + wd / 2);
    const ddx = k.x - nx, ddz = k.z - nz, d = Math.hypot(ddx, ddz);
    const longWall = w.w > 700 || w.d > 700;
    if (d < (longWall ? 135 : 190)) { const w = ((longWall ? 135 : 190) - d) / (longWall ? 135 : 190) * (longWall ? 0.55 : 1); dx += ((ddx / (d || 1)) + (dz > 0 ? 0.35 : -0.35) * (ddz / (d || 1))) * w * 1.5; dz += ((ddz / (d || 1)) - (dx > 0 ? 0.35 : -0.35) * (ddx / (d || 1))) * w * 1.5; }
  }
  const lim = HALF - WALL - 130;
  if (k.x > lim) dx -= 1.2; if (k.x < -lim) dx += 1.2;
  if (k.z > lim) dz -= 1.2; if (k.z < -lim) dz += 1.2;
  const nl = Math.hypot(dx, dz) || 1;
  k.aiMx = dx / nl; k.aiMy = dz / nl; k.aiFire = wantFire;
  const turn = Math.abs(angDiff(Math.atan2(k.aiMy, k.aiMx), k.angle));
  k.aiDrift = turn > 0.85 && Math.hypot(k.vx, k.vz) > 240;
  inp.mx = k.aiMx; inp.my = k.aiMy; inp.fire = k.aiFire; inp.drift = k.aiDrift;
  inp.jump = Math.random() < 0.012 && k.grounded;
  inp.horn = false;
}
function fireWeapon(sim: Sim, k: Kart) {
  /* v38: bina gift ke goli NAHI — ammo khatam toh agla gift box hi reload hai */
  if (k.weapon === "none" || k.ammo <= 0) {
    if (k.reserve !== "none" && k.reserveAmmo > 0) { /* reserve auto-equips, never stranded */
      k.weapon = k.reserve; k.ammo = k.reserveAmmo; k.reserve = "none"; k.reserveAmmo = 0; k.fireCd = 0.12;
      sim.events.push({ k: "swap", x: k.x, z: k.z, a: k.idx, text: `Switched to ${PICK_LABEL[k.weapon]} x${k.ammo}` });
      return;
    }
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
    if (d < 580 && Math.abs(enemy.y - k.y) < 95 && Math.abs(angDiff(pa, k.angle)) < 1.05) aim = pa;
  }
  if (k.bot) aim += (Math.random() * 2 - 1) * D.aimErr;
  const fx = k.x + Math.cos(aim) * 44, fz = k.z + Math.sin(aim) * 44;
  if (k.weapon === "rocket") {
    k.fireCd = 0.5; k.ammo--;
    sim.projs.push({ x: fx, z: fz, y: 34 + k.y, vx: Math.cos(aim) * 500, vz: Math.sin(aim) * 500, vy: 0, kind: "rocket", owner: k.idx, life: 2.2, angle: aim, dmg: 34 });
    sim.events.push({ k: "rocket", x: fx, z: fz, a: k.idx });
  } else if (k.weapon === "mine") {
    k.fireCd = 0.65; k.ammo--;
    /* fast flat lob: ~0.5s to impact, explodes the instant it lands/touches */
    sim.projs.push({ x: fx, z: fz, y: 42 + k.y, vx: Math.cos(aim) * 540, vz: Math.sin(aim) * 540, vy: 300, kind: "mine", owner: k.idx, life: 1.2, angle: aim, dmg: 45 });
    sim.events.push({ k: "mine", x: k.x, z: k.z, a: k.idx });
  } else if (k.weapon === "dhol") {
    k.fireCd = 0.9; k.ammo--;
    sim.events.push({ k: "dhol", x: k.x, z: k.z, r: 240, a: k.idx });
    for (const o of sim.karts) {
      if (o.idx === k.idx || !o.alive || Math.abs(o.y - k.y) > 95) continue;
      const d = Math.sqrt(dist2(k.x, k.z, o.x, o.z));
      if (d < 240) {
        const ang = Math.atan2(o.z - k.z, o.x - k.x);
        damage(sim, o, 26 * (1 - 0.35 * (d / 240)), k.idx, Math.cos(ang) * 720, Math.sin(ang) * 720);
      }
    }
  } else { /* mg — Barf Blaster, har goli ammo ghataati hai */
    k.fireCd = 0.13; k.ammo--;
    const a = aim; /* seedhi goli, spread zero */
    sim.projs.push({ x: fx, z: fz, y: 34 + k.y, vx: Math.cos(a) * 880, vz: Math.sin(a) * 880, vy: 0, kind: "bullet", owner: k.idx, life: 0.72, angle: a, dmg: 5 });
    sim.events.push({ k: "mg", x: fx, z: fz, a: k.idx });
  }
  if (k.ammo <= 0) {
    if (k.reserve !== "none" && k.reserveAmmo > 0) {
      k.weapon = k.reserve; k.ammo = k.reserveAmmo; k.reserve = "none"; k.reserveAmmo = 0;
      sim.events.push({ k: "swap", x: k.x, z: k.z, a: k.idx, text: `Switched to ${PICK_LABEL[k.weapon]} x${k.ammo}` });
    } else {
      k.weapon = "none"; k.ammo = 0;
      sim.events.push({ k: "ammoout", x: k.x, z: k.z, a: k.idx });
    }
  }
}
/* LOOT PROGRESSION (180s match ke andar): gift box khud update hota hai.
   Tier time se badhta hai (0-60s Lv1, 60-120s Lv2, 120-180s Lv3) aur zyada
   loot karne wala ek tier jaldi unlock kar sakta hai (4 gifts -> Lv2,
   9 gifts -> Lv3), lekin time-tier se ek se zyada aage nahi — snowball cap.
   Har tier: zyada ammo, strong weapons ke zyada chances, lambi utility.
   Sab karts (player + bots) par same rule, isliye balance symmetric rehta hai. */
const LOOT_POOLS: PickupKind[][] = [
  ["rocket", "mine", "mg", "dhol", "shield", "boost"],
  ["rocket", "rocket", "mine", "mine", "mg", "mg", "dhol", "dhol", "shield", "boost", "repair", "magnet"],
  ["rocket", "rocket", "rocket", "mine", "mine", "mg", "mg", "dhol", "dhol", "dhol", "shield", "boost", "repair", "magnet"],
];
const LOOT_AMMO_TIERS: Partial<Record<PickupKind, number>>[] = [
  { rocket: 6, mine: 4, mg: 30, dhol: 4 },
  { rocket: 9, mine: 6, mg: 45, dhol: 6 },
  { rocket: 10, mine: 7, mg: 55, dhol: 7 },
];
const LOOT_AMMO: Partial<Record<PickupKind, number>> = LOOT_AMMO_TIERS[0];
function lootTierFor(sim: Sim, k: Kart): number {
  const frac = sim.duration > 0 ? sim.elapsed / sim.duration : 0;
  const timeTier = frac >= 2 / 3 ? 2 : frac >= 1 / 3 ? 1 : 0;
  const countTier = k.lootCount >= 9 ? 2 : k.lootCount >= 4 ? 1 : 0;
  return Math.min(2, Math.max(timeTier, Math.min(countTier, timeTier + 1)));
}
/* same weapon dobara mile toh ammo judta hai — cap 2 gift ke barabar */
const MAX_AMMO: Record<Exclude<Weapon, "none">, number> = { rocket: 12, mine: 8, mg: 60, dhol: 8 };
/* fire button par range saaf: doori /10 = metre (gift arrow jaisi scale) */
const WEAPON_RANGE: Record<Weapon, string> = { none: "NO WEAPON", rocket: "LONG · 130m", mine: "LOB · 32m", mg: "RAPID · 63m", dhol: "CLOSE 360° · 24m" };
function giveLoot(sim: Sim, k: Kart, kind: PickupKind, tier = 0): string {
  void sim;
  const add = LOOT_AMMO_TIERS[tier][kind];
  if (add) {
    const w = kind as Exclude<Weapon, "none">;
    if (k.weapon === "none") { k.weapon = w; k.ammo = add; return ` x${add}`; }
    if (k.weapon === w) { /* same weapon stacks on current */
      const before = k.ammo;
      k.ammo = Math.min(MAX_AMMO[w], k.ammo + add);
      return k.ammo > before ? ` +${k.ammo - before} ammo (${k.ammo} total)` : ` ammo MAX (${k.ammo})`;
    }
    if (k.reserve === w) { /* same as reserve stacks there */
      const before = k.reserveAmmo;
      k.reserveAmmo = Math.min(MAX_AMMO[w], k.reserveAmmo + add);
      return k.reserveAmmo > before ? ` stored +${k.reserveAmmo - before} in reserve (${k.reserveAmmo} total)` : ` reserve MAX (${k.reserveAmmo})`;
    }
    if (k.reserve === "none") { /* different weapon -> reserve, current stock untouched */
      k.reserve = w; k.reserveAmmo = add;
      return ` x${add} stored in reserve — press Q or tap reserve to swap`;
    }
    /* both slots full with other weapons: convert, never throw stock away */
    const cur = k.weapon as Exclude<Weapon, "none">;
    const conv = Math.ceil(LOOT_AMMO_TIERS[tier][cur]! / 2);
    if (k.ammo < MAX_AMMO[cur]) {
      const before = k.ammo; k.ammo = Math.min(MAX_AMMO[cur], k.ammo + conv);
      return ` — slots full, converted to +${k.ammo - before} ${PICK_LABEL[cur]} ammo (${k.ammo} total)`;
    }
    const res = k.reserve as Exclude<Weapon, "none">;
    const convR = Math.ceil(LOOT_AMMO_TIERS[tier][res]! / 2);
    if (k.reserveAmmo < MAX_AMMO[res]) {
      const before = k.reserveAmmo; k.reserveAmmo = Math.min(MAX_AMMO[res], k.reserveAmmo + convR);
      return ` — slots full, converted to +${k.reserveAmmo - before} reserve ammo (${k.reserveAmmo} total)`;
    }
    k.hp = Math.min(100, k.hp + 20);
    return ` — ammo MAX, converted to +20 HP`;
  }
  /* utility never overwrites weapon/ammo/reserve */
  switch (kind) {
    case "shield": k.shieldT = Math.max(k.shieldT, 6 + tier); break;
    case "boost": k.boostT = Math.max(k.boostT, 4 + tier); break;
    case "magnet": k.magnetT = Math.max(k.magnetT, 8 + tier * 2); break;
    case "repair": k.hp = Math.min(100, k.hp + 55 + tier * 10); break;
    default: break;
  }
  return k.weapon !== "none" ? ` — ${PICK_LABEL[k.weapon]} x${k.ammo} kept` : "";
}
function swapWeapons(sim: Sim, k: Kart) {
  if (!k.alive || k.reserve === "none" || k.reserveAmmo <= 0) return;
  const w = k.weapon, a = k.ammo;
  k.weapon = k.reserve; k.ammo = k.reserveAmmo;
  k.reserve = w; k.reserveAmmo = w === "none" ? 0 : a;
  k.fireCd = Math.max(k.fireCd, 0.15);
  sim.events.push({ k: "swap", x: k.x, z: k.z, a: k.idx, text: `Switched to ${PICK_LABEL[k.weapon]} x${k.ammo}` });
}
function applyPickup(sim: Sim, k: Kart, kind: PickupKind) {
  /* v38 GIFT LOOT: har ? box lootne par RANDOM cheez milti hai —
     missile / bomb / blaster / chakra zyada, shield/boost/repair kabhi-kabhi.
     Alag weapon purane ko replace karta hai; same weapon ammo jodta hai;
     shield/boost/magnet/repair weapon ko chhoota hi nahi. */
  const unarmed = k.weapon === "none" && k.reserve === "none";
  k.lootCount++;
  const tier = lootTierFor(sim, k);
  if (tier > k.lootTier) {
    k.lootTier = tier;
    k.lootBag = []; /* purana bag hatao — naya tier turant lagu */
    sim.events.push({ k: "banner", text: `LOOT LEVEL ${tier + 1} — BETTER GIFTS!`, color: GOLD, a: k.idx });
  }
  if (!k.lootBag.length) {
    k.lootBag = [...LOOT_POOLS[tier]];
    for (let i = k.lootBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [k.lootBag[i], k.lootBag[j]] = [k.lootBag[j], k.lootBag[i]]; }
  }
  let gotIdx = k.lootBag.findIndex((g) => g !== k.weapon && g !== k.reserve && (unarmed ? !!LOOT_AMMO[g] : true));
  if (gotIdx < 0) gotIdx = 0;
  let got = k.lootBag.splice(gotIdx, 1)[0];
  let comeback = false;
  if (kind !== "surprise" && !unarmed) {
    const sorted = [...sim.karts].sort((a, b) => b.kills - a.kills || b.dmgDealt - a.dmgDealt || a.deaths - b.deaths);
    const last = sorted[sorted.length - 1];
    if (last?.idx === k.idx && sorted[0].kills - k.kills >= 2 && Math.random() < 0.6) {
      comeback = true;
      got = k.shieldT > 3 ? "repair" : k.hp < 75 && Math.random() < 0.65 ? "repair" : "shield";
    }
  }
  const ammoTxt = giveLoot(sim, k, got, tier);
  if (kind === "surprise") {
    /* sunehra Mystery Box, loot level ke saath vehicle transform:
       Lv1 OCTO 8s, Lv2 OCTO 10s + shield, Lv3 KHATARNAK BEAST 10s (ram damage) */
    const beast = tier >= 2;
    k.hp = Math.min(100, k.hp + (beast ? 40 : 25));
    if (beast) { k.beastT = 10; k.octoT = 0; }
    else { k.octoT = tier === 1 ? 10 : 8; k.beastT = 0; if (tier === 1) k.shieldT = Math.max(k.shieldT, 4); }
    sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: `Mystery Box Lv${tier + 1}: ${PICK_LABEL[got]}${ammoTxt}!`, color: GOLD });
    sim.events.push({ k: "banner", text: beast ? "BEAST RIDER! 10s" : `OCTO RIDER! ${tier === 1 ? 10 : 8}s`, color: beast ? "#FF3355" : "#C084FC", a: k.idx });
    sim.events.push({ k: beast ? "beast" : "octo", x: k.x, z: k.z, a: k.idx });
    return;
  }
  sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: `${comeback ? "Comeback Gift" : "Gift"} Lv${tier + 1}: ${PICK_LABEL[got]}${ammoTxt}!`, color: PICK_COLOR[got] });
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
  if ((sim.tadgaStage === 0 && sim.timeLeft <= sim.duration * 95 / 180) || (sim.tadgaStage === 1 && sim.timeLeft <= sim.duration * 32 / 180)) {
    sim.tadgaStage++; sim.tadgaT = sim.tadgaStage === 1 ? 22 : 16;
    sim.events.push({ k: "surge", r: sim.tadgaT });
  }
  if (sim.timeLeft <= 0) { sim.timeLeft = 0; sim.phase = "over"; sim.events.push({ k: "over" }); return; }
  const D = DIFF[sim.diff];
  for (const k of sim.karts) {
    k.fireCd -= dt; k.ramCd -= dt; k.hornCd -= dt; k.portalCd -= dt;
    if (k.shieldT > 0) k.shieldT -= dt;
    if (k.boostT > 0) k.boostT -= dt;
    if (k.magnetT > 0) k.magnetT -= dt;
    if (k.octoT > 0) k.octoT -= dt;
    if (k.beastT > 0) k.beastT -= dt;
    if (k.emoteT > 0) { k.emoteT -= dt; if (k.emoteT <= 0) k.emote = -1; }
    if (k.streakT > 0) { k.streakT -= dt; if (k.streakT <= 0) k.streak = 0; }
    if (!k.alive) { k.respawnT -= dt; if (k.respawnT <= 0) respawn(sim, k); continue; }
    if (k.bot) botThink(sim, k, dt);
    const inp = k.input;
    /* bot unstuck: reverse out if barely moving */
    if (k.bot) {
      if (k.unstuckT > 0) { k.unstuckT -= dt; inp.mx = -Math.cos(k.angle); inp.my = -Math.sin(k.angle); inp.drift = false; }
      else if (Math.hypot(k.vx, k.vz) < 55 && sim.elapsed > 3) { k.stuckT += dt; if (k.stuckT > 0.45) { k.unstuckT = 0.6; k.stuckT = 0; } }
      else k.stuckT = 0;
    }
    /* steering smoothing ~0.1s */
    const smA = 1 - Math.exp(-dt / 0.1);
    k.smMx += (inp.mx - k.smMx) * smA; k.smMy += (inp.my - k.smMy) * smA;
    inp.mx = k.smMx; inp.my = k.smMy;
    const mag = Math.min(1, Math.hypot(inp.mx, inp.my));
    const speed = Math.hypot(k.vx, k.vz);
    const surface = surfaceFor(sim.map, k.lvl); /* deck asphalt / tunnel concrete / ground theme */
    let throttle = 0.85; /* auto-accelerate: kart always moves forward on its own */
    if (inp.steer !== 0 || inp.gas || inp.brake) {
      /* player controls: steer turns the kart directly, gas = full forward,
         brake = reverse. (Old code chased a camera-relative target heading,
         so holding steer/pedal spun the kart in place.) */
      const trN = physTurnRate({ mode: "direct", drifting: false, grounded: k.grounded, surface, speed });
      const trD = physTurnRate({ mode: "direct", drifting: true, grounded: k.grounded, surface, speed });
      const turnRate = trN + (trD - trN) * k.driftBlend; /* drift turn gradual */
      /* steer ease: dabane par naram, chhodne par tez wapas */
      k.smSteer += (inp.steer - k.smSteer) * (1 - Math.exp(-dt / (inp.steer !== 0 ? 0.045 : 0.04)));
      if (Math.abs(k.smSteer) < 0.002 && inp.steer === 0) k.smSteer = 0;
      k.angle += k.smSteer * turnRate * dt * ((k.vx * Math.cos(k.angle) + k.vz * Math.sin(k.angle)) < -20 ? -1 : 1);
      k.steer = k.smSteer;
      throttle = inp.brake ? -0.6 : inp.gas ? 1 : 0.88;
    } else if (mag > 0.12) {
      const want = Math.atan2(inp.my, inp.mx);
      const diff = angDiff(want, k.angle);
      const trN = physTurnRate({ mode: "chase", drifting: false, grounded: k.grounded, surface, speed });
      const trD = physTurnRate({ mode: "chase", drifting: true, grounded: k.grounded, surface, speed });
      const turnRate = trN + (trD - trN) * k.driftBlend;
      const turn = clamp(diff, -turnRate * dt, turnRate * dt);
      k.angle += turn; k.steer = clamp(diff, -1, 1);
      throttle = Math.abs(diff) > 2.45 ? -0.42 : mag;
    } else { k.smSteer += (0 - k.smSteer) * (1 - Math.exp(-dt / 0.055)); if (Math.abs(k.smSteer) < 0.002) k.smSteer = 0; k.steer = k.smSteer; }
    const drifting = inp.drift && k.grounded && (k.driftT > 0 ? speed > 110 : speed > 170 && (Math.abs(k.steer) > 0.15 || k.bot));
    k.driftBlend += ((drifting ? 1 : 0) - k.driftBlend) * (1 - Math.exp(-dt / 0.13));
    if (k.driftBlend < 0.01 && !drifting) k.driftBlend = 0;
    /* gas/brake/throttle gradual: pedal dabte hi speed jump nahi */
    k.smGas += ((inp.gas && !k.bot ? 1 : 0) - k.smGas) * (1 - Math.exp(-dt / 0.35));
    k.smThrottle += (throttle - k.smThrottle) * (1 - Math.exp(-dt / (inp.brake ? 0.1 : 0.08)));
    throttle = k.smThrottle;
    const ca0 = Math.cos(k.angle), sa0 = Math.sin(k.angle);
    const slipAngle = Math.atan2(-k.vx * sa0 + k.vz * ca0, Math.abs(k.vx * ca0 + k.vz * sa0) + 1);
    { const dr = updateDrift({ charge: k.driftCharge, drifting, grounded: k.grounded, slipAngle, steer: k.steer, speed, dt });
      k.driftCharge = dr.charge;
      if (dr.releasedBoost > 0) { k.boostT = Math.max(k.boostT, dr.releasedBoost); sim.events.push({ k: "driftboost", x: k.x, z: k.z, a: k.idx }); } }
    k.driftT = drifting ? k.driftT + dt : 0;
    /* slope along heading (same-level samples only, deck edge != slope) */
    let slope = 0;
    if (k.grounded) {
      const fh = groundHeight(sim.map, k.x + ca0 * 48, k.z + sa0 * 48, k.lvl, k.y);
      const bh = groundHeight(sim.map, k.x - ca0 * 48, k.z - sa0 * 48, k.lvl, k.y);
      if (fh.l === bh.l && Math.abs(fh.y - bh.y) < 40) slope = (fh.y - bh.y) / 96;
    }
    const drive = stepDrive({ vx: k.vx, vz: k.vz, angle: k.angle, throttle,
      boost: k.boostT > 0, boostMul: 1 + 0.52 * k.smGas, octo: k.octoT > 0 || k.beastT > 0, botSpeedMul: k.bot ? D.speed : 1,
      drifting, driftBlend: k.driftBlend, grounded: k.grounded, surface, slope, dt });
    k.vx = drive.vx; k.vz = drive.vz;
    const f = drive.forward;
    const prevX = k.x, prevZ = k.z, wasGrounded = k.grounded;
    { /* collision resolves after EVERY substep (moveKartSubsteps), not once
         at the end position — boost+knockback can no longer tunnel a thin
         rail. Walls filtered by current level/height; the later wall pass
         stays as a safety net after the height/lvl update. */
      const walls = allWalls(sim.map).filter((w) => {
        if (!wallApplies(w, k.lvl)) return false;
        const baseY = w.l === 1 ? DECK_Y : w.l === 2 ? TUN_Y : w.l === 3 ? Math.min(k.y, DECK_Y) : w.l === 4 ? Math.max(k.y, TUN_Y) : 0;
        return k.y <= baseY + 80;
      });
      const mv = moveKartSubsteps({ x: k.x, z: k.z, vx: k.vx, vz: k.vz,
        kbx: k.kbx, kbz: k.kbz, dt, bounds: HALF - WALL - 26, walls });
      k.x = mv.x; k.z = mv.z; k.vx = mv.vx; k.vz = mv.vz; k.kbx = mv.kbx; k.kbz = mv.kbz;
      const kb = decayKnockback({ x: k.kbx, z: k.kbz }, dt, surface, k.grounded);
      k.kbx = kb.x; k.kbz = kb.z; }
    /* player unstuck assist — HAR level par (ground/deck/tunnel): block/rail
       mein pin ho toh sabse khuli disha sample karke wahan shove karo */
    if (!k.bot) {
      if (k.unstuckT > 0) k.unstuckT -= dt;
      else if (throttle > 0.4 && sim.elapsed > 2 && k.grounded && Math.hypot(k.x - k.lastX, k.z - k.lastZ) < 40) {
        k.stuckT += dt;
        if (k.stuckT > 0.6) {
          k.stuckT = 0; k.unstuckT = 1.4;
          let bestA = k.angle + Math.PI, bestScore = -Infinity;
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const px = k.x + Math.cos(a) * 170, pz = k.z + Math.sin(a) * 170;
            if (Math.abs(px) > HALF - WALL - 40 || Math.abs(pz) > HALF - WALL - 40) continue;
            const gh = groundHeight(sim.map, px, pz, k.lvl, k.y);
            if (gh.y - k.y > 52) continue; /* unchi deewar/ramp-side disha nahi */
            let clear = 0;
            for (const w of allWalls(sim.map)) {
              if (!wallApplies(w, k.lvl)) continue;
              if (Math.abs(px - w.x) < w.w / 2 + 34 && Math.abs(pz - w.z) < w.d / 2 + 34) { clear = -1; break; }
            }
            if (clear < 0) continue;
            for (const o of sim.karts) { if (o.idx !== k.idx && o.alive && Math.hypot(px - o.x, pz - o.z) < 150) { clear = -1; break; } }
            if (clear < 0) continue;
            /* reverse-of-facing aur centre ki taraf halki preference */
            const score = Math.cos(angDiff(a, k.angle + Math.PI)) * 0.6
              + Math.cos(angDiff(a, Math.atan2(-k.z, -k.x))) * 0.4 - Math.abs(gh.y - k.y) / 300;
            if (score > bestScore) { bestScore = score; bestA = a; }
          }
          k.angle += clamp(angDiff(bestA, k.angle), -0.9, 0.9); k.smSteer = 0; k.smMx = 0; k.smMy = 0;
          k.vx = Math.cos(bestA) * 330; k.vz = Math.sin(bestA) * 330; k.lastX = k.x; k.lastZ = k.z;
          sim.events.push({ k: "land", x: k.x, z: k.z, a: k.idx });
        }
      } else { k.stuckT = 0; k.lastX = k.x; k.lastZ = k.z; }
    }
    k.wheelSpin += (f * dt) / 17;
    /* ===== multi-level height: ramp par smooth chadhai/utrai, deck se
       drop-gap/jump par girna, tunnel roof se takrana — lvl hint se overlap
       resolve hota hai (deck ke neeche ground, tunnel ke upar ground). ===== */
    let fl = groundHeight(sim.map, k.x, k.z, k.lvl, k.y);
    if (fl.y - k.y > 52 && k.vy <= 0) {
      /* side se deck/ramp ke unche hisse par snap-up nahi — kinare ke saath
         SLIDE karo (ek axis rakho), corner par peeche eject; purana full
         revert kart ko kinare par pin kar deta tha (Sugar ramp-edge stuck) */
      const tryX = groundHeight(sim.map, k.x, prevZ, k.lvl, k.y);
      const tryZ = groundHeight(sim.map, prevX, k.z, k.lvl, k.y);
      if (tryX.y - k.y <= 52) { k.z = prevZ; k.vz = 0; fl = tryX; }
      else if (tryZ.y - k.y <= 52) { k.x = prevX; k.vx = 0; fl = tryZ; }
      else {
        k.x = prevX; k.z = prevZ;
        const sp = Math.hypot(k.vx, k.vz);
        if (sp > 20) { k.vx = (-k.vx / sp) * 210; k.vz = (-k.vz / sp) * 210; }
        else { const dc = Math.hypot(k.x, k.z) || 1; k.vx = (-k.x / dc) * 210; k.vz = (-k.z / dc) * 210; }
        fl = groundHeight(sim.map, k.x, k.z, k.lvl, k.y);
      }
    }
    { const jt = jumpTimers({ coyote: k.coyote, buffer: k.jumpBuffer, grounded: wasGrounded, jumpPressed: inp.jump && !k.jumpHeld, dt });
      k.coyote = jt.coyote; k.jumpBuffer = jt.buffer;
      if (jt.fire) { k.vy = jumpVelocity(f); k.grounded = false; sim.events.push({ k: "jump", x: k.x, z: k.z, a: k.idx }); } }
    k.jumpHeld = inp.jump;
    if (k.vy > 0 || k.y > fl.y + 0.5) {
      const crest = wasGrounded && k.vy <= 0
        ? crestLaunch({ prevGroundY: k.prevGroundY, groundY: fl.y, forwardSpeed: f, slopeAngle: Math.atan(slope), dt })
        : { airborne: false, vy: 0 };
      if (wasGrounded && k.vy <= 0 && !crest.airborne && k.y - fl.y < 30) {
        k.y = fl.y; k.vy = 0; k.lvl = fl.l; k.grounded = true; /* downhill ramp par chipke raho, hawa mein nahi */
      } else {
        if (crest.airborne && crest.vy > 0) k.vy = crest.vy; /* ramp crest launch */
        const vs = stepVertical({ y: k.y, vy: k.vy, groundY: fl.y, dt });
        k.y = vs.y; k.vy = vs.vy; k.grounded = vs.grounded;
        if (fl.l === 2 && !fl.ramp && k.y > TUN_Y + 108) { k.y = TUN_Y + 108; if (k.vy > 0) k.vy = 0; k.grounded = false; } /* tunnel roof */
        if (vs.grounded) {
          if (vs.landImpact > 260) sim.events.push({ k: "land", x: k.x, z: k.z, a: k.idx });
          const keep = landingSpeedKeep(vs.landImpact); k.vx *= keep; k.vz *= keep;
          k.lvl = fl.l;
        }
      }
    } else { k.y = fl.y; k.vy = 0; k.lvl = fl.l; k.grounded = true; }
    if (k.grounded) k.prevGroundY = k.y;
    /* walls */
    const lim = HALF - WALL - 26;
    if (k.x > lim) { k.x = lim; const b = bounceVelocity({ vx: k.vx, vz: k.vz, nx: -1, nz: 0 }); k.vx = b.vx; k.vz = b.vz; if (k.kbx > 0) k.kbx = -k.kbx * PHYS.wallRestitution; }
    if (k.x < -lim) { k.x = -lim; const b = bounceVelocity({ vx: k.vx, vz: k.vz, nx: 1, nz: 0 }); k.vx = b.vx; k.vz = b.vz; if (k.kbx < 0) k.kbx = -k.kbx * PHYS.wallRestitution; }
    if (k.z > lim) { k.z = lim; const b = bounceVelocity({ vx: k.vx, vz: k.vz, nx: 0, nz: -1 }); k.vx = b.vx; k.vz = b.vz; if (k.kbz > 0) k.kbz = -k.kbz * PHYS.wallRestitution; }
    if (k.z < -lim) { k.z = -lim; const b = bounceVelocity({ vx: k.vx, vz: k.vz, nx: 0, nz: 1 }); k.vx = b.vx; k.vz = b.vz; if (k.kbz < 0) k.kbz = -k.kbz * PHYS.wallRestitution; }
    /* level walls: AABB collision — rail/tunnel-deewar/block/pillar, saath-saath slide.
       Jump karke rail ke upar se drop-shortcut allowed hai (unchaai par wall skip). */
    for (const w of allWalls(sim.map)) {
      if (!wallApplies(w, k.lvl)) continue;
      const baseY = w.l === 1 ? DECK_Y : w.l === 2 ? TUN_Y : w.l === 3 ? Math.min(k.y, DECK_Y) : w.l === 4 ? Math.max(k.y, TUN_Y) : 0;
      if (k.y > baseY + 80) continue;
      const hit = resolveCircleAabb({ x: k.x, z: k.z, radius: PHYS.kartRadius, box: w });
      if (hit) {
        k.x = hit.x; k.z = hit.z;
        const b = bounceVelocity({ vx: k.vx, vz: k.vz, nx: hit.nx, nz: hit.nz });
        k.vx = b.vx; k.vz = b.vz;
        const kb = bounceVelocity({ vx: k.kbx, vz: k.kbz, nx: hit.nx, nz: hit.nz });
        k.kbx = kb.vx; k.kbz = kb.vz;
      }
    }
    if (inp.horn && k.hornCd <= 0) {
      k.hornCd = 1.2; k.emote = Math.floor(Math.random() * EMOTE_COUNT); k.emoteT = 1.8;
      sim.events.push({ k: "horn", x: k.x, z: k.z, a: k.idx });
    }
    if (inp.swap && !k.swapHeld) swapWeapons(sim, k);
    k.swapHeld = !!inp.swap;
    if (inp.fire && k.fireCd <= 0) fireWeapon(sim, k);
  }
  /* kart vs kart */
  for (let i = 0; i < sim.karts.length; i++) for (let j = i + 1; j < sim.karts.length; j++) {
    const a = sim.karts[i], b = sim.karts[j];
    if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 55) continue;
    const hit = kartKartCollision(a, b);
    if (hit) {
      a.x = hit.a.x; a.z = hit.a.z; a.vx = hit.a.vx; a.vz = hit.a.vz;
      b.x = hit.b.x; b.z = hit.b.z; b.vx = hit.b.vx; b.vz = hit.b.vz;
      if ((a.boostT > 0 || a.beastT > 0) && hit.impact > (a.beastT > 0 ? 180 : 240) && a.ramCd <= 0) { a.ramCd = 0.9; damage(sim, b, a.beastT > 0 ? 24 : 18, a.idx, hit.nx * (a.beastT > 0 ? 560 : 420), hit.nz * (a.beastT > 0 ? 560 : 420)); }
      if ((b.boostT > 0 || b.beastT > 0) && hit.impact > (b.beastT > 0 ? 180 : 240) && b.ramCd <= 0) { b.ramCd = 0.9; damage(sim, a, b.beastT > 0 ? 24 : 18, b.idx, -hit.nx * (b.beastT > 0 ? 560 : 420), -hit.nz * (b.beastT > 0 ? 560 : 420)); }
    }
  }
  /* kart-kart push ke baad wall re-resolve: bot player ko deewar me dhakele to
     wapas bahar, wedge ping-pong band */
  for (const k of sim.karts) {
    if (!k.alive) continue;
    const lim2 = HALF - WALL - 26;
    k.x = clamp(k.x, -lim2, lim2); k.z = clamp(k.z, -lim2, lim2);
    for (const w of allWalls(sim.map)) {
      if (!wallApplies(w, k.lvl)) continue;
      const baseY = w.l === 1 ? DECK_Y : w.l === 2 ? TUN_Y : w.l === 3 ? Math.min(k.y, DECK_Y) : w.l === 4 ? Math.max(k.y, TUN_Y) : 0;
      if (k.y > baseY + 80) continue;
      const hit = resolveCircleAabb({ x: k.x, z: k.z, radius: PHYS.kartRadius, box: w });
      if (hit) { k.x = hit.x; k.z = hit.z; }
    }
  }
  /* projectiles */
  const dead = new Set<Proj>();
  for (const p of sim.projs) {
    p.life -= dt;
    if (p.life <= 0) { dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 110, 34, p.owner, false, p.y); else if (p.kind === "mine") explode(sim, p.x, p.z, 185, 45, p.owner, true, p.y - 12); continue; }
    if (p.kind === "rocket") {
      const owner = sim.karts[p.owner];
      let best: Kart | null = null, bd = 600 ** 2;
      for (const o of sim.karts) {
        if (o.idx === p.owner || !o.alive || Math.abs(o.y + 30 - p.y) > 90) continue; /* rocket doosre level ko nahi dhoondhta */
        const d = dist2(p.x, p.z, o.x, o.z);
        const toA = Math.atan2(o.z - p.z, o.x - p.x);
        if (d < bd && Math.abs(angDiff(toA, p.angle)) < 1.15) { bd = d; best = o; } /* sirf saamne cone mein lock */
      }
      if (best) {
        const want = Math.atan2(best.z - p.z, best.x - p.x);
        p.angle += clamp(angDiff(want, p.angle), -1.9 * dt, 1.9 * dt);
      }
      const sp = Math.min(660, Math.hypot(p.vx, p.vz) + 560 * dt);
      p.vx = Math.cos(p.angle) * sp; p.vz = Math.sin(p.angle) * sp;
      if (owner && Math.random() < 0.7) sim.events.push({ k: "smoke", x: p.x, z: p.z });
    }
    if (p.kind === "mine") {
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.y += p.vy * dt; p.vy -= PHYS.gravity * dt;
      const mf = groundHeight(sim.map, p.x, p.z, p.y > 80 ? 1 : p.y < -60 ? 2 : 0, p.y).y + 12;
      if (p.y <= mf) { /* impact = instant explosion, damage right now */
        dead.add(p); explode(sim, p.x, p.z, 185, 45, p.owner, true, mf - 12); continue;
      }
    } else { p.x += p.vx * dt; p.z += p.vz * dt; }
    if (Math.abs(p.x) > HALF - WALL || Math.abs(p.z) > HALF - WALL) {
      dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 110, 34, p.owner, false, p.y); continue;
    }
    let hitObs = false;
    /* goli apne level ki deewar par rukegi — chhupna asli kaam karega */
    if (!hitObs) for (const w of allWalls(sim.map)) {
      const baseY = w.l === 1 || w.l === 3 ? DECK_Y : w.l === 2 || w.l === 4 ? TUN_Y : 0;
      const topY = w.l === 3 ? DECK_Y + 45 : w.l === 4 ? 30 : baseY + 95;
      if (p.y < baseY - 15 || p.y > topY) continue;
      if (Math.abs(p.x - w.x) < w.w / 2 + 6 && Math.abs(p.z - w.z) < w.d / 2 + 6) { hitObs = true; break; }
    }
    if (hitObs) { dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 110, 34, p.owner, false, p.y); else if (p.kind === "mine") explode(sim, p.x, p.z, 185, 45, p.owner, true, p.y - 12); else sim.events.push({ k: "spark", x: p.x, z: p.z }); continue; }
    for (const k of sim.karts) {
      if (!k.alive) continue;
      if (p.kind === "mine") {
        if ((k.idx === p.owner && p.life > 0.95) || Math.abs(k.y + 30 - p.y) > 75) continue;
        if (dist2(p.x, p.z, k.x, k.z) < 54 ** 2) { dead.add(p); explode(sim, p.x, p.z, 185, 45, p.owner, true, p.y - 12); break; }
      } else {
        if (k.idx === p.owner || Math.abs(k.y + 30 - p.y) > 68) continue;
        if (dist2(p.x, p.z, k.x, k.z) < 40 ** 2) {
          dead.add(p);
          if (p.kind === "rocket") explode(sim, p.x, p.z, 110, 34, p.owner, false, p.y);
          else damage(sim, k, p.dmg, p.owner, p.vx * 0.06, p.vz * 0.06);
          break;
        }
      }
    }
  }
  if (dead.size) sim.projs = sim.projs.filter((p) => !dead.has(p));
  /* pickups: magnet pull, collect, respawn */
  for (const p of sim.pickups) {
    if (!p.active) {
      p.respawnT -= dt;
      if (p.respawnT <= 0) {
        p.active = true;
        if (p.kind === "surprise") {
          const spot = MAPS[sim.map].picks[Math.floor(Math.random() * MAPS[sim.map].picks.length)];
          p.x = spot.x; p.z = spot.z; p.lvl = spot.l; p.y = lvlY(spot.l); /* Rahasya Box hamesha reachable gift spot par, kisi bhi level */

        } else if (Math.random() < 0.35) {
          const pool: PickupKind[] = ["rocket", "mine", "mg", "dhol", "shield", "boost", "magnet", "repair"];
          p.kind = pool[Math.floor(Math.random() * pool.length)];
        }
        if (p.kind !== "surprise") { p.x = p.hx; p.z = p.hz; p.lvl = p.hlvl; p.y = lvlY(p.hlvl); }
      }
      continue;
    }
    for (const k of sim.karts) {
      if (!k.alive) continue;
      const d = Math.sqrt(dist2(p.x, p.z, k.x, k.z));
      if (k.magnetT > 0 && d < 310 && d > 56 && Math.abs(k.y - p.y) < 85) {
        p.x += ((k.x - p.x) / d) * 400 * dt; p.z += ((k.z - p.z) / d) * 400 * dt;
      }
      if (d < 82 && Math.abs(k.y - p.y) < 85) { /* gift sirf apne level se lootega */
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
function skyTexture(theme: MapId = "snow") {
  const pal = theme === "desert"
    ? { top: "#2F86D8", mid: "#7FC4E8", low: "#F6D9A8", bot: "#FFE9C4", cloud: "rgba(255,244,220,.82)", haze: "rgba(246,201,140,.38)" }
    : theme === "candy"
    ? { top: "#7C6CF0", mid: "#C4A8F5", low: "#F9C6E0", bot: "#FFE4F1", cloud: "rgba(255,240,248,.88)", haze: "rgba(249,168,212,.35)" }
    : { top: "#1E9BF0", mid: "#56C2FF", low: "#AEE6FF", bot: "#E8F8FF", cloud: "rgba(255,255,255,.85)", haze: "rgba(255,255,255,.35)" };
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, pal.top); gr.addColorStop(0.45, pal.mid);
  gr.addColorStop(0.78, pal.low); gr.addColorStop(1, pal.bot);
  g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
  const sun = g.createRadialGradient(760, 110, 10, 760, 110, 190);
  sun.addColorStop(0, "rgba(255,246,190,.95)"); sun.addColorStop(0.25, "rgba(255,224,130,.55)");
  sun.addColorStop(1, "rgba(255,224,130,0)"); g.fillStyle = sun; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = pal.cloud;
  for (let i = 0; i < 26; i++) { const x = (i * 173) % 1024, y = 60 + (i * 67) % 240, r = 26 + (i % 4) * 16;
    for (const [dx, dy, rr] of [[0, 0, r], [r * 0.9, 6, r * 0.7], [-r * 0.9, 8, r * 0.65]] as const) {
      g.beginPath(); g.ellipse(x + dx, y + dy, rr, rr * 0.42, 0, 0, 7); g.fill(); } }
  g.fillStyle = pal.haze; g.fillRect(0, 430, 1024, 82);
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
function emblemTexture(idx: number, accent: string) {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = accent; g.strokeStyle = accent; g.lineWidth = 13; g.lineJoin = "round"; g.lineCap = "round";
  g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 7; g.shadowOffsetY = 5;
  if (idx === 0) { /* crown */
    g.beginPath(); g.moveTo(38, 188); g.lineTo(48, 84); g.lineTo(96, 138); g.lineTo(128, 58); g.lineTo(160, 138); g.lineTo(208, 84); g.lineTo(218, 188); g.closePath(); g.fill();
    g.fillRect(38, 196, 180, 20);
    for (const x of [48, 128, 208]) { g.beginPath(); g.arc(x, x === 128 ? 46 : 72, 15, 0, 7); g.fill(); }
  } else if (idx === 1) { /* flame */
    g.beginPath(); g.moveTo(128, 22);
    g.bezierCurveTo(150, 84, 214, 104, 208, 166); g.bezierCurveTo(203, 218, 168, 238, 128, 238);
    g.bezierCurveTo(82, 238, 48, 212, 52, 164); g.bezierCurveTo(55, 126, 84, 108, 92, 74);
    g.bezierCurveTo(106, 104, 122, 112, 130, 96); g.bezierCurveTo(136, 72, 128, 46, 128, 22); g.fill();
    g.fillStyle = "#FFD23F"; g.beginPath(); g.moveTo(128, 132);
    g.bezierCurveTo(152, 160, 168, 176, 162, 202); g.bezierCurveTo(156, 226, 102, 226, 96, 200);
    g.bezierCurveTo(92, 176, 112, 156, 128, 132); g.fill();
  } else if (idx === 2) { /* circuit */
    for (const [x1, y1, x2, y2] of [[128,128,128,52],[128,128,52,128],[128,128,204,128],[128,128,76,204],[128,128,180,204]] as const) {
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.beginPath(); g.arc(x2, y2, 17, 0, 7); g.fill();
    }
    g.beginPath(); g.arc(128, 128, 30, 0, 7); g.fill();
    g.fillStyle = "#0B1626"; g.beginPath(); g.arc(128, 128, 15, 0, 7); g.fill();
  } else if (idx === 3) { /* lightning */
    g.beginPath(); g.moveTo(152, 18); g.lineTo(66, 146); g.lineTo(118, 146); g.lineTo(96, 238); g.lineTo(196, 104); g.lineTo(140, 104); g.closePath(); g.fill();
  } else if (idx === 4) { /* sakura */
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.save(); g.translate(128 + Math.cos(a) * 56, 128 + Math.sin(a) * 56); g.rotate(a + Math.PI / 2);
      g.beginPath(); g.ellipse(0, 0, 42, 62, 0, 0, 7); g.fill(); g.restore();
    }
    g.fillStyle = "#FF5C9E"; g.beginPath(); g.arc(128, 128, 30, 0, 7); g.fill();
    g.fillStyle = "#FFF3B0"; g.beginPath(); g.arc(128, 128, 14, 0, 7); g.fill();
  } else { /* dragon swirl + spikes */
    g.beginPath(); g.arc(128, 136, 72, Math.PI * 0.15, Math.PI * 1.75); g.lineWidth = 30; g.stroke();
    g.beginPath(); g.moveTo(196, 62); g.lineTo(232, 116); g.lineTo(178, 112); g.closePath(); g.fill();
    for (let i = 0; i < 4; i++) {
      const x = 74 + i * 36;
      g.beginPath(); g.moveTo(x, 78 - i * 8); g.lineTo(x + 16, 30 - i * 4); g.lineTo(x + 30, 80 - i * 8); g.closePath(); g.fill();
    }
    g.beginPath(); g.arc(128, 136, 26, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
type KartMesh = {
  group: THREE.Group; body: THREE.Group; wheels: THREE.Group[]; frontPivots: THREE.Group[];
  paint: THREE.MeshStandardMaterial[]; paintKey: string; glowMat: THREE.MeshBasicMaterial;
  shield: THREE.Mesh; flames: THREE.Mesh[]; nameSprite: THREE.Sprite; nameCanvas: HTMLCanvasElement;
  nameKey: string; nameHp: number; nameMe: boolean; nameColor: string; emoteSprite: THREE.Sprite; emoteKey: number; prevY: number; squash: number; pop: number;
  octo: THREE.Group; octoOn: boolean; beast: THREE.Group; beastOn: boolean; normalParts: THREE.Object3D[]; roll: number; pitch: number;
  mounts: Record<Exclude<Weapon, "none">, BuiltWeaponMount>; fireT: number; prevAmmo: number; prevWeapon: Weapon;
};
type ProjView = { x: number; z: number; y: number; kind: "bullet" | "rocket" | "mine"; angle: number; owner: number };
type PickView = { x: number; z: number; y: number; kind: PickupKind; active: boolean };

class Scene3D {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera: THREE.PerspectiveCamera;
  karts: KartMesh[] = []; pickups: { group: THREE.Group; holder: THREE.Group; ring: THREE.Mesh; glow: THREE.Sprite; kind: string }[] = [];
  projPool: { group: THREE.Group; parts: Partial<Record<ProjView["kind"], BuiltProjectile>> }[] = [];
  shockwaves: { blast: BuiltShockwave; t: number }[] = [];
  platform: THREE.Mesh; floorMat: THREE.MeshStandardMaterial | null = null; floorTex = {} as Record<MapId, THREE.Texture>; mapTheme: MapId = "snow"; themeGroups: Record<string, THREE.Group> = {}; mapGroups = {} as Record<MapId, THREE.Group>; themeDecor = {} as Record<MapId, THREE.Group>; roofMats = {} as Record<MapId, THREE.MeshStandardMaterial>; tunWallMats = {} as Record<MapId, THREE.MeshStandardMaterial>; ceilMats = {} as Record<MapId, THREE.MeshStandardMaterial>; skyMat: THREE.MeshBasicMaterial | null = null; skyTex = {} as Record<MapId, THREE.Texture>; waterMat: THREE.MeshStandardMaterial | null = null; aoMat: THREE.MeshBasicMaterial | null = null; topView = false; freeCam: { p: THREE.Vector3; l: THREE.Vector3 } | null = null; menuBackdrop!: THREE.Mesh; arenaObjects: {o:THREE.Object3D;vis:boolean}[] = []; trailMesh!: THREE.InstancedMesh; trailTArr=new Float32Array(180).fill(1); trailHead=0; trailT=0; private trailM=new THREE.Matrix4(); private trailQ=new THREE.Quaternion(); private trailE=new THREE.Euler(); private trailC=new THREE.Color();
  sun: THREE.DirectionalLight; camHeading = 0; camPos = new THREE.Vector3(250, 190, 1560);
  fov = 58; shake = 0; camPull = 0; private renderPos = new THREE.Vector3(); time = 0; mobile = false; pixelRatio = 1; viewW = 844; viewH = 390;
  /* quality ladder: 0 high / 1 medium / 2 low / 3 potato (DPR+shadow+particles) */
  qualityTier = 0; private basePixelRatio = 1; private particleScale = 1;
  decorSprites: THREE.Sprite[] = []; private lastMenuState: boolean | null = null;
  pickupBlobs!: THREE.InstancedMesh; private blobM = new THREE.Matrix4(); private blobQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  private pickupCache = new Map<string, THREE.Group>();
  private projTemplate: THREE.Group | null = null;
  private blobGeo: THREE.BufferGeometry | null = null; private blobMat: THREE.Material | null = null;
  private wheelKey = ""; private wheelIdx = -1; private trailTick = false;
  private qUpStreak = 0; private qChangedAt = 0;
  private tmpA = new THREE.Vector3(); private tmpB = new THREE.Vector3(); private sunCell = "";
  private burstC = new THREE.Color(); private trailEndC = new THREE.Color(0xadb4f2);
  private pPosAttr!: THREE.BufferAttribute; private pColAttr!: THREE.BufferAttribute; private pSizeAttr!: THREE.BufferAttribute;
  private pAttrDirty = false;
  pGeo: THREE.BufferGeometry; pPos: Float32Array; pCol: Float32Array; pSize: Float32Array;
  pVel: Float32Array; pLife: Float32Array; pMax: Float32Array; pGrav: Float32Array; pHead = 0;
  rings: { mesh: THREE.Mesh; t: number; maxR: number }[] = [];
  puffs: { sprite: THREE.Sprite; t: number; life: number; grow: number }[] = [];
  glowTex: THREE.Texture; emoteTex = new Map<string, THREE.Texture>();
  constructor(container: HTMLElement) {
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 820 && window.matchMedia("(pointer:coarse)").matches; /* chhoti desktop window mobile nahi — DPR 1.75 milega */
    this.mobile = mobile;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", stencil: false, alpha: false });
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2); this.pixelRatio = Math.min(this.basePixelRatio, mobile ? 1.5 : 1.75); this.qualityTier = 1; /* initial DPR cap: mobile 1.5 / desktop 1.75 = ladder tier 1; tier 0 (mobile 1.75 / desktop 2) adaptQuality tabhi dega jab FPS headroom prove ho — sharp bina lag risk */
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = !mobile; /* mobile: blob shadows only, shadow sampling bhi off */
    this.renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(58, 1, 5, 4500);
    this.scene.background = new THREE.Color(0x79c7ff);
    { const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.35; pmrem.dispose(); } /* clearcoat showroom reflections */
    this.scene.fog = new THREE.Fog(0xcfe9ff, 3400, 6400);
    this.glowTex = radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
    const hemi = new THREE.HemisphereLight(0xeaf7ff, 0x8b8fe0, 1.38);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff6dd, 2.15);
    this.sun.castShadow = !mobile; /* blob shadows keep karts grounded on mobile */
    this.sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -660; sc.right = 660; sc.top = 660; sc.bottom = -660; sc.near = 100; sc.far = 3400;
    this.sun.shadow.bias = -0.0006;
    this.sun.position.set(850, 1500, 520); this.scene.add(this.sun); this.scene.add(this.sun.target);
    const fill = new THREE.DirectionalLight(0xffffff, 0.45);
    fill.position.set(-900, 700, -600); this.scene.add(fill);
    this.platform = this.buildArena(); this.arenaObjects=[...this.scene.children].filter(o=>!(o instanceof THREE.Light) && o!==this.themeGroups.desert && o!==this.themeGroups.candy && o!==this.mapGroups.snow && o!==this.mapGroups.desert && o!==this.mapGroups.candy && o!==this.themeDecor.snow && o!==this.themeDecor.desert && o!==this.themeDecor.candy && !this.decorSprites.includes(o as THREE.Sprite)).map(o=>({o,vis:o.visible}));
    { /* premium showcase stage: deep navy, neon horizon, star specks, podium ring */
      const c=document.createElement("canvas"); c.width=1024; c.height=576; const g=c.getContext("2d")!;
      const grad=g.createLinearGradient(0,0,0,576); grad.addColorStop(0,"#38BDF8"); grad.addColorStop(0.45,"#818CF8"); grad.addColorStop(0.75,"#C084FC"); grad.addColorStop(1,"#F472B6");
      g.fillStyle=grad; g.fillRect(0,0,1024,576);
      for(let i=0;i<220;i++){ g.fillStyle=`rgba(255,255,255,${0.18+((i*37)%50)/100})`; g.beginPath(); g.arc((i*173)%1024,(i*97)%420,2+((i*13)%4)*1.4,0,7); g.fill(); }
      const glow=g.createRadialGradient(512,430,40,512,430,520); glow.addColorStop(0,"rgba(255,214,64,0.55)"); glow.addColorStop(0.55,"rgba(255,122,26,0.22)"); glow.addColorStop(1,"rgba(255,122,26,0)");
      g.fillStyle=glow; g.fillRect(0,0,1024,576);
      g.strokeStyle="rgba(255,255,255,0.4)"; g.lineWidth=2;
      for(let i=0;i<9;i++){ g.beginPath(); g.moveTo(512+(i-4)*46,576); g.lineTo(512+(i-4)*210,392); g.stroke(); }
      g.strokeStyle="rgba(163,230,53,0.5)"; g.lineWidth=3; g.beginPath(); g.moveTo(0,392); g.lineTo(1024,392); g.stroke();
      const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
      this.menuBackdrop=new THREE.Mesh(new THREE.PlaneGeometry(3400,1900),new THREE.MeshBasicMaterial({map:t}));
      this.menuBackdrop.position.set(0,260,240); this.menuBackdrop.visible=false; this.scene.add(this.menuBackdrop);
      const fc=document.createElement("canvas"); fc.width=fc.height=256; const fg=fc.getContext("2d")!;
      fg.fillStyle="#7C3AED"; fg.fillRect(0,0,256,256); fg.strokeStyle="rgba(255,255,255,0.32)"; fg.lineWidth=2;
      fg.strokeRect(1,1,254,254); fg.beginPath(); fg.moveTo(128,0); fg.lineTo(128,256); fg.moveTo(0,128); fg.lineTo(256,128); fg.stroke();
      const ft=new THREE.CanvasTexture(fc); ft.wrapS=ft.wrapT=THREE.RepeatWrapping; ft.repeat.set(22,14); ft.colorSpace=THREE.SRGBColorSpace;
      const mf=new THREE.Mesh(new THREE.PlaneGeometry(3400,2200),new THREE.MeshBasicMaterial({map:ft}));
      mf.rotation.x=-Math.PI/2; mf.position.set(0,1.5,820); mf.visible=false; mf.name="menuFloor"; this.scene.add(mf); (this as unknown as {menuFloor:THREE.Mesh}).menuFloor=mf;
      const podium=new THREE.Group(); podium.position.set(40,3,820); podium.visible=false; podium.name="menuPodium";
      const disc=new THREE.Mesh(new THREE.CircleGeometry(150,44),new THREE.MeshBasicMaterial({color:0x4C1D95}));
      disc.rotation.x=-Math.PI/2; podium.add(disc);
      const ringMat=new THREE.MeshBasicMaterial({color:0xf5b921});
      const ring=new THREE.Mesh(new THREE.RingGeometry(138,150,48),ringMat);
      ring.rotation.x=-Math.PI/2; ring.position.y=1.2; podium.add(ring);
      const ring2=new THREE.Mesh(new THREE.RingGeometry(104,109,48),new THREE.MeshBasicMaterial({color:0x38e8ff,transparent:true,opacity:0.75}));
      ring2.rotation.x=-Math.PI/2; ring2.position.y=1.2; podium.add(ring2);
      this.scene.add(podium); (this as unknown as {menuPodium:THREE.Group;podiumRing:THREE.MeshBasicMaterial}).menuPodium=podium;
      (this as unknown as {podiumRing:THREE.MeshBasicMaterial}).podiumRing=ringMat; }
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = false; });
    /* map depth: flyover/blocks/props asli shadow dein (merged meshes, draw
       budget wahi) — AO/road-plane/glow/tunnel-wall cast nahi karte */
    for (const grp of [this.mapGroups.snow, this.themeDecor.snow, this.themeGroups.desert, this.themeGroups.candy])
      grp?.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const m = o.material as THREE.MeshBasicMaterial;
        if (o.geometry instanceof THREE.PlaneGeometry) return;
        if (m.transparent && m !== (this.roofMats.snow as unknown as THREE.MeshBasicMaterial)) return;
        if (m.isMeshBasicMaterial && m.vertexColors) return; /* glow parts */
        o.castShadow = true;
      });
    for (let i = 0; i < TOTAL; i++) this.karts.push(this.buildKart(KART_COLORS[i], i));
    for (let i = 0; i < 24; i++) this.pickups.push(this.buildPickup());
    this.pickupBlobs = new THREE.InstancedMesh(new THREE.CircleGeometry(51, 24),
      new THREE.MeshBasicMaterial({ color: 0x1e1b4b, transparent: true, opacity: 0.28, depthWrite: false }), 24);
    this.pickupBlobs.frustumCulled = false; this.pickupBlobs.renderOrder = 1;
    { const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < 24; i++) this.pickupBlobs.setMatrixAt(i, zero); }
    this.scene.add(this.pickupBlobs);
    for (let i = 0; i < 44; i++) this.projPool.push(this.buildProj());
    /* particles */
    const N = 800;
    this.pPos = new Float32Array(N * 3); this.pCol = new Float32Array(N * 3);
    this.pSize = new Float32Array(N); this.pVel = new Float32Array(N * 3);
    this.pLife = new Float32Array(N); this.pMax = new Float32Array(N); this.pGrav = new Float32Array(N);
    for (let i = 0; i < N; i++) this.pPos[i * 3 + 1] = -500;
    this.pGeo = new THREE.BufferGeometry();
    this.pPosAttr = new THREE.BufferAttribute(this.pPos, 3);
    this.pColAttr = new THREE.BufferAttribute(this.pCol, 3);
    this.pSizeAttr = new THREE.BufferAttribute(this.pSize, 1);
    this.pGeo.setAttribute("position", this.pPosAttr);
    this.pGeo.setAttribute("aColor", this.pColAttr);
    this.pGeo.setAttribute("aSize", this.pSizeAttr);
    const pMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: "attribute vec3 aColor; attribute float aSize; varying vec3 vC; void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(aSize*430.0/max(1.0,-mv.z),40.0); gl_Position=projectionMatrix*mv; }",
      fragmentShader: "varying vec3 vC; void main(){ vec2 d=gl_PointCoord-0.5; float a=smoothstep(0.5,0.05,length(d)); gl_FragColor=vec4(vC,a*0.55); }",
    });
    const points = new THREE.Points(this.pGeo, pMat);
    points.frustumCulled = false;
    this.scene.add(points);
    const ringGeo = new THREE.RingGeometry(0.82, 1, 40); /* 10 rings, ek geometry */
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(
        ringGeo,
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
    this.trailMesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(14,52),
      new THREE.MeshBasicMaterial({transparent:true,opacity:.24,depthWrite:false}),180);
    this.trailMesh.frustumCulled=false; this.trailMesh.renderOrder=2;
    const zero=new THREE.Matrix4().makeScale(0,0,0);
    for(let i=0;i<180;i++){ this.trailMesh.setMatrixAt(i,zero); this.trailMesh.setColorAt(i,this.trailC.set(0x8a94b8)); }
    this.scene.add(this.trailMesh);
  }
  /* Draw-call cut: static meshes ko material ke hisaab se merge karo.
     keep = subtrees jo alag rehne chahiye (wheels/flames/theme groups...),
     category = naam jo merged mesh par lagega (kart driver vs body — octo
     toggle naam se kaam karta hai), removeInvisible = dead decor jo kabhi
     dikhta hi nahi tha (cliffs/pads/towers/bridge/portals) scene se hatao. */
  vcMats = new Map<string, THREE.Material>();
  mergeStatic(root: THREE.Object3D, opts: { keep?: Set<THREE.Object3D>; category?: (m: THREE.Mesh) => string; removeInvisible?: boolean; keepMats?: Set<THREE.Material>; chunk?: boolean; vcClass?: string } = {}) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    type Bucket = { mat: THREE.Material; geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean; order: number; name: string };
    const buckets = new Map<string, Bucket>();
    const dead: THREE.Object3D[] = [];
    const walk = (o: THREE.Object3D, hidden: boolean) => {
      for (const child of [...o.children]) {
        if (opts.keep?.has(child)) continue;
        const childHidden = hidden || !child.visible;
        if (child instanceof THREE.Mesh) {
          if (childHidden) { if (opts.removeInvisible) dead.push(child); continue; }
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          const rel = new THREE.Matrix4().multiplyMatrices(inv, child.matrixWorld);
          const name = opts.category ? opts.category(child) : "";
          const groups = child.geometry.groups.length && mats.length > 1
            ? child.geometry.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
          for (const g of groups) {
            const mat = mats[g.materialIndex ?? 0];
            let geo = child.geometry.clone();
            if (mats.length > 1 && geo.index) {
              const idx = geo.index.array.slice(g.start, g.start + g.count);
              geo.setIndex(new THREE.BufferAttribute(idx as Uint16Array, 1));
              geo.clearGroups();
            }
            geo.applyMatrix4(rel);
            /* vertex-colour bake: static rang geometry mein, ek shared material —
               kart ke ~40 material-bucket 2-3 mein simat jaate hain. Dynamic
               material (paint/theme, map, transparent) original bucket mein. */
            let bucketMat = mat, bucketKey = mat.uuid;
            const std = mat as THREE.MeshStandardMaterial, bas = mat as THREE.MeshBasicMaterial;
            const bakeable = !opts.keepMats?.has(mat) && !std.map && !mat.transparent &&
              ((mat as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial || (mat as { isMeshPhysicalMaterial?: boolean }).isMeshPhysicalMaterial || (mat as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial);
            if (bakeable) {
              const isStd = !!(mat as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial || !!(mat as { isMeshPhysicalMaterial?: boolean }).isMeshPhysicalMaterial;
              const gloss = isStd && std.roughness < 0.45;
              const mk = opts.vcClass && isStd ? "vc|" + opts.vcClass + "|" + mat.side
                : (isStd ? (gloss ? "vcStdGloss" : "vcStdMatte") : "vcBasic") + "|" + mat.side;
              let vm = this.vcMats.get(mk);
              if (!vm) {
                vm = isStd
                  ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: gloss ? 0.35 : 0.62, metalness: 0.06, side: mat.side })
                  : new THREE.MeshBasicMaterial({ vertexColors: true, side: mat.side });
                this.vcMats.set(mk, vm);
              }
              bucketMat = vm; bucketKey = mk;
              const c = (isStd ? std.color : bas.color).clone();
              if (isStd && std.emissiveIntensity > 0) c.lerp(std.emissive, Math.min(0.6, std.emissiveIntensity));
              const n = geo.attributes.position.count, cols = new Float32Array(n * 3);
              for (let vi = 0; vi < n; vi++) { cols[vi * 3] = c.r; cols[vi * 3 + 1] = c.g; cols[vi * 3 + 2] = c.b; }
              geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
            }
            let chunkKey = "";
            if (opts.chunk && bakeable) { /* quadrant chunks sirf vc buckets; textured road/wall ek draw/material */
              geo.computeBoundingBox();
              const bb = geo.boundingBox!, size = bb.getSize(new THREE.Vector3()).length(), ctr = bb.getCenter(new THREE.Vector3());
              chunkKey = size > 1500 ? "big" : (ctr.x >= 0 ? "E" : "W") + (ctr.z >= 0 ? "S" : "N");
            }
            const key = bucketKey + "|" + name + "|" + child.renderOrder + "|" + chunkKey;
            let b = buckets.get(key);
            if (!b) { b = { mat: bucketMat, geos: [], cast: false, recv: false, order: child.renderOrder, name }; buckets.set(key, b); }
            b.geos.push(geo); b.cast = b.cast || child.castShadow; b.recv = b.recv || child.receiveShadow;
          }
          dead.push(child);
        } else walk(child, childHidden);
      }
    };
    walk(root, false);
    for (const d of dead) { d.parent?.remove(d); if (d instanceof THREE.Mesh) d.geometry.dispose(); }
    for (const b of buckets.values()) {
      let geos = b.geos;
      if (geos.some((g) => !g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      /* attributes sirf position/normal/uv rakho — merge tabhi hota hai jab sab same hon */
      for (const g of geos) for (const a of Object.keys(g.attributes)) if (!["position", "normal", "uv", "color"].includes(a)) g.deleteAttribute(a);
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) { /* merge fail: originals wapas lagao, visual kabhi toote nahi */
        for (const g of geos) { const m = new THREE.Mesh(g, b.mat); m.castShadow = b.cast; m.receiveShadow = b.recv; m.renderOrder = b.order; m.name = b.name; root.add(m); }
        continue;
      }
      const mesh = new THREE.Mesh(merged, b.mat);
      mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.renderOrder = b.order; mesh.name = b.name;
      root.add(mesh);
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
  private unitBox = new THREE.BoxGeometry(1, 1, 1);
  /* shared unit-box scaled per part — mergeStatic bakes it into few draws */
  addBox(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, color: string, rough = 0.6, rx = 0, rz = 0) {
    const m = new THREE.Mesh(this.unitBox, this.mat(color, rough));
    m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.x = rx; m.rotation.z = rz;
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }
  /* one multi-level map: deck+ramps+tunnel+rails+blocks+pillars, merged by
     material with quadrant chunks; tunnel roof separate (fades when inside).
     Only the selected map group is visible — baaki do scene mein draw nahi. */
  aoMaterial(): THREE.MeshBasicMaterial {
    if (!this.aoMat) this.aoMat = new THREE.MeshBasicMaterial({ color: 0x14102e, transparent: true, opacity: 0.16, depthWrite: false });
    return this.aoMat;
  }
  buildMapGroup(id: MapId): THREE.Group {
    const m = MAPS[id], P = m.pal, G = new THREE.Group();
    const roof = new THREE.Group(); G.add(roof);
    const tunnelDress: THREE.Group[] = [];
    const roofMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(P.roof), map: groundTexture(id, { repeat: [2, 2] }), roughness: 0.85, transparent: true, opacity: 1 });
    const ceilMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(id === "desert" ? "#4A3220" : id === "candy" ? "#571C3D" : "#2B2F52"), roughness: 0.92, transparent: true, opacity: 1 });
    this.ceilMats[id] = ceilMat;
    this.roofMats[id] = roofMat;
    const tunWallMat = new THREE.MeshStandardMaterial({ map: wallPanelTexture(id, { repeat: [8, 1] }), roughness: 0.8, transparent: true, opacity: 0.98 });
    this.tunWallMats[id] = tunWallMat;
    const addMatBox = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
      const mm = new THREE.Mesh(this.unitBox, tunWallMat);
      mm.scale.set(w, h, d); mm.position.set(x, y, z); mm.rotation.x = rx; mm.rotation.z = rz;
      mm.receiveShadow = true; roof.add(mm);
    };
    for (const s of m.segs) {
      const alongX = s.w >= s.d;
      if (s.k === "deck") {
        this.addBox(G, s.w, 20, s.d, s.x, DECK_Y - 10, s.z, P.deck, 0.55);
        const L = alongX ? s.w : s.d, Wd = alongX ? s.d : s.w;
        const strip = buildRoadStrip(L, Wd - 70, { kerbH: 5, tint: id === "desert" ? "#46362C" : id === "candy" ? "#3D2B3D" : "#313847" });
        strip.position.set(s.x, DECK_Y + 0.6, s.z); /* road surface = physics floor, kart tyre andar nahi */
        strip.rotation.y = alongX ? Math.PI / 2 : 0;
        G.add(strip);
        /* accent edge trim + underside cross-beams: flyover ground se padha jaye */
        for (const sd of [-1, 1]) {
          if (alongX) this.addBox(G, s.w, 4, 17, s.x, DECK_Y + 1, s.z + sd * (s.d / 2 - 9), P.accent, 0.5);
          else this.addBox(G, 17, 4, s.d, s.x + sd * (s.w / 2 - 9), DECK_Y + 1, s.z, P.accent, 0.5);
        }
        for (let t = -L / 2 + 230; t <= L / 2 - 200; t += 460) {
          if (alongX) this.addBox(G, 54, 34, s.d - 34, s.x + t, DECK_Y - 27, s.z, P.deck, 0.65);
          else this.addBox(G, s.w - 34, 34, 54, s.x, DECK_Y - 27, s.z + t, P.deck, 0.65);
        }
        const ao = new THREE.Mesh(new THREE.PlaneGeometry(s.w + 96, s.d + 96), this.aoMaterial());
        ao.rotation.x = -Math.PI / 2; ao.position.set(s.x, 0.9, s.z); ao.renderOrder = 1; G.add(ao);
      } else if (s.k === "tunnel") {
        this.addBox(G, s.w, 14, s.d, s.x, TUN_Y - 7, s.z, P.tunnel, 0.85);
        const L = alongX ? s.w : s.d, Wd = alongX ? s.d : s.w;
        const strip = buildRoadStrip(L, Wd - 70, { kerbH: 5, tint: "#2A2F3A" });
        strip.position.set(s.x, TUN_Y + 0.6, s.z);
        strip.rotation.y = alongX ? Math.PI / 2 : 0;
        G.add(strip);
        const dress = buildTunnelDressing(id, L, Wd); /* lights/hazard/exit frames, 2 draws */
        dress.position.set(s.x, TUN_Y, s.z);
        dress.rotation.y = alongX ? Math.PI / 2 : 0;
        tunnelDress.push(dress); G.add(dress);
        /* roof slab (ground ke barabar) + ground par curb outline taaki route dikhe */
        const roofMesh = new THREE.Mesh(this.unitBox, [roofMat, roofMat, roofMat, ceilMat, roofMat, roofMat]);
        roofMesh.scale.set(s.w + 76, 16, s.d + 76); roofMesh.position.set(s.x, -8.4, s.z); /* top ground se neeche: upar chalne par kart andar nahi */
        roofMesh.castShadow = true; roofMesh.receiveShadow = true; roof.add(roofMesh);
        const cw = s.w + 76, cd = s.d + 76;
        this.addBox(G, cw, 3, 22, s.x, 1, s.z - cd / 2 + 11, P.accent, 0.55);
        this.addBox(G, cw, 3, 22, s.x, 1, s.z + cd / 2 - 11, P.accent, 0.55);
        this.addBox(G, 22, 3, cd, s.x - cw / 2 + 11, 1, s.z, P.accent, 0.55);
        this.addBox(G, 22, 3, cd, s.x + cw / 2 - 11, 1, s.z, P.accent, 0.55);
      } else { /* ramp slab: rotated box, top surface endpoints par exact */
        const L = s.ax === "x" ? s.w : s.d, Wd = s.ax === "x" ? s.d : s.w;
        const dy = s.y1 - s.y0, hyp = Math.hypot(L, dy), ang = Math.atan2(dy, L);
        const midY = (s.y0 + s.y1) / 2;
        const col = s.k === "framp" ? P.ramp : P.tunnel;
        if (s.ax === "x") this.addBox(G, hyp, 18, Wd, s.x, midY - 9, s.z, col, 0.65, 0, ang);
        else this.addBox(G, Wd, 18, hyp, s.x, midY - 9, s.z, col, 0.65, -ang, 0);
        { const wrap = new THREE.Group();
          const strip = buildRoadStrip(hyp, Wd - 70, { kerbH: 5, tint: s.k === "tramp" ? "#2A2F3A" : id === "desert" ? "#46362C" : id === "candy" ? "#3D2B3D" : "#313847" });
          strip.rotation.y = s.ax === "x" ? Math.PI / 2 : 0;
          wrap.add(strip);
          wrap.position.set(s.x, midY + 0.6, s.z);
          if (s.ax === "x") wrap.rotation.z = ang; else wrap.rotation.x = -ang;
          G.add(wrap); }
        /* side rails following the slope + centre chevron dashes */
        for (const sd of [-1, 1]) {
          const off = sd * (Wd / 2 - 13);
          if (s.k === "tramp") { /* tunnel ramp side walls bhi fade group mein */
            if (s.ax === "x") { addMatBox(hyp, 90, 24, s.x, midY + 32, s.z + off, 0, ang);
              this.addBox(G, hyp, 7, 27, s.x, midY + 80, s.z + off, P.accent, 0.5, 0, ang); }
            else { addMatBox(24, 90, hyp, s.x + off, midY + 32, s.z, -ang, 0);
              this.addBox(G, 27, 7, hyp, s.x + off, midY + 80, s.z, P.accent, 0.5, -ang, 0); }
          } else if (s.ax === "x") { this.addBox(G, hyp, 42, 24, s.x, midY + 20, s.z + off, P.rail, 0.55, 0, ang);
            this.addBox(G, hyp, 7, 27, s.x, midY + 44, s.z + off, P.accent, 0.5, 0, ang); }
          else { this.addBox(G, 24, 42, hyp, s.x + off, midY + 20, s.z, P.rail, 0.55, -ang, 0);
            this.addBox(G, 27, 7, hyp, s.x + off, midY + 44, s.z, P.accent, 0.5, -ang, 0); }
        }
        for (let i = -1; i <= 1; i++) {
          const t = i * 0.28, px = s.ax === "x" ? s.x + t * L : s.x, pz = s.ax === "z" ? s.z + t * L : s.z;
          const py = midY + t * dy - 1.6;
          if (s.ax === "x") this.addBox(G, 90, 5, 18, px, py, pz, "#FFFFFF", 0.5, 0, ang);
          else this.addBox(G, 18, 5, 90, px, py, pz, "#FFFFFF", 0.5, -ang, 0);
        }
        if (s.k === "tramp") { /* entrance arch at the ground end */
          const atMin = s.y0 === 0, ex = s.ax === "x" ? s.x + (atMin ? -s.w / 2 : s.w / 2) : s.x;
          const ez = s.ax === "z" ? s.z + (atMin ? -s.d / 2 : s.d / 2) : s.z;
          const half = Wd / 2 + 24;
          { const dir = atMin ? 1 : -1; /* chevron apron: tunnel entry door se dikhe */
            for (let i = 0; i < 3; i++) {
              const off2 = 70 + i * 90, py2 = -(off2 / L) * 135 + 1, col2 = i % 2 ? "#FFFFFF" : P.accent;
              if (s.ax === "x") this.addBox(G, 30, 6, Wd - 70, ex + dir * off2, py2, ez, col2, 0.5, 0, ang);
              else this.addBox(G, Wd - 70, 6, 30, ex, py2, ez + dir * off2, col2, 0.5, -ang, 0);
            } }
          if (s.ax === "x") {
            this.addBox(G, 34, 150, 34, ex, 75, ez - half, P.accent, 0.5);
            this.addBox(G, 34, 150, 34, ex, 75, ez + half, P.accent, 0.5);
            this.addBox(G, 40, 44, Wd + 82, ex, 162, ez, P.tunWall, 0.5);
            this.addBox(G, 44, 18, Wd + 82, ex, 132, ez, P.accent, 0.5);
          } else {
            this.addBox(G, 34, 150, 34, ex - half, 75, ez, P.accent, 0.5);
            this.addBox(G, 34, 150, 34, ex + half, 75, ez, P.accent, 0.5);
            this.addBox(G, Wd + 82, 44, 40, ex, 162, ez, P.tunWall, 0.5);
            this.addBox(G, Wd + 82, 18, 44, ex, 132, ez, P.accent, 0.5);
          }
        } else { /* flyover ramp support pillars under the high half */
          for (const t of [0.18, 0.38]) {
            const dir = s.y1 > s.y0 ? 1 : -1;
            const px = s.ax === "x" ? s.x + dir * t * L : s.x, pz = s.ax === "z" ? s.z + dir * t * L : s.z;
            const topY = midY + dir * t * dy - 14;
            if (topY < 30) continue;
            const off = Wd / 2 - 52;
            for (const sd of [-1, 1]) {
              const qx = s.ax === "x" ? px : px + sd * off, qz = s.ax === "x" ? pz + sd * off : pz;
              this.addBox(G, 42, topY, 42, qx, topY / 2, qz, P.pillar, 0.7);
            }
          }
        }
      }
    }
    /* rails + tunnel walls (l3 ramp sides already drawn as slope rails) */
    for (const w of m.walls) {
      if (w.l === 1) { const rail = new THREE.Mesh(this.unitBox, wallPanelMaterial(id, [Math.max(1, Math.round(Math.max(w.w, w.d) / 180)), 1]));
        rail.scale.set(w.w, 46, w.d); rail.position.set(w.x, DECK_Y + 23, w.z);
        rail.castShadow = true; rail.receiveShadow = true; G.add(rail); }
      else if (w.l === 2) addMatBox(w.w, 150, w.d, w.x, TUN_Y + 75, w.z); /* tunnel deewar: andar hone par fade */
    }
    /* hiding blocks har level par + accent cap */
    for (const b of m.blocks) {
      const base = lvlY(b.l);
      if (b.l === 2) this.addBox(G, b.w, 88, b.d, b.x, base + 44, b.z, P.tunWall, 0.65);
      else { const blk = new THREE.Mesh(this.unitBox, wallPanelMaterial(id, [Math.max(1, Math.round(Math.max(b.w, b.d) / 180)), 1]));
        blk.scale.set(b.w, 88, b.d); blk.position.set(b.x, base + 44, b.z);
        blk.castShadow = true; blk.receiveShadow = true; G.add(blk); }
      this.addBox(G, b.w + 18, 14, b.d + 18, b.x, base + 94, b.z, P.accent, 0.55);
      if (b.l !== 2) { const bao = new THREE.Mesh(new THREE.PlaneGeometry(b.w + 76, b.d + 76), this.aoMaterial());
        bao.rotation.x = -Math.PI / 2; bao.position.set(b.x, base + 0.9, b.z); bao.renderOrder = 1; G.add(bao); }
    }
    /* deck pillars (ground hiding spots, collision allWalls mein hai) */
    for (const [px, pz] of pillarSpots(id)) {
      this.addBox(G, 48, DECK_Y - 18, 48, px, (DECK_Y - 18) / 2, pz, P.pillar, 0.7);
      this.addBox(G, 76, 16, 76, px, DECK_Y - 26, pz, P.accent, 0.55);
    }
    /* spawn pads */
    m.spawns.forEach(([sx, sz], i) => {
      this.addBox(G, 120, 3, 120, sx, 0.8, sz, KART_COLORS[i % TOTAL], 0.6);
    });
    /* ground road network (visual): har map ka apna route shape — spawns,
       ramp mouths aur tunnel mouths judte hain. Kerb-less flat strips,
       ramp trench ke upar kabhi nahi (segments wahi tode gaye hain). */
    const ROADS: Record<MapId, [number, number, number, number][]> = {
      snow: [[0, 0, 2480, 250], [0, 0, 250, 2480],
        [235, 1150, 1830, 230], [-235, -1150, 1830, 230], /* ramp ke neeche road nahi */
        [-1150, -685, 230, 930], [-1150, 685, 230, 930], [1150, -685, 230, 930], [1150, 685, 230, 930]],
      desert: [[-560, -610, 1720, 230], [1060, -610, 720, 230], [90, 0, 230, 2500],
        [-700, 850, 1500, 220], [-1350, 225, 220, 2250]],
      candy: [[-1290, -580, 260, 230], [0, -580, 1480, 230], [1290, -580, 260, 230],
        [0, 140, 2840, 230], [-650, -220, 230, 720], [650, -220, 230, 720]],
    };
    ROADS[id].forEach(([cx, cz, w, d], i) => {
      const alongX = w >= d;
      const strip = buildRoadStrip(alongX ? w : d, alongX ? d : w,
        { kerbs: false, tint: id === "desert" ? "#46362C" : id === "candy" ? "#3D2B3D" : "#313847" });
      strip.position.set(cx, 0.25 + i * 0.06, cz); /* pehle 6.6+ tha: kart road ke andar dhansa dikhta tha */
      strip.rotation.y = alongX ? Math.PI / 2 : 0;
      G.add(strip);
    });
    /* interior props: ek block = ek prop (pehle tree+landmark+banner ek hi
       block par stack hote the, oversize/clip). Banner sabse bade block par,
       deck blocks par tyres+cone, baaki landmark/tree/lamp cycle. */
    const placements: Parameters<typeof buildMapProps>[1] = [];
    const bigBlock = [...m.blocks].filter((b) => b.l === 0).sort((a, b) => b.w * b.d - a.w * a.d)[0];
    m.blocks.forEach((b, i) => {
      if (b.l === 2) return;
      const topY = lvlY(b.l) + 101;
      if (b === bigBlock) {
        placements.push({ kind: "banner", x: b.x, z: b.z, y: topY, scale: 0.58, rotY: Math.atan2(-b.x, -b.z), text: m.name.toUpperCase() });
        return;
      }
      if (b.l === 1) {
        placements.push({ kind: "tyres", x: b.x, z: b.z, y: topY, scale: 0.72, variant: i });
        placements.push({ kind: "cone", x: b.x + b.w / 2 - 42, z: b.z + b.d / 2 - 42, y: topY, scale: 0.7, variant: i });
        return;
      }
      const kind = i % 3 === 0 ? "landmark" : i % 3 === 1 ? "tree" : "lamp";
      placements.push({ kind, x: b.x, z: b.z, y: topY, scale: kind === "tree" ? 0.58 : 0.62, variant: i, rotY: Math.atan2(-b.x, -b.z) });
    });
    m.spawns.forEach(([sx, sz], i) => {
      placements.push({ kind: "cone", x: sx + (sx > 0 ? -95 : 95), z: sz + (sz > 0 ? -95 : 95), scale: 0.78, variant: i });
    });
    const interior = buildMapProps(id, placements);
    G.add(interior);
    this.mergeStatic(roof, { chunk: true });
    this.mergeStatic(G, { keep: new Set<THREE.Object3D>([roof, interior, ...tunnelDress]), chunk: true });
    return G;
  }
  buildArena(): THREE.Mesh {
    const S = this.scene;
    /* bright daytime sky dome + sun + clouds */
    this.skyTex.snow = skyTexture("snow");
    this.skyMat = new THREE.MeshBasicMaterial({ map: this.skyTex.snow, side: THREE.BackSide, fog: false });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(4300, 24, 14), this.skyMat);
    S.add(sky);
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xfff2a8, transparent: true, opacity: 0.95, fog: false, depthWrite: false }));
    sunSprite.scale.set(520, 520, 1); sunSprite.position.set(1800, 1700, -2400); S.add(sunSprite); this.decorSprites.push(sunSprite);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + (i % 3) * 0.22;
      const cloud = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0xffffff, transparent: true, opacity: 0.32, fog: false, depthWrite: false }));
      cloud.scale.set(620 + (i % 4) * 180, 170 + (i % 3) * 50, 1);
      cloud.position.set(Math.cos(a) * 3900, 1550 + (i % 4) * 260, Math.sin(a) * 3900);
      S.add(cloud); this.decorSprites.push(cloud);
    }
    this.waterMat = this.mat("#0FB5E8", 0.35);
    const water = new THREE.Mesh(new THREE.CircleGeometry(4600, 44), this.waterMat);
    water.rotation.x = -Math.PI / 2; water.position.y = -6; water.receiveShadow = true; S.add(water);
    this.floorTex = { snow: groundTexture("snow", { repeat: [7, 7] }) } as unknown as Record<MapId, THREE.Texture>; /* baaki lazy: boot par 3 map build = loading stuck */
    this.floorMat = new THREE.MeshStandardMaterial({ map: this.floorTex.snow, roughness: 0.82, metalness: 0.02 });
    const floor = buildGroundPlane("snow", WORLD);
    floor.material = this.floorMat; /* setMap swaps .map on this material */
    S.add(floor);
    S.add(buildPerimeterKerb(HALF));
    /* outer wall + perimeter props per theme (panel texture, trees/lamps/
       banners/tyres/cones outside wall — drive line par kuch nahi) */
    for (const id of ["snow"] as MapId[]) {
      const decor = new THREE.Group();
      for (let i = 0; i < 4; i++) {
        const run = buildWallRun(WORLD + 96, 92, id);
        const a = i * Math.PI / 2;
        run.position.set(Math.sin(a) * (HALF + 28), 0, Math.cos(a) * (HALF + 28));
        run.rotation.y = a;
        decor.add(run);
      }
      decor.add(buildMapProps(id, defaultPerimeterProps(id, HALF)));
      decor.visible = id === this.mapTheme;
      this.themeDecor[id] = decor;
      S.add(decor);
    }
    /* sirf snow map boot par; desert/candy pehli baar select hone par (ensureMap) */
    for (const id of ["snow"] as MapId[]) {
      const g = this.buildMapGroup(id);
      g.visible = id === this.mapTheme;
      this.mapGroups[id] = g; S.add(g);
    }
    /* theme tint + bahar wale decor props (arena ke andar drive-through nahi) */
    const desert = new THREE.Group(); const candy = new THREE.Group();
    for (const [cx, cz] of [[-2050, -2050], [2050, -2050], [-2050, 2050], [2050, 2050]] as const) {
      for (let i = 0; i < 3; i++) { const crate = this.box(170 - i * 30, 130, 170 - i * 30, i % 2 ? "#C97F35" : "#E8A85C", cx + (i - 1) * 64, 65 + i * 124, cz, 0.85); crate.rotation.y = i * 0.4; desert.add(crate); }
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(22, 30, 210, 10), this.mat("#ffffff", 0.5)); trunk.position.set(cx, 105, cz); candy.add(trunk);
      const top = new THREE.Mesh(new THREE.SphereGeometry(150, 18, 14), this.mat("#EC4899", 0.45)); top.position.set(cx, 290, cz); top.scale.y = 0.82; candy.add(top);
      const top2 = new THREE.Mesh(new THREE.SphereGeometry(90, 16, 12), this.mat("#F472B6", 0.45)); top2.position.set(cx + 110, 225, cz + 42); candy.add(top2);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.31, rr = 2250 + (i % 2) * 260;
      const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 320, 10), this.mat("#ffffff", 0.5)); pole.position.set(lx, 160, lz); candy.add(pole);
      const lolli = new THREE.Mesh(new THREE.SphereGeometry(130, 18, 14), this.mat(i % 2 ? "#EC4899" : "#A855F7", 0.4)); lolli.scale.set(1, 1, 0.42); lolli.position.set(lx, 400, lz); lolli.rotation.y = -a; candy.add(lolli);
    }
    desert.visible = false; candy.visible = false; S.add(desert); S.add(candy);
    this.themeGroups = { desert, candy };
    this.mergeStatic(desert, { chunk: true }); this.mergeStatic(candy, { chunk: true });
    this.mergeStatic(S, {
      keep: new Set<THREE.Object3D>([desert, candy, this.mapGroups.snow, this.mapGroups.desert, this.mapGroups.candy, this.themeDecor.snow, this.themeDecor.desert, this.themeDecor.candy]),
      removeInvisible: true, chunk: true,
    });
    return floor;
  }
  buildKart(color: string, idx = 0): KartMesh {
    /* Worker A sculpted demo2 racer (racers.ts): exact lineup, glossy clearcoat,
       extrude/lathe shell, big-head driver, emblem decals. Drop-in conventions. */
    const built = buildRacer(idx);
    const group = built.group;
    group.scale.setScalar(0.9);
    const body = built.body;
    const paint = built.paint[0] as THREE.MeshStandardMaterial;
    const paintDark = built.paint[1] as THREE.MeshStandardMaterial;
    const wheelMat = built.paint[2] as THREE.MeshStandardMaterial;
    const wheels = built.wheels, frontPivots = built.frontPivots, flames = built.flames;
    const glowMat = new THREE.MeshBasicMaterial({ map: this.glowTex, color: new THREE.Color(color), transparent: true, opacity: 0.02, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(84, 84), glowMat);
    glow.rotation.x = -Math.PI / 2; glow.position.y = 3; glow.visible = false;
    const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(52, 22),
      new THREE.MeshBasicMaterial({ color: 0x1a3a5c, transparent: true, opacity: 0.28, depthWrite: false }));
    shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.position.y = 2; shadowBlob.scale.set(1, 1.35, 1); group.add(shadowBlob);
    /* OCTO RIDER gift form: purple/white 6-wheel octopus kart (GPT octopus-kart.png jaisa), bandar driver upar rehta hai */
    let normalParts: THREE.Object3D[] = [...body.children];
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

    /* BEAST RIDER (Loot Lv3 golden): khatarnak armored vehicle — kaala hull,
       laal aankhein, seeng/spikes, daant wala jaw, bade pahiye. Driver upar. */
    const beast = new THREE.Group(); beast.visible = false; beast.scale.setScalar(1.22); beast.position.y = -3; body.add(beast);
    {
      const blk = this.mat("#171B26", 0.42, 0.35), red = this.mat("#DC2626", 0.35), steel = this.mat("#94A3B8", 0.28, 0.7), wht2 = this.mat("#F8FAFC", 0.35);
      const eyeR = new THREE.MeshBasicMaterial({ color: 0xFF2233 });
      const hullB = new THREE.Mesh(new THREE.CapsuleGeometry(32, 80, 6, 18), blk);
      hullB.rotation.x = Math.PI / 2; hullB.scale.set(1.15, 1, 0.52); hullB.position.set(0, 28, 0); hullB.castShadow = true; beast.add(hullB);
      const spine = new THREE.Mesh(new THREE.CapsuleGeometry(24, 62, 6, 16), red);
      spine.rotation.x = Math.PI / 2; spine.scale.set(0.95, 1, 0.42); spine.position.set(0, 42, -6); beast.add(spine);
      const jaw = new THREE.Mesh(new THREE.SphereGeometry(28, 20, 16), blk);
      jaw.scale.set(1.05, 0.55, 1.35); jaw.position.set(0, 26, 62); beast.add(jaw);
      for (let i = -2; i <= 2; i++) { const tooth = new THREE.Mesh(new THREE.ConeGeometry(4.5, 16, 8), wht2); tooth.rotation.x = Math.PI; tooth.position.set(i * 11, 22, 92 - Math.abs(i) * 4); beast.add(tooth); }
      for (const sd of [-1, 1]) {
        const eyeB = new THREE.Mesh(new THREE.SphereGeometry(7, 14, 12), eyeR); eyeB.scale.set(1.25, 0.7, 0.55); eyeB.position.set(sd * 17, 46, 78); beast.add(eyeB);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(8, 52, 10), steel); horn.rotation.set(-0.9, 0, sd * 0.55); horn.position.set(sd * 34, 66, 38); beast.add(horn);
        const blade = new THREE.Mesh(new THREE.ConeGeometry(7, 58, 8), steel); blade.rotation.set(Math.PI / 2 + 0.25, 0, sd * 0.35); blade.position.set(sd * 44, 34, 30); beast.add(blade);
        const exhB = new THREE.Mesh(new THREE.CylinderGeometry(11, 13, 44, 16), blk); exhB.rotation.x = 0.95; exhB.position.set(sd * 25, 60, -66); beast.add(exhB);
        const tipB = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 7, 16), eyeR); tipB.rotation.x = 0.95; tipB.position.set(sd * 25, 74, -82); beast.add(tipB);
      }
      for (let i = 0; i < 5; i++) { const spike = new THREE.Mesh(new THREE.ConeGeometry(6.5, 30 - i * 2, 8), steel); spike.rotation.x = -0.35; spike.position.set(0, 62, 28 - i * 22); beast.add(spike); }
      const seatB = new THREE.Mesh(new THREE.CapsuleGeometry(18, 20, 6, 14), blk); seatB.scale.set(1, 0.85, 0.42); seatB.position.set(0, 50, -36); seatB.rotation.x = -0.16; beast.add(seatB);
      for (const sd of [-1, 1]) for (const wz of [48, -48]) {
        const pivot = new THREE.Group(); pivot.position.set(sd * 48, 27, wz); beast.add(pivot);
        const wheel = new THREE.Group(); pivot.add(wheel);
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(27, 27, 20, 26), this.mat("#111827", 0.92)); tire.rotation.z = Math.PI / 2; tire.castShadow = true; wheel.add(tire);
        const ringB = new THREE.Mesh(new THREE.TorusGeometry(17, 3.2, 10, 28), eyeR); ringB.rotation.y = Math.PI / 2; ringB.position.x = sd * 9.5; wheel.add(ringB);
        const hubB = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 20, 16), steel); hubB.rotation.z = Math.PI / 2; wheel.add(hubB);
        wheels.push(wheel); if (wz === 48) frontPivots.push(pivot);
      }
    }
    const shield = new THREE.Mesh(new THREE.SphereGeometry(60, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    shield.position.y = 38; shield.visible = false; group.add(shield);
    const nameCanvas = document.createElement("canvas"); nameCanvas.width = 320; nameCanvas.height = 84;
    const nameTex = new THREE.CanvasTexture(nameCanvas);
    const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthWrite: false, depthTest: false }));
    nameSprite.scale.set(138, 36, 1); nameSprite.position.y = 162; nameSprite.renderOrder = 20; group.add(nameSprite);
    const emoteSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    emoteSprite.scale.set(32, 32, 1); emoteSprite.position.y = 196; emoteSprite.visible = false; group.add(emoteSprite);
    /* draw calls: body+driver material-wise merge (driver naam bacha — octo
       toggle), har wheel alag merge (spin/steer bacha), octo alag merge */
    for (const w of wheels) this.mergeStatic(w, { keepMats: new Set<THREE.Material>([paint, paintDark, wheelMat]), vcClass: "wheel" }); /* one vc bucket per wheel */
    const octoWheels = new Set<THREE.Object3D>();
    octo.traverse((o) => { if (wheels.includes(o as THREE.Group)) { let p: THREE.Object3D | null = o; while (p && p.parent !== octo) p = p.parent; if (p) octoWheels.add(p); } });
    this.mergeStatic(octo, { keep: octoWheels });
    const beastWheels = new Set<THREE.Object3D>();
    beast.traverse((o) => { if (wheels.includes(o as THREE.Group)) { let q: THREE.Object3D | null = o; while (q && q.parent !== beast) q = q.parent; if (q) beastWheels.add(q); } });
    this.mergeStatic(beast, { keep: beastWheels });
    const mounts = {
      rocket: buildWeaponMount("rocket"), mine: buildWeaponMount("mine"),
      mg: buildWeaponMount("mg"), dhol: buildWeaponMount("dhol"),
    } as Record<Exclude<Weapon, "none">, BuiltWeaponMount>;
    for (const m of Object.values(mounts)) {
      m.group.visible = false;
      m.group.scale.setScalar(m.kind === "mine" ? 0.9 : 0.82);
      m.group.position.set(0, 4, -20); /* driver head ke upar nahi, peeche mount */
      const keep = new Set<THREE.Object3D>([...m.spinners]);
      if (m.eye) keep.add(m.eye);
      if (m.membrane) keep.add(m.membrane);
      m.recoil.traverse((o) => { if (o.name === "fuse-spark") keep.add(o); });
      this.mergeStatic(m.recoil, { keep, vcClass: "weapon" });
      body.add(m.group);
    }
    const bodyKeep = new Set<THREE.Object3D>([octo, beast, ...flames, ...Object.values(mounts).map((m) => m.group)]);
    body.traverse((o) => { if (wheels.includes(o as THREE.Group)) { let p: THREE.Object3D | null = o; while (p && p.parent !== body) p = p.parent; if (p) bodyKeep.add(p); } });
    this.mergeStatic(body, { keep: bodyKeep, category: (m) => (m.name === "driver" ? "driver" : ""), keepMats: new Set<THREE.Material>([paint, paintDark, wheelMat]) });
    normalParts = body.children.filter((o) => o !== octo && o !== beast && !Object.values(mounts).some((m) => m.group === o));
    this.scene.add(group);
    return { group, body, wheels, frontPivots, paint: [paint, paintDark, wheelMat], paintKey: color, glowMat, shield, flames, nameSprite, nameCanvas, nameKey: "", nameHp: -1, nameMe: false, nameColor: "", emoteSprite, emoteKey: -2, prevY: 0, squash: 0, pop: 0, octo, octoOn: false, beast, beastOn: false, normalParts, roll: 0, pitch: 0, mounts, fireT: 0, prevAmmo: 0, prevWeapon: "none" };
  }
  drawName(km: KartMesh, name: string, hp: number, color: string, me: boolean) {
    const hpBucket = Math.round(hp / 3);
    if (name === km.nameKey && hpBucket === km.nameHp && me === km.nameMe && color === km.nameColor) return;
    km.nameKey = name; km.nameHp = hpBucket; km.nameMe = me; km.nameColor = color;
    const g = km.nameCanvas.getContext("2d")!;
    g.clearRect(0, 0, 320, 84);
    g.font = "900 32px 'Outfit Variable', sans-serif"; g.textAlign = "center";
    g.lineWidth = 7; g.strokeStyle = "rgba(20,40,70,.9)";
    const label = name.slice(0, 12);
    g.strokeText(label, 160, 30);
    g.fillStyle = me ? "#FDE047" : "#ffffff";
    g.fillText(label, 160, 30);
    g.fillStyle = "rgba(20,40,70,.85)";
    g.beginPath(); g.roundRect(50, 46, 220, 26, 13); g.fill();
    g.strokeStyle = "#ffffff"; g.lineWidth = 3.5;
    g.beginPath(); g.roundRect(50, 46, 220, 26, 13); g.stroke();
    const w = 208 * clamp(hp / 100, 0, 1);
    g.fillStyle = hp > 45 ? "#4ADE2E" : hp > 22 ? "#FFC400" : "#FF3355";
    if (w > 6) { g.beginPath(); g.roundRect(56, 52, w, 14, 7); g.fill(); }
    g.fillStyle = "rgba(255,255,255,.35)";
    if (w > 6) { g.beginPath(); g.roundRect(56, 52, w, 6, 3); g.fill(); }
    g.font = "900 19px 'Outfit Variable', sans-serif"; g.lineWidth = 4; g.strokeStyle = "rgba(20,40,70,.9)";
    g.strokeText(String(Math.max(0, Math.round(hp))), 160, 66);
    g.fillStyle = "#ffffff"; g.fillText(String(Math.max(0, Math.round(hp))), 160, 66);
    (km.nameSprite.material as THREE.SpriteMaterial).map!.needsUpdate = true;
  }
  buildPickup() {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(34, 44, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 4; group.add(ring);
    if (!this.blobGeo) { this.blobGeo = new THREE.CircleGeometry(26, 24); this.blobMat = new THREE.MeshBasicMaterial({ color: 0x1e1b4b, transparent: true, opacity: 0.28, depthWrite: false }); }
    /* blob shadow instanced hai (pickupBlobs) — per-pickup mesh nahi */
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(110, 110, 1); glow.position.y = 40; group.add(glow);
    const holder = new THREE.Group(); holder.position.y = GIFT_HOLDER_Y; group.add(holder);
    this.scene.add(group);
    return { group, holder, ring, glow, kind: "" };
  }
  pickupItem(kind: PickupKind): THREE.Group {
    const cachedItem = this.pickupCache.get(kind);
    if (cachedItem) return cachedItem.clone(); /* shared geo/mat clone — respawn par rebuild nahi */
    /* APPROVED giftbox.ts sculpted gift (user-approved), scaled to ~118 wide.
       Variant per pickup kind; merged by material for draw calls. */
    const built = buildApprovedGiftBox(kind === "surprise" ? 0 : PICK_CODE[kind] % 4);
    const outer = new THREE.Group();
    built.group.scale.setScalar(0.58); /* gift kart (~120 wide) se saaf chota */
    built.group.position.y = -68; /* base hover same, sirf size chota */
    outer.add(built.group);
    this.mergeStatic(outer);
    this.pickupCache.set(kind, outer);
    return outer.clone();
  }
  emoteTexture(idx: number) {
    const key = "emote" + idx;
    const cached = this.emoteTex.get(key);
    if (cached) return cached;
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const cols = ["#FFC400", "#FF4D8D", "#38BDF8", "#A3E635", "#C084FC", "#FF7A1A"];
    g.fillStyle = cols[idx % cols.length];
    g.strokeStyle = "rgba(10,20,50,.85)"; g.lineWidth = 7; g.lineJoin = "round";
    g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 8; g.shadowOffsetY = 4;
    g.beginPath();
    if (idx === 0) { /* star */
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 24 : 52;
        const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.closePath();
    } else if (idx === 1) { /* heart */
      g.moveTo(64, 108); g.bezierCurveTo(14, 72, 22, 22, 50, 22);
      g.bezierCurveTo(60, 22, 64, 30, 64, 36); g.bezierCurveTo(64, 30, 68, 22, 78, 22);
      g.bezierCurveTo(106, 22, 114, 72, 64, 108);
    } else if (idx === 2) { g.arc(64, 64, 44, 0, 7); /* circle */ }
    else if (idx === 3) { g.moveTo(64, 16); g.lineTo(112, 104); g.lineTo(16, 104); g.closePath(); }
    else if (idx === 4) { g.moveTo(64, 12); g.lineTo(112, 64); g.lineTo(64, 116); g.lineTo(16, 64); g.closePath(); }
    else { /* plus */
      g.moveTo(48, 16); g.lineTo(80, 16); g.lineTo(80, 48); g.lineTo(112, 48); g.lineTo(112, 80);
      g.lineTo(80, 80); g.lineTo(80, 112); g.lineTo(48, 112); g.lineTo(48, 80); g.lineTo(16, 80);
      g.lineTo(16, 48); g.lineTo(48, 48); g.closePath();
    }
    g.fill(); g.stroke();
    const t = new THREE.CanvasTexture(c); this.emoteTex.set(key, t);
    return t;
  }
  buildProj(): { group: THREE.Group; parts: Partial<Record<ProjView["kind"], BuiltProjectile>> } {
    const group = new THREE.Group(); group.visible = false; this.scene.add(group);
    return { group, parts: {} }; /* kinds built lazily on first use */
  }
  shockwave(x: number, y: number, z: number) {
    let slot = this.shockwaves.find((q) => q.t >= 1);
    if (!slot) {
      if (this.shockwaves.length >= 4) slot = this.shockwaves[0];
      else { const blast = buildShockwaveBlast(); blast.group.visible = false; this.scene.add(blast.group);
        slot = { blast, t: 1 }; this.shockwaves.push(slot); }
    }
    slot.t = 0; slot.blast.group.visible = true;
    slot.blast.group.scale.setScalar(0.8); slot.blast.group.position.set(x, y + 4, z); slot.blast.update(0);
  }
  burst(x: number, y: number, z: number, color: string, n: number, speed: number, up = 240, size = 15, life = 0.65, grav = 620) {
    const c = this.burstC.set(color);
    const count = Math.max(1, Math.round(n * this.particleScale));
    this.pAttrDirty = true;
    for (let i = 0; i < count; i++) {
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
    let r = this.rings[0]; for (const q of this.rings) if (q.t >= 1) { r = q; break; }
    r.t = 0; r.maxR = maxR;
    r.mesh.visible = true;
    r.mesh.position.set(x, 7, z);
    (r.mesh.material as THREE.MeshBasicMaterial).color.set(color);
  }
  puff(x: number, y: number, z: number, color: string, size: number, life = 0.55, opacity = 0.75) {
    let p = this.puffs[0]; for (const q of this.puffs) if (q.t >= 1) { p = q; break; }
    p.t = 0; p.life = life; p.grow = size;
    p.sprite.visible = true;
    p.sprite.position.set(x, y, z);
    p.sprite.scale.set(size * 0.4, size * 0.4, 1);
    const m = p.sprite.material as THREE.SpriteMaterial;
    m.color.set(color); m.opacity = opacity;
  }
  private applyQuality(tier: number) {
    tier = clamp(tier, 0, 3);
    if (tier === this.qualityTier) return;
    const prevShadowOn = this.renderer.shadowMap.enabled, prevShadowType = this.renderer.shadowMap.type;
    this.qualityTier = tier;
    this.pixelRatio = Math.min(this.basePixelRatio, (this.mobile ? [1.75, 1.5, 1.25, 1.0] : [2, 1.75, 1.5, 1.25])[tier]);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.particleScale = [1, 0.65, 0.4, 0.25][tier];
    /* shadows: desktop 1024 soft -> 512 PCF -> off; mobile blob shadows only, hamesha off */
    const shadowOn = !this.mobile && tier < 2;
    this.trailMesh.visible = tier < 3; /* potato: trail instancing bhi band */
    this.renderer.shadowMap.enabled = shadowOn;
    this.renderer.shadowMap.type = tier === 0 && !this.mobile ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.sun.castShadow = shadowOn && !this.mobile;
    const mapSize = tier === 0 && !this.mobile ? 1024 : 512;
    if (this.sun.shadow.mapSize.x !== mapSize) {
      this.sun.shadow.mapSize.set(mapSize, mapSize);
      this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    }
    if (shadowOn !== prevShadowOn || this.renderer.shadowMap.type !== prevShadowType) {
      const seen = new Set<THREE.Material>();
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (!m) return;
        for (const mat of Array.isArray(m) ? m : [m]) if (!seen.has(mat)) { seen.add(mat); mat.needsUpdate = true; }
      });
    }
  }
  /* Hysteresis (1s evals, frame-time EMA): step DOWN under 45fps (2 tiers under
     30), step UP only after 4 straight in-match evals >=57fps and >=12s since
     last change; 45-57 band holds tier. Menu fps kabhi upgrade nahi karta —
     headroom match mein hi prove hota hai, warna menu->match oscillation. */
  adaptQuality(fps: number, playing: boolean): boolean {
    const now = performance.now();
    if (playing && fps < 42) {
      this.qUpStreak = 0;
      if (this.qualityTier < 3 && now - this.qChangedAt > 2500) {
        this.applyQuality(this.qualityTier + (fps < 28 ? 2 : 1));
        this.qChangedAt = now; return true;
      }
    } else if (playing && fps >= 57) {
      if (this.qualityTier > 0 && ++this.qUpStreak >= 3 && now - this.qChangedAt > 8000) {
        this.qUpStreak = 0;
        this.applyQuality(this.qualityTier - 1);
        this.qChangedAt = now; return true;
      }
    } else this.qUpStreak = 0;
    return false;
  }
  resize(w: number, h: number) {
    this.viewW = w; this.viewH = h;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }
  sync(view: ViewKart[], projs: ProjView[], picks: PickView[], opts: {
    myIdx: number; elapsed: number; menu: boolean; home?: boolean; garage?: boolean; heroImg?: boolean; dt: number; countT: number; wheel?: string;
    charOf?: number[]; menuChar?: number;
  }) {
    const dt = Math.min(opts.dt, 0.1);
    this.time += dt;
    const showArena = !opts.menu || this.topView || !!this.freeCam;
    this.lastMenuState = opts.menu;
    if (this.menuBackdrop) this.menuBackdrop.visible = opts.menu && !this.topView && !this.freeCam;
    { const mf=(this as unknown as {menuFloor?:THREE.Mesh}).menuFloor; if(mf) mf.visible=opts.menu && !this.topView && !this.freeCam;
      const pod=(this as unknown as {menuPodium?:THREE.Group;podiumRing?:THREE.MeshBasicMaterial}).menuPodium;
      if(pod){ pod.visible=opts.menu && !this.topView && !this.freeCam;
        const pr=(this as unknown as {podiumRing?:THREE.MeshBasicMaterial}).podiumRing;
        if(pr){ const mc=CHARACTERS[(opts.menuChar ?? 0) % TOTAL]; pr.color.set(mc.name === "DASH" ? mc.paint : mc.accent); }
        pod.rotation.y=this.time*0.25; } }
    for (const e of this.arenaObjects) e.o.visible = showArena && e.vis;
    /* sirf selected map scene mein draw hota hai */
    for (const id of ["snow", "desert", "candy"] as MapId[]) if (this.mapGroups[id]) this.mapGroups[id].visible = showArena && id === this.mapTheme;
    for (const id of ["snow", "desert", "candy"] as MapId[]) if (this.themeDecor[id]) this.themeDecor[id].visible = showArena && id === this.mapTheme;
    if(this.themeGroups.desert) this.themeGroups.desert.visible=showArena && this.mapTheme==="desert"; if(this.themeGroups.candy) this.themeGroups.candy.visible=showArena && this.mapTheme==="candy";
    for (const d of this.decorSprites) d.visible = showArena && this.qualityTier < 2;
    /* tunnel roof: player andar hai toh fade, bahar hai toh band road dikhe */
    const meNow = view[opts.myIdx];
    const roofMat = this.roofMats[this.mapTheme];
    if (roofMat) {
      /* tunnel ke andar YA exit ramp par (y -60..25, footprint ke paas) roof
         pehle hi fade — bahar nikalte waqt kart roof ke peeche na chhupe */
      const nearTunnel = !!(meNow && MAPS[this.mapTheme].segs.some((sg) =>
        (sg.k === "tunnel" || sg.k === "tramp") && inSeg(sg, meNow.x, meNow.z, 300)));
      const inside = !!(meNow && !opts.menu && (meNow.y < -60 || (meNow.y < 25 && nearTunnel)));
      const target = inside ? 0.13 : 1;
      roofMat.opacity += (target - roofMat.opacity) * Math.min(1, dt * 7);
      roofMat.depthWrite = roofMat.opacity > 0.5;
      const cm = this.ceilMats[this.mapTheme];
      if (cm) { cm.opacity += ((inside ? 0.5 : 1) - cm.opacity) * Math.min(1, dt * 7); cm.depthWrite = cm.opacity > 0.5; }
      const tw = this.tunWallMats[this.mapTheme];
      if (tw) { tw.opacity += ((inside ? 0.45 : 0.98) - tw.opacity) * Math.min(1, dt * 7); tw.depthWrite = tw.opacity > 0.5; }
    }
    for (const k of this.karts) k.group.visible = false;
    for (let i = 0; i < view.length; i++) {
      if (opts.menu && i !== opts.myIdx) continue; /* only the showcase racer on the podium */
      const v = view[i];
      const meshIdx = opts.menu ? (opts.menuChar ?? 0) % TOTAL : (opts.charOf?.[i] ?? i) % TOTAL;
      const km = this.karts[meshIdx];
      if (!km) continue;
      km.group.visible = v.alive && (!opts.menu || i === opts.myIdx);
      if (!v.alive) continue;
      if (km.prevY - v.y > 26 && Math.abs(v.y - groundHeight(this.mapTheme, v.x, v.z, v.lvl, v.y).y) < 2) km.squash = 1;
      km.prevY = v.y;
      km.squash = Math.max(0, km.squash - dt * 5);
      if (km.paintKey !== v.color) {
        km.paintKey = v.color;
        km.paint[0].color.set(v.color);
        km.paint[1].color.set(v.color).multiplyScalar(0.72);
        km.glowMat.color.set(v.color);
      }
      if (opts.wheel && i === opts.myIdx && (opts.wheel !== this.wheelKey || i !== this.wheelIdx)) { this.wheelKey = opts.wheel; this.wheelIdx = i; km.paint[2].color.set(opts.wheel); }
      if (!!v.octo !== km.octoOn || !!v.beast !== km.beastOn) {
        km.octoOn = !!v.octo; km.beastOn = !!v.beast; km.pop = 1;
        km.octo.visible = km.octoOn && !km.beastOn;
        km.beast.visible = km.beastOn;
        for (const part of km.normalParts) {
          part.visible = (!km.octoOn && !km.beastOn) || part.name === "driver"; /* driver transform vehicle par, purani gaadi gayab */
        }
      }
      km.pop = Math.max(0, km.pop - dt * 3.2);
      if (opts.menu && i === opts.myIdx) km.group.scale.set(1.22, 1.14, 1.18); else km.group.scale.setScalar(0.82 * (1 + km.pop * 0.16)); /* demo2 kart/driver bada readable har context mein */
      km.group.position.set(v.x, v.y + (opts.menu && i === opts.myIdx ? 10 + Math.sin(this.time * 2.1) * 3.5 : 2), v.z); /* +2: wheel bottom road surface par, andar nahi */
      km.group.rotation.y = opts.menu && i === opts.myIdx ? -0.44 + Math.sin(this.time * 0.5) * 0.36 : Math.atan2(Math.cos(v.angle), Math.sin(v.angle)); /* demo2 jaisa 3/4 front pose, dheere oscillate — face+emblem+side sab dikhe */
      const sq = 1 - km.squash * 0.22;
      km.body.scale.set(1 + km.squash * 0.14, sq, 1 + km.squash * 0.14);
      { const fh = groundHeight(this.mapTheme, v.x + Math.cos(v.angle) * 48, v.z + Math.sin(v.angle) * 48, v.lvl, v.y).y;
        const bh = groundHeight(this.mapTheme, v.x - Math.cos(v.angle) * 48, v.z - Math.sin(v.angle) * 48, v.lvl, v.y).y;
        const tilt = kartTilt({ steer: v.steer, speed: v.speed, lateral: v.lateral, boost: v.boost,
          frontH: fh, backH: bh, vy: v.vy, grounded: v.grounded, prevRoll: km.roll, prevPitch: km.pitch, dt });
        km.roll = tilt.roll; km.pitch = tilt.pitch;
        km.body.rotation.z = tilt.roll; km.body.rotation.x = tilt.pitch; }
      km.body.position.y = Math.sin(this.time * 22 + i * 2) * (v.speed > 30 ? 0.35 : 0.15) + 42 * Math.abs(Math.sin(km.roll)); /* roll lift: jhukne par neeche wala tyre road me nahi */
      for (const w of km.wheels) w.rotation.x += (v.speed * dt) / 20;
      for (const p of km.frontPivots) p.rotation.y = v.steer * 0.42;
      km.shield.visible = v.shield;
      if (v.shield) { km.shield.rotation.y += dt * 2.2; const s = 1 + Math.sin(this.time * 6) * 0.05; km.shield.scale.set(s, s, s); }
      for (const f of km.flames) {
        f.visible = v.boost;
        if (v.boost) f.scale.set(1, 0.8 + Math.random() * 0.7, 1);
      }
      if (v.weapon === km.prevWeapon && v.ammo < km.prevAmmo) km.fireT = 1;
      km.prevAmmo = v.ammo; km.prevWeapon = v.weapon;
      km.fireT = Math.max(0, km.fireT - dt * 5);
      for (const [kind, mount] of Object.entries(km.mounts)) {
        const on = v.weapon === kind && !opts.menu && (!meNow || i === opts.myIdx || dist2(v.x, v.z, meNow.x, meNow.z) < 1600 ** 2); /* mount distance cull */
        mount.group.visible = on;
        if (on) { const pips = kind === "rocket" || kind === "mg" ? 6 : 4; mount.setAmmo(v.ammo > 0 ? Math.max(1, Math.ceil((v.ammo / MAX_AMMO[kind as Exclude<Weapon, "none">]) * pips)) : 0); animateWeaponMount(mount, this.time, km.fireT);
          if (kind === "mg") for (const gm of mount.glowMats) gm.opacity *= 0.5; }
      }
      km.nameSprite.visible = !opts.menu; /* har driver ke sir par naam + life bar */
      if (!opts.menu) this.drawName(km, v.name, v.hp, v.color, i === opts.myIdx);
      if (v.emote !== km.emoteKey) {
        km.emoteKey = v.emote;
        if (v.emote >= 0) {
          (km.emoteSprite.material as THREE.SpriteMaterial).map = this.emoteTexture(v.emote);
          (km.emoteSprite.material as THREE.SpriteMaterial).needsUpdate = true;
          km.emoteSprite.visible = true;
        } else km.emoteSprite.visible = false;
      }
      if (v.drift && v.speed > 120 && Math.random() < 0.75) {
        this.burst(v.x - Math.cos(v.angle) * 26, v.y + 5, v.z - Math.sin(v.angle) * 26, "#475569", 2, 26, 26, 8, 0.9, -30);
      }
      if (!opts.menu && this.qualityTier < 3 && v.speed > 40 && this.time - this.trailT > 0.02) { this.trailT = this.time;
        for (let sdi = 0; sdi < 2; sdi++) { const sd = sdi ? 1 : -1; const ti=this.trailHead; this.trailHead=(this.trailHead+1)%180; this.trailTArr[ti]=0;
          const px=-Math.sin(v.angle)*sd*30, pz=Math.cos(v.angle)*sd*30;
          this.trailE.set(-Math.PI/2,0,-v.angle+Math.PI/2); this.trailQ.setFromEuler(this.trailE);
          this.trailM.compose(this.tmpA.set(v.x-Math.cos(v.angle)*28+px,v.y+2.6,v.z-Math.sin(v.angle)*28+pz),this.trailQ,this.tmpB.set(1,1,1));
          this.trailMesh.setMatrixAt(ti,this.trailM); this.trailMesh.setColorAt(ti,this.trailC.set(0x334155)); }
        this.trailMesh.instanceMatrix.needsUpdate=true; if(this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate=true;
      }
      if (v.boost && Math.random() < 0.12) {
        this.burst(v.x - Math.cos(v.angle) * 46, 16 + v.y, v.z - Math.sin(v.angle) * 46, "#ffb03c", 1, 26, 20, 7, 0.3, 0);
      }
      if (v.magnet && Math.random() < 0.35) {
        const a = Math.random() * Math.PI * 2;
        this.burst(v.x + Math.cos(a) * 90, v.y + 30, v.z + Math.sin(a) * 90, "#c084fc", 1, 12, 20, 12, 0.5, 0);
      }
    }
    for (let i = 0; i < picks.length; i++) {
      const p = picks[i];
      const slot = this.pickups[i];
      if (!slot) continue;
      slot.group.visible = p.active && !opts.menu && (!meNow || dist2(p.x, p.z, meNow.x, meNow.z) < 1900 ** 2); /* distance cull */
      if (!slot.group.visible) { this.blobM.makeScale(0, 0, 0); this.pickupBlobs.setMatrixAt(i, this.blobM); this.pickupBlobs.instanceMatrix.needsUpdate = true; }
      if (!p.active) continue;
      if (slot.kind !== p.kind) {
        slot.kind = p.kind;
        slot.holder.clear(); /* cached template clone hai — shared geo/mat dispose nahi */
        slot.holder.add(this.pickupItem(p.kind));
        (slot.ring.material as THREE.MeshBasicMaterial).color.set(PICK_COLOR[p.kind]);
        (slot.glow.material as THREE.SpriteMaterial).color.set(PICK_COLOR[p.kind]);
      }
      slot.group.position.set(p.x, p.y, p.z); /* gift apne level ki unchaai par */
      this.blobM.compose(this.tmpA.set(p.x, p.y + 2.5, p.z), this.blobQ, this.tmpB.set(1.15, 1.15, 1));
      this.pickupBlobs.setMatrixAt(i, this.blobM); this.pickupBlobs.instanceMatrix.needsUpdate = true;
      slot.holder.position.y = GIFT_HOLDER_Y + Math.sin(this.time * 3 + i * 1.3) * 7;
      slot.holder.rotation.y += dt * 2.1;
      const rs = 1 + Math.sin(this.time * 4 + i) * 0.13;
      slot.ring.scale.set(rs, rs, 1);
    }
    for (let i = 0; i < this.projPool.length; i++) {
      const slot = this.projPool[i];
      const p = projs[i];
      slot.group.visible = !!p;
      if (!p) continue;
      let part = slot.parts[p.kind];
      if (!part) { part = buildProjectile(p.kind); slot.parts[p.kind] = part; slot.group.add(part.group); }
      for (const [kind, q] of Object.entries(slot.parts)) if (q) q.group.visible = kind === p.kind;
      part.update(this.time, 1);
      slot.group.scale.setScalar(p.kind === "mine" ? 0.8 : p.kind === "bullet" ? 1 : 0.95);
      slot.group.position.set(p.x, p.kind === "mine" ? Math.max(15, p.y) : p.y, p.z);
      slot.group.rotation.y = Math.atan2(Math.cos(p.angle), Math.sin(p.angle));
      if (p.kind === "mine" && p.y > 16 && Math.random() < 0.85) this.burst(p.x, p.y, p.z, "#FF7A1A", 2, 18, 10, 11, 0.42, 0);
    }
    /* particles update */
    let pAnyAlive = false;
    for (let i = 0; i < this.pLife.length; i++) {
      if (this.pLife[i] <= 0) continue;
      pAnyAlive = true;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) { this.pPos[i * 3 + 1] = -500; continue; }
      this.pVel[i * 3 + 1] -= this.pGrav[i] * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] = Math.max(TUN_Y + 3, this.pPos[i * 3 + 1] + this.pVel[i * 3 + 1] * dt);
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
    }
    if (pAnyAlive) this.pPosAttr.needsUpdate = true;
    if (this.pAttrDirty) { this.pAttrDirty = false; this.pColAttr.needsUpdate = true; this.pSizeAttr.needsUpdate = true; }
    for (const r of this.rings) {
      if (r.t >= 1) { r.mesh.visible = false; continue; }
      r.t = Math.min(1, r.t + dt * 2.1);
      const s = 12 + (r.maxR - 12) * (1 - Math.pow(1 - r.t, 2.4));
      r.mesh.scale.set(s, s, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.32 * (1 - r.t);
    }
    for (const sw of this.shockwaves) {
      if (sw.t >= 1) { sw.blast.group.visible = false; continue; }
      sw.t = Math.min(1, sw.t + dt * 1.9); sw.blast.update(sw.t);
    }
    for (const p of this.puffs) {
      if (p.t >= 1) { p.sprite.visible = false; continue; }
      p.t = Math.min(1, p.t + dt / p.life);
      const s = p.grow * (0.4 + p.t * 1.15);
      p.sprite.scale.set(s, s, 1);
      p.sprite.position.y += dt * 55;
      (p.sprite.material as THREE.SpriteMaterial).opacity = 0.32 * (1 - p.t);
    }
    this.trailTick = !this.trailTick;
    if (this.trailTick && this.qualityTier < 3) { let dirty=false; for(let i=0;i<180;i++){ if(this.trailTArr[i]<1){ this.trailTArr[i]=Math.min(1,this.trailTArr[i]+dt*2/7);
        this.trailMesh.setColorAt(i,this.trailC.set(0x334155).lerp(this.trailEndC,this.trailTArr[i])); dirty=true; } }
      if(dirty && this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate=true; }
    /* camera */
    const me = view[opts.myIdx];
    if (this.topView) { /* map demo: poora arena upar se */
      this.camera.position.set(0, 3900, 1); this.camera.lookAt(0, 0, 0);
      this.renderer.render(this.scene, this.camera); return;
    }
    if (this.freeCam) { /* dev/QA camera (playtest screenshots) */
      this.camera.position.copy(this.freeCam.p); this.camera.lookAt(this.freeCam.l);
      this.renderer.render(this.scene, this.camera); return;
    }
    if (opts.menu || !me) {
      /* home: left panel design — camera left shift, kart pura right side dikhe,
         logo/PLAY/plate se overlap nahi; garage/room centre hi rahe */
      const off = opts.home ? clamp((this.viewW / Math.max(1, this.viewH)) * 118, 175, 248) : 0;
      const target = opts.garage
        ? this.tmpA.set(40, this.viewH <= 340 ? 128 : 148, 820 + (this.viewH <= 340 ? 318 : 345))
        : this.tmpA.set(40 - off, 215, 820 + 475);
      this.camPos.lerp(target, 1 - Math.exp(-8 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.clearViewOffset();
      this.camera.lookAt(40 - off, opts.garage ? 34 : 18, 820);
      if (Math.abs(this.fov - 54) > 0.1) { this.fov += (54 - this.fov) * dt * 3; this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
    } else {
      this.camera.clearViewOffset();
      const camTau = opts.countT > 0 ? 0.45 : 0.08;
      this.camHeading += angDiff(me.angle, this.camHeading) * (1 - Math.exp(-dt / camTau)); /* camera jerk nahi, naram follow */
      const speed01 = clamp(me.speed / 380, 0, 1.4);
      const aspect = this.viewW / Math.max(1, this.viewH);
      const camScale = aspect < 1.55 ? CAMERA_CLOSE.narrowScale : aspect < 1.9 ? CAMERA_CLOSE.midScale : 1;
      /* camera height kart ke level ke saath: flyover par upar, tunnel mein
         neeche+paas (roof fade hai, deewar ke peeche se bhi kart dikhega) */
      const inTunnel = me.y < -60;
      const dist = (inTunnel ? CAMERA_CLOSE.tunnelDist : opts.countT > 0 ? CAMERA_CLOSE.countDist : CAMERA_CLOSE.dist + 95 + speed01 * 30) * camScale;
      const height = (inTunnel ? CAMERA_CLOSE.tunnelHeight : opts.countT > 0 ? CAMERA_CLOSE.countHeight : CAMERA_CLOSE.height + 48 + speed01 * 16) * (aspect < 1.55 ? 1.08 : 1);
      const desired = this.tmpB.set(
        me.x - Math.cos(this.camHeading) * dist,
        height + me.y * 0.88,
        me.z - Math.sin(this.camHeading) * dist,
      );
      desired.x = clamp(desired.x, -HALF + 90, HALF - 90);
      desired.z = clamp(desired.z, -HALF + 90, HALF - 90);
      this.camPos.lerp(desired, 1 - Math.exp(-9 * dt));
      /* occlusion pull-in: flyover deck / tunnel roof / ramp / block camera
         aur kart ke beech aaye toh camera usi taraf khinch aao — kart kabhi
         deck ke neeche ya tunnel exit par chhupa nahi rahega */
      {
        const tx = me.x, ty = me.y + 42, tz = me.z;
        const mdef = MAPS[this.mapTheme];
        let hitT = -1;
        for (let i = 1; i <= 17; i++) { /* t>0.72 (kart ke bagal) ignore: wahi driver-zoom karta tha */
          const t = i / 24; /* kart ke bilkul paas wala hissa skip */
          const px = this.camPos.x + (tx - this.camPos.x) * t;
          const py = this.camPos.y + (ty - this.camPos.y) * t;
          const pz = this.camPos.z + (tz - this.camPos.z) * t;
          let hit = false;
          for (const sg of mdef.segs) {
            if (sg.k === "deck" && py > DECK_Y - 46 && py < DECK_Y + 18 && inSeg(sg, px, pz, 20)) { hit = true; break; }
            if (sg.k === "tunnel" && py > -18 && py < 10 && inSeg(sg, px, pz, 38)) { hit = true; break; }
            if ((sg.k === "framp" || sg.k === "tramp") && inSeg(sg, px, pz, 24) && Math.abs(py - segY(sg, px, pz)) < 58) { hit = true; break; }
          }
          if (!hit) for (const b of mdef.blocks) {
            const base = lvlY(b.l);
            if (py > base && py < base + 104 && Math.abs(px - b.x) < b.w / 2 && Math.abs(pz - b.z) < b.d / 2) { hit = true; break; }
          }
          if (!hit) for (const w of mdef.walls) {
            if (w.l === 2 && py > TUN_Y && py < TUN_Y + 152 && Math.abs(px - w.x) < w.w / 2 && Math.abs(pz - w.z) < w.d / 2) { hit = true; break; }
            if (w.l === 1 && py > DECK_Y && py < DECK_Y + 48 && Math.abs(px - w.x) < w.w / 2 && Math.abs(pz - w.z) < w.d / 2) { hit = true; break; }
          }
          if (hit) { hitT = t; break; } /* pehla occluder, last nahi */
        }
        const camDistNow = Math.hypot(tx - this.camPos.x, tz - this.camPos.z) || 1;
        const fMax = Math.max(0, 1 - 330 / camDistNow); /* camera kart se kam se kam ~330 door */
        const fTarget = hitT >= 0 ? clamp(hitT - 0.06, 0, fMax) : 0;
        this.camPull += (fTarget - this.camPull) * (1 - Math.exp(-(fTarget > this.camPull ? 18 : 3.5) * dt));
        this.renderPos.set(
          this.camPos.x + (tx - this.camPos.x) * this.camPull,
          this.camPos.y + (ty - this.camPos.y) * this.camPull,
          this.camPos.z + (tz - this.camPos.z) * this.camPull,
        );
      }
      this.camera.position.copy(this.renderPos);
      if (this.shake > 0.2) {
        this.camera.position.x += (Math.random() * 2 - 1) * this.shake;
        this.camera.position.y += (Math.random() * 2 - 1) * this.shake * 0.7;
        this.shake *= Math.exp(-7.5 * dt);
      }
      this.camera.lookAt(
        me.x + Math.cos(this.camHeading) * CAMERA_CLOSE.lookAhead,
        CAMERA_CLOSE.lookY + me.y * 0.92,
        me.z + Math.sin(this.camHeading) * CAMERA_CLOSE.lookAhead,
      );
      const targetFov = CAMERA_CLOSE.fov + speed01 * 4 + (me.boost ? 3 : 0);
      if (Math.abs(this.fov - targetFov) > 0.08) {
        this.fov += (targetFov - this.fov) * Math.min(1, dt * 4.5);
        this.camera.fov = this.fov; this.camera.updateProjectionMatrix();
      }
      const sx = Math.round(me.x / 60) * 60, sz = Math.round(me.z / 60) * 60;
      const cell = sx + "," + sz;
      if (cell !== this.sunCell) {
        this.sunCell = cell;
        this.sun.position.set(sx + 850, 1500, sz + 520);
        this.sun.target.position.set(sx, me.y, sz);
      }
    }
    this.renderer.render(this.scene, this.camera);
  }
  ensureMap(theme: MapId) {
    if (this.mapGroups[theme]) return;
    if (!this.floorTex[theme]) this.floorTex[theme] = groundTexture(theme, { repeat: [7, 7] });
    const decor = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const run = buildWallRun(WORLD + 96, 92, theme);
      const a = i * Math.PI / 2;
      run.position.set(Math.sin(a) * (HALF + 28), 0, Math.cos(a) * (HALF + 28));
      run.rotation.y = a; decor.add(run);
    }
    decor.add(buildMapProps(theme, defaultPerimeterProps(theme, HALF)));
    this.themeDecor[theme] = decor; this.scene.add(decor);
    const g = this.buildMapGroup(theme);
    this.mapGroups[theme] = g; this.scene.add(g);
  }
  setMap(theme: MapId) {
    this.ensureMap(theme);
    this.mapTheme = theme;
    if (this.floorMat && this.floorTex[theme]) { this.floorMat.map = this.floorTex[theme]; this.floorMat.needsUpdate = true; }
    for (const id of ["snow", "desert", "candy"] as MapId[]) if (this.mapGroups[id]) this.mapGroups[id].visible = id === theme;
    for (const id of ["snow", "desert", "candy"] as MapId[]) if (this.themeDecor[id]) this.themeDecor[id].visible = id === theme;
    if (this.themeGroups.desert) this.themeGroups.desert.visible = theme === "desert";
    if (this.themeGroups.candy) this.themeGroups.candy.visible = theme === "candy";
    (this.scene.background as THREE.Color).set(theme === "desert" ? 0xffd9a0 : theme === "candy" ? 0xfbcfe8 : 0x79c7ff);
    if (this.scene.fog) this.scene.fog.color.set(theme === "desert" ? 0xf6d9a8 : theme === "candy" ? 0xfbd3e8 : 0xcfe9ff);
    if (this.skyMat) { if (!this.skyTex[theme]) this.skyTex[theme] = skyTexture(theme);
      this.skyMat.map = this.skyTex[theme]; this.skyMat.needsUpdate = true; }
    if (this.waterMat) this.waterMat.color.set(theme === "desert" ? "#E3B26E" : theme === "candy" ? "#F2A7C3" : "#0FB5E8");
  }
  dispose() {
    const geos = new Set<THREE.BufferGeometry>(), mats = new Set<THREE.Material>(), texs = new Set<THREE.Texture>();
    const takeMat = (m: THREE.Material) => {
      if (mats.has(m)) return; mats.add(m);
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) texs.add(v);
      const uniforms = (m as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) if (u.value instanceof THREE.Texture) texs.add(u.value);
    };
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) geos.add(mesh.geometry);
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (m) for (const mat of Array.isArray(m) ? m : [m]) takeMat(mat);
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    for (const m of this.matCache.values()) takeMat(m);
    for (const t of this.emoteTex.values()) texs.add(t);
    texs.add(this.glowTex);
    for (const t of texs) t.dispose();
    for (const m of mats) m.dispose();
    for (const g of geos) g.dispose();
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/* ---------------- Component ---------------- */
type Screen = "menu" | "room" | "play" | "over";
type Role = "offline" | "host" | "guest";
type Snap = { at: number; seq: number; hostAt: number; t: number; el: number; count: number; tadga: boolean; k: number[][]; p: number[][]; pk: number[][] };
type BoardRow = { idx: number; name: string; color: string; kills: number; deaths: number; dmg: number; hp: number; alive: boolean };
type Mission = { id: string; label: string; short: string; target: number; prog: number; xp: number; done: boolean };
const MISSION_POOL: Omit<Mission, "prog" | "done">[] = [
  { id: "ko", label: "Score 3 KOs", short: "3 KOs", target: 3, xp: 40 },
  { id: "gift", label: "Loot 4 gift boxes", short: "4 Gifts", target: 4, xp: 30 },
  { id: "bounty", label: "KO the crown leader", short: "Crown KO", target: 1, xp: 50 },
  { id: "streak", label: "Get a Double KO", short: "Double KO", target: 1, xp: 45 },
  { id: "podium", label: "Finish in the Top 3", short: "Top 3", target: 1, xp: 35 },
  { id: "survivor", label: "Finish with max 2 deaths", short: "Max 2 deaths", target: 2, xp: 35 },
];
const pickMissions = (): Mission[] => [...MISSION_POOL].sort(() => Math.random() - 0.5).slice(0, 3).map((m) => ({ ...m, prog: 0, done: false }));
/* Daily challenge: fully seeded by local date — same mission/map/bots/difficulty all day, every device. */
type DailyChallenge = { date: string; seed: number; map: "snow" | "desert" | "candy"; diff: Difficulty; mission: Omit<Mission, "prog" | "done"> };
function dailyChallengeFor(now = new Date()): DailyChallenge {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  let h = 2166136261;
  for (const ch of `kart-daily-${date}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const seed = h >>> 0; let st = seed;
  const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
  const pool: DailyChallenge["mission"][] = [
    { id: "ko", label: "Score 4 KOs", short: "4 KOs", target: 4, xp: 70 },
    { id: "gift", label: "Loot 5 gift boxes", short: "5 Gifts", target: 5, xp: 60 },
    { id: "dmg", label: "Deal 300 damage", short: "300 DMG", target: 300, xp: 70 },
    { id: "survivor", label: "Finish with max 1 death", short: "Max 1 death", target: 1, xp: 80 },
    { id: "podium", label: "Finish in the Top 3", short: "Top 3", target: 1, xp: 60 },
    { id: "streak", label: "Get a Double KO", short: "Double KO", target: 1, xp: 70 },
    { id: "bounty", label: "KO the crown leader", short: "Crown KO", target: 1, xp: 80 },
  ];
  const mission = pool[Math.floor(rnd() * pool.length)];
  const map = (["snow", "desert", "candy"] as const)[Math.floor(rnd() * 3)];
  const diff = (["Medium", "Hard", "Extreme"] as Difficulty[])[Math.floor(rnd() * 3)];
  return { date, seed, map, diff, mission };
}
const seededShuffle = <T,>(arr: T[], seed: number): T[] => {
  let st = seed || 1;
  const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/* Local-only play counters (never sent anywhere): read via
   localStorage["playridge:kart-stats-v1"]. first_gift = matches where the
   player looted a gift, first_gift_s = summed seconds-to-first-gift (avg =
   s/first_gift); empty_fire = fire presses with no weapon; quit = unfinished
   match abandoned via menu/home/restart; rematch = rematch button/ask;
   missions_done/missions_total = mission completion rate. */
type KartStats = { matches: number; first_gift: number; first_gift_s: number; empty_fire: number; quit: number; rematch: number; missions_done: number; missions_total: number };
function bumpStats(patch: Partial<KartStats>) {
  try {
    const cur = JSON.parse(localStorage.getItem("playridge:kart-stats-v1") || "{}") as Record<string, unknown>;
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(patch)) {
      const prev = typeof cur[k] === "number" && Number.isFinite(cur[k]) ? (cur[k] as number) : 0;
      next[k] = Math.round((prev + (v ?? 0)) * 10) / 10;
    }
    localStorage.setItem("playridge:kart-stats-v1", JSON.stringify({ ...cur, ...next }));
  } catch {}
}

export default function KartSmashRidge() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [role, setRole] = useState<Role>("offline");
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [name, setName] = useState("Player");
  const [diff, setDiff] = useState<Difficulty>("Medium");
  const [joinCode, setJoinCode] = useState("");
  const [showJoin, setShowJoin] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const [hud, setHud] = useState({ time: RACE_TIME, count: 0, hp: 100, weapon: "none" as Weapon, ammo: 0, reserve: "none" as Weapon, reserveAmmo: 0, shield: false, boost: false, magnet: false, tadga: false, alive: true, respawn: 0, cd: 0, octo: 0, beast: 0 });
  const [board, setBoard] = useState<BoardRow[]>([]);
  /* onboarding: coach -1 off, 0 steer, 1 gift, 2 fire (first match only) */
  const [coach, setCoach] = useState(-1);
  const [giftArrow, setGiftArrow] = useState<{ rel: number; dist: number; dir: string } | null>(null);
  /* hit marker: rel!=null = attacker us disha mein (laal chevron), rel==null = meri goli lagi (centre X) */
  const [hitMark, setHitMark] = useState<{ rel: number | null; key: number } | null>(null);
  const coachRef = useRef({ step: -2, since: 0, ammo: 0, steered: false, fired: false });
  const [fps, setFps] = useState(60); const [ping, setPing] = useState(0); const [netWarn, setNetWarn] = useState("");
  const [lowTier, setLowTier] = useState(false); /* quality tier >=2: no backdrop blur in play */
  const [feed, setFeed] = useState<{ id: number; text: string; color: string }[]>([]);
  const [banner, setBanner] = useState<{ text: string; color: string; key: number } | null>(null);
  const [toast, setToast] = useState<{ text: string; color: string; key: number } | null>(null);
  const [results, setResults] = useState<BoardRow[]>([]);
  const [matchLength, setMatchLength] = useState<MatchLength>(180);
  const [connected, setConnected] = useState(false); /* MQTT open — gates START/rematch */
  const [rematchSent, setRematchSent] = useState(false);
  const [rematchWanted, setRematchWanted] = useState<string | null>(null);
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
  const [reward, setReward] = useState<{ coins: number; xp: number; gems: number; bounty?: number; missionXp?: number } | null>(null);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [daily, setDaily] = useState<DailyChallenge | null>(null);
  const [dailyDone, setDailyDone] = useState(false);
  const [sharedCopied, setSharedCopied] = useState(false);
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
  const matchLengthRef = useRef<MatchLength>(180);
  const myIdxRef = useRef(0);
  const myIdRef = useRef("me-" + Math.random().toString(36).slice(2, 9));
  const rosterRef = useRef<RosterEntry[]>([]);
  const lastActiveRef = useRef<number[]>([]); const afkRef = useRef<boolean[]>([]); const afkWarnRef = useRef<boolean[]>([]);
  const membersRef = useRef<Member[]>([]);
  const codeRef = useRef("");
  const mqttRef = useRef<MiniMqtt | null>(null);
  const startedRef = useRef(false);
  const snapRef = useRef<{ prev: Snap | null; curr: Snap | null }>({ prev: null, curr: null });
  const pendingEvRef = useRef<Ev[]>([]);
  const audioRef = useRef<KartAudio | null>(null);
  const inputRef = useRef({ joyX: 0, joyY: 0, joyId: -1, joyOx: 0, joyOy: 0, keys: new Set<string>(), fire: false, drift: false, jump: false, horn: false, steer: 0, brake: false, gas: false, swap: false });
  /* multitouch: every held control tracks its own pointerIds, so releasing
     one finger never cancels another finger still holding steer/gas/fire */
  const pointerRef = useRef<Record<string, Set<number>>>({ steerL: new Set(), steerR: new Set(), fire: new Set(), drift: new Set(), jump: new Set(), horn: new Set(), gas: new Set(), brake: new Set(), swap: new Set() });
  const joyKnobRef = useRef<HTMLDivElement>(null);
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const lastCountRef = useRef(9);
  const fpsRef = useRef(60); const inputPoolRef = useRef<Input>(blankInput()); const pingRef = useRef(0); const pingEmaRef = useRef(0);
  const snapSeqRef = useRef(0); const lastSnapAtRef = useRef(0);
  const pingSeqRef = useRef(0); const lastPongSeqRef = useRef(0); const lastPongAtRef = useRef(0);
  const mqttOpenRef = useRef(false); const reconnectRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; tries: number }>({ timer: null, tries: 0 });
  /* race epoch: host stamps every start/state/over/input/rematch/afk with a
     strictly increasing epoch; anything from an older race is dropped, so a
     late packet can never corrupt a rematch. */
  const raceEpochRef = useRef(0); const finishedEpochRef = useRef(0);
  const lastOverRef = useRef<{ epoch: number; board: BoardRow[] } | null>(null);
  const wasConnectedRef = useRef(false); const connectInFlightRef = useRef(false);
  const recoveryRef = useRef({ lastJoin: 0, lastReconnect: 0, lastOverPub: 0, lastLobby: 0 });
  const hostAwayRef = useRef(false); const awaySinceRef = useRef(0);
  /* host migration: who the current host is, when we last heard from them,
     and when they explicitly left (0 = still here / silent-drop path) */
  const hostIdRef = useRef("");
  const lastHostAtRef = useRef(0); const hostLeftAtRef = useRef(0);
  const jitterRef = useRef(0); /* snapshot arrival jitter EMA (ms) -> interp delay */
  const lastGuestInputAtRef = useRef<number[]>([]); /* per-kart input flood clamp */
  const assignedCharToastRef = useRef(-1);
  const feedIdRef = useRef(1);
  const slowRef = useRef(0);
  const nameRef = useRef("Player");
  const diffRef = useRef<Difficulty>("Medium");
  const skinRef = useRef(0);
  const charOfRef = useRef<number[]>([0, 1, 2, 3, 4, 5]); /* roster slot -> character index */
  const garageRef = useRef(false);
  const wheelRef = useRef(0);
  const profileRef = useRef(profile);
  const rewardedRef = useRef(false);
  const missionsRef = useRef<Mission[]>([]);
  const dailyRunRef = useRef<DailyChallenge | null>(null);
  const bountyRef = useRef(0);
  const raceStatsRef = useRef({ firstGift: false, startedAt: 0 });
  skinRef.current = showGarage ? previewSkin : skin; garageRef.current = showGarage;
  wheelRef.current = showGarage ? previewWheel : wheel;
  profileRef.current = profile;
  nameRef.current = name; diffRef.current = diff;
  screenRef.current = screen; roleRef.current = role; pausedRef.current = paused; matchLengthRef.current = matchLength;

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
  const exitToPlayRidge = () => {
    try { (window.screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.(); } catch {}
    try { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); } catch {}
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

  const inputActive = (inp: Input) => inp.steer !== 0 || inp.gas || inp.brake || inp.swap || inp.fire || inp.drift || inp.jump || inp.horn || Math.abs(inp.mx) > 0.12 || Math.abs(inp.my) > 0.12;
  function setAfk(idx: number, on: boolean) { /* host only: bot takeover / hand back on real input */
    const sim = simRef.current;
    if (!sim || !sim.karts[idx] || afkRef.current[idx] === on) return;
    afkRef.current[idx] = on;
    const kart = sim.karts[idx];
    kart.bot = on; kart.personality = on ? "aggressive" : "human"; kart.input = blankInput(); kart.aiT = 0;
    const nm = rosterRef.current[idx]?.name || BOT_NAMES[idx % TOTAL];
    pushFeed(on ? `${nm} is AFK — bot took over` : `${nm} is back in control`, on ? "#F59E0B" : LIME);
    if (on && idx === myIdxRef.current) setToast({ text: "You were AFK — bot is driving. Move to take back!", color: "#F59E0B", key: Date.now() });
    if (roleRef.current === "host") publish({ type: "afk", from: myIdRef.current, epoch: raceEpochRef.current, idx, on, name: nm });
  }
  function bumpMission(id: string) {
    let changed = false;
    missionsRef.current = missionsRef.current.map((m) => {
      if (m.id !== id || m.done) return m;
      changed = true;
      const prog = m.prog + 1;
      const done = id !== "survivor" && prog >= m.target;
      if (done) {
        bumpStats({ missions_done: 1 });
        setToast({ text: `Mission complete: ${m.label} +${m.xp} XP`, color: GOLD, key: Date.now() });
        pushFeed(`Mission complete +${m.xp} XP`, GOLD);
        audioRef.current?.streak(); vibrate([30, 40, 30]);
      }
      return { ...m, prog, done };
    });
    if (changed) setMissions([...missionsRef.current]);
  }
  function processEvents(evs: Ev[]) {
    const sc = sceneRef.current, au = audioRef.current;
    const roster = rosterRef.current;
    const my = myIdxRef.current;
    for (const e of evs) {
      /* spatial audio: doori se volume, camera heading se left/right pan.
         Arena ~1300u chaura; 250u ke andar full, 1400u par band. */
      const meK = simRef.current?.karts[my];
      let sScale = 1, sPan = 0;
      if (e.x !== undefined && e.z !== undefined && meK) {
        const dx = e.x - meK.x, dz = e.z - meK.z, d = Math.hypot(dx, dz);
        sScale = Math.max(0, Math.min(1, 1 - Math.max(0, d - 250) / 1150));
        sScale *= sScale;
        if (sc && d > 1) sPan = Math.max(-0.85, Math.min(0.85, Math.sin(Math.atan2(dz, dx) - sc.camHeading)));
      }
      switch (e.k) {
        case "boom": {
          sc?.burst(e.x!, 34, e.z!, "#ff8a3c", 34, 340, 380, 19, 0.8);
          sc?.burst(e.x!, 30, e.z!, "#ffd23f", 18, 220, 300, 15, 0.6);
          sc?.puff(e.x!, 44, e.z!, "#ffb03c", 190, 0.55, 0.85);
          sc?.ring(e.x!, e.z!, (e.r || 120) * 1.15, "#ff8a3c");
          au?.boom((e.r || 0) > 140, sScale, sPan); if (sScale > 0.35 && sc) sc.shake = Math.max(sc.shake, 7 * sScale);
          break;
        }
        case "hit":
          sc?.burst(e.x!, 40, e.z!, "#ffe27a", 20, 280, 300, 19, 0.55); sc?.burst(e.x!, 40, e.z!, "#ff7a1a", 12, 200, 220, 16, 0.5); sc?.puff(e.x!, 44, e.z!, "#ffb03c", 130, 0.4, 0.9); sc?.ring(e.x!, e.z!, 78, "#ffc400");
          if (e.a === my) { au?.hurt(); vibrate(45); if (sc) sc.shake = Math.max(sc.shake, 5); if (e.r !== undefined && sc) setHitMark({ rel: Math.round(angDiff(e.r, sc.camHeading) * 57.3), key: Date.now() + Math.random() }); }
          else if (e.b === my) { au?.hit(); setHitMark({ rel: null, key: Date.now() + Math.random() }); }
          break;
        case "shieldhit": sc?.burst(e.x!, 44, e.z!, "#fde047", 10, 150, 160, 13, 0.45); au?.shieldHit(sScale); break;
        case "spark": sc?.burst(e.x!, 36, e.z!, "#ffe27a", 16, 240, 260, 17, 0.5); sc?.puff(e.x!, 40, e.z!, "#ffb03c", 105, 0.38, 0.9); break;
        case "smoke": sc?.burst(e.x!, 34, e.z!, "#cbd5e1", 1, 24, 46, 16, 0.6, -40); break;
        case "shoot": sc?.burst(e.x!, 36, e.z!, "#ffc400", 9, 130, 90, 16, 0.28, 0); sc?.puff(e.x!, 38, e.z!, "#ffdf6b", 92, 0.3, 0.95); au?.shoot(e.a === my ? 1 : sScale * 0.8, e.a === my ? 0 : sPan); break;
        case "mg": sc?.burst(e.x!, 36, e.z!, "#ffc400", 6, 110, 80, 14, 0.24, 0); sc?.puff(e.x!, 38, e.z!, "#ffdf6b", 76, 0.26, 0.95); au?.mg(e.a === my ? 1 : sScale * 0.8, e.a === my ? 0 : sPan); break;
        case "rocket": au?.rocket(e.a === my ? 1 : sScale, e.a === my ? 0 : sPan); sc?.burst(e.x!, 34, e.z!, "#ffb03c", 10, 120, 120, 14, 0.45); break;
        case "mine": if (e.a === my) au?.bombFall(); break;
        case "empty": if (e.a === my) { bumpStats({ empty_fire: 1 }); au?.tone(220, 160, 0.08, "square", 0.05); setToast({ text: "No weapon — grab a gift box!", color: "#FF5A3C", key: Date.now() }); } break;
        case "swap": if (e.a === my && e.text) { au?.itemUse(); setToast({ text: e.text, color: "#7DD3FC", key: Date.now() }); } break;
        case "ammoout": if (e.a === my) setToast({ text: "Out of ammo — grab the next gift box!", color: "#FF5A3C", key: Date.now() }); break;
        case "dhol": sc?.shockwave(e.x!, simRef.current?.karts[e.a ?? -1]?.y ?? 0, e.z!);
          sc?.ring(e.x!, e.z!, e.r || 245, "#fb923c");
          sc?.burst(e.x!, 40, e.z!, "#fb923c", 26, 330, 260, 15, 0.6);
          au?.boom(false, sScale, sPan); if (sScale > 0.02) au?.tone(90, 45, 0.4, "sine", 0.5 * sScale);
          if (e.a !== my && sc) sc.shake = Math.max(sc.shake, 6);
          break;
        case "pickup": {
          sc?.burst(e.x!, 46, e.z!, e.color || GOLD, 16, 150, 300, 14, 0.7);
          sc?.ring(e.x!, e.z!, 86, e.color || GOLD);
          if (e.a === my) {
            if (!raceStatsRef.current.firstGift) {
              raceStatsRef.current.firstGift = true;
              bumpStats({ first_gift: 1, first_gift_s: Math.max(0, (performance.now() - raceStatsRef.current.startedAt) / 1000 - 3.4) });
            }
            bumpMission("gift");
            au?.pickup();
            if (e.text && /Turbo Boost/.test(e.text)) au?.boost(); /* boost pickup gets its whoosh */
            if (e.text) setToast({ text: e.text, color: e.color || GOLD, key: Date.now() });
          }
          break;
        }
        case "beast": sc?.burst(e.x!, 56, e.z!, "#FF3355", 36, 280, 400, 18, 0.9); sc?.ring(e.x!, e.z!, 150, "#DC2626"); if (e.a === my) { au?.streak(); vibrate([60, 40, 60]); if (sc) sc.shake = Math.max(sc.shake, 7); } break;
        case "octo": sc?.burst(e.x!, 52, e.z!, "#C084FC", 30, 240, 360, 16, 0.85); sc?.ring(e.x!, e.z!, 130, "#A855F7"); if (e.a === my) { au?.streak(); vibrate([40, 40, 40]); } break;
        case "jump": if (e.a === my) au?.jump(); sc?.burst(e.x!, 8, e.z!, "#94a3b8", 6, 90, 70, 13, 0.45, -30); break;
        case "land": if (e.a === my) au?.land(); sc?.burst(e.x!, 8, e.z!, "#94a3b8", 8, 120, 80, 14, 0.45, -30); break;
        case "driftboost": if (e.a === my) { au?.driftSnd(); au?.boost(); vibrate(25); } break;
        case "horn": au?.horn(sScale); break;
        case "portal": au?.portal(sScale); sc?.burst(e.x!, 70, e.z!, "#c084fc", 22, 190, 280, 15, 0.7); break;
        case "respawn": sc?.burst(e.x!, 50, e.z!, "#a3e635", 20, 160, 320, 14, 0.7); sc?.ring(e.x!, e.z!, 95, "#a3e635"); if (e.a === my && sc && e.x !== undefined && e.z !== undefined) { sc.camHeading = Math.atan2(-e.z, -e.x); sc.camPos.set(e.x - Math.cos(sc.camHeading) * CAMERA_CLOSE.spawnDist, 230, e.z - Math.sin(sc.camHeading) * CAMERA_CLOSE.spawnDist); sc.camPull = 0; } break;
        case "kill": {
          const atk = roster[e.a ?? -1], vic = roster[e.b ?? -1];
          if (atk && vic) pushFeed(e.a === e.b ? `${vic.name} got smashed!` : e.a === my ? `You KO'd ${vic.name}!` : e.b === my ? `${atk.name} KO'd you` : `${atk.name} KO'd ${vic.name}`, colorFor(e.a ?? 0));
          if (e.a === my && e.b !== my) { bumpMission("ko"); au?.streak(); vibrate([30, 40, 30]); slowRef.current = performance.now() + 650; if (sc) sc.shake = Math.max(sc.shake, 6); }
          if (e.b === my) { bumpMission("survivor"); vibrate(160); }
          break;
        }
        case "bounty": {
          const atk = roster[e.a ?? -1], vic = roster[e.b ?? -1];
          if (atk && vic) pushFeed(`${atk.name} claimed the crown bounty +${e.r ?? 0} coins`, GOLD);
          if (e.a === my) {
            bountyRef.current += e.r ?? 0;
            setToast({ text: `Crown bounty +${e.r ?? 0} coins!`, color: GOLD, key: Date.now() });
            bumpMission("bounty");
          }
          break;
        }
        case "banner": {
          if (e.a === my && /DOUBLE|TRIPLE|RAMPAGE/.test(e.text || "")) bumpMission("streak");
          if (e.a === undefined || e.a === my) { showBanner(e.text || "", e.color || GOLD); au?.streak(); }
          const st = e.a === my ? streakToast(e.text || "") : "";
          if (st) setToast({ text: st, color: e.color || GOLD, key: Date.now() });
          break;
        }
        case "surge":
          showBanner(`DOUBLE DAMAGE — EVERYONE ${e.r ? Math.round(e.r) + "s" : ""}!`, GOLD);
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
    const ps = pointerRef.current;
    let steer = ps.steerR.size > 0 && ps.steerL.size === 0 ? 1 : ps.steerL.size > 0 && ps.steerR.size === 0 ? -1 : inp.steer;
    if (k.has("a") || k.has("arrowleft")) steer = -1;
    if (k.has("d") || k.has("arrowright")) steer = 1;
    const gas = ps.gas.size > 0 || k.has("w") || k.has("arrowup");
    const brake = ps.brake.size > 0 || k.has("s") || k.has("arrowdown");
    const out = inputPoolRef.current; /* pooled: har frame naya object nahi */
    out.mx = 0; out.my = 0; out.steer = steer; out.gas = gas; out.brake = brake;
    out.fire = pointerRef.current.fire.size > 0 || k.has(" ") || k.has("f");
    out.drift = pointerRef.current.drift.size > 0 || k.has("shift");
    out.jump = pointerRef.current.jump.size > 0 || k.has("j");
    out.horn = inp.horn || k.has("h");
    out.swap = pointerRef.current.swap.size > 0 || k.has("q") || k.has("tab");
    return out;
  }

  function resetInput() {
    for (const s of Object.values(pointerRef.current)) s.clear();
    const inp = inputRef.current;
    inp.steer = 0; inp.gas = false; inp.brake = false; inp.fire = false;
    inp.drift = false; inp.jump = false; inp.horn = false; inp.swap = false;
    inp.joyId = -1; inp.joyX = 0; inp.joyY = 0; inp.keys.clear();
  }
  function colorFor(idx: number): string {
    return CHARACTERS[(charOfRef.current[idx] ?? idx) % TOTAL].paint;
  }
  const blankView = (): ViewKart => ({ idx: 0, name: "", color: "#fff", x: 0, z: 0, y: 0, angle: 0, hp: 100, alive: true, kills: 0, deaths: 0, dmg: 0, weapon: "none", ammo: 0, reserve: "none", reserveAmmo: 0, lvl: 0, shield: false, boost: false, magnet: false, drift: false, emote: -1, speed: 0, steer: 0, octo: false, beast: false, vy: 0, lateral: 0, grounded: true });
  function simView(sim: Sim, out?: ViewKart[]): ViewKart[] {
    const res = out ?? [];
    for (let i = 0; i < sim.karts.length; i++) {
      const k = sim.karts[i], o = res[i] ?? (res[i] = blankView());
      o.idx = k.idx; o.name = k.name; o.color = colorFor(k.idx); o.x = k.x; o.z = k.z; o.y = k.y; o.angle = k.angle;
      o.hp = Math.max(0, k.hp); o.alive = k.alive; o.kills = k.kills; o.deaths = k.deaths; o.dmg = Math.round(k.dmgDealt);
      o.weapon = k.weapon; o.ammo = k.ammo; o.reserve = k.reserve; o.reserveAmmo = k.reserveAmmo; o.shield = k.shieldT > 0; o.boost = k.boostT > 0;
      o.magnet = k.magnetT > 0; o.drift = k.driftT > 0; o.emote = k.emote;
      o.speed = Math.hypot(k.vx, k.vz); o.steer = k.steer; o.octo = k.octoT > 0; o.beast = k.beastT > 0; o.lvl = k.lvl;
      o.vy = k.vy; o.lateral = -k.vx * Math.sin(k.angle) + k.vz * Math.cos(k.angle); o.grounded = k.grounded;
    }
    res.length = sim.karts.length;
    return res;
  }
  function guestView(out?: ViewKart[]): ViewKart[] {
    const { prev, curr } = snapRef.current;
    const roster = rosterRef.current;
    const res = out ?? [];
    if (!curr) {
      for (let i = 0; i < roster.length; i++) {
        const o = res[i] ?? (res[i] = blankView());
        o.idx = i; o.name = roster[i].name; o.color = colorFor(i); o.x = Math.cos(i) * 640; o.z = Math.sin(i) * 640; o.y = 0;
        o.angle = 0; o.hp = 100; o.alive = true; o.kills = 0; o.deaths = 0; o.dmg = 0;
        o.weapon = "none"; o.ammo = 0; o.reserve = "none"; o.reserveAmmo = 0; o.shield = false; o.boost = false; o.magnet = false; o.lvl = 0;
        o.drift = false; o.emote = -1; o.speed = 0; o.steer = 0; o.octo = false; o.beast = false; o.vy = 0; o.lateral = 0; o.grounded = true;
      }
      res.length = roster.length;
      return res;
    }
    /* adaptive interpolation: render slightly in the past (ping+jitter),
       extrapolate <=120ms past the newest snapshot, snap on teleports.
       Own kart leans to the newest frame so steering feels responsive. */
    const alpha = prev ? interpAlpha({ now: performance.now(), prevAt: prev.at, currAt: curr.at, pingMs: pingRef.current, jitterMs: jitterRef.current }) : 1;
    for (let i = 0; i < curr.k.length; i++) {
      const c = curr.k[i], p = prev?.k[i] || c, o = res[i] ?? (res[i] = blankView());
      const a = i === myIdxRef.current ? Math.min(alpha + 0.45, 1.6) : alpha;
      const angP = p[3] / 1000, angC = c[3] / 1000;
      o.idx = i; o.name = roster[i]?.name || BOT_NAMES[i % TOTAL]; /* generic Kart/Player number kabhi nahi */ o.color = colorFor(i);
      o.x = interpPos(p[0], c[0], a); o.z = interpPos(p[1], c[1], a); o.y = interpPos(p[2], c[2], a, 260);
      o.angle = angP + angDiff(angC, angP) * Math.min(a, 1.25);
      o.hp = c[4]; o.alive = c[5] === 1; o.kills = c[6]; o.deaths = c[7]; o.dmg = Math.round(Number(c[13]) || 0);
      o.weapon = CODE_WEAPON[c[8]] || "none"; o.ammo = c[9]; o.reserve = CODE_WEAPON[c[14]] || "none"; o.reserveAmmo = Number(c[15]) || 0;
      o.lvl = o.y > 80 ? 1 : o.y < -60 ? 2 : 0;
      o.shield = (c[10] & 1) !== 0; o.boost = (c[10] & 2) !== 0; o.magnet = (c[10] & 4) !== 0;
      o.drift = (c[10] & 8) !== 0; o.emote = c[11]; o.speed = c[12]; o.steer = 0; o.octo = (c[10] & 16) !== 0; o.beast = (c[10] & 32) !== 0;
      o.vy = 0; o.lateral = 0; o.grounded = Math.abs(o.y - lvlY(o.lvl)) < 26;
    }
    res.length = curr.k.length;
    return res;
  }
  function menuView(t: number, out?: ViewKart[]): ViewKart[] {
    const res = out ?? [];
    for (let i = 0; i < TOTAL; i++) {
      const o = res[i] ?? (res[i] = blankView());
      o.idx = i; o.hp = 100; o.alive = true; o.kills = 0; o.deaths = 0; o.dmg = 0;
      o.weapon = "none"; o.ammo = 0; o.reserve = "none"; o.reserveAmmo = 0; o.shield = false; o.boost = false; o.magnet = false; o.lvl = 0;
      o.drift = false; o.emote = -1; o.octo = false; o.beast = false; o.y = 0; o.vy = 0; o.lateral = 0; o.grounded = true;
      if (i === 0) {
        o.name = nameRef.current || "Player";
        o.color = SKINS[skinRef.current]?.color || KART_COLORS[0];
        o.x = 40; o.z = 820; o.angle = Math.PI + Math.sin(t * 0.45) * 0.10;
        o.speed = 0; o.steer = Math.sin(t * 0.45) * 0.25;
      } else {
        const a = ((i - 1) / 5) * Math.PI * 2 + t * 0.16;
        o.name = BOT_NAMES[i];
        o.color = KART_COLORS[i];
        o.x = Math.cos(a) * 400; o.z = Math.sin(a) * 400; o.angle = a + Math.PI / 2;
        o.speed = 95; o.steer = 0.3;
      }
    }
    res.length = TOTAL;
    return res;
  }
  function boardOf(view: ViewKart[]): BoardRow[] {
    return view.map((v) => ({ idx: v.idx, name: v.name, color: v.color, kills: v.kills, deaths: v.deaths, dmg: v.dmg, hp: Math.round(v.hp), alive: v.alive }))
      .sort((a, b) => b.kills - a.kills || b.dmg - a.dmg || a.deaths - b.deaths || a.idx - b.idx); /* tiebreak: KO > damage > fewest deaths */
  }
  function finishRace(view: ViewKart[], boardOverride?: BoardRow[]) {
    resetInput();
    const epoch = raceEpochRef.current;
    if (epoch && finishedEpochRef.current === epoch) return; /* over + state fallback + watchdog may all fire — finish once */
    finishedEpochRef.current = epoch;
    const rows = boardOverride && boardOverride.length
      ? [...boardOverride].sort((a, b) => b.kills - a.kills || b.dmg - a.dmg || a.deaths - b.deaths || a.idx - b.idx)
      : boardOf(view);
    setResults(rows); setBoard(rows); /* final board stays correct on the over screen */
    if (epoch) lastOverRef.current = { epoch, board: rows };
    if (!rewardedRef.current) {
      rewardedRef.current = true;
      const meRow = rows.find((r) => r.idx === myIdxRef.current);
      const rank = rows.findIndex((r) => r.idx === myIdxRef.current) + 1;
      const ko = meRow?.kills ?? 0;
      const wasDone = new Set(missionsRef.current.filter((m) => m.done).map((m) => m.id));
      missionsRef.current = missionsRef.current.map((m) => {
        if (m.id === "podium") return { ...m, prog: rank <= 3 ? 1 : 0, done: rank <= 3 };
        if (m.id === "survivor") { const d = meRow?.deaths ?? 99; return { ...m, prog: d, done: d <= m.target }; }
        if (m.id === "dmg") { const prog = Math.max(m.prog, meRow?.dmg ?? 0); return { ...m, prog, done: prog >= m.target }; }
        const prog = m.id === "ko" ? Math.max(m.prog, ko) : m.prog;
        return { ...m, prog, done: m.done || prog >= m.target };
      });
      setMissions([...missionsRef.current]);
      const newlyDone = missionsRef.current.filter((m) => m.done && !wasDone.has(m.id)).length;
      if (newlyDone) bumpStats({ missions_done: newlyDone });
      const dailyRun = dailyRunRef.current;
      if (dailyRun && missionsRef.current.some((m) => m.id === dailyRun.mission.id && m.done)) {
        try { localStorage.setItem(`playridge:kart-daily-${dailyRun.date}`, "1"); } catch {}
        setDailyDone(true);
      }
      const idle = ko === 0 && (meRow?.dmg ?? 0) === 0; /* 0 KO + 0 damage = sirf minimal reward, gem bilkul nahi */
      const missionXp = idle ? 0 : missionsRef.current.filter((m) => m.done).reduce((t, m) => t + m.xp, 0);
      const bounty = idle ? 0 : bountyRef.current;
      const coins = idle ? 5 : 20 + ko * 15 + (rank === 1 ? 50 : rank === 2 ? 25 : rank === 3 ? 10 : 0) + bounty;
      const xp = idle ? 5 : 30 + ko * 20 + (rank === 1 ? 40 : 0) + missionXp;
      const gems = !idle && rank === 1 ? 1 : 0;
      setReward({ coins, xp, gems, bounty, missionXp });
      const next = { ...profileRef.current, coins: profileRef.current.coins + coins, gems: profileRef.current.gems + gems, xp: profileRef.current.xp + xp };
      profileRef.current = next; setProfile(next);
      try { localStorage.setItem("playridge:kart-profile", JSON.stringify(next)); } catch {}
    }
    setScreen("over");
    audio().engine(false, 0, false);
    const winner = boardOf(view)[0];
    if (winner && winner.idx === myIdxRef.current) audio().win(); else audio().finish();
  }
  async function shareText(title: string, text: string, url: string): Promise<boolean> {
    /* native share sheet first (mobile), clipboard only as fallback */
    if (typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare({ title, text, url }))) {
      try { await navigator.share({ title, text, url }); return true; }
      catch (err) { if ((err as Error)?.name === "AbortError") return true; /* user closed sheet: do not also copy */ }
    }
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove(); return true;
    }
  }
  async function copyResult() { /* share result: navigator.share, else copy */
    const me = results.find((r) => r.idx === myIdxRef.current);
    if (!me) return;
    const pos = results.findIndex((r) => r.idx === myIdxRef.current) + 1;
    const dailyRun = dailyRunRef.current;
    const lines = [
      `Kart Smash Ridge — ${pos === 1 ? (me.kills === 0 ? "VICTORY! (0 KO — won on tie-break: damage, then fewest deaths)" : "VICTORY!") : `#${pos} of ${results.length}`}`,
      `${me.name}: ${me.kills} KO · ${me.dmg} DMG · ${me.deaths} deaths`,
      ...results.slice(0, 3).map((r, i) => `${i + 1}. ${r.name} — ${r.kills} KO · ${r.dmg} DMG · ${r.deaths} deaths`),
      ...(dailyRun ? [`Daily ${dailyRun.date}: ${dailyRun.mission.label}${missions[0]?.done ? " (done)" : ""}`] : []),
      `Play: ${window.location.origin}/games/kart-smash`,
    ];
    const text = lines.join("\n");
    await shareText("Kart Smash Ridge", text, `${window.location.origin}/games/kart-smash`);
    setSharedCopied(true); audio().click();
  }
  function beginRace(roster: RosterEntry[], myIdx: number, asGuest: boolean, duration: MatchLength = matchLengthRef.current, epoch?: number) {
    raceEpochRef.current = parseEpoch(epoch) ?? nextEpoch(raceEpochRef.current);
    lastOverRef.current = null; setResults([]); setBoard([]);
    rosterRef.current = roster;
    /* racer picks travel with the roster (host-resolved unique), so every
       screen shows the same driver in the same kart */
    charOfRef.current = assignCharacters(
      roster.map((r, i) => r.char ?? (i === myIdx ? ((skinRef.current % TOTAL) + TOTAL) % TOTAL : undefined)), TOTAL);
    lastActiveRef.current = roster.map(() => performance.now());
    afkRef.current = roster.map(() => false); afkWarnRef.current = roster.map(() => false);
    setSharedCopied(false);
    myIdxRef.current = myIdx;
    startedRef.current = true;
    snapRef.current = { prev: null, curr: null }; snapSeqRef.current = 0; lastSnapAtRef.current = performance.now(); hostAwayRef.current = false; setNetWarn("");
    pendingEvRef.current = [];
    setFeed([]); setBanner(null); setToast(null); setPaused(false); setReward(null); rewardedRef.current = false;
    setRematchSent(false); setRematchWanted(null);
    matchLengthRef.current = duration; setMatchLength(duration);
    setHud((h) => ({ ...h, time: duration, count: 3.4 }));
    missionsRef.current = dailyRunRef.current ? [{ ...dailyRunRef.current.mission, prog: 0, done: false }] : pickMissions(); setMissions(missionsRef.current); bountyRef.current = 0;
    raceStatsRef.current = { firstGift: false, startedAt: performance.now() };
    bumpStats({ matches: 1, missions_total: missionsRef.current.length });
    coachRef.current = { step: -2, since: 0, ammo: 0, steered: false, fired: false }; setCoach(-1); setGiftArrow(null);
    for (const set of Object.values(pointerRef.current)) set.clear();
    resetInput();
    lastCountRef.current = 9;
    if (!asGuest) simRef.current = createSim(roster, diffRef.current, duration, mapRef.current);
    else simRef.current = null;
    const sc = sceneRef.current;
    if (sc) {
      const [spx, spz] = MAPS[mapRef.current].spawns[myIdx % TOTAL];
      sc.camHeading = Math.atan2(-spz, -spx);
      sc.camPos.set(spx - Math.cos(sc.camHeading) * CAMERA_CLOSE.spawnDist, 230, spz - Math.sin(sc.camHeading) * CAMERA_CLOSE.spawnDist);
      sc.topView = false; sc.freeCam = null;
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
    const myChar = ((skinRef.current % TOTAL) + TOTAL) % TOTAL;
    const botChars = CHARACTERS.map((_, i) => i).filter((i) => i !== myChar);
    const roster: RosterEntry[] = [
      { id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), bot: false, char: myChar },
      ...botChars.map((c) => ({ id: `bot-${c}`, name: BOT_NAMES[c], bot: true, char: c })),
    ];
    setRole("offline"); roleRef.current = "offline"; pingRef.current = 0; pingEmaRef.current = 0; setPing(0); setNetWarn("");
    beginRace(roster, 0, false);
  }
  function startDaily() {
    const d = daily || dailyChallengeFor();
    setDaily(d); dailyRunRef.current = d;
    setDiff(d.diff); diffRef.current = d.diff;
    setMapTheme(d.map); mapRef.current = d.map; sceneRef.current?.setMap(d.map);
    setStatus(`Daily ${d.date}: ${d.mission.label} · ${d.map} map · ${d.diff} bots`);
    startOffline();
  }
  function applyMap(m: unknown) { /* host ka map guest par bhi — layout ab map-wise alag hai */
    if ((m === "snow" || m === "desert" || m === "candy") && m !== mapRef.current) {
      setMapTheme(m); mapRef.current = m; sceneRef.current?.setMap(m);
    }
  }
  function topic() { return `playridge/kart/${codeRef.current}/msg`; }
  function publish(obj: unknown) { mqttRef.current?.publish(topic(), JSON.stringify(obj)); }
  const myPick = () => ((skinRef.current % TOTAL) + TOTAL) % TOTAL;
  function applyMembers(raw: unknown) {
    const members = sanitizeMembers(raw, TOTAL);
    if (!members.length) return;
    membersRef.current = members; setMembers(members);
    hostIdRef.current = members[0].id;
    const me = members.find((m) => m.id === myIdRef.current);
    if (me && me.char !== undefined && me.char !== myPick() && assignedCharToastRef.current !== me.char && screenRef.current === "room") {
      assignedCharToastRef.current = me.char;
      setToast({ text: `${CHARACTERS[myPick()].name} was taken — you are ${CHARACTERS[me.char].name}`, color: GOLD, key: Date.now() });
    }
  }
  function resolveMemberChars() { /* host: unique racers, first claim wins */
    const assigned = assignCharacters(membersRef.current.map((m) => m.char), TOTAL);
    membersRef.current = membersRef.current.map((m, i) => ({ ...m, char: assigned[i] }));
    setMembers(membersRef.current);
  }
  function pickRacer(char: number) {
    if (screenRef.current !== "room" || roleRef.current === "offline") return;
    audio().ensure(); audio().click();
    assignedCharToastRef.current = -1;
    if (roleRef.current === "host") {
      membersRef.current = membersRef.current.map((m) => (m.id === myIdRef.current ? { ...m, char } : m));
      resolveMemberChars();
      publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
    } else {
      /* optimistic local pick; host resolves conflicts and broadcasts back */
      membersRef.current = membersRef.current.map((m) => (m.id === myIdRef.current ? { ...m, char } : m));
      setMembers(membersRef.current);
      publish({ type: "pick", from: myIdRef.current, char });
    }
  }
  /* Host migration: I am the next member and the host left / went silent.
     Rebuild the authoritative sim from the last snapshot I received
     (positions/HP/KO/weapons/timers), turn the old host's kart into a bot,
     and announce myself — other guests keep playing, inputs now come to me.
     Honest limit: projectile flight + exact power-up timers are not in the
     snapshot, so those restart clean; everything scored is preserved. */
  function becomeHost(reason: string) {
    if (roleRef.current !== "guest" || !codeRef.current) return;
    const oldHostId = hostIdRef.current || membersRef.current[0]?.id || "";
    const rest = membersRef.current.filter((m) => m.id !== oldHostId);
    if (!rest.some((m) => m.id === myIdRef.current)) return; /* eligible nahi to epoch bump bhi nahi */
    /* fencing: takeover par epoch bump — purane host ke packets ab stale hain */
    raceEpochRef.current = nextEpoch(raceEpochRef.current);
    const rosterChars = new Map(rosterRef.current.map((r) => [r.id, r.char]));
    const members = [...rest.filter((m) => m.id === myIdRef.current), ...rest.filter((m) => m.id !== myIdRef.current)]
      .map((m) => ({ ...m, char: rosterChars.get(m.id) ?? m.char })); /* roster racer wins over stale lobby copy */
    membersRef.current = members; setMembers(members);
    hostIdRef.current = myIdRef.current; hostLeftAtRef.current = 0; hostAwayRef.current = false;
    lastHostAtRef.current = performance.now();
    setRole("host"); roleRef.current = "host";
    const roster = rosterRef.current;
    if (startedRef.current && roster.length && screenRef.current !== "room") {
      const snap = snapRef.current.curr;
      const sim = createSim(roster, diffRef.current, matchLengthRef.current, mapRef.current);
      if (snap) {
        const ageS = Math.min(10, Math.max(0, (performance.now() - snap.at) / 1000));
        sim.timeLeft = Math.max(0, snap.t - ageS); sim.elapsed = snap.el + ageS;
        sim.countT = Math.max(0, snap.count - ageS);
        sim.phase = sim.timeLeft <= 0 ? "over" : sim.countT > 0 ? "count" : "race";
        sim.tadgaT = snap.tadga ? 10 : 0;
        snap.k.forEach((row, i) => {
          const k = sim.karts[i]; if (!k) return;
          k.x = row[0]; k.z = row[1]; k.y = row[2]; k.angle = row[3] / 1000;
          k.hp = row[4]; k.alive = row[5] === 1; k.kills = row[6]; k.deaths = row[7];
          k.weapon = CODE_WEAPON[row[8]] || "none"; k.ammo = row[9];
          k.reserve = CODE_WEAPON[row[14]] || "none"; k.reserveAmmo = Number(row[15]) || 0;
          k.shieldT = (row[10] & 1) ? 2 : 0; k.boostT = (row[10] & 2) ? 2 : 0;
          k.magnetT = (row[10] & 4) ? 3 : 0; k.octoT = (row[10] & 16) ? 4 : 0; k.beastT = (row[10] & 32) ? 5 : 0;
          k.emote = row[11]; k.dmgDealt = Number(row[13]) || 0;
          k.vx = Math.cos(k.angle) * (Number(row[12]) || 0); k.vz = Math.sin(k.angle) * (Number(row[12]) || 0);
          k.lvl = k.y > 80 ? 1 : k.y < -60 ? 2 : 0;
          if (!k.alive) k.respawnT = 2.5;
        });
        snap.pk.forEach((row, i) => { if (sim.pickups[i]) sim.pickups[i].active = row[2] >= 0; });
        snapSeqRef.current = snap.seq;
      }
      roster.forEach((r, i) => {
        const k = sim.karts[i]; if (!k) return;
        if (r.id === oldHostId && !r.bot) { k.bot = true; k.personality = "aggressive"; }
        else if (!r.bot && members.some((m) => m.id === r.id)) { k.bot = false; k.personality = "human"; }
      });
      simRef.current = sim;
      lastActiveRef.current = roster.map(() => performance.now());
      afkRef.current = roster.map(() => false); afkWarnRef.current = roster.map(() => false);
    }
    const announce = () => {
      publish({ type: "hostchange", from: myIdRef.current, hostId: myIdRef.current, members: membersRef.current, epoch: raceEpochRef.current, started: startedRef.current, roster: startedRef.current ? rosterRef.current : undefined, duration: matchLengthRef.current, map: mapRef.current, diff: diffRef.current });
      publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
      if (startedRef.current && simRef.current) { broadcastState(); if (simRef.current.phase === "over") publishOver(); }
    };
    announce(); setTimeout(announce, 700); setTimeout(announce, 1800);
    setStatus("You are the new host — the game continues!");
    pushFeed(`You are the new host (${reason})`, GOLD);
    setToast({ text: "Host left — you are the new host. Game on!", color: GOLD, key: Date.now() });
    audio().streak(); vibrate([40, 50, 40]);
  }
  function scheduleReconnect() {
    const r = reconnectRef.current;
    if (r.timer || roleRef.current === "offline" || !codeRef.current) return;
    r.tries += 1;
    setNetWarn("Connection lost — reconnecting…");
    r.timer = setTimeout(() => {
      r.timer = null;
      if (roleRef.current === "offline" || !codeRef.current) return;
      connectMqtt(() => {}, true);
    }, Math.min(8000, 1000 * 2 ** Math.min(r.tries - 1, 3)));
  }
  function connectMqtt(onOpen: () => void, isReconnect = false) {
    mqttRef.current?.close();
    const mqtt = new MiniMqtt();
    /* code wala broker hi — host/guest same jagah. A locally-set custom broker
       (playridge:kart-broker) overrides pinning so a private/local broker can
       be used; everyone in the room must set the same one. */
    let customBroker = "";
    try { customBroker = localStorage.getItem("playridge:kart-broker") || ""; } catch {}
    mqtt.pinnedBroker = customBroker && !BROKERS.includes(customBroker) ? null : brokerFromCode(codeRef.current);
    mqttRef.current = mqtt;
    mqttOpenRef.current = false; setConnected(false); connectInFlightRef.current = true;
    mqtt.onFail = () => { if (mqttRef.current !== mqtt) return; connectInFlightRef.current = false; mqttOpenRef.current = false; setConnected(false); setStatus("Connection failed — retrying…"); scheduleReconnect(); };
    mqtt.onClose = () => { if (mqttRef.current !== mqtt) return; connectInFlightRef.current = false; mqttOpenRef.current = false; setConnected(false); scheduleReconnect(); };
    mqtt.onOpen = () => {
      connectInFlightRef.current = false;
      mqttOpenRef.current = true; wasConnectedRef.current = true; setConnected(true); reconnectRef.current.tries = 0;
      mqtt.subscribe(topic());
      if (!isReconnect) { onOpen(); return; }
      /* rejoin after a drop: guest re-announces (host welcomes existing members
         even mid-race, state stream then resumes); host re-sends lobby/state */
      setStatus("Reconnected!");
      if (roleRef.current === "guest") {
        [0, 1600, 3200].forEach((d) => setTimeout(() => {
          if (roleRef.current === "guest" && mqttOpenRef.current && codeRef.current) publish({ type: "join", id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick() });
        }, d));
      } else if (roleRef.current === "host") {
        publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        if (startedRef.current) { broadcastState(); if (simRef.current?.phase === "over") publishOver(); }
      }
    };
    const limiter = new RateLimiter();
    mqtt.onMsg = (_t, payload) => {
      let m: Record<string, unknown>;
      try { m = JSON.parse(payload) as Record<string, unknown>; } catch { return; }
      const sender = typeof m.from === "string" ? m.from : typeof m.id === "string" ? m.id : "";
      if (sender && sender !== myIdRef.current && !limiter.allow(sender, rateKindFor(m.type))) return; /* flood drop */
      handleMsg(m);
    };
    mqtt.connect();
  }
  function createRoom() {
    dailyRunRef.current = null;
    goLandscape();
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let code = String(preferredBroker() + 1); /* pehla char = broker index (pinning) */
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
    codeRef.current = code; setRoomCode(code); wasConnectedRef.current = false;
    raceEpochRef.current = 0; finishedEpochRef.current = 0; lastOverRef.current = null;
    setRole("host"); roleRef.current = "host";
    startedRef.current = false;
    const me: Member = { id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick() };
    hostIdRef.current = myIdRef.current; hostLeftAtRef.current = 0; lastHostAtRef.current = performance.now();
    membersRef.current = [me]; setMembers([me]); setRoomMessages([]);
    setStatus("Connecting…"); setScreen("room");
    connectMqtt(() => setStatus("Room ready — share the code!"));
  }
  function joinRoom(codeOverride?: string) {
    dailyRunRef.current = null;
    const norm = normalizeRoomCode(codeOverride ?? joinCode);
    if (norm.error) { setJoinError(norm.error); setShowJoin(true); setStatus(norm.error); return; }
    setJoinError(""); setShowJoin(false);
    const code = norm.code; setJoinCode(code);
    hostIdRef.current = ""; hostLeftAtRef.current = 0; lastHostAtRef.current = performance.now();
    goLandscape();
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    codeRef.current = code; setRoomCode(code); wasConnectedRef.current = false;
    raceEpochRef.current = 0; finishedEpochRef.current = 0; lastOverRef.current = null;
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
        publish({ type: "join", id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick() });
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
  function pickMatchLength(d: MatchLength) {
    if (roleRef.current !== "host") return;
    matchLengthRef.current = d; setMatchLength(d); audio().ensure(); audio().click();
    publish({ type: "mode", from: myIdRef.current, duration: d, map: mapRef.current });
  }
  function hostStart() {
    if (roleRef.current !== "host") return;
    if (!mqttOpenRef.current) { /* START while connecting would strand guests in the lobby */
      setStatus("Connecting… START unlocks when the room is online");
      return;
    }
    goLandscape();
    showLoadingThen(() => hostStartNow());
  }
  function hostStartNow() {
    if (roleRef.current !== "host" || !mqttOpenRef.current) { setStatus("Connection lost — reconnecting… press START again when online"); return; }
    audio().ensure(); audio().click();
    resolveMemberChars();
    const humans: RosterEntry[] = membersRef.current.map((m) => ({ id: m.id, name: m.name, bot: false, char: m.char }));
    const taken = new Set(humans.map((h) => h.char));
    const bots: RosterEntry[] = CHARACTERS.map((_, i) => i).filter((i) => !taken.has(i))
      .slice(0, TOTAL - humans.length)
      .map((c) => ({ id: `bot-${c}`, name: BOT_NAMES[c], bot: true, char: c }));
    const roster = [...humans, ...bots];
    const epoch = nextEpoch(raceEpochRef.current); /* rematch = new epoch, old packets die */
    publish({ type: "start", from: myIdRef.current, epoch, roster, diff: diffRef.current, duration: matchLengthRef.current, map: mapRef.current });
    beginRace(roster, roster.findIndex((r) => r.id === myIdRef.current), false, matchLengthRef.current, epoch);
  }
  function publishOver() { /* final board travels with over, repeated once — a lost packet can't strand guests */
    const sim = simRef.current;
    if (!sim || roleRef.current !== "host") return;
    const epoch = raceEpochRef.current;
    const board = boardOf(simView(sim));
    lastOverRef.current = { epoch, board };
    publish({ type: "over", from: myIdRef.current, epoch, board });
    setTimeout(() => {
      if (roleRef.current === "host" && raceEpochRef.current === epoch && mqttOpenRef.current && simRef.current?.phase === "over")
        publish({ type: "over", from: myIdRef.current, epoch, board });
    }, 800);
  }
  function leaveToMenu(msg = "", quit = false) {
    resetInput();
    if (quit && screenRef.current === "play") bumpStats({ quit: 1 });
    dailyRunRef.current = null;
    if (reconnectRef.current.timer) clearTimeout(reconnectRef.current.timer);
    reconnectRef.current = { timer: null, tries: 0 }; mqttOpenRef.current = false; wasConnectedRef.current = false; connectInFlightRef.current = false; setConnected(false); hostAwayRef.current = false;
    raceEpochRef.current = 0; finishedEpochRef.current = 0; lastOverRef.current = null;
    pingRef.current = 0; pingEmaRef.current = 0; setPing(0); setNetWarn("");
    hostIdRef.current = ""; hostLeftAtRef.current = 0;
    if (mqttRef.current && codeRef.current) publish({ type: "leave", id: myIdRef.current });
    mqttRef.current?.close(); mqttRef.current = null;
    codeRef.current = ""; setRoomCode("");
    membersRef.current = []; setMembers([]);
    startedRef.current = false; simRef.current = null;
    setRole("offline"); roleRef.current = "offline";
    setPaused(false); setStatus(msg); setScreen("menu");
    /* landscape lock poori Kart session rahega — unlock sirf EXIT/unmount par,
       warna menu aate hi portrait flip phir tap par landscape flip hota tha */
    audio().engine(false, 0, false); /* menu music keeps playing */
  }
  function sanitizeBoard(raw: unknown): BoardRow[] {
    return sanitizeBoardRows(raw, TOTAL,
      (idx) => rosterRef.current[idx]?.name || BOT_NAMES[idx % TOTAL],
      (idx) => colorFor(idx));
  }
  function handleMsg(m: Record<string, unknown>) {
    const type = m.type as string;
    if (type === "chat" && m.from !== myIdRef.current) {
      const sender = membersRef.current.find((x) => x.id === m.from);
      if (!sender && m.from !== hostIdRef.current) return; /* sirf room members */
      /* naam member record se, sender ke claim se nahi — impersonation band */
      const senderName = sender?.name || rosterRef.current.find((r) => r.id === m.from)?.name || "Player";
      const chat = sanitizeChat(senderName, m.text); if (!chat) return;
      setRoomMessages((prev) => [...prev.slice(-29), chat]);
      audio().pickup(); return;
    }
    if (type === "ping" && m.from !== myIdRef.current && (m.to === myIdRef.current || m.to === undefined)) { publish({ type: "pong", to: m.from, t: m.t, n: m.n }); return; }
    if (type === "pong" && m.to === myIdRef.current) {
      const n = Number(m.n), rtt = performance.now() - Number(m.t);
      if (!Number.isFinite(rtt) || rtt < 0 || rtt > 30000) return;
      /* late pong (a newer ping is already out) still proves the link is alive:
         accept any not-yet-seen seq, but clamp the sample so one 8s RTT can't
         spike the HUD/EMA — display caps at 999ms. */
      if (!Number.isFinite(n) || n > pingSeqRef.current || n <= lastPongSeqRef.current) return; /* duplicate/older-than-processed */
      lastPongSeqRef.current = n; lastPongAtRef.current = performance.now();
      const sample = clamp(rtt, 1, 999);
      const w = sample > 400 ? 0.25 : 0.5;
      pingEmaRef.current = pingEmaRef.current ? pingEmaRef.current * (1 - w) + sample * w : sample;
      pingRef.current = Math.min(999, Math.round(pingEmaRef.current)); setPing(pingRef.current); return;
    }
    if (type === "hostaway" && roleRef.current === "guest" && m.from === hostIdRef.current) { hostAwayRef.current = m.away === true; return; }
    if (type === "hostchange" && roleRef.current !== "offline") {
      /* fencing: sender khud host ho, existing member ho, epoch naya ho —
         warna koi bhi room hijack kar sakta tha */
      if (!acceptHostChange({ from: m.from, hostId: m.hostId, myId: myIdRef.current, epoch: m.epoch, currentEpoch: raceEpochRef.current, memberIds: membersRef.current.map((x) => x.id) })) return;
      const wasHost = roleRef.current === "host";
      const members = sanitizeMembers(m.members, TOTAL);
      if (!members.some((x) => x.id === m.hostId)) return;
      raceEpochRef.current = Number(m.epoch);
      applyMembers(members);
      hostIdRef.current = m.hostId as string; hostLeftAtRef.current = 0; hostAwayRef.current = false;
      lastHostAtRef.current = performance.now();
      if (wasHost) {
        setRole("guest"); roleRef.current = "guest"; simRef.current = null;
        publish({ type: "join", id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick() });
      }
      const hostName = members.find((x) => x.id === m.hostId)?.name || "Player";
      setStatus(`${hostName} is the new host — game on!`);
      pushFeed(`${hostName} is the new host`, GOLD);
      setToast({ text: `Host changed — ${hostName} is hosting now`, color: GOLD, key: Date.now() });
      return;
    }
    if (roleRef.current === "host") {
      if (type === "join") {
        const id = typeof m.id === "string" ? m.id.slice(0, 40) : "", nm = sanitizeName(m.name);
        if (!id || id === myIdRef.current) return;
        const rosterIdx = rosterRef.current.findIndex((r) => r.id === id && !r.bot);
        if (membersRef.current.some((x) => x.id === id) || (startedRef.current && rosterIdx >= 0)) {
          /* rejoin (drop, AFK bot, or left-and-came-back): hand the kart back,
             reset the AFK clock, and resync epoch/roster/final board. */
          if (!membersRef.current.some((x) => x.id === id)) {
            membersRef.current = [...membersRef.current, { id, name: nm, char: sanitizeChar(m.char, TOTAL) }];
            resolveMemberChars();
          }
          if (startedRef.current && rosterIdx >= 0 && rosterIdx !== myIdxRef.current && simRef.current?.karts[rosterIdx]) {
            lastActiveRef.current[rosterIdx] = performance.now(); afkWarnRef.current[rosterIdx] = false;
            if (afkRef.current[rosterIdx]) setAfk(rosterIdx, false);
            else if (simRef.current.karts[rosterIdx].bot) { /* left earlier: permanent bot -> human again */
              const kart = simRef.current.karts[rosterIdx];
              kart.bot = false; kart.personality = "human"; kart.input = blankInput(); kart.aiT = 0;
              pushFeed(`${rosterRef.current[rosterIdx].name} rejoined — back in control`, LIME);
              publish({ type: "afk", from: myIdRef.current, epoch: raceEpochRef.current, idx: rosterIdx, on: false, name: rosterRef.current[rosterIdx].name });
            }
          }
          publish({
            type: "welcome", from: myIdRef.current, to: id, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current,
            started: startedRef.current, epoch: raceEpochRef.current,
            roster: startedRef.current ? rosterRef.current : undefined, diff: diffRef.current,
            over: lastOverRef.current && lastOverRef.current.epoch === raceEpochRef.current ? lastOverRef.current.board : undefined,
          });
          if (startedRef.current) { broadcastState(); if (simRef.current?.phase === "over") publishOver(); }
          return;
        }
        if (startedRef.current) { publish({ type: "error", to: id, msg: "Race already started" }); return; }
        if (membersRef.current.length >= TOTAL) { publish({ type: "error", to: id, msg: "Room full" }); return; }
        membersRef.current = [...membersRef.current, { id, name: nm, char: sanitizeChar(m.char, TOTAL) }];
        resolveMemberChars();
        publish({ type: "welcome", from: myIdRef.current, to: id, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        audio().pickup();
      } else if (type === "pick") {
        if (startedRef.current && screenRef.current !== "room") return;
        const member = membersRef.current.find((x) => x.id === m.from);
        const char = sanitizeChar(m.char, TOTAL);
        if (!member || char === undefined) return;
        membersRef.current = membersRef.current.map((x) => (x.id === member.id ? { ...x, char } : x));
        resolveMemberChars();
        publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
      } else if (type === "input" && simRef.current) {
        if (!isCurrentEpoch(m.epoch, raceEpochRef.current)) return; /* input from a previous race */
        const idx = rosterRef.current.findIndex((r) => r.id === m.from && !r.bot);
        if (idx >= 0 && idx !== myIdxRef.current && simRef.current.karts[idx]) {
          const nowMs = performance.now();
          if (nowMs - (lastGuestInputAtRef.current[idx] || 0) < 25) return; /* flood clamp: legit clients send 10-20Hz */
          lastGuestInputAtRef.current[idx] = nowMs;
          const inp: Input = sanitizeInput(m); /* controls only — never position/speed */
          if (inputActive(inp)) {
            lastActiveRef.current[idx] = performance.now(); afkWarnRef.current[idx] = false;
            if (afkRef.current[idx]) setAfk(idx, false); /* player moved — hand control back */
          }
          if (!afkRef.current[idx]) simRef.current.karts[idx].input = inp;
        }
      } else if (type === "rematch") {
        if (!isCurrentEpoch(m.epoch, raceEpochRef.current) || screenRef.current !== "over") return; /* stale/early rematch ask */
        if (!membersRef.current.some((x) => x.id === m.from)) return;
        const nm = sanitizeName(m.name);
        setRematchWanted(nm); pushFeed(`${nm} wants a rematch!`, GOLD); audio().pickup();
      } else if (type === "leave") {
        const id = m.id as string;
        membersRef.current = membersRef.current.filter((x) => x.id !== id);
        setMembers(membersRef.current);
        const idx = rosterRef.current.findIndex((r) => r.id === id);
        if (startedRef.current && simRef.current && idx >= 0 && idx !== myIdxRef.current) {
          afkRef.current[idx] = false; /* left for good — permanent bot, no AFK hand-back */
          simRef.current.karts[idx].bot = true;
          simRef.current.karts[idx].personality = "aggressive";
          pushFeed(`${rosterRef.current[idx].name} left — bot took over`, "#94a3b8");
          publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        } else publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
      }
    } else if (roleRef.current === "guest") {
      /* host-only message types must come from the current host once known
         (welcome is how we learn the host, so it is exempt + addressed to me) */
      const hostOnly = ["lobby", "mode", "start", "state", "over", "afk", "afkwarn", "error"];
      if ((type === "state" || type === "over") && typeof m.from === "string" && m.from !== hostIdRef.current
        && isNewerEpoch(m.epoch, raceEpochRef.current)
        && membersRef.current.some((x) => x.id === m.from)) {
        /* hostchange miss ho gaya tha — naye epoch wala member hi naya host hai */
        hostIdRef.current = m.from; raceEpochRef.current = parseEpoch(m.epoch) ?? raceEpochRef.current;
        hostLeftAtRef.current = 0; hostAwayRef.current = false;
      }
      if (hostOnly.includes(type) && hostIdRef.current && m.from !== hostIdRef.current) return;
      if (type === "welcome" && m.to === myIdRef.current) {
        const wasMember = membersRef.current.some((x) => x.id === myIdRef.current);
        applyMembers(m.members);
        if (typeof m.from === "string" && m.from) hostIdRef.current = m.from;
        lastHostAtRef.current = performance.now(); hostLeftAtRef.current = 0;
        applyMap(m.map);
        const epoch = parseEpoch(m.epoch);
        if (m.started === true && Array.isArray(m.roster) && epoch !== null && (epoch === raceEpochRef.current || isNewerEpoch(epoch, raceEpochRef.current))) {
          /* missed start / rejoin mid-race or into a rematch: enter that epoch */
          const roster = sanitizeRoster(m.roster, TOTAL);
          const myIdx = roster.findIndex((r) => r.id === myIdRef.current);
          if (myIdx >= 0 && (epoch !== raceEpochRef.current || screenRef.current === "room")) {
            diffRef.current = (m.diff as Difficulty) || diffRef.current;
            beginRace(roster, myIdx, true, m.duration === 90 ? 90 : 180, epoch);
          }
          if (Array.isArray(m.over) && epoch === raceEpochRef.current) finishRace(guestView(), sanitizeBoard(m.over));
          else if (screenRef.current !== "play") setStatus("Rejoined — catching up…");
        } else {
          if (screenRef.current !== "play" && screenRef.current !== "over" && (m.duration === 90 || m.duration === 180)) { matchLengthRef.current = m.duration; setMatchLength(m.duration); }
          if (screenRef.current !== "play" && screenRef.current !== "over") setStatus("Joined! Waiting for host to start…");
        }
        if (!wasMember) audio().pickup(); /* watchdog resync welcomes stay silent */
      } else if (type === "lobby") {
        lastHostAtRef.current = performance.now(); hostLeftAtRef.current = 0;
        if (screenRef.current === "play" || screenRef.current === "over") { /* roster/migration bookkeeping only */
          if (Array.isArray(m.members)) applyMembers(m.members);
          return;
        }
        applyMap(m.map);
        applyMembers(m.members);
        if (m.duration === 90 || m.duration === 180) { matchLengthRef.current = m.duration; setMatchLength(m.duration); }
      } else if (type === "mode") {
        if (screenRef.current === "play" || screenRef.current === "over") return;
        applyMap(m.map);
        if (m.duration === 90 || m.duration === 180) { matchLengthRef.current = m.duration; setMatchLength(m.duration); }
      } else if (type === "error" && m.to === myIdRef.current) {
        leaveToMenu(String(m.msg || "Could not join"));
      } else if (type === "start") {
        const epoch = parseEpoch(m.epoch);
        if (epoch === null || !isNewerEpoch(epoch, raceEpochRef.current)) return; /* duplicate/stale/poisoned start */
        if (!Array.isArray(m.roster)) return;
        const roster = sanitizeRoster(m.roster, TOTAL);
        const myIdx = roster.findIndex((r) => r.id === myIdRef.current);
        if (myIdx < 0) return;
        lastHostAtRef.current = performance.now(); hostLeftAtRef.current = 0;
        diffRef.current = (m.diff as Difficulty) || "Medium";
        applyMap(m.map);
        beginRace(roster, myIdx, true, m.duration === 90 ? 90 : 180, epoch);
      } else if (type === "state") {
        if (!isCurrentEpoch(m.epoch, raceEpochRef.current)) return; /* state from another race */
        applyMap(m.map);
        if (!Array.isArray(m.k) || !Array.isArray(m.p) || !Array.isArray(m.pk)) return;
        const prevSnap = snapRef.current.curr;
        const seqRaw = Number(m.seq), hostAtRaw = Number(m.ht);
        const seq = Number.isFinite(seqRaw) ? seqRaw : (prevSnap ? prevSnap.seq + 1 : 1);
        const hostAt = Number.isFinite(hostAtRaw) ? hostAtRaw : 0;
        if (prevSnap && hostAt > 0 && prevSnap.hostAt > 0 && hostAt < prevSnap.hostAt) return; /* older host frame */
        if (prevSnap && seq <= prevSnap.seq && !(hostAt > prevSnap.hostAt)) return; /* duplicate/out-of-order; newer ht = new race epoch */
        const rows = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []).map((r) =>
          (Array.isArray(r) ? r.slice(0, 8) : []).map((x) => { const y = Number(x); return Number.isFinite(y) ? y : 0; }));
        const snap: Snap = {
          at: performance.now(), seq, hostAt,
          t: clamp(Number(m.t) || 0, 0, 3600), el: clamp(Number(m.el) || 0, 0, 3600), count: clamp(Number(m.count) || 0, 0, 10),
          tadga: m.tadga === 1,
          k: (m.k as unknown[]).slice(0, TOTAL).map((r) => sanitizeKartRow(r, HALF)),
          p: rows(m.p, 64), pk: rows(m.pk, 32),
        };
        if (prevSnap) { /* jitter EMA feeds the interpolation delay */
          const gapMs = snap.at - prevSnap.at, hostGapMs = hostAt - prevSnap.hostAt;
          if (hostGapMs >= 10 && hostGapMs <= 500) jitterRef.current = jitterRef.current * 0.85 + Math.abs(gapMs - hostGapMs) * 0.15;
        }
        snapRef.current = { prev: prevSnap, curr: snap };
        lastSnapAtRef.current = snap.at; lastHostAtRef.current = snap.at; hostLeftAtRef.current = 0; hostAwayRef.current = false;
        const evs = sanitizeEvents(m.ev, TOTAL, HALF);
        if (evs.length) processEvents(evs);
        /* guest end fallback: authoritative final state (t=0 or first to 8 KO)
           finishes the race even if the over packet never arrives. */
        if (screenRef.current === "play" && (snap.t <= 0 || snap.k.some((k) => Number(k[6]) >= WIN_KILLS)))
          finishRace(guestView());
      } else if (type === "over") {
        if (!isCurrentEpoch(m.epoch, raceEpochRef.current)) return; /* over from a previous race */
        lastHostAtRef.current = performance.now();
        finishRace(guestView(), Array.isArray(m.board) ? sanitizeBoard(m.board) : undefined);
      } else if (type === "afkwarn" && m.to === myIdRef.current) {
        if (Number(m.epoch) !== raceEpochRef.current) return;
        setToast({ text: "AFK? Move — bot takes over in 5s", color: "#F59E0B", key: Date.now() });
      } else if (type === "afk") {
        if (Number(m.epoch) !== raceEpochRef.current) return;
        const nm = sanitizeName(m.name);
        pushFeed(m.on ? `${nm} is AFK — bot took over` : `${nm} is back in control`, m.on ? "#F59E0B" : LIME);
        if (Number(m.idx) === myIdxRef.current)
          setToast({ text: m.on ? "You were AFK — bot is driving. Move to take back!" : "You're back in control!", color: m.on ? "#F59E0B" : LIME, key: Date.now() });
      } else if (type === "leave" && m.id !== myIdRef.current) {
        if (m.id === hostIdRef.current || m.id === membersRef.current[0]?.id) {
          /* host left: next member promotes (watchdog, staggered) — room lives on */
          if (!hostLeftAtRef.current) hostLeftAtRef.current = performance.now();
          setStatus("Host left — handing over to the next player…");
          setNetWarn("Host left — new host taking over…");
        } else if (membersRef.current.some((x) => x.id === m.id)) {
          applyMembers(membersRef.current.filter((x) => x.id !== m.id));
        }
      }
    }
  }
  function broadcastState() {
    const sim = simRef.current;
    if (!sim) return;
    publish({
      type: "state", from: myIdRef.current, epoch: raceEpochRef.current, seq: ++snapSeqRef.current, ht: Date.now(),
      map: sim.map,
      t: Math.round(sim.timeLeft * 10) / 10,
      el: Math.round(sim.elapsed * 100) / 100,
      count: Math.round(sim.countT * 100) / 100,
      tadga: sim.tadgaT > 0 ? 1 : 0,
      k: sim.karts.map((k) => [
        Math.round(k.x), Math.round(k.z), Math.round(k.y), Math.round(k.angle * 1000),
        Math.round(Math.max(0, k.hp)), k.alive ? 1 : 0, k.kills, k.deaths,
        WEAPON_CODE[k.weapon], k.ammo,
        (k.shieldT > 0 ? 1 : 0) | (k.boostT > 0 ? 2 : 0) | (k.magnetT > 0 ? 4 : 0) | (k.driftT > 0 ? 8 : 0) | (k.octoT > 0 ? 16 : 0) | (k.beastT > 0 ? 32 : 0),
        k.emote, Math.round(Math.hypot(k.vx, k.vz)), Math.round(k.dmgDealt), WEAPON_CODE[k.reserve], k.reserveAmmo,
      ]),
      p: sim.projs.slice(0, 44).map((p) => [
        Math.round(p.x), Math.round(p.z), Math.round(p.y),
        p.kind === "bullet" ? 0 : p.kind === "rocket" ? 1 : 2,
        Math.round(p.angle * 1000), p.owner,
      ]),
      pk: sim.pickups.map((p) => [Math.round(p.x), Math.round(p.z), p.active ? PICK_CODE[p.kind] : -1, Math.round(p.y)]),
      ev: pendingEvRef.current.splice(0, pendingEvRef.current.length),
    });
  }

  useEffect(() => {
    silence();
    const checkPortrait = () => { const p = window.innerHeight > window.innerWidth && window.innerWidth <= 920; portraitRef.current = p; setPortrait(p); };
    checkPortrait();
    window.addEventListener("resize", checkPortrait);
    window.addEventListener("orientationchange", checkPortrait);
    const firstTap = (e: PointerEvent) => { audio().ensure(); if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[data-kart-exit]")) return; if (Math.min(window.innerWidth, window.innerHeight) <= 1200 && !(document.fullscreenElement && window.innerWidth > window.innerHeight)) goLandscape(); };
    window.addEventListener("pointerdown", firstTap);
    const onBlurReset = () => resetInput();
    const onVisReset = () => { if (document.hidden) resetInput(); };
    window.addEventListener("blur", onBlurReset);
    document.addEventListener("visibilitychange", onVisReset);
    bootTimerRef.current = setTimeout(() => setBooting(false), 1400);
    const hardBoot = setTimeout(() => setBooting(false), 3500); /* scene slow/fail ho to bhi home reachable */
    try {
      const savedName = localStorage.getItem("playridge:kart-name");
      if (savedName) setName(savedName);
      const dly = dailyChallengeFor(); setDaily(dly);
      try { setDailyDone(localStorage.getItem(`playridge:kart-daily-${dly.date}`) === "1"); } catch {}
      const savedAccount = localStorage.getItem("playridge:kart-account");
      if (savedAccount) { try { const ac = JSON.parse(savedAccount); if (ac && ac.name) { setAccount({ ...ac, provider: "Local" }); setName(ac.name); if (ac.email) setAuthEmail(ac.email); } } catch {} }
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
    let ro: ResizeObserver | null = null;
    let kd: ((e: KeyboardEvent) => void) | null = null;
    let ku: ((e: KeyboardEvent) => void) | null = null;
    let raf = 0;
    let disposed = false;
    const initScene = () => {
    if (disposed || sceneRef.current) return;
    let sceneBuilt: Scene3D;
    const t0 = performance.now();
    try { sceneBuilt = new Scene3D(container); if (process.env.NODE_ENV !== "production") console.info("[kart] scene init ms", Math.round(performance.now() - t0)); }
    catch { setBooting(false); setStatus("3D could not start on this device — menu is still open."); return; }
    const scene = sceneBuilt;
    sceneRef.current = scene;
    try { const sm = localStorage.getItem("playridge:kart-map"); if (sm === "desert" || sm === "candy" || sm === "snow") { setMapTheme(sm); mapRef.current = sm; scene.setMap(sm); } } catch {}
    const doResize = () => scene.resize(container.clientWidth, container.clientHeight);
    doResize();
    ro = new ResizeObserver(doResize);
    ro.observe(container);
    let last = performance.now(), hudT = 0, netT = 0, menuT = 0, fpsT = 0, physAcc = 0, frameMs = 16.7;
    const emptyProjs: ProjView[] = [];
    /* pooled per-frame views — loop mein naye array/object nahi bante */
    const viewPool: ViewKart[] = [];
    const projPoolView: ProjView[] = Array.from({ length: 64 }, () => ({ x: 0, z: 0, y: 0, kind: "bullet" as const, angle: 0, owner: 0 }));
    const pickPoolView: PickView[] = Array.from({ length: 20 }, () => ({ x: 0, z: 0, y: 0, kind: "rocket" as PickupKind, active: false }));
    const projRefs: ProjView[] = [], pickRefs: PickView[] = [];
    const projSlice = (n: number) => { while (projPoolView.length < n) projPoolView.push({ x: 0, z: 0, y: 0, kind: "bullet", angle: 0, owner: 0 }); projRefs.length = n; for (let i = 0; i < n; i++) projRefs[i] = projPoolView[i]; return projRefs; };
    const pickSlice = (n: number) => { while (pickPoolView.length < n) pickPoolView.push({ x: 0, z: 0, y: 0, kind: "rocket", active: false }); pickRefs.length = n; for (let i = 0; i < n; i++) pickRefs[i] = pickPoolView[i]; return pickRefs; };
    const menuPicks: PickView[] = MAPS.snow.picks.map((p) => ({ x: p.x, z: p.z, y: lvlY(p.l), kind: p.kind, active: true }));
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const rawDt = (now - last) / 1000;
      frameMs = frameMs * 0.9 + Math.min(rawDt * 1000, 250) * 0.1; /* frame-time EMA, tab-switch spike capped */
      fpsRef.current = Math.min(240, 1000 / Math.max(frameMs, 4));
      const dt = clamp(rawDt, 0.001, 0.1);
      last = now;
      fpsT += dt;
      const scr = screenRef.current;
      if (fpsT > 1) {
        fpsT = 0;
        if (scene.adaptQuality(fpsRef.current, scr === "play")) setLowTier(scene.qualityTier >= 2);
      }
      const sim = simRef.current;
      let view: ViewKart[];
      let projs: ProjView[] = emptyProjs;
      let picks: PickView[] = menuPicks;
      let elapsed = menuT, countT = 0, timeLeft = RACE_TIME, tadga = false;
      if (scr === "play" || scr === "over") {
        if (roleRef.current === "guest") {
          const curr = snapRef.current.curr;
          view = guestView(viewPool);
          if (scr === "play" && curr && (curr.t <= 0 || curr.k.some((k) => Number(k[6]) >= WIN_KILLS)))
            finishRace(view); /* belt-and-braces if over + state-handler finish were both missed */
          if (curr) {
            elapsed = curr.el + (now - curr.at) / 1000;
            countT = Math.max(0, curr.count - (now - curr.at) / 1000);
            timeLeft = Math.max(0, curr.t - (now - curr.at) / 1000);
            tadga = curr.tadga;
            projs = projSlice(curr.p.length);
            for (let i = 0; i < projs.length; i++) { const p = curr.p[i], o = projs[i];
              o.x = p[0]; o.z = p[1]; o.y = p[2];
              o.kind = p[3] === 0 ? "bullet" : p[3] === 1 ? "rocket" : "mine";
              o.angle = p[4] / 1000; o.owner = p[5]; }
            picks = pickSlice(curr.pk.length);
            for (let i = 0; i < picks.length; i++) { const p = curr.pk[i], o = picks[i];
              o.x = p[0]; o.z = p[1]; o.y = Number(p[3]) || 0; o.kind = CODE_PICK[Math.max(0, p[2])] || "rocket"; o.active = p[2] >= 0; }
          }
          netT -= dt;
          if (netT <= 0 && scr === "play" && !pausedRef.current) {
            netT = pingRef.current > 180 ? 1 / 10 : 1 / 20;
            const inp = localInput();
            publish({ type: "input", epoch: raceEpochRef.current, from: myIdRef.current, ...inp });
          }
        } else if (sim) {
          if (scr === "play" && !pausedRef.current) {
            const myInp = localInput();
            if (roleRef.current === "host") {
              if (inputActive(myInp)) {
                lastActiveRef.current[myIdxRef.current] = now; afkWarnRef.current[myIdxRef.current] = false;
                if (afkRef.current[myIdxRef.current]) setAfk(myIdxRef.current, false);
              }
              if (!afkRef.current[myIdxRef.current]) sim.karts[myIdxRef.current].input = myInp;
            } else sim.karts[myIdxRef.current].input = myInp;
            /* fixed 60Hz physics accumulator: same smooth movement at any FPS,
               no speed change on slow/fast screens; cap avoids spiral after tab-switch */
            /* low FPS par clock slow-mo nahi: asli beeta waqt (rawDt) accumulator
               mein, 0.5s tak catch-up, max 30 steps/frame — usse zyada backlog
               gira do taaki spiral-of-death na ho, par 10-20fps par race
               real-time chalti rahe (pehle 0.12s cap se ghadi peeche reh jaati thi) */
            physAcc = Math.min(physAcc + Math.min(rawDt, 0.125) * (performance.now() < slowRef.current ? 0.35 : 1), 0.125);
            let physSteps = 0;
            while (physAcc >= 1 / 60 && physSteps < 8) { stepSim(sim, 1 / 60); physAcc -= 1 / 60; physSteps++; }
            if (physSteps >= 8) physAcc = 0;
            if (sim.events.length) {
              const evs = sim.events.splice(0, sim.events.length);
              processEvents(evs);
              if (roleRef.current === "host") pendingEvRef.current.push(...evs);
              if (evs.some((e) => e.k === "over")) {
                if (roleRef.current === "host") { broadcastState(); publishOver(); }
                finishRace(simView(sim));
              }
            }
            netT -= dt;
            if (roleRef.current === "host" && netT <= 0) { netT = pingRef.current > 180 ? 1 / 10 : 1 / 20; broadcastState(); }
          }
          view = simView(sim, viewPool);
          projs = projSlice(sim.projs.length);
          for (let i = 0; i < projs.length; i++) { const p = sim.projs[i], o = projs[i];
            o.x = p.x; o.z = p.z; o.y = p.y; o.kind = p.kind; o.angle = p.angle; o.owner = p.owner; }
          picks = pickSlice(sim.pickups.length);
          for (let i = 0; i < picks.length; i++) { const p = sim.pickups[i], o = picks[i];
            o.x = p.x; o.z = p.z; o.y = p.y; o.kind = p.kind; o.active = p.active; }
          elapsed = sim.elapsed; countT = sim.phase === "count" ? sim.countT : 0;
          timeLeft = sim.timeLeft; tadga = sim.tadgaT > 0;
        } else view = menuView(menuT, viewPool);
      } else {
        menuT += dt;
        view = menuView(menuT, viewPool);
        elapsed = menuT;
      }
      /* countdown beeps */
      if (scr === "play" && countT > 0) {
        const c = Math.ceil(countT);
        if (c !== lastCountRef.current && c <= 3) { lastCountRef.current = c; audio().beep(false); }
      }
      /* HUD at ~8Hz */
      hudT -= dt;
      if (hudT <= 0 && roleRef.current !== "offline" && Math.floor(now / 1000) !== Math.floor((now - dt * 1000) / 1000)) {
        const target = roleRef.current === "guest" ? (hostIdRef.current || membersRef.current[0]?.id) : membersRef.current.find((mm) => mm.id !== myIdRef.current)?.id;
        if (target && target !== myIdRef.current) publish({ type: "ping", from: myIdRef.current, to: target, n: ++pingSeqRef.current, t: performance.now() });
      }
      if (hudT <= 0 && (scr === "play" || scr === "over")) {
        hudT = 0.12;
        const me = view[myIdxRef.current];
        const simKart = sim?.karts[myIdxRef.current];
        setBoard(boardOf(view)); setFps(Math.min(60,Math.round(fpsRef.current))); 
        setHud({
          time: timeLeft, count: countT, hp: Math.round(me?.hp ?? 100),
          weapon: me?.weapon ?? "none", ammo: me?.ammo ?? 0, reserve: me?.reserve ?? "none", reserveAmmo: me?.reserveAmmo ?? 0,
          shield: !!me?.shield, boost: !!me?.boost, magnet: !!me?.magnet,
          tadga, alive: me?.alive ?? true,
          cd: clamp((simKart?.fireCd ?? 0) / (me?.weapon === "dhol" ? 0.9 : me?.weapon === "mine" ? 0.65 : me?.weapon === "rocket" ? 0.5 : 0.13), 0, 1),
          respawn: simKart && !simKart.alive ? Math.ceil(simKart.respawnT) : 0,
          octo: simKart ? Math.max(0, simKart.octoT) : (me?.octo ? 8 : 0), beast: simKart ? Math.max(0, simKart.beastT) : (me?.beast ? 10 : 0),
        });
        /* onboarding coach marks + nearest-gift edge arrow */
        if (scr === "play" && me) {
          const raceT = matchLengthRef.current - timeLeft, co = coachRef.current;
          if (co.step === -2) {
            let done = false;
            try { done = localStorage.getItem("playridge:kart-coached") === "1"; } catch {}
            co.step = done ? -1 : 0; co.since = raceT; if (!done) { setCoach(0); try { localStorage.setItem("playridge:kart-coached", "1"); } catch {} } /* instructions sirf pehli race, persisted */
          } else if (co.step >= 0 && countT <= 0 && !pausedRef.current) {
            const inp = inputRef.current, keys = inp.keys;
            let next = co.step;
            /* loot before finishing STEER step jumps straight ahead */
            if (co.step === 0 && me.weapon !== "none") { next = 2; co.ammo = me.ammo; }
            else if (co.step === 0 && (me.shield || me.boost || me.magnet || me.octo || raceStatsRef.current.firstGift)) next = -1;
            else if (co.step === 0 && (co.steered || inp.steer !== 0 || keys.has("a") || keys.has("d") || keys.has("arrowleft") || keys.has("arrowright") || raceT - co.since > 7)) next = 1;
            else if (co.step === 1 && me.weapon !== "none") { next = 2; co.ammo = me.ammo; }
            /* utility loot (shield/boost/magnet/repair/octo) gives no weapon to
               fire — coach must complete, not wait for a weapon that never came */
            else if (co.step === 1 && (me.shield || me.boost || me.magnet || me.octo || raceStatsRef.current.firstGift)) next = -1;
            else if (co.step === 1 && raceT - co.since > 32) next = -1;
            else if (co.step === 2 && (co.fired || inp.fire || keys.has(" ") || keys.has("f") || me.ammo < co.ammo || raceT - co.since > 16)) next = -1;
            if (next !== co.step) {
              co.step = next; co.since = raceT; setCoach(next);
              if (next === -1) { try { localStorage.setItem("playridge:kart-coached", "1"); } catch {} }
            }
          }
          let ga: { rel: number; dist: number; dir: string } | null = null;
          if (countT <= 0 && me.alive && me.weapon === "none") {
            /* same-level gift hamesha pehle; arrow tab tak dikhe jab tak gift
               bilkul paas (170) na ho — pehle 620 ke andar arrow gayab tha */
            let bd = Infinity, bp: PickView | null = null;
            for (const pk of picks) {
              if (!pk.active) continue;
              const same = Math.abs(pk.y - me.y) <= 85;
              const d = dist2(me.x, me.z, pk.x, pk.z) + (same ? 0 : 900 ** 2);
              if (d < bd) { bd = d; bp = pk; }
            }
            if (bp) {
              const realD = Math.sqrt(dist2(me.x, me.z, bp.x, bp.z));
              if (realD > 95) ga = { rel: Math.round(angDiff(Math.atan2(bp.z - me.z, bp.x - me.x), scene.camHeading) * 57.3), dist: Math.round(realD / 10), dir: bp.y - me.y > 85 ? " ↑ flyover" : me.y - bp.y > 85 ? " ↓ tunnel" : "" };
            }
          }
          setGiftArrow((prev) => (prev?.rel === ga?.rel && prev?.dist === ga?.dist && prev?.dir === ga?.dir ? prev : ga));
        }
        const au = audioRef.current;
        if (au && scr === "play" && !pausedRef.current) {
          au.engine(true, clamp((me?.speed ?? 0) / 420, 0, 1.3), !!me?.boost);
        } else au?.engine(false, 0, false);
      }
      scene.sync(view, projs, picks, {
        myIdx: myIdxRef.current, elapsed,
        menu: scr === "menu" || scr === "room", home: scr === "menu" && !garageRef.current, garage: scr === "menu" && garageRef.current, dt, countT,
        charOf: charOfRef.current, menuChar: skinRef.current,
        wheel: wheelRef.current > 0 ? WHEELS[wheelRef.current]?.color : undefined,
      });
    };
    raf = requestAnimationFrame(loop);
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key) && screenRef.current === "play") e.preventDefault();
      if (down) inputRef.current.keys.add(key); else inputRef.current.keys.delete(key);
      if (down && key === "escape" && screenRef.current === "play" && roleRef.current === "offline") setPaused((p) => !p); /* no pausing online */
    };
    kd = onKey(true); ku = onKey(false);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    if (process.env.NODE_ENV !== "production") {
    (window as unknown as { __kartSmash: unknown }).__kartSmash = {
      state: () => {
        const sim = simRef.current;
        const view = roleRef.current === "guest" ? guestView() : sim ? simView(sim) : menuView(0);
        return {
          screen: screenRef.current, role: roleRef.current, roomCode: codeRef.current,
          members: membersRef.current, myIdx: myIdxRef.current, hostId: hostIdRef.current, myId: myIdRef.current, charOf: charOfRef.current,
          phase: sim?.phase ?? (snapRef.current.curr ? "race" : "menu"),
          timeLeft: sim ? Math.round(sim.timeLeft) : snapRef.current.curr?.t ?? RACE_TIME,
          tadga: sim ? sim.tadgaT > 0 : !!snapRef.current.curr?.tadga,
          map: sim?.map ?? mapRef.current,
          karts: view.map((v) => ({ name: v.name, hp: Math.round(v.hp), kills: v.kills, deaths: v.deaths, dmg: v.dmg, alive: v.alive, weapon: v.weapon, x: Math.round(v.x), z: Math.round(v.z), y: Math.round(v.y), lvl: v.lvl, angle: Math.round(v.angle*57.3), steer: Math.round(v.steer*100)/100, speed: Math.round(v.speed) })),
          projectiles: sim ? sim.projs.length : snapRef.current.curr?.p.length ?? 0,
          pickupsActive: sim ? sim.pickups.filter((p) => p.active).length : snapRef.current.curr?.pk.filter((p) => p[2] >= 0).length ?? 0,
          myWeapon: sim ? sim.karts[myIdxRef.current].weapon : "none",
          myAmmo: sim ? sim.karts[myIdxRef.current].ammo : 0, myReserve: sim ? sim.karts[myIdxRef.current].reserve : "none", myReserveAmmo: sim ? sim.karts[myIdxRef.current].reserveAmmo : 0,
          pickups: sim ? sim.pickups.map((p) => ({ x: Math.round(p.x), z: Math.round(p.z), y: Math.round(p.y), lvl: p.lvl, kind: p.kind, active: p.active })) : [],
          octo: sim ? Math.round(Math.max(0, sim.karts[myIdxRef.current]?.octoT ?? 0) * 10) / 10 : 0, beast: sim ? Math.round(Math.max(0, sim.karts[myIdxRef.current]?.beastT ?? 0) * 10) / 10 : 0,
          fps: Math.round(fpsRef.current), ping: pingRef.current, cam: sceneRef.current ? { heading: Math.round(sceneRef.current.camHeading * 57.3), x: Math.round(sceneRef.current.camPos.x), y: Math.round(sceneRef.current.camPos.y), z: Math.round(sceneRef.current.camPos.z), pull: Math.round(sceneRef.current.camPull * 100) / 100 } : null,
          drawCalls: sceneRef.current?.renderer.info.render.calls ?? 0,
          meshCount: (() => { let n = 0, tri = 0; sceneRef.current?.scene.traverse((o) => { let v = true, q: typeof o | null = o; while (q) { if (!q.visible) { v = false; break; } q = q.parent; } if (v && (o as { isMesh?: boolean }).isMesh) { n++; const g = (o as unknown as { geometry: { index: { count: number } | null; attributes: { position: { count: number } } } }).geometry; tri += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3); } }); return { n, tri }; })(),
          triangles: sceneRef.current?.renderer.info.render.triangles ?? 0, calls: sceneRef.current?.renderer.info.render.calls ?? 0,
        };
      },
      start: () => startOffline(),
      testGift: () => { const sim = simRef.current; if (!sim) return null; const k = sim.karts[myIdxRef.current];
        const p = sim.pickups.find((q) => q.active && q.kind !== "surprise") || sim.pickups.find((q) => q.active);
        if (!p) return null; k.x = p.x; k.z = p.z; k.y = p.y; k.lvl = p.lvl; k.vx = 0; k.vz = 0; k.vy = 0; return { x: p.x, z: p.z, y: p.y, lvl: p.lvl, kind: p.kind }; },
      give: (kind: PickupKind) => { const sim = simRef.current; if (!sim) return null; const k = sim.karts[myIdxRef.current]; const txt = giveLoot(sim, k, kind); return { text: `${PICK_LABEL[kind]}${txt}`, weapon: k.weapon, ammo: k.ammo, reserve: k.reserve, reserveAmmo: k.reserveAmmo, hp: k.hp }; },
      octopus: () => { const sim = simRef.current; if (sim) { const k = sim.karts[myIdxRef.current]; k.octoT = 8; k.beastT = 0; processEvents([{ k: "octo", x: k.x, z: k.z, a: k.idx }, { k: "banner", text: "OCTO RIDER! 8s", color: "#C084FC", a: k.idx }]); } },
      beast: () => { const sim = simRef.current; if (sim) { const k = sim.karts[myIdxRef.current]; k.beastT = 10; k.octoT = 0; processEvents([{ k: "beast", x: k.x, z: k.z, a: k.idx }, { k: "banner", text: "BEAST RIDER! 10s", color: "#FF3355", a: k.idx }]); } },
      createRoom: () => createRoom(),
      joinRoom: (code: string) => joinRoom(code),
      leaveRoom: () => leaveToMenu(),
      hostStart: () => hostStartNow(),
      topView: (theme: MapId) => { const sc = sceneRef.current; if (sc) { setMapTheme(theme); mapRef.current = theme; sc.setMap(theme); sc.topView = true; sc.freeCam = null; } },
      setMap: (theme: MapId) => { setMapTheme(theme); mapRef.current = theme; sceneRef.current?.setMap(theme); if (sceneRef.current) { sceneRef.current.topView = false; sceneRef.current.freeCam = null; } },
      /* route playtest: kart ko kisi level par rakho, phir asli keys se chalao */
      place: (x: number, z: number, angle: number, lvl: number) => { const sim = simRef.current; if (!sim) return null; const k = sim.karts[myIdxRef.current];
        k.x = x; k.z = z; k.angle = angle; k.lvl = lvl; k.y = groundHeight(sim.map, x, z, lvl, lvlY(lvl)).y; k.vx = 0; k.vz = 0; k.vy = 0; k.grounded = true; k.hp = 100; k.alive = true;
        const sc = sceneRef.current; if (sc) { sc.camHeading = angle; sc.camPos.set(x - Math.cos(angle) * CAMERA_CLOSE.spawnDist, k.y + 220, z - Math.sin(angle) * CAMERA_CLOSE.spawnDist); }
        return { x: k.x, z: k.z, y: k.y, lvl: k.lvl }; },
      solo: () => { const sim = simRef.current; if (sim) sim.karts.forEach((k, i) => { if (i !== myIdxRef.current) { k.alive = false; k.respawnT = 9999; } }); },
      camAt: (px: number, py: number, pz: number, lx: number, ly: number, lz: number) => { const sc = sceneRef.current; if (sc) { sc.topView = false; sc.freeCam = { p: new THREE.Vector3(px, py, pz), l: new THREE.Vector3(lx, ly, lz) }; } },
      camOff: () => { if (sceneRef.current) sceneRef.current.freeCam = null; },
      setTime: (sec: number) => { const sim = simRef.current; if (sim) sim.timeLeft = sec; },
      finish: () => { const sim = simRef.current; if (sim) finishRace(simView(sim)); },
    };
    } else {
      try { delete (window as unknown as { __kartSmash?: unknown }).__kartSmash; } catch {}
    }
    setBooting(false);
    };
    /* home pehle paint ho, phir heavy scene — loading kabhi atke nahi */
    const initTimer = setTimeout(() => requestAnimationFrame(() => setTimeout(initScene, 30)), 900);
    return () => {
      disposed = true; clearTimeout(initTimer); clearTimeout(hardBoot);
      window.removeEventListener("resize", checkPortrait);
      window.removeEventListener("orientationchange", checkPortrait);
      window.removeEventListener("pointerdown", firstTap);
      window.removeEventListener("blur", onBlurReset);
      document.removeEventListener("visibilitychange", onVisReset);
      if (bootTimerRef.current) clearTimeout(bootTimerRef.current);
      try { (window.screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.(); } catch {}
      try { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); } catch {}
      cancelAnimationFrame(raf);
      ro?.disconnect();
      if (kd) window.removeEventListener("keydown", kd);
      if (ku) window.removeEventListener("keyup", ku);
      if (reconnectRef.current.timer) clearTimeout(reconnectRef.current.timer);
      reconnectRef.current = { timer: null, tries: 0 };
      mqttOpenRef.current = false; wasConnectedRef.current = false;
      mqttRef.current?.close(); mqttRef.current = null;
      try { delete (window as unknown as { __kartSmash?: unknown }).__kartSmash; } catch {}
      audioRef.current?.close(); audioRef.current = null;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Ping is MQTT RTT only (directed ping/pong in handleMsg) — no HTTP probe,
     and the HUD hides it offline. Watchdog surfaces stale/lost connection. */
  useEffect(() => {
    const iv = setInterval(() => {
      let warn = "";
      if (roleRef.current !== "offline" && codeRef.current) {
        const now = performance.now();
        const rec = recoveryRef.current;
        if (pingRef.current && now - lastPongAtRef.current > 6000) { pingRef.current = 0; pingEmaRef.current = 0; setPing(0); }
        /* recovery, not just warnings: a lost reconnect timer is re-armed */
        if (!mqttOpenRef.current && wasConnectedRef.current && !connectInFlightRef.current && !reconnectRef.current.timer) scheduleReconnect();
        if (!mqttOpenRef.current) warn = reconnectRef.current.tries > 0 ? "Connection lost — reconnecting…" : "Connecting…";
        else if (roleRef.current === "host" && screenRef.current === "room" && now - rec.lastLobby > 4000) {
          rec.lastLobby = now; /* heartbeat: guests can tell a silent host from a quiet lobby */
          publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        } else if (roleRef.current === "host" && startedRef.current && simRef.current && (screenRef.current === "play" || screenRef.current === "over")) {
          broadcastState(); /* heartbeat: guests rejoining / rAF throttled in a hidden host tab still get state */
          if (simRef.current.phase === "over" && now - rec.lastOverPub > 5000) { rec.lastOverPub = now; publishOver(); }
        } else if (roleRef.current === "guest" && screenRef.current === "play") {
          const age = now - lastSnapAtRef.current;
          const curr = snapRef.current.curr;
          if (curr && (curr.t <= 0 || curr.k.some((k) => Number(k[6]) >= WIN_KILLS))) finishRace(guestView());
          else if (age > 1800 || hostLeftAtRef.current) {
            const rank = migrationRank(membersRef.current, hostIdRef.current || membersRef.current[0]?.id || "", myIdRef.current);
            const silentMs = hostLeftAtRef.current ? now - hostLeftAtRef.current : age;
            if (shouldMigrate({ role: roleRef.current, rank, silentMs, hostLeft: !!hostLeftAtRef.current })) {
              becomeHost(hostLeftAtRef.current ? "host left" : "host went silent");
            } else {
              warn = hostLeftAtRef.current ? "Host left — new host taking over…" : "Host connection lost — waiting for game state…";
              if (!hostLeftAtRef.current && age > 6000 && now - rec.lastJoin > 5000) { /* ask host to resync us */
                rec.lastJoin = now;
                publish({ type: "join", id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick() });
              }
            }
          }
          else if (hostAwayRef.current) warn = "Host switched away — game may freeze";
        } else if (roleRef.current === "guest" && (screenRef.current === "room" || screenRef.current === "over")) {
          const rank = migrationRank(membersRef.current, hostIdRef.current || membersRef.current[0]?.id || "", myIdRef.current);
          const silentMs = hostLeftAtRef.current ? now - hostLeftAtRef.current : now - lastHostAtRef.current;
          if (membersRef.current.length > 1 && shouldMigrate({ role: roleRef.current, rank, silentMs, hostLeft: !!hostLeftAtRef.current })) {
            becomeHost(hostLeftAtRef.current ? "host left" : "host went silent");
          } else {
            /* lost welcome, or a missed rematch start/over: re-announce until host resyncs us */
            if (!hostLeftAtRef.current && now - rec.lastJoin > (screenRef.current === "over" ? 10000 : 5000)) {
              rec.lastJoin = now;
              publish({ type: "join", id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick() });
            }
            if (hostLeftAtRef.current) warn = "Host left — new host taking over…";
            else if (hostAwayRef.current) warn = "Host switched away — game may freeze";
          }
        } else if (roleRef.current === "guest" && hostAwayRef.current) warn = "Host switched away — game may freeze";
      }
      setNetWarn((prev) => (prev === warn ? prev : warn));
    }, 500);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { /* host tab hidden = sim/broadcast throttled for everyone: warn both sides */
    const onVis = () => {
      if (roleRef.current === "offline") return;
      if (document.hidden) {
        awaySinceRef.current = performance.now();
        if (roleRef.current === "host") publish({ type: "hostaway", from: myIdRef.current, away: true });
      } else {
        const away = awaySinceRef.current ? performance.now() - awaySinceRef.current : 0;
        awaySinceRef.current = 0;
        if (roleRef.current === "host") {
          publish({ type: "hostaway", from: myIdRef.current, away: false });
          if (startedRef.current) broadcastState();
          else publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
          if (away > 3000) setToast({ text: "You were away — guests may have lagged. Keep this tab open!", color: "#F59E0B", key: Date.now() });
        } else if (away > 3000) setToast({ text: "You were away — catching up…", color: "#F59E0B", key: Date.now() });
      }
    };
    const onHide = () => { if (roleRef.current !== "offline" && codeRef.current) publish({ type: "leave", id: myIdRef.current }); };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", onHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { /* AFK bot takeover: host watches every human (incl. self) in online races */
    const iv = setInterval(() => {
      if (roleRef.current !== "host" || screenRef.current !== "play") return;
      const sim = simRef.current;
      if (!sim || sim.phase !== "race") return;
      const now = performance.now();
      rosterRef.current.forEach((r, idx) => {
        if (r.bot || afkRef.current[idx]) return;
        if (idx !== myIdxRef.current && !membersRef.current.some((mm) => mm.id === r.id)) return; /* left already */
        const idle = now - (lastActiveRef.current[idx] ?? now);
        if (idle >= AFK_MS) setAfk(idx, true);
        else if (idle >= AFK_MS - 5000 && !afkWarnRef.current[idx]) {
          afkWarnRef.current[idx] = true;
          if (idx === myIdxRef.current) setToast({ text: "AFK? Move — bot takes over in 5s", color: "#F59E0B", key: Date.now() });
          else publish({ type: "afkwarn", from: myIdRef.current, epoch: raceEpochRef.current, to: r.id });
        }
      });
    }, 1000);
    return () => clearInterval(iv);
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
  const signInLocal = (provider: string, displayName?: string, email?: string) => {
    const clean = (displayName || name || "Player").trim().slice(0, 12) || "Player";
    const ac = { provider, name: clean, ...(email ? { email } : {}) };
    setAccount(ac); setName(clean); setShowAuth(false); setAuthError("");
    try {
      localStorage.setItem("playridge:kart-account", JSON.stringify({ ...ac, coins: profileRef.current.coins, gems: profileRef.current.gems, xp: profileRef.current.xp, savedAt: Date.now() }));
      localStorage.setItem("playridge:kart-name", clean);
      localStorage.setItem("playridge:kart-profile", JSON.stringify(profileRef.current));
    } catch {}
    setStatus(`Local profile saved on this device · ${profileRef.current.coins} coins`);
    setToast({ text: `Welcome ${clean}! Local profile saved on this device`, color: "#A3E635", key: Date.now() });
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
    setAccount(null); setStatus("Local profile removed · coins saved on this device"); audio().click();
  };
  const submitEmailAuth = () => {
    const email = authEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthError("Enter a valid email address"); return; }
    const fromEmail = email.split("@")[0].replace(/[^a-zA-Z0-9 ]/g, " ").trim();
    signInLocal("Local", authName.trim() || (name !== "Player" ? name : fromEmail) || "Player", email);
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
  const holdBtn = (field: "fire" | "drift" | "jump" | "horn" | "swap") => {
    const release = (e: React.PointerEvent<HTMLButtonElement>) => {
      pointerRef.current[field].delete(e.pointerId);
      if (pointerRef.current[field].size === 0) inputRef.current[field] = false;
    };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
        pointerRef.current[field].add(e.pointerId);
        inputRef.current[field] = true;
        if (field === "fire") coachRef.current.fired = true;
        audio().ensure();
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };
  const steerBtn = (dir: number) => {
    const key = dir < 0 ? "steerL" : "steerR", other = dir < 0 ? "steerR" : "steerL";
    const release = (e: React.PointerEvent<HTMLButtonElement>) => {
      pointerRef.current[key].delete(e.pointerId);
      if (pointerRef.current[key].size > 0) return; /* another finger still holds this side */
      /* fall back to the opposite side if it is still held, else centre */
      inputRef.current.steer = pointerRef.current[other].size > 0 ? -dir : 0;
    };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} pointerRef.current[key].add(e.pointerId); inputRef.current.steer = dir; coachRef.current.steered = true; audio().ensure(); },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };
  const pedalBtn = (field: "gas" | "brake") => {
    const release = (e: React.PointerEvent<HTMLButtonElement>) => {
      pointerRef.current[field].delete(e.pointerId);
      if (pointerRef.current[field].size === 0) inputRef.current[field] = false;
    };
    return {
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} pointerRef.current[field].add(e.pointerId); inputRef.current[field] = true; audio().ensure(); },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    };
  };
  const gasBtn = pedalBtn("gas");
  const brakeBtn = pedalBtn("brake");
  const weaponLabel = hud.weapon === "none" ? "Grab a gift box" : PICK_LABEL[hud.weapon as PickupKind];
  const myRank = board.findIndex((b) => b.idx === myIdxRef.current) + 1;
  const resultMe = results.find((r) => r.idx === myIdxRef.current);
  const resultPos = results.findIndex((r) => r.idx === myIdxRef.current) + 1;
  const resultWon = resultPos === 1;
  /* 0 KO par jeet confusing lagti hai — tie-break saaf shabdon mein batao */
  const resultLogic = results[0] && results[0].kills === 0
    ? resultWon
      ? `0 KO win — tie-break decided it: ${resultMe?.dmg ?? 0} damage · ${resultMe?.deaths ?? 0} deaths. Ranked by KO \u2192 damage \u2192 fewest deaths.`
      : "No KOs this match — ranked by damage, then fewest deaths."
    : "Ranked by KO \u2192 damage \u2192 fewest deaths.";
  const letterInk = (c: string) => { const m = /^#([0-9a-f]{6})$/i.exec(c || ""); if (!m) return "#fff"; const n = parseInt(m[1], 16); const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return lum > 0.62 ? "#0B2A5B" : "#fff"; };
  const crownRow = board[0] && board[0].kills >= 2 && (!board[1] || board[0].kills > board[1].kills || (board[0].kills === board[1].kills && board[0].dmg > board[1].dmg)) ? board[0] : null; /* KO tie -> damage decides, same as crownIdx */

  return (
    <main className={`ks-root ks-scr-${screen}${screen === "play" ? " ks-playing" : ""}${lowTier ? " ks-lowtier" : ""}`} style={{ "--ks-ctl": controlSize / 100 } as React.CSSProperties}>
      <div ref={containerRef} className="ks-canvas" />
      <div className={`ks-vignette ${hud.tadga && screen === "play" ? "ks-tadga-vig" : ""}`} />
      {screen === "play" && hud.alive && hud.hp <= 30 && (
        <div className="ks-lowhp" aria-hidden="true" style={{ "--ks-lowhp": 0.4 + ((30 - hud.hp) / 30) * 0.6 } as React.CSSProperties} />
      )}

      {/* top bar — reference HUD: blue/white pills */}
      {screen === "play" ? (
        <div className="ks-hud-top">
          <div className="ks-hud-left">
            <div className={`ks-pos-pill${myRank === 1 ? " ks-pos-first" : ""}`}><span className="ks-pos-icon"><Star size={11} fill="#1D7FE0" color="#1D7FE0" /><span className="ks-podium-person"/></span>{myRank > 0 ? `${myRank}${myRank === 1 ? "st" : myRank === 2 ? "nd" : myRank === 3 ? "rd" : "th"}` : "–"}<span>/ {board.length || TOTAL}</span></div>
            <div className="ks-board">
              {board.slice(0, TOTAL).map((b) => (
                <div key={b.idx} className={`ks-board-row ${b.idx === myIdxRef.current ? "ks-board-me" : ""} ${!b.alive ? "ks-board-dead" : ""}`}>
                  <span className="ks-board-name">{b.name}</span>{crownRow?.idx === b.idx && <Crown size={14} color="#B97E00" fill="#FDE047" aria-label="Crown leader" />}
                  <b>{b.kills}</b>
                </div>
              ))}
            </div>
          </div>
          <div className="ks-hud-centre">
            <div className={`ks-health-pill ${hud.hp <= 30 ? "ks-hp-low" : ""}`}>
              <Heart size={26} fill="#FF3355" color="#ffffff" strokeWidth={2.4} />
              <div className="ks-hpbar"><i style={{ width: `${hud.hp}%`, background: hud.hp > 22 ? "linear-gradient(90deg,#22C55E,#A3E635)" : "#FF3355" }} /></div>
              <b>{hud.hp}</b>
              {hud.shield && <Shield size={14} color="#B97E00" />}
              {hud.boost && <Zap size={14} color="#65A30D" />}
              {hud.magnet && <Magnet size={14} color="#9333EA" />}
            </div>
            <div className={`ks-timer ${hud.time <= 30 ? "ks-timer-low" : ""}`}>
              <span className="ks-clock"><Timer size={22} /></span><b>{Math.ceil(hud.time)}</b><small>SEC</small>
              {hud.tadga && <span className="ks-tadga-tag">2x DAMAGE</span>}
            </div>
            {crownRow && (
              <div style={{ display: "flex", alignItems: "center", gap: 5, background: "rgba(255,243,196,.96)", border: "2.5px solid #17365D", color: "#ffffff", borderRadius: 999, padding: "2px 11px", fontSize: 11.5, fontWeight: 900, boxShadow: "0 3px 0 rgba(23,54,93,.8)", whiteSpace: "nowrap" }}>
                <Crown size={14} color="#B97E00" fill="#FDE047" />
                {crownRow.idx === myIdxRef.current ? "YOU ARE THE CROWN" : `CROWN ${crownRow.name} · +${bountyFor(crownRow.kills)}`}
              </div>
            )}
          </div>
          <div className="ks-hud-right"><div className="ks-hud-icons">
            <button className="ks-sqbtn" aria-label={muted ? "Music on" : "Music off"} onClick={toggleMute}>{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button><button className="ks-sqbtn" aria-label="Pause" onClick={() => { audio().click(); if (role === "offline") { resetInput(); setPaused(true); } else setToast({ text: "Online match can't be paused", color: "#FDE047", key: Date.now() }); }}><Settings size={18} /></button>
          </div>{role !== "offline" && <div className="ks-fps"><span style={{color: pingQuality(ping).color}}>PING: {ping ? `${ping}ms ${pingQuality(ping).label}` : "…"}{ping>180?" LAG":""}</span></div>}</div>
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

      {screen === "play" && role !== "offline" && netWarn && (
        <div role="status" className="ks-netwarn" style={{ position: "absolute", top: "13%", left: "50%", transform: "translateX(-50%)", zIndex: 40, pointerEvents: "none", background: "rgba(127,29,29,.94)", border: "2.5px solid #FCA5A5", color: "#fff", borderRadius: 999, padding: "6px 16px", fontSize: 13, fontWeight: 900, boxShadow: "0 4px 0 rgba(0,0,0,.45)", whiteSpace: "nowrap", maxWidth: "94vw" }}>{netWarn}</div>
      )}
      {screen === "play" && feed.length > 0 && (
        <div className="ks-feed">
          {feed.map((f) => <div key={f.id} className="ks-feed-row" style={{ borderColor: f.color }}>{f.text}</div>)}
        </div>
      )}
      {screen === "play" && hud.beast > 0 ? (
        <div className="ks-octo-chip" style={{ background: "linear-gradient(180deg,rgba(127,29,29,.94),rgba(69,10,10,.94))", borderColor: "#FF3355" }}><b>BEAST RIDER</b><span>{Math.ceil(hud.beast)}s</span></div>
      ) : screen === "play" && hud.octo > 0 && (
        <div className="ks-octo-chip"><img src="/kart/octopus-kart.png" alt="" draggable={false} /><b>OCTO RIDER</b><span>{Math.ceil(hud.octo)}s</span></div>
      )}
      {banner && screen === "play" && (
        <div key={banner.key} className="ks-banner" style={{ color: banner.color }}>{banner.text}</div>
      )}
      {toast && (
        <div key={toast.key} className="ks-toast" style={{ borderColor: toast.color, color: toast.color }}>{toast.text}</div>
      )}
      {screen === "play" && hud.count > 0 && (
        <div className="ks-count" aria-label={`Starting in ${Math.ceil(hud.count)}`}>{Math.ceil(hud.count)}</div>
      )}
      {screen === "play" && !paused && hud.count <= 0 && giftArrow && (
        <div className="ks-gift-arrow" aria-hidden="true" style={{
          left: `${50 + Math.sin(giftArrow.rel / 57.3) * 43}%`,
          top: `${50 - Math.cos(giftArrow.rel / 57.3) * 36}%`,
        }}>
          <ArrowBigUp size={30} fill="currentColor" style={{ transform: `rotate(${giftArrow.rel}deg)` }} />
          <span><Gift size={14} /> {giftArrow.dist}m{giftArrow.dir}</span>
        </div>
      )}
      {screen === "play" && hitMark && (hitMark.rel === null
        ? <div key={hitMark.key} className="ks-hitmark" aria-hidden="true"><i /><i /></div>
        : <div key={hitMark.key} className="ks-hitdir" aria-hidden="true" style={{ transform: `translate(-50%,-50%) rotate(${hitMark.rel}deg)` }}><i /></div>)}
      {screen === "play" && !paused && hud.count <= 0 && coach >= 0 && (
        <div className="ks-coach" role="status">
          {coach === 0 ? <><b>1/3 STEER</b><span>Tap <ChevronLeft size={15} /><ChevronRight size={15} /> or press A / D</span></>
            : coach === 1 ? <><b>2/3 GET A GIFT</b><span>Follow the gift arrow, drive through a ? box — weapon or power-up</span></>
            : <><b>3/3 FIRE!</b><span>Tap the weapon button or press Space</span></>}
        </div>
      )}
      {screen === "play" && !hud.alive && (
        <div className="ks-respawn">SMASHED!<span>Respawning in {hud.respawn}…</span></div>
      )}


      {/* touch controls — left/right steering + one big weapon button */}
      {screen === "play" && !paused && (
        <>
          <button className={`ks-steer-btn ks-steer-l ${coach === 0 ? "ks-coach-pulse" : ""}`} aria-label="Steer left" {...steerBtn(-1)}><ChevronLeft strokeWidth={4.5} /></button>
          <button className={`ks-steer-btn ks-steer-r ${coach === 0 ? "ks-coach-pulse" : ""}`} aria-label="Steer right" {...steerBtn(1)}><ChevronRight strokeWidth={4.5} /></button>
          <button className="ks-pedal ks-pedal-l" aria-label="Brake reverse" {...brakeBtn}><b>BRAKE</b></button>
          <button className="ks-pedal ks-pedal-r" aria-label="Gas accelerate" {...gasBtn}><b>GAS</b></button>
          <button type="button" className="ks-drift-btn" aria-label="Drift" {...holdBtn("drift")}><Wind size={22} strokeWidth={2.6} /><small>DRIFT</small></button>
          <button type="button" className="ks-jump-btn" aria-label="Jump" {...holdBtn("jump")}><ArrowBigUp size={24} strokeWidth={2.6} /><small>JUMP</small></button>
          <div className="ks-weapon-wrap">
          <button className={`ks-weapon-btn ${hud.weapon === "none" ? "ks-weapon-dim" : ""} ${coach === 2 ? "ks-coach-pulse" : ""}`} aria-label={hud.weapon === "none" ? "No weapon — grab a gift box" : `Fire ${weaponLabel}, ${hud.ammo} ammo, ${WEAPON_RANGE[hud.weapon]}`} {...holdBtn("fire")}
            style={{ background: `conic-gradient(rgba(13,60,110,.35) ${hud.cd * 360}deg, transparent ${hud.cd * 360}deg), radial-gradient(circle at 50% 42%,rgba(165,180,252,.88),rgba(99,116,232,.78) 72%)` }}>
            {hud.weapon === "none"
              ? <Gift className="ks-weapon-gift" strokeWidth={2.2} />
              : hud.weapon === "rocket" ? <Rocket className="ks-weapon-svg" strokeWidth={2.2} />
              : hud.weapon === "mine" ? <Bomb className="ks-weapon-svg" strokeWidth={2.2} />
              : hud.weapon === "mg" ? <Zap className="ks-weapon-svg" strokeWidth={2.2} />
              : <Waves className="ks-weapon-svg" strokeWidth={2.2} />}
            {hud.shield && <Shield className="ks-shield-svg" strokeWidth={2.4} />}
            {hud.weapon !== "none" && (() => { const max = MAX_AMMO[hud.weapon], slots = Math.min(max, 10), filled = Math.max(hud.ammo > 0 ? 1 : 0, Math.ceil((hud.ammo / max) * slots)); return (
              <span className="ks-ammo-pips" aria-hidden="true">{Array.from({ length: slots }).map((_, i) => <i key={i} className={i < filled ? "on" : ""} />)}</span>); })()}
            <span className="ks-weapon-range" aria-hidden="true">{hud.weapon === "none" ? "GIFT" : "FIRE"}</span>
            <span className="ks-ammo">{hud.ammo}</span>
          </button>
          <span className="ks-weapon-name" aria-hidden="true">{weaponLabel}{hud.weapon !== "none" ? ` x${hud.ammo}` : ""}</span>
          {hud.reserve !== "none" && (
            <button type="button" className="ks-reserve-btn" aria-label={`Reserve ${PICK_LABEL[hud.reserve as PickupKind]}, ${hud.reserveAmmo} ammo — tap or press Q to swap`} {...holdBtn("swap")}>
              {hud.reserve === "rocket" ? <Rocket size={22} /> : hud.reserve === "mine" ? <Bomb size={22} /> : hud.reserve === "mg" ? <Zap size={22} /> : <Waves size={22} />}
              <span><b>RESERVE</b><small>x{hud.reserveAmmo} · SWAP</small></span>
            </button>
          )}
          </div>
        </>
      )}

      {/* menu — v10 user screenshot layout, own name/artwork */}
      {screen === "menu" && !showGarage && (
        <KartHome name={name} setName={setName} coins={profile.coins} gems={profile.gems}
          mapTheme={mapTheme}
          matchLength={matchLength} dailyLabel={daily ? `Daily Challenge · +${daily.mission.xp} XP${dailyDone ? " (done)" : ""}` : "Daily Challenge"}
          onPlay={() => { dailyRunRef.current = null; startOffline(); }}
          onToggleMatchLength={() => { audio().click(); const next: MatchLength = matchLength === 180 ? 90 : 180; matchLengthRef.current = next; setMatchLength(next); }}
          onDaily={startDaily}
          onGarage={() => { setPreviewSkin(skin); setPreviewWheel(wheel); setShowGarage(true); audio().ensure(); audio().click(); }}
          onCreate={createRoom} onJoin={() => { setJoinError(""); setShowJoin(true); audio().ensure(); audio().click(); }}
          onSelectMap={(next) => { setMapTheme(next as MapId); mapRef.current = next as MapId; sceneRef.current?.setMap(next as MapId); try { localStorage.setItem("playridge:kart-map", next); } catch {} audio().ensure(); audio().click(); }} onMapChange={() => { const next = mapTheme === "snow" ? "desert" : mapTheme === "desert" ? "candy" : "snow"; setMapTheme(next); mapRef.current = next; sceneRef.current?.setMap(next); try { localStorage.setItem("playridge:kart-map", next); } catch {} audio().ensure(); audio().click(); }}
          onGoogleSignIn={() => { setShowAuth(true); audio().ensure(); audio().click(); }}
          soundOn={!muted} onToggleSound={toggleMute} onFirstTap={() => audio().ensure()} onExit={exitToPlayRidge} />
      )}

      {/* sign in / sign up — local account, no OAuth credentials */}
      {screen === "menu" && showAuth && (
        <div className="ks-auth-backdrop" onClick={() => setShowAuth(false)}>
          <div className="ks-auth-modal" role="dialog" aria-modal="true" aria-label="Local profile" onClick={(e) => e.stopPropagation()}>
            <button className="ks-auth-x" aria-label="Close local profile" onClick={() => setShowAuth(false)}><X size={22} strokeWidth={3.2} /></button>
            <div className="ks-auth-title">Local Profile</div>
            <p className="ks-auth-note">PlayRidge has no online account yet. Your name, coins and progress are saved only on this device — nothing is sent to Google, Apple or Discord.</p>
            <label className="ks-auth-field"><span>Display name</span>
              <input value={authName} maxLength={12} placeholder="Your name" aria-label="Display name"
                onChange={(e) => setAuthName(e.target.value)} />
            </label>
            <label className="ks-auth-field"><span>Email (optional, stored on this device only)</span>
              <input value={authEmail} type="email" placeholder="you@example.com" aria-label="Email (optional, stored on this device only)"
                onChange={(e) => setAuthEmail(e.target.value)} />
            </label>
            {authError && <div className="ks-auth-error">{authError}</div>}
            <button className="ks-auth-btn" onClick={() => {
              if (authEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmail.trim())) { setAuthError("Enter a valid email or leave it blank"); return; }
              signInLocal("Local", authName.trim() || (name !== "Player" ? name : undefined), authEmail.trim().toLowerCase() || undefined);
            }}>
              <LogIn size={20} /> Save Local Profile
            </button>
            <button className="ks-auth-email-btn" onClick={() => setShowAuth(false)}>
              Play as Guest
            </button>
          </div>
        </div>
      )}

      {screen === "menu" && showJoin && (
        <div className="ks-auth-backdrop" onClick={() => setShowJoin(false)}>
          <div className="ks-auth-modal" role="dialog" aria-modal="true" aria-label="Join room" onClick={(e) => e.stopPropagation()}>
            <button className="ks-auth-x" aria-label="Close join room" onClick={() => setShowJoin(false)}><X size={22} strokeWidth={3.2} /></button>
            <div className="ks-auth-title">Join Room</div>
            <p className="ks-auth-note">Enter the 6-character room code your friend shared.</p>
            <label className="ks-auth-field"><span>Room code</span>
              <input value={joinCode} maxLength={8} placeholder="ABC123" aria-label="Room code" autoCapitalize="characters" autoCorrect="off"
                onChange={(e) => { setJoinCode(e.target.value.toUpperCase()); setJoinError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") joinRoom(joinCode); }} />
            </label>
            {joinError && <div className="ks-auth-error">{joinError}</div>}
            <button className="ks-auth-btn" onClick={() => joinRoom(joinCode)}>
              <Users size={20} /> Join Room
            </button>
            <button className="ks-auth-email-btn" onClick={() => setShowJoin(false)}>Cancel</button>
          </div>
        </div>
      )}

      {/* online room — ek status strip (connection error sirf yahin), map/mode/ping chips,
          uniform bot slots, chat input neeche pinned, footer mein Leave + START */}
      {screen === "room" && (
        <div className="ks-room29">
          <div className="ks-room29-card ks-rf-card">
            <div className="ks-room29-head ks-rf-head">
              <div className="ks-rf-titlewrap">
                <div className="ks-room29-eyebrow">PLAYRIDGE MULTIPLAYER</div>
                <div className="ks-room29-title"><Users size={26} /> ONLINE ROOM</div>
                <div className="ks-room29-sub">Invite your crew and get ready to smash.</div>
              </div>
              <button className="ks-room29-code ks-rf-code" onClick={() => {
                try { void navigator.clipboard.writeText(roomCode); } catch {}
                setCopied(true); setTimeout(() => setCopied(false), 1600);
              }} aria-label={`Room code ${roomCode}, tap to copy`}>
                <span>ROOM CODE</span>
                <b>{roomCode} {copied ? <Check size={20} /> : <Copy size={20} />}</b>
                <small>{copied ? "Copied!" : "Tap code to copy"}</small>
              </button>
            </div>
            <div className={`ks-rf-status ${connected && !netWarn ? "ks-rf-ok" : "ks-rf-warn"}`} role="status">
              <span className="ks-rf-conn"><i aria-hidden="true" /><span>{netWarn || (!connected ? (status || "Connecting…") : (status && !/connecting/i.test(status) ? status : "Room online — share the code"))}</span></span>
              <span className="ks-rf-chips">
                <span className="ks-rf-chip"><small>MAP</small><b>{mapTheme === "snow" ? <Snowflake size={14} /> : <Globe size={14} />} {mapTheme === "snow" ? "Snow" : mapTheme === "desert" ? "Desert" : "Candy"}</b></span>
                <span className="ks-rf-chip ks-rf-mode"><small>MODE · FIRST TO {WIN_KILLS} KOs</small>
                  <span className="ks-rf-seg" role="group" aria-label="Match length">
                    {([90, 180] as MatchLength[]).map((d) => (
                      <button key={d} type="button" disabled={role !== "host"} onClick={() => pickMatchLength(d)} aria-pressed={matchLength === d}
                        className={matchLength === d ? "ks-rf-seg-on" : ""} title={role !== "host" ? "Host picks match length" : undefined}>
                        {d === 90 ? "90s" : "3 min"}
                      </button>
                    ))}
                  </span>
                </span>
                <span className="ks-rf-chip"><small>PING</small><b style={{ color: ping ? pingQuality(ping).color : undefined }}><Gauge size={14} /> {ping ? `${ping} ms` : "—"}</b></span>
              </span>
            </div>
            <div className="ks-room29-grid ks-rf-grid">
              <div className="ks-rf-left">
                <div className="ks-room29-sec"><span><Users size={18} /> PLAYERS <b>{members.length}/{TOTAL}</b></span><span className="ks-rf-botnote">{diff} bots fill empty slots</span></div>
                <div className="ks-room29-slots ks-rf-slots">
                  {Array.from({ length: TOTAL }).map((_, i) => {
                    const m = members[i];
                    if (m) return (
                      <div key={m.id} className={`ks-room29-slot ${m.id === myIdRef.current ? "ks-room29-you" : ""}`}>
                        <span className="ks-room29-avatar" style={{ background: CHARACTERS[m.char ?? i % TOTAL].paint }}>{m.name.slice(0, 1).toUpperCase()}</span>
                        <span className="ks-room29-pname"><b>{m.name}</b><small>{CHARACTERS[m.char ?? i % TOTAL].name} · {CHARACTERS[m.char ?? i % TOTAL].kart}{m.id === myIdRef.current ? ` · LEVEL ${level}` : ""}</small></span>
                        <span className="ks-room29-ready">{i === 0 ? "HOST" : m.id === myIdRef.current ? "YOU" : "READY"}</span>
                      </div>
                    );
                    const takenChars = new Set(members.map((x) => x.char));
                    const botChar = CHARACTERS.map((_, ci) => ci).filter((ci) => !takenChars.has(ci))[i - members.length] ?? i % TOTAL;
                    return (
                      <div key={`bot-${i}`} className="ks-room29-slot ks-room29-empty">
                        <span className="ks-room29-avatar ks-room29-botav" style={{ background: CHARACTERS[botChar].paint }}><Bot size={17} /></span>
                        <span className="ks-room29-pname"><b>{BOT_NAMES[botChar]}</b><small>{CHARACTERS[botChar].name} · {CHARACTERS[botChar].kart}</small></span>
                        <span className="ks-room29-ready ks-room29-wait">BOT</span>
                      </div>
                    );
                  })}
                </div>
                <div className="ks-rf-racer" aria-label="Pick your racer">
                  <span className="ks-rf-racer-label">YOUR RACER</span>
                  {CHARACTERS.map((c, ci) => {
                    const mine = members.find((m) => m.id === myIdRef.current)?.char === ci;
                    const takenBy = members.find((m) => m.char === ci && m.id !== myIdRef.current);
                    return (
                      <button key={c.name} type="button" onClick={() => pickRacer(ci)} aria-pressed={mine}
                        title={takenBy ? `${c.name} — taken by ${takenBy.name}` : `${c.name} · ${c.kart}`}
                        className={`ks-rf-racer-btn ${mine ? "ks-rf-racer-on" : ""}`}
                        style={{ background: c.paint, color: ci === 2 || ci === 3 || ci === 4 ? "#17365D" : "#fff", opacity: takenBy && !mine ? 0.45 : 1 }}>
                        {c.name}{takenBy && !mine ? " · taken" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="ks-room29-chat ks-rf-chat">
                <div className="ks-room29-sec"><span><MessageCircle size={18} /> ROOM CHAT</span></div>
                <div className="ks-room29-messages ks-rf-messages">
                  {roomMessages.length === 0
                    ? <div className="ks-rf-nomsg"><MessageCircle size={22} /><span>Say hi to your crew!</span><small>Messages show here</small></div>
                    : roomMessages.map((m, i) => <div key={i} className="ks-room29-msg"><b>{m.name}:</b> {m.text}</div>)}
                </div>
                <div className="ks-room29-chatrow ks-rf-chatrow">
                  <input value={roomChat} maxLength={120} onChange={(e) => setRoomChat(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") sendRoomChat(); }}
                    placeholder="Type a message..." aria-label="Room chat message" />
                  <button aria-label="Send message" onClick={sendRoomChat}><Send size={18} /></button>
                </div>
              </div>
            </div>
            <div className="ks-rf-actions">
              <button className="ks-rf-leave" onClick={() => leaveToMenu()}><LogOut size={17} /> Leave room</button>
              {role === "host" ? (
                <button className="ks-room29-start ks-rf-start" onClick={hostStart} disabled={!connected} aria-disabled={!connected}>
                  <Play size={23} fill="currentColor" /> START GAME
                </button>
              ) : (
                <div className="ks-room29-waiting ks-rf-waiting">Waiting for host to start…</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* garage / shop */}
      {screen === "menu" && showGarage && (
        <div className="ks-garage27">
          <div className="ks-g27-top">
            <button className="ks-g27-back" aria-label="Back" onClick={() => setShowGarage(false)}><ChevronLeft size={24} strokeWidth={3.5} /></button>
            <div className="ks-g27-banner"><span className="ks-g28-flag" aria-hidden="true" />GARAGE<span className="ks-g28-flag ks-g28-flag-r" aria-hidden="true" /></div>
            <span className="ks-g27-pill"><Coins size={16} color="#F5B921" /> {profile.coins}</span>
            <span className="ks-g27-pill"><Gem size={16} color="#34D399" /> {profile.gems}</span>
            <button className="ks-g27-gear" aria-label="Settings" onClick={() => { setShowGarage(false); setShowSettings(true); }}><Settings size={20} /></button>
          </div>
          <div className="ks-g27-main">
            <nav className="ks-g27-tabs">
              {GARAGE_TABS.map((t) => (
                <button key={t} className={garageTab === t ? "ks-g27-tab-on" : ""} onClick={() => { setGarageTab(t); audio().click(); }}>
                  {t === "Karts" ? <Crown size={18} /> : t === "Wheels" ? <Disc3 size={18} /> : <Rocket size={18} />}
                  {t}
                </button>
              ))}
            </nav>
            <div className="ks-g27-stage">
              <button className="ks-g27-arrow" aria-label="Previous kart" onClick={() => { setPreviewSkin((previewSkin + SKINS.length - 1) % SKINS.length); audio().click(); }}><ChevronLeft size={30} strokeWidth={3.5} /></button>
              <div className="ks-g27-kartwrap">
                <div className="ks-g27-stage-spacer" aria-hidden="true" />
                <div className="ks-g27-name ks-char-plate" style={{ borderColor: previewSkin === 3 ? CHARACTERS[previewSkin].paint : CHARACTERS[previewSkin].accent }}>
                  {(() => { const Icon = CHAR_ICONS[previewSkin]; return <Icon size={19} color={CHARACTERS[previewSkin].accent} />; })()}
                  <b>{CHARACTERS[previewSkin].name}</b><span style={{ color: previewSkin === 3 ? CHARACTERS[previewSkin].paint : CHARACTERS[previewSkin].accent }}>{CHARACTERS[previewSkin].kart}</span>
                </div>
                <div className="ks-g27-choose">CHOOSE YOUR RACER · {previewSkin + 1} / {TOTAL}</div>
              </div>
              <button className="ks-g27-arrow" aria-label="Next kart" onClick={() => { setPreviewSkin((previewSkin + 1) % SKINS.length); audio().click(); }}><ChevronRight size={30} strokeWidth={3.5} /></button>
            </div>
            <aside className="ks-g27-stats">
              {([["Speed", 72 + previewSkin * 4, "#22C55E", Gauge], ["Handling", 84 - previewSkin * 3, "#38BDF8", Disc3], ["Accel.", 66 + previewSkin * 5, "#FACC15", Zap], ["Boost", 58 + previewSkin * 6, "#C084FC", Rocket]] as const).map(([label, val, col, Icon]) => (
                <div key={label} className="ks-g27-stat"><span className="ks-g28-statlabel"><Icon size={15} color={col} />{label}<b className="ks-g27-statval" style={{ color: col }}>{Math.min(96, val)}</b></span><div className="ks-g27-meter"><i style={{ width: `${Math.min(96, val)}%`, background: col }} /></div></div>
              ))}
            </aside>
          </div>
          <div className="ks-g27-bottom">
            <div className="ks-g27-cards">
              {(garageTab === "Wheels" ? WHEELS.map((w, i) => ({ key: w.name, img: "", color: w.color, ring: "#1F2937", name: w.name, label: `${w.name} wheels`, tag: "", owned: profile.wheels.includes(i), price: w.price, on: previewWheel === i, pick: () => setPreviewWheel(i) }))
                : garageTab === "Weapons" ? (["rocket", "mg", "mine", "dhol", "shield", "star"] as const).map((w) => ({ key: w, img: WEAPON_IMG[w], color: "", ring: "", name: ({ rocket: "Rocket", mg: "Blaster", mine: "Bomb", dhol: "Shockwave", shield: "Shield", star: "Star" } as Record<string,string>)[w], label: ({ rocket: "Rocket", mg: "Blaster", mine: "Bomb", dhol: "Shockwave", shield: "Shield", star: "Star" } as Record<string,string>)[w], tag: "GIFT LOOT", owned: false, price: 0, on: false, pick: () => setToast({ text: `${({ rocket: "Rocket", mg: "Blaster", mine: "Bomb", dhol: "Shockwave", shield: "Shield", star: "Star" } as Record<string,string>)[w]} — loot it from a ? gift in the race`, color: "#FDE047", key: Date.now() }) }))
                : CHARACTERS.map((ch, i) => ({ key: ch.name, img: "", color: ch.paint, ring: ch.accent, name: ch.name, label: `${ch.name} · ${ch.kart}`, tag: "", owned: profile.skins.includes(i), price: SKIN_PRICES[i], on: previewSkin === i, pick: () => setPreviewSkin(i) }))
              ).map((c) => (
                <button key={c.key} aria-label={c.label} onClick={() => { c.pick(); audio().click(); }} className={`ks-g27-card ${c.on ? "ks-g27-card-on" : ""}`}>
                  {c.img ? <img src={c.img} alt="" draggable={false} /> : <span className="ks-g27-wheel ks-char-disc" style={{ background: c.color, borderColor: c.ring, color: c.ring }}>{garageTab === "Karts" ? (() => { const Icon = CHAR_ICONS[CHARACTERS.findIndex((ch) => ch.name === c.key)]; return Icon ? <Icon size={19} /> : null; })() : null}</span>}
                  <span className="ks-g27-cardname">{c.name}</span>
                  <span className="ks-g27-price">{c.tag ? c.tag : c.owned ? <><Check size={12} strokeWidth={3.5} /> Owned</> : <><Lock size={10} /> <Coins size={11} color="#F5B921" /> {c.price}</>}</span>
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
                  <option>English</option>
                </select>
              </div>
              <div className="ks-settings29-row">
                <span className="ks-settings29-ico"><Gauge size={21} /></span>
                <span className="ks-settings29-label ks-settings29-bots"><b>BOT LEVEL</b><small>Offline and host races</small></span>
                <span className="ks-diffrow ks-settings29-diff">
                  {(["Easy", "Medium", "Hard", "Extreme"] as Difficulty[]).map((d) => (
                    <button key={d} className={`ks-diff ${diff === d ? "ks-diff-on" : ""}`} onClick={() => { setDiff(d); audio().click(); }}>{d}</button>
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
      {paused && role === "offline" && (screen === "play" || screen === "over") && (
        <div className="ks-overlay">
          <div className="ks-panel">
            <div className="ks-panel-title">PAUSED</div>
            <button className="ks-play" onClick={() => setPaused(false)}><Play size={22} fill="currentColor" /> RESUME</button>
            <button className="ks-online" onClick={() => { if (screen === "play") bumpStats({ quit: 1 }); setPaused(false); startOffline(); }}>
              <RotateCcw size={18} /> RESTART
            </button>
            <button className="ks-online" onClick={() => leaveToMenu("", true)}><Home size={18} /> GAME MENU</button>
            <Link href="/" className="ks-leave" onClick={() => { if (screen === "play") bumpStats({ quit: 1 }); }}><Home size={16} /> PlayRidge Home</Link>
          </div>
        </div>
      )}

      {/* results — premium clean: header + podium/stats | leaderboard/missions, sab ek screen par */}
      {screen === "over" && !paused && (
        <div className="ks-overlay ks-result29-wrap">
          <div className="ks-result29">
            <div className="ks-result29-head">
              <span className="ks-result29-trophy"><Trophy size={20} /></span>
              <span className="ks-result29-headtext">
                <span className="ks-result29-eyebrow">MATCH COMPLETE</span>
                <span className="ks-result29-title">{resultWon ? "VICTORY!" : "RESULTS"}</span>
              </span>
              {resultPos > 0 && (
                <span className="ks-result29-pos"><Crown size={15} /> {resultPos}{resultPos === 1 ? "ST" : resultPos === 2 ? "ND" : resultPos === 3 ? "RD" : "TH"} POSITION</span>
              )}
            </div>
            <div className="ks-result29-rankedby">{resultLogic}</div>

            <div className="ks-result29-body">
              <div className="ks-result29-left">
                <div className="ks-result29-podium">
                  {[results[1], results[0], results[2]].map((r, i) => r ? (
                    <div key={r.idx} className={`ks-result29-pod ${i === 1 ? "ks-result29-first" : i === 0 ? "ks-result29-second" : "ks-result29-third"}${r.idx === myIdxRef.current ? " ks-result29-pod-me" : ""}`}>
                      <span className="ks-result29-avatar" style={{ background: r.color, color: letterInk(r.color) }}>
                        {r.name.slice(0, 1).toUpperCase()}
                        <i className="ks-result29-rankbadge">{i === 1 ? <Crown size={11} /> : i === 0 ? 2 : 3}</i>
                      </span>
                      <b>{r.name}</b>
                      <small>{i === 1 ? "CHAMPION" : i === 0 ? "2nd" : "3rd"} · {r.kills} KO</small>
                    </div>
                  ) : <div key={`empty-${i}`} className="ks-result29-pod-empty" aria-hidden="true" />)}
                </div>
                <div className="ks-result29-stats">
                  <span><Zap size={15} /><small>KO</small><b>{resultMe?.kills ?? 0}</b></span>
                  <span><Swords size={15} /><small>DMG</small><b>{resultMe?.dmg ?? 0}</b></span>
                  <span><Coins size={15} /><small>COINS</small><b>+{reward?.coins ?? 0}</b></span>
                  <span><Star size={15} /><small>XP</small><b>+{reward?.xp ?? 0}{(reward?.gems ?? 0) > 0 ? ` · +${reward?.gems} gem` : ""}</b></span>
                </div>
              </div>

              <div className="ks-result29-right">
                <div className="ks-result29-sec">LEADERBOARD</div>
                <div className="ks-results ks-result29-list">
                  {results.map((r, i) => (
                    <div key={r.idx} className={`ks-result-row ${r.idx === myIdxRef.current ? "ks-board-me" : ""}`}>
                      <span className="ks-result-rank">{i === 0 ? <Crown size={15} color={GOLD} /> : i + 1}</span>
                      <span className="ks-result-letter" style={{ background: r.color, color: letterInk(r.color) }}>{r.name.slice(0, 1).toUpperCase()}</span>
                      <span className="ks-result-name">{r.name}</span>
                      <span className="ks-result-ko">{r.kills} KO</span>
                      <span className="ks-result-dmg">{r.dmg} DMG</span>
                      <span className="ks-result-deaths">{r.deaths}<X size={11} strokeWidth={3.2} /></span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {missions.length > 0 && (
              <div className="ks-result29-missionstrip">
                <span className="ks-result29-sec">MISSIONS</span>
                <div className="ks-result29-missions">
                  {missions.map((m) => (
                    <span key={m.id} className={`ks-result29-mission${m.done ? " ks-result29-mission-done" : ""}`} title={m.label}>
                      {m.done ? <Check size={13} strokeWidth={3.5} /> : <X size={13} strokeWidth={3.5} />}
                      <span className="ks-result29-mission-label">{m.label}</span>
                      <b>{m.done ? ((reward?.missionXp ?? 0) > 0 ? `+${m.xp} XP` : "DONE") : "—"}</b>
                    </span>
                  ))}
                  {(reward?.bounty ?? 0) > 0 && (
                    <span className="ks-result29-mission ks-result29-mission-done"><Crown size={13} /><span className="ks-result29-mission-label">Crown bounty</span><b>+{reward?.bounty} coins</b></span>
                  )}
                </div>
              </div>
            )}

            {role === "host" && rematchWanted && <div className="ks-waiting ks-result29-waiting">{rematchWanted} wants a rematch!</div>}
            <div className="ks-result29-actions">
              {role === "guest" ? (
                <button className="ks-result29-again" disabled={rematchSent || !connected} style={rematchSent || !connected ? { opacity: 0.65 } : undefined}
                  onClick={() => { if (!mqttOpenRef.current) return; bumpStats({ rematch: 1 }); audio().ensure(); audio().click(); publish({ type: "rematch", epoch: raceEpochRef.current, from: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12) }); setRematchSent(true); }}>
                  <RotateCcw size={17} /> {rematchSent ? "REMATCH ASKED — WAITING" : !connected ? "RECONNECTING…" : "REMATCH"}
                </button>
              ) : (
                <button className="ks-result29-again" disabled={role === "host" && !connected} style={role === "host" && !connected ? { opacity: 0.65 } : undefined}
                  onClick={() => { if (role === "host" && !mqttOpenRef.current) { hostStart(); return; } bumpStats({ rematch: 1 }); if (role === "host") hostStart(); else startOffline(); }}>
                  <RotateCcw size={17} /> {role === "host" && !connected ? "RECONNECTING…" : "REMATCH"}
                </button>
              )}
              <button className="ks-result29-menu" onClick={() => void copyResult()}>{sharedCopied ? <Check size={16} /> : <Copy size={16} />} {sharedCopied ? "SHARED" : "SHARE"}</button>
              <button className="ks-result29-menu" onClick={() => leaveToMenu()}><Home size={16} /> MENU</button>
            </div>
          </div>
        </div>
      )}

      {booting && (
        <div className="ks-bootload" aria-label="Loading">
          <div className="ks-bootload-left">
            <svg className="ks-bootload-tyre" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#0B1220"/><circle cx="50" cy="50" r="38" fill="#1E293B"/><circle cx="50" cy="50" r="24" fill="#334155"/><circle cx="50" cy="50" r="13" fill="#E2E8F0"/><circle cx="50" cy="50" r="6" fill="#F8FAFC"/></svg>
            <span><span className="ks-bootload-eyebrow">KART SMASH RIDGE</span><span className="ks-bootload-text">Loading the arena…</span><span className="ks-bootload-bar"><span /></span><span className="ks-bootload-tip">Tip: grab a ? gift — every gift holds a weapon.</span></span>
          </div>
          <div className="ks-bootload-brand"><svg width="72" height="28" viewBox="0 0 86 34" aria-hidden="true"><path d="M4 30 L26 8 L38 20 L50 4 L82 30" fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round"/></svg><div>PlayRidge</div></div>
        </div>
      )}

      <style>{KS_CSS + PEDAL_CLEAN_CSS + WEAPON_HUD_CSS + `
.ks-weapon-wrap{top:auto!important;bottom:calc(190px + env(safe-area-inset-bottom))!important;right:calc(14px + env(safe-area-inset-right))!important;z-index:31!important}
.ks-weapon-svg{width:44%;height:44%;color:#fff;filter:drop-shadow(0 3px 4px rgba(4,32,96,.5))}
.ks-shield-svg{position:absolute;top:6%;right:8%;width:22%;height:22%;color:#FDE047}
/* ===== RESULT premium clean (final layer): no cut, no overlap, sab ek screen ===== */
.ks-result29-wrap{padding:10px!important;overflow:hidden!important}
.ks-result29{width:min(96vw,880px)!important;max-height:calc(100dvh - 20px)!important;overflow-y:auto!important;overflow-x:hidden!important;padding:14px 18px 12px!important;border-radius:22px!important;scrollbar-width:none}
.ks-result29::-webkit-scrollbar{display:none}
.ks-result29-head{display:flex;align-items:center;justify-content:center;gap:11px;flex-wrap:wrap}
.ks-result29-trophy{display:flex!important;position:static!important;transform:none!important;width:40px!important;height:40px!important;flex:none;border-width:3px!important;box-shadow:0 6px 18px rgba(251,191,36,.45)!important}
.ks-result29-headtext{display:flex;flex-direction:column;align-items:flex-start;line-height:1}
.ks-result29-eyebrow{display:block!important;margin:0!important;font-size:10px!important;letter-spacing:.3em!important}
.ks-result29-title{font-size:clamp(30px,7vh,44px)!important;line-height:1.05!important}
.ks-result29-pos{margin:0!important;padding:4px 12px!important;font-size:13px!important;white-space:nowrap}
.ks-result29-rankedby{display:block!important;margin-top:6px;font-size:11.5px;font-weight:800;color:#BAE6FD;text-align:center}
.ks-result29-body{display:grid;grid-template-columns:1.05fr .95fr;gap:16px;margin-top:12px;align-items:start;text-align:left}
.ks-result29-left,.ks-result29-right{min-width:0}
.ks-result29-podium{display:grid!important;grid-template-columns:1fr 1.15fr 1fr;gap:8px!important;margin:0!important;align-items:end}
.ks-result29-pod{padding:10px 6px 8px!important;gap:2px!important;border-radius:14px!important;min-width:0}
.ks-result29-first{padding-top:16px!important}
.ks-result29-pod-me{outline:2px solid #A3E635;outline-offset:-2px}
.ks-result29-pod-empty{visibility:hidden}
.ks-result29-avatar{position:relative!important;margin:0!important;width:42px!important;height:42px!important;flex:none;border-width:3px!important;font-size:19px!important}
.ks-result29-first .ks-result29-avatar{width:52px!important;height:52px!important;font-size:23px!important}
.ks-result29-rankbadge{position:absolute;right:-6px;bottom:-5px;width:19px;height:19px;border-radius:50%;background:#0B2A5B;border:2px solid #fff;color:#FDE047;font:700 11px/1 'Lilita One',sans-serif;font-style:normal;display:flex;align-items:center;justify-content:center}
.ks-result29-pod b{font-size:14px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-result29-pod small{display:block!important;font-size:11px;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-result29-stats{display:grid!important;grid-template-columns:repeat(4,1fr);gap:6px!important;margin-top:10px!important}
.ks-result29-stats span{flex-direction:row!important;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px 5px!important;padding:7px 4px!important;border-radius:12px!important;min-width:0;text-align:center}
.ks-result29-stats svg{color:#FDE047;flex:none}
.ks-result29-stats small{display:inline!important;font-size:8.5px!important;letter-spacing:.12em!important}
.ks-result29-stats b{font-size:16px!important;line-height:1.1}
.ks-result29-sec{font-size:10px;font-weight:900;letter-spacing:.26em;color:#A3E635;margin:0 0 6px}
.ks-result29-list{display:flex!important;flex-direction:column;gap:4px!important;margin:0!important;padding:0!important}
.ks-result29-list .ks-result-row{display:flex;align-items:center;gap:7px;padding:5px 10px!important;font-size:13.5px!important;border-radius:10px;min-width:0}
.ks-result29-list .ks-result-rank{width:18px;flex:none;font-size:15px}
.ks-result-letter{width:22px;height:22px;flex:none;border-radius:50%;border:1.5px solid rgba(255,255,255,.85);color:#fff;font:700 11px/1 'Lilita One',sans-serif;display:inline-flex;align-items:center;justify-content:center;text-shadow:0 1px 0 rgba(4,32,96,.6)}
.ks-result29-list .ks-result-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-result29-list .ks-result-ko,.ks-result29-list .ks-result-dmg,.ks-result29-list .ks-result-deaths{white-space:nowrap;font-size:12px;flex:none}
.ks-result29-missionstrip{display:flex!important;align-items:center;gap:8px;flex-wrap:wrap;margin-top:11px;text-align:left}
.ks-result29-missionstrip .ks-result29-sec{margin:0}
.ks-result29-missions{display:flex!important;flex-wrap:wrap;gap:5px;flex:1;min-width:0}
.ks-result29-mission{display:inline-flex;align-items:center;gap:5px;max-width:100%;background:rgba(255,255,255,.09);border:1px solid rgba(125,211,252,.4);border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:800;color:#E0F2FE;opacity:.68}
.ks-result29-mission-done{opacity:1;border-color:rgba(163,230,53,.75);color:#fff}
.ks-result29-mission-done svg{color:#A3E635;flex:none}
.ks-result29-mission svg{flex:none}
.ks-result29-mission-label{min-width:0}
.ks-result29-mission b{color:#FDE047;white-space:nowrap}
.ks-result29-waiting{margin:8px auto 0!important;font-size:13px}
.ks-result29-actions{position:static!important;background:none!important;padding:0!important;margin-top:12px!important;display:flex;justify-content:center;gap:8px!important;flex-wrap:nowrap}
.ks-result29-actions .ks-result29-again,.ks-result29-actions .ks-result29-menu{min-height:42px!important;font-size:16px!important;padding:7px 20px!important;border-radius:13px!important;box-shadow:0 4px 0 rgba(4,32,96,.65)!important;align-items:center;justify-content:center;white-space:nowrap}
.ks-result29-again{box-shadow:0 4px 0 #9A3412!important}
.ks-result29-actions .ks-result29-menu{font-size:15px!important;border-width:2.5px!important}
.ks-result29-body{align-items:stretch!important}
.ks-result29-left{display:flex;flex-direction:column}
.ks-result29-left .ks-result29-stats{margin-top:auto!important;padding-top:10px}
.ks-result29-podium{align-items:end!important}
.ks-result29-list .ks-board-me{background:rgba(163,230,53,.16)!important;outline:1.5px solid rgba(163,230,53,.65);outline-offset:-1.5px}
.ks-result29-missions{justify-content:flex-start!important}
.ks-result29-actions .ks-result29-again,.ks-result29-actions .ks-result29-menu{text-shadow:0 2px 0 rgba(4,32,96,.35)!important}
@media (max-height:360px){.ks-result29-stats svg{display:none}.ks-result29{padding-bottom:4px!important}}
@media (max-height:520px){
.ks-result29{padding:10px 14px 9px!important}
.ks-result29-trophy{width:34px!important;height:34px!important}
.ks-result29-title{font-size:30px!important}
.ks-result29-eyebrow{font-size:9px!important}
.ks-result29-pos{font-size:12px!important;padding:3px 10px!important}
.ks-result29-rankedby{margin-top:4px;font-size:10.5px}
.ks-result29-body{margin-top:8px;gap:12px}
.ks-result29-pod{padding:7px 4px 6px!important}
.ks-result29-first{padding-top:11px!important}
.ks-result29-avatar{width:36px!important;height:36px!important;font-size:17px!important}
.ks-result29-first .ks-result29-avatar{width:44px!important;height:44px!important;font-size:20px!important}
.ks-result29-pod b{font-size:13px}
.ks-result29-pod small{font-size:10.5px}
.ks-result29-stats{margin-top:7px!important}
.ks-result29-stats span{padding:5px 2px!important}
.ks-result29-stats b{font-size:15px!important}
.ks-result29-sec{margin-bottom:4px}
.ks-result29-list .ks-result-row{padding:2px 9px!important;font-size:12.5px!important}
.ks-result-letter{width:20px;height:20px}
.ks-result29-missionstrip{margin-top:8px}
.ks-result29-mission{font-size:10.5px;padding:3px 8px}
.ks-result29-actions{margin-top:8px!important}
.ks-result29-actions .ks-result29-again,.ks-result29-actions .ks-result29-menu{min-height:38px!important;font-size:15px!important;padding:5px 16px!important}
.ks-result29-actions .ks-result29-menu{font-size:14px!important}
}
@media (max-height:360px){
.ks-result29{padding:8px 12px 4px!important}
.ks-result29-trophy{width:28px!important;height:28px!important}
.ks-result29-title{font-size:24px!important}
.ks-result29-eyebrow{font-size:8.5px!important}
.ks-result29-rankedby{font-size:10px;margin-top:3px}
.ks-result29-body{margin-top:6px;gap:9px}
.ks-result29-avatar{width:30px!important;height:30px!important;font-size:15px!important}
.ks-result29-first .ks-result29-avatar{width:36px!important;height:36px!important;font-size:17px!important}
.ks-result29-pod{padding:5px 3px 4px!important}
.ks-result29-first{padding-top:8px!important}
.ks-result29-pod b{font-size:12px}
.ks-result29-pod small{font-size:9.5px}
.ks-result29-stats span{padding:4px 1px!important}
.ks-result29-stats svg{width:13px;height:13px}
.ks-result29-stats b{font-size:14px!important}
.ks-result29-list{gap:3px!important}
.ks-result29-list .ks-result-row{padding:2px 7px!important;font-size:11.5px!important;gap:5px}
.ks-result29-list .ks-result-ko,.ks-result29-list .ks-result-dmg,.ks-result29-list .ks-result-deaths{font-size:11px}
.ks-result29-missionstrip{margin-top:6px}
.ks-result29-mission{font-size:10px;padding:2px 7px}
.ks-result29-actions{margin-top:6px!important}
.ks-result29-actions .ks-result29-again,.ks-result29-actions .ks-result29-menu{min-height:34px!important;font-size:14px!important;padding:4px 13px!important}
.ks-result29-actions .ks-result29-menu{font-size:13px!important}
.ks-result29-title{font-size:22px!important}
.ks-result29-rankedby{font-size:9.5px}
.ks-result29-body{margin-top:4px}
.ks-result29-sec{font-size:9px;margin-bottom:2px}
.ks-result29-list .ks-result-row{padding:1px 7px!important;font-size:11px!important}
.ks-result-letter{width:18px;height:18px;font-size:10px}
.ks-result29-missionstrip{margin-top:4px}
.ks-result29-actions{margin-top:4px!important}
}
@media (max-height:430px){.ks-drift-btn{bottom:calc(84px + env(safe-area-inset-bottom))}.ks-jump-btn{bottom:calc(84px + env(safe-area-inset-bottom))}}
.ks-feed{top:calc(62px + env(safe-area-inset-top))!important;left:50%!important;right:auto!important;transform:translateX(-50%)!important;align-items:center!important;max-width:min(52vw,480px)!important;z-index:18}
.ks-feed-row{background:rgba(11,16,38,.72)!important;border:1.5px solid rgba(255,255,255,.35)!important;border-radius:999px!important;padding:3px 14px!important;font-size:13px!important;white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.ks-bootload{animation:ksbootout .45s ease 3s forwards}
@keyframes ksbootout{to{opacity:0;visibility:hidden;pointer-events:none}}

/* ===== ROOM premium clean (final layer): ek status, uniform slots, chat pinned, Leave+START footer ===== */
.ks-rf-card{display:flex;flex-direction:column;width:min(1020px,100%)!important;max-height:100%!important;overflow-y:auto!important;overflow-x:hidden!important;padding:14px 18px!important;scrollbar-width:none}
.ks-rf-card::-webkit-scrollbar{display:none}
.ks-rf-head{align-items:center!important;gap:14px}
.ks-rf-titlewrap{min-width:0}
.ks-rf-code{padding:8px 18px!important;border-radius:18px!important;text-align:center!important}
.ks-rf-code b{font-size:34px!important;letter-spacing:.22em!important;justify-content:center;line-height:1.1}
.ks-rf-status{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px;padding:7px 12px;border-radius:14px;background:rgba(4,32,96,.6);border:2px solid rgba(125,211,252,.4);color:#fff}
.ks-rf-conn{display:flex;align-items:center;gap:8px;flex:1 1 180px;min-width:0;font-weight:850;font-size:13.5px}
.ks-rf-conn>span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-rf-conn i{width:10px;height:10px;flex:none;border-radius:50%;background:#F59E0B;box-shadow:0 0 10px #F59E0B}
.ks-rf-ok .ks-rf-conn i{background:#A3E635;box-shadow:0 0 10px #A3E635}
.ks-rf-warn{border-color:rgba(252,165,165,.75);background:rgba(127,29,29,.55)}
.ks-rf-chips{display:flex;align-items:stretch;gap:8px;flex:none}
.ks-rf-chip{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:7px;padding:4px 12px;border-radius:11px;background:rgba(255,255,255,.1);border:1.5px solid rgba(125,211,252,.45);min-width:0}
.ks-rf-chip small{font-size:8.5px;font-weight:900;letter-spacing:.16em;color:#7DD3FC;white-space:nowrap}
.ks-rf-chip b{display:flex;align-items:center;gap:5px;font-size:14.5px;white-space:nowrap}
.ks-rf-seg{display:flex;gap:4px}
.ks-rf-seg button{border:2px solid rgba(125,211,252,.6);background:rgba(4,32,96,.7);color:#BAE6FD;border-radius:999px;padding:2px 13px;font-family:inherit;font-weight:900;font-size:13px;cursor:pointer;min-height:0!important}
.ks-rf-seg button.ks-rf-seg-on{background:linear-gradient(180deg,#FDE047,#F97316);border-color:#FDE047;color:#fff}
.ks-rf-seg button:disabled{cursor:default;opacity:.75}
.ks-rf-seg button:disabled.ks-rf-seg-on{opacity:1}
.ks-rf-grid{flex:1;min-height:0;margin-top:12px!important;align-items:stretch}
.ks-rf-left{display:flex;flex-direction:column;min-width:0;min-height:0}
.ks-rf-botnote{font-size:11px;font-weight:800;color:#BAE6FD;letter-spacing:.04em;white-space:nowrap}
.ks-rf-slots{flex:1;grid-template-rows:repeat(3,minmax(0,1fr));min-height:0}
.ks-rf-slots .ks-room29-slot{height:100%;min-height:46px;min-width:0}
.ks-rf-slots .ks-room29-empty{opacity:.85}
.ks-rf-slots .ks-room29-pname{min-width:0}
.ks-rf-slots .ks-room29-pname b,.ks-rf-slots .ks-room29-pname small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-rf-slots .ks-room29-ready{flex:none;min-width:52px;text-align:center}
.ks-rf-racer{display:flex;align-items:center;gap:6px;margin-top:10px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
.ks-rf-racer::-webkit-scrollbar{display:none}
.ks-rf-racer-label{flex:none;font-weight:900;font-size:12px;color:#fff;letter-spacing:.06em}
.ks-rf-racer-btn{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:2.5px solid #17365D;border-radius:999px;padding:5px 4px;font-family:inherit;font-weight:900;font-size:12px;cursor:pointer;box-shadow:0 3px 0 rgba(23,54,93,.8);min-height:36px!important}
.ks-rf-racer-on{border-color:#FDE047!important;box-shadow:0 3px 0 #9A3412!important}
.ks-rf-chat{min-height:0;min-width:0}
.ks-rf-messages{flex:1 1 auto!important;min-height:0!important;max-height:none!important}
.ks-rf-nomsg{height:100%}
@media (orientation:portrait) and (max-width:920px){.ks-root.ks-scr-room{width:100dvh;height:100dvw;max-height:none}}
.ks-rf-nomsg{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;color:#BAE6FD;text-align:center;padding:10px}
.ks-rf-nomsg span{font-weight:850;font-size:14px;color:#E0F2FE}
.ks-rf-nomsg small{font-weight:700;font-size:11.5px;opacity:.8}
.ks-rf-chatrow{margin-top:auto!important;padding-top:6px}
.ks-rf-actions{position:sticky;bottom:0;display:flex;gap:12px;align-items:stretch;margin-top:12px;padding-top:4px;background:linear-gradient(180deg,transparent,rgba(7,28,63,.97) 34%)}
.ks-rf-leave{flex:none;display:flex;align-items:center;justify-content:center;gap:7px;min-width:132px;min-height:52px;padding:8px 18px;border-radius:16px;border:2.5px solid rgba(252,165,165,.8);background:rgba(127,29,29,.35);color:#FECACA;font-family:inherit;font-weight:900;font-size:15px;cursor:pointer}
.ks-rf-leave:active{transform:scale(.97)}
.ks-rf-start{flex:1;margin-top:0!important;min-height:52px;font-size:24px!important;padding:9px!important;position:static!important}
.ks-rf-start:disabled{opacity:1;cursor:wait;filter:none;background:linear-gradient(180deg,#7C8DA6,#52657F);color:#E8EEF6;box-shadow:0 5px 0 #334155;text-shadow:0 2px 0 rgba(30,41,59,.55)}
.ks-rf-waiting{flex:1;margin-top:0!important;display:flex;align-items:center;justify-content:center;min-height:52px;border:2px dashed rgba(125,211,252,.5);border-radius:16px}
@media (max-height:520px) and (max-width:1024px), (orientation:portrait) and (max-width:920px){
 .ks-rf-card{padding:9px 13px!important}
 .ks-rf-head .ks-room29-eyebrow{display:none}
 .ks-rf-head .ks-room29-sub{display:none}
 .ks-rf-head .ks-room29-title{font-size:25px!important}
 .ks-rf-code{padding:5px 15px!important}
 .ks-rf-code b{font-size:27px!important}
 .ks-rf-code small{display:none!important}
 .ks-rf-status{margin-top:7px;padding:5px 9px;gap:7px;flex-wrap:nowrap}
 .ks-rf-conn{font-size:12px;flex-basis:110px}
 .ks-rf-chips{gap:6px}
 .ks-rf-chip{padding:3px 9px}
 .ks-rf-chip b{font-size:13px}
 .ks-rf-seg button{padding:2px 10px;font-size:12.5px}
 .ks-rf-grid{margin-top:8px!important;gap:12px!important}
 .ks-rf-slots{gap:6px!important}
 .ks-rf-slots .ks-room29-slot{min-height:0;padding:4px 9px!important}
 .ks-rf-racer{margin-top:7px}
 .ks-rf-racer-btn{min-height:30px!important;padding:3px 4px;font-size:11.5px}
 .ks-rf-chat{padding:9px!important}
 .ks-rf-actions{margin-top:8px;gap:9px}
 .ks-rf-leave{min-width:118px;min-height:46px;font-size:14px}
 .ks-rf-start{min-height:46px;font-size:21px!important;padding:6px!important}
 .ks-rf-waiting{min-height:46px}
}
@media (max-height:380px) and (max-width:1024px), (orientation:portrait) and (max-width:460px){
 .ks-rf-card{padding:7px 11px!important}
 .ks-rf-head .ks-room29-title{font-size:21px!important}
 .ks-rf-code b{font-size:23px!important}
 .ks-rf-status{margin-top:5px;padding:4px 8px}
 .ks-rf-chip small{display:none}
 .ks-rf-grid{margin-top:6px!important}
 .ks-rf-slots .ks-room29-slot{min-height:33px}
 .ks-rf-slots .ks-room29-avatar{width:25px!important;height:25px!important;font-size:13px!important}
 .ks-rf-racer{margin-top:5px}
 .ks-rf-racer-btn{min-height:28px!important}
 .ks-rf-actions{margin-top:6px}
 .ks-rf-leave{min-height:40px;min-width:108px}
 .ks-rf-start{min-height:40px;font-size:19px!important}
 .ks-rf-waiting{min-height:40px}
 .ks-rf-chatrow input{min-height:38px!important}
 .ks-rf-chatrow button{width:38px!important;height:38px!important;min-width:38px!important}
 .ks-rf-slots .ks-room29-pname small{display:none}
 .ks-rf-slots .ks-room29-slot{gap:6px;padding:3px 7px!important;overflow:hidden}
 .ks-rf-slots .ks-room29-ready{min-width:42px;padding:2px 6px}
 .ks-rf-botnote{display:none!important}
 .ks-rf-racer-label{display:none}
 .ks-rf-racer-btn{font-size:10.5px}
 .ks-rf-nomsg{flex-direction:row;padding:4px}
 .ks-rf-nomsg small{display:none}
 .ks-rf-nomsg span{font-size:12.5px}
 .ks-rf-card{padding:6px 9px!important}
 .ks-rf-head .ks-room29-title{font-size:19px!important}
 .ks-rf-code{padding:3px 11px!important}
 .ks-rf-code b{font-size:20px!important}
 .ks-rf-code span{font-size:8.5px!important}
 .ks-rf-status{padding:3px 7px;gap:5px}
 .ks-rf-conn{font-size:11px}
 .ks-rf-chip{padding:2px 7px}
 .ks-rf-chip b{font-size:12px}
 .ks-rf-seg button{padding:1px 8px;font-size:11.5px}
 .ks-rf-grid{gap:9px!important}
 .ks-rf-left .ks-room29-sec,.ks-rf-chat .ks-room29-sec{font-size:12px;margin-bottom:3px}
 .ks-rf-slots{gap:4px!important}
 .ks-rf-slots .ks-room29-avatar{width:22px!important;height:22px!important}
 .ks-rf-slots .ks-room29-pname b{font-size:12px}
 .ks-rf-racer{margin-top:4px;gap:4px}
 .ks-rf-racer-btn{min-height:24px!important;font-size:9px;letter-spacing:0;padding:2px 1px}
 .ks-rf-nomsg svg{width:15px;height:15px}
 .ks-rf-messages{overflow:hidden}
 .ks-rf-actions{margin-top:5px;gap:7px}
 .ks-rf-leave{min-height:36px;min-width:96px;font-size:13px;padding:5px 10px}
 .ks-rf-start{min-height:36px;font-size:17px!important;padding:4px!important}
 .ks-rf-waiting{min-height:36px}
 .ks-rf-chat{padding:7px!important}
 .ks-rf-chatrow input{min-height:34px!important;padding:5px 9px}
 .ks-rf-chatrow button{width:34px!important;height:34px!important;min-width:34px!important}
}
`}</style>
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
.ks-result-deaths{color:#fda4af;font-weight:700;font-size:13px;display:flex;align-items:center;gap:2px}
.ks-result-dmg{color:#7dd3fc;font-weight:800;font-size:13px;white-space:nowrap}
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

/* --- onboarding: objective card, coach marks, gift arrow, low-HP vignette --- */
.ks-objective{position:absolute;top:57%;left:50%;transform:translateX(-50%);z-index:22;pointer-events:none;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 10px;max-width:min(92vw,560px);padding:10px 18px;border-radius:18px;background:rgba(11,16,38,.82);border:2px solid rgba(163,230,53,.65);box-shadow:0 8px 28px rgba(4,32,96,.5);color:#fff;text-align:center;animation:ks-pop .35s ease}
.ks-objective b{display:flex;align-items:center;gap:6px;width:100%;justify-content:center;font-family:'Lilita One',sans-serif;font-size:clamp(17px,4.2vh,24px);letter-spacing:.04em;color:#A3E635}
.ks-objective span{display:flex;align-items:center;gap:5px;font-weight:800;font-size:clamp(12px,3vh,15px)}
.ks-objective i{font-style:normal;color:#F5B921;font-weight:900}
.ks-objective small{width:100%;opacity:.82;font-weight:700;font-size:clamp(10px,2.4vh,12px)}
.ks-coach{position:absolute;bottom:23%;left:50%;transform:translateX(-50%);z-index:23;pointer-events:none;display:flex;align-items:center;gap:10px;max-width:92vw;padding:8px 16px;border-radius:999px;background:rgba(11,16,38,.88);border:2px solid #F5B921;box-shadow:0 6px 22px rgba(4,32,96,.55);color:#fff;white-space:nowrap;animation:ks-pop .3s ease}
.ks-coach b{font-family:'Lilita One',sans-serif;letter-spacing:.04em;color:#F5B921;font-size:clamp(13px,3.4vh,17px)}
.ks-coach span{display:flex;align-items:center;gap:2px;font-weight:800;font-size:clamp(12px,3vh,14px)}
.ks-coach-pulse{animation:ks-coach-ring .8s ease-in-out infinite alternate}
@keyframes ks-coach-ring{from{box-shadow:0 0 0 3px rgba(245,185,33,.95),0 0 14px rgba(245,185,33,.8)}to{box-shadow:0 0 0 9px rgba(245,185,33,.25),0 0 30px rgba(245,185,33,.95)}}
.ks-gift-arrow{position:absolute;z-index:18;pointer-events:none;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:1px;color:#F5B921;filter:drop-shadow(0 2px 3px rgba(4,32,96,.8));transition:left .14s linear,top .14s linear}
.ks-gift-arrow svg{transition:transform .14s linear}
.ks-gift-arrow span{display:flex;align-items:center;gap:3px;padding:1px 8px;border-radius:999px;background:rgba(11,16,38,.82);border:1.5px solid rgba(245,185,33,.8);color:#fff;font-size:12px;font-weight:900}
.ks-lowhp{position:absolute;inset:0;z-index:14;pointer-events:none;background:radial-gradient(ellipse at center,transparent 46%,rgba(220,20,50,.55) 100%);box-shadow:inset 0 0 110px rgba(220,20,50,.75);animation:ks-lowhp-pulse 1s ease-in-out infinite alternate}
@keyframes ks-lowhp-pulse{from{opacity:calc(var(--ks-lowhp,.7)*.5)}to{opacity:var(--ks-lowhp,.7)}}
.ks-hp-low{animation:ks-hp-low-pulse .7s ease-in-out infinite alternate}
@keyframes ks-hp-low-pulse{from{box-shadow:0 0 0 2px rgba(255,51,85,.9)}to{box-shadow:0 0 0 5px rgba(255,51,85,.35),0 0 20px rgba(255,51,85,.8)}}
@media (prefers-reduced-motion:reduce){.ks-lowhp,.ks-hp-low,.ks-coach-pulse{animation:none}.ks-gift-arrow,.ks-gift-arrow svg{transition:none}}
/* --- weapon clarity: ammo pips + range on fire button, directional hit marker --- */
.ks-ammo-pips{position:absolute;top:6%;left:50%;transform:translateX(-50%);display:flex;gap:2.5px;z-index:3;pointer-events:none;padding:3px 5px;border-radius:999px;background:rgba(11,16,38,.55)}
.ks-ammo-pips i{width:5px;height:5px;border-radius:50%;background:rgba(255,255,255,.32);box-shadow:inset 0 0 0 1px rgba(13,60,110,.5)}
.ks-ammo-pips i.on{background:#FDE047;box-shadow:0 0 5px rgba(253,224,71,.9)}
.ks-weapon-range{position:absolute;bottom:5%;left:50%;transform:translateX(-50%);z-index:3;pointer-events:none;white-space:nowrap;padding:1px 7px;border-radius:999px;background:rgba(11,16,38,.72);border:1.5px solid rgba(255,255,255,.75);color:#fff;font-size:clamp(8px,1.7vh,11px);font-weight:900;letter-spacing:.04em;text-shadow:0 1px 2px rgba(0,0,0,.6)}
.ks-hitmark{position:absolute;left:50%;top:50%;width:34px;height:34px;transform:translate(-50%,-50%);z-index:24;pointer-events:none;animation:ks-hitmark-fade .45s ease-out forwards}
.ks-hitmark i{position:absolute;left:50%;top:50%;width:30px;height:5px;border-radius:3px;background:#fff;box-shadow:0 0 0 1.5px rgba(220,20,50,.9),0 0 10px rgba(255,51,85,.8)}
.ks-hitmark i:first-child{transform:translate(-50%,-50%) rotate(45deg)}
.ks-hitmark i:last-child{transform:translate(-50%,-50%) rotate(-45deg)}
.ks-hitdir{position:absolute;left:50%;top:50%;width:0;height:0;z-index:24;pointer-events:none;animation:ks-hitmark-fade .8s ease-out forwards}
.ks-hitdir i{position:absolute;left:-26px;top:calc(-21vh - 14px);width:52px;height:28px;background:#FF3355;clip-path:polygon(50% 0,100% 100%,50% 68%,0 100%);filter:drop-shadow(0 2px 5px rgba(120,0,25,.75))}
@keyframes ks-hitmark-fade{0%{opacity:1}55%{opacity:1}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.ks-hitmark,.ks-hitdir{animation-duration:.01s}}
/* low quality tier in play: backdrop blur is a full-screen GPU pass per HUD element — off */
.ks-root.ks-playing.ks-lowtier *{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}

/* ===== v39 mobile: 44px targets, landscape=play/room only, fit 568x320..915x412 ===== */
/* forced-landscape rotation: play + room only. Menu/auth/result stay natural
   portrait so name/code/chat input + keyboard work upright; focusing any
   field (room chat) also un-rotates until blur. */
/* poora Kart landscape: menu/result/input bhi rotated, portrait flip band */
/* --- touch targets >=44 on phones/tablets (desktop untouched) --- */
@media (max-width:1024px){
  .ks-root button,.ks-root a,.ks-root input,.ks-root select{min-height:44px}
  .ks-root input,.ks-root select{font-size:16px} /* no iOS focus zoom */
  .ks-sqbtn,.ks-iconbtn,.ks-home-icons10 a,.ks-home-icons10 button,.ks-auth-x,
  .ks-g27-back,.ks-g27-gear,.ks-room29-chatrow button{width:44px;height:44px;min-width:44px;flex:none}
  .ks-play-seg10{min-width:44px}
  .ks-diff{min-width:44px}
  .ks-skin{width:44px;height:44px}
  .ks-steer-btn{min-width:56px;min-height:56px}
  .ks-pedal{min-width:56px;min-height:52px}
  .ks-weapon-btn{min-width:64px;min-height:64px}
  .ks-g27-arrow{width:48px;height:48px;min-width:48px}
  .ks-g27-card{min-height:56px}
  .ks-room29-len{min-height:44px!important;padding:8px 18px!important}
  .ks-leave{min-height:44px;padding:10px 12px}
  input[type="range"]{min-height:44px}
}
/* --- short landscape phones: 568x320 up to 915x412, nothing cut --- */
@media (max-height:520px) and (max-width:1024px), (orientation:portrait) and (max-width:920px){
  /* menu */
  .ks-economy{top:6px;left:8px;gap:5px;transform:none;max-width:72vw}
  .ks-economy>span,.ks-eco-shop{font-size:11.5px;padding:4px 8px;min-height:44px}
  .ks-logo22{top:54px;width:min(31vw,300px)}
  .ks-hero22{bottom:118px;width:min(19vw,180px)}
  .ks-home-left{top:58px;left:8px;width:min(24vw,196px);padding:7px;gap:6px}
  .ks-name10{min-height:44px}
  .ks-customize10,.ks-signout10{min-height:44px;font-size:15px;padding:6px}
  .ks-account10,.ks-status{font-size:11px}
  .ks-news10{top:auto;bottom:8px;left:8px;width:min(24vw,196px);padding:20px 7px 7px;gap:5px}
  .ks-news-row{font-size:10.5px;padding:4px 7px}
  .ks-news10 .ks-news-row:last-child{display:none}
  button.ks-news-row{min-height:44px}
  .ks-right10{top:58px;right:8px;gap:4px}
  .ks-right10 span{min-width:158px;min-height:36px;font-size:12px;padding:3px 24px 3px 5px}
  .ks-pill-ico{width:30px;height:30px;margin-left:-22px}
  .ks-pill-ico svg{width:20px;height:20px}
  .ks-bottom10{bottom:8px;left:50%;width:min(40vw,380px);gap:6px}
  .ks-play10{font-size:clamp(26px,7.5vh,38px);padding:5px 10px;min-height:52px}
  .ks-bottom10 .ks-joinrow{width:100%}
  .ks-bottom10 .ks-online,.ks-bottom10 .ks-join,.ks-map30{min-height:44px;font-size:15px;padding:6px}
  .ks-home-icons10{bottom:8px;right:8px;gap:6px}
  .ks-brand10{display:none}
  .ks-version10{display:none}
  /* auth */
  .ks-auth-modal{width:min(94vw,420px);max-height:96dvh;overflow-y:auto;gap:7px;padding:12px 16px}
  .ks-auth-btn,.ks-auth-email-btn{min-height:48px}
  /* game HUD */
  .ks-hud-top{padding:calc(6px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right)) 0 calc(8px + env(safe-area-inset-left))}
  .ks-hud-left{width:auto}
  .ks-pos-pill{font-size:16px;padding:3px 10px}
  .ks-board{min-width:106px;padding:4px 6px}
  .ks-board-row{font-size:10.5px;padding:1px 4px;line-height:1.25}
  .ks-board-name{max-width:56px}
  .ks-health-pill{padding:3px 10px;font-size:13px}
  .ks-health-pill .ks-hpbar{width:min(13vw,110px);height:16px}
  .ks-health-pill>svg:first-child{width:26px;height:26px;left:-9px}
  .ks-timer{font-size:15px;padding:3px 11px}
  .ks-clock{width:28px;height:28px;margin:-6px 2px -6px -10px}
  .ks-hud-icons{gap:5px}
  .ks-fps{font-size:11px}
  .ks-weapon-btn{top:64px;right:calc(10px + env(safe-area-inset-right));width:68px;height:68px}
  .ks-steer-btn{bottom:27%;width:min(15vw,120px);height:min(19vh,76px)}
  .ks-pedal{bottom:calc(8px + env(safe-area-inset-bottom));width:min(14vw,110px);height:min(16vh,62px)}
  .ks-pedal-r{width:min(17vw,130px);height:min(18vh,70px)}
  .ks-count{top:16%;font-size:clamp(52px,17vh,84px)}
  .ks-banner{top:15%;font-size:clamp(24px,8vh,40px)}
  .ks-objective{top:auto;bottom:calc(84px + env(safe-area-inset-bottom));max-width:min(52vw,420px);padding:7px 12px;gap:2px 8px}
  .ks-objective b{font-size:16px}
  .ks-objective span{font-size:12px}
  .ks-objective small{font-size:10px}
  .ks-coach{bottom:calc(76px + env(safe-area-inset-bottom));max-width:56vw;white-space:normal;text-align:center;padding:6px 12px}
  .ks-feed{top:calc(58px + env(safe-area-inset-top))}
  .ks-toast{top:58px;max-width:92vw;white-space:normal;text-align:center}
  /* room: whole card fits, no scroll-cut */
  .ks-room29{padding:8px}
  .ks-room29-card{width:min(98vw,920px);max-height:calc(100dvh - 16px);overflow-y:auto;padding:10px 14px}
  .ks-room29-title{font-size:23px}
  .ks-room29-sub{display:none}
  .ks-room29-eyebrow{font-size:9px}
  .ks-room29-code{padding:4px 12px;min-height:44px}
  .ks-room29-code b{font-size:19px}
  .ks-room29-code small{display:none}
  .ks-room29-grid{margin-top:6px;gap:12px}
  .ks-room29-sec{margin-bottom:5px;font-size:13px}
  .ks-room29-slots{display:grid;grid-template-columns:1fr 1fr;gap:5px}
  .ks-room29-slot{padding:4px 8px;min-height:44px}
  .ks-room29-avatar{width:28px;height:28px;font-size:14px}
  .ks-room29-pname b{font-size:12.5px}
  .ks-room29-pname small{font-size:8.5px}
  .ks-room29-status{margin-top:5px;font-size:12px}
  .ks-room29-lenrow{margin-top:7px!important;gap:6px!important}
  .ks-room29-start{margin-top:7px;font-size:19px;padding:6px;min-height:48px}
  .ks-room29-waiting{margin-top:7px;min-height:44px;display:flex;align-items:center;justify-content:center}
  .ks-room29-chat{padding:9px}
  .ks-room29-messages{min-height:44px;max-height:76px}
  .ks-room29-chatrow input{min-height:44px;padding:8px 10px}
  .ks-room29-leave{margin-top:6px;min-height:44px}
  /* garage */
  .ks-garage27{overflow-y:auto}
  .ks-g27-tabs button{min-height:44px}
  .ks-g27-bottom{flex-wrap:nowrap;min-width:0}
  .ks-g27-cards{min-width:0;overflow-x:auto}
  .ks-g27-select{flex:none;width:auto;min-width:132px;min-height:52px}
  /* settings / pause */
  .ks-settings29{max-height:96dvh;overflow-y:auto;padding:11px 15px}
  .ks-settings29-row{padding:5px 10px}
  .ks-settings29-label small{display:none}
  .ks-settings29-diff .ks-diff{min-height:44px;padding:6px 9px}
  .ks-panel{max-height:96dvh;overflow-y:auto;padding:14px;gap:9px}
  /* result: actions always on screen */
  .ks-result29-wrap{padding:8px;overflow:hidden}
  .ks-result29{width:min(97vw,860px);max-height:calc(100dvh - 16px);overflow:hidden;padding:26px 16px 10px;border-radius:20px}
  .ks-result29-trophy{width:46px;height:46px;transform:translate(-50%,-26%)}
  .ks-result29-eyebrow{display:none}
  .ks-result29-title{font-size:clamp(26px,8vh,38px);line-height:1}
  .ks-result29-pos{margin-top:3px;padding:2px 12px;font-size:12px}
  .ks-result29-podium{margin-top:6px;gap:8px}
  .ks-result29-pod{padding:5px}
  .ks-result29-first{padding-top:7px}
  .ks-result31-kart{max-height:36px}
  .ks-result29-first .ks-result31-kart{max-height:44px}
  .ks-result29-avatar{width:26px;height:26px;font-size:13px;border-width:2.5px}
  .ks-result29-first .ks-result29-avatar{width:32px;height:32px}
  .ks-result29-pod b{font-size:12.5px}
  .ks-result29-pod small{font-size:10px}
  .ks-result29-stats{display:flex;margin-top:6px;gap:6px}
  .ks-result29-stats span{flex:1;min-width:0}
  .ks-result29-stats span{padding:3px 2px;flex-direction:row;justify-content:center;gap:5px}
  .ks-result29-stats b{font-size:15px}
  .ks-result29-stats small{font-size:8px}
  .ks-result29-missions{display:none!important}
  .ks-result29-rankedby{display:none}
  .ks-result29-list{display:none}
  .ks-result29-actions{margin-top:7px;gap:8px;flex-wrap:nowrap}
  .ks-result29-again{font-size:17px;padding:6px 20px;min-height:48px}
  .ks-result29-menu{font-size:15px;padding:6px 18px;min-height:48px}
}
/* smallest landscape (568x320 class): tighter menu columns */
@media (max-height:360px) and (max-width:1024px), (orientation:portrait) and (max-width:420px){
  .ks-logo22{top:52px;width:min(29vw,190px)}
  .ks-hero22{bottom:112px;width:min(18vw,118px)}
  .ks-home-left{top:56px;width:136px}
  .ks-customize10{font-size:14px}
  .ks-signout10{font-size:13px}
  .ks-news10{display:none}
  .ks-right10{top:56px}
  .ks-right10 span{min-width:140px;min-height:32px;font-size:11px}
  .ks-pill-ico{width:26px;height:26px;margin-left:-19px}
  .ks-home-icons10{right:auto;left:8px}
  .ks-bottom10{width:min(46vw,300px)}
  .ks-economy>span:nth-child(2){display:none} /* season pill: room for logo */
  .ks-room29-messages{max-height:52px}
  .ks-room29-card{padding:8px 12px}
  .ks-room29-eyebrow{display:none}
  .ks-room29-title{font-size:20px}
  .ks-room29-slot{min-height:38px;padding:3px 7px;gap:6px}
  .ks-room29-avatar{width:22px;height:22px;font-size:12px;border-width:2px}
  .ks-room29-pname b{font-size:11.5px;white-space:nowrap}
  .ks-room29-pname small{display:none}
  .ks-room29-ready{font-size:9px;padding:2px 6px}
  .ks-room29-sec{font-size:12px;margin-bottom:4px}
  .ks-room29-status{display:none}
  .ks-room29-slots{gap:4px}
  .ks-room29-start{margin-top:5px}
  .ks-room29{padding:6px}
  .ks-room29-lenrow{flex-wrap:nowrap!important;margin-top:6px!important}
  .ks-room29-lenrow>span:last-child{display:none}
  .ks-room29-lenrow>span:first-child{font-size:11px!important;white-space:nowrap;color:#BAE6FD!important}
  .ks-room29-grid{grid-template-columns:1.12fr .88fr;gap:10px}
  .ks-room29-chat{padding:8px}
  .ks-room29-chatrow input{flex:1;min-width:0}
  .ks-netwarn{top:52px!important;font-size:11px!important;padding:4px 10px!important;max-width:64vw!important;white-space:normal!important;text-align:center}
  .ks-result29-pod small{display:none}
}
/* portrait menu/auth/result (un-rotated): stacked, input-first */
@media (orientation:portrait) and (max-width:920px){
  .ks-scr-menu .ks-economy{top:8px;left:8px;right:8px;flex-wrap:wrap;transform:none;max-width:none}
  .ks-scr-menu .ks-logo22{top:104px;width:min(72vw,300px)}
  .ks-scr-menu .ks-hero22{bottom:auto;top:232px;left:auto;right:4px;transform:none;width:min(38vw,140px)}
  .ks-scr-menu .ks-home-left{top:auto;bottom:150px;left:12px;width:min(62vw,250px);padding:9px;gap:7px}
  .ks-scr-menu .ks-news10,.ks-scr-menu .ks-right10{display:none}
  .ks-scr-menu .ks-bottom10{bottom:64px;left:50%;width:min(92vw,360px)}
  .ks-scr-menu .ks-play10{min-height:56px;font-size:32px}
  .ks-scr-menu .ks-home-icons10{bottom:10px;right:10px}
  .ks-scr-menu .ks-version10{display:none}
  .ks-auth-modal{width:min(94vw,420px);max-height:92dvh;overflow-y:auto}
  .ks-auth-btn,.ks-auth-email-btn{min-height:52px}
  .ks-garage27,.ks-settings29{max-height:96dvh;overflow-y:auto}
  .ks-result29{width:min(96vw,520px);max-height:96dvh;overflow-y:auto;padding:34px 16px 12px}
  .ks-result29-actions{position:sticky;bottom:0;background:inherit;padding-top:8px;flex-wrap:wrap}
  .ks-result29-actions .ks-result29-again,.ks-result29-actions .ks-result29-menu{min-height:48px}
  .ks-scr-room .ks-room29-card{width:min(98dvh,920px);max-height:calc(100dvw - 12px);overflow-y:auto}
  .ks-scr-room .ks-room29{padding:6px}
  .ks-scr-play .ks-objective{max-width:min(52dvh,420px)}
  .ks-scr-play .ks-coach{max-width:56dvh}
  .ks-scr-play .ks-steer-btn{width:min(15dvh,120px);height:min(19dvw,76px)}
  .ks-scr-play .ks-pedal{width:min(14dvh,110px);height:min(16dvw,62px)}
  .ks-scr-play .ks-pedal-r{width:min(17dvh,130px);height:min(18dvw,70px)}
  .ks-scr-play .ks-health-pill .ks-hpbar{width:min(13dvh,110px)}
  .ks-scr-room .ks-room29-slot{min-height:34px}
  .ks-scr-room .ks-room29-start{min-height:44px;font-size:17px}
  .ks-root:has(input:focus) .ks-room29-card{width:min(96vw,520px);max-height:96dvh}
  .ks-root:has(input:focus) .ks-room29-grid{grid-template-columns:1fr}
  .ks-room29-slots{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  .ks-room29-slot{min-height:44px}
}
/* level5 integration polish: pedal dots inside pedal, result trophy not clipped by card */
.ks-pedal{overflow:hidden}
.ks-pedal span{max-width:80%;max-height:72%}
.ks-pedal i{max-width:100%;max-height:100%}
.ks-result29-trophy{transform:translate(-50%,-8%)}
.ks-result29-eyebrow{margin-top:30px}
.ks-pedal span{width:72%!important;max-width:72%;gap:9px 11px;grid-template-columns:repeat(4,minmax(0,1fr));justify-items:center}
.ks-pedal i{width:14px;height:14px}

/* ===== reviewer fix: mobile/engagement (568, portrait, safe-area, scroll) ===== */
/* touch-action: play/room stay locked for controls; menu/result + every
   scrollable card can actually scroll by touch (root was touch-action:none) */
.ks-root.ks-scr-menu,.ks-root.ks-scr-over{touch-action:pan-y}
.ks-root.ks-scr-play,.ks-root.ks-scr-room{touch-action:none}
.ks-garage27,.ks-room29-card,.ks-result29,.ks-settings29,.ks-auth-modal,.ks-panel,.ks-room29-messages{touch-action:pan-y;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.ks-g27-cards{touch-action:pan-x pan-y;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}
.ks-root.ks-scr-menu button,.ks-root.ks-scr-over button,.ks-garage27 button,.ks-room29 button{touch-action:manipulation}
.ks-steer-btn,.ks-pedal,.ks-weapon-btn{touch-action:none}
.ks-root input,.ks-root select,.ks-root textarea{touch-action:auto}
/* wired pills are real buttons now: keep the pill look */
.ks-economy>button{display:flex;align-items:center;gap:5px;background:linear-gradient(180deg,#EAF7FF,#9AD6FA 52%,#5FB2EE);border:2.5px solid #fff;border-radius:12px;padding:5px 11px;font:inherit;font-size:14px;font-weight:900;color:#0B2A5B;cursor:pointer;box-shadow:0 3px 0 rgba(13,60,110,.55),inset 0 2px 0 rgba(255,255,255,.95)}
.ks-economy>button.ks-eco-season{flex-direction:column;line-height:1.05;font-size:9px;letter-spacing:.04em}
.ks-economy>button.ks-eco-season b{font-size:11px}
button.ks-news-row{width:100%;text-align:left;border:none;cursor:pointer;font-family:inherit;display:flex;align-items:center;gap:6px}
.ks-news-tabs button{position:relative;background:#14508F;color:#fff;border:2.5px solid #fff;border-bottom:none;border-radius:10px 10px 0 0;padding:5px 13px;display:flex;cursor:pointer;min-height:44px;align-items:center}
.ks-news-tabs button.on{background:#1D7FE0}
.ks-right10 button{position:relative;display:flex;align-items:center;gap:8px;min-width:178px;min-height:44px;padding:4px 28px 4px 26px;font:inherit;font-size:14.5px;font-weight:900;color:#0B2A5B;text-align:left;background:linear-gradient(180deg,#BFE6FF,#7CC4F5);border:2.5px solid #fff;border-radius:13px;box-shadow:0 3px 0 rgba(13,60,110,.55);cursor:pointer;overflow:visible}
.ks-right10 button>i{position:absolute;right:-4px;top:50%;transform:translateY(-50%);width:19px;height:19px;border-radius:50%;background:#F97316;color:#fff;font-size:10px;font-style:italic;display:flex;align-items:center;justify-content:center}
button.ks-g27-pill{font-family:inherit;cursor:pointer;min-height:44px}
/* safe-area: menu chrome never sits under a notch / home indicator */
.ks-economy{top:calc(6px + env(safe-area-inset-top));left:calc(8px + env(safe-area-inset-left))}
.ks-home-left{left:calc(8px + env(safe-area-inset-left))}
.ks-news10{left:calc(8px + env(safe-area-inset-left))}
.ks-right10{right:calc(8px + env(safe-area-inset-right))}
.ks-home-icons10{right:calc(8px + env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom))}
.ks-bottom10{bottom:calc(8px + env(safe-area-inset-bottom))}
.ks-garage27{padding-left:calc(14px + env(safe-area-inset-left));padding-right:calc(14px + env(safe-area-inset-right))}
.ks-room29,.ks-result29-wrap{padding:calc(8px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) calc(8px + env(safe-area-inset-left))}
/* daily: compact button only where news/right column is hidden (small/portrait) */
.ks-daily-compact{display:none;width:100%;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:6px 10px;border:3px solid #fff;border-radius:999px;background:linear-gradient(180deg,#FB923C,#EA580C);color:#fff;font:inherit;font-size:14px;font-weight:900;cursor:pointer;box-shadow:0 5px 0 rgba(124,45,18,.85);text-shadow:0 1px 0 rgba(124,45,18,.7)}
/* weapon: name chip OUTSIDE the clipped circle, clear of HUD icons/FPS */
.ks-weapon-wrap{position:absolute;top:calc(76px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right));z-index:16;display:flex;flex-direction:column;align-items:center;gap:3px;width:104px}
.ks-weapon-wrap .ks-weapon-btn{position:relative;top:auto;right:auto;bottom:auto;width:92px;height:92px;flex:none}
.ks-reserve-btn{align-self:flex-end;display:flex;align-items:center;gap:6px;width:max-content;max-width:none;flex:none;padding:4px 10px 4px 5px;border-radius:999px;background:rgba(11,16,38,.92);border:2.5px solid #F5B921;color:#fff;cursor:pointer;touch-action:none;box-shadow:0 3px 0 rgba(4,32,96,.65);font-family:inherit}
.ks-reserve-btn:active{transform:scale(.94)}
.ks-reserve-btn img{width:34px;height:34px;object-fit:contain;pointer-events:none}
.ks-reserve-btn span{display:flex;flex-direction:column;align-items:flex-start;line-height:1.05;pointer-events:none}
.ks-reserve-btn b{font-size:9px;letter-spacing:.14em;color:#F5B921}
.ks-reserve-btn small{font-size:10.5px;font-weight:900;white-space:nowrap}
.ks-weapon-name{max-width:104px;padding:2px 9px;border-radius:999px;background:rgba(11,16,38,.88);border:2px solid rgba(255,255,255,.85);color:#fff;font-size:11.5px;font-weight:900;line-height:1.15;text-align:center;pointer-events:none;box-shadow:0 3px 0 rgba(4,32,96,.6)}
.ks-weapon-btn .ks-weapon-range{display:none} /* range text clipped inside circle; name chip carries identity */
/* mission chips in play */
.ks-mission-chips{position:absolute;bottom:calc(9% + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:6px;z-index:18;pointer-events:none;max-width:min(96vw,620px)}
/* result missions: visible on mobile (was display:none), compact + scrollable card */
.ks-result29{overflow-y:auto}
.ks-result29-missions{display:flex!important}
.ks-result29-actions{position:sticky;bottom:0;padding-top:8px;background:linear-gradient(180deg,transparent,rgba(7,28,63,.97) 32%)}
@media (max-height:520px) and (max-width:1024px){
  .ks-weapon-wrap{top:calc(72px + env(safe-area-inset-top));width:92px}
  .ks-weapon-wrap .ks-weapon-btn{width:68px;height:68px;min-width:68px;min-height:68px}
  .ks-weapon-name{max-width:92px;font-size:10.5px}
  .ks-mission-chips{bottom:calc(6px + env(safe-area-inset-bottom));max-width:min(52vw,460px)}
  .ks-mission-chips span{font-size:10px!important;padding:2px 7px!important}
  .ks-result29-missions{flex-direction:row!important;flex-wrap:wrap;justify-content:center;gap:4px 12px!important;font-size:11px!important;margin:4px 0 2px!important}
  .ks-result29-missions>span{white-space:nowrap}
  .ks-right10 button{min-width:158px;min-height:44px;font-size:12px;padding:3px 24px 3px 5px}
  .ks-economy>button{font-size:11.5px;padding:4px 8px;min-height:44px}
}
/* smallest landscape 568x320: no menu/garage/room overlap, daily visible */
@media (max-height:360px) and (max-width:1024px){
  .ks-daily-compact{display:flex}
  .ks-economy{max-width:calc(100vw - 16px - env(safe-area-inset-left) - env(safe-area-inset-right))}
  .ks-logo22{top:calc(52px + env(safe-area-inset-top));width:min(29vw,165px)}
  .ks-hero22{bottom:calc(166px + env(safe-area-inset-bottom));width:min(14vw,80px)}
  .ks-home-left{top:calc(56px + env(safe-area-inset-top));width:136px}
  .ks-right10{top:calc(56px + env(safe-area-inset-top));gap:4px}
  .ks-right10 button{min-width:140px;min-height:44px;font-size:11px}
  .ks-right10 .ks-pill-secondary{display:none} /* wired on larger screens; 6x44 cannot fit 320px */
  .ks-bottom10{width:min(46vw,262px);gap:5px}
  .ks-play10{min-height:48px}
  .ks-home-icons10{left:calc(8px + env(safe-area-inset-left));right:auto}
  /* garage: tabs become a scrollable row, stats compact, nothing stacked over */
  .ks-garage27{gap:4px;overflow-y:auto}
  .ks-g27-top{gap:6px}
  .ks-g27-logo{height:38px}
  .ks-g27-pill{font-size:13px;padding:3px 10px}
  .ks-g27-banner{font-size:20px;padding:0 18px;margin-top:0}
  .ks-g28-flag{width:34px;height:22px}
  .ks-g27-main{flex-direction:column;align-items:stretch;gap:4px;flex:none}
  .ks-g27-tabs{flex-direction:row;width:auto;overflow-x:auto;gap:6px;padding-bottom:2px}
  .ks-g27-tabs button{flex:none;min-height:44px;font-size:13px;padding:5px 12px}
  .ks-g27-stage{min-height:0}
  .ks-g27-kart{width:min(30vw,150px);max-height:24vh}
  .ks-g27-platform{width:min(32vw,160px);height:28px;margin-top:-16px}
  .ks-g27-name{font-size:13px;margin-top:2px}
  .ks-g27-stats{display:none}
  .ks-g27-bottom{gap:8px}
  .ks-g27-cards{grid-template-columns:repeat(6,minmax(64px,1fr))}
  .ks-g27-card{min-height:52px}
  .ks-g27-card img{height:30px}
  .ks-g27-select{min-width:112px;min-height:52px;font-size:20px}
  /* room: head wraps, length row fits, card scrolls by touch */
  .ks-room29-head{flex-wrap:wrap;gap:6px}
  .ks-room29-code{min-height:44px}
  .ks-room29-grid{grid-template-columns:1.05fr .95fr;gap:8px}
  .ks-room29-lenrow{flex-wrap:wrap!important}
  .ks-room29-messages{min-height:36px;max-height:48px}
  .ks-result29{padding:22px 14px 8px}
  .ks-result29-trophy{display:none}
  .ks-result31-kart{max-height:28px}
  .ks-result29-first .ks-result31-kart{max-height:34px}
}
/* portrait menu/result: stacked with daily + missions, no overlap */
@media (orientation:portrait) and (max-width:920px){
  .ks-daily-compact{display:flex}
  .ks-scr-menu .ks-economy{top:calc(8px + env(safe-area-inset-top));left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right))}
  .ks-scr-menu .ks-logo22{top:calc(108px + env(safe-area-inset-top));width:min(72vw,300px)}
  .ks-scr-menu .ks-hero22{top:calc(216px + env(safe-area-inset-top));right:calc(4px + env(safe-area-inset-right));width:min(34vw,128px)}
  .ks-scr-menu .ks-home-left{bottom:calc(238px + env(safe-area-inset-bottom));left:calc(12px + env(safe-area-inset-left));width:min(62vw,250px)}
  .ks-scr-menu .ks-bottom10{bottom:calc(62px + env(safe-area-inset-bottom));width:min(92vw,360px);gap:6px}
  .ks-scr-menu .ks-home-icons10{bottom:calc(10px + env(safe-area-inset-bottom));right:calc(10px + env(safe-area-inset-right))}
  .ks-weapon-wrap{top:calc(72px + env(safe-area-inset-top));width:92px}
  .ks-weapon-wrap .ks-weapon-btn{width:68px;height:68px;min-width:68px;min-height:68px}
  .ks-result29{overflow-y:auto;max-height:calc(100dvh - 16px - env(safe-area-inset-top) - env(safe-area-inset-bottom))}
  .ks-result29-missions{display:flex!important;flex-direction:column!important;font-size:12.5px!important}
  .ks-result29-list{display:block}
  .ks-result29-actions{flex-wrap:wrap}
  .ks-result29-again,.ks-result29-menu{flex:1 1 140px}
  .ks-garage27{overflow-y:auto}
  .ks-g27-main{flex-wrap:wrap}
  .ks-g27-stats{width:100%}
  .ks-g27-cards{overflow-x:auto}
}

/* reviewer fix round2: 568 result/room/garage fit + portrait result stats */
@media (max-height:360px) and (max-width:1024px){
  .ks-hero22{display:none}
  .ks-economy>button.ks-eco-season{display:none}
  .ks-g27-logo{height:34px}
  .ks-g27-banner{font-size:18px}
  .ks-g27-kart{max-height:20vh}
  .ks-g27-card{min-height:48px}
  .ks-g27-card img{height:26px}
  .ks-room29-messages{display:none}
  .ks-room29-slot{min-height:34px}
  .ks-room29-sec{margin-bottom:2px}
  .ks-room29-grid{margin-top:2px}
  .ks-netwarn{top:auto!important;bottom:calc(4px + env(safe-area-inset-bottom));left:auto!important;right:calc(8px + env(safe-area-inset-right));transform:none!important;font-size:10px!important;padding:2px 8px!important;max-width:52vw!important}
  .ks-result29{padding:16px 12px 6px}
  .ks-result29-title{font-size:24px}
  .ks-result29-pos{margin-top:2px;font-size:11px;padding:1px 10px}
  .ks-result29-podium{margin-top:4px}
  .ks-result29-pod{padding:3px}
  .ks-result31-kart{max-height:22px}
  .ks-result29-first .ks-result31-kart{max-height:26px}
  .ks-result29-avatar{width:22px;height:22px}
  .ks-result29-first .ks-result29-avatar{width:26px;height:26px}
  .ks-result29-stats{margin-top:4px}
  .ks-result29-stats span{padding:2px 1px}
  .ks-result29-stats small{display:none}
  .ks-result29-missions{flex-wrap:nowrap!important;overflow-x:auto;justify-content:flex-start;font-size:10px!important;gap:3px 10px!important;padding-bottom:2px}
  .ks-result29-actions{margin-top:4px;padding-top:4px}
  .ks-result29-actions .ks-result29-again,.ks-result29-actions .ks-result29-menu{min-height:44px;font-size:14px;padding:5px 14px}
}
@media (orientation:portrait) and (max-width:920px){
  .ks-result29-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
  .ks-result29-stats span{flex-direction:column;padding:6px 2px;gap:2px}
  .ks-result29-stats small{display:block}
  .ks-result29-missions{margin:8px 0 4px!important}
}
/* final blockers: desktop (fine pointer) par touch pedals chhupao — keyboard hai */
@media (pointer:fine){
  .ks-pedal{display:none!important}
}
/* final blockers: desktop result list kabhi cut na ho — card scroll, list 2-col */
@media (min-width:1025px){
  .ks-result29{width:min(94vw,980px);max-height:calc(100dvh - 24px);overflow-y:auto;padding:16px 26px 12px}
  .ks-result29-eyebrow{margin-top:36px}
  .ks-result29-title{font-size:42px}
  .ks-result29-podium{margin-top:9px}
  .ks-result29-pod{padding:7px 8px 6px}
  .ks-result29-first{padding-top:9px}
  .ks-result31-kart{max-height:46px}
  .ks-result29-first .ks-result31-kart{max-height:54px}
  .ks-result29-avatar{width:38px;height:38px;font-size:17px}
  .ks-result29-first .ks-result29-avatar{width:44px;height:44px}
  .ks-result29-stats{margin-top:9px}
  .ks-result29-stats span{padding:5px}
  .ks-result29-stats b{font-size:19px}
  .ks-result29-missions{margin:4px 0 2px!important}
  .ks-result29-rankedby{margin-top:5px!important}
  .ks-result29-list{display:grid!important;grid-template-columns:1fr 1fr;gap:6px;margin-top:7px}
  .ks-result29-list .ks-result-row{padding:5px 12px}
  .ks-result29-actions{position:sticky;bottom:0;margin-top:10px}
}


/* ===== v39 premium showcase: dark glass, white text, smooth motion ===== */
.ks-menu{background:linear-gradient(180deg,rgba(5,8,28,.42),transparent 30%,transparent 62%,rgba(5,8,28,.55))}
.ks-economy>button,.ks-right10 button,.ks-news10,.ks-namebox,.ks-customize10,.ks-signin10,.ks-signout10{
  background:linear-gradient(160deg,rgba(24,32,72,.88),rgba(10,14,40,.82))!important;color:#fff!important;
  border:1.5px solid rgba(160,200,255,.45)!important;box-shadow:0 8px 22px rgba(2,6,24,.5),inset 0 1px 0 rgba(255,255,255,.22)!important;
  backdrop-filter:blur(8px);transition:transform .16s ease,border-color .16s ease,box-shadow .16s ease}
.ks-economy>button:hover,.ks-right10 button:hover,.ks-customize10:hover{transform:translateY(-2px);border-color:rgba(163,230,53,.8)!important}
.ks-economy>button:active,.ks-right10 button:active,.ks-customize10:active{transform:translateY(1px) scale(.98)}
.ks-name10{background:transparent!important;color:#fff!important}
.ks-name10::placeholder{color:rgba(255,255,255,.65)}
.ks-news-row{color:#fff!important;background:rgba(255,255,255,.09)!important;border:1px solid rgba(160,200,255,.3)!important}
.ks-status,.ks-account10{color:#E0F2FE!important;text-shadow:0 2px 8px rgba(0,0,0,.7)}
.ks-showcase-plate{position:absolute;left:50%;bottom:23.5%;transform:translateX(-50%) skewX(-10deg);z-index:9;pointer-events:none;
  display:flex;align-items:center;gap:10px;padding:8px 26px;color:#fff;background:linear-gradient(160deg,rgba(16,22,56,.92),rgba(8,10,32,.88));
  border:2px solid #F5B921;border-radius:14px;box-shadow:0 12px 30px rgba(2,6,24,.65),0 0 24px rgba(124,58,237,.35);
  font-family:'Lilita One',sans-serif;letter-spacing:.06em;animation:ksPlateIn .5s ease both}
.ks-showcase-plate b{font-size:clamp(19px,4.4vh,28px)}
.ks-showcase-plate span{font-size:clamp(12px,2.6vh,16px);font-weight:900;letter-spacing:.14em}
@keyframes ksPlateIn{from{opacity:0;transform:translateX(-50%) translateY(14px) skewX(-10deg)}to{opacity:1;transform:translateX(-50%) skewX(-10deg)}}
.ks-play10{background:linear-gradient(180deg,#C6F542,#65D60F 55%,#3F9E06)!important;color:#fff!important;
  border:2.5px solid rgba(255,255,255,.85)!important;border-radius:20px!important;
  box-shadow:0 10px 0 #256B04,0 20px 38px rgba(101,214,15,.4),inset 0 2px 0 rgba(255,255,255,.6)!important;
  text-shadow:0 3px 0 rgba(37,107,4,.55);transition:transform .14s ease,box-shadow .14s ease;animation:ksPlayPulse 2.2s ease-in-out infinite}
.ks-play10:hover{transform:translateY(-2px) scale(1.02)}
.ks-play10:active{transform:translateY(5px);box-shadow:0 4px 0 #256B04,0 10px 22px rgba(101,214,15,.35)!important;animation:none}
@keyframes ksPlayPulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.13)}}
.ks-joinrow button,.ks-daily-compact{background:linear-gradient(160deg,rgba(24,32,72,.9),rgba(10,14,40,.85))!important;color:#fff!important;
  border:1.5px solid rgba(160,200,255,.5)!important;box-shadow:0 8px 20px rgba(2,6,24,.5)!important;backdrop-filter:blur(8px);
  transition:transform .15s ease,border-color .15s ease}
.ks-joinrow button:hover,.ks-daily-compact:hover{transform:translateY(-2px);border-color:rgba(56,232,255,.85)!important}
.ks-home-icons10 a,.ks-home-icons10 button{color:#fff!important;background:rgba(16,22,56,.8)!important;border:1.5px solid rgba(160,200,255,.45)!important;backdrop-filter:blur(8px)}
.ks-brand10,.ks-version10{color:#fff!important;text-shadow:0 2px 10px rgba(0,0,0,.8)}
/* garage: translucent so the rotating 3D racer is the stage */
.ks-garage27{background:linear-gradient(180deg,rgba(5,8,28,.55),rgba(10,12,44,.28) 34%,rgba(5,8,28,.72))!important;color:#fff}
.ks-g27-banner{color:#fff!important;text-shadow:0 4px 18px rgba(56,232,255,.55),0 3px 0 rgba(4,32,96,.8)}
.ks-g27-back,.ks-g27-pill,.ks-g27-gear,.ks-g27-arrow{background:linear-gradient(160deg,rgba(24,32,72,.92),rgba(10,14,40,.88))!important;color:#fff!important;
  border:1.5px solid rgba(160,200,255,.5)!important;box-shadow:0 8px 20px rgba(2,6,24,.5)!important;backdrop-filter:blur(8px);
  transition:transform .15s ease,border-color .15s ease}
.ks-g27-arrow:hover{transform:scale(1.1);border-color:rgba(163,230,53,.85)!important}
.ks-g27-tabs button{background:rgba(16,22,56,.85)!important;color:#DCEEFF!important;border:1.5px solid rgba(160,200,255,.4)!important;
  backdrop-filter:blur(8px);transition:transform .15s ease,background .15s ease}
.ks-g27-tabs button.ks-g27-tab-on{background:linear-gradient(160deg,#7C3AED,#4C1D95)!important;color:#fff!important;border-color:rgba(255,255,255,.75)!important;transform:translateX(4px)}
.ks-g27-stage-spacer{height:min(38vh,340px)}
.ks-char-plate{display:flex!important;align-items:center;justify-content:center;gap:10px;transform:skewX(-10deg);
  background:linear-gradient(160deg,rgba(16,22,56,.94),rgba(8,10,32,.9))!important;color:#fff!important;
  border:2px solid #F5B921;border-radius:14px;padding:7px 24px;box-shadow:0 12px 30px rgba(2,6,24,.65)}
.ks-char-plate b{font-family:'Lilita One',sans-serif;font-size:clamp(19px,4.4vh,27px);letter-spacing:.06em}
.ks-char-plate span{font-size:clamp(11px,2.5vh,15px);font-weight:900;letter-spacing:.14em}
.ks-g27-choose{margin-top:7px;text-align:center;color:#fff;font-weight:900;font-size:12px;letter-spacing:.22em;text-shadow:0 2px 10px rgba(0,0,0,.85)}
.ks-g27-stats{background:linear-gradient(160deg,rgba(24,32,72,.88),rgba(10,14,40,.84))!important;color:#fff!important;
  border:1.5px solid rgba(160,200,255,.45)!important;border-radius:18px;backdrop-filter:blur(8px)}
.ks-g27-card{background:linear-gradient(160deg,rgba(24,32,72,.9),rgba(10,14,40,.86))!important;color:#fff!important;
  border:1.5px solid rgba(160,200,255,.4)!important;transition:transform .15s ease,border-color .15s ease}
.ks-g27-card:hover{transform:translateY(-3px)}
.ks-g27-card-on{border-color:#A3E635!important;box-shadow:0 0 0 2px rgba(163,230,53,.55),0 12px 26px rgba(2,6,24,.55)!important;transform:translateY(-3px) scale(1.04)}
.ks-char-disc{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;
  border:2.5px solid rgba(255,255,255,.85);box-shadow:0 6px 16px rgba(2,6,24,.5),inset 0 2px 0 rgba(255,255,255,.55);
  font-family:'Lilita One',sans-serif;font-size:19px}
.ks-g27-price{color:#fff!important}
.ks-g27-select{background:linear-gradient(180deg,#C6F542,#65D60F 55%,#3F9E06)!important;color:#fff!important;
  border:2.5px solid rgba(255,255,255,.85)!important;box-shadow:0 8px 0 #256B04,0 18px 34px rgba(101,214,15,.35)!important;
  text-shadow:0 3px 0 rgba(37,107,4,.55);transition:transform .14s ease}
.ks-g27-select:active{transform:translateY(4px)}
/* room: premium dark glass */
.ks-room29{background:linear-gradient(180deg,rgba(5,8,28,.35),rgba(5,8,28,.62))!important}
.ks-room29-card{background:linear-gradient(165deg,rgba(22,30,74,.94),rgba(9,12,38,.94))!important;color:#fff!important;
  border:1.5px solid rgba(160,200,255,.5)!important;box-shadow:0 26px 60px rgba(2,6,24,.7),inset 0 1px 0 rgba(255,255,255,.2)!important;
  backdrop-filter:blur(12px);animation:ksPlateIn2 .45s ease both}
@keyframes ksPlateIn2{from{opacity:0;transform:translateY(16px) scale(.985)}to{opacity:1;transform:none}}
.ks-room29-title,.ks-room29-sec,.ks-room29-pname b{color:#fff!important}
.ks-room29-sub,.ks-room29-pname small{color:#BAE6FD!important}
.ks-room29-slot{background:rgba(255,255,255,.07)!important;border:1.5px solid rgba(160,200,255,.32)!important;color:#fff!important}
.ks-room29-you{border-color:rgba(163,230,53,.85)!important;background:rgba(163,230,53,.13)!important}
.ks-room29-code{background:linear-gradient(160deg,rgba(124,58,237,.9),rgba(76,29,149,.9))!important;color:#fff!important;border:1.5px solid rgba(255,255,255,.6)!important}
.ks-room29-chat{background:rgba(6,10,34,.72)!important;border:1.5px solid rgba(160,200,255,.35)!important}
.ks-room29-len{border-color:rgba(160,200,255,.6)!important}
/* loader: premium dark with neon progress */
.ks-bootload{animation:ksbootgone .4s ease 2.2s forwards}@keyframes ksbootgone{to{opacity:0;visibility:hidden;pointer-events:none}}
.ks-bootload{background:radial-gradient(ellipse at 50% 68%,rgba(124,58,237,.5),transparent 55%),linear-gradient(180deg,#05081C,#0B1233 58%,#160B33)!important}
.ks-bootload-eyebrow{display:block;font-size:13px;font-weight:900;letter-spacing:.34em;color:#7DD3FC;margin-bottom:4px}
.ks-bootload-text{color:#fff}
.ks-bootload-tip{display:block;margin-top:9px;font-family:'Outfit Variable',sans-serif;font-style:normal;font-size:14px;font-weight:700;color:#DCEEFF}
.ks-bootload-bar{border-color:rgba(56,232,255,.9)!important;box-shadow:0 0 22px rgba(56,232,255,.45)}
.ks-bootload-brand{color:#fff}
@media (max-height:520px){.ks-showcase-plate{bottom:21.5%;padding:5px 18px}.ks-g27-stage-spacer{height:min(30vh,240px)}}
/* ===== fix round: mobile HUD/menu/result + honest local profile ===== */
html,body{overscroll-behavior:none}
.ks-root{height:100dvh;max-height:100dvh}
.ks-result29,.ks-room29-card,.ks-garage27,.ks-settings29,.ks-panel,.ks-auth-modal{touch-action:pan-y}
.ks-auth-note{color:#DCEEFF;font-size:13px;font-weight:700;line-height:1.45;text-align:center;margin:2px 0 4px}
.ks-auth-field{display:flex;flex-direction:column;gap:4px;text-align:left;color:#BAE6FD;font-size:12px;font-weight:900}
.ks-auth-field input{min-height:46px;border-radius:12px;border:2px solid rgba(160,200,255,.55);background:rgba(6,10,34,.75);color:#fff;padding:8px 12px;font:inherit;font-size:15px;font-weight:800}
.ks-logo22{height:auto!important;overflow:visible}
.ks-logo22 img{display:block;width:100%;height:auto}
/* killfeed: kabhi screen se bahar clip nahi */
.ks-feed{max-width:min(92vw,560px)}
.ks-feed-row{max-width:100%;white-space:normal;text-align:center;overflow-wrap:anywhere}
/* mission chips: hamesha centre */
.ks-mission-chips{left:50%!important;transform:translateX(-50%)!important;justify-content:center;width:max-content;max-width:min(56vw,540px)}
/* podium discs: perfect circle, ellipse nahi */
.ks-result31-kart{width:36px;height:36px;max-height:none;aspect-ratio:1;flex:none}
.ks-result29-first .ks-result31-kart{width:44px;height:44px;max-height:none}
.ks-result29-avatar{aspect-ratio:1;flex:none}
@media (max-height:520px) and (max-width:1024px){
  /* PLAY / NOVA plate overlap khatam (844x390) */
  .ks-showcase-plate{bottom:33.5%;padding:4px 18px}
  .ks-showcase-plate b{font-size:20px}
  .ks-feed{max-width:54vw}
  /* reserve steer ke upar nahi */
  .ks-weapon-wrap{top:calc(58px + env(safe-area-inset-top));width:96px}
  .ks-weapon-wrap .ks-weapon-btn{width:64px;height:64px;min-width:64px;min-height:64px}
  .ks-weapon-name{font-size:10px;padding:1px 7px}
  .ks-reserve-btn{padding:2px 8px 2px 4px}
  .ks-reserve-btn img{width:22px;height:22px}
  .ks-reserve-btn small{font-size:9.5px}
  .ks-steer-btn{bottom:24%;height:min(17vh,64px)}
  /* result: 6-row leaderboard dikhe, card scroll safety */
  .ks-result29{overflow-y:auto}
  .ks-result29-list{display:grid!important;grid-template-columns:1fr 1fr;gap:4px;margin-top:6px}
  .ks-result29-list .ks-result-row{padding:2px 9px;font-size:11.5px;min-height:0}
  .ks-result29-actions{position:sticky;bottom:0}
}
@media (max-height:360px) and (max-width:1024px){
  /* 568x320: plate PLAY se clear, page scroll nahi */
  .ks-showcase-plate{bottom:41%;padding:3px 14px}
  .ks-showcase-plate b{font-size:17px}
  .ks-showcase-plate span{font-size:11px}
  .ks-scr-menu .ks-daily-compact{display:none!important} /* Free Daily right pill mein hai */
  .ks-bottom10{gap:4px}
  .ks-bottom10 .ks-online,.ks-bottom10 .ks-join,.ks-map30{min-height:38px}
  .ks-result31-kart{width:26px;height:26px}
  .ks-result29-first .ks-result31-kart{width:32px;height:32px}
  .ks-result29-list .ks-result-row{padding:1px 7px;font-size:10.5px}
}
@media (min-width:1025px){
  .ks-result31-kart{width:46px;height:46px}
  .ks-result29-first .ks-result31-kart{width:54px;height:54px}
}
@media (max-height:520px) and (max-width:1024px){
  .ks-news10{display:none!important} /* home-left ke upar intercept karta tha */
  .ks-logo22{top:50px;width:min(27vw,220px)}
}
@media (max-height:360px) and (max-width:1024px){
  .ks-logo22{top:48px;width:128px}
  .ks-showcase-plate{bottom:38%}
  .ks-bottom10{width:min(44vw,250px)}
  .ks-home-icons10{transform:scale(.82);transform-origin:bottom left}
}

@media (max-height:520px) and (max-width:1024px){
  .ks-showcase-plate{bottom:29.5%}
  .ks-logo22{top:46px;width:min(25vw,200px)}
}
@media (max-height:360px) and (max-width:1024px){
  .ks-showcase-plate{bottom:36%}
  .ks-logo22{top:46px;width:122px}
}

/* clean premium UI: kam buttons/text, focus kart + PLAY */
html,body{height:100dvh;overflow:hidden}
.ks-news10,.ks-right10,.ks-version10{display:none!important}
.ks-economy>button:nth-child(-n+3){display:none!important}
.ks-weapon-name{display:none!important}
.ks-mission-chips{opacity:.94}
.ks-board{min-width:0}
.ks-feed-row{font-size:clamp(15px,3.6vh,22px)}

/* ===== clean UI final override (Worker B spec): home ~8 taps, HUD 1 instruction ===== */
.ks-news10,.ks-right10,.ks-version10,.ks-daily-compact,.ks-home-icons10,.ks-eco-shop,
.ks-customize10,.ks-signout10,.ks-account10,.ks-mission-chips{display:none!important}
.ks-economy>button:nth-child(-n+3){display:none!important}
.ks-home-left{top:12px;left:12px;width:auto;padding:0;background:none;border:none;box-shadow:none}
.ks-namebox{border-radius:999px;padding:7px 14px;background:rgba(10,18,44,.72);border:1.5px solid rgba(147,197,253,.5)}
.ks-namebox span{display:none}
.ks-status{max-width:230px}
.ks-joinrow{flex-wrap:nowrap}
.ks-joinrow>*{flex:1;min-width:0;padding-left:6px;padding-right:6px;white-space:nowrap}
.ks-bottom10{width:min(94vw,460px)}
@media (max-height:360px) and (max-width:1024px){ .ks-bottom10{width:min(72vw,400px)} }

.ks-economy{left:auto;right:12px;width:auto;background:none;border:none;box-shadow:none;padding:0}
.ks-eco-pill{background:rgba(10,18,44,.72);border:1.5px solid rgba(147,197,253,.5);border-radius:999px}

.ks-home-left{width:176px}
.ks-namebox{width:100%}
.ks-name10{width:100%;min-width:0}

/* HUD clean final: sirf necessary — missions race mein nahi, reserve chhota */
.ks-mission-chips{display:none!important}
.ks-reserve-btn{transform:scale(.78);transform-origin:right center}
.ks-board{opacity:.92}
.ks-board-row{padding:1px 8px;font-size:12px}
.ks-health-pill{transform:scale(.88);transform-origin:top center}
.ks-timer{transform:scale(.9);transform-origin:top center}
.ks-pos-pill{transform:scale(.92);transform-origin:top left}

/* ===== home clean strict final: no crowd, kart hero, PLAY + Create/Join ===== */
.ks-economy,.ks-news10,.ks-right10,.ks-home-icons10,.ks-version10,
.ks-customize10,.ks-signout10,.ks-account10,.ks-daily-compact{display:none!important}
.ks-home-left{top:12px;left:12px;width:148px}
.ks-namebox{padding:5px 12px}
.ks-name10{font-size:15px}
.ks-status{max-width:148px;font-size:11px}
.ks-logo22{top:8px;width:min(30vw,250px)}
.ks-showcase-plate{bottom:25%}
.ks-bottom10{width:min(94vw,560px);gap:8px}
.ks-playrow10{gap:8px}
.ks-play10{flex:1;min-height:58px;font-size:26px}
.ks-play-seg10{flex:0 0 56px;width:56px;min-height:58px;border-radius:16px}
.ks-joinrow{gap:8px}
.ks-joinrow>*{min-height:50px;font-size:16px}
.ks-joinrow .ks-garage-btn,.ks-joinrow .ks-map30{flex:.85}
.ks-joinrow .ks-online,.ks-joinrow .ks-join:not(.ks-garage-btn){flex:1.35;font-size:19px;font-weight:900}
@media (max-height:430px){
  .ks-logo22{width:min(26vw,200px)}
  .ks-showcase-plate{bottom:27%;padding:4px 16px}
  .ks-play10{min-height:50px;font-size:23px}
  .ks-play-seg10{min-height:50px;flex-basis:50px;width:50px}
  .ks-joinrow>*{min-height:44px}
}

/* ===== mobile audit final: DRIFT/JUMP, hit areas, safe-area ===== */
.ks-drift-btn,.ks-jump-btn{position:absolute;z-index:17;border-radius:50%;
  border:3px solid rgba(255,255,255,.9);color:#fff;cursor:pointer;touch-action:none;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;
  font-family:'Outfit Variable',system-ui,sans-serif;box-shadow:0 6px 18px rgba(4,32,96,.35)}
.ks-drift-btn small,.ks-jump-btn small{font-size:9px;font-weight:900;letter-spacing:.08em;line-height:1}
.ks-drift-btn{width:52px;height:52px;background:rgba(124,58,237,.62);
  left:calc(4.5% + 122px + env(safe-area-inset-left));bottom:calc(10px + env(safe-area-inset-bottom))}
.ks-jump-btn{width:56px;height:56px;background:rgba(2,132,199,.62);
  right:calc(4.5% + 138px + env(safe-area-inset-right));bottom:calc(10px + env(safe-area-inset-bottom))}
.ks-drift-btn:active{background:rgba(124,58,237,.9)}
.ks-jump-btn:active{background:rgba(2,132,199,.9)}
.ks-reserve-btn{transform:none;min-width:64px;min-height:44px}
.ks-steer-l{left:calc(10px + env(safe-area-inset-left))}
.ks-steer-r{right:calc(10px + env(safe-area-inset-right))}
.ks-pedal-l{left:calc(4.5% + env(safe-area-inset-left));bottom:calc(8px + env(safe-area-inset-bottom))}
.ks-pedal-r{right:calc(4.5% + env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom))}
@media (max-width:900px){
  .ks-weapon-btn{width:72px;height:72px}
}
@media (pointer:coarse){
  /* backdrop blur tier: coarse/mobile GPUs skip blur on HUD chrome */
  .ks-board,.ks-timer,.ks-iconbtn,.ks-pedal,.ks-steer-btn,.ks-card,.ks-overlay,
  .ks-auth-backdrop,.ks-lobby-panel{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
}

/* home final <=10: daily once small, ammo card placement */
.ks-daily-compact{display:inline-flex!important;align-self:center;align-items:center;gap:6px;
  padding:6px 14px;border-radius:999px;font-size:12px;font-weight:900}
.ks-weapon-wrap .ks-ammo-card{position:absolute;right:calc(10px + env(safe-area-inset-right));
  top:calc(16% - 34px);z-index:17;white-space:nowrap}

/* plate PLAY ke upar nahi, daily pill chhota centre */
.ks-showcase-plate{bottom:31%}
.ks-daily-compact{width:fit-content;margin:0 auto}
@media (max-height:430px){.ks-showcase-plate{bottom:34%}}

/* photo fixes final */
.ks-showcase-plate{bottom:172px;padding:5px 18px}
@media (max-height:430px){.ks-showcase-plate{bottom:162px}}
.ks-pedal{width:min(11vw,108px);height:min(9.5vh,62px)}
.ks-pedal-r{width:min(12.5vw,122px)}
.ks-drift-btn{left:calc(4.5% + 100px + env(safe-area-inset-left))}
.ks-jump-btn{right:calc(4.5% + 114px + env(safe-area-inset-right))}
.ks-ammo-card{font-size:12.5px;padding:7px 13px}

/* ===== HOME FINAL proper layout (Billu) ===== */
.ks-logo22{top:1%!important;width:min(30vw,250px)!important}
.ks-logo22 img{width:100%;height:auto;display:block}
.ks-namebox{width:190px!important}
.ks-showcase-plate{bottom:178px!important;padding:4px 16px!important}
@media (max-height:430px){.ks-showcase-plate{bottom:186px!important}}
.ks-playrow10{width:min(460px,72vw)!important;margin:0 auto!important}
.ks-play10{min-height:54px!important;font-size:26px!important}
.ks-play-seg10{width:76px!important;min-height:54px!important;color:#fff}
.ks-joinrow{width:min(620px,92vw)!important;margin:0 auto!important}
.ks-joinrow button{min-height:46px!important;font-size:16px!important;white-space:nowrap}
.ks-daily-compact{font-size:11.5px!important;padding:5px 12px!important}

/* ===== HOME OWN DESIGN: left panel, kart right ===== */
.ks-logo22{left:24px!important;right:auto!important;transform:none!important;width:min(30vw,250px)!important}
.ks-home-left{top:auto!important;bottom:14px!important;left:24px!important}
.ks-namebox{width:170px!important;height:42px!important}
.ks-lobby-bottom,.ks-bottom10{left:24px!important;right:auto!important;transform:none!important;width:min(400px,52vw)!important;bottom:64px!important;align-items:stretch!important}
.ks-playrow10{width:100%!important}
.ks-joinrow{width:100%!important;flex-wrap:wrap}
.ks-joinrow button{flex:1 1 42%}
.ks-showcase-plate{left:auto!important;right:9%!important;transform:skewX(-10deg)!important;bottom:26px!important}
.ks-daily-compact{align-self:flex-start!important;margin:0!important}
@media (max-width:640px){.ks-lobby-bottom,.ks-bottom10{width:56vw!important}.ks-showcase-plate{right:4%!important}}

/* ===== HOME GPT design match ===== */
.ks-menu{background:linear-gradient(90deg,rgba(5,10,40,.55),rgba(5,10,40,0) 55%),url('/kart/home-gpt.png') center/cover no-repeat}
.ks-root:has(.ks-menu) .ks-canvas{opacity:0}
.ks-logo22{display:none!important}
.ks-showcase-plate{display:none!important}
.ks-play10{background:linear-gradient(180deg,#8BF52E,#35C60A)!important;border:3px solid #B6FF6B!important;border-radius:18px!important;box-shadow:0 6px 0 #1E7A04,0 12px 28px rgba(0,0,0,.45)!important;font-style:italic}
.ks-play-seg10{background:rgba(4,32,86,.92)!important;border:2px solid #38BDF8!important;border-radius:16px!important}
.ks-daily-compact{background:rgba(4,20,54,.94)!important;border:2px solid #F5B921!important;color:#fff!important;border-radius:999px!important;padding:8px 18px!important;font-size:13px!important}
.ks-joinrow button{background:rgba(4,32,86,.92)!important;border:2px solid #2E7CD6!important;border-radius:16px!important;color:#fff!important;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:58px!important}
.ks-namebox{background:rgba(4,20,54,.94)!important;border:2px solid #2E7CD6!important;border-radius:999px!important}
.ks-name10{color:#fff!important;background:transparent!important}

/* home align over GPT art */
.ks-lobby-bottom,.ks-bottom10{top:39%!important;bottom:auto!important;left:3.5%!important;width:47%!important;gap:8px!important}
.ks-playrow10{gap:8px!important}
.ks-play10{min-height:52px!important}
.ks-joinrow{flex-wrap:nowrap!important;gap:8px!important}
.ks-joinrow button{flex:1!important;min-height:56px!important;font-size:13px!important;padding:4px 2px!important}
.ks-home-left{bottom:3.5%!important;left:3.5%!important}
.ks-namebox{width:min(340px,40vw)!important}

/* home deficiency fix */
.ks-lobby-bottom,.ks-bottom10{background:linear-gradient(180deg,rgba(3,12,44,.72),rgba(3,12,44,.55));border:1px solid rgba(96,180,255,.35);border-radius:22px;padding:10px;backdrop-filter:blur(3px)}
.ks-daily-compact{font-size:12px!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ks-namebox{width:min(300px,38vw)!important}

/* home premium polish */
.ks-home-top{position:absolute;top:12px;right:14px;display:flex;gap:8px;z-index:5}
.ks-home-top span{display:flex;align-items:center;gap:6px;background:rgba(4,20,54,.92);border:2px solid #2E7CD6;border-radius:999px;color:#fff;font-weight:900;font-size:14px;padding:6px 14px;box-shadow:0 4px 14px rgba(0,0,0,.4)}
.ks-play10{position:relative;overflow:hidden;animation:ksPlayPulse 1.6s ease-in-out infinite}
.ks-play10::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.45) 50%,transparent 70%);transform:translateX(-120%);animation:ksShine 2.4s ease-in-out infinite}
@keyframes ksShine{60%,100%{transform:translateX(120%)}}
@keyframes ksPlayPulse{50%{transform:scale(1.02)}}
.ks-joinrow button,.ks-daily-compact,.ks-play-seg10{transition:transform .12s,filter .12s}
.ks-joinrow button:active,.ks-daily-compact:active,.ks-play-seg10:active{transform:scale(.96)}
.ks-joinrow button:hover{filter:brightness(1.25)}

/* rotating hero kart */
.ks-hero-kart{position:absolute;right:0;top:4%;width:49%;height:94%;z-index:2;pointer-events:none;perspective:900px}
.ks-hero-kart img{width:100%;height:100%;object-fit:cover;object-position:right center;border-radius:50%/42%;transform-origin:50% 78%;animation:ksHeroSpin 9s ease-in-out infinite;filter:drop-shadow(0 18px 24px rgba(0,0,0,.45))}
@keyframes ksHeroSpin{0%,100%{transform:rotateY(-14deg) rotate(-1.5deg) translateY(0)}50%{transform:rotateY(14deg) rotate(1.5deg) translateY(-8px)}}
.ks-lobby-bottom,.ks-bottom10,.ks-home-left{z-index:6}

/* player + google premium */
.ks-player-ava{display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:linear-gradient(180deg,#FFD23F,#F59E0B);color:#17365D;flex:none;margin:3px}
.ks-namebox{display:flex!important;align-items:center;padding:2px 8px 2px 2px!important}
.ks-name10{font-weight:900!important;letter-spacing:.3px}
.ks-google-btn{display:flex;align-items:center;gap:9px;margin-top:8px;background:#fff;color:#1f2937;border:2px solid #d1d5db;border-radius:999px;padding:8px 16px;font-weight:800;font-size:14px;cursor:pointer;box-shadow:0 5px 16px rgba(0,0,0,.35)}
.ks-google-btn:active{transform:scale(.97)}
.ks-g{font-weight:900;font-size:18px;background:linear-gradient(90deg,#4285F4,#EA4335,#FBBC05,#34A853);-webkit-background-clip:text;background-clip:text;color:transparent}

/* HOME GPT2 exact */
.ks-menu{background:url('/kart/home-gpt2.png') center/cover no-repeat!important}
.ks-lobby-bottom,.ks-bottom10{top:39.5%!important;left:2.5%!important;width:45.5%!important;background:none!important;border:none!important;backdrop-filter:none!important;padding:0!important;gap:7px!important}
.ks-play10{min-height:48px!important;border-radius:16px!important}
.ks-play-seg10{min-width:92px!important;border-radius:16px!important}
.ks-daily-compact{align-self:center;width:78%;min-height:34px!important}
.ks-joinrow button{min-height:60px!important;border-radius:16px!important}
.ks-home-left{bottom:2.5%!important;left:2.5%!important;display:flex!important;flex-direction:row!important;align-items:center;gap:10px;z-index:6}
.ks-namebox{width:190px!important;min-height:42px}
.ks-google-btn{margin-top:0!important;min-height:42px;white-space:nowrap}
.ks-home-top{top:3%!important;right:9%!important}
.ks-hero-kart{top:8%!important;width:46%!important;height:90%!important}

.ks-home-left{width:46%!important}
.ks-namebox{flex:0 0 175px!important;background:rgba(4,20,54,.96)!important}
.ks-google-btn{flex:0 0 auto}
.ks-play-seg10{background:rgba(4,32,86,.96)!important}

/* ===== KAMIYAN FIX FINAL ===== */
/* HOME */
.ks-home-left{bottom:3%!important}
.ks-namebox{min-height:44px!important}
.ks-google-btn{min-height:44px!important}
.ks-daily-compact{width:72%!important}
.ks-playrow10{gap:14px!important}
.ks-joinrow button svg{width:24px;height:24px}
.ks-joinrow button{font-size:13px!important}
/* GARAGE */
.ks-g27-tabs{gap:5px!important;width:132px!important}
.ks-g27-tabs button{padding:6px 12px!important;font-size:14px!important;min-height:36px}
.ks-g27-stats{width:172px!important;padding:10px 12px!important;gap:7px!important}
.ks-g27-select{font-size:22px!important;width:150px!important;padding:10px!important}
.ks-g27-card{min-width:76px}
.ks-g27-bottom{gap:8px!important}
/* HUD */
.ks-objective{max-width:430px!important;padding:10px 16px!important;font-size:13px!important;top:64px!important}
.ks-objective small{font-size:11px!important}
.ks-board{transform:scale(.82);transform-origin:top left}
.ks-steer-btn{width:74px!important;height:74px!important;opacity:.92}
.ks-weapon-btn{min-width:76px!important;min-height:76px!important}
.ks-count{font-size:64px!important}
/* ROOM */
.ks-room29-start{position:sticky;bottom:8px;z-index:5;font-size:22px!important;padding:9px!important}
.ks-room29-chat{max-height:100%}
.ks-room29-messages{min-height:40px!important}
.ks-room29-code{font-size:20px!important}
/* RESULT */
.ks-result29-wrap{overflow-y:auto!important;padding:12px!important}
.ks-result29-card{min-height:0!important;padding:10px!important}
.ks-result29-actions button{font-size:17px!important;padding:10px 18px!important}

/* home exact clean */
.ks-hero-kart{display:block!important;right:1%!important;top:11%!important;width:44%!important;height:84%!important}.ks-hero-kart img{border-radius:28px!important}
.ks-namebox{flex:0 0 200px!important;width:200px!important}
.ks-name10{width:100%!important;min-width:0}
.ks-name10{font-size:15px!important;padding:0 4px!important}.ks-namebox{gap:2px!important}

/* ===== GARAGE FINAL (28 Dec): premium clean, 844x390 + 568x320 no cut/overlap ===== */
.ks-garage27{padding:calc(7px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) calc(12px + env(safe-area-inset-left))!important;gap:6px;overflow:hidden!important}
.ks-g27-top{display:flex;align-items:center;gap:8px;flex:none}
.ks-g27-back,.ks-g27-gear{width:38px!important;height:38px!important;flex:none;border-radius:13px!important}
.ks-g27-banner{margin:0 auto!important;font-size:clamp(19px,5.4vh,27px)!important;padding:2px 20px!important;gap:10px!important;border-radius:12px!important;white-space:nowrap}
.ks-g28-flag{width:38px!important;height:23px!important}
.ks-g27-pill{margin:0!important;min-height:0!important;font-size:14px!important;font-weight:900;padding:6px 13px!important;white-space:nowrap}
.ks-g27-main{flex:1;min-height:0;display:flex;align-items:center;gap:10px}
.ks-g27-tabs{width:126px!important;flex:none;display:flex;flex-direction:column;gap:7px!important}
.ks-g27-tabs button{min-height:42px!important;padding:7px 13px!important;font-size:14.5px!important;gap:8px;white-space:nowrap;border-radius:14px!important;justify-content:flex-start}
.ks-g27-tabs button.ks-g27-tab-on{transform:none!important}
.ks-g27-stage{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:4px}
.ks-g27-arrow{width:42px!important;height:42px!important;flex:none}
.ks-g27-kartwrap{display:flex;flex-direction:column;align-items:center;min-width:0}
.ks-g27-stage-spacer{height:min(33vh,300px)!important}
.ks-char-plate{padding:4px 18px!important;gap:8px!important;white-space:nowrap}
.ks-char-plate b{font-size:clamp(17px,4.6vh,24px)!important}
.ks-char-plate span{font-size:clamp(10px,2.6vh,13px)!important}
.ks-g27-choose{margin-top:5px!important;font-size:10.5px!important;letter-spacing:.2em!important;white-space:nowrap}
.ks-g27-stats{width:158px!important;flex:none;padding:10px 12px!important;gap:8px!important;border-radius:16px!important}
.ks-g28-statlabel{display:flex;align-items:center;gap:6px;font-size:12.5px!important;font-weight:900;white-space:nowrap}
.ks-g27-statval{margin-left:auto;font-size:14px;font-variant-numeric:tabular-nums}
.ks-g27-meter{height:7px!important;margin:3px 0 0!important}
.ks-g27-bottom{display:flex;align-items:stretch;gap:9px!important;flex:none}
.ks-g27-cards{flex:1;min-width:0;display:flex!important;gap:7px;overflow:visible!important}
.ks-g27-card{flex:1 1 0;min-width:0!important;padding:6px 3px 5px!important;gap:2px!important;border-radius:14px!important}
.ks-g27-card img{height:34px!important;width:100%;object-fit:contain}
.ks-g27-card .ks-char-disc{width:36px!important;height:36px!important;border-width:4px!important;border-style:solid;flex:none}
.ks-g27-cardname{font-size:11.5px;font-weight:900;letter-spacing:.05em;color:#fff;line-height:1.1;white-space:nowrap}
.ks-g27-price{font-size:11px!important;line-height:1.1;white-space:nowrap}
.ks-g27-select{flex:none;width:138px!important;font-size:21px!important;padding:8px 6px!important;border-radius:16px!important;white-space:nowrap;align-self:stretch}
@media (max-height:430px){
  .ks-g27-stage-spacer{height:min(30vh,240px)!important}
  .ks-g27-card img{height:30px!important}
  .ks-g27-card .ks-char-disc{width:32px!important;height:32px!important}
}
@media (max-height:360px) and (max-width:1024px){
  .ks-garage27{gap:4px!important;padding-top:5px!important;padding-bottom:6px!important}
  .ks-g27-back,.ks-g27-gear{width:34px!important;height:34px!important}
  .ks-g27-banner{font-size:18px!important;padding:1px 14px!important;gap:8px!important}
  .ks-g28-flag{width:30px!important;height:18px!important}
  .ks-g27-pill{font-size:12.5px!important;padding:4px 10px!important}
  .ks-g27-main{flex-direction:row!important;align-items:center!important;gap:7px}
  .ks-g27-tabs{flex-direction:column!important;width:104px!important;gap:6px!important;overflow:visible!important;padding:0!important}
  .ks-g27-tabs button{min-height:38px!important;font-size:13px!important;padding:5px 10px!important;flex:none}
  .ks-g27-arrow{width:36px!important;height:36px!important}
  .ks-g27-stage-spacer{height:26vh!important}
  .ks-char-plate{padding:3px 13px!important}
  .ks-char-plate b{font-size:16px!important}
  .ks-char-plate span{font-size:10px!important}
  .ks-g27-choose{font-size:9.5px!important;margin-top:4px!important}
  .ks-g27-stats{display:flex!important;width:132px!important;padding:8px 10px!important;gap:6px!important}
  .ks-g28-statlabel{font-size:11.5px!important}
  .ks-g27-statval{font-size:12.5px}
  .ks-g27-meter{height:6px!important}
  .ks-g27-cards{grid-template-columns:none!important}
  .ks-g27-card{min-height:0!important;padding:5px 2px 4px!important}
  .ks-g27-card img{height:26px!important}
  .ks-g27-card .ks-char-disc{width:28px!important;height:28px!important;border-width:3px!important}
  .ks-g27-cardname{font-size:10.5px}
  .ks-g27-price{font-size:10px!important}
  .ks-g27-select{width:112px!important;min-width:0!important;min-height:0!important;font-size:18px!important}
}

/* ===== GARAGE CARDS/WEAPONS CLICKABLE FINAL ===== */
.ks-garage27{z-index:40!important;pointer-events:auto!important}
.ks-garage27 button{pointer-events:auto!important;cursor:pointer!important;position:relative;z-index:41}
.ks-g27-bottom{flex:none!important;min-height:74px}
.ks-g27-cards{display:flex!important;visibility:visible!important;opacity:1!important}
.ks-g27-card{display:flex!important;flex-direction:column;align-items:center;justify-content:center;background:rgba(8,32,84,.88)!important;border:2px solid rgba(255,255,255,.75)!important;min-height:68px!important}
.ks-g27-card img{display:block!important;height:40px!important;width:auto!important;max-width:92%;object-fit:contain;opacity:1!important;visibility:visible!important}
.ks-g27-card:active,.ks-g27-tabs button:active{transform:scale(.96)}
@media (max-height:430px){.ks-g27-bottom{min-height:62px}.ks-g27-card{min-height:56px!important}.ks-g27-card img{height:30px!important}.ks-g27-stage-spacer{height:22vh!important}}

/* ===== HUD FINAL clean mobile: no overlap (objective/missions clutter removed) ===== */
.ks-objective,.ks-mission-chips{display:none!important}
.ks-hud-top{padding:calc(10px + env(safe-area-inset-top)) calc(12px + env(safe-area-inset-right)) 0 calc(12px + env(safe-area-inset-left));gap:10px}
.ks-hud-left{display:flex;flex-direction:column;align-items:flex-start;gap:6px;width:auto}
.ks-pos-pill{transform:none;display:flex;align-items:center;gap:8px;min-height:42px;padding:5px 16px 5px 6px;border-radius:999px;font-size:25px;line-height:1}
.ks-pos-pill>span:last-child{font-size:14px;opacity:.9}
.ks-pos-icon{width:32px;height:32px;flex:none}
.ks-pos-first{background:linear-gradient(180deg,#FDE047,#F5B921);color:#17365D;text-shadow:none;border-color:#fff}
.ks-board{transform:none;min-width:152px;padding:6px 8px;border-radius:14px;background:rgba(8,32,84,.80);border:2px solid rgba(255,255,255,.85);opacity:1;box-shadow:0 6px 18px rgba(4,32,96,.35)}
.ks-board-row{display:flex;align-items:center;gap:6px;font-size:13.5px;line-height:1.35;padding:2px 6px;border-radius:8px;color:#fff}
.ks-board-name{flex:1;max-width:96px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ks-board-row b{font-size:14.5px;min-width:20px;text-align:right}
.ks-board-me{background:rgba(245,185,33,.92);color:#17365D}
.ks-hud-centre{position:absolute;top:calc(10px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);margin:0;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;max-width:48vw;pointer-events:none}
.ks-health-pill{position:relative;display:flex;align-items:center;gap:8px;padding:7px 14px 7px 11px;background:rgba(8,32,84,.84);border:2.5px solid rgba(255,255,255,.92);border-radius:999px;box-shadow:0 5px 16px rgba(4,32,96,.4);color:#fff}
.ks-health-pill>svg:first-child{position:static;transform:none;width:26px;height:26px;flex:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
.ks-health-pill .ks-hpbar{width:min(15vw,138px);height:16px;margin:0;background:rgba(255,255,255,.24);border:none;border-radius:999px;overflow:hidden}
.ks-health-pill .ks-hpbar i{display:block;height:100%;border-radius:999px;transition:width .18s ease}
.ks-health-pill b{display:block;min-width:30px;text-align:center;font-size:16.5px;font-weight:900;color:#fff}
.ks-timer{display:flex;align-items:center;justify-content:center;gap:7px;min-width:122px;padding:7px 16px;font-size:26px;line-height:1;border-radius:999px}
.ks-timer b{font-weight:400;font-variant-numeric:tabular-nums}
.ks-timer small{font-size:11px;font-weight:900;letter-spacing:.14em;opacity:.92}
.ks-clock{display:flex;align-items:center}
.ks-sqbtn{width:42px;height:42px;border-radius:12px;pointer-events:auto}
.ks-count{top:33%;font-size:clamp(68px,19vh,98px);line-height:1;z-index:24;text-shadow:0 6px 0 rgba(13,60,110,.85),0 14px 44px rgba(4,32,96,.65)}
.ks-banner{top:20%}
.ks-toast{top:calc(66px + env(safe-area-inset-top))}
.ks-feed{top:calc(112px + env(safe-area-inset-top));max-width:min(46vw,520px)}
.ks-coach{bottom:calc(98px + env(safe-area-inset-bottom));max-width:min(54vw,540px)}
/* controls: steer upar, pedals neeche, drift/jump pedals ke side gap ke saath (chipke nahi) */
.ks-steer-btn{width:clamp(64px,19vh,80px)!important;height:clamp(64px,19vh,80px)!important;bottom:calc(98px + env(safe-area-inset-bottom));opacity:1;background:rgba(8,32,84,.58);border:3px solid rgba(255,255,255,.92);color:#fff;box-shadow:0 6px 18px rgba(4,32,96,.4)}
.ks-steer-l{left:calc(14px + env(safe-area-inset-left))}
.ks-steer-r{right:calc(14px + env(safe-area-inset-right))}
.ks-steer-btn svg{width:62%;height:62%}
.ks-pedal{bottom:calc(12px + env(safe-area-inset-bottom));transform:none}
.ks-pedal-l{left:calc(14px + env(safe-area-inset-left));width:clamp(106px,15vw,134px);height:clamp(58px,16vh,68px)}
.ks-pedal-r{right:calc(14px + env(safe-area-inset-right));width:clamp(120px,17vw,150px);height:clamp(64px,18vh,76px)}
.ks-drift-btn{width:60px;height:60px;left:calc(28px + clamp(106px,15vw,134px) + env(safe-area-inset-left));bottom:calc(84px + env(safe-area-inset-bottom))}
.ks-jump-btn{width:60px;height:60px;right:calc(28px + clamp(120px,17vw,150px) + env(safe-area-inset-right));bottom:calc(84px + env(safe-area-inset-bottom))}
/* weapon button: bada, saaf, naam chip dikhai de */
.ks-weapon-wrap{top:calc(62px + env(safe-area-inset-top));right:calc(12px + env(safe-area-inset-right));width:108px;gap:5px}
.ks-weapon-wrap .ks-weapon-btn{width:88px;height:88px;min-width:88px;min-height:88px;overflow:visible}
.ks-weapon-name{display:block!important;max-width:108px;font-size:11.5px;padding:3px 10px}
.ks-reserve-btn{min-height:42px}
@media (max-height:430px){
  .ks-pos-pill{min-height:38px;font-size:22px}
  .ks-board{min-width:140px;padding:5px 7px}
  .ks-board-row{font-size:12.5px;padding:1.5px 6px}
  .ks-health-pill .ks-hpbar{width:min(13vw,106px)}
  .ks-timer{min-width:108px;font-size:23px;padding:6px 13px}
  .ks-weapon-wrap{top:calc(58px + env(safe-area-inset-top));width:96px}
  .ks-weapon-wrap .ks-weapon-btn{width:78px;height:78px;min-width:78px;min-height:78px}
  .ks-weapon-name{max-width:96px;font-size:10.5px}
  .ks-steer-btn{width:clamp(60px,18vh,72px)!important;height:clamp(60px,18vh,72px)!important;bottom:calc(92px + env(safe-area-inset-bottom))}
  .ks-pedal-l{height:56px}.ks-pedal-r{height:62px}
  .ks-drift-btn,.ks-jump-btn{width:56px;height:56px;bottom:calc(84px + env(safe-area-inset-bottom))}
  .ks-coach{bottom:calc(90px + env(safe-area-inset-bottom))}
}
@media (orientation:portrait) and (max-width:640px){
  .ks-board{min-width:126px}.ks-board-row{font-size:12px}
  .ks-hud-centre{max-width:60vw}
  .ks-health-pill .ks-hpbar{width:70px}
  .ks-timer{min-width:96px;font-size:21px}
}
.ks-pedal{z-index:30!important;pointer-events:auto!important;flex-direction:column;gap:2px}
.ks-pedal b{font-size:13px;font-weight:900;letter-spacing:.12em;color:#17365D;text-shadow:0 1px 0 #fff}
.ks-steer-btn,.ks-drift-btn,.ks-jump-btn{z-index:30!important;pointer-events:auto!important}
@media (min-width:700px) and (max-width:1200px){.ks-hud-centre{max-width:52vw}.ks-board{min-width:150px}.ks-weapon-wrap{width:100px}}
@media (max-width:620px){.ks-hud-centre{max-width:56vw;gap:5px}.ks-health-pill{padding:5px 9px}.ks-health-pill .ks-hpbar{width:64px}.ks-timer{min-width:92px;font-size:20px;padding:5px 10px}.ks-board{min-width:118px}.ks-weapon-wrap{width:84px}.ks-weapon-wrap .ks-weapon-btn{width:68px;height:68px;min-width:68px;min-height:68px}}

@media (max-width:900px){
 .ks-steer-btn{width:clamp(84px,24vh,104px)!important;height:clamp(84px,24vh,104px)!important;bottom:calc(104px + env(safe-area-inset-bottom))}
 .ks-pedal-l{width:clamp(138px,24vw,170px);height:clamp(72px,20vh,88px)}
 .ks-pedal-r{width:clamp(156px,27vw,190px);height:clamp(80px,22vh,96px)}
 .ks-pedal b{font-size:16px}
 .ks-drift-btn,.ks-jump-btn{width:78px;height:78px;bottom:calc(96px + env(safe-area-inset-bottom))}
 .ks-drift-btn{left:calc(34px + clamp(138px,24vw,170px))}
 .ks-jump-btn{right:calc(34px + clamp(156px,27vw,190px))}
}
@media (max-width:620px){
 .ks-steer-btn{width:84px!important;height:84px!important;bottom:calc(96px + env(safe-area-inset-bottom))}
 .ks-pedal-l{width:132px;height:70px}.ks-pedal-r{width:148px;height:78px}
 .ks-drift-btn,.ks-jump-btn{width:72px;height:72px;bottom:calc(88px + env(safe-area-inset-bottom))}
 .ks-drift-btn{left:160px}.ks-jump-btn{right:176px}
}

@media (min-width:1200px){.ks-hud-centre{max-width:44vw}.ks-board{min-width:170px}.ks-steer-btn{width:88px!important;height:88px!important}.ks-pedal-l{width:150px;height:76px}.ks-pedal-r{width:170px;height:84px}.ks-weapon-wrap{width:112px}}

.ks-pedal span{display:none!important}.ks-pedal b{font-size:20px!important}

/* LEFT PLAYER BOARD OVERLAP FIX: board chhota, steer button se upar khatam */
.ks-hud-left{gap:4px!important}
.ks-pos-pill{min-height:36px!important;font-size:21px!important;padding:3px 13px 3px 5px!important}
.ks-pos-icon{width:28px!important;height:28px!important}
.ks-board{min-width:126px!important;padding:4px 6px!important}
.ks-board-row{font-size:11.5px!important;line-height:1.2!important;padding:1px 5px!important}
.ks-board-row b{font-size:12px!important}
.ks-board-name{max-width:76px!important}
@media (max-height:430px){.ks-board{min-width:118px!important}.ks-board-row{font-size:11px!important}}

/* PEDAL VISIBLE + COACH OVERLAP FIX */
.ks-pedal{display:flex!important;align-items:center;justify-content:center;border:3px solid rgba(255,255,255,.95)!important;box-shadow:0 6px 18px rgba(4,32,96,.4)!important;opacity:1!important}
.ks-pedal-l{background:rgba(220,38,38,.78)!important}
.ks-pedal-r{background:rgba(22,163,74,.82)!important}
.ks-pedal b{color:#fff!important;text-shadow:0 2px 0 rgba(0,0,0,.35)!important;pointer-events:none}
.ks-coach{bottom:calc(14px + env(safe-area-inset-bottom))!important;max-width:min(36vw,430px)!important;z-index:25}
@media (max-width:620px){.ks-coach{display:none!important}}

`
