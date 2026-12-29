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
  clamp, dist2, angDiff, wrapAngle, normalizeRoomCode, brokerFromCode as brokerIdxFromCode,
  sanitizeName, sanitizeChar, sanitizeMembers, sanitizeRoster, assignCharacters,
  sanitizeInput, sanitizeKartRow, sanitizePickupRows, migrationRank, shouldMigrate, interpAlpha,
  interpPos, pingQuality, streakToast, sanitizeEvents, sanitizeBoardRows,
  sanitizeChat, acceptHostChange, nextEpoch, isCurrentEpoch, isNewerEpoch, parseEpoch,
  isGuestInputStale, respawnGraceBlocks, clearHeldInput,
  sanitizeDifficulty, acceptLeave, acceptWelcome,
  rewardedRaceId, parseRewardedRaces, markRewardedRace,
  sealProfile, openProfile, brokerOrder, brokerOffsetFor, levelFromXp, sanitizeLevel,
  RateLimiter, rateKindFor,
} from "./lib";
import { buildRacer } from "./racers";
import KartHome from "./KartHome";
import "./kart-game.css"; /* KS_CSS yahan se aata hai — PEDAL/WEAPON/inline final layers <style> me iske BAAD rehte hain, cascade order same */
import { buildGiftBox as buildApprovedGiftBox } from "./giftbox";
import {
  WEAPON_HUD_CSS, animateWeaponMount, buildProjectile, buildShockwaveBlast,
  buildWeaponMount, type BuiltProjectile, type BuiltShockwave, type BuiltWeaponMount,
} from "./weapons-visual";
import {
  CAMERA_CLOSE, GIFT_HOLDER_Y, PEDAL_CLEAN_CSS, buildGroundPlane,
  buildMapProps, buildPerimeterKerb, buildRoadStrip, buildTunnelDressing, buildWallRun,
  defaultPerimeterProps, groundTexture, tunnelWallBoxMaterials, wallBoxMaterials,
} from "./map-visuals";
import {
  PHYS, addKnockback, bounceVelocity, crestLaunch, decayKnockback,
  blastHitsKart, explosionImpulse, jumpTimers, jumpVelocity, kartKartCollision, kartTilt, cameraOcclusion, CAM_MIN_DIST, wheelSteerAngle,
  landingSpeedKeep, moveKartSubsteps, projectileHitsKart, resolveCircleAabb, stepDrive, stepVertical,
  surfaceFor, turnRate as physTurnRate, updateDrift,
} from "./physics";

/* Kart Smash Ridge — PlayRidge 3D arena kart battle (original).
   Sim: 2D physics on XZ plane. Render: Three.js low-poly.
   Online: public MQTT broker over WSS, host-authoritative (same pattern as Ludo Ridge). */

const WORLD = 3200, HALF = WORLD / 2, WALL = 54; /* 29 Dec: 2560 sikda arena congested tha (Vikash recording) — wapas 3200 phaila map, roads chaudi, chase ki jagah */
const ARENA_SCALE = WORLD / 3200; /* =1: MAPS apne asal 3200 size par */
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
  { name: "PIXEL", kart: "Cyber X1", paint: "#0E9BD8", accent: "#00D5FF" },
  { name: "DASH", kart: "Velocity R", paint: "#FFC400", accent: "#111827" },
  { name: "TURBO", kart: "Blossom S", paint: "#FF7EB6", accent: "#FFD1E8" },
  { name: "VORTEX", kart: "Phantom V8", paint: "#123524", accent: "#39FF6A" },
] as const;
const KART_COLORS = CHARACTERS.map((c) => c.paint);
/* Ek player = ek rang har jagah (board/minimap/nameplate/feed/result/lobby):
   paint kuch karts par kaala/safed hai (BLAZE/VORTEX/PIXEL) — UI mein accent,
   DASH/TURBO par paint (accent kaala/halka-gulabi padta hai). Kart body paint hi rahegi. */
const uiColorOf = (charIdx: number): string => { const c = CHARACTERS[((charIdx % TOTAL) + TOTAL) % TOTAL]; return c.name === "DASH" || c.name === "TURBO" ? c.paint : c.accent; };
/* static CSS ek baar banta hai — pehle har HUD render (8Hz) par ~630 line string judti thi */
const KART_INLINE_CSS = PEDAL_CLEAN_CSS + WEAPON_HUD_CSS + `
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
/* ===== HUD OVERLAP FINAL: ye layer SABSE LAST hai (kart-game.css + PEDAL_CLEAN + purane inline !important ke upar) =====
   Centre stack: HUD 10-54 | toast 64 | feed 112 (max 2 row) | banner 168+ ; coach pedals/drift/jump ke upar;
   minimap ping ke neeche; reserve JUMP se x+y dono clear; saare controls safe-area ke andar. */
.ks-hud-centre{flex-wrap:nowrap!important;gap:6px!important;max-width:min(560px,calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right)))!important}
.ks-health-pill{flex:none}.ks-health-pill .ks-hpbar{width:clamp(36px,9vw,118px)!important}
.ks-timer{flex:none;min-width:0!important;padding:7px 12px!important}
.ks-crown-chip{flex:none;max-width:220px;overflow:hidden;text-overflow:ellipsis}
@media (max-width:1200px){.ks-crown-chip{display:none!important}} /* crown chip centre ko wrap/overlap karata tha; board me crown dikhta hai */
.ks-toast{top:calc(64px + env(safe-area-inset-top))!important;bottom:auto!important;left:50%!important;max-width:min(92vw,560px);white-space:normal!important;text-align:center;line-height:1.25;font-size:14px!important;padding:5px 14px!important}
.ks-feed{top:calc(112px + env(safe-area-inset-top))!important;left:50%!important;right:auto!important;transform:translateX(-50%)!important;align-items:center!important;max-width:min(46vw,480px)!important}
.ks-feed-row{font-size:12px!important;padding:2px 12px!important;line-height:1.35}
.ks-feed-row:nth-child(n+3){display:none!important}
.ks-banner{top:clamp(calc(168px + env(safe-area-inset-top)),26%,240px)!important;left:calc(8px + env(safe-area-inset-left))!important;right:calc(8px + env(safe-area-inset-right))!important}
.ks-fps{margin-top:2px;padding:1px 8px;border-radius:999px;background:rgba(10,22,52,.62);white-space:nowrap}
.ks-minimap{top:calc(86px + env(safe-area-inset-top))!important;right:calc(12px + env(safe-area-inset-right))!important;left:auto!important}
.ks-coach{display:flex!important;flex-wrap:wrap;justify-content:center;bottom:calc(154px + env(safe-area-inset-bottom))!important;left:50%!important;max-width:min(52vw,460px)!important;white-space:normal!important;text-align:center}
@media (orientation:portrait){.ks-coach{bottom:calc(134px + env(safe-area-inset-bottom))!important;max-width:min(88vw,460px)!important}}
@media (orientation:landscape) and (max-width:640px){.ks-coach{max-width:46vw!important}}
.ks-pedal::before,.ks-pedal::after{content:none!important;display:none!important} /* BRAKE/GAS label sirf JSX <b> — pakka ek */
@media (pointer:fine){.ks-pedal{display:none!important}} /* desktop keyboard hai; purana display:flex!important isse pehle hai, ye last jeetega */
.ks-steer-l{left:calc(14px + env(safe-area-inset-left))!important}
.ks-steer-r{right:calc(14px + env(safe-area-inset-right))!important}
.ks-pedal-l{left:calc(14px + env(safe-area-inset-left))!important;bottom:calc(12px + env(safe-area-inset-bottom))!important}
.ks-pedal-r{right:calc(14px + env(safe-area-inset-right))!important;bottom:calc(12px + env(safe-area-inset-bottom))!important}
.ks-drift-btn{left:calc(28px + clamp(106px,15vw,134px) + env(safe-area-inset-left))!important;bottom:calc(84px + env(safe-area-inset-bottom))!important}
.ks-jump-btn{right:calc(28px + clamp(120px,17vw,150px) + env(safe-area-inset-right))!important;bottom:calc(84px + env(safe-area-inset-bottom))!important}
.ks-weapon-wrap{top:auto!important;bottom:calc(190px + env(safe-area-inset-bottom))!important;right:calc(14px + env(safe-area-inset-right))!important}
.ks-reserve-btn{position:relative!important;right:auto!important;bottom:auto!important}
@media (max-height:500px) and (max-width:1024px){
 .ks-steer-btn{bottom:calc(14px + env(safe-area-inset-bottom))!important}
 .ks-steer-l{left:calc(14px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-steer-r{left:calc(112px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-pedal{bottom:calc(14px + env(safe-area-inset-bottom))!important}
 .ks-pedal-l{left:calc(212px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-pedal-r{right:calc(14px + env(safe-area-inset-right))!important;left:auto!important}
 .ks-drift-btn{left:calc(212px + env(safe-area-inset-left))!important;right:auto!important;bottom:calc(86px + env(safe-area-inset-bottom))!important}
 .ks-jump-btn{right:calc(160px + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(86px + env(safe-area-inset-bottom))!important}
 .ks-weapon-wrap{bottom:calc(88px + env(safe-area-inset-bottom))!important;right:calc(14px + env(safe-area-inset-right))!important}
 .ks-reserve-btn{position:absolute!important;right:0!important;left:auto!important;bottom:calc(100% + 8px)!important} /* weapon ke UPAR — JUMP (right:160,bottom:86) se clear, pehle left me chipakta tha */
 .ks-minimap{width:60px!important;height:60px!important}
 .ks-banner{font-size:clamp(24px,5.5vw,36px)!important}
}
@media (max-width:620px){
 .ks-steer-btn{bottom:calc(10px + env(safe-area-inset-bottom))!important}
 .ks-steer-l{left:calc(10px + env(safe-area-inset-left))!important}
 .ks-steer-r{left:calc(92px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-pedal{bottom:calc(10px + env(safe-area-inset-bottom))!important}
 .ks-pedal-l{left:calc(174px + env(safe-area-inset-left))!important}
 .ks-pedal-r{right:calc(10px + env(safe-area-inset-right))!important}
 .ks-drift-btn{left:calc(174px + env(safe-area-inset-left))!important;bottom:calc(68px + env(safe-area-inset-bottom))!important}
 .ks-jump-btn{right:calc(128px + env(safe-area-inset-right))!important;bottom:calc(68px + env(safe-area-inset-bottom))!important}
 .ks-weapon-wrap{right:calc(10px + env(safe-area-inset-right))!important}
 .ks-minimap{right:calc(10px + env(safe-area-inset-right))!important}
 .ks-health-pill{padding:5px 9px!important}.ks-health-pill .ks-hpbar{width:44px!important}
 .ks-timer{font-size:20px!important;padding:5px 10px!important}
 .ks-feed{max-width:min(62vw,480px)!important}
}
/* ===== 29 Dec fixer final: original HUD layout, koi overlap/kata text nahi =====
   Upar: board left | health+timer centre | icons+minimap right.
   Neeche: steer left, BRAKE/GAS pedals, weapon gol bada GAS ke upar, reserve uske upar.
   Sandesh stack: HUD 10-54 | toast 64 | feed 112 | banner 196 | coach neeche. */
/* BRAKE/GAS: label sirf JSX <b> ek baar; ::before sirf grip grooves, ::after band */
.ks-pedal::after{content:none!important;display:none!important}
.ks-pedal::before{content:""!important;display:block!important;position:absolute;left:16%;right:16%;top:20%;height:30%;background:repeating-linear-gradient(180deg,rgba(255,255,255,.8) 0 4px,transparent 4px 13px);border-radius:6px;opacity:.75;pointer-events:none}
.ks-pedal b{position:relative;z-index:1;margin-top:16px}
/* leaderboard chipke nahi: naam ko poori jagah, kills alag column */
.ks-board{width:158px!important;box-sizing:border-box}
.ks-board-row{gap:5px!important}
.ks-board-name{flex:1 1 auto!important;min-width:0!important;max-width:none!important}
.ks-board-row b{flex:none;min-width:18px!important}
/* weapon gol bada */
.ks-weapon-wrap{width:108px!important;bottom:calc(104px + env(safe-area-inset-bottom))!important}
.ks-weapon-wrap .ks-weapon-btn{width:104px!important;height:104px!important;min-width:104px!important;min-height:104px!important;border-radius:50%!important;overflow:visible!important}
.ks-reserve-btn{position:absolute!important;right:0!important;left:auto!important;bottom:calc(100% + 8px)!important;min-height:38px!important;max-width:132px}
.ks-minimap{width:58px!important;height:58px!important;top:calc(84px + env(safe-area-inset-top))!important}
/* sandesh: text kata nahi — wrap hoga, ellipsis band */
.ks-toast{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:break-word;z-index:26!important}
.ks-feed-row{white-space:normal!important;overflow:visible!important;text-overflow:clip!important;overflow-wrap:break-word;text-align:center;max-width:100%}
.ks-banner{top:clamp(calc(196px + env(safe-area-inset-top)),32%,270px)!important;padding:0 10px;overflow-wrap:break-word;line-height:1.08}
.ks-count{top:25%!important}
/* octo/beast chip centre stack se bahar: board+speed ke neeche left, banner/toast/feed se alag */
.ks-octo-chip{top:calc(204px + env(safe-area-inset-top))!important;bottom:auto!important;left:calc(12px + env(safe-area-inset-left))!important;transform:none!important;max-width:min(46vw,300px);white-space:nowrap}
@media (max-height:500px) and (max-width:1024px){
 .ks-weapon-wrap{width:100px!important;bottom:calc(80px + env(safe-area-inset-bottom))!important}
 .ks-weapon-wrap .ks-weapon-btn{width:96px!important;height:96px!important;min-width:96px!important;min-height:96px!important}
 .ks-reserve-btn{min-height:34px!important;bottom:calc(100% + 6px)!important} /* reserve top ~144, minimap bottom 142 — chipke nahi */
 .ks-board{width:148px!important}
 .ks-banner{font-size:clamp(22px,5vw,34px)!important}
}
@media (max-width:620px){
 .ks-weapon-wrap{width:88px!important;bottom:calc(72px + env(safe-area-inset-bottom))!important}
 .ks-weapon-wrap .ks-weapon-btn{width:84px!important;height:84px!important;min-width:84px!important;min-height:84px!important}
 .ks-board{width:134px!important}
 .ks-health-pill{padding:5px 7px!important;gap:5px!important}
 .ks-health-pill .ks-hpbar{width:34px!important}
 .ks-health-pill b{min-width:22px!important;font-size:14px!important}
 .ks-timer{font-size:17px!important;padding:5px 8px!important;gap:4px!important}
 .ks-hud-centre{gap:4px!important;max-width:58vw!important}
}
@media (orientation:portrait) and (max-width:640px){
 .ks-board{margin-top:54px} /* centre health/timer se board alag, chipka nahi */
 .ks-coach{left:12px!important;transform:none!important;max-width:58vw!important;bottom:calc(150px + env(safe-area-inset-bottom))!important}
 .ks-octo-chip{top:auto!important;bottom:calc(208px + env(safe-area-inset-bottom))!important;left:50%!important;transform:translateX(-50%)!important}
 .ks-banner{font-size:clamp(20px,6vw,30px)!important}
}
/* ===== FIX FINAL: SMASHED bada+kisne, countdown naam, last30, result head, loading lobby ===== */
.ks-respawn{top:30%!important;font-size:clamp(46px,13vh,84px)!important;line-height:1.02;text-shadow:0 5px 0 rgba(4,32,96,.85),0 16px 44px rgba(0,0,0,.55)}
.ks-respawn .ks-killer{font-family:'Lilita One',sans-serif;font-size:clamp(20px,5.4vh,34px);color:#fff;letter-spacing:.03em}
.ks-respawn .ks-killer b{text-shadow:0 3px 0 rgba(4,32,96,.9)}
.ks-count-name{display:flex;flex-direction:column;align-items:center;gap:2px;margin-top:6px;font-size:clamp(19px,5vh,30px);letter-spacing:.05em;color:#fff}
.ks-count-name i{display:inline-block;width:.62em;height:.62em;border-radius:50%;border:3px solid #fff;margin-right:.35em;vertical-align:-.05em}
.ks-count-name small{font-family:'Outfit Variable',sans-serif;font-size:13px;font-weight:900;letter-spacing:.22em;color:#BAE6FD}
.ks-timer-low{animation:ks-final-pulse 1s ease-in-out infinite}
@keyframes ks-final-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.09)}}
.ks-result-head{display:flex;align-items:center;gap:7px;padding:0 10px 3px;font-size:9.5px;font-weight:900;letter-spacing:.16em;color:#7DD3FC}
.ks-result-head span:nth-child(1){width:18px;flex:none;text-align:center}
.ks-result-head span:nth-child(2){width:22px;flex:none}
.ks-result-head span:nth-child(3){flex:1;min-width:0}
.ks-bootload-map{display:block;margin-top:8px;font-size:15px;letter-spacing:.14em;color:#7DD3FC}
.ks-bootload-racers{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;max-width:min(72vw,560px)}
.ks-bootload-racer{display:inline-flex;align-items:center;gap:6px;background:rgba(8,32,84,.72);border:1.5px solid rgba(255,255,255,.55);border-radius:999px;padding:3px 11px 3px 5px;font-family:'Outfit Variable',sans-serif;font-size:12.5px;font-weight:900;color:#fff}
.ks-bootload-racer i{width:14px;height:14px;border-radius:50%;border:2px solid #fff;flex:none}

/* ===== Candy/Desert round: portrait/tall HUD, banner band, weapon name, result, vignette ===== */
.ks-weapon-name{display:block!important}
.ks-weapon-btn .ks-weapon-range{display:block!important}
.ks-bootload{animation:none!important}
.ks-lowhp{background:radial-gradient(ellipse at center,transparent 58%,rgba(220,20,50,.34) 100%)!important;box-shadow:inset 0 0 70px rgba(220,20,50,.42)!important}
@media (orientation:portrait) and (max-width:620px){
 .ks-drift-btn{left:calc(50vw - 64px)!important}
 .ks-jump-btn{right:calc(50vw - 64px)!important}
 .ks-board{width:158px!important}
 .ks-feed{left:auto!important;right:12px!important;transform:none!important;top:calc(150px + env(safe-area-inset-top))!important;max-width:52vw!important}
 .ks-result29-body{grid-template-columns:1fr!important}
 .ks-result-head span:nth-child(4){width:38px;flex:none}
 .ks-result-head span:nth-child(5){width:58px;flex:none}
 .ks-result-head span:nth-child(6){width:56px;flex:none;text-align:right}
}
@media (min-height:501px) and (min-width:621px){
 .ks-steer-r{right:calc(134px + env(safe-area-inset-right))!important}
}
.ks-octo-chip{top:auto!important;bottom:calc(196px + env(safe-area-inset-bottom))!important}
@media (max-height:500px){.ks-coach{bottom:calc(118px + env(safe-area-inset-bottom))!important}}
/* control-size setting (bug 55): upar ke mobile blocks transform:none!important
   se --ks-ctl scale maar dete the — setting mobile par kuch karti hi nahi thi.
   Ye FINAL block scale wapas lagata hai; origin kinare par taaki 130% par
   button screen se bahar na jaaye, andar ki taraf badhe. Weapon wrap scale
   hota hai, andar wala button nahi (double scale nahi). */
.ks-steer-btn{transform:scale(var(--ks-ctl,1))!important;transform-origin:bottom left!important}
.ks-pedal{transform:scale(var(--ks-ctl,1))!important}
.ks-pedal-l{transform-origin:bottom left!important}
.ks-pedal-r{transform-origin:bottom right!important}
.ks-drift-btn{transform:scale(var(--ks-ctl,1))!important;transform-origin:bottom left!important}
.ks-jump-btn{transform:scale(var(--ks-ctl,1))!important;transform-origin:bottom right!important}
.ks-weapon-wrap{transform:scale(var(--ks-ctl,1))!important;transform-origin:bottom right!important}
.ks-weapon-wrap .ks-weapon-btn{transform:none!important}

/* ===== HUD/BANNER/TIMER/FPS team5 final (sabse last) =====
   Health sirf sir-wale bar par (HUD pill gaya); crown chip har width par;
   stack: toast 58 | feed 98 (max2) | banner 158+ — overlap nahi. */
.ks-hud-centre{flex-wrap:wrap!important;gap:6px!important;max-width:min(560px,72vw)!important}
.ks-crown-chip{display:flex!important;flex:none!important;font-size:11px!important;padding:2px 9px!important}
.ks-status-chip{display:flex;align-items:center;gap:4px;background:rgba(8,32,84,.84);border:2px solid rgba(255,255,255,.9);border-radius:999px;padding:4px 10px;color:#fff}
.ks-status-chip small{font-size:9.5px;font-weight:900;letter-spacing:.08em}
.ks-you-tag{flex:none;background:#17365D;color:#FDE047;font-size:8.5px;font-weight:900;letter-spacing:.08em;border-radius:5px;padding:1px 4px}
.ks-timer{min-width:104px!important}
.ks-fps{display:flex!important;flex-direction:column;align-items:flex-end;gap:0;font-size:11px!important;line-height:1.3;padding:2px 8px!important;color:#fff;font-weight:900}
.ks-minimap{top:calc(98px + env(safe-area-inset-top))!important;width:54px!important;height:54px!important}
.ks-toast{top:calc(58px + env(safe-area-inset-top))!important;z-index:26!important}
.ks-feed{top:calc(98px + env(safe-area-inset-top))!important;left:50%!important;right:auto!important;transform:translateX(-50%)!important;align-items:center!important;max-width:min(52vw,480px)!important;z-index:24!important}
.ks-feed-row:nth-child(n+3){display:none!important}
.ks-banner{top:clamp(calc(158px + env(safe-area-inset-top)),34%,260px)!important;z-index:27!important}
.ks-weapon-wrap{width:84px!important;bottom:calc(88px + env(safe-area-inset-bottom))!important;gap:4px!important}
.ks-weapon-wrap .ks-weapon-btn{width:76px!important;height:76px!important;min-width:76px!important;min-height:76px!important}
.ks-weapon-name{display:block!important;max-width:96px!important;font-size:11.5px!important;font-weight:900;line-height:1.15;padding:2px 8px!important;border-radius:999px;background:rgba(11,16,38,.9);border:2px solid rgba(255,255,255,.9);color:#fff;text-align:center;white-space:normal}
.ks-reserve-btn{min-height:34px!important;padding:2px 8px 2px 4px!important;gap:4px!important}
.ks-reserve-btn svg{width:18px!important;height:18px!important}
.ks-reserve-btn b{font-size:8px!important}
.ks-reserve-btn small{font-size:9.5px!important}
.ks-coach{display:flex!important;bottom:calc(140px + env(safe-area-inset-bottom))!important;max-width:min(56vw,480px)!important;font-size:13px!important}
@media (max-height:500px){
 .ks-feed{top:calc(92px + env(safe-area-inset-top))!important}
 .ks-banner{top:calc(146px + env(safe-area-inset-top))!important;font-size:clamp(22px,5.5vw,34px)!important}
 .ks-weapon-wrap{width:76px!important;bottom:calc(80px + env(safe-area-inset-bottom))!important}
 .ks-weapon-wrap .ks-weapon-btn{width:68px!important;height:68px!important;min-width:68px!important;min-height:68px!important}
 .ks-minimap{width:48px!important;height:48px!important;top:calc(94px + env(safe-area-inset-top))!important}
 .ks-coach{bottom:calc(108px + env(safe-area-inset-bottom))!important}
}
@media (max-width:620px){
 .ks-weapon-wrap{width:72px!important;bottom:calc(76px + env(safe-area-inset-bottom))!important}
 .ks-weapon-wrap .ks-weapon-btn{width:64px!important;height:64px!important;min-width:64px!important;min-height:64px!important}
 .ks-weapon-name{font-size:10.5px!important;max-width:84px!important}
 .ks-coach{max-width:74vw!important}
 .ks-timer{min-width:92px!important}
}
@media (orientation:portrait) and (max-width:620px){
 .ks-feed{left:50%!important;right:auto!important;transform:translateX(-50%)!important;top:calc(112px + env(safe-area-inset-top))!important;max-width:78vw!important}
 .ks-banner{top:30%!important}
}

/* ===== DESKTOP TOUCH/BUTTONS final (51/52/56/32/33): ye layer SABSE LAST hai,
   .ks-root prefix = purane single-class !important rules se zyada specificity ===== */
.ks-kbd-hint{display:none}
/* touch hai (phone ya touch-laptop): buttons halke, dabane par poore saaf */
@media (any-pointer:coarse){
 .ks-root .ks-steer-btn,.ks-root .ks-pedal,.ks-root .ks-drift-btn,.ks-root .ks-jump-btn,.ks-root .ks-weapon-wrap .ks-weapon-btn,.ks-root .ks-reserve-btn{opacity:.66!important}
 .ks-root .ks-steer-btn:active,.ks-root .ks-pedal:active,.ks-root .ks-drift-btn:active,.ks-root .ks-jump-btn:active,.ks-root .ks-weapon-wrap .ks-weapon-btn:active,.ks-root .ks-reserve-btn:active{opacity:1!important}
}
/* primary touch (tablet): compact, thumb zone neeche */
@media (pointer:coarse){
 .ks-root .ks-steer-btn{width:72px!important;height:72px!important;bottom:calc(90px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-drift-btn,.ks-root .ks-jump-btn{width:56px!important;height:56px!important;bottom:calc(80px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{width:92px!important;bottom:calc(78px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap .ks-weapon-btn{width:88px!important;height:88px!important;min-width:88px!important;min-height:88px!important}
 .ks-root .ks-weapon-name{font-size:10px!important;padding:2px 8px!important}
 .ks-root .ks-pedal::before{display:none!important}
 .ks-root .ks-pedal b{margin-top:0!important;font-size:13px!important}
}
/* phone landscape: 8 button compact — band top 144px (390h ka 37%),
   reserve weapon ke bagal me, JUMP usse clear (takraav khatam), naam chip band */
@media (pointer:coarse) and (max-height:500px) and (max-width:1024px){
 .ks-root .ks-steer-btn{width:68px!important;height:68px!important;bottom:calc(10px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-steer-l{left:calc(10px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-steer-r{left:calc(86px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-pedal{bottom:calc(10px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-pedal-l{left:calc(164px + env(safe-area-inset-left))!important;right:auto!important;width:104px!important;height:50px!important}
 .ks-root .ks-pedal-r{right:calc(10px + env(safe-area-inset-right))!important;left:auto!important;width:116px!important;height:54px!important}
 .ks-root .ks-drift-btn{width:54px!important;height:54px!important;left:calc(164px + env(safe-area-inset-left))!important;right:auto!important;bottom:calc(68px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-jump-btn{width:54px!important;height:54px!important;right:calc(210px + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(68px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{width:76px!important;bottom:calc(72px + env(safe-area-inset-bottom))!important;right:calc(10px + env(safe-area-inset-right))!important}
 .ks-root .ks-weapon-wrap .ks-weapon-btn{width:72px!important;height:72px!important;min-width:72px!important;min-height:72px!important}
 .ks-root .ks-weapon-name{display:none!important}
 .ks-root .ks-reserve-btn{position:absolute!important;right:calc(100% + 8px)!important;left:auto!important;bottom:8px!important;min-width:0!important;min-height:38px!important;max-width:108px!important;padding:3px 8px 3px 4px!important}
 .ks-root .ks-coach{display:flex!important;bottom:calc(132px + env(safe-area-inset-bottom))!important;max-width:min(46vw,460px)!important}
}
/* phone portrait (root rotate hokar landscape frame me hai): wahi compact cluster */
@media (pointer:coarse) and (orientation:portrait) and (max-width:620px){
 .ks-root .ks-steer-btn{width:60px!important;height:60px!important;bottom:calc(10px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-steer-l{left:calc(10px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-steer-r{left:calc(78px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-pedal{bottom:calc(10px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-pedal-l{left:calc(146px + env(safe-area-inset-left))!important;right:auto!important;width:88px!important;height:48px!important}
 .ks-root .ks-pedal-r{right:calc(10px + env(safe-area-inset-right))!important;left:auto!important;width:100px!important;height:52px!important}
 .ks-root .ks-drift-btn{width:52px!important;height:52px!important;left:calc(146px + env(safe-area-inset-left))!important;right:auto!important;bottom:calc(66px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-jump-btn{width:52px!important;height:52px!important;right:calc(202px + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(68px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{width:72px!important;bottom:calc(68px + env(safe-area-inset-bottom))!important;right:calc(10px + env(safe-area-inset-right))!important}
 .ks-root .ks-weapon-wrap .ks-weapon-btn{width:68px!important;height:68px!important;min-width:68px!important;min-height:68px!important}
 .ks-root .ks-weapon-name{display:none!important}
 .ks-root .ks-reserve-btn{position:absolute!important;right:calc(100% + 8px)!important;left:auto!important;bottom:6px!important;min-width:0!important;min-height:36px!important;max-width:104px!important;padding:3px 8px 3px 4px!important}
 .ks-root .ks-coach{display:flex!important;bottom:calc(132px + env(safe-area-inset-bottom))!important}
}
/* desktop (bada screen, mouse, koi touchscreen nahi): touch buttons gayab, keyboard hint.
   Touch-laptop (any-pointer:coarse) is rule se bahar — wahan buttons dikhte rahenge. */
@media (pointer:fine) and (hover:hover) and (min-width:768px) and (not (any-pointer:coarse)){ /* desktop touch gap band */
 .ks-root .ks-steer-btn,.ks-root .ks-pedal,.ks-root .ks-drift-btn,.ks-root .ks-jump-btn,.ks-root .ks-weapon-wrap{display:none!important}
 .ks-root .ks-kbd-hint{display:block;position:absolute;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:25;pointer-events:none;white-space:nowrap;padding:7px 16px;border-radius:999px;background:rgba(8,32,84,.72);border:2px solid rgba(255,255,255,.75);color:#fff;font-size:13px;font-weight:800;box-shadow:0 5px 16px rgba(4,32,96,.4)}
 .ks-root .ks-kbd-hint b{color:#F5B921}
 .ks-root .ks-coach{display:flex!important;bottom:calc(56px + env(safe-area-inset-bottom))!important}
}

/* ===== Menu/Garage/Result premium clean (29 Dec) ===== */
.ks-g27-info{display:block;font-size:9.5px;font-weight:700;line-height:1.25;color:#BAE6FD;text-align:center;max-width:100%}
.ks-g27-card{gap:2px!important}
.ks-g27-select-loot{font-size:14px!important;line-height:1.25;white-space:normal!important;opacity:.92}
.ks-g27-select:disabled{cursor:default}
.ks-podium-kart{position:relative;display:block;width:72px;max-width:92%;margin:0 auto}
.ks-result29-first .ks-podium-kart{width:88px}
.ks-podium-kart svg{width:100%;display:block;filter:drop-shadow(0 5px 7px rgba(2,6,24,.45))}
.ks-podium-kart .ks-result29-rankbadge{right:-4px;bottom:0}
.ks-level-badge{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:linear-gradient(180deg,#FFD23F,#FF8A00);color:#431407;font-size:9.5px;font-style:normal;font-weight:900;letter-spacing:.06em;vertical-align:2px;white-space:nowrap}
.ks-result29-menu-confirm{background:linear-gradient(180deg,#F87171,#DC2626)!important;border-color:#FECACA!important}
@media (max-height:430px){.ks-podium-kart{width:56px}.ks-result29-first .ks-podium-kart{width:68px}.ks-g27-info{font-size:8.5px}}


/* ===== 29 Dec fix list final: minimap bada, DRIFT bada, board naam, countdown band, safe-area, signage HUD peeche ===== */
.ks-hud-top{z-index:45!important}
.ks-banner-netwarn{top:clamp(calc(300px + env(safe-area-inset-top)),46%,380px)!important} /* banner netwarn se takraye nahi */
.ks-board{width:176px!important}
.ks-board-name{flex:1 1 auto!important;min-width:0!important}
.ks-board-crown{flex:none;display:inline-flex}
.ks-board-row b{flex:none}
.ks-minimap{width:78px!important;height:78px!important;right:calc(12px + env(safe-area-inset-right))!important;top:calc(98px + env(safe-area-inset-top))!important}
.ks-minimap i{width:9px!important;height:9px!important}
.ks-minimap i.ks-mini-me{width:13px!important;height:13px!important}
@media (max-height:500px){.ks-minimap{width:64px!important;height:64px!important}}
.ks-root .ks-drift-btn small{font-size:14px!important;font-weight:900;letter-spacing:.06em}
.ks-pedal-r small{display:block;font-size:8px;font-weight:900;letter-spacing:.08em;opacity:.9}
.ks-counting .ks-steer-btn,.ks-counting .ks-pedal,.ks-counting .ks-drift-btn,.ks-counting .ks-jump-btn,.ks-counting .ks-weapon-wrap{pointer-events:none!important;opacity:.45!important}
.ks-steer-btn.ks-pressed{opacity:1!important;background:rgba(245,185,33,.92)!important;color:#17365D!important;box-shadow:0 0 0 4px rgba(245,185,33,.55),0 6px 18px rgba(4,32,96,.4)!important}
.ks-banner,.ks-feed,.ks-toast{left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right))}
.ks-feed{left:50%!important;right:auto!important;max-width:min(52vw,480px,calc(100vw - 16px - env(safe-area-inset-left) - env(safe-area-inset-right)))!important}
.ks-netwarn{max-width:min(92vw,560px,calc(100vw - 16px - env(safe-area-inset-left) - env(safe-area-inset-right)))!important}
.ks-weapon-wrap{right:calc(12px + env(safe-area-inset-right))!important}

/* ===== 29 Dec HUD audit final (sabse last): board contrast/width, centre wrap,
   coach-countdown, octo chip, tablet + control-size 130% overlap ===== */
/* leaderboard: halka .38 alpha board safed/bर्फ par dhul jata tha — gehra neela,
   YOU row sona+navy (purana transparent+yellow !important yahan haarta hai) */
.ks-root .ks-board{background:rgba(16,58,128,.82)!important;border-color:rgba(255,255,255,.9)!important}
.ks-root .ks-board-row:nth-child(even){background:rgba(255,255,255,.09)!important}
.ks-root .ks-board .ks-board-me{background:linear-gradient(180deg,#FDE047,#F5B921)!important;color:#17365D!important;text-shadow:none!important}
.ks-root .ks-board .ks-board-me .ks-board-name,.ks-root .ks-board .ks-board-me b{color:#17365D!important}
@media (max-width:700px){.ks-root .ks-board{width:152px!important}}
@media (max-width:640px){.ks-root .ks-board{width:148px!important}}
/* centre stack board/icons ke beech hi rahe: crown board me dikhta hai,
   chhoti screen par status sirf icon (text wrap karke timer neeche dhakelta tha) */
@media (max-width:900px){
 .ks-root .ks-crown-chip{display:none!important}
 .ks-root .ks-hud-centre{flex-wrap:nowrap!important;max-width:max(190px,calc(100vw - 316px - env(safe-area-inset-left) - env(safe-area-inset-right)))!important}
}
@media (max-width:700px){
 .ks-root .ks-status-chip small{display:none!important}
 .ks-root .ks-status-chip{gap:5px!important;padding:4px 8px!important}
}
/* countdown naam coach ke peeche kata tha — coach GO ke baad hi */
.ks-root.ks-counting .ks-coach{display:none!important}
@media (max-width:700px){
 .ks-root .ks-coach{max-width:min(42vw,300px)!important;font-size:12px!important;padding:6px 12px!important}
}
/* octo/beast chip board+speed ke neeche left (pehle bottom:196 board par baithta tha) */
@media (orientation:landscape){
 .ks-root .ks-octo-chip{top:calc(224px + env(safe-area-inset-top))!important;bottom:auto!important;left:calc(12px + env(safe-area-inset-left))!important;right:auto!important;transform:none!important;font-size:13px!important;padding:2px 12px 2px 5px!important;max-width:min(46vw,280px)!important}
 .ks-root .ks-octo-chip img{height:24px!important}
}
@media (orientation:landscape) and (max-height:360px){
 .ks-root .ks-octo-chip{top:calc(210px + env(safe-area-inset-top))!important;font-size:11.5px!important;padding:2px 8px 2px 3px!important;max-width:148px!important;gap:5px!important}
 .ks-root .ks-octo-chip img{height:20px!important}
}
/* banner: lamba text (GIFT Lv3) chhoti screen par kata/wrap na ho */
.ks-root .ks-banner{max-width:calc(100vw - 16px - env(safe-area-inset-left) - env(safe-area-inset-right));margin:0 auto;text-wrap:balance}
@media (max-width:640px){.ks-root .ks-banner{font-size:clamp(20px,5vw,28px)!important}}
/* toast 2-line ho to feed/banner neeche sarak jayein, upar chipke nahi */
@media (max-height:500px){
 .ks-root:has(.ks-toast) .ks-feed{top:calc(116px + env(safe-area-inset-top))!important}
 .ks-root:has(.ks-toast) .ks-banner{top:calc(170px + env(safe-area-inset-top))!important}
 .ks-root:has(.ks-toast) .ks-banner-netwarn{top:clamp(calc(300px + env(safe-area-inset-top)),46%,380px)!important}
}
/* 568x320: netwarn/status + banner screen ke andar hi rahein, neeche kate nahi */
@media (max-height:360px){
 .ks-root>div[role="status"]:not(.ks-coach){top:calc(214px + env(safe-area-inset-top))!important}
 .ks-root .ks-banner.ks-banner-netwarn{top:calc(248px + env(safe-area-inset-top))!important;font-size:22px!important}
}
/* tablet/tall touch: JUMP steer-r se, weapon-name TURBO pedal se clear */
@media (pointer:coarse) and (min-height:501px){
 .ks-root .ks-jump-btn{right:calc(214px + env(safe-area-inset-right))!important}
 .ks-root .ks-weapon-wrap{bottom:calc(20px + 76px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
}
/* control-size 70-130%: bagal wale button scale ke hisaab se sarakte hain,
   100% par purani jagah bilkul wahi (formula 100% = purana number) */
@media (pointer:coarse) and (max-height:500px) and (max-width:1024px){
 .ks-root .ks-steer-r{left:calc(18px + 68px*var(--ks-ctl,1) + env(safe-area-inset-left))!important}
 .ks-root .ks-pedal-l,.ks-root .ks-drift-btn{left:calc(28px + 136px*var(--ks-ctl,1) + env(safe-area-inset-left))!important}
 .ks-root .ks-drift-btn{bottom:calc(18px + 50px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-jump-btn{right:calc(18px + 192px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;bottom:calc(14px + 54px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{bottom:calc(18px + 54px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
}
@media (pointer:coarse) and (orientation:portrait) and (max-width:620px){
 .ks-root .ks-steer-r{left:calc(18px + 60px*var(--ks-ctl,1) + env(safe-area-inset-left))!important}
 .ks-root .ks-pedal-l,.ks-root .ks-drift-btn{left:calc(26px + 120px*var(--ks-ctl,1) + env(safe-area-inset-left))!important}
 .ks-root .ks-drift-btn{bottom:calc(18px + 48px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-jump-btn{right:calc(18px + 184px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;bottom:calc(16px + 52px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{bottom:calc(16px + 52px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
}
/* toast/coach pop animation translateX(-50%) kha jata tha — chip right jump karke
   FPS/minimap par chadhta tha; centre wala pop alag */
@keyframes ks-pop-c{from{transform:translateX(-50%) scale(.7);opacity:0}to{transform:translateX(-50%) scale(1);opacity:1}}
.ks-root .ks-toast,.ks-root .ks-coach{animation:ks-pop-c .3s ease}
@media (max-width:700px){
 .ks-root .ks-toast{max-width:max(190px,calc(100vw - 336px - env(safe-area-inset-left) - env(safe-area-inset-right)))!important;font-size:13px!important;padding:4px 10px!important}
 .ks-root .ks-feed{max-width:max(190px,calc(100vw - 336px - env(safe-area-inset-left) - env(safe-area-inset-right)))!important}
}
/* keyboard focus dikhe; reduced-motion par banner/toast/coach hilna band */
.ks-root button:focus-visible,.ks-root a:focus-visible{outline:3px solid #F5B921!important;outline-offset:2px}
@media (prefers-reduced-motion:reduce){
 .ks-root .ks-banner,.ks-root .ks-toast,.ks-root .ks-feed-row,.ks-root .ks-coach-pulse,.ks-root .ks-timer-low{animation:none!important}
}
/* ===== 29 Dec CONTROLS FINAL (Vikash voice): real Smash Karts mobile layout =====
   LEFT+RIGHT dono bottom-left bade | BRAKE+TURBO dono bottom-right bade pedals |
   FIRE gol bada TURBO ke upar | DRIFT steer ke upar | JUMP brake ke upar.
   Pehle: steer 68px, brake 104x50 left-center me, turbo 116x54 — chhote, khelna mushkil.
   Positions --ks-ctl scale ke hisaab se sarakti hain (70-130% par chipke nahi). */
.ks-root .ks-steer-btn,.ks-root .ks-pedal,.ks-root .ks-drift-btn,.ks-root .ks-jump-btn,.ks-root .ks-weapon-wrap .ks-weapon-btn,.ks-root .ks-reserve-btn{touch-action:none!important;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
.ks-root .ks-steer-btn{transform-origin:bottom left!important;border-radius:24px!important}
.ks-root .ks-steer-btn svg{width:58%!important;height:58%!important}
.ks-root .ks-pedal{transform-origin:bottom right!important;border-radius:22px!important;flex-direction:column!important;gap:1px}
.ks-root .ks-pedal b{font-size:19px!important;font-weight:900;letter-spacing:.04em;margin-top:0!important}
.ks-root .ks-pedal small{font-size:9px!important}
.ks-root .ks-drift-btn{transform-origin:bottom left!important}
.ks-root .ks-jump-btn{transform-origin:bottom right!important}
@media (any-pointer:coarse){
 .ks-root .ks-steer-btn,.ks-root .ks-pedal,.ks-root .ks-drift-btn,.ks-root .ks-jump-btn,.ks-root .ks-weapon-wrap .ks-weapon-btn,.ks-root .ks-reserve-btn{opacity:.82!important}
 .ks-root .ks-steer-btn:active,.ks-root .ks-pedal:active,.ks-root .ks-drift-btn:active,.ks-root .ks-jump-btn:active,.ks-root .ks-weapon-wrap .ks-weapon-btn:active,.ks-root .ks-reserve-btn:active{opacity:1!important}
}
/* tablet / tall touch landscape */
@media (pointer:coarse) and (min-height:501px) and (orientation:landscape){
 .ks-root .ks-steer-btn{width:92px!important;height:92px!important;bottom:calc(16px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-steer-l{left:calc(16px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-steer-r{left:calc(28px + 92px*var(--ks-ctl,1) + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-pedal{bottom:calc(16px + env(safe-area-inset-bottom))!important;height:84px!important}
 .ks-root .ks-pedal-r{right:calc(16px + env(safe-area-inset-right))!important;left:auto!important;width:144px!important}
 .ks-root .ks-pedal-l{right:calc(28px + 144px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;left:auto!important;width:128px!important}
 .ks-root .ks-drift-btn{width:68px!important;height:68px!important;left:calc(28px + 92px*var(--ks-ctl,1) + env(safe-area-inset-left))!important;right:auto!important;bottom:calc(28px + 92px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-jump-btn{width:68px!important;height:68px!important;right:calc(58px + 174px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(28px + 84px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{width:96px!important;right:calc(16px + env(safe-area-inset-right))!important;bottom:calc(28px + 84px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap .ks-weapon-btn{width:92px!important;height:92px!important;min-width:92px!important;min-height:92px!important}
 .ks-root .ks-reserve-btn{position:absolute!important;right:calc(100% + 10px)!important;left:auto!important;bottom:10px!important}
}
/* phone landscape (844x390, 667x375, 360h tak): sab bade, HUD se clear */
@media (max-height:500px) and (max-width:1024px){
 .ks-root .ks-steer-btn{width:88px!important;height:88px!important;bottom:calc(12px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-steer-l{left:calc(12px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-steer-r{left:calc(24px + 88px*var(--ks-ctl,1) + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-pedal{bottom:calc(12px + env(safe-area-inset-bottom))!important;height:76px!important}
 .ks-root .ks-pedal-r{right:calc(12px + env(safe-area-inset-right))!important;left:auto!important;width:132px!important}
 .ks-root .ks-pedal-l{right:calc(24px + 132px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;left:auto!important;width:118px!important}
 .ks-root .ks-drift-btn{width:60px!important;height:60px!important;left:calc(24px + 88px*var(--ks-ctl,1) + env(safe-area-inset-left))!important;right:auto!important;bottom:calc(24px + 88px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-jump-btn{width:60px!important;height:60px!important;right:calc(53px + 161px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(24px + 76px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{width:88px!important;right:calc(12px + env(safe-area-inset-right))!important;bottom:calc(24px + 76px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap .ks-weapon-btn{width:84px!important;height:84px!important;min-width:84px!important;min-height:84px!important}
 .ks-root .ks-weapon-name{display:none!important}
 .ks-root .ks-reserve-btn{position:absolute!important;right:calc(100% + 8px)!important;left:auto!important;bottom:8px!important;min-height:38px!important;max-width:108px!important}
 .ks-root .ks-coach{bottom:calc(158px + env(safe-area-inset-bottom))!important;max-width:min(40vw,420px)!important}
}
/* phone portrait (root rotate landscape frame): wahi cluster, thoda chhota */
@media (orientation:portrait) and (max-width:620px){
 .ks-root .ks-steer-btn{width:80px!important;height:80px!important;bottom:calc(12px + env(safe-area-inset-bottom))!important}
 .ks-root .ks-steer-l{left:calc(12px + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-steer-r{left:calc(24px + 80px*var(--ks-ctl,1) + env(safe-area-inset-left))!important;right:auto!important}
 .ks-root .ks-pedal{bottom:calc(12px + env(safe-area-inset-bottom))!important;height:70px!important}
 .ks-root .ks-pedal-r{right:calc(12px + env(safe-area-inset-right))!important;left:auto!important;width:122px!important}
 .ks-root .ks-pedal-l{right:calc(24px + 122px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;left:auto!important;width:108px!important}
 .ks-root .ks-drift-btn{width:56px!important;height:56px!important;left:calc(24px + 80px*var(--ks-ctl,1) + env(safe-area-inset-left))!important;right:auto!important;bottom:calc(24px + 80px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-jump-btn{width:56px!important;height:56px!important;right:calc(50px + 148px*var(--ks-ctl,1) + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(24px + 70px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap{width:80px!important;right:calc(12px + env(safe-area-inset-right))!important;bottom:calc(24px + 70px*var(--ks-ctl,1) + env(safe-area-inset-bottom))!important}
 .ks-root .ks-weapon-wrap .ks-weapon-btn{width:76px!important;height:76px!important;min-width:76px!important;min-height:76px!important}
 .ks-root .ks-weapon-name{display:none!important}
 .ks-root .ks-reserve-btn{position:absolute!important;right:calc(100% + 8px)!important;left:auto!important;bottom:6px!important;min-height:36px!important;max-width:104px!important}
}
/* ===== 29 Dec BUTTONS FINAL (Vikash voice, reference gpt-gameplay-1..4) =====
   LEFT steer left side bada gol, uske NEECHE BRAKE pedal bottom-left.
   RIGHT steer right side bada gol, uske NEECHE GAS/TURBO pedal bottom-right.
   FIRE right steer ke bagal (andar ki taraf), thumb ke paas, ooncha nahi.
   Design apna: navy-gold gol steer, gulabi BRAKE / hara TURBO pedal. */
.ks-root{--btn-steer:88px;--btn-pedal-w:132px;--btn-pedal-h:62px;--btn-fire:84px;--btn-small:60px;--btn-edge:12px;--btn-center:22px}
@media (pointer:coarse) and (min-height:501px) and (orientation:landscape){
 .ks-root{--btn-steer:92px;--btn-pedal-w:144px;--btn-pedal-h:68px;--btn-fire:88px;--btn-small:64px;--btn-edge:16px;--btn-center:26px}
}
@media (orientation:portrait) and (max-width:620px){
 .ks-root{--btn-steer:84px;--btn-pedal-w:124px;--btn-pedal-h:60px;--btn-fire:80px;--btn-small:56px;--btn-edge:12px;--btn-center:20px}
}
.ks-root .ks-steer-btn{width:var(--btn-steer)!important;height:var(--btn-steer)!important;border-radius:50%!important;background:radial-gradient(circle at 35% 30%,rgba(64,110,190,.92),rgba(13,32,78,.94) 68%)!important;border:3px solid rgba(245,185,33,.95)!important;color:#fff!important;box-shadow:0 8px 22px rgba(4,32,96,.45),inset 0 2px 0 rgba(255,255,255,.35)!important;bottom:calc(var(--btn-edge) + var(--btn-pedal-h)*var(--ks-ctl,1) + 10px + env(safe-area-inset-bottom))!important}
.ks-root .ks-steer-l{left:calc(var(--btn-edge) + var(--btn-center)*var(--ks-ctl,1) + env(safe-area-inset-left))!important;right:auto!important;transform-origin:bottom left!important}
.ks-root .ks-steer-r{right:calc(var(--btn-edge) + var(--btn-center)*var(--ks-ctl,1) + env(safe-area-inset-right))!important;left:auto!important;transform-origin:bottom right!important}
.ks-root .ks-pedal{width:var(--btn-pedal-w)!important;height:var(--btn-pedal-h)!important;bottom:calc(var(--btn-edge) + env(safe-area-inset-bottom))!important;border-radius:20px!important;border:3px solid rgba(255,255,255,.9)!important;box-shadow:0 8px 20px rgba(4,32,96,.4),inset 0 2px 0 rgba(255,255,255,.45)!important;color:#fff!important}
.ks-root .ks-pedal-l{left:calc(var(--btn-edge) + env(safe-area-inset-left))!important;right:auto!important;transform-origin:bottom left!important;background:linear-gradient(160deg,rgba(255,122,150,.96),rgba(214,40,80,.96))!important}
.ks-root .ks-pedal-r{right:calc(var(--btn-edge) + env(safe-area-inset-right))!important;left:auto!important;transform-origin:bottom right!important;background:linear-gradient(160deg,rgba(74,222,128,.96),rgba(22,163,74,.96))!important}
.ks-root .ks-pedal b{font-size:20px!important}
.ks-root .ks-drift-btn{width:var(--btn-small)!important;height:var(--btn-small)!important;left:calc(var(--btn-edge) + (var(--btn-center) + var(--btn-steer))*var(--ks-ctl,1) + 12px + env(safe-area-inset-left))!important;right:auto!important;bottom:calc(var(--btn-edge) + var(--btn-pedal-h)*var(--ks-ctl,1) + 10px + env(safe-area-inset-bottom))!important;transform-origin:bottom left!important}
.ks-root .ks-weapon-wrap{width:var(--btn-fire)!important;right:calc(var(--btn-edge) + (var(--btn-center) + var(--btn-steer))*var(--ks-ctl,1) + 12px + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(var(--btn-edge) + var(--btn-pedal-h)*var(--ks-ctl,1) + 10px + env(safe-area-inset-bottom))!important}
.ks-root .ks-weapon-wrap .ks-weapon-btn{width:var(--btn-fire)!important;height:var(--btn-fire)!important;min-width:var(--btn-fire)!important;min-height:var(--btn-fire)!important;border-radius:50%!important;border:3px solid rgba(245,185,33,.95)!important;box-shadow:0 8px 22px rgba(4,32,96,.45)!important}
.ks-root .ks-jump-btn{width:var(--btn-small)!important;height:var(--btn-small)!important;right:calc(var(--btn-edge) + (var(--btn-center) + var(--btn-steer))*var(--ks-ctl,1) + 24px + env(safe-area-inset-right))!important;left:auto!important;bottom:calc(var(--btn-edge) + (var(--btn-pedal-h) + var(--btn-steer))*var(--ks-ctl,1) + 20px + env(safe-area-inset-bottom))!important;transform-origin:bottom right!important}
.ks-root .ks-reserve-btn{position:absolute!important;right:calc(100% + 8px)!important;left:auto!important;bottom:8px!important;min-height:38px!important;max-width:108px!important}
.ks-root .ks-coach{bottom:calc(var(--btn-edge) + (var(--btn-pedal-h) + var(--btn-steer))*var(--ks-ctl,1) + 24px + env(safe-area-inset-bottom))!important}
`;
const SKINS = CHARACTERS.map((c) => ({ name: `${c.name} · ${c.kart}`, color: c.paint, img: "" }));
const SKIN_PRICES = [0, 150, 200, 250, 300, 400];
const GARAGE_TABS = ["Karts", "Wheels", "Weapons"] as const;
const WEAPON_IMG: Record<string, string> = { rocket: "/kart/weapon-rocket.png", mine: "/kart/weapon-mine.png", mg: "/kart/weapon-mg.png", dhol: "/kart/weapon-bomb.png", shield: "/kart/weapon-shield.png", star: "/kart/weapon-star.png" };
const WHEELS = [
  { name: "Classic", color: "#ffffff", price: 0 }, { name: "Gold", color: "#FFC400", price: 120 },
  { name: "Neon", color: "#00E5FF", price: 200 }, { name: "Candy", color: "#FF4D8D", price: 300 },
];
const BOT_NAMES = CHARACTERS.map((c) => c.name); /* exact list name: sir ke upar = leaderboard = garage */
type Difficulty = "Easy" | "Medium" | "Hard" | "Extreme";
/* bot top-speed player cruise (365 x 0.85-0.88) se upar nahi — pehle
   Hard/Extreme 1.02/1.10 throttle-1 bots bina gas wale player ko hamesha
   catch-up kar lete the (comeback speed feel). Extreme = player max barabar. */
/* aasan/kathin farak saaf: speed+aim+fireGap+react+dmg sab mein bada gap.
   aimErr pehle Hard 0.10/Extreme 0.05 tha — bot auto-aim lagbhag perfect
   lagta tha, isliye sab level par badhaya (bug 46/97). */
const DIFF: Record<Difficulty, { speed: number; aimErr: number; fireGap: number; react: number; dmg: number }> = {
  Easy: { speed: 0.68, aimErr: 0.55, fireGap: 2.8, react: 0.60, dmg: 0.35 },
  Medium: { speed: 0.78, aimErr: 0.40, fireGap: 2.2, react: 0.45, dmg: 0.45 },
  Hard: { speed: 0.92, aimErr: 0.20, fireGap: 1.15, react: 0.22, dmg: 0.80 },
  Extreme: { speed: 1.0, aimErr: 0.13, fireGap: 0.85, react: 0.15, dmg: 1.0 },
};
/* ===== HEALTH / DAMAGE BALANCE (HP 100, original jaisa) =====
   Pehle rocket 34 / bomb 45 base par player x1.3 = 44/58, aur 2x surge
   par bomb 90-117 = ek-hit KO. Ab DMG hi asal number hai (player ka
   chhupa x1.3 hata): rocket 25 (4 hit KO), bomb 30 centre / ~14 kinara
   (splash falloff), dhol 28 close / ~17 kinara, mg 5/goli, ram 14.
   Surge (2x) par bhi bomb 60 / rocket 50 — full HP se ek-hit KO kabhi
   nahi, aur DMG_CAP 60 har single hit ki hard ceiling hai.
   Bot->player par DIFF.dmg + intake cap pehle jaisa (difficulty wahi
   se aati hai); bot->bot ab full DMG leta hai warna bots aapas me
   KO hi nahi kar paate the (Medium par rocket sirf ~15 padta tha). */
const DMG = { rocket: 25, bomb: 30, dhol: 28, mg: 5, ram: 14, beastRam: 18 };
const DMG_CAP = 60;
const REPAIR_HP = [30, 35, 40]; /* pehle 55/65/75 — ek gift aadhi se zyada health bhar deta tha */
const SHIELD_ABSORB = 35; /* loot shield ka pool: itna damage rok kar tootega */
const SHIELD_ABSORB_SMALL = 25; /* respawn / comeback / octo shield */
type Weapon = "none" | "rocket" | "mine" | "mg" | "dhol";
type PickupKind = "rocket" | "mine" | "mg" | "dhol" | "shield" | "boost" | "magnet" | "repair" | "surprise";
const PICK_COLOR: Record<PickupKind, string> = {
  rocket: "#FF5A3C", mine: "#F5B921", mg: "#FF4D8D", dhol: "#FB923C", shield: "#FDE047",
  boost: "#A3E635", magnet: "#C084FC", repair: "#FF4757", surprise: "#FFD700",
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
  weapon: Weapon; ammo: number; reserve: Weapon; reserveAmmo: number; swapHeld: boolean; swapCd: number; shieldT: number; shieldHp: number; boostT: number; magnetT: number; octoT: number; beastT: number;
  fireCd: number; ramCd: number; hornCd: number; emote: number; emoteT: number;
  driftT: number; driftCharge: number; streak: number; streakT: number;
  input: Input; aiT: number; aiMx: number; aiMy: number; aiFire: boolean; aiDrift: boolean;
  strafe: number; stuckT: number; jumpHeld: boolean; portalCd: number; lastX: number; lastZ: number; wheelSpin: number;
  smMx: number; smMy: number; smSteer: number; smThrottle: number; smGas: number; driftBlend: number; unstuckT: number; unstuckA: number;
  kbx: number; kbz: number; hurtT: number; coyote: number; jumpBuffer: number; prevGroundY: number; lootBag: PickupKind[]; lootCount: number; lootTier: number;
  px: number; pz: number; py: number; pangle: number; emptyCd: number; recentWeapons: string[]; intakeT: number; intakeDmg: number; chunkT: number; chunkDmg: number;
  graceT: number; skill: number; brakeT: number; rescueT: number; stuckN: number; stuckWin: number; /* respawn grace / per-bot skill / brake-hold / bridge-rescue / unstuck escalation */
};
type Proj = { x: number; z: number; y: number; vx: number; vz: number; vy: number; kind: "bullet" | "rocket" | "mine"; owner: number; life: number; angle: number; dmg: number; lvl: number; armT: number }; /* armT: bomb arm delay, 0 = armed */ /* lvl = firing kart ka floor (mine floor-lock) */
type Pickup = { x: number; z: number; y: number; lvl: number; hx: number; hz: number; hlvl: number; kind: PickupKind; hkind: PickupKind; active: boolean; respawnT: number }; /* hkind = home kind: respawn reroll se repair box hamesha ke liye repair nahi banta */
type Ev = { k: string; x?: number; z?: number; y?: number; r?: number; a?: number; b?: number; amt?: number; text?: string; color?: string }; /* amt = hit/shieldhit/heal ka asal HP number (floating label ke liye) */
type Member = { id: string; name: string; char?: number; level?: number };
type RosterEntry = { id: string; name: string; bot: boolean; char?: number; level?: number };
type ViewKart = {
  idx: number; name: string; color: string; x: number; z: number; y: number; angle: number;
  hp: number; alive: boolean; kills: number; deaths: number; dmg: number; weapon: Weapon; ammo: number; reserve: Weapon; reserveAmmo: number; lvl: number;
  shield: boolean; boost: boolean; magnet: boolean; drift: boolean; emote: number; speed: number; steer: number; octo: boolean; beast: boolean;
  vy: number; lateral: number; grounded: boolean; respawn: number; fireCd: number; octoT: number; beastT: number;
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
      Wl(-900, 0, 72, 240, 1), Wl(900, 0, 72, 240, 1), /* deck side-gap 125->134: tang nahi */
      Wl(-350, 0, 200, 84, 2), Wl(350, 0, 200, 84, 2), /* tunnel side-gap 112->125 */
    ],
    picks: [
      PK(-1350, 0, 0, "rocket"), PK(1350, 0, 0, "mine"), PK(-450, 1350, 0, "mg"), PK(-500, 650, 0, "dhol"), PK(500, -650, 0, "shield"),
      PK(-900, -950, 1, "rocket"), PK(900, 950, 1, "mine"), PK(450, -950, 1, "mg"), PK(-450, 950, 1, "boost"), PK(900, -450, 1, "repair"), PK(-900, 450, 1, "magnet"),
      PK(-580, 0, 2, "rocket"), PK(580, 0, 2, "mg"), PK(0, 0, 2, "surprise"),
      PK(0, -520, 0, "boost"), PK(0, 520, 0, "mg"), PK(-520, 0, 0, "shield"), PK(520, 0, 0, "rocket"), /* maidan centre loot: khaali beech bhara */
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
    pal: { deck: "#2E6FB8", deckTop: "#BFE0F7", rail: "#FFFFFF", ramp: "#CFE8FA", tunnel: "#1E3A5F", tunWall: "#2B4C7E", roof: "#DCEFFB", block: "#37C978", accent: "#FFC400", pillar: "#FFFFFF" }, /* ice-blue, blown-white nahi */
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
      PK(0, -1250, 0, "boost"), PK(700, 1250, 0, "mg"), PK(-700, 150, 0, "shield"), PK(1050, 850, 0, "rocket"), /* khaali quadrant loot */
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
    pal: { deck: "#B45309", deckTop: "#E8A85C", rail: "#FDE68A", ramp: "#E8A85C", tunnel: "#3A2A1A", tunWall: "#78350F", roof: "#C99A5B", block: "#B45309", accent: "#FBBF24", pillar: "#FDE68A" },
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
      PK(0, -1250, 0, "boost"), PK(900, -1250, 0, "mg"), PK(-700, 1250, 0, "shield"), PK(700, 1250, 0, "rocket"), /* khaali quadrant loot */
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
    pal: { deck: "#F2D0E0", deckTop: "#FFF7FA", rail: "#FFFFFF", ramp: "#F6C9DC", tunnel: "#4A2438", tunWall: "#C98AA8", roof: "#FBE7F0", block: "#F2D0E0", accent: "#F2A7C3", pillar: "#FFF1F2" }, /* halka pink-cream */
  },
};
/* Arena shrink: teeno map ke saare XZ coords/size ek hi scale se — deck,
   tunnel, ramp, walls, blocks, gift spots, spawns, bot nodes sab consistent.
   Kart size/speed wahi, isliye ladai paas-paas + loot denser. Ramp slope
   ~16deg -> ~18.7deg (height wahi, lambai 0.85x). Physics bounds HALF se
   aata hai, isliye alag se kuch nahi badalna. */
for (const m of Object.values(MAPS)) {
  for (const sg of m.segs) { sg.x *= ARENA_SCALE; sg.z *= ARENA_SCALE; sg.w *= ARENA_SCALE; sg.d *= ARENA_SCALE; }
  for (const w of [...m.walls, ...m.blocks]) { w.x *= ARENA_SCALE; w.z *= ARENA_SCALE; w.w *= ARENA_SCALE; w.d *= ARENA_SCALE; }
  for (const pk of m.picks) { pk.x *= ARENA_SCALE; pk.z *= ARENA_SCALE; }
  m.spawns = m.spawns.map(([x, z]) => [x * ARENA_SCALE, z * ARENA_SCALE] as [number, number]);
  for (const nd of m.nodes) { nd.x *= ARENA_SCALE; nd.z *= ARENA_SCALE; }
}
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

/* --- Online transport: MQTT over WSS, host-authoritative. Default public
   brokers; a server-signed token (app/api/kart/token) is presented as MQTT
   credentials and enforced when a private broker is configured server-side. --- */
const BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
function brokerList() {
  try {
    const o = localStorage.getItem("playridge:kart-broker") || localStorage.getItem("playridge:ludo-broker");
    if (o) return [o, ...BROKERS];
  } catch {}
  return BROKERS;
}
/* Broker rendezvous: room code ka pehla character primary broker hai
   ("1".."3"), par code/topic broker badalne par KABHI nahi badalta. Sab peers
   code se same deterministic order nikaalte hain (primary, phir rotation me
   baaki) — broker mare to host agle par jata hai aur purane code wala guest
   bhi welcome na milne par agla broker search karke wahi room dhoondh leta
   hai. Pehle host code digit badal deta tha, purane code wale guests dead
   broker par pinned reh jaate the. */
function preferredBroker(): number {
  try {
    const o = localStorage.getItem("playridge:kart-broker") || localStorage.getItem("playridge:ludo-broker");
    const i = o ? BROKERS.indexOf(o) : -1;
    if (i >= 0) return i;
  } catch {}
  /* no stored preference: spread new rooms across brokers instead of every
     room hammering broker 1 first (the code digit carries the choice) */
  return Math.floor(Math.random() * BROKERS.length);
}
const brokerFromCode = (code: string): number | null => brokerIdxFromCode(code, BROKERS.length);
type MqttAuth = { username: string; password: string; clientId: string };
class MiniMqtt {
  /* try-order of BROKERS indices (deterministic from room code); null =
     custom/local broker list. Code/topic stay fixed across fallback. */
  brokerOrderIdx: number[] | null = null;
  customUrl: string | null = null; /* server-configured private broker */
  auth: MqttAuth | null = null; /* server-signed token as MQTT password */
  authRequired = false; /* private broker: no anonymous retry */
  onBroker: (brokerIdx: number) => void = () => {}; /* last-good broker */
  private gen = 0; /* stale socket ke late onerror/onclose nayi attempt ko na marein */
  ws: WebSocket | null = null; buf = new Uint8Array(0); ping: ReturnType<typeof setInterval> | null = null;
  onMsg: (topic: string, payload: string) => void = () => {};
  onOpen: () => void = () => {}; onFail: () => void = () => {}; onClose: () => void = () => {}; closed = false;
  failTimer: ReturnType<typeof setTimeout> | null = null;
  private urls(): { url: string; brokerIdx: number }[] {
    if (this.customUrl) return [{ url: this.customUrl, brokerIdx: -1 }];
    if (this.brokerOrderIdx) return this.brokerOrderIdx.map((i) => ({ url: BROKERS[i], brokerIdx: i }));
    return brokerList().map((url) => ({ url, brokerIdx: BROKERS.indexOf(url) }));
  }
  connect(idx = 0, anonymousRetry = false) {
    const list = this.urls(); if (idx >= list.length) { this.onFail(); return; }
    const target = list[idx];
    const gen = ++this.gen;
    const ws = new WebSocket(target.url, "mqtt");
    ws.binaryType = "arraybuffer"; this.ws = ws;
    let opened = false;
    const failTimer = setTimeout(() => { if (!opened && !this.closed && gen === this.gen) { try { ws.close(); } catch {} this.connect(idx + 1); } }, 5000);
    this.failTimer = failTimer;
    ws.onopen = () => {
      const enc = (s: string) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
      const auth = anonymousRetry ? null : this.auth;
      /* connect flags: clean-session 2 | username 0x80 | password 0x40 */
      const vh = [...enc("MQTT"), 4, auth ? 0xc2 : 2, 0, 60];
      const pl = [...enc(auth?.clientId || "playridge-kart-" + Math.random().toString(36).slice(2, 10)),
        ...(auth ? [...enc(auth.username), ...enc(auth.password)] : [])];
      ws.send(new Uint8Array(this.packet(0x10, [...vh, ...pl])));
    };
    ws.onmessage = (e) => {
      if (gen !== this.gen) return; /* purani socket ka packet */
      const data = new Uint8Array(e.data as ArrayBuffer);
      const merged = new Uint8Array(this.buf.length + data.length);
      merged.set(this.buf); merged.set(data, this.buf.length); this.buf = merged;
      for (;;) {
        const pkt = this.readPacket(); if (!pkt) break;
        if (pkt.type === 2) {
          if (pkt.body[1] !== 0) { /* CONNACK refused (rc!=0): "connected" mat mano.
               Public broker token credentials reject kare to isi broker par ek
               anonymous retry (private/authRequired par nahi), phir agla broker. */
            clearTimeout(failTimer); try { ws.close(); } catch {}
            if (!this.closed && gen === this.gen) {
              if (this.auth && !anonymousRetry && !this.authRequired) this.connect(idx, true);
              else this.connect(idx + 1);
            }
            return;
          }
          opened = true; clearTimeout(failTimer); this.ping = setInterval(() => { try { ws.send(new Uint8Array([0xc0, 0])); } catch {} }, 30000);
          if (target.brokerIdx >= 0) this.onBroker(target.brokerIdx);
          this.onOpen();
        }
        else if (pkt.type === 3) {
          const tl = (pkt.body[0] << 8) | pkt.body[1];
          const topic = new TextDecoder().decode(pkt.body.slice(2, 2 + tl));
          const payload = new TextDecoder().decode(pkt.body.slice(2 + tl));
          this.onMsg(topic, payload);
        }
      }
    };
    ws.onerror = () => { if (!opened && !this.closed && gen === this.gen) { clearTimeout(failTimer); this.connect(idx + 1); } };
    ws.onclose = () => { if (gen !== this.gen) return; if (this.ping) clearInterval(this.ping); clearTimeout(failTimer); if (opened && !this.closed) this.onClose(); };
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
    if (this.ws?.readyState !== 1) return; /* CONNECTING par send = silent drop tha */
    const enc = (s: string) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    try { this.ws.send(new Uint8Array(this.packet(0x82, [0, 1, ...enc(topic), 0]))); } catch {}
  }
  publish(topic: string, msg: string) {
    if (this.ws?.readyState !== 1) return;
    const enc = (s: string) => { const b = new TextEncoder().encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    try { this.ws.send(new Uint8Array(this.packet(0x30, [...enc(topic), ...new TextEncoder().encode(msg)]))); } catch {}
  }
  close() { this.closed = true; this.gen++; if (this.ping) clearInterval(this.ping); this.ping = null; if (this.failTimer) clearTimeout(this.failTimer); this.failTimer = null; try { this.ws?.close(); } catch {} this.ws = null; }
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
function makeKart(idx: number, e: RosterEntry, map: MapId, botOrdinal = idx): Kart { /* personality/skill BOT ordinal se: roster idx se hunter+skill1.15 hamesha slot0 (player/host) ko milta tha, bots mein hunter aata hi nahi tha */
  const [sx, sz] = MAPS[map].spawns[idx % TOTAL];
  /* personality+skill MIX (bug 97): pehle 4/6 aggressive the, sab ek jaise.
     Ab 2 aggressive + 1 hunter + 1 camper + 2 coward, aur har bot ki apni
     skill (0.6 kamzor .. 1.25 tez) speed/aim/fire/react/damage par lagti hai. */
  const pers: Personality[] = ["hunter", "coward", "aggressive", "camper", "aggressive", "coward"];
  const skills = [1.15, 0.6, 0.95, 0.75, 1.25, 0.85];
  return {
    idx, id: e.id, name: e.name, color: KART_COLORS[idx % TOTAL], bot: e.bot,
    personality: e.bot ? pers[botOrdinal % pers.length] : "human",
    x: sx, z: sz, y: 0, vy: 0, vx: 0, vz: 0, lvl: 0, grounded: true,
    angle: Math.atan2(-sz, -sx), steer: 0,
    hp: 100, alive: true, respawnT: 0, kills: 0, deaths: 0, dmgDealt: 0,
    weapon: "none", ammo: 0, reserve: "none", reserveAmmo: 0, swapHeld: false, swapCd: 0, shieldT: 3, shieldHp: 25, boostT: 0, magnetT: 0, octoT: 0, beastT: 0, /* spawn shield visual+pool pehle frame se */
    fireCd: 0, ramCd: 0, hornCd: 0, emote: -1, emoteT: 0,
    driftT: 0, driftCharge: 0, streak: 0, streakT: 0,
    input: blankInput(), aiT: Math.random() * 0.2, aiMx: 0, aiMy: 0, aiFire: false, aiDrift: false,
    strafe: Math.random() < 0.5 ? 1 : -1, stuckT: 0, lastX: 0, lastZ: 0, wheelSpin: 0,
    jumpHeld: false, portalCd: 0, smMx: 0, smMy: 0, smSteer: 0, smThrottle: 0, smGas: 0, driftBlend: 0, unstuckT: 0, unstuckA: 0, kbx: 0, kbz: 0, hurtT: 0, coyote: 0, jumpBuffer: 0, prevGroundY: 0, lootBag: [], lootCount: 0, lootTier: 0,
    px: sx, pz: sz, py: 0, pangle: Math.atan2(-sz, -sx), emptyCd: 0, recentWeapons: [], intakeT: 0, intakeDmg: 0, chunkT: -9, chunkDmg: 0,
    graceT: 3, skill: skills[botOrdinal % skills.length], brakeT: 0, rescueT: 0, stuckN: 0, stuckWin: 0,
  };
}
function createSim(roster: RosterEntry[], diff: Difficulty, duration: MatchLength = RACE_TIME, map: MapId = "snow"): Sim {
  /* gifts har level par: ground + flyover + tunnel (surprise bhi ek level par) */
  const pickups: Pickup[] = MAPS[map].picks.map((p) => ({ x: p.x, z: p.z, y: lvlY(p.l), lvl: p.l, hx: p.x, hz: p.z, hlvl: p.l, kind: p.kind, hkind: p.kind, active: true, respawnT: 0 }));
  /* pehla gift har spawn ke saamne (centre ki taraf) — race shuru hote hi loot */
  for (const [sx, sz] of MAPS[map].spawns) {
    const dl = Math.hypot(sx, sz) || 1, gx = sx - (sx / dl) * 250, gz = sz - (sz / dl) * 250;
    pickups.push({ x: gx, z: gz, y: 0, lvl: 0, hx: gx, hz: gz, hlvl: 0, kind: "rocket", hkind: "rocket", active: true, respawnT: 0 });
  }
  /* 23: gift density — pehle ~20 box poore 300m arena mein, nearest aksar
     60-91m door. Bot-graph nodes + edge midpoints (reachable routes) par
     extra gifts, centre-first, same-level 340 spacing, wall/block ke andar
     nahi; phir ground 500-grid + deck/tunnel centreline gifts, total cap
     60 — simulated nearest ground box median 22-24m (pehle 60-91m).
     Pehla ground extra laal REPAIR box hai (85: ground par heal spot). */
  {
    const m = MAPS[map], walls = allWalls(map);
    const cand: { x: number; z: number; l: Lvl }[] = m.nodes.map((n) => ({ x: n.x, z: n.z, l: n.l }));
    for (const [a, b] of m.edges) {
      const na = m.nodes[a], nb = m.nodes[b];
      if (na.l === nb.l) cand.push({ x: (na.x + nb.x) / 2, z: (na.z + nb.z) / 2, l: na.l });
    }
    const extra: { x: number; z: number; l: Lvl }[] = [];
    for (let gx = -1200; gx <= 1200; gx += 400)
      for (let gz = -1200; gz <= 1200; gz += 400) extra.push({ x: gx, z: gz, l: 0 });
    for (const sg of m.segs) {
      if (sg.k !== "deck" && sg.k !== "tunnel") continue;
      const L = Math.max(sg.w, sg.d), l: Lvl = sg.k === "deck" ? 1 : 2;
      for (let t = -L / 2 + 250; t <= L / 2 - 200; t += 500)
        extra.push({ x: sg.w >= sg.d ? sg.x + t : sg.x, z: sg.w >= sg.d ? sg.z : sg.z + t, l });
    }
    cand.push(...extra);
    const cycle: PickupKind[] = ["rocket", "mg", "mine", "dhol", "shield", "boost", "magnet"];
    let ci = 0, groundRepair = pickups.some((p) => p.kind === "repair" && p.lvl === 0);
    /* gift distance guarantee paas: centre-first bharne se kinare khaali
       reh jaate the (nearest gift 60m+). Ab farthest-point greedy: har
       baar woh valid spot jo maujooda same-level gifts se sabse door hai
       — poora arena cover, koi kona gift se door nahi. Spacing 300. */
    const valid = cand.filter((c) =>
      !walls.some((w) => wallApplies(w, c.l) && Math.abs(c.x - w.x) < w.w / 2 + 70 && Math.abs(c.z - w.z) < w.d / 2 + 70) &&
      !m.spawns.some(([qx, qz]) => c.l === 0 && dist2(c.x, c.z, qx, qz) < 220 ** 2) &&
      !(c.l === 0 && m.segs.some((sg) => (sg.k === "framp" || sg.k === "tramp") && inSeg(sg, c.x, c.z, 40))));
    while (pickups.length < 60) {
      let best: { x: number; z: number; l: Lvl } | null = null, bestD = 300 ** 2;
      for (const c of valid) {
        let md = Infinity;
        for (const q of pickups) if (q.lvl === c.l) md = Math.min(md, dist2(c.x, c.z, q.x, q.z));
        if (md > bestD) { bestD = md; best = c; }
      }
      if (!best) break;
      const c = best;
      const kind: PickupKind = c.l === 0 && !groundRepair ? "repair" : cycle[ci++ % cycle.length];
      if (kind === "repair") groundRepair = true;
      pickups.push({ x: c.x, z: c.z, y: lvlY(c.l), lvl: c.l, hx: c.x, hz: c.z, hlvl: c.l, kind, hkind: kind, active: true, respawnT: 0 });
    }
  }
  return {
    map, karts: (() => { let bi = 0; return roster.map((e, i) => makeKart(i, e, map, e.bot ? bi++ : i)); })(), projs: [], pickups,
    phase: "count", countT: 3.0, timeLeft: duration, elapsed: 0, duration,
    tadgaT: 0, tadgaStage: 0, firstBlood: false, events: [], diff,
  };
}
/* simple LOS: segment (x1,z1)->(x2,z2) apne level ki kisi wall/block AABB ko
   beech mein kaate toh blocked — splash/dhol deewar ke paar nahi lagta.
   Kinare ke 12% hisse ignore: blast wall-face par phate ya kart deewar se
   chipka ho toh galat block nahi; patli rail (26) bhi beech mein pakdi jaati hai. */
function losClear(map: MapId, x1: number, z1: number, x2: number, z2: number, lvl: number): boolean {
  const dx = x2 - x1, dz = z2 - z1;
  for (const w of allWalls(map)) {
    if (!wallApplies(w, lvl)) continue;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) { if (Math.abs(x1 - w.x) >= w.w / 2) continue; }
    else {
      const ta = (w.x - w.w / 2 - x1) / dx, tb = (w.x + w.w / 2 - x1) / dx;
      t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
    }
    if (Math.abs(dz) < 1e-9) { if (Math.abs(z1 - w.z) >= w.d / 2) continue; }
    else {
      const ta = (w.z - w.d / 2 - z1) / dz, tb = (w.z + w.d / 2 - z1) / dz;
      t0 = Math.max(t0, Math.min(ta, tb)); t1 = Math.min(t1, Math.max(ta, tb));
    }
    if (Math.min(t1, 0.88) - Math.max(t0, 0.12) > 0.03) return false;
  }
  return true;
}
function explode(sim: Sim, x: number, z: number, r: number, dmg: number, owner: number, big = false, ey = 0) {
  /* visual centre sahi height par: rocket ey = kart-centre, mine ey = zameen (+30) */
  sim.events.push({ k: "boom", x, z, y: ey + (big ? 30 : 0), r, a: owner });
  const blastLvl = ey > 80 ? 1 : ey < -60 ? 2 : 0;
  const floorY = lvlY(blastLvl); /* ey se nahi, floor se naapo: tunnel rocket ey=-101 ground kart (y0) se sirf 101 door tha — blast tunnel roof ke paar ground par lag jata tha */
  for (const k of sim.karts) {
    if (!k.alive || Math.abs(k.y - floorY) > 115) continue; /* doosre level par blast nahi lagta */
    const d = Math.sqrt(dist2(x, z, k.x, k.z));
    if (!blastHitsKart(d, r)) continue; /* blast edge + kartRadius, purana +26 nahi */
    if (!losClear(sim.map, x, z, k.x, k.z, blastLvl)) continue; /* deewar ke paar splash nahi */
    const self = k.idx === owner;
    const imp = explosionImpulse({ dx: k.x - x, dz: k.z - z, dist: d, radius: r, big, self });
    damage(sim, k, dmg * imp.fall * (self ? 0.45 : 1), owner, imp.x, imp.z, imp.vy);
  }
}
/* CROWN: clear leader (1+ KO, strictly ahead) wears it; KO'ing them pays bounty coins */
function crownIdx(sim: Sim): number {
  /* same order as the board: KO > damage > fewest deaths. Crown needs 1+ KO
     and a clear lead — strictly more KO, or tied KO with strictly more damage. */
  const sorted = [...sim.karts].sort((a, b) => b.kills - a.kills || b.dmgDealt - a.dmgDealt || a.deaths - b.deaths || a.idx - b.idx);
  const top = sorted[0], next = sorted[1];
  if (!top || top.kills < 1) return -1;
  if (!next) return top.idx;
  return top.kills > next.kills || (top.kills === next.kills && top.dmgDealt > next.dmgDealt) ? top.idx : -1;
}
const bountyFor = (victimKills: number) => Math.min(80, 30 + 10 * victimKills);
/* shield sirf time nahi, absorb pool bhi: pool khatam = shield toota,
   chahe time bacha ho. Dobara shield mile toh pool/time jo bada wahi. */
function grantShield(k: Kart, secs: number, absorb: number) {
  k.shieldT = Math.max(k.shieldT, secs);
  k.shieldHp = Math.max(k.shieldHp, absorb);
}
/* har pickup-heal ek hi raaste se: asal healed (100 cap ke baad) event
   me jata hai taaki +HP floating label aur toast dono sach dikhayein.
   Passive regen isse nahi guzarta (har second label spam hota). */
function healKart(sim: Sim, k: Kart, amount: number): number {
  if (!k.alive) return 0; /* mara kart heal nahi — respawn hi HP reset hai */
  const healed = Math.min(amount, Math.max(0, 100 - k.hp));
  if (healed > 0) {
    k.hp += healed;
    sim.events.push({ k: "heal", x: k.x, z: k.z, y: k.y, a: k.idx, amt: Math.round(healed) });
  }
  return healed;
}
function damage(sim: Sim, k: Kart, dmg: number, attacker: number, kx = 0, kz = 0, vyPop = 0) {
  if (!k.alive || sim.phase !== "race") return;
  if (respawnGraceBlocks(k.graceT, k.idx, attacker)) return; /* respawn grace: bot ho ya human, koi spawn-camp karke nahi maar sakta (bug 45) — shield bhi kharch nahi; self-damage phir bhi lagega */
  let d = dmg;
  if (sim.tadgaT > 0) d *= 2;
  const atk = sim.karts[attacker];
  if (atk && atk.bot && !k.bot && sim.elapsed < 4 + attacker * 0.7) return; /* opening grace damage-level par bhi, stagger ke saath — shield bhi kharch nahi */
  if (atk && atk.bot && k.bot) d *= 0.8 + 0.25 * atk.skill; /* bot-vs-bot: skill farak barkarar, par DIFF katauti nahi */
  if (atk && atk.bot && !k.bot) {
    d *= DIFF[sim.diff].dmg * (0.8 + 0.25 * atk.skill); /* kamzor bot halka, tez bot bhaari (bug 97) */
    d = Math.min(d * 0.8, 32);
    if (k.hp < 60) d *= 0.6; /* mercy: low HP par unseen burst nahi */
    /* token-bucket cap: burst 14, uske baad sustained bot damage 10 HP/s se
       upar nahi — purana fixed 1s window boundary par 18+18=36 ek saath
       de deta tha, isliye health achanak girti thi. Hit bacha hue cap tak
       scale hota hai (knockback/pop bhi usi ratio mein). */
    k.intakeDmg = Math.max(0, k.intakeDmg - Math.max(0, sim.elapsed - k.intakeT) * 10);
    k.intakeT = sim.elapsed;
    const capLeft = Math.max(0, 14 - k.intakeDmg);
    if (d > capLeft) { const sc2 = d > 0 ? capLeft / d : 0; d = capLeft; kx *= sc2; kz *= sc2; vyPop *= sc2; }
    k.intakeDmg += d;
  }
  d = Math.min(d, DMG_CAP); /* ek hit full-HP KO kabhi nahi, surge par bhi */
  /* surge chunk cap: ek hi pal/window (0.4s) me bomb+rocket+ram milakar
     bhi 60 se zyada chunk nahi — pehle har hit alag cap tha, combo
     60+50+36 = ek saath melt ho jata tha. Window ke baad normal. */
  if (sim.elapsed - k.chunkT > 0.4) { k.chunkT = sim.elapsed; k.chunkDmg = 0; }
  if (k.chunkDmg + d > DMG_CAP) { const sc3 = d > 0 ? Math.max(0, DMG_CAP - k.chunkDmg) / d : 0; d *= sc3; kx *= sc3; kz *= sc3; vyPop *= sc3; }
  k.chunkDmg += d;
  if (d <= 0) return;
  /* shield absorb: pool pehle khaata hai, bacha hua hi HP par padta hai.
     Pehle 6-8s tak POORA damage rukta tha, koi cap nahi. */
  if (k.shieldT > 0 && k.shieldHp > 0) {
    const absorbed = Math.min(k.shieldHp, d);
    k.shieldHp -= absorbed; d -= absorbed;
    if (k.shieldHp <= 0) { k.shieldHp = 0; k.shieldT = 0; } /* pool toota = shield gaya */
    sim.events.push({ k: "shieldhit", x: k.x, z: k.z, y: k.y, a: k.idx, b: attacker, amt: Math.round(absorbed), r: atk && attacker !== k.idx ? Math.atan2(atk.z - k.z, atk.x - k.x) : undefined });
    if (d <= 0) { const kb = addKnockback({ x: k.kbx, z: k.kbz }, kx, kz, true); k.kbx = kb.x; k.kbz = kb.z; return; }
  }
  if (atk && attacker !== k.idx) atk.dmgDealt += Math.min(d, Math.max(0, k.hp)); /* tiebreak damage: actual HP removed, no self/shield credit */
  const hpBefore = k.hp;
  k.hp -= d; if (d >= 3) k.hurtT = 2.8; /* chhoti chip regen nahi rokti; 3.5s lamba tha, health atki rehti thi */
  { const kb = addKnockback({ x: k.kbx, z: k.kbz }, kx, kz); k.kbx = kb.x; k.kbz = kb.z; }
  if (vyPop > 0 && k.hp > 0) { k.vy = Math.max(k.vy, vyPop); k.grounded = false; }
  if (d >= 0.5) sim.events.push({ k: "hit", x: k.x, z: k.z, y: k.y, a: k.idx, b: attacker, amt: Math.round(Math.min(d, hpBefore)), r: atk && attacker !== k.idx ? Math.atan2(atk.z - k.z, atk.x - k.x) : undefined });
  if (k.hp > 0) return;
  const crownBounty = atk && attacker !== k.idx && crownIdx(sim) === k.idx ? bountyFor(k.kills) : 0; /* before deaths++/kills++ mutate the tiebreak */
  k.hp = 0; k.alive = false; k.respawnT = 2.5; k.deaths++; k.weapon = "none"; k.ammo = 0; k.reserve = "none"; k.reserveAmmo = 0; k.octoT = 0; k.beastT = 0; k.shieldT = 0; k.shieldHp = 0; k.boostT = 0; k.magnetT = 0; k.emote = -1; k.emoteT = 0; k.driftT = 0; k.driftCharge = 0; k.fireCd = 0; k.chunkDmg = 0; /* death par weapon/reserve/boost/magnet sab clear — HUD/mount purana nahi dikhayega */
  /* death held-input reset: marte waqt daba steer/gas/fire/drift/jump/swap
     respawn par purana input bankar na chale — stored input, jump/swap
     edge-latch aur bot ka cached think sab saaf, respawn fresh press maangega */
  clearHeldInput(k.input); k.swapHeld = false; k.jumpHeld = false; k.jumpBuffer = 0; k.coyote = 0;
  k.aiMx = 0; k.aiMy = 0; k.aiFire = false; k.aiDrift = false; k.aiT = 0;
  sim.events.push({ k: "boom", x: k.x, z: k.z, y: k.y + 34, r: 130, a: attacker });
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
  k.angle = Math.atan2(-best.z, -best.x); k.hp = 100; k.alive = true; k.px = k.x; k.pz = k.z; k.py = k.y; k.pangle = k.angle;
  k.smSteer = 0; k.smThrottle = 0.85; k.smGas = 0; k.driftBlend = 0; k.steer = 0; k.stuckT = 0; k.unstuckT = 0; k.unstuckA = k.angle; k.smMx = 0; k.smMy = 0; k.driftCharge = 0; k.driftT = 0; k.lastX = k.x; k.lastZ = k.z; k.jumpHeld = false; k.jumpBuffer = 0; k.coyote = 0; k.swapHeld = false; clearHeldInput(k.input); k.aiMx = 0; k.aiMy = 0; k.aiFire = false; k.aiDrift = false; k.aiT = 0; /* marte waqt jump/swap daba tha to respawn par pehla press swallow / purana buffer ya held input fire nahi */
  k.shieldT = 4; k.shieldHp = SHIELD_ABSORB_SMALL; k.graceT = 4; k.rescueT = 0; k.stuckN = 0; k.stuckWin = 0; k.brakeT = 0; k.boostT = 0; /* shield 2s kam tha — bots spawn par hi maar dete the (bug 45) */ k.magnetT = 0; k.octoT = 0; k.beastT = 0; k.weapon = "none"; k.ammo = 0; k.reserve = "none"; k.reserveAmmo = 0; k.hurtT = 0; /* purani chot ka regen-block respawn par nahi ghisat-ta */
  sim.events.push({ k: "respawn", x: k.x, z: k.z, a: k.idx });
}
/* rescue (bug 47/95): bridge-neeche / baar-baar atka kart khuli spawn jagah
   par wapas — HP/weapon barkarar, sirf jagah badalti hai. respawn event se
   player camera bhi sahi jagah aa jata hai. */
function rescueKart(sim: Sim, k: Kart) {
  let best = { x: 0, z: 470 }, bestD = -1;
  for (let i = 0; i < TOTAL; i++) {
    const [px, pz] = MAPS[sim.map].spawns[i];
    let md = 1e12;
    for (const o of sim.karts) if (o.alive && o.idx !== k.idx) md = Math.min(md, dist2(px, pz, o.x, o.z));
    if (md > bestD) { bestD = md; best = { x: px, z: pz }; }
  }
  k.x = best.x; k.z = best.z; k.y = 0; k.vy = 0; k.vx = 0; k.vz = 0; k.kbx = 0; k.kbz = 0;
  k.prevGroundY = 0; k.lvl = 0; k.grounded = true; k.angle = Math.atan2(-best.z, -best.x);
  k.px = k.x; k.pz = k.z; k.py = 0; k.pangle = k.angle;
  k.smSteer = 0; k.smThrottle = 0.85; k.smMx = 0; k.smMy = 0; k.steer = 0;
  k.stuckT = 0; k.unstuckT = 0; k.stuckN = 0; k.stuckWin = 0; k.rescueT = 0;
  k.lastX = k.x; k.lastZ = k.z; grantShield(k, 1.5, SHIELD_ABSORB_SMALL); k.graceT = Math.max(k.graceT, 1.5);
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
/* aim ke liye target: sabse paas wala SAME-level, grace-free enemy.
   nearestEnemy grace/doosre-level wala bhi de deta tha — bot ki goli
   immune kart ki taraf bend hoti, player ka aim-assist bhi wahi khaata. */
function aimEnemy(sim: Sim, k: Kart): Kart | null {
  let best: Kart | null = null, bd = 1e12;
  for (const o of sim.karts) {
    if (o.idx === k.idx || !o.alive || o.graceT > 0 || Math.abs(o.y - k.y) >= 95) continue;
    const d = dist2(k.x, k.z, o.x, o.z);
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function botThink(sim: Sim, k: Kart, dt: number) {
  k.aiT -= dt;
  const inp = k.input;
  /* bot sirf mx/my se chalta hai — human->bot takeover (AFK/leave/migration)
     par purana steer/gas/brake input mein reh jata tha aur stepSim ka
     direct-steer branch mx/my chase ko hamesha override kar deta tha */
  inp.steer = 0; inp.gas = false; inp.brake = false; inp.horn = false;
  if (k.aiT > 0) { inp.mx = k.aiMx; inp.my = k.aiMy; inp.fire = k.aiFire; inp.drift = k.aiDrift; inp.swap = false; return; } /* swap ek pulse hai, held nahi */
  const D = DIFF[sim.diff];
  k.aiT = (D.react / k.skill) * (0.8 + Math.random() * 0.5); /* tez bot jaldi react, kamzor der se (bug 97) */
  const enemy = nearestEnemy(sim, k);
  let tx = 0, tz = 0, tlvl = k.lvl, wantFire = false;
  const leader = [...sim.karts].filter((o) => o.idx !== k.idx && o.alive).sort((a, b) => b.kills - a.kills || b.dmgDealt - a.dmgDealt || a.deaths - b.deaths)[0];
  /* gift loot RANDOM hai — kind sirf repair/surprise par pakka hai, baaki
     "shield/boost" kind wala box wohi cheez dega ye jhooth tha: armed
     low-ammo bot reload gift dhoondhta hi nahi tha agar paas ke box weapon
     kind ke the, aur coward "shield box" bhaagta tha jisme rocket nikalta.
     useful = sabse paas wala KOI BHI gift; repairPick = pakka heal box. */
  const byGiftDist = (a: Pickup, b: Pickup) => (dist2(k.x, k.z, a.x, a.z) + (a.lvl !== k.lvl ? 750 ** 2 : 0)) - (dist2(k.x, k.z, b.x, b.z) + (b.lvl !== k.lvl ? 750 ** 2 : 0)); /* doosre level ka gift door mana jayega, par bots flyover/tunnel bhi jayenge */
  const useful = sim.pickups.filter((p) => p.active).sort(byGiftDist)[0];
  const repairPick = sim.pickups.filter((p) => p.active && p.kind === "repair").sort(byGiftDist)[0];
  const ed = enemy ? Math.sqrt(dist2(k.x, k.z, enemy.x, enemy.z)) : 1e9;
  /* level-aware target: same-level enemy beats a closer kart on deck/tunnel */
  const lvlEnemy = [...sim.karts].filter((o) => o.idx !== k.idx && o.alive)
    .sort((a, b) => (dist2(k.x, k.z, a.x, a.z) + (a.lvl !== k.lvl ? 900 ** 2 : 0) + (a.graceT > 0 ? 800 ** 2 : 0)) - (dist2(k.x, k.z, b.x, b.z) + (b.lvl !== k.lvl ? 900 ** 2 : 0) + (b.graceT > 0 ? 800 ** 2 : 0)))[0] ?? enemy; /* respawn-grace wala target sabse peeche (bug 45) */
  /* bots swap reserve when it fits the range better */
  /* swap ping-pong band: cooldown + reserve sach mein behtar ho tabhi.
     (ammo<=1 par barabar-khaali reserve se swap, ya 1-ammo reserve range
     ke liye swap karke turant wapas — dono loop banate the) */
  inp.swap = k.swapCd <= 0 && k.reserve !== "none" && k.reserveAmmo > 0 && (
    (k.ammo <= 1 && k.reserveAmmo > k.ammo) ||
    (k.reserveAmmo > 1 && k.weapon === "rocket" && ed < 240 && (k.reserve === "mg" || k.reserve === "dhol")) ||
    (k.reserveAmmo > 1 && k.weapon === "mg" && ed > 460 && (k.reserve === "rocket" || k.reserve === "mine")));
  if (k.personality === "coward" && k.hp < 30 && enemy) {
    if (repairPick) { tx = repairPick.x; tz = repairPick.z; tlvl = repairPick.lvl; } /* sirf repair box pakka heal hai */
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
      const orbit = k.personality === "aggressive" ? 230 : 295; /* chhote kart ke hisaab se firing doori, chipakna nahi */
      tlvl = target.lvl;
      if (d > orbit + 60 || target.lvl !== k.lvl) { tx = target.x + target.vx * 0.38; tz = target.z + target.vz * 0.38; } /* chase: target ke aage ka point pakdo, peeche-peeche ghumna nahi */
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
      const mercy = !target.bot && (target.hp < 60 || (!!leader && leader.kills - target.kills >= 2));
      /* leader-player par gang-focus kam: 1st par ho toh bots 0.55x fire —
         jeet raha player ek burst mein 6th nahi girta, race phir bhi chalti hai */
      const leaderFocus = !target.bot && !!leader && leader.idx === target.idx && target.kills >= 1;
      const focusMul = mercy ? 0.3 : leaderFocus ? 0.55 : 1;
      const fireP = sim.elapsed < 4 + k.idx * 0.7 || target.graceT > 0 ? 0 : Math.min(1, (0.85 / D.fireGap) * k.skill) * focusMul; /* grace par fire nahi; skill se fire-rate (bug 45/97) */
      const sameLvl = Math.abs(target.y - k.y) < 95;
      /* weapon-range gate: dhol ring sirf 260 hai — aam 540 gate par bot
         300-540 door se dhol waste kar deta tha. LOS gate: deewar ke paar
         mg/rocket/mine deewar par hi phat-ta tha, ammo barbaad. */
      const range = k.weapon === "dhol" ? 245 : k.weapon === "mine" ? 520 : 540;
      const los = sameLvl && losClear(sim.map, k.x, k.z, target.x, target.z, k.lvl);
      wantFire = los && d < range && Math.abs(angDiff(ang, k.angle)) < 0.85 && Math.random() < fireP;
      /* dhol/mine override bhi mercy/leader-focus respect kare: wahi mul jo
         fireP par hai (pehle 0.6x tha — mercy wala player bhi khaata tha).
         Dhol trigger 245 < damage radius 260, bot ring ke bahar waste nahi. */
      if (los && target.graceT <= 0 && k.weapon === "dhol" && d < 245 && Math.random() < focusMul && sim.elapsed >= 4 + k.idx * 0.7) wantFire = true;
      if (los && target.graceT <= 0 && k.weapon === "mine" && d > 160 && d < 520 && Math.abs(angDiff(ang, k.angle)) < 0.85 /* mine aage lob hota hai — peeche enemy ho toh waste nahi */ && Math.random() < 0.65 * focusMul && sim.elapsed >= 4 + k.idx * 0.7) wantFire = true;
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
  /* separation: paas wale kart se halka door — 6 kart ek jagah bhid na karein */
  for (const o of sim.karts) {
    if (o.idx === k.idx || !o.alive || Math.abs(o.y - k.y) >= 95) continue;
    const sx = k.x - o.x, sz = k.z - o.z, sd = Math.hypot(sx, sz);
    if (sd > 1 && sd < 150) { tx += (sx / sd) * (150 - sd) * 0.9; tz += (sz / sd) * (150 - sd) * 0.9; }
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
    if (k.emptyCd <= 0) { k.emptyCd = 2.5; sim.events.push({ k: "empty", x: k.x, z: k.z, a: k.idx }); }
    return;
  }
  const D = DIFF[sim.diff];
  let aim = k.angle;
  const enemy = aimEnemy(sim, k); /* grace/doosre-level wala aim target nahi */
  if (enemy && k.bot) {
    /* bot auto-aim nerf (bug 46): pehle poora velocity-lead + seedha snap
       tha. Ab lead aadha-ish (skill par), snap 0.55 rad se zyada nahi,
       aur aimErr skill se ghata hai — kamzor bot zyada chookta hai. */
    const d = Math.sqrt(dist2(k.x, k.z, enemy.x, enemy.z));
    const lead = clamp(d / 1400, 0, 0.32) * (0.32 + 0.28 * k.skill); /* bot assist kam: lead ghata */
    const pa = Math.atan2(enemy.z + enemy.vz * lead - k.z, enemy.x + enemy.vx * lead - k.x);
    if (d < 500 && Math.abs(enemy.y - k.y) < 95 && Math.abs(angDiff(pa, k.angle)) < 0.9)
      aim = k.angle + clamp(angDiff(pa, k.angle), -0.36, 0.36); /* bot assist kam: snap 0.55->0.36 */
    aim += (Math.random() * 2 - 1) * (D.aimErr / k.skill);
  } else if (enemy) {
    /* player halka aim-assist (bug 46): paas wala enemy nose ke ~16 degree
       ke andar ho toh goli uski taraf zyada-se-zyada 0.12 rad bend —
       seedhi goli wali feel barkarar, bas kinare wale shot lag jaate hain. */
    const d = Math.sqrt(dist2(k.x, k.z, enemy.x, enemy.z));
    const lead = clamp(d / 880, 0, 0.4);
    const pa = Math.atan2(enemy.z + enemy.vz * lead - k.z, enemy.x + enemy.vx * lead - k.x);
    const diff = angDiff(pa, k.angle);
    if (d < 520 && Math.abs(enemy.y - k.y) < 95 && Math.abs(diff) < 0.28)
      aim = k.angle + clamp(diff * 0.45, -0.12, 0.12);
  }
  const fx = k.x + Math.cos(aim) * 44, fz = k.z + Math.sin(aim) * 44;
  if (k.weapon === "rocket") {
    k.fireCd = 0.5; k.ammo--;
    sim.projs.push({ x: fx, z: fz, y: 34 + k.y, vx: Math.cos(aim) * 500, vz: Math.sin(aim) * 500, vy: 0, kind: "rocket", owner: k.idx, life: 2.2, angle: aim, dmg: DMG.rocket, lvl: k.lvl, armT: 0 });
    sim.events.push({ k: "rocket", x: fx, z: fz, y: 34 + k.y, a: k.idx });
  } else if (k.weapon === "mine") {
    k.fireCd = 0.65; k.ammo--;
    /* fast flat lob: ~0.5s to impact, explodes the instant it lands/touches */
    sim.projs.push({ x: fx, z: fz, y: 42 + k.y, vx: Math.cos(aim) * 540, vz: Math.sin(aim) * 540, vy: 300, kind: "mine", owner: k.idx, life: 1.2, angle: aim, dmg: DMG.bomb, lvl: k.lvl, armT: 0.35 }); /* bomb arm delay 0.35s: point-blank instant phatna band */
    sim.events.push({ k: "mine", x: k.x, z: k.z, a: k.idx });
  } else if (k.weapon === "dhol") {
    /* Shockwave finisher: radius 260 = visual ring (~255-265) ke barabar —
       pehle ring ke andar dikhne wala 240-265 wala enemy bina damage bachta
       tha. Base DMG.dhol 28: close 28 / edge ~17, surge par 56 —
       full HP ek-hit KO nahi, 3-4 saaf hit me KO feel hota hai
       tha. Y-tolerance 115 (explode jaisi): jump apex wala bhi lage, deck
       (150) / tunnel (135) phir bhi alag level. Aim 360 hai, LOS hi rok hai. */
    k.fireCd = 0.9; k.ammo--;
    sim.events.push({ k: "dhol", x: k.x, z: k.z, y: k.y, r: 260, a: k.idx });
    for (const o of sim.karts) {
      if (o.idx === k.idx || !o.alive || Math.abs(o.y - k.y) > 115) continue;
      const d = Math.sqrt(dist2(k.x, k.z, o.x, o.z));
      if (d < 260 && losClear(sim.map, k.x, k.z, o.x, o.z, k.lvl)) { /* shockwave deewar ke paar nahi */
        const ang = Math.atan2(o.z - k.z, o.x - k.x);
        damage(sim, o, DMG.dhol * (1 - 0.4 * (d / 260)), k.idx, Math.cos(ang) * 720, Math.sin(ang) * 720);
      }
    }
  } else { /* mg — Barf Blaster, har goli ammo ghataati hai */
    k.fireCd = 0.13; k.ammo--;
    const a = aim; /* seedhi goli, spread zero */
    sim.projs.push({ x: fx, z: fz, y: 34 + k.y, vx: Math.cos(a) * 880, vz: Math.sin(a) * 880, vy: 0, kind: "bullet", owner: k.idx, life: 0.72, angle: a, dmg: DMG.mg, lvl: k.lvl, armT: 0 });
    sim.events.push({ k: "mg", x: fx, z: fz, y: 34 + k.y, a: k.idx });
  }
  if (k.ammo <= 0) {
    if (k.reserve !== "none" && k.reserveAmmo > 0) {
      k.weapon = k.reserve; k.ammo = k.reserveAmmo; k.reserve = "none"; k.reserveAmmo = 0;
      sim.events.push({ k: "swap", x: k.x, z: k.z, a: k.idx, text: `Switched to ${PICK_LABEL[k.weapon]} x${k.ammo}` });
    } else {
      k.weapon = "none"; k.ammo = 0; k.emptyCd = 2.5;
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
  ["rocket", "mine", "mg", "dhol", "shield", "boost", "repair"], /* 85: repair Lv1 se hi */
  ["rocket", "rocket", "mine", "mine", "mg", "mg", "dhol", "dhol", "shield", "boost", "repair", "magnet"],
  ["rocket", "rocket", "rocket", "mine", "mine", "mg", "mg", "dhol", "dhol", "dhol", "shield", "boost", "repair", "magnet"],
];
/* 27/28: ammo finite + kam (original jaisa) — Shockwave 2/3/3 (pehle
   4/6/7), Seeker Rocket 3/4/5 (pehle 6/9/10); gift hi reload hai. */
const LOOT_AMMO_TIERS: Partial<Record<PickupKind, number>>[] = [
  { rocket: 3, mine: 3, mg: 18, dhol: 2 },
  { rocket: 4, mine: 4, mg: 24, dhol: 3 },
  { rocket: 5, mine: 5, mg: 30, dhol: 3 },
];
/* 34: Gift Lv matlab — toast/banner/coach mein chhota label */
const LOOT_TIER_HINT = ["standard gifts", "more ammo + magnet", "best gifts, most ammo"];
const LOOT_AMMO: Partial<Record<PickupKind, number>> = LOOT_AMMO_TIERS[0];
function lootTierFor(sim: Sim, k: Kart): number {
  const frac = sim.duration > 0 ? sim.elapsed / sim.duration : 0;
  const timeTier = frac >= 2 / 3 ? 2 : frac >= 1 / 3 ? 1 : 0;
  const countTier = k.lootCount >= 9 ? 2 : k.lootCount >= 4 ? 1 : 0;
  return Math.min(2, Math.max(timeTier, Math.min(countTier, timeTier + 1)));
}
/* same weapon dobara mile toh ammo judta hai — cap 2 gift ke barabar */
const MAX_AMMO: Record<Exclude<Weapon, "none">, number> = { rocket: 6, mine: 6, mg: 36, dhol: 4 }; /* 27/28: stack cap bhi kam */
/* fire button par range saaf: doori /10 = metre (gift arrow jaisi scale) */
const WEAPON_RANGE: Record<Weapon, string> = { none: "NO WEAPON", rocket: "LONG · 130m", mine: "LOB · 32m", mg: "RAPID · 63m", dhol: "CLOSE 360° · 26m" };
function giveLoot(sim: Sim, k: Kart, kind: PickupKind, tier = 0): string {
  const add = LOOT_AMMO_TIERS[tier][kind];
  if (add) {
    const w = kind as Exclude<Weapon, "none">;
    if (k.weapon === "none" && k.reserve === w) { /* migration-restore jaisi haalat: ek hi weapon dono slot mein duplicate stack nahi, merge karke equip */ k.weapon = w; k.ammo = Math.min(MAX_AMMO[w], k.reserveAmmo + add); k.reserve = "none"; k.reserveAmmo = 0; return ` x${k.ammo}`; }
    if (k.weapon === "none") { k.weapon = w; k.ammo = Math.min(MAX_AMMO[w], add); return ` x${k.ammo}`; }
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
      k.reserve = w; k.reserveAmmo = Math.min(MAX_AMMO[w], add);
      return ` x${k.reserveAmmo} stored in reserve — press Q or tap reserve to swap`;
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
    const healed = healKart(sim, k, 20);
    return healed > 0 ? ` — slots full, ammo MAX, converted to +${Math.round(healed)} HP` : ` — slots full, ammo & HP MAX, gift left for later`;
  }
  /* utility never overwrites weapon/ammo/reserve. 31: pehle se active
     shield/boost par dobara mile toh time JUDTA hai (cap tak), waste nahi;
     full-HP repair shield mein badal jata hai. Text mein total saaf. */
  let util = "";
  switch (kind) {
    case "shield": { /* time judta hai par cap 6s, aur absorb pool ${SHIELD_ABSORB} — pehle 6-8s (stack par 10s+) poora damage rukta tha */
      k.shieldT = Math.min(6, k.shieldT + 4 + tier * 0.5); k.shieldHp = Math.max(k.shieldHp, SHIELD_ABSORB);
      util = ` blocks ${SHIELD_ABSORB} damage (${k.shieldT.toFixed(0)}s shield)`; break; }
    case "boost": { const b = k.boostT; k.boostT = Math.min(8, k.boostT + 4 + tier); util = ` +${(k.boostT - b).toFixed(0)}s boost (${k.boostT.toFixed(0)}s total)`; break; }
    case "magnet": { const b = k.magnetT; k.magnetT = Math.min(16, k.magnetT + 8 + tier * 2); util = ` +${(k.magnetT - b).toFixed(0)}s magnet (${k.magnetT.toFixed(0)}s total)`; break; }
    case "repair":
      if (k.hp >= 95) { grantShield(k, 4, SHIELD_ABSORB_SMALL); util = " HP full — converted to shield"; }
      else { const healed = healKart(sim, k, REPAIR_HP[tier] ?? REPAIR_HP[0]); util = ` +${Math.round(healed)} HP (${Math.round(k.hp)} total)`; }
      break;
    default: break;
  }
  return util + (k.weapon !== "none" ? ` — ${PICK_LABEL[k.weapon]} x${k.ammo} kept` : "");
}
function swapWeapons(sim: Sim, k: Kart) {
  if (!k.alive || k.reserve === "none" || k.reserveAmmo <= 0) return;
  const w = k.weapon, a = k.ammo;
  k.weapon = k.reserve; k.ammo = k.reserveAmmo;
  k.reserve = w; k.reserveAmmo = w === "none" ? 0 : a;
  if (k.bot) k.swapCd = 2.5; /* bot dobara turant wapas swap nahi karega */
  k.fireCd = Math.max(k.fireCd, 0.15);
  sim.events.push({ k: "swap", x: k.x, z: k.z, a: k.idx, text: `Switched to ${PICK_LABEL[k.weapon]} x${k.ammo}` });
}
function applyPickup(sim: Sim, k: Kart, kind: PickupKind): boolean { /* true = gift waste hota, box consume mat karo */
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
    sim.events.push({ k: "banner", text: `GIFT Lv${tier + 1} — ${LOOT_TIER_HINT[tier].toUpperCase()}!`, color: GOLD, a: k.idx });
  }
  if (!k.lootBag.length) {
    k.lootBag = [...LOOT_POOLS[tier]];
    for (let i = k.lootBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [k.lootBag[i], k.lootBag[j]] = [k.lootBag[j], k.lootBag[i]]; }
  }
  /* 31: jo utility pehle se chal rahi hai (shield/boost/magnet) ya HP
     lagbhag full hai toh woh loot dobara mat do — doosra gift chuno. */
  const wasteful = (g: PickupKind) =>
    (g === "shield" && k.shieldT > 2 && k.shieldHp > 15) || (g === "boost" && k.boostT > 1.2) || /* shield time bacha par pool khaali-ish ho toh refill waste nahi */
    (g === "magnet" && k.magnetT > 3) || (g === "repair" && k.hp >= 90);
  /* variety limited thi: current+reserve+last-2 teeno excluded, 4 weapon
     me aksar 1 hi choice bachta tha (predictable cycle) aur same-weapon
     ammo stack kabhi hota hi nahi tha. Ab: current/reserve stack allowed
     (MAX_AMMO cap tak, full ho toh excluded), sirf sabse recent doosra
     weapon repeat nahi — choice zyada, loot phir bhi random. */
  const fullStack = (g: PickupKind) =>
    (g === k.weapon && k.ammo >= MAX_AMMO[g as Exclude<Weapon, "none">]) ||
    (g === k.reserve && k.reserveAmmo >= MAX_AMMO[g as Exclude<Weapon, "none">]);
  const eligible = k.lootBag.map((g, i) => ({ g, i })).filter(({ g }) => !fullStack(g) && !(g === k.recentWeapons[0] && g !== k.weapon && g !== k.reserve) && !wasteful(g) && (unarmed ? !!LOOT_AMMO[g] : true));
  const fallback = k.lootBag.map((g, i) => ({ g, i })).filter(({ g }) => !fullStack(g) && !wasteful(g) && (unarmed ? !!LOOT_AMMO[g] : true));
  const pool = eligible.length ? eligible : fallback;
  let got: PickupKind;
  let drawn: PickupKind | null = null; /* bag se nikla item — neeche override ho toh wapas bag mein, warna woh loot hamesha ke liye gayab */
  if (pool.length) {
    got = k.lootBag.splice(pool[Math.floor(Math.random() * pool.length)].i, 1)[0];
    drawn = got;
  } else if (unarmed) {
    /* bag mein sirf utility bachi hai — unarmed ko weapon GUARANTEE hai,
       utility splice karke phenko bhi mat, tier pool se weapon do */
    const fresh = LOOT_POOLS[tier].filter((g) => LOOT_AMMO[g] && g !== k.recentWeapons[0]);
    const src = fresh.length ? fresh : LOOT_POOLS[tier].filter((g) => LOOT_AMMO[g]);
    got = src[Math.floor(Math.random() * src.length)];
  } else {
    const fresh2 = LOOT_POOLS[tier].filter((g) => !fullStack(g) && g !== k.recentWeapons[0] && !wasteful(g));
    if (fresh2.length) got = fresh2[Math.floor(Math.random() * fresh2.length)];
    else { got = k.lootBag.splice(0, 1)[0]; drawn = got; } /* repeat Shockwave band: fresh draw, stack sirf last resort */
  }
  /* 85/30: laal "+" box preview = actual loot — pakka Repair Kit.
     Mystery "?" box mein low-HP (armed) ko repair ka bias bhi hai. */
  if (kind === "repair") got = "repair";
  else if (!unarmed && k.hp < 40 && Math.random() < 0.3) got = "repair"; /* 0.45 par low-HP loot aadha repair hi banta tha */
  let comeback = false;
  if (kind !== "surprise" && kind !== "repair") {
    const sorted = [...sim.karts].sort((a, b) => b.kills - a.kills || b.dmgDealt - a.dmgDealt || a.deaths - b.deaths);
    const last = sorted[sorted.length - 1];
    if (last?.idx === k.idx && sorted[0].kills - k.kills >= 2 && Math.random() < 0.6) {
      comeback = true;
      if (unarmed) { grantShield(k, 4, SHIELD_ABSORB_SMALL); healKart(sim, k, 20); } /* respawn ke baad unarmed ko bhi comeback, weapon draw barkarar */
      else got = k.shieldT > 3 ? "repair" : k.hp < 75 && Math.random() < 0.65 ? "repair" : "shield";
    }
  }
  if (drawn && drawn !== got) k.lootBag.push(drawn); /* repair/comeback override ne bag item kha liya tha — wapas rakho */
  if (LOOT_AMMO[got]) { k.recentWeapons = [got, ...k.recentWeapons.filter((w) => w !== got)].slice(0, 2); }
  const ammoTxt = giveLoot(sim, k, got, tier);
  if (kind === "surprise") {
    /* sunehra Mystery Box, loot level ke saath vehicle transform:
       Lv1 OCTO 8s, Lv2 OCTO 10s + shield, Lv3 KHATARNAK BEAST 10s (ram damage) */
    const beast = tier >= 2;
    healKart(sim, k, beast ? 30 : 20);
    if (beast) { k.beastT = 10; k.octoT = 0; }
    else { k.octoT = tier === 1 ? 10 : 8; k.beastT = 0; if (tier === 1) grantShield(k, 4, SHIELD_ABSORB_SMALL); }
    sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: `Mystery Box Lv${tier + 1}: ${PICK_LABEL[got]}${ammoTxt}!`, color: GOLD });
    sim.events.push({ k: "banner", text: beast ? "BEAST RIDER! 10s" : `OCTO RIDER! ${tier === 1 ? 10 : 8}s`, color: beast ? "#FF3355" : "#C084FC", a: k.idx });
    sim.events.push({ k: beast ? "beast" : "octo", x: k.x, z: k.z, a: k.idx });
    return false;
  }
  sim.events.push({ k: "pickup", x: k.x, z: k.z, a: k.idx, text: `${comeback ? "Comeback Gift" : "Gift"} Lv${tier + 1} (${LOOT_TIER_HINT[tier]}): ${PICK_LABEL[got]}${ammoTxt}!`, color: PICK_COLOR[got] });
  return ammoTxt.includes("gift left for later");
}
function stepSim(sim: Sim, dt: number) {
  if (sim.phase === "count") {
    sim.countT -= dt;
    if (sim.countT <= 0) { sim.phase = "race"; sim.events.push({ k: "go" }); }
    return;
  }
  if (sim.phase !== "race") return;
  for (const k of sim.karts) { k.px = k.x; k.pz = k.z; k.py = k.y; k.pangle = k.angle; }
  sim.elapsed += dt; sim.timeLeft -= dt;
  if (sim.tadgaT > 0) sim.tadgaT -= dt;
  if ((sim.tadgaStage === 0 && sim.timeLeft <= sim.duration * 95 / 180) || (sim.tadgaStage === 1 && sim.timeLeft <= sim.duration * 32 / 180)) {
    sim.tadgaStage++; sim.tadgaT = sim.tadgaStage === 1 ? 22 : 16;
    sim.events.push({ k: "surge", r: sim.tadgaT });
  }
  if (sim.timeLeft <= 0) { sim.timeLeft = 0; sim.phase = "over"; sim.events.push({ k: "over" }); return; }
  const D = DIFF[sim.diff];
  for (const k of sim.karts) {
    k.fireCd -= dt; k.ramCd -= dt; k.swapCd = Math.max(0, k.swapCd - dt); k.emptyCd = Math.max(0, k.emptyCd - dt); k.hurtT = Math.max(0, k.hurtT - dt); if (k.alive && k.hp > 0 && k.hp < 100 && k.hurtT <= 1.3) k.hp = Math.min(100, k.hp + dt * (k.hurtT <= 0 ? 4 : 1.5)); /* regen atka nahi: hit ke 1.5s baad trickle, 2.8s baad full 4/s (pehle sirf hp<30 par partial tha) */ k.hornCd -= dt; k.portalCd -= dt;
    if (k.shieldT > 0) { k.shieldT -= dt; if (k.shieldT <= 0) { k.shieldT = 0; k.shieldHp = 0; } }
    if (k.graceT > 0) k.graceT -= dt;
    if (k.boostT > 0) k.boostT -= dt;
    if (k.magnetT > 0) k.magnetT -= dt;
    if (k.octoT > 0) k.octoT -= dt;
    if (k.beastT > 0) k.beastT -= dt;
    if (k.emoteT > 0) { k.emoteT -= dt; if (k.emoteT <= 0) k.emote = -1; }
    if (k.streakT > 0) { k.streakT -= dt; if (k.streakT <= 0) k.streak = 0; }
    if (!k.alive) { k.respawnT -= dt; if (k.respawnT <= 0) respawn(sim, k); continue; }
    if (k.bot) botThink(sim, k, dt);
    const inp = k.input;
    /* bot unstuck (bug 95): pehle reverse disha har frame angle se banti thi
       — kart ghumta, disha badalti, loop mein kart phenkta rehta tha.
       Ab disha trigger par FIX, doosri baar tedha reverse, teesri baar
       rescue — loop kabhi nahi. Sirf sach mein atka (jagah nahi badli). */
    if (k.bot) {
      if (k.stuckWin > 0) { k.stuckWin -= dt; if (k.stuckWin <= 0) k.stuckN = 0; }
      if (k.unstuckT > 0) { k.unstuckT -= dt; inp.mx = Math.cos(k.unstuckA); inp.my = Math.sin(k.unstuckA); inp.drift = false; inp.fire = false; }
      else if (Math.hypot(k.vx, k.vz) < 55 && k.grounded && sim.elapsed > 3 && Math.hypot(k.x - k.lastX, k.z - k.lastZ) < 70) {
        k.stuckT += dt;
        if (k.stuckT > 0.5) {
          k.stuckT = 0; k.stuckN++; k.stuckWin = 10;
          if (k.stuckN >= 3) rescueKart(sim, k);
          else { k.unstuckT = 0.55 + 0.15 * k.stuckN; k.unstuckA = k.angle + Math.PI + (k.stuckN >= 2 ? 0.7 * k.strafe : 0); }
        }
      } else { k.stuckT = 0; if (Math.hypot(k.vx, k.vz) >= 110) { k.lastX = k.x; k.lastZ = k.z; } }
    }
    /* steering smoothing ~0.1s */
    const smA = 1 - Math.exp(-dt / 0.1);
    k.smMx += (inp.mx - k.smMx) * smA; k.smMy += (inp.my - k.smMy) * smA;
    /* inp target hai, usey smoothed se overwrite mat karo — guest ka stored
       input object mutate hota tha aur smoothing feedback ban jata tha */
    const mag = Math.min(1, Math.hypot(k.smMx, k.smMy));
    const speed = Math.hypot(k.vx, k.vz);
    const surface = surfaceFor(sim.map, k.lvl); /* deck asphalt / tunnel concrete / ground theme */
    let throttle = k.bot ? 0.85 : 0.68; /* auto-cruise: bina input gaadi khud tez bhag kar deewar/ladai me nahi ghusti (veer), GAS par poori speed */
    if (!k.bot && k.unstuckT > 0 && (inp.steer !== 0 || inp.gas || inp.brake)) k.unstuckT = 0; /* player khud chala raha hai — assist uski gaadi kahin aur nahi le jayega (veer bug) */
    if (!k.bot && k.unstuckT > 0) {
      /* atka-ulta assist asal drive: khuli disha (unstuckA) ki taraf chalao —
         disha peeche ho toh REVERSE (ulta) nikalo, nose dheere ghumao.
         Pehle sirf ek shove tha, auto-throttle kart ko deewar me wapas
         pin kar deta tha. */
      const rev = Math.cos(angDiff(k.unstuckA, k.angle)) < 0;
      const targetA = rev ? k.unstuckA + Math.PI : k.unstuckA;
      k.angle += clamp(angDiff(targetA, k.angle), -2.4 * dt, 2.4 * dt);
      k.steer = clamp(angDiff(targetA, k.angle), -1, 1);
      throttle = rev ? -0.62 : 0.75;
    } else if (inp.steer !== 0 || inp.gas || inp.brake) {
      /* player controls: steer turns the kart directly, gas = full forward,
         brake = reverse. (Old code chased a camera-relative target heading,
         so holding steer/pedal spun the kart in place.) */
      const trN = physTurnRate({ mode: "direct", drifting: false, grounded: k.grounded, surface, speed });
      const trD = physTurnRate({ mode: "direct", drifting: true, grounded: k.grounded, surface, speed });
      const turnRate = trN + (trD - trN) * k.driftBlend; /* drift turn gradual */
      /* steer ease: dabane par naram, chhodne par tez wapas */
      k.smSteer += (inp.steer - k.smSteer) * (1 - Math.exp(-dt / (inp.steer !== 0 ? 0.045 : 0.04)));
      if (Math.abs(k.smSteer) < 0.002 && inp.steer === 0) k.smSteer = 0;
      k.angle += k.smSteer * turnRate * dt * ((inp.brake && (k.vx * Math.cos(k.angle) + k.vz * Math.sin(k.angle)) < -20) ? -1 : 1);
      k.steer = k.smSteer;
      /* BRAKE phase (bug 54): tez chalte hue BRAKE pehle ROKTA hai (throttle
         0 + physics brake-decel), rukne ke baad 0.22s hold, phir hi reverse.
         Khade/dheeme par BRAKE seedha reverse (purani feel). */
      const fwd = k.vx * Math.cos(k.angle) + k.vz * Math.sin(k.angle);
      if (inp.brake) {
        if (fwd > 30) { throttle = 0; k.brakeT = 0.22; }
        else if (k.brakeT > 0) { k.brakeT -= dt; throttle = 0; }
        else throttle = -0.6;
      } else { k.brakeT = 0; throttle = inp.gas ? 1 : 0.88; }
    } else if (mag > 0.12) {
      const want = Math.atan2(k.smMy, k.smMx);
      const diff = angDiff(want, k.angle);
      const trN = physTurnRate({ mode: "chase", drifting: false, grounded: k.grounded, surface, speed });
      const trD = physTurnRate({ mode: "chase", drifting: true, grounded: k.grounded, surface, speed });
      const turnRate = trN + (trD - trN) * k.driftBlend;
      const turn = clamp(diff, -turnRate * dt, turnRate * dt);
      k.angle += turn; k.steer = clamp(diff, -1, 1);
      throttle = Math.abs(diff) > 2.45 ? -0.42 : mag;
    } else { k.smSteer += (0 - k.smSteer) * (1 - Math.exp(-dt / 0.055)); if (Math.abs(k.smSteer) < 0.002) k.smSteer = 0; k.steer = k.smSteer; }
    k.angle = wrapAngle(k.angle); /* unbounded angle guest clamp par orientation freeze karta tha */
    const drifting = inp.drift && k.grounded && (k.driftT > 0 ? speed > 110 : speed > 170 && (Math.abs(k.steer) > 0.15 || k.bot));
    k.driftBlend += ((drifting ? 1 : 0) - k.driftBlend) * (1 - Math.exp(-dt / 0.13));
    if (k.driftBlend < 0.01 && !drifting) k.driftBlend = 0;
    /* GAS asal boost hai (bug 53 verify): cruise 0.88x365=321, GAS throttle
       1 + boostMul 1.52 = 555 top. Pehle smGas tau 0.35 + drive tau 0.5 se
       ramp itna dheema tha ki GAS bekaar lagta tha — ab dabte hi tau 0.16
       (chhodne par 0.3, jhatka nahi), drive tau bhi boostMul par tez. */
    k.smGas += ((inp.gas && !k.bot ? 1 : 0) - k.smGas) * (1 - Math.exp(-dt / (inp.gas && !k.bot ? 0.16 : 0.3)));
    k.smThrottle += (throttle - k.smThrottle) * (1 - Math.exp(-dt / (inp.brake ? 0.06 : 0.08)));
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
      boost: k.boostT > 0, boostMul: 1 + 0.52 * k.smGas, brake: inp.brake && !k.bot, octo: k.octoT > 0 || k.beastT > 0, botSpeedMul: k.bot ? Math.min(1, D.speed * (0.88 + 0.18 * k.skill)) : /* skill speed, player-max se upar kabhi nahi (bug 97) */ 1 + Math.min(0.12, Math.max(0, Math.max(...sim.karts.map((o) => o.kills)) - k.kills - 1) * 0.04), /* peeche wale ko halka catch-up boost */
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
        kbx: k.kbx, kbz: k.kbz, dt, bounds: HALF - WALL - PHYS.kartRadius, walls }); /* outer wall bhi wahi radius jo inner walls ka */
      k.x = mv.x; k.z = mv.z; k.vx = mv.vx; k.vz = mv.vz; k.kbx = mv.kbx; k.kbz = mv.kbz;
      const kb = decayKnockback({ x: k.kbx, z: k.kbz }, dt, surface, k.grounded);
      k.kbx = kb.x; k.kbz = kb.z; }
    /* player unstuck assist — HAR level par (ground/deck/tunnel): block/rail
       mein pin ho toh sabse khuli disha sample karke wahan shove karo */
    if (!k.bot) {
      if (k.unstuckT > 0) k.unstuckT -= dt;
      else if (Math.abs(throttle) > 0.4 && inp.steer === 0 && sim.elapsed > 2 && k.grounded && Math.hypot(k.x - k.lastX, k.z - k.lastZ) < 40) { /* steer dabaa hai toh ladai hai, atka nahi */
        k.stuckT += dt;
        if (k.stuckT > 0.6) {
          k.stuckT = 0; k.unstuckT = 0.55; k.stuckN++; k.stuckWin = 10;
          let bestA = k.angle + Math.PI, bestScore = -Infinity;
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            const px = k.x + Math.cos(a) * 170, pz = k.z + Math.sin(a) * 170;
            if (Math.abs(px) > HALF - WALL - PHYS.kartRadius || Math.abs(pz) > HALF - WALL - PHYS.kartRadius) continue;
            const gh = groundHeight(sim.map, px, pz, k.lvl, k.y);
            if (gh.y - k.y > 52) continue; /* unchi deewar/ramp-side disha nahi */
            let clear = 0;
            for (const w of allWalls(sim.map)) {
              if (!wallApplies(w, k.lvl)) continue;
              if (Math.abs(px - w.x) < w.w / 2 + PHYS.kartRadius && Math.abs(pz - w.z) < w.d / 2 + PHYS.kartRadius) { clear = -1; break; }
            }
            if (clear < 0) continue;
            for (const o of sim.karts) { if (o.idx !== k.idx && o.alive && Math.hypot(px - o.x, pz - o.z) < 150) { clear = -1; break; } }
            if (clear < 0) continue;
            /* reverse-of-facing aur centre ki taraf halki preference */
            const score = Math.cos(angDiff(a, k.angle + Math.PI)) * 0.6
              + Math.cos(angDiff(a, Math.atan2(-k.z, -k.x))) * 0.4 - Math.abs(gh.y - k.y) / 300;
            if (score > bestScore) { bestScore = score; bestA = a; }
          }
          k.unstuckA = bestA; k.smSteer = 0; k.smMx = 0; k.smMy = 0; /* nose snap nahi — drive-assist ghumayega */
          k.vx = Math.cos(bestA) * 90; k.vz = Math.sin(bestA) * 90; k.lastX = k.x; k.lastZ = k.z; /* halka shove — 250 par kart phenkta tha (bug 95), asal kaam drive-assist ka hai */
          sim.events.push({ k: "land", x: k.x, z: k.z, a: k.idx });
        }
      } else { k.stuckT = 0; k.lastX = k.x; k.lastZ = k.z; }
      /* bridge-neeche rescue (bug 47): flyover ke neeche dheema atka ho
         (pillar/rail ke beech slide hota rehta hai, upar wala displacement
         check kabhi trigger nahi hota tha) ya unstuck 3 baar fail ho —
         khuli jagah rescue, HP/weapon barkarar. */
      if (k.stuckWin > 0) { k.stuckWin -= dt; if (k.stuckWin <= 0) k.stuckN = 0; }
      const underDeck = k.lvl === 0 && k.grounded && MAPS[sim.map].segs.some((sg) => sg.k === "deck" && inSeg(sg, k.x, k.z));
      /* pit escape: gaddhe/corner me slide hota rehta tha — displacement
         check trigger hi nahi hota tha, kart phasa rehta tha. Throttle
         dabaa hai, grounded hai, phir bhi speed ~0 hai 2.4s tak (under-deck
         par 1.4s) toh khuli spawn jagah rescue, HP/weapon barkarar. */
      const nearWall = allWalls(sim.map).some((w) => wallApplies(w, k.lvl) &&
        Math.abs(k.x - w.x) < w.w / 2 + 85 && Math.abs(k.z - w.z) < w.d / 2 + 85);
      const pitPinned = k.grounded && nearWall && Math.abs(throttle) > 0.4 && Math.hypot(k.vx, k.vz) < 65; /* sirf deewar/gaddha-pin par, kart-kart takkar par nahi */
      if (sim.elapsed > 2 && ((underDeck && Math.hypot(k.vx, k.vz) < 100) || pitPinned)) k.rescueT += dt; else k.rescueT = 0;
      if (k.rescueT > (underDeck ? 1.4 : 2.4) || k.stuckN >= 3) rescueKart(sim, k);
    }
    k.wheelSpin += (f * dt) / 17;
    /* ===== multi-level height: ramp par smooth chadhai/utrai, deck se
       drop-gap/jump par girna, tunnel roof se takrana — lvl hint se overlap
       resolve hota hai (deck ke neeche ground, tunnel ke upar ground). ===== */
    let fl = groundHeight(sim.map, k.x, k.z, k.lvl, k.y);
    /* platform kinara: centre kinare se bahar jaate hi kart gir/hang ho jata
       tha jabki aadha kart abhi deck/ramp par tha. Grounded kart ke neeche
       4 support probe (aage-peeche-bagal, 36u) — ek bhi usi level par ho
       toh support barkarar, kart kinare par teeter/hang nahi karega aur
       poora bahar nikalne par hi girega (drop-gap bhi waisa hi). */
    if (wasGrounded && k.vy <= 0 && fl.y < k.y - 30) {
      const caP = Math.cos(k.angle), saP = Math.sin(k.angle);
      for (const [ox, oz] of [[caP * 36, saP * 36], [-caP * 36, -saP * 36], [-saP * 36, caP * 36], [saP * 36, -caP * 36]] as const) {
        const pr = groundHeight(sim.map, k.x + ox, k.z + oz, k.lvl, k.y);
        if (pr.l === k.lvl && pr.y >= k.y - 18) { fl = pr; break; }
      }
    }
    /* step-up sirf zameen par 52 (curb/ramp-side); hawa mein sirf 18 (landing
       assist). Pehle vy>0 par guard hi nahi tha: deck ke bagal jump (apex
       84-105 > 80 deck-detect) karke footprint mein ghuste hi y=150 snap-up
       ho jata tha — bina ramp deck par. Ab kinare se slide hoga. */
    const stepUp = wasGrounded && k.vy <= 0 ? 52 : 18;
    if (fl.y - k.y > stepUp) {
      /* side se deck/ramp ke unche hisse par snap-up nahi — kinare ke saath
         SLIDE karo (ek axis rakho), corner par peeche eject; purana full
         revert kart ko kinare par pin kar deta tha (Sugar ramp-edge stuck) */
      const tryX = groundHeight(sim.map, k.x, prevZ, k.lvl, k.y);
      const tryZ = groundHeight(sim.map, prevX, k.z, k.lvl, k.y);
      if (tryX.y - k.y <= stepUp) { k.z = prevZ; k.vz = 0; fl = tryX; }
      else if (tryZ.y - k.y <= stepUp) { k.x = prevX; k.vx = 0; fl = tryZ; }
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
    const lim = HALF - WALL - PHYS.kartRadius;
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
    if (inp.fire && k.fireCd <= 0) {
      fireWeapon(sim, k);
      /* bot fire latch per-shot: ek think-decision = ek hi shot. Pehle aiFire
         poore react interval latch rehta tha — ek roll par mg ki poori burst
         (range/mercy badal jaaye tab bhi) nikal jaati thi. Agla shot agle
         botThink decision par hi hoga. */
      if (k.bot) { k.aiFire = false; inp.fire = false; }
    }
  }
  /* kart vs kart — overlap separation oriented ellipse se: visual kart
     ~214 lamba x ~146 chauda hai, purana diameter 88 par kart ek-doosre
     ke andar ghuse dikhte the. Har kart ka radius delta-direction me
     (lamba 107 / chauda 73, 0.94 forgiving) jodkar required doori. */
  const ellipseR = (angle: number, nx: number, nz: number) => {
    const c = Math.cos(angle), sn = Math.sin(angle);
    const along = nx * c + nz * sn, side = -nx * sn + nz * c;
    return 1 / Math.sqrt((along / 107) ** 2 + (side / 73) ** 2);
  };
  for (let i = 0; i < sim.karts.length; i++) for (let j = i + 1; j < sim.karts.length; j++) {
    const a = sim.karts[i], b = sim.karts[j];
    if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 55) continue;
    const ddx = b.x - a.x, ddz = b.z - a.z, dd = Math.hypot(ddx, ddz) || 1;
    const need = ellipseR(a.angle, ddx / dd, ddz / dd) + ellipseR(b.angle, ddx / dd, ddz / dd);
    const hit = kartKartCollision(a, b, { diameter: need });
    if (hit) {
      a.x = hit.a.x; a.z = hit.a.z; a.vx = hit.a.vx; a.vz = hit.a.vz;
      b.x = hit.b.x; b.z = hit.b.z; b.vx = hit.b.vx; b.vz = hit.b.vz;
      if ((a.boostT > 0 || a.beastT > 0) && hit.impact > (a.beastT > 0 ? 180 : 240) && a.ramCd <= 0) { a.ramCd = 0.9; damage(sim, b, a.beastT > 0 ? DMG.beastRam : DMG.ram, a.idx, hit.nx * (a.beastT > 0 ? 400 : 300), hit.nz * (a.beastT > 0 ? 400 : 300)); }
      if ((b.boostT > 0 || b.beastT > 0) && hit.impact > (b.beastT > 0 ? 180 : 240) && b.ramCd <= 0) { b.ramCd = 0.9; damage(sim, a, b.beastT > 0 ? DMG.beastRam : DMG.ram, b.idx, -hit.nx * (b.beastT > 0 ? 400 : 300), -hit.nz * (b.beastT > 0 ? 400 : 300)); }
    }
  }
  /* kart-kart push ke baad wall re-resolve: bot player ko deewar me dhakele to
     wapas bahar, wedge ping-pong band */
  for (const k of sim.karts) {
    if (!k.alive) continue;
    const lim2 = HALF - WALL - PHYS.kartRadius;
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
    p.life -= dt; if (p.armT > 0) p.armT -= dt;
    if (p.life <= 0) { dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 110, DMG.rocket, p.owner, false, p.y); else if (p.kind === "mine") explode(sim, p.x, p.z, 185, DMG.bomb, p.owner, true, p.y - 12); continue; }
    if (p.kind === "rocket") {
      const owner = sim.karts[p.owner];
      let best: Kart | null = null, bd = 600 ** 2;
      for (const o of sim.karts) {
        if (o.idx === p.owner || !o.alive || o.graceT > 0 || Math.abs(o.y + 30 - p.y) > 90) continue; /* rocket doosre level / respawn-grace wale ko nahi dhoondhta — grace par lock = spawn-camp + waste */
        const d = dist2(p.x, p.z, o.x, o.z);
        const toA = Math.atan2(o.z - p.z, o.x - p.x);
        if (d < bd && Math.abs(angDiff(toA, p.angle)) < 1.15) { bd = d; best = o; } /* sirf saamne cone mein lock */
      }
      if (best) {
        const want = Math.atan2(best.z - p.z, best.x - p.x);
        p.angle = wrapAngle(p.angle + clamp(angDiff(want, p.angle), -1.9 * dt, 1.9 * dt));
      }
      const sp = Math.min(660, Math.hypot(p.vx, p.vz) + 560 * dt);
      p.vx = Math.cos(p.angle) * sp; p.vz = Math.sin(p.angle) * sp;
      if (owner && Math.random() < dt * 16) sim.events.push({ k: "smoke", x: p.x, z: p.z }); /* per-step 0.7 = 42 event/s/rocket tha */
    }
    if (p.kind === "mine") {
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.y += p.vy * dt; p.vy -= PHYS.gravity * dt;
      const mf = groundHeight(sim.map, p.x, p.z, p.lvl, p.y).y + 12; /* floor firing level par lock — tunnel mine y>-60 uthte hi ground floor (0) se takra kar hawa mein nahi phatega */
      if (p.y <= mf) {
        if (p.armT > 0) { /* arm delay: zameen par ruk kar arm hoga, phir phatega */
          p.y = mf; p.vy = 0; p.vx *= 0.6; p.vz *= 0.6;
          continue; /* armT 0 hote hi agle step explode */
        }
        dead.add(p); explode(sim, p.x, p.z, 185, DMG.bomb, p.owner, true, mf - 12); continue;
      }
    } else { p.x += p.vx * dt; p.z += p.vz * dt; }
    if (Math.abs(p.x) > HALF - WALL || Math.abs(p.z) > HALF - WALL) {
      dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 110, DMG.rocket, p.owner, false, p.y); continue;
    }
    let hitObs = false;
    /* goli apne level ki deewar par rukegi — chhupna asli kaam karega */
    if (!hitObs) for (const w of allWalls(sim.map)) {
      const baseY = w.l === 1 || w.l === 3 ? DECK_Y : w.l === 2 || w.l === 4 ? TUN_Y : 0;
      const topY = w.l === 3 ? DECK_Y + 45 : w.l === 4 ? 30 : baseY + 95;
      if (p.y < baseY - 15 || p.y > topY) continue;
      if (Math.abs(p.x - w.x) < w.w / 2 + PHYS.projRadius && Math.abs(p.z - w.z) < w.d / 2 + PHYS.projRadius) { hitObs = true; break; }
    }
    if (hitObs) { dead.add(p); if (p.kind === "rocket") explode(sim, p.x, p.z, 110, DMG.rocket, p.owner, false, p.y); else if (p.kind === "mine" && p.armT <= 0) explode(sim, p.x, p.z, 185, DMG.bomb, p.owner, true, p.y - 12); else if (p.kind !== "mine") sim.events.push({ k: "spark", x: p.x, z: p.z }); continue; }
    for (const k of sim.karts) {
      if (!k.alive) continue;
      if (p.kind === "mine") {
        if (p.armT > 0 || (k.idx === p.owner && p.life > 0.8) || Math.abs(k.y + 30 - p.y) > 75) continue; /* arm hone tak koi contact blast nahi, owner ko thoda extra */
        if (projectileHitsKart(p.x, p.z, k.x, k.z, "mine")) { dead.add(p); explode(sim, p.x, p.z, 185, DMG.bomb, p.owner, true, p.y - 12); break; }
      } else {
        if (k.idx === p.owner || Math.abs(k.y + 30 - p.y) > 68) continue;
        if (projectileHitsKart(p.x, p.z, k.x, k.z, p.kind)) { /* kartRadius+projRadius, flat 40 nahi */
          dead.add(p);
          if (p.kind === "rocket") explode(sim, p.x, p.z, 110, DMG.rocket, p.owner, false, p.y);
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
        /* surprise box iske home spot par baitha ho toh respawn taal do —
           warna do box ek jagah stack, ek drive mein dono loot */
        if (p.kind !== "surprise" && sim.pickups.some((q) => q !== p && q.active && q.lvl === p.hlvl && dist2(q.x, q.z, p.hx, p.hz) < 90 ** 2)) { p.respawnT = 1.5; continue; }
        p.active = true;
        if (p.kind === "surprise") {
          /* Rahasya Box reachable gift spot par, kisi bhi level — par kisi
             active gift ke upar stack nahi (Desert/Candy deck par mystery
             doosre box ke andar chhup jata tha) aur wahi spot dobara nahi */
          const spots = MAPS[sim.map].picks.filter((spot) =>
            !(spot.x === p.x && spot.z === p.z && spot.l === p.lvl) &&
            !sim.pickups.some((q) => q !== p && q.active && q.lvl === spot.l && dist2(q.x, q.z, spot.x, spot.z) < 90 ** 2));
          const home = MAPS[sim.map].picks.find((spot) => spot.kind === "surprise")!;
          const spot = spots.length ? spots[Math.floor(Math.random() * spots.length)] : home;
          p.x = spot.x; p.z = spot.z; p.lvl = spot.l; p.y = lvlY(spot.l);
          p.hx = spot.x; p.hz = spot.z; p.hlvl = spot.l;

        } else if (p.hkind !== "repair" && (p.kind === "repair" || Math.random() < 0.35)) {
          /* heal HOME spot stable rahe, par reroll se bana repair permanent
             nahi: pehle kind repair bante hi woh spot hamesha repair rehta
             tha, match bhar repair box badhte jate the */
          const pool: PickupKind[] = ["rocket", "mine", "mg", "dhol", "shield", "boost", "magnet", "repair"];
          p.kind = pool[Math.floor(Math.random() * pool.length)];
        }
        if (p.kind !== "surprise") { p.x = p.hx; p.z = p.hz; p.lvl = p.hlvl; p.y = lvlY(p.hlvl); }
      }
      continue;
    }
    /* 98: pickup SABSE PAAS wale kart ko milega, array ke pehle ko nahi;
       magnet pull bhi nearest magnet-kart ki taraf hi hoga. */
    let nearK: Kart | null = null, nearD = Infinity, magK: Kart | null = null, magD = Infinity;
    for (const k of sim.karts) {
      if (!k.alive || Math.abs(k.y - p.y) >= 85) continue; /* gift sirf apne level se lootega */
      const d = Math.sqrt(dist2(p.x, p.z, k.x, k.z));
      if (d < PHYS.kartRadius + 38 && d < nearD) { nearD = d; nearK = k; } /* gift box ~70 wide: kart edge + box half */
      if (k.magnetT > 0 && d < 310 && d > 56 && d < magD) { magD = d; magK = k; }
    }
    if (p.respawnT > 0) { p.respawnT -= dt; continue; } /* waste-hold cooldown: box wahi hai, turant dobara trigger nahi */
    if (nearK) {
      const wasted = applyPickup(sim, nearK, p.kind);
      if (wasted) p.respawnT = 3; /* full ammo+HP par box consume nahi, 3s baad phir milega */
      else { p.active = false; p.respawnT = p.kind === "surprise" ? 14 : 4 + Math.random() * 2; }
    } else if (magK && losClear(sim.map, p.x, p.z, magK.x, magK.z, p.lvl)) {
      /* magnet deewar ke paar / deck-edge se bahar gift nahi kheenchega —
         warna gift hawa mein stranded (y deck ka, jagah ground ki) */
      const nx = p.x + ((magK.x - p.x) / magD) * 400 * dt, nz = p.z + ((magK.z - p.z) / magD) * 400 * dt;
      if (Math.abs(groundHeight(sim.map, nx, nz, p.lvl, p.y).y - p.y) <= 60) { p.x = nx; p.z = nz; }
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
  shield: THREE.Mesh; shadowBlob: THREE.Mesh; flames: THREE.Mesh[]; nameSprite: THREE.Sprite; nameCanvas: HTMLCanvasElement;
  nameKey: string; nameHp: number; nameDrawT: number; nameMe: boolean; nameColor: string; nameFade: number; nameScale: number; emoteSprite: THREE.Sprite; emoteKey: number; prevY: number; squash: number; pop: number;
  octo: THREE.Group; octoOn: boolean; beast: THREE.Group; beastOn: boolean; normalParts: THREE.Object3D[]; roll: number; pitch: number;
  mounts: Record<Exclude<Weapon, "none">, BuiltWeaponMount>; fireT: number; prevAmmo: number; prevWeapon: Weapon; flashT: number; viewIdx: number;
};
type ProjView = { x: number; z: number; y: number; kind: "bullet" | "rocket" | "mine"; angle: number; owner: number };
type PickView = { x: number; z: number; y: number; kind: PickupKind; active: boolean };

class Scene3D {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera: THREE.PerspectiveCamera;
  karts: KartMesh[] = []; pickups: { group: THREE.Group; holder: THREE.Group; ring: THREE.Mesh; glow: THREE.Sprite; kind: string }[] = [];
  projPool: { group: THREE.Group; parts: Partial<Record<ProjView["kind"], BuiltProjectile>> }[] = [];
  shockwaves: { blast: BuiltShockwave; t: number }[] = []; rangeRing: THREE.Mesh | null = null; /* shockwave range preview, outer r=260 */
  platform: THREE.Mesh; floorMat: THREE.MeshStandardMaterial | null = null; floorTex = {} as Record<MapId, THREE.Texture>; mapTheme: MapId = "snow"; themeGroups: Record<string, THREE.Group> = {}; mapGroups = {} as Record<MapId, THREE.Group>; themeDecor = {} as Record<MapId, THREE.Group>; roofMats = {} as Record<MapId, THREE.MeshStandardMaterial>; tunWallMats = {} as Record<MapId, THREE.MeshStandardMaterial[]>; /* per-face repeat (bug67): ek map ke saare tunnel-wall materials, fade sab par */ ceilMats = {} as Record<MapId, THREE.MeshStandardMaterial>; skyMat: THREE.MeshBasicMaterial | null = null; skyTex = {} as Record<MapId, THREE.Texture>; waterMat: THREE.MeshStandardMaterial | null = null; aoMat: THREE.MeshBasicMaterial | null = null; topView = false; freeCam: { p: THREE.Vector3; l: THREE.Vector3 } | null = null; menuBackdrop!: THREE.Mesh; arenaObjects: {o:THREE.Object3D;vis:boolean}[] = []; trailMesh!: THREE.InstancedMesh; trailTArr=new Float32Array(720).fill(1); trailHead=0; trailAt=new Float32Array(TOTAL).fill(-1); /* per-kart trail timer — shared tha toh sirf pehla kart trail chhodta tha */ private trailM=new THREE.Matrix4(); private trailQ=new THREE.Quaternion(); private trailE=new THREE.Euler(); private trailC=new THREE.Color();
  sun: THREE.DirectionalLight; camHeading = 0; camPos = new THREE.Vector3(250, 190, 1560);
  fov = 58; shake = 0; camPull = 0; camDrop = 0; private renderPos = new THREE.Vector3(); time = 0; mobile = false; pixelRatio = 1; viewW = 844; viewH = 390;
  /* camera follow state: pull/drop/lift instant-in + flicker-hold smooth
     release (bug8), apne kart ki velocity estimate (guest par
     steer/lateral host state me aata hi nahi — position delta hi sach hai) */
  private camLiftY = 0; private camPullHold = 0; private camDropHold = 0; private camReverse = 0; /* reverse par camera saamne ki taraf ghumne ka blend 0..1 */
  private camVelX = 0; private camVelZ = 0; private camPrevX = 0; private camPrevZ = 0; private camPrevOk = false;
  private plateTmp = new THREE.Vector3();
  /* occlusion occluder cache (map badle tabhi rebuild): deck pillars +
     perimeter props (palm/tree/lamp/banner) — har frame alloc nahi */
  private occCache: { map: MapId; pillars: [number, number][]; peri: ReturnType<typeof defaultPerimeterProps> } | null = null;
  /* quality ladder: 0 high / 1 medium / 2 low / 3 potato (DPR+shadow+particles) */
  qualityTier = 0; private basePixelRatio = 1; private particleScale = 1;
  decorSprites: THREE.Sprite[] = []; private lastMenuState: boolean | null = null;
  pickupBlobs!: THREE.InstancedMesh; private blobM = new THREE.Matrix4(); private blobQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  private pickupCache = new Map<string, THREE.Group>();
  private projTemplate: THREE.Group | null = null;
  private blobGeo: THREE.BufferGeometry | null = null; private blobMat: THREE.Material | null = null;
  private wheelKey = ""; private wheelIdx = -1; private trailTick = false;
  private qUpStreak = 0; private qChangedAt = 0; private qPeak = 0; /* menu mein seekha display refresh ceiling (30/50Hz) */
  private tmpA = new THREE.Vector3(); private tmpB = new THREE.Vector3(); private sunCell = "";
  private burstC = new THREE.Color(); private trailEndC = new THREE.Color(0x8a94b8); /* halka periwinkle fade confetti lagta tha */
  private pPosAttr!: THREE.BufferAttribute; private pColAttr!: THREE.BufferAttribute; private pSizeAttr!: THREE.BufferAttribute;
  private pAttrDirty = false;
  pGeo: THREE.BufferGeometry; pPos: Float32Array; pCol: Float32Array; pSize: Float32Array;
  pVel: Float32Array; pLife: Float32Array; pMax: Float32Array; pGrav: Float32Array; pHead = 0;
  rings: { mesh: THREE.Mesh; t: number; maxR: number }[] = [];
  floats: { sprite: THREE.Sprite; canvas: HTMLCanvasElement; t: number; w: number; h: number }[] = []; private floatHead = 0;
  puffs: { sprite: THREE.Sprite; t: number; life: number; grow: number }[] = [];
  glowTex: THREE.Texture; emoteTex = new Map<string, THREE.Texture>();
  constructor(container: HTMLElement) {
    const mobile = Math.min(window.innerWidth, window.innerHeight) < 820 && window.matchMedia("(pointer:coarse)").matches; /* chhoti desktop window mobile nahi — DPR 1.75 milega */
    this.mobile = mobile;
    this.renderer = new THREE.WebGLRenderer({ antialias: !mobile, powerPreference: "high-performance", stencil: false, alpha: false });
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2); this.pixelRatio = Math.min(this.basePixelRatio, mobile ? 1.25 : 1.75); this.qualityTier = mobile ? 2 : 1; this.particleScale = mobile ? 0.4 : 0.65; this.qChangedAt = performance.now(); /* 0 tha toh pehle hi eval par downgrade ho jata tha */ /* initial DPR cap: mobile 1.5 / desktop 1.75 = ladder tier 1; tier 0 (mobile 1.75 / desktop 2) adaptQuality tabhi dega jab FPS headroom prove ho — sharp bina lag risk */
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.shadowMap.enabled = !mobile; /* mobile: blob shadows only, shadow sampling bhi off */
    this.renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    container.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(58, 1, 5, 4500);
    this.scene.background = new THREE.Color(0x79c7ff);
    if (!mobile) { const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.22; pmrem.dispose(); } /* mobile: IBL har PBR fragment par mehenga — hemi badha kar compensate */
    this.scene.fog = new THREE.Fog(0xcfe9ff, 3400, 6400);
    this.glowTex = radialTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)");
    const hemi = new THREE.HemisphereLight(0xeaf7ff, 0x8b8fe0, mobile ? 1.3 : 1.05);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff6dd, 2.45);
    this.sun.castShadow = !mobile; /* blob shadows keep karts grounded on mobile */
    this.sun.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -660; sc.right = 660; sc.top = 660; sc.bottom = -660; sc.near = 100; sc.far = 3400;
    this.sun.shadow.bias = -0.0006;
    this.sun.position.set(850, 1500, 520); this.scene.add(this.sun); this.scene.add(this.sun.target);
    if (!mobile) { const fill = new THREE.DirectionalLight(0xffffff, 0.24);
    fill.position.set(-900, 700, -600); this.scene.add(fill); } /* mobile: teesri light band */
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
    for (let i = 0; i < 64; i++) this.pickups.push(this.buildPickup()); /* 23: density cap 60 tak slots */
    this.pickupBlobs = new THREE.InstancedMesh(new THREE.CircleGeometry(51, 24),
      new THREE.MeshBasicMaterial({ color: 0x1e1b4b, transparent: true, opacity: 0.28, depthWrite: false }), 64);
    this.pickupBlobs.frustumCulled = false; this.pickupBlobs.renderOrder = 1;
    { const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < 64; i++) this.pickupBlobs.setMatrixAt(i, zero); }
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
      new THREE.MeshBasicMaterial({transparent:true,opacity:.24,depthWrite:false}),720); /* 6 kart x 2 tyre x ~25/s = ring ~2.4s */
    this.trailMesh.frustumCulled=false; this.trailMesh.renderOrder=2;
    const zero=new THREE.Matrix4().makeScale(0,0,0);
    for(let i=0;i<720;i++){ this.trailMesh.setMatrixAt(i,zero); this.trailMesh.setColorAt(i,this.trailC.set(0x8a94b8)); }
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
    /* tunnel deewar per-face repeat (bug67): har box ke face ki lambai ke
       hisaab se repeat; saare materials fade list mein (andar opacity .45) */
    const tunWallMats: THREE.MeshStandardMaterial[] = [];
    this.tunWallMats[id] = tunWallMats;
    const addMatBox = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
      const mats = tunnelWallBoxMaterials(id, w, d);
      for (const mt of mats) if (!tunWallMats.includes(mt)) tunWallMats.push(mt);
      const mm = new THREE.Mesh(this.unitBox, mats);
      mm.scale.set(w, h, d); mm.position.set(x, y, z); mm.rotation.x = rx; mm.rotation.z = rz;
      mm.receiveShadow = true; roof.add(mm);
    };
    for (const s of m.segs) {
      const alongX = s.w >= s.d;
      if (s.k === "deck") {
        /* slab underside kaala padta tha (sun upar se, neeche sirf hemi):
           bottom face halka rang + halki emissive, mergeStatic bake kar lega */
        const underCol = new THREE.Color(P.deck).lerp(new THREE.Color(0xffffff), 0.52);
        const underMat = new THREE.MeshStandardMaterial({ color: underCol, roughness: 0.8, emissive: underCol.clone().multiplyScalar(0.38), emissiveIntensity: 1 });
        const deckSide = this.mat(P.deck, 0.55);
        const slab = new THREE.Mesh(this.unitBox, [deckSide, deckSide, deckSide, underMat, deckSide, deckSide]);
        slab.scale.set(s.w, 20, s.d); slab.position.set(s.x, DECK_Y - 10, s.z);
        slab.castShadow = true; slab.receiveShadow = true; G.add(slab);
        const L = alongX ? s.w : s.d, Wd = alongX ? s.d : s.w;
        const strip = buildRoadStrip(L, Wd - 26, { kerbH: 5, tint: id === "desert" ? "#33261E" : id === "candy" ? "#2B1E2B" : "#20242F" });
        strip.position.set(s.x, DECK_Y + 0.6, s.z); /* road surface = physics floor, kart tyre andar nahi */
        strip.rotation.y = alongX ? Math.PI / 2 : 0;
        G.add(strip);
        /* accent edge trim + underside cross-beams: flyover ground se padha jaye */
        for (const sd of [-1, 1]) {
          if (alongX) this.addBox(G, s.w, 4, 17, s.x, DECK_Y + 1, s.z + sd * (s.d / 2 - 9), P.accent, 0.5);
          else this.addBox(G, 17, 4, s.d, s.x + sd * (s.w / 2 - 9), DECK_Y + 1, s.z, P.accent, 0.5);
        }
        for (let t = -L / 2 + 230; t <= L / 2 - 200; t += 460) {
          const beamCol = "#" + new THREE.Color(P.deck).lerp(new THREE.Color(0xffffff), 0.4).getHexString();
          if (alongX) this.addBox(G, 54, 34, s.d - 34, s.x + t, DECK_Y - 27, s.z, beamCol, 0.65);
          else this.addBox(G, s.w - 34, 34, 54, s.x, DECK_Y - 27, s.z + t, beamCol, 0.65);
        }
        const ao = new THREE.Mesh(new THREE.PlaneGeometry(s.w + 24, s.d + 24), this.aoMaterial());
        ao.rotation.x = -Math.PI / 2; ao.position.set(s.x, 0.9, s.z); ao.renderOrder = 1; G.add(ao);
      } else if (s.k === "tunnel") {
        this.addBox(G, s.w, 14, s.d, s.x, TUN_Y - 7, s.z, P.tunnel, 0.85);
        const L = alongX ? s.w : s.d, Wd = alongX ? s.d : s.w;
        const strip = buildRoadStrip(L, Wd - 26, { kerbH: 5, tint: "#1D212A" });
        strip.position.set(s.x, TUN_Y + 0.6, s.z);
        strip.rotation.y = alongX ? Math.PI / 2 : 0;
        G.add(strip);
        /* Wd-26 = deewar inner faces ke beech ki clear width (walls seg edge
           par centred, 26 thick). Wd pass karne par strips deewar mein buried. */
        const dress = buildTunnelDressing(id, L, Wd - 26); /* lights/hazard/exit frames, 2 draws */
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
          const strip = buildRoadStrip(hyp, Wd - 70, { kerbH: 5, tint: s.k === "tramp" ? "#1D212A" : id === "desert" ? "#33261E" : id === "candy" ? "#2B1E2B" : "#20242F" });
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
          } else if (s.ax === "x") { this.addBox(G, hyp, 42, 15, s.x, midY + 20, s.z + off + (off > 0 ? 5 : -5), P.rail, 0.55, 0, ang);
            this.addBox(G, hyp, 7, 27, s.x, midY + 44, s.z + off, P.accent, 0.5, 0, ang); }
          else { this.addBox(G, 15, 42, hyp, s.x + off + (off > 0 ? 5 : -5), midY + 20, s.z, P.rail, 0.55, -ang, 0);
            this.addBox(G, 27, 7, hyp, s.x + off, midY + 44, s.z, P.accent, 0.5, -ang, 0); }
        }
        for (let i = -1; i <= 1; i++) {
          const t = i * 0.28, px = s.ax === "x" ? s.x + t * L : s.x, pz = s.ax === "z" ? s.z + t * L : s.z;
          const py = midY + t * dy + 0.4; /* pehle -1.6: downhill sira ramp me dhansa, chevron aadha dikhta tha */
          const dirUp = Math.sign(s.y1 - s.y0) || 1; /* ^ chevron uphill ki taraf, seedhi patti nahi */
          for (const sd of [-1, 1]) {
            const cb = s.ax === "x"
              ? this.addBox(G, 76, 4, 17, px - dirUp * 16, py, pz + sd * 24, "#FFFFFF", 0.5, 0, ang)
              : this.addBox(G, 17, 4, 76, px + sd * 24, py, pz - dirUp * 16, "#FFFFFF", 0.5, -ang, 0);
            cb.rotation.y = sd * 0.6 * dirUp;
          }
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
        } else { /* ramp sign: ground-end par dono taraf post + chevron panel, door se padha jaye */
          { const atMin = s.y0 === 0, ex = s.ax === "x" ? s.x + (atMin ? -s.w / 2 : s.w / 2) : s.x;
            const ez = s.ax === "z" ? s.z + (atMin ? -s.d / 2 : s.d / 2) : s.z;
            const halfS = Wd / 2 + 30;
            for (const sd of [-1, 1]) {
              if (s.ax === "x") { this.addBox(G, 16, 150, 16, ex, 75, ez + sd * halfS, "#17365D", 0.5);
                this.addBox(G, 10, 64, 92, ex, 168, ez + sd * halfS, P.accent, 0.45);
                this.addBox(G, 12, 18, 58, ex, 168, ez + sd * halfS, "#FFFFFF", 0.45); }
              else { this.addBox(G, 16, 150, 16, ex + sd * halfS, 75, ez, "#17365D", 0.5);
                this.addBox(G, 92, 64, 10, ex + sd * halfS, 168, ez, P.accent, 0.45);
                this.addBox(G, 58, 18, 12, ex + sd * halfS, 168, ez, "#FFFFFF", 0.45); }
            } }
          /* flyover ramp support pillars under the high half */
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
      if (w.l === 1) { const rail = new THREE.Mesh(this.unitBox, wallBoxMaterials(id, w.w, w.d)); /* end-face smear fix */
        rail.scale.set(w.w > w.d ? w.w : Math.max(12, w.w * 0.6), 46, w.d >= w.w ? w.d : Math.max(12, w.d * 0.6)); rail.position.set(w.x, DECK_Y + 23, w.z); /* barrier visual patla: kart nose/side rail ke andar clip kam */
        rail.castShadow = true; rail.receiveShadow = true; G.add(rail); }
      else if (w.l === 2) addMatBox(w.w > w.d ? w.w : Math.max(12, w.w * 0.6), 150, w.d >= w.w ? w.d : Math.max(12, w.d * 0.6), w.x, TUN_Y + 75, w.z); /* tunnel deewar patli visual, fade andar */
    }
    /* hiding blocks har level par + accent cap */
    for (const b of m.blocks) {
      const base = lvlY(b.l);
      if (b.l === 2) this.addBox(G, b.w - 12, 88, b.d - 12, b.x, base + 44, b.z, P.tunWall, 0.65); /* block visual inset 6/side */
      else { const blk = new THREE.Mesh(this.unitBox, wallBoxMaterials(id, b.w, b.d)); /* end-face smear fix */
        blk.scale.set(b.w - 12, 88, b.d - 12); blk.position.set(b.x, base + 44, b.z); /* block visual inset: kart clip kam, collision wahi */
        blk.castShadow = true; blk.receiveShadow = true; G.add(blk); }
      this.addBox(G, b.w - 10, 7, b.d - 10, b.x, base + 92, b.z, P.deckTop, 0.55); /* patla inset cap, green platform nahi */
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
    ROADS[id].forEach(([rcx, rcz, rw, rd], i) => {
      const cx = rcx * ARENA_SCALE, cz = rcz * ARENA_SCALE, w = rw * ARENA_SCALE, d = rd * ARENA_SCALE;
      const alongX = w >= d;
      const strip = buildRoadStrip(alongX ? w : d, (alongX ? d : w) * 1.35,
        { kerbs: true, kerbH: 4, tint: id === "desert" ? "#33261E" : id === "candy" ? "#2B1E2B" : "#20242F" }); /* 29 Dec: sadak 35% chaudi + laal-safed kerb kinare — rasta ek nazar me saaf */
      strip.position.set(cx, 0.25 + i * 0.06, cz); /* pehle 6.6+ tha: kart road ke andar dhansa dikhta tha */
      strip.rotation.y = alongX ? Math.PI / 2 : 0;
      G.add(strip);
    });
    /* interior props: ek block = ek prop (pehle tree+landmark+banner ek hi
       block par stack hote the, oversize/clip). Banner sabse bade block par,
       deck blocks par tyres+cone, baaki landmark/tree/lamp cycle. */
    const placements: Parameters<typeof buildMapProps>[1] = [];
    let lmCount = 0; /* variant=i coupling se jelly/snowman/ruins kabhi spawn nahi hote the */
    const bigBlock = [...m.blocks].filter((b) => b.l === 0).sort((a, b) => b.w * b.d - a.w * a.d)[0];
    m.blocks.forEach((b, i) => {
      if (b.l === 2) return;
      /* block top = base+88, cap (centre +92, h7) top = base+95.5. 101 par
         saare block props cap ke 5.5 upar float karte the; 95 = halka sink. */
      const topY = lvlY(b.l) + 95;
      if (b === bigBlock) {
        /* scale 0.40: posts +-120 block ke andar (0.46 par +-138, 260-wide
           corner block ke edge se bahar float karte the) */
        placements.push({ kind: "banner", x: b.x, z: b.z, y: topY, scale: 0.4, rotY: Math.atan2(-b.x, -b.z), text: m.name.toUpperCase() });
        return;
      }
      if (b.l === 1) {
        placements.push({ kind: "tyres", x: b.x, z: b.z, y: topY, scale: 0.55, variant: i }); /* 29 Dec: deck cone hata — clutter kam */
        return;
      }
      if (i % 2 === 1) return; /* 29 Dec: aadhe block khaali — map saaf, raste par dhyaan */
      const kind = i % 4 === 0 ? "landmark" : "tree"; /* lamp hata diya */
      placements.push({ kind, x: b.x, z: b.z, y: topY, scale: kind === "tree" ? 0.34 : 0.3, variant: kind === "landmark" ? lmCount++ : i, rotY: Math.atan2(-b.x, -b.z) });
    });
    /* 29 Dec: spawn cone hataye — spawn pad hi kaafi hai, clutter kam */
    for (const sg of m.segs) {
      /* sirf flyover ramp: tramp ke low end (y=TUN_Y) par arch top ~185 tak
         jaakar ground floor phod deta tha, aur tunnel mouth par entrance
         arch pehle se bana hai. scale 0.88: pillar inner face 194*0.88=171,
         road (half 170) ke bahar — 0.68 par pillars drive line par the. */
      if (sg.k !== "framp") continue;
      const lowAtStart = sg.y0 < sg.y1;
      const ax = sg.ax === "x" ? sg.x + (lowAtStart ? -sg.w / 2 + 40 : sg.w / 2 - 40) : sg.x;
      const az = sg.ax === "z" ? sg.z + (lowAtStart ? -sg.d / 2 + 40 : sg.d / 2 - 40) : sg.z;
      placements.push({ kind: "arch", x: ax, z: az, y: Math.min(sg.y0, sg.y1), scale: 0.88, rotY: sg.ax === "x" ? Math.PI / 2 : 0 });
    }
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
    this.floorTex = { snow: groundTexture("snow", { repeat: [10, 10] }) } as unknown as Record<MapId, THREE.Texture>; /* baaki lazy: boot par 3 map build = loading stuck */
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
    /* theme tint + bahar wale decor props (arena ke andar drive-through nahi).
       candy group scale 0.72 size ke saath position ko bhi origin ki taraf
       kheenchta tha: corner decor 2050*0.72=1476 arena (HALF 1600) ke ANDAR
       aa jata tha. Isliye candy x/z cs se divide — size chhota, jagah bahar.
       Base water level y=-6 par (y=0 par float karta tha), isliye y-6/cs. */
    const desert = new THREE.Group(); const candy = new THREE.Group();
    const cs = 0.72;
    for (const [cx, cz] of [[-2050, -2050], [2050, -2050], [-2050, 2050], [2050, 2050]] as const) {
      for (let i = 0; i < 3; i++) { const crate = this.box(170 - i * 30, 130, 170 - i * 30, i % 2 ? "#C97F35" : "#E8A85C", cx + (i - 1) * 64, 59 + i * 124, cz, 0.85); crate.rotation.y = i * 0.4; desert.add(crate); }
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(22, 30, 210, 10), this.mat("#ffffff", 0.5)); trunk.position.set(cx / cs, 105 - 6 / cs, cz / cs); candy.add(trunk);
      const top = new THREE.Mesh(new THREE.SphereGeometry(150, 18, 14), this.mat("#EC4899", 0.45)); top.position.set(cx / cs, 290 - 6 / cs, cz / cs); top.scale.y = 0.82; candy.add(top);
      const top2 = new THREE.Mesh(new THREE.SphereGeometry(90, 16, 12), this.mat("#F472B6", 0.45)); top2.position.set((cx + 110) / cs, 225 - 6 / cs, (cz + 42) / cs); candy.add(top2);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.31, rr = 2250 + (i % 2) * 260;
      const lx = Math.cos(a) * rr, lz = Math.sin(a) * rr;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(18, 22, 320, 10), this.mat("#ffffff", 0.5)); pole.position.set(lx / cs, 160 - 6 / cs, lz / cs); candy.add(pole);
      const lolli = new THREE.Mesh(new THREE.SphereGeometry(130, 18, 14), this.mat(i % 2 ? "#EC4899" : "#A855F7", 0.4)); lolli.scale.set(1, 1, 0.42); lolli.position.set(lx / cs, 400 - 6 / cs, lz / cs); lolli.rotation.y = -a; candy.add(lolli);
    }
    candy.scale.setScalar(cs); desert.visible = false; candy.visible = false; S.add(desert); S.add(candy);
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
    const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(62, 22),
      new THREE.MeshBasicMaterial({ color: 0x1a3a5c, transparent: true, opacity: 0.28, depthWrite: false }));
    shadowBlob.rotation.x = -Math.PI / 2; shadowBlob.position.y = 2; shadowBlob.scale.set(1.15, 1.55, 1); shadowBlob.renderOrder = 1; group.add(shadowBlob);
    const outline = new THREE.Mesh(new THREE.RingGeometry(56, 64, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(uiColorOf(idx)), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    outline.rotation.x = -Math.PI / 2; outline.position.y = 3.5; outline.scale.set(1, 1.45, 1); outline.renderOrder = 2; group.add(outline); /* kart outline: zameen par rang wala ghera */
    /* OCTO RIDER gift form: purple/white 6-wheel octopus kart (GPT octopus-kart.png jaisa), bandar driver upar rehta hai */
    let normalParts: THREE.Object3D[] = [...body.children];
    const octo = new THREE.Group(); octo.visible = false; octo.scale.setScalar(1.04); octo.position.y = -3; body.add(octo);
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
    const beast = new THREE.Group(); beast.visible = false; beast.scale.setScalar(0.96); beast.position.y = -3; body.add(beast);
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
    /* shield = sirf kinara (fresnel rim) chamakta hai, beech poora saaf —
       pehle DoubleSide additive gumbad poore kart ko safed dhak deta tha,
       driver/kart dikhta hi nahi tha. Rim snow par bhi dikhta hai. */
    const shield = new THREE.Mesh(new THREE.SphereGeometry(54, 24, 16),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
        vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }",
        fragmentShader: "varying vec3 vN; varying vec3 vV; void main(){ float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4); gl_FragColor = vec4(vec3(0.10, 0.65, 1.0), 0.10 + rim * 0.95); /* spawn shield saaf dikhe, halka fill bhi */ }",
      }));
    shield.position.y = 46; shield.visible = false; shield.renderOrder = 6; group.add(shield);
    const nameCanvas = document.createElement("canvas"); nameCanvas.width = 320; nameCanvas.height = 84;
    const nameTex = new THREE.CanvasTexture(nameCanvas);
    /* depthTest TRUE: dusre ka naam+health deewar/deck ke paar nahi dikhta
       (wall silhouette plate ko clip karti hai, dikhe toh pura padha jata
       hai). Apna plate sync me depthTest:false rehta hai (centre, hamesha
       saaf). Scale/opacity/edge-clamp har frame sync ke plate pass me. */
    const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTex, transparent: true, depthWrite: false, depthTest: true }));
    nameSprite.scale.set(134, 35, 1); nameSprite.position.y = 152; nameSprite.renderOrder = 20; group.add(nameSprite);
    const emoteSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    emoteSprite.scale.set(34, 34, 1); emoteSprite.position.y = 192; emoteSprite.visible = false; group.add(emoteSprite);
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
    return { group, body, wheels, frontPivots, paint: [paint, paintDark, wheelMat], paintKey: color, glowMat, shield, shadowBlob, flames, nameSprite, nameCanvas, nameKey: "", nameHp: -1, nameDrawT: -9, nameMe: false, nameColor: "", nameFade: 1, nameScale: 35, emoteSprite, emoteKey: -2, prevY: 0, squash: 0, pop: 0, octo, octoOn: false, beast, beastOn: false, normalParts, roll: 0, pitch: 0, mounts, fireT: 0, prevAmmo: 0, prevWeapon: "none", flashT: 0, viewIdx: -1 };
  }
  drawName(km: KartMesh, name: string, hp: number, color: string, me: boolean, beast = false) {
    const hpBucket = Math.round(hp); /* HP number stale band: pehle /3 bucket, number 1-2 purana dikhta tha */
    const key = beast ? `BEAST|${name}` : name;
    if (key === km.nameKey && hpBucket === km.nameHp && me === km.nameMe && color === km.nameColor) return;
    /* sirf HP badla ho toh canvas redraw+texture upload 4Hz tak rok — regen par har frame 6 canvas upload hote the */
    if (key === km.nameKey && me === km.nameMe && color === km.nameColor && this.time - km.nameDrawT < 0.22) return;
    km.nameDrawT = this.time;
    km.nameKey = key; km.nameHp = hpBucket; km.nameMe = me; km.nameColor = color;
    const g = km.nameCanvas.getContext("2d")!;
    g.clearRect(0, 0, 320, 84);
    g.font = `900 ${beast ? 26 : 32}px 'Outfit Variable', sans-serif`; g.textAlign = "center";
    g.lineWidth = 7; g.strokeStyle = "rgba(20,40,70,.9)";
    const label = beast ? `BEAST ${name.slice(0, 10)}` : name.slice(0, 12); /* enemy beast label naam par hi */
    g.strokeText(label, 160, 28);
    g.fillStyle = beast ? "#FF3355" : me ? "#FDE047" : "#ffffff";
    g.fillText(label, 160, 28);
    const tw = g.measureText(label).width; /* player rang ka dot naam ke saath — board/minimap wala hi rang */
    g.fillStyle = beast ? "#FF3355" : color; g.beginPath(); g.arc(160 - tw / 2 - 20, 17, 10, 0, 7); g.fill();
    g.lineWidth = 3; g.strokeStyle = "#ffffff"; g.stroke();
    g.fillStyle = "rgba(20,40,70,.85)";
    g.beginPath(); g.roundRect(40, 40, 240, 36, 16); g.fill(); /* health bar mota: door se bhi padha jaye */
    g.strokeStyle = beast ? "#FF3355" : "#ffffff"; g.lineWidth = 4;
    g.beginPath(); g.roundRect(40, 40, 240, 36, 16); g.stroke();
    const w = 226 * clamp(hp / 100, 0, 1);
    g.fillStyle = hp > 45 ? "#4ADE2E" : hp > 22 ? "#FFC400" : "#FF3355";
    if (w > 6) { g.beginPath(); g.roundRect(47, 47, w, 22, 10); g.fill(); }
    g.fillStyle = "rgba(255,255,255,.35)";
    if (w > 6) { g.beginPath(); g.roundRect(47, 47, w, 9, 4); g.fill(); }
    g.font = "900 23px 'Outfit Variable', sans-serif"; g.lineWidth = 5; g.strokeStyle = "rgba(20,40,70,.9)";
    g.strokeText(String(Math.max(0, Math.round(hp))), 160, 67);
    g.fillStyle = "#ffffff"; g.fillText(String(Math.max(0, Math.round(hp))), 160, 67);
    (km.nameSprite.material as THREE.SpriteMaterial).map!.needsUpdate = true;
  }
  buildPickup() {
    const group = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(34, 44, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 4; group.add(ring);
    if (!this.blobGeo) { this.blobGeo = new THREE.CircleGeometry(26, 24); this.blobMat = new THREE.MeshBasicMaterial({ color: 0x1e1b4b, transparent: true, opacity: 0.28, depthWrite: false }); }
    /* blob shadow instanced hai (pickupBlobs) — per-pickup mesh nahi */
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(104, 104, 1); glow.position.y = 50; group.add(glow);
    const holder = new THREE.Group(); holder.position.y = GIFT_HOLDER_Y; group.add(holder);
    this.scene.add(group);
    return { group, holder, ring, glow, kind: "" };
  }
  pickupItem(kind: PickupKind): THREE.Group {
    const cachedItem = this.pickupCache.get(kind);
    if (cachedItem) return cachedItem.clone(); /* shared geo/mat clone — respawn par rebuild nahi */
    /* 30: loot random hai, isliye har normal box EK JAISA saaf "?" mystery
       box hai — kind ke rang se jhoota preview nahi. Sirf do pakke box alag
       dikhte hain: surprise (royal) aur repair (laal "+": preview = loot).
       66 verify: lid 82 x inner .72 x scale 1.18 = ~70 wide, kart ~120 —
       box bada nahi, road block nahi karta. */
    const built = kind === "repair" ? buildApprovedGiftBox(4, "+")
      : buildApprovedGiftBox(kind === "surprise" ? 0 : 1);
    const outer = new THREE.Group();
    built.group.scale.setScalar(1.18); /* lid 82 x inner .72 x 1.18 = ~70 wide (pehle .46 = sirf 27, ? dikhta hi nahi tha) */
    built.group.position.y = -64; /* holder 76 - 64 = base ~12 hover, bow top ~92 */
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
    slot.blast.group.scale.setScalar(1); slot.blast.group.position.set(x, y + 4, z); slot.blast.update(0); /* scale 1: blast outer 260 = damage/preview radius (90) */
  }
  /* floating damage/heal number: kart ke sir ke upar uthta hua label,
     nameSprite jaisa hi canvas sprite (depthTest off = deewar ke peeche
     bhi number dikhe). Pool reuse, har hit par naya texture nahi. */
  spawnFloat(x: number, y: number, z: number, text: string, color: string, big = false) {
    let f = this.floats.find((q) => q.t >= 1);
    if (!f) {
      if (this.floats.length >= 24) f = this.floats[this.floatHead++ % this.floats.length];
      else {
        const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 96;
        const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true }));
        sprite.renderOrder = 30; sprite.visible = false; this.scene.add(sprite);
        f = { sprite, canvas, t: 1, w: 110, h: 41 }; this.floats.push(f);
      }
    }
    const g = f.canvas.getContext("2d")!;
    g.clearRect(0, 0, 256, 96);
    g.font = `900 ${text.length > 7 ? 34 : 54}px 'Outfit Variable', sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; /* BLOCKED -25 lamba hai, canvas se bahar na kate */
    g.lineWidth = 11; g.strokeStyle = "rgba(13,32,70,.92)"; g.strokeText(text, 128, 50);
    g.fillStyle = color; g.fillText(text, 128, 50);
    (f.sprite.material as THREE.SpriteMaterial).map!.needsUpdate = true;
    (f.sprite.material as THREE.SpriteMaterial).opacity = 1;
    f.w = big ? 150 : 112; f.h = big ? 56 : 42;
    f.sprite.scale.set(f.w * 0.7, f.h * 0.7, 1);
    f.sprite.position.set(x + (Math.random() * 36 - 18), y, z);
    f.sprite.visible = true; f.t = 0;
  }
  /* hit-flash: victim kart ki paint laal chamakti hai (paint har kart ki
     apni hai — racers.ts fresh per racer, doosre kart par asar nahi) */
  flashKart(viewIdx: number) {
    const km = this.karts.find((q) => q.viewIdx === viewIdx);
    if (km) km.flashT = Math.max(km.flashT, 0.75); /* baar-baar hit par strobe nahi */
  }
  burst(x: number, y: number, z: number, color: string, n: number, speed: number, up = 240, size = 15, life = 0.65, grav = 620) {
    const c = this.burstC.set(color);
    const count = Math.max(1, Math.round(n * this.particleScale * 0.55)); /* confetti kam */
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
  ring(x: number, z: number, maxR: number, color: string, y = 7) {
    let r = this.rings[0]; for (const q of this.rings) if (q.t >= 1) { r = q; break; }
    r.t = 0; r.maxR = maxR;
    r.mesh.visible = true;
    r.mesh.position.set(x, y, z);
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
    this.pixelRatio = Math.min(this.basePixelRatio, (this.mobile ? [1.35, 1.35, 1.25, 1.0] : [2, 1.75, 1.5, 1.25])[tier] /* mobile match me DPR 1.35 se upar kabhi nahi: shaant pal me upgrade, ladai me tank */);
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
  /* Hysteresis (1s evals, frame-time EMA): thresholds display ceiling ke
     hisaab se — 30/50Hz screen par fps kabhi 57 nahi hoga, fixed 48/57
     ladder use potato par lock kar deta tha. Ceiling menu (halka scene)
     mein seekhte hain; 60Hz par wahi purane 48 down / 57 up. Step DOWN
     ceiling ke 80% se neeche (2 tier 58% se bhi neeche), step UP 3 straight
     in-match evals >= ceiling ke 95% aur >=8s since last change. */
  adaptQuality(fps: number, playing: boolean): boolean {
    const now = performance.now();
    if (!playing) {
      if (fps >= 20) this.qPeak = this.qPeak === 0 ? fps : Math.max(fps, this.qPeak * 0.9);
      this.qUpStreak = 0;
      return false;
    }
    const ceiling = this.qPeak > 0 ? this.qPeak : 60;
    const downAt = Math.min(48, ceiling * 0.8);
    const upAt = Math.min(57, ceiling * 0.95);
    if (fps < downAt) {
      this.qUpStreak = 0;
      if (this.qualityTier < 3 && now - this.qChangedAt > 1200) {
        this.applyQuality(this.qualityTier + (fps < downAt * 0.58 ? 2 : 1));
        this.qChangedAt = now; return true;
      }
    } else if (fps >= upAt) {
      if (this.qualityTier > 0 && ++this.qUpStreak >= 3 && now - this.qChangedAt > 8000) {
        this.qUpStreak = 0;
        this.applyQuality(this.qualityTier - 1);
        this.qChangedAt = now; return true;
      }
    } else this.qUpStreak = 0;
    return false;
  }
  /* respawn/spawn/death-cam switch: camera turant kart ke peeche, purana
     pull/drop/lift/velocity/reverse state saaf — warna camera arena paar
     lerp karke deewaar-pul ke andar se guzarta tha */
  snapCamera(x: number, y: number, z: number, angle: number) {
    this.camHeading = angle;
    this.camPos.set(
      clamp(x - Math.cos(angle) * CAMERA_CLOSE.spawnDist, -HALF + 55, HALF - 55),
      y + 150,
      clamp(z - Math.sin(angle) * CAMERA_CLOSE.spawnDist, -HALF + 55, HALF - 55));
    this.camPull = 0; this.camDrop = 0; this.camLiftY = 0;
    this.camPullHold = 0; this.camDropHold = 0; this.camReverse = 0;
    this.camVelX = 0; this.camVelZ = 0; this.camPrevOk = false; this.shake = 0;
  }
  private camFocusIdx = -1;
  resize(w: number, h: number) {
    this.viewW = w; this.viewH = h;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }
  sync(view: ViewKart[], projs: ProjView[], picks: PickView[], opts: {
    myIdx: number; elapsed: number; menu: boolean; home?: boolean; garage?: boolean; heroImg?: boolean; dt: number; countT: number; wheel?: string;
    charOf?: number[]; menuChar?: number; focusIdx?: number | null; /* death-cam: marne par killer kart */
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
      for (const tw of this.tunWallMats[this.mapTheme] ?? []) { /* per-face repeat ke saare materials ek saath fade */
        tw.opacity += ((inside ? 0.45 : 0.98) - tw.opacity) * Math.min(1, dt * 7); tw.depthWrite = tw.opacity > 0.5;
      }
    }
    for (const k of this.karts) k.group.visible = false;
    for (let i = 0; i < view.length; i++) {
      if (opts.menu && i !== 0) continue; /* showcase hamesha view[0] par hai — online ke baad myIdx badla toh monkey podium se gayab ho jata tha */
      const v = view[i];
      const meshIdx = opts.menu ? (opts.menuChar ?? 0) % TOTAL : (opts.charOf?.[i] ?? i) % TOTAL;
      const km = this.karts[meshIdx];
      if (!km) continue;
      km.viewIdx = i;
      km.group.visible = v.alive && (!opts.menu || i === 0);
      if (!v.alive) continue;
      if (km.prevY - v.y > 26 && Math.abs(v.y - groundHeight(this.mapTheme, v.x, v.z, v.lvl, v.y).y) < 2) km.squash = 1;
      km.prevY = v.y;
      km.squash = Math.max(0, km.squash - dt * 5);
      if (km.paintKey !== v.color) {
        km.paintKey = v.color;
        km.paint[0].color.set(v.color);
        km.paint[1].color.set(v.color).multiplyScalar(0.72);
        km.paint[2].color.set(CHARACTERS[meshIdx].accent); this.wheelKey = ""; /* purana wheel accent dusre kart par nahi chipkega */
        km.glowMat.color.set(v.color);
      }
      if (opts.wheel && (opts.menu ? i === 0 : i === opts.myIdx) && (opts.wheel !== this.wheelKey || i !== this.wheelIdx)) { this.wheelKey = opts.wheel; this.wheelIdx = i; km.paint[2].color.set(opts.wheel); }
      if (!!v.octo !== km.octoOn || !!v.beast !== km.beastOn) {
        km.octoOn = !!v.octo; km.beastOn = !!v.beast; km.pop = 1;
        km.octo.visible = km.octoOn && !km.beastOn;
        km.beast.visible = km.beastOn;
        for (const part of km.normalParts) {
          part.visible = (!km.octoOn && !km.beastOn) || part.name === "driver"; /* driver transform vehicle par, purani gaadi gayab */
        }
      }
      km.pop = Math.max(0, km.pop - dt * 3.2);
      if (opts.menu && i === 0) km.group.scale.set(1.22, 1.14, 1.18); else km.group.scale.setScalar(0.82 * (1 + km.pop * 0.08)); /* 29 Dec: driver+gaadi chhote (1.08->0.82, ~109x160) — map phaila lage, bhid nahi; menu kart alag bada rehta hai */
      km.group.position.set(v.x, v.y + (opts.menu && i === 0 ? 10 + Math.sin(this.time * 2.1) * 3.5 : 2), v.z); /* +2: wheel bottom road surface par, andar nahi */
      km.group.rotation.y = opts.menu && i === 0 ? -0.44 + Math.sin(this.time * 0.5) * 0.36 : Math.atan2(Math.cos(v.angle), Math.sin(v.angle)); /* demo2 jaisa 3/4 front pose, dheere oscillate — face+emblem+side sab dikhe */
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
      for (const p of km.frontPivots) p.rotation.y = wheelSteerAngle(v.steer);
      km.shield.visible = v.shield;
      if (km.flashT > 0) km.flashT = Math.max(0, km.flashT - dt * 2.6); /* tez chamak kam: dheere fade */
      for (const pm of [km.paint[0], km.paint[1]]) { pm.emissive.setRGB(1, 0.22, 0.18); pm.emissiveIntensity = km.flashT * 0.42; /* halki laal chamak, poora kart safed-laal nahi */ }
      { /* blob shadow zameen par chipka rahe — pehle kart ke saath hawa me
           udta tha (jump/deck-drop par shadow kart ke neeche latka dikhta
           tha). Unchaai badhe toh phailta + halka; asal shadowMap on ho
           toh blob halka (double shadow nahi). */
        const gy = groundHeight(this.mapTheme, v.x, v.z, v.lvl, v.y).y;
        const hgt = Math.max(0, v.y - gy);
        km.shadowBlob.position.y = opts.menu ? -7 : (gy - v.y) + 3; /* menu podium par chipka */
        const bs = 1 + Math.min(0.8, hgt / 240);
        km.shadowBlob.scale.set(bs * 1.15, bs * 1.55, 1);
        km.shadowBlob.visible = true; /* jump/deck-drop par bhi zameen par dikhe */
        (km.shadowBlob.material as THREE.MeshBasicMaterial).opacity =
          (this.renderer.shadowMap.enabled ? 0.2 : 0.36) * clamp(1 - hgt / 520, 0.58, 1); /* unchaai par halka, gayab kabhi nahi */
      }
      if (v.shield) { const s = 1 + Math.sin(this.time * 6) * 0.04; km.shield.scale.set(s * 0.84, s * 0.92, s * 1.24); } /* rim kart se chipka hua, poora gumbad nahi; spin nahi — lamba axis kart par hi rahe */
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
        if (on) { const pips = 5; /* 68: har weapon 5 dot, har dot = max ammo ka 20% */ mount.setAmmo(v.ammo > 0 ? Math.max(1, Math.ceil((v.ammo / MAX_AMMO[kind as Exclude<Weapon, "none">]) * pips)) : 0); animateWeaponMount(mount, this.time, km.fireT);
          if (kind === "mg") for (const gm of mount.glowMats) gm.opacity *= 0.5; }
      }
      km.nameSprite.visible = !opts.menu && !(opts.countT > 0 && i === opts.myIdx); /* countdown overlay me naam hai, sprite peeche chipka nahi */
      if (!opts.menu) this.drawName(km, v.name, v.hp, uiColorOf(meshIdx), i === opts.myIdx, !!v.beast);
      if (v.emote !== km.emoteKey) {
        km.emoteKey = v.emote;
        if (v.emote >= 0) {
          (km.emoteSprite.material as THREE.SpriteMaterial).map = this.emoteTexture(v.emote);
          (km.emoteSprite.material as THREE.SpriteMaterial).needsUpdate = true;
          km.emoteSprite.visible = true;
        } else km.emoteSprite.visible = false;
      }
      if (v.drift && v.speed > 120 && Math.random() < 1 - Math.exp(-30 * dt)) { /* rear-wheel ground smoke — pehle centre se floating grey blobs (confetti jaise) uthte the */
        for (const sd of [-1, 1]) this.burst(v.x - Math.cos(v.angle) * 28 - Math.sin(v.angle) * sd * 30, v.y + 3, v.z - Math.sin(v.angle) * 28 + Math.cos(v.angle) * sd * 30, "#3f4756", 1, 10, 8, 10, 0.55, 60);
      }
      if (!opts.menu && this.qualityTier < 3 && v.drift && v.speed > 120 && this.time - this.trailAt[i] > 0.04) { this.trailAt[i] = this.time; /* tyre marks sirf drift par — pehle har kart speed>40 par ribbon/confetti strips chhodta tha */
        for (let sdi = 0; sdi < 2; sdi++) { const sd = sdi ? 1 : -1; const ti=this.trailHead; this.trailHead=(this.trailHead+1)%720; this.trailTArr[ti]=0;
          const px=-Math.sin(v.angle)*sd*30, pz=Math.cos(v.angle)*sd*30;
          this.trailE.set(-Math.PI/2,0,-v.angle+Math.PI/2); this.trailQ.setFromEuler(this.trailE);
          this.trailM.compose(this.tmpA.set(v.x-Math.cos(v.angle)*28+px,v.y+2.6,v.z-Math.sin(v.angle)*28+pz),this.trailQ,this.tmpB.set(1,1,1));
          this.trailMesh.setMatrixAt(ti,this.trailM); this.trailMesh.setColorAt(ti,this.trailC.set(0x334155)); }
        this.trailMesh.instanceMatrix.needsUpdate=true; if(this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate=true;
      }
      if (v.boost && Math.random() < 1 - Math.exp(-7.2 * dt)) {
        this.burst(v.x - Math.cos(v.angle) * 46, 16 + v.y, v.z - Math.sin(v.angle) * 46, "#ffb03c", 1, 26, 20, 7, 0.3, 0);
      }
      if (v.magnet && Math.random() < 1 - Math.exp(-21 * dt)) {
        const a = Math.random() * Math.PI * 2;
        this.burst(v.x + Math.cos(a) * 90, v.y + 30, v.z + Math.sin(a) * 90, "#c084fc", 1, 12, 20, 12, 0.5, 0);
      }
    }
    { /* 90 shockwave range preview: dhol equipped ho toh apne kart ke
         chaaron or outer-radius 260 ring — damage radius se exact match,
         fire karne se pehle pata chale kaun ring ke andar hai */
      if (!this.rangeRing) {
        this.rangeRing = new THREE.Mesh(new THREE.RingGeometry(247, 260, 64),
          new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
        this.rangeRing.rotation.x = -Math.PI / 2; this.rangeRing.renderOrder = 4; this.scene.add(this.rangeRing);
      }
      const showRing = !opts.menu && !!meNow && meNow.alive && meNow.weapon === "dhol";
      this.rangeRing.visible = showRing;
      if (showRing && meNow) {
        this.rangeRing.position.set(meNow.x, meNow.y + 6, meNow.z);
        (this.rangeRing.material as THREE.MeshBasicMaterial).opacity = 0.42 + Math.sin(this.time * 6) * 0.16;
      }
    }
    let blobDirty = false;
    for (let i = 0; i < picks.length; i++) {
      const p = picks[i];
      const slot = this.pickups[i];
      if (!slot) continue;
      const pd2 = meNow ? dist2(p.x, p.z, meNow.x, meNow.z) : 0;
      slot.group.visible = p.active && !opts.menu && pd2 < 1250 ** 2; /* cull 1900->1250: centre se saare ~60 gift draw hote the */
      slot.ring.visible = pd2 < 750 ** 2; slot.glow.visible = pd2 < 750 ** 2 && this.qualityTier < 2;
      if (!slot.group.visible) { this.blobM.makeScale(0, 0, 0); this.pickupBlobs.setMatrixAt(i, this.blobM); blobDirty = true; }
      if (!p.active) continue;
      if (slot.kind !== p.kind) {
        slot.kind = p.kind;
        slot.holder.clear(); /* cached template clone hai — shared geo/mat dispose nahi */
        slot.holder.add(this.pickupItem(p.kind));
        /* 30: ring/glow bhi kind-rang nahi — mystery = sunehra, heal = laal */
        const ringCol = p.kind === "repair" ? PICK_COLOR.repair : "#F5B921";
        (slot.ring.material as THREE.MeshBasicMaterial).color.set(ringCol);
        (slot.glow.material as THREE.SpriteMaterial).color.set(ringCol);
      }
      slot.group.position.set(p.x, p.y, p.z); /* gift apne level ki unchaai par */
      this.blobM.compose(this.tmpA.set(p.x, p.y + 2.5, p.z), this.blobQ, this.tmpB.set(1.15, 1.15, 1));
      this.pickupBlobs.setMatrixAt(i, this.blobM); blobDirty = true;
      slot.holder.position.y = GIFT_HOLDER_Y + Math.sin(this.time * 3 + i * 1.3) * 7;
      slot.holder.rotation.y += dt * 2.1;
      const rs = 1 + Math.sin(this.time * 4 + i) * 0.13;
      slot.ring.scale.set(rs, rs, 1);
    }
    if (blobDirty) this.pickupBlobs.instanceMatrix.needsUpdate = true; /* per-gift upload ki jagah frame me ek baar */
    for (let i = 0; i < this.projPool.length; i++) {
      const slot = this.projPool[i];
      const p = projs[i];
      slot.group.visible = !!p;
      if (!p) continue;
      let part = slot.parts[p.kind];
      if (!part) { part = buildProjectile(p.kind); slot.parts[p.kind] = part; slot.group.add(part.group); }
      for (const kind in slot.parts) { const q = slot.parts[kind as ProjView["kind"]]; if (q) q.group.visible = kind === p.kind; }
      part.update(this.time, 1);
      slot.group.scale.setScalar(p.kind === "mine" ? 0.8 : p.kind === "bullet" ? 1.55 : 0.95); /* goli saaf dikhe */
      slot.group.position.set(p.x, p.y, p.z); /* mine apne floor par — tunnel mein bhi wahi unchaai */
      slot.group.rotation.y = Math.atan2(Math.cos(p.angle), Math.sin(p.angle));
      if (p.kind === "mine" && p.y > 16 && Math.random() < 1 - Math.exp(-51 * dt)) this.burst(p.x, p.y, p.z, "#FF7A1A", 2, 18, 10, 11, 0.42, 0);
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
    for (const f of this.floats) {
      if (f.t >= 1) { f.sprite.visible = false; continue; }
      f.t = Math.min(1, f.t + dt / 0.95);
      f.sprite.position.y += dt * 64;
      const pop = 0.7 + 0.3 * Math.min(1, f.t / 0.16);
      f.sprite.scale.set(f.w * pop, f.h * pop, 1);
      (f.sprite.material as THREE.SpriteMaterial).opacity = f.t < 0.62 ? 1 : 1 - (f.t - 0.62) / 0.38;
    }
    this.trailTick = !this.trailTick;
    if (this.trailTick && this.qualityTier < 3) { let dirty=false; for(let i=0;i<720;i++){ if(this.trailTArr[i]<1){ this.trailTArr[i]=Math.min(1,this.trailTArr[i]+dt*0.85); /* ~2.35s fade = ring life */
        this.trailMesh.setColorAt(i,this.trailC.set(0x334155).lerp(this.trailEndC,this.trailTArr[i])); dirty=true; } }
      if(dirty && this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate=true; }
    /* camera */
    const ownKart = view[opts.myIdx];
    /* death-cam: apna kart mara ho toh camera killer ko follow kare —
       pehle khaali jagah dikhti thi, killer sirf naam me aata tha.
       Killer bhi mar jaye / self-kill ho toh apni jagah hi rahe. */
    const killerKart = opts.focusIdx != null && opts.focusIdx !== opts.myIdx ? view[opts.focusIdx] : undefined;
    const me = ownKart && !ownKart.alive && killerKart?.alive ? killerKart : ownKart;
    const deathCam = me !== ownKart;
    if (!opts.menu && me && this.camFocusIdx !== -1 && this.camFocusIdx !== me.idx)
      this.snapCamera(me.x, me.y, me.z, me.angle); /* focus badla: lerp nahi, snap */
    if (me) this.camFocusIdx = me.idx;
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
      /* apne kart ki velocity position-delta se (guest steer/lateral 0
         aata hai): tez turn/drift me camera kart ke peeche reh jata tha,
         kart screen kinare par. Teleport (respawn) par estimate reset —
         respawn snap camPos/camHeading bahar se set hota hai, waisa hi. */
      if (this.camPrevOk && dt > 0.001) {
        let dvx = (me.x - this.camPrevX) / dt, dvz = (me.z - this.camPrevZ) / dt;
        const dvM = Math.hypot(dvx, dvz);
        if (Math.hypot(me.x - this.camPrevX, me.z - this.camPrevZ) > 180) { this.camVelX = 0; this.camVelZ = 0; this.camLiftY = 0; this.camPullHold = 0; this.camDropHold = 0; this.camReverse = 0; } /* teleport displacement se: speed threshold ladai ke knockback par bhi false-fire karta tha */
        else { if (dvM > 700) { dvx *= 700 / dvM; dvz *= 700 / dvM; } /* guest snapshot jitter velocity spike nahi banega */
          const vk = 1 - Math.exp(-dt / 0.12); this.camVelX += (dvx - this.camVelX) * vk; this.camVelZ += (dvz - this.camVelZ) * vk; }
      }
      this.camPrevX = me.x; this.camPrevZ = me.z; this.camPrevOk = true;
      const velSpeed = Math.hypot(this.camVelX, this.camVelZ);
      /* heading target: kart angle + slip ka hissa — drift me camera
         velocity ke peeche aata hai, kart centre me rehta hai, nose turn
         ki taraf dikhta hai. Reverse (slip ~pi) par blend nahi. */
      /* camera reverse saamne: reverse karte waqt camera kart ke SAAMNE
         aakar peeche ki disha dikhaye (jahan kart ja raha hai), warna
         reverse me peeche kuch dikhta hi nahi tha. Blend dheere (tau
         0.35s) — ekdum flip nahi; aage badhte hi wapas peeche. */
      const velFwd0 = this.camVelX * Math.cos(me.angle) + this.camVelZ * Math.sin(me.angle);
      const revWant = !deathCam && opts.countT <= 0 && me.alive ? clamp((-velFwd0 - 90) / 70, 0, 1) * 0.65 : 0; /* knockback se peeche dhakka reverse-camera nahi ghumayega (veer perception), blend cap 0.65 */
      this.camReverse += (revWant - this.camReverse) * (1 - Math.exp(-dt / 0.35));
      if (this.camReverse < 0.01 && revWant === 0) this.camReverse = 0;
      let headTarget = me.angle + Math.PI * this.camReverse;
      if (velSpeed > 150 && opts.countT <= 0 && this.camReverse < 0.05) {
        const slip = angDiff(Math.atan2(this.camVelZ, this.camVelX), me.angle);
        if (Math.abs(slip) < 1.0) headTarget = me.angle + clamp(slip, -0.35, 0.35) * (me.drift ? 0.3 : 0.12);
      }
      const headErr = angDiff(headTarget, this.camHeading);
      /* tau adaptive: bada error/drift = tez pakdo (0.032), seedha = naram */
      const camTau = opts.countT > 0 ? 0.2
        : clamp(0.085 - Math.min(0.03, Math.abs(headErr) * 0.09) - (me.drift ? 0.01 : 0), 0.055, 0.085) /* tau floor: duniya kart ke chaaron or whip nahi karegi */;
      this.camHeading += headErr * (1 - Math.exp(-dt / camTau));
      const speed01 = clamp(me.speed / 380, 0, 1.4);
      const aspect = this.viewW / Math.max(1, this.viewH);
      const camScale = aspect < 1.55 ? CAMERA_CLOSE.narrowScale : aspect < 1.9 ? CAMERA_CLOSE.midScale : 1;
      /* camera height kart ke level ke saath: flyover par upar, tunnel mein
         neeche+paas (roof fade hai, deewar ke peeche se bhi kart dikhega) */
      const inTunnel = me.y < -60;
      /* hard turn/drift me thoda peeche bhi — kart kinare par nahi chipakta */
      const turnBack = opts.countT > 0 ? 0 : (me.drift ? 14 : 0) + Math.min(22, Math.abs(headErr) * 40);
      const dist = ((inTunnel ? CAMERA_CLOSE.tunnelDist : opts.countT > 0 ? CAMERA_CLOSE.countDist : CAMERA_CLOSE.dist + speed01 * 26) + turnBack + (me.beast ? 34 : me.octo ? 20 : 0)) * camScale;
      const height = (inTunnel ? CAMERA_CLOSE.tunnelHeight : opts.countT > 0 ? CAMERA_CLOSE.countHeight : CAMERA_CLOSE.height + speed01 * 10) * (aspect < 1.55 ? 1.05 : 1);
      /* desired kart ki aane wali jagah ke peeche (velocity lead ~0.09s,
         cap 48) — lerp lag tez speed par kart ko kinare nahi dhakelta */
      const leadK = velSpeed > 1 ? Math.min(0.09, 48 / velSpeed) : 0;
      const desired = this.tmpB.set(
        me.x + this.camVelX * leadK - Math.cos(this.camHeading) * dist,
        me.y + height,
        me.z + this.camVelZ * leadK - Math.sin(this.camHeading) * dist,
      );
      /* lookAt ka lateral lead: velocity ka heading-perpendicular hissa —
         drift me nazar slide ki taraf, kart horizontally centre ke paas */
      const hCos = Math.cos(this.camHeading), hSin = Math.sin(this.camHeading);
      const velFwd = this.camVelX * hCos + this.camVelZ * hSin;
      let lookPerpX = (this.camVelX - hCos * velFwd) * 0.12, lookPerpZ = (this.camVelZ - hSin * velFwd) * 0.12;
      const lookPerpM = Math.hypot(lookPerpX, lookPerpZ);
      if (lookPerpM > 35) { lookPerpX *= 35 / lookPerpM; lookPerpZ *= 35 / lookPerpM; }
      /* camera arena ke ANDAR hi: pehle ±(HALF+300) tak jaakar perimeter
         wall/banner ke PEECHE khada ho jata tha (spawn/respawn par bhi) —
         wall foreground me ghus jaati thi. Clamp se dist ghate toh height
         badha kar framing bacha lo. */
      const camLim = HALF - 55;
      const cutX = Math.abs(desired.x) - camLim, cutZ = Math.abs(desired.z) - camLim;
      desired.x = clamp(desired.x, -camLim, camLim);
      desired.z = clamp(desired.z, -camLim, camLim);
      if (cutX > 0 || cutZ > 0) desired.y += Math.min(120, Math.max(cutX, cutZ) * 0.5);
      /* follow rate speed/drift ke saath tez (12 -> ~21): seedha naram,
         tez turn me peeche nahi */
      this.camPos.lerp(desired, 1 - Math.exp(-Math.min(21, 12 + speed01 * 5 + (me.drift ? 3 : 0)) * dt));
      /* occlusion resolve: camera kabhi flyover/wall ke ANDAR nahi.
         Purana logic occluder se PEHLE rokta tha (hitT-0.06) — camera deck
         ke peeche/andar hi reh jata tha, poori screen purple. Ab: ray par
         occluder ka aakhri kinara (lastHit) nikalo; jagah ho toh camera ko
         occluder ke paar kart ki taraf le aao (deck min dist 235, solid
         CAM_MIN_DIST — driver/kart ke andar zoom kabhi nahi), kart
         flyover ke NEECHE ho toh camera ko deck ke neeche (y<=88, girder
         96 ke neeche) gira do, aur solid occluder min-dist se bhi paas
         ho toh camera ko uske upar lift karo — kart hamesha dikhega.
         Occluder list: deck/tunnel/ramp, blocks+props, rails/walls,
         deck+ramp pillars, ramp arch + tunnel entrance, block-top sign,
         perimeter wall + perimeter props (palm/tree/lamp/banner). */
      {
        const tx = me.x, ty = me.y + 42, tz = me.z;
        const mdef = MAPS[this.mapTheme];
        if (!this.occCache || this.occCache.map !== this.mapTheme)
          this.occCache = { map: this.mapTheme, pillars: pillarSpots(this.mapTheme), peri: defaultPerimeterProps(this.mapTheme, HALF) };
        const occ = this.occCache;
        /* sign/banner sabse bade ground block par hai (buildMapGroup wala) */
        let signB = mdef.blocks[0];
        for (const b of mdef.blocks) if (b.l === 0 && b.w * b.d > (signB.l === 0 ? signB.w * signB.d : 0)) signB = b;
        const signRot = Math.atan2(-signB.x, -signB.z), signCos = Math.cos(signRot), signSin = Math.sin(signRot);
        let deckHit = -1, solidHit = -1, solidTop = -Infinity;
        const perpX = -Math.sin(this.camHeading), perpZ = Math.cos(this.camHeading);
        /* broadphase: camera->kart segment (~300u) ke bbox se bahar wale
           block/wall/pillar har sample par check nahi hote — result wahi,
           CPU kam (168 sample x saare occluder pehle) */
        const segMinX = Math.min(this.camPos.x, tx) - 130, segMaxX = Math.max(this.camPos.x, tx) + 130;
        const segMinZ = Math.min(this.camPos.z, tz) - 130, segMaxZ = Math.max(this.camPos.z, tz) + 130;
        const occBlocks = mdef.blocks.filter((b) => b.x + b.w / 2 > segMinX && b.x - b.w / 2 < segMaxX && b.z + b.d / 2 > segMinZ && b.z - b.d / 2 < segMaxZ);
        const occWalls = mdef.walls.filter((w) => w.x + w.w / 2 > segMinX && w.x - w.w / 2 < segMaxX && w.z + w.d / 2 > segMinZ && w.z - w.d / 2 < segMaxZ);
        const occPillars = occ.pillars.filter(([qx, qz]) => qx > segMinX && qx < segMaxX && qz > segMinZ && qz < segMaxZ);
        const camDistPre = Math.hypot(tx - this.camPos.x, tz - this.camPos.z) || 1;
        for (const lat of [0, -52, 52]) {
        for (let i = 0; i <= 55; i++) { /* 56 step: hit quantization aadhi — pull target ke chhote jhatke kam */
          const t = i / 56;
          const px = this.camPos.x + (tx - this.camPos.x) * t + perpX * lat * (1 - t);
          const py = this.camPos.y + (ty - this.camPos.y) * t;
          const pz = this.camPos.z + (tz - this.camPos.z) * t + perpZ * lat * (1 - t);
          let kind: "" | "deck" | "solid" = "", top = -Infinity;
          for (const sg of mdef.segs) {
            if (sg.k === "deck" && py > DECK_Y - 46 && py < DECK_Y + 52 && (1 - t) * camDistPre > 140 && inSeg(sg, px, pz, 26)) { kind = "deck"; break; } /* slab+beam band hi, kart ki apni deck (140u zone) occluder nahi — warna flyover par camera hamesha min-dist par atka tha */
            if (sg.k === "tunnel" && py > -24 && py < 16 && inSeg(sg, px, pz, 44)) { kind = "deck"; break; }
            if ((sg.k === "framp" || sg.k === "tramp") && inSeg(sg, px, pz, 30) && (1 - t) * camDistPre > 140 && py > segY(sg, px, pz) - 18 && py < segY(sg, px, pz) + 30) { kind = "solid"; top = segY(sg, px, pz) + 46; break; } /* ramp slab hi, upar ki hawa nahi */
          }
          if (!kind) for (const b of occBlocks) {
            const base = lvlY(b.l);
            if (py > base - 6 && py < base + 112 && Math.abs(px - b.x) < b.w / 2 + 8 && Math.abs(pz - b.z) < b.d / 2 + 8) { kind = "solid"; top = base + 95; break; }
            /* prop box asal size ka: pehle half=115/top+290 har block par tha
               (tunnel block par prop hai hi nahi) — bina wajah lift/pull */
            if (b.l !== 2 && py >= base + 100 && py < base + 248 && Math.abs(px - b.x) < 62 && Math.abs(pz - b.z) < 62) { kind = "solid"; top = base + 245; break; }
          }
          if (!kind) for (const w of occWalls) {
            const base = w.l === 1 ? DECK_Y : w.l === 2 ? TUN_Y : w.l === 3 ? 0 : w.l === 4 ? TUN_Y : 0;
            const wTop = w.l === 1 ? DECK_Y + 52 : w.l === 2 ? TUN_Y + 160 : w.l === 3 ? DECK_Y + 52 : w.l === 4 ? 16 : 102;
            if (py > base - 6 && py < wTop && Math.abs(px - w.x) < w.w / 2 + 8 && Math.abs(pz - w.z) < w.d / 2 + 8) { kind = "solid"; top = wTop; break; }
          }
          /* deck pillars: 48 wide, cap 76 (y116..132) — pehle list me the hi nahi */
          if (!kind && py < 140) for (const [qx, qz] of occPillars) {
            const half = py > 110 ? 46 : 32;
            if (Math.abs(px - qx) < half && Math.abs(pz - qz) < half) { kind = "solid"; top = 132; break; }
          }
          /* ramp arch (prop, scale .68) + tunnel entrance frame + flyover
             ramp support pillars — teeno ramp seg ke paas hi hote hain */
          if (!kind) for (const sg of mdef.segs) {
            if ((sg.k !== "framp" && sg.k !== "tramp") || !inSeg(sg, px, pz, 70)) continue;
            const alongX = sg.ax === "x", Wd = alongX ? sg.d : sg.w, L = alongX ? sg.w : sg.d;
            const lowAtStart = sg.y0 < sg.y1, base = Math.min(sg.y0, sg.y1);
            const ax = alongX ? sg.x + (lowAtStart ? -sg.w / 2 + 40 : sg.w / 2 - 40) : sg.x;
            const az = alongX ? sg.z : sg.z + (lowAtStart ? -sg.d / 2 + 40 : sg.d / 2 - 40);
            const along = alongX ? px - ax : pz - az, perp = alongX ? pz - az : px - ax;
            if (Math.abs(along) < 58) { /* arch asal scale 0.88: pillars +-202, top ~413 (purana .68 model magenta/brown wall clip karta tha) */
              const ey = (py - base - 189) / 167, ex = perp / 202, e2 = ex * ex + ey * ey;
              if ((Math.abs(Math.abs(perp) - 202) < 46 && py > base - 6 && py < base + 250) ||
                  (py > base + 110 && e2 > 0.42 && e2 < 1.85)) { kind = "solid"; top = base + 413; break; }
            }
            if (sg.k === "tramp") { /* entrance posts + lintel, ground end par */
              const atMin = sg.y0 === 0;
              const exx = alongX ? sg.x + (atMin ? -sg.w / 2 : sg.w / 2) : sg.x;
              const ezz = alongX ? sg.z : sg.z + (atMin ? -sg.d / 2 : sg.d / 2);
              const eAlong = alongX ? px - exx : pz - ezz, ePerp = alongX ? pz - ezz : px - exx, eHalf = Wd / 2 + 24;
              if ((Math.abs(eAlong) < 30 && Math.abs(Math.abs(ePerp) - eHalf) < 26 && py > -6 && py < 156) ||
                  (Math.abs(eAlong) < 32 && Math.abs(ePerp) < eHalf + 48 && py > 118 && py < 190)) { kind = "solid"; top = 190; break; }
            } else for (const tt of [0.18, 0.38]) { /* ramp support pillars 42 wide */
              const dir = sg.y1 > sg.y0 ? 1 : -1, topY = (sg.y0 + sg.y1) / 2 + dir * tt * (sg.y1 - sg.y0) - 14;
              if (topY < 30 || py > topY + 6) continue;
              const cx = alongX ? sg.x + dir * tt * L : sg.x, cz = alongX ? sg.z : sg.z + dir * tt * L, off = Wd / 2 - 52;
              for (const sd of [-1, 1]) {
                const qx = alongX ? cx : cx + sd * off, qz = alongX ? cz + sd * off : cz;
                if (Math.abs(px - qx) < 30 && Math.abs(pz - qz) < 30) { kind = "solid"; top = topY; break; }
              }
              if (kind) break;
            }
            if (kind) break;
          }
          /* block-top sign: panel 276 wide rotated — block prop square se
             bahar ke kinare pehle camera clip karte the */
          if (!kind && py > 90 && py < 260) {
            const dx = px - signB.x, dz = pz - signB.z;
            const lx = dx * signCos - dz * signSin, lz = dx * signSin + dz * signCos;
            if ((Math.abs(lx) < 128 && Math.abs(lz) < 14 && py > 155 && py < 221) ||
                (Math.abs(Math.abs(lx) - 120) < 14 && Math.abs(lz) < 14 && py < 229)) { kind = "solid"; top = 229; } /* sign scale .4: panel centre y~188, posts +-120 */
          }
          /* perimeter wall: asal band HALF..HALF+56, height 104. Purana
             py<120 + |p|>HALF-24 kart ke paas ke samples ko bhi solid
             maanta tha (pull kart ke andar) aur 120 ke upar banner/palm
             miss karta tha — ab har cheez apni height ke saath. */
          if (!kind && py < 112 &&
              ((Math.abs(px) > HALF - 8 && Math.abs(px) < HALF + 64) ||
               (Math.abs(pz) > HALF - 8 && Math.abs(pz) < HALF + 64))) { kind = "solid"; top = 112; }
          /* perimeter props (wall ke bahar): palm/tree canopy, lamp,
             banner sign, tyre/cone — camera bahar jaye toh inke andar nahi */
          if (!kind && Math.max(Math.abs(px), Math.abs(pz)) > HALF + 30) for (const pl of occ.peri) {
            const dx = px - pl.x, dz = pz - pl.z, d2 = dx * dx + dz * dz;
            if (pl.kind === "tree") { /* palm/cactus/pine/lollipop, scale .82 */
              const r = py < 120 ? 36 : 104;
              if (py < 325 && d2 < r * r) { kind = "solid"; top = this.mapTheme === "desert" ? 215 : this.mapTheme === "candy" ? 260 : 325; break; }
            } else if (pl.kind === "lamp") {
              const hx = pl.x + Math.sin(pl.rotY ?? 0) * 75, hz = pl.z + Math.cos(pl.rotY ?? 0) * 75;
              if ((py < 275 && d2 < 26 * 26) || (py > 230 && py < 290 && (px - hx) ** 2 + (pz - hz) ** 2 < 44 * 44)) { kind = "solid"; top = 290; break; }
            } else if (pl.kind === "banner") { /* panel 510 wide, scale .85 */
              const c = Math.cos(pl.rotY ?? 0), s = Math.sin(pl.rotY ?? 0);
              const lx = dx * c - dz * s, lz = dx * s + dz * c;
              if ((Math.abs(lx) < 216 && Math.abs(lz) < 18 && py > 107 && py < 215) ||
                  (Math.abs(Math.abs(lx) - 216) < 18 && Math.abs(lz) < 18 && py < 215)) { kind = "solid"; top = 215; break; } /* asal scale 0.72 dims */
            } else if (py < 108 && d2 < 48 * 48) { kind = "solid"; top = 108; break; } /* tyres/cone */
          }
          /* dusra kart view block kare toh woh bhi occluder hai: camera
             uske paar (kart ki taraf) pull ho jayega, poori screen par
             doosra kart nahi chipkega. Apne kart ke bilkul paas wala
             sample (t>0.82) aur chipka hua kart (110u se paas) ignore —
             warna side-by-side ladai me camera andar ghus jayega. */
          if (!kind && t > 0.04 && t < 0.82) for (let oi = 0; oi < view.length; oi++) {
            if (oi === opts.myIdx) continue;
            const ov = view[oi];
            if (!ov.alive || Math.abs(ov.y - me.y) > 80) continue;
            if (dist2(ov.x, ov.z, me.x, me.z) < 110 ** 2) continue;
            if (Math.abs(py - (ov.y + 45)) < 72 && dist2(px, pz, ov.x, ov.z) < 58 ** 2) { kind = "solid"; top = ov.y + 125; break; }
          }
          if (kind === "deck") deckHit = Math.max(deckHit, t);
          else if (kind === "solid") {
            if (t > solidHit) { solidHit = t; solidTop = top; }
            else if (t === solidHit) solidTop = Math.max(solidTop, top);
          }
        }
        }
        const camDistNow = Math.hypot(tx - this.camPos.x, tz - this.camPos.z) || 1;
        const occD = cameraOcclusion(deckHit, camDistNow, me.y, "deck");
        const occS = cameraOcclusion(solidHit, camDistNow, me.y, "solid");
        let fTarget = Math.max(occD.pull, occS.pull); const dropTarget = occD.drop;
        let camMinNow = CAM_MIN_DIST;
        /* LOS solve: pull cap (130) par ruk gaya aur lift se bhi sight-line
           nahi khulti (occluder kart ke bahut paas) toh camera thoda aur
           paas (min 88) — 7 second deewaar dekhne se brief crop behtar */
        if (solidHit >= 0 && solidHit + Math.min(0.07, 18 / camDistNow) > 1 - CAM_MIN_DIST / camDistNow) {
          const occDistFromKart = Math.max(20, (1 - solidHit) * camDistNow);
          const reqLiftY = ty + (solidTop + 16 - ty) * (CAM_MIN_DIST / occDistFromKart);
          if (reqLiftY > me.y + 380) {
            fTarget = Math.max(fTarget, Math.min(solidHit + Math.min(0.07, 18 / camDistNow), 1 - 88 / camDistNow));
            camMinNow = 88; /* min-dist guarantee bhi is frame 88 manegi, warna woh camera wapas deewaar peeche dhakel degi */
          }
        }
        /* pull-in/drop-in INSTANT, release smooth (bug8): purana exp glide
           (tau 32/45ms) transition ke dauraan camera ko occluder ke
           peeche/andar chhod deta tha — wall ek pal poori screen par dikhti
           thi, deficit-lift bhi smoothed tha isliye woh bhi der karta tha.
           Ab andar aana usi frame pakka hai: render camera hamesha
           occluder ke paar (lastHit+0.07) ya deck ke neeche (y<=88), ek bhi
           frame wall ke peeche nahi. Occluder achanak saamne aaye toh
           ek-frame zoom us wall-flash se behtar hai; baaki frames mein
           renderPos occluder kinare par pin hokar smooth chalta hai kyunki
           fTarget khud har frame dheere badalta hai. Bahar nikalna purana
           hi hai: 100ms/80ms flicker-hold + exp release, kinare par hit
           on/off ho toh pull sawtooth nahi karta; bada clear (0.18+)
           turant release shuru karta hai. */
        if (fTarget > this.camPull) {
          this.camPullHold = 0;
          /* pull-in INSTANT: rate-limit (6/s) par 20fps me pull sirf
             0.3/frame badhta tha — 2-3 frame camera deewaar ke peeche,
             poori screen purple (snow video 0:40-0:45). fTarget khud
             har frame dheere badalta hai, isliye pin smooth rehta hai. */
          this.camPull = fTarget;
        } else if (fTarget < this.camPull - 0.004) {
          this.camPullHold += dt;
          if (this.camPullHold > 0.1 || this.camPull - fTarget > 0.18)
            this.camPull += (fTarget - this.camPull) * (1 - Math.exp(-5.5 * dt));
        } else this.camPullHold = 0;
        if (dropTarget > this.camDrop) {
          this.camDropHold = 0;
          this.camDrop = dropTarget; /* drop instant: rate-limit par camera deck slab ke andar dikhta tha */
        } else if (dropTarget < this.camDrop - 0.01) {
          this.camDropHold += dt;
          if (this.camDropHold > 0.08) this.camDrop += (dropTarget - this.camDrop) * (1 - Math.exp(-3.4 * dt));
        } else this.camDropHold = 0;
        this.renderPos.set(
          this.camPos.x + (tx - this.camPos.x) * this.camPull,
          this.camPos.y + (ty - this.camPos.y) * this.camPull,
          this.camPos.z + (tz - this.camPos.z) * this.camPull,
        );
        if (this.camDrop > 0.01) {
          const lowY = Math.min(this.renderPos.y, 88);
          this.renderPos.y += (lowY - this.renderPos.y) * this.camDrop;
        }
        /* solid lift: pull instant hai, isliye deficit wala case bacha hi
           nahi — sirf capped case rehta hai: occluder CAM_MIN_DIST se bhi
           paas, pull cap par ruka, camera occluder ke peeche hai. Kart me
           ghusne ke bajaye occluder ke upar lift, aur uthna INSTANT (bug8:
           smoothed lift ke dauraan bhi wall ek pal dikhti thi); girna
           tau 90ms smooth, taaki pull pura hote hi camera ek frame me
           neeche na gire. Deck-drop chal raha ho toh drop hi jeetega. */
        const liftWant = solidHit >= 0 && this.camDrop < 0.5 && solidTop > this.renderPos.y + 8 &&
          solidHit >= 1 - CAM_MIN_DIST / camDistNow - 0.001 /* pull se paar ho gaya toh lift nahi (bina wajah uncha camera) */
          ? Math.min(solidTop + 16, me.y + 460) : 0;
        this.camLiftY = Math.min(this.camLiftY, me.y + 460);
        if (liftWant > this.camLiftY) this.camLiftY = liftWant; /* lift instant: 1500/s par bhi 20fps me wall-frame bachta tha */
        else this.camLiftY += (liftWant - this.camLiftY) * (1 - Math.exp(-dt / 0.09));
        /* liftWant khatam hone par bhi camLiftY decay hote hue lagta hai —
           warna pull pura hote hi camera ek frame me neeche girta */
        if (this.camDrop < 0.5 && this.camLiftY > this.renderPos.y)
          this.renderPos.y = Math.min(this.camLiftY, me.y + 460);
        /* shake occlusion resolve ke BAAD renderPos par, pull ke saath
           damped — aur neeche wale min-dist/deck guarantee shake ke
           baad enforce hote hain, isliye shake camera ko wall/kart me
           dhakel hi nahi sakta (pehle shake sabse aakhir me bina clamp
           ke lagta tha) */
        if (this.shake > 0.2) {
          /* occlusion active ho toh shake aur damp: instant pull ki 0.07
             margin shake se kha kar camera wapas wall face me na ghuse */
          const amp = this.shake * (1 - this.camPull * 0.7) *
            (fTarget > 0.001 || dropTarget > 0.001 || liftWant > 0 ? 0.35 : 1);
          this.renderPos.x += (Math.random() * 2 - 1) * amp;
          this.renderPos.y += (Math.random() * 2 - 1) * amp * 0.7;
          this.shake *= Math.exp(-7.5 * dt);
        }
        /* min-dist guarantee: pull/lerp/shake kuch bhi ho, render camera
           kart centre se CAM_MIN_DIST se paas kabhi nahi */
        {
          let dx = this.renderPos.x - tx, dz = this.renderPos.z - tz;
          const d = Math.hypot(dx, dz);
          if (d < camMinNow) {
            if (d < 1) { dx = -Math.cos(this.camHeading); dz = -Math.sin(this.camHeading); }
            else { dx /= d; dz /= d; }
            this.renderPos.x = tx + dx * camMinNow;
            this.renderPos.z = tz + dz * camMinNow;
          }
          /* perimeter wall band (HALF..HALF+56) me kabhi nahi: kart wall se
             chipka ho toh min-dist push camera ko wall ke andar dhakel
             deta tha — andar clamp karo, dist kam bache toh upar uthao */
          this.renderPos.x = clamp(this.renderPos.x, -HALF + 20, HALF - 20);
          this.renderPos.z = clamp(this.renderPos.z, -HALF + 20, HALF - 20);
          if (Math.hypot(this.renderPos.x - tx, this.renderPos.z - tz) < camMinNow)
            this.renderPos.y = Math.max(this.renderPos.y, me.y + 235);
        }
        /* ground/height clamp: render camera apne XZ ke floor se kam se
           kam 40 upar hamesha — pehle tunnel exit/pull/shake par camera
           zameen ke neeche chala jata tha (desired y tunnel me -17, pull
           ty ki taraf, shake aur neeche). Floor kart ke level hint se:
           deck par 150, tunnel me -135, ground/ramp apni unchaai. Upar
           ki cap me.y+470 (lift 460 + shake). Deck-band guarantee iske
           BAAD hai, isliye clamp camera ko slab me dhakele toh woh final
           faisla karti hai (88 ya DECK_Y+58, dono floor se upar). */
        {
          const floorY = groundHeight(this.mapTheme, this.renderPos.x, this.renderPos.z, me.lvl, this.renderPos.y).y;
          this.renderPos.y = clamp(this.renderPos.y, floorY + 40, me.y + 470);
        }
        /* hard guarantee: render camera deck slab/girder band (92..202) ke
           andar kisi deck footprint par kabhi nahi — kart ke level ke hisaab
           se neeche ya upar dhakel do */
        for (const sg of mdef.segs) {
          if (sg.k !== "deck") continue;
          if (this.renderPos.y > 92 && this.renderPos.y < DECK_Y + 52 && inSeg(sg, this.renderPos.x, this.renderPos.z, 10)) {
            this.renderPos.y = me.y < 60 ? 88 : DECK_Y + 58;
            break;
          }
        }
        /* hard guarantee 2: render camera kisi block/wall/pillar ke ANDAR
           kabhi nahi — ray sampling kinare miss kar de toh bhi aakhri
           check camera ko uske upar utha deta hai (kart dikhta rahega,
           poori screen deewaar nahi hogi) */
        {
          const rx = this.renderPos.x, rz = this.renderPos.z;
          for (const b of mdef.blocks) {
            const base = lvlY(b.l);
            if (Math.abs(rx - b.x) < b.w / 2 + 4 && Math.abs(rz - b.z) < b.d / 2 + 4 &&
                this.renderPos.y > base - 6 && this.renderPos.y < base + 112)
              this.renderPos.y = Math.min(base + 128, me.y + 470);
          }
          for (const w of mdef.walls) {
            const base = w.l === 1 ? DECK_Y : w.l === 2 ? TUN_Y : w.l === 3 ? 0 : w.l === 4 ? TUN_Y : 0;
            const wTop = w.l === 1 ? DECK_Y + 52 : w.l === 2 ? TUN_Y + 160 : w.l === 3 ? DECK_Y + 52 : w.l === 4 ? 16 : 102;
            if (Math.abs(rx - w.x) < w.w / 2 + 4 && Math.abs(rz - w.z) < w.d / 2 + 4 &&
                this.renderPos.y > base - 6 && this.renderPos.y < wTop)
              this.renderPos.y = Math.min(wTop + 16, me.y + 470);
          }
          if (this.renderPos.y < 140) for (const [qx, qz] of occ.pillars) {
            if (Math.abs(rx - qx) < 34 && Math.abs(rz - qz) < 34) { this.renderPos.y = Math.min(148, me.y + 470); break; }
          }
        }
      }
      this.camera.position.copy(this.renderPos);
      this.camera.lookAt(
        me.x + Math.cos(this.camHeading) * CAMERA_CLOSE.lookAhead + lookPerpX,
        me.y + CAMERA_CLOSE.lookY + (opts.countT > 0 ? 6 : 0) + (me.beast ? 10 : me.octo ? 6 : 0),
        me.z + Math.sin(this.camHeading) * CAMERA_CLOSE.lookAhead + lookPerpZ,
      );
      const targetFov = Math.min(63, CAMERA_CLOSE.fov + speed01 * 5 + (me.boost ? 3 : 0));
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
    /* nameplate pass (camera final hone ke baad): distance-compensated
       scale (fixed 134x35 paas me bahut bada, door me padha nahi jata
       tha), distance+edge fade, aur screen-edge clamp offset. Dusro ka
       depthTest:true (deewar/deck ke paar nahi), apna depthTest:false +
       centre (x/z offset kabhi nahi) taaki apna naam-health hamesha saaf. */
    if (!opts.menu && me) {
      this.camera.updateMatrixWorld();
      const camM = this.camera.matrixWorld.elements;
      const tanHalf = Math.tan((this.camera.fov * Math.PI) / 360);
      const plateAspect = this.viewW / Math.max(1, this.viewH);
      for (let i = 0; i < view.length; i++) {
        const v = view[i];
        const km = this.karts[(opts.charOf?.[i] ?? i) % TOTAL];
        if (!km || !v.alive) continue;
        const mine = i === opts.myIdx;
        const mat = km.nameSprite.material as THREE.SpriteMaterial;
        mat.depthTest = !mine;
        km.nameSprite.renderOrder = mine ? 13 : 12; /* signage HUD ke peeche */
        const pdx = v.x - this.camera.position.x, pdy = v.y + 152 - this.camera.position.y, pdz = v.z - this.camera.position.z;
        const pDist = Math.max(1, Math.hypot(pdx, pdy, pdz));
        /* scale: screen-height ka ~8.8% target, cap ke saath — paas 24-34,
           door 80 tak (naam+health padha jaye, billboard na bane) */
        const scaleTarget = mine ? clamp(pDist * 0.082, 25, 34) : clamp(pDist * 0.088, 24, 118); /* door enemy health bar: cap 80 par 900+ par bar chhota pad jata tha */
        km.nameScale += (scaleTarget - km.nameScale) * (1 - Math.exp(-dt / 0.07));
        km.nameSprite.scale.set(km.nameScale * 3.83, km.nameScale, 1);
        /* NDC project (edge fade/clamp ke liye); camera ke peeche = fade 0 */
        this.plateTmp.set(v.x, v.y + 152, v.z).project(this.camera);
        const fwdDot = -(pdx * camM[8] + pdy * camM[9] + pdz * camM[10]); /* camera -Z forward */
        let fadeTarget = 1;
        if (!mine) {
          const distFade = clamp((2400 - pDist) / 1000, 0, 1); /* enemy naam+health: 1400 tak pura, 2400 par gayab */
          const ex = Math.abs(this.plateTmp.x), ey = this.plateTmp.y;
          const edgeFade = fwdDot <= 0 ? 0
            : clamp((1.18 - ex) / 0.26, 0, 1) * clamp((1.22 - ey) / 0.3, 0, 1) * clamp((ey + 1.25) / 0.3, 0, 1);
          fadeTarget = Math.min(distFade, edgeFade);
        }
        km.nameFade += (fadeTarget - km.nameFade) * (1 - Math.exp(-dt / 0.07));
        mat.opacity = km.nameFade;
        km.nameSprite.visible = !(opts.countT > 0 && mine) && km.nameFade > 0.02;
        /* edge clamp: plate centre NDC |x|<=0.86, |y|<=0.88 ke andar —
           offset camera right/up se world me, phir kart group ke local
           me (rotation.y + scale ulta karke). Bahut bahar ho toh offset
           nahi, fade hi gayab karta hai. Apna plate centre hi rehta hai. */
        let offX = 0, offY = 0, offZ = 0;
        if (!mine && fwdDot > 0 && Math.abs(this.plateTmp.x) < 1.3 && Math.abs(this.plateTmp.y) < 1.35) {
          const dnX = clamp(this.plateTmp.x, -0.86, 0.86) - this.plateTmp.x;
          const dnY = clamp(this.plateTmp.y, -0.88, 0.88) - this.plateTmp.y;
          if (dnX !== 0 || dnY !== 0) {
            const wPerY = pDist * tanHalf, wPerX = wPerY * plateAspect;
            offX = camM[0] * dnX * wPerX + camM[4] * dnY * wPerY;
            offY = camM[1] * dnX * wPerX + camM[5] * dnY * wPerY;
            offZ = camM[2] * dnX * wPerX + camM[6] * dnY * wPerY;
            const offM = Math.hypot(offX, offY, offZ);
            if (offM > 110) { offX *= 110 / offM; offY *= 110 / offM; offZ *= 110 / offM; }
          }
        }
        const rot = km.group.rotation.y, gs = km.group.scale.x || 1;
        const rc = Math.cos(rot), rs = Math.sin(rot);
        km.nameSprite.position.set(
          (rc * offX - rs * offZ) / gs,
          (136 + km.nameScale / 2 + offY) / gs, /* plate ka neeche kinara sir ke upar ~136 par chipka */
          (rs * offX + rc * offZ) / gs,
        );
      }
    }
    this.renderer.render(this.scene, this.camera);
  }
  ensureMap(theme: MapId) {
    if (this.mapGroups[theme]) return;
    if (!this.floorTex[theme]) this.floorTex[theme] = groundTexture(theme, { repeat: [10, 10] });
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
type BoardRow = { idx: number; name: string; color: string; kills: number; deaths: number; dmg: number; hp: number; alive: boolean; level?: number };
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
  const [hud, setHud] = useState({ speed: 0, mini: [] as { x: number; z: number; color: string; me: boolean; alive: boolean }[], time: RACE_TIME, count: 0, hp: 100, weapon: "none" as Weapon, ammo: 0, reserve: "none" as Weapon, reserveAmmo: 0, shield: false, boost: false, magnet: false, tadga: false, alive: true, respawn: 0, cd: 0, octo: 0, beast: 0 });
  const [board, setBoard] = useState<BoardRow[]>([]);
  /* onboarding: coach -1 off, 0 steer, 1 gift, 2 fire (first match only) */
  const [coach, setCoach] = useState(-1);
  const [keySteer, setKeySteer] = useState(0); /* keyboard steer pressed visual */
  const [giftArrow, setGiftArrow] = useState<{ rel: number; dist: number; dir: string; heal: boolean; low: boolean } | null>(null);
  /* hit marker: rel!=null = attacker us disha mein (laal chevron), rel==null = meri goli lagi (centre X) */
  const [hitMark, setHitMark] = useState<{ rel: number | null; key: number } | null>(null);
  /* non-KO hit par attacker ka naam + kitna HP gaya (pehle health girti thi, pata nahi kisne mara) */
  const [hitInfo, setHitInfo] = useState<{ name: string; color: string; amt: number; blocked: boolean; key: number } | null>(null);
  const [healInfo, setHealInfo] = useState<{ amt: number; key: number } | null>(null);
  const coachRef = useRef({ step: -2, since: 0, ammo: 0, steered: false, fired: false });
  const [fps, setFps] = useState(60); const [ping, setPing] = useState(0); const [netWarn, setNetWarn] = useState("");
  const [lowTier, setLowTier] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer:coarse)").matches); /* quality tier >=2: no backdrop blur in play */
  const [coarsePointer] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer:coarse)").matches); /* touch device: toast/coach me keyboard keys nahi, tap text */
  const [feed, setFeed] = useState<{ id: number; text: string; color: string }[]>([]);
  const [banner, setBanner] = useState<{ text: string; color: string; key: number } | null>(null);
  const [killer, setKiller] = useState<{ name: string; color: string } | null>(null); /* SMASHED par kisne mara */
  const killerIdxRef = useRef<number | null>(null); /* death-cam focus (killer kart index) */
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
  const [confirmMenu, setConfirmMenu] = useState(false); /* result MENU galti se na dabe — pehla tap confirm maangta hai */
  const [portrait, setPortrait] = useState(false);
  const [booting, setBooting] = useState(false); /* pehla load sirf route loading.tsx dikhata hai — yeh overlay sirf PLAY/START par (showLoadingThen), warna loading text do baar */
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
  /* death par held keys yahan park hoti hain: sirf set clear karne se
     keyboard auto-repeat held key ko wapas add kar deta aur respawn par
     purana input chal padta — key release (keyup) tak repeat ignore */
  const suppressedKeysRef = useRef(new Set<string>());
  const prevAliveRef = useRef(true); /* apne kart ka alive->dead transition pakadne ke liye */
  const joyKnobRef = useRef<HTMLDivElement>(null);
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const lastCountRef = useRef(9); const final30Ref = useRef(false); const lastSecRef = useRef(99);
  const fpsRef = useRef(60); const inputPoolRef = useRef<Input>(blankInput()); const pingRef = useRef(0); const pingEmaRef = useRef(0);
  const snapSeqRef = useRef(0); const lastSnapAtRef = useRef(0);
  const pingSeqRef = useRef(0); const lastPongSeqRef = useRef(0); const lastPongAtRef = useRef(0);
  const mqttOpenRef = useRef(false); const reconnectRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; tries: number }>({ timer: null, tries: 0 });
  const brokerOffsetRef = useRef(0); /* fallback rotation; code/topic kabhi nahi badalta */
  const connectSeqRef = useRef(0); /* stale async token-fetch connect na khole */
  const mqttAuthCacheRef = useRef<{ key: string; expiresAt: number; auth: MqttAuth; brokerUrl: string | null } | null>(null);
  const mqttAuthFailAtRef = useRef(0); /* token API down: 60s anonymous, har reconnect par wait nahi */
  const profileTokenRef = useRef(""); /* server-signed coin/XP token */
  const profileSealQueueRef = useRef<Promise<void>>(Promise.resolve());
  const profileSaveSeqRef = useRef(0);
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
  const toastGateRef = useRef(0); const emptyToastRef = useRef(false); /* No weapon ek episode me ek baar */ const bannerGateRef = useRef({ text: "", at: 0 });
  const bannerQueueRef = useRef<{ text: string; color: string }[]>([]); const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null); const bannerShowingRef = useRef(""); /* banner queue: naya banner purane ko overwrite nahi karega */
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
    if (!window.matchMedia("(pointer:coarse)").matches) return; /* desktop: PLAY/click par zabardasti fullscreen nahi */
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
    if (!text) return;
    const now = Date.now();
    if (bannerGateRef.current.text === text && now - bannerGateRef.current.at < 1900) return;
    if (bannerShowingRef.current === text || bannerQueueRef.current.some((b) => b.text === text)) return; /* queue me duplicate nahi */
    bannerGateRef.current = { text, at: now };
    const item = { text, color };
    if (bannerShowingRef.current) { const urgent = /^(GO!|FINAL|FIRST TO)/.test(text); bannerQueueRef.current = urgent ? [item, ...bannerQueueRef.current.slice(0, 2)] : [...bannerQueueRef.current.slice(-2), item]; return; } /* max 3 queued; GO/FINAL/WIN aage, baaki FIFO */
    const display = (it: { text: string; color: string }) => {
      bannerShowingRef.current = it.text;
      setBanner({ text: it.text, color: it.color, key: Date.now() + Math.random() });
      bannerTimerRef.current = setTimeout(() => {
        const next = bannerQueueRef.current.shift();
        if (next) display(next);
        else { bannerShowingRef.current = ""; bannerTimerRef.current = null; setBanner(null); }
      }, 1500);
    };
    display(item);
  };
  const clearBanners = () => { bannerQueueRef.current = []; bannerShowingRef.current = ""; if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current); bannerTimerRef.current = null; setBanner(null); };
  const toastOnce = (text: string, color: string, gapMs = 8000) => {
    const now = Date.now();
    if (now - toastGateRef.current < gapMs) return false;
    toastGateRef.current = now;
    setToast({ text, color, key: now });
    return true;
  };
  const pushFeed = (text: string, color: string, ms = 4200) => {
    const id = feedIdRef.current++;
    setFeed((f) => [...f.slice(-3), { id, text, color }]);
    setTimeout(() => setFeed((f) => f.filter((x) => x.id !== id)), ms);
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
          const by = e.y ?? 34; /* explosion centre ki asal height (deck/tunnel par bhi wahi) */
          sc?.burst(e.x!, by, e.z!, "#ff8a3c", 34, 340, 380, 19, 0.8);
          sc?.burst(e.x!, by - 4, e.z!, "#ffd23f", 18, 220, 300, 15, 0.6);
          sc?.puff(e.x!, by + 10, e.z!, "#ffb03c", 190, 0.55, 0.85);
          sc?.ring(e.x!, e.z!, (e.r || 120) * 1.15, "#ff8a3c", by - 27);
          au?.boom((e.r || 0) > 140, sScale, sPan); if (sScale > 0.35 && sc) sc.shake = Math.max(sc.shake, 7 * sScale);
          break;
        }
        case "hit": {
          const hy = (e.y ?? 0) + 40;
          sc?.burst(e.x!, hy, e.z!, "#ffe27a", 20, 280, 300, 19, 0.55); sc?.burst(e.x!, hy, e.z!, "#ff7a1a", 12, 200, 220, 16, 0.5); sc?.puff(e.x!, hy + 4, e.z!, "#ffb03c", 130, 0.4, 0.9); sc?.ring(e.x!, e.z!, 78, "#ffc400", (e.y ?? 0) + 7);
          if (e.a !== undefined) sc?.flashKart(e.a); /* victim kart laal flash — bots par bhi */
          if (e.amt) sc?.spawnFloat(e.x!, (e.y ?? 0) + 178, e.z!, `-${e.amt}`, e.a === my ? "#FF3355" : e.b === my ? "#FFD23F" : "#ffffff", e.amt >= 25);
          if (e.a === my) {
            au?.hurt(); vibrate(45); if (sc) sc.shake = Math.max(sc.shake, 5);
            const atk = e.b !== undefined && e.b !== my ? roster[e.b] : null;
            setHitInfo({ name: atk ? atk.name : "your own blast", color: atk ? uiFor(e.b!) : "#FF3355", amt: e.amt ?? 0, blocked: false, key: Date.now() + Math.random() });
            if (e.r !== undefined && sc) setHitMark({ rel: Math.round(angDiff(e.r, sc.camHeading) * 57.3), key: Date.now() + Math.random() }); else if (e.b === my) setHitMark({ rel: null, key: Date.now() + Math.random() }); /* apni hi mine/splash se hit: centre X marker */
          }
          else if (e.b === my) { au?.hit(); setHitMark({ rel: null, key: Date.now() + Math.random() }); }
          break;
        }
        case "shieldhit": {
          sc?.burst(e.x!, (e.y ?? 0) + 44, e.z!, "#7dd3fc", 12, 170, 180, 13, 0.45); au?.shieldHit(sScale);
          if (e.amt) sc?.spawnFloat(e.x!, (e.y ?? 0) + 178, e.z!, `BLOCKED -${e.amt}`, "#7DD3FC");
          if (e.a === my) {
            const atk = e.b !== undefined && e.b !== my ? roster[e.b] : null;
            setHitInfo({ name: atk ? atk.name : "your own blast", color: atk ? uiFor(e.b!) : "#FF3355", amt: e.amt ?? 0, blocked: true, key: Date.now() + Math.random() });
            if (e.r !== undefined && sc) setHitMark({ rel: Math.round(angDiff(e.r, sc.camHeading) * 57.3), key: Date.now() + Math.random() }); else if (e.b === my) setHitMark({ rel: null, key: Date.now() + Math.random() });
          }
          break;
        }
        case "heal": {
          sc?.burst(e.x!, (e.y ?? 0) + 46, e.z!, "#4ade80", 14, 130, 260, 13, 0.65);
          if (e.amt) sc?.spawnFloat(e.x!, (e.y ?? 0) + 178, e.z!, `+${e.amt} HP`, "#4ADE80", e.amt >= 30);
          if (e.a === my && e.amt) setHealInfo({ amt: e.amt, key: Date.now() + Math.random() });
          break;
        }
        case "spark": sc?.burst(e.x!, 36, e.z!, "#ffe27a", 16, 240, 260, 17, 0.5); sc?.puff(e.x!, 40, e.z!, "#ffb03c", 105, 0.38, 0.9); break;
        case "smoke": sc?.burst(e.x!, 34, e.z!, "#cbd5e1", 1, 24, 46, 16, 0.6, -40); break;
        case "shoot": sc?.burst(e.x!, 36, e.z!, "#ffc400", 9, 130, 90, 16, 0.28, 0); sc?.puff(e.x!, 38, e.z!, "#ffdf6b", 92, 0.3, 0.95); au?.shoot(e.a === my ? 1 : sScale * 0.8, e.a === my ? 0 : sPan); break;
        case "mg": sc?.burst(e.x!, e.y ?? 36, e.z!, "#ffc400", 6, 110, 80, 14, 0.24, 0); sc?.puff(e.x!, 38, e.z!, "#ffdf6b", 76, 0.26, 0.95); au?.mg(e.a === my ? 1 : sScale * 0.8, e.a === my ? 0 : sPan); break;
        case "rocket": au?.rocket(e.a === my ? 1 : sScale, e.a === my ? 0 : sPan); sc?.burst(e.x!, e.y ?? 34, e.z!, "#ffb03c", 10, 120, 120, 14, 0.45); break;
        case "mine": if (e.a === my) au?.bombFall(); break;
        case "empty": if (e.a === my && !emptyToastRef.current && (emptyToastRef.current = true) && toastOnce("No weapon — grab a gift box!", "#FF5A3C")) { bumpStats({ empty_fire: 1 }); au?.tone(220, 160, 0.08, "square", 0.05); } break;
        case "swap": if (e.a === my && e.text) { au?.itemUse(); setToast({ text: e.text, color: "#7DD3FC", key: Date.now() }); } break;
        case "ammoout": if (e.a === my) toastOnce("Out of ammo — grab the next gift box!", "#FF5A3C", 2500); break;
        case "dhol": sc?.shockwave(e.x!, e.y ?? simRef.current?.karts[e.a ?? -1]?.y ?? 0, e.z!);
          sc?.ring(e.x!, e.z!, e.r || 245, "#fb923c", (e.y ?? 0) + 7);
          sc?.burst(e.x!, (e.y ?? 0) + 40, e.z!, "#fb923c", 26, 330, 260, 15, 0.6);
          au?.boom(false, sScale, sPan); if (sScale > 0.02) au?.tone(90, 45, 0.4, "sine", 0.5 * sScale);
          if (e.a !== my && sc) sc.shake = Math.max(sc.shake, 6);
          break;
        case "pickup": {
          sc?.burst(e.x!, 46, e.z!, e.color || GOLD, 16, 150, 300, 14, 0.7);
          sc?.ring(e.x!, e.z!, 86, e.color || GOLD);
          if (e.a === my) {
            emptyToastRef.current = false;
            if (!raceStatsRef.current.firstGift) {
              raceStatsRef.current.firstGift = true;
              bumpStats({ first_gift: 1, first_gift_s: Math.max(0, (performance.now() - raceStatsRef.current.startedAt) / 1000 - 3.4) });
            }
            bumpMission("gift");
            au?.pickup();
            if (e.text && /Turbo Boost/.test(e.text)) au?.boost(); /* boost pickup gets its whoosh */
            /* host ka sim text guest tak ja sakta hai — touch par "press Q" nahi, sirf tap RESERVE */
            if (e.text) setToast({ text: coarsePointer ? e.text.replace("press Q or tap reserve", "tap RESERVE") : e.text, color: e.color || GOLD, key: Date.now() });
          }
          break;
        }
        case "beast": sc?.burst(e.x!, 56, e.z!, "#FF3355", 36, 280, 400, 18, 0.9); sc?.ring(e.x!, e.z!, 150, "#DC2626"); if (e.a === my) { au?.streak(); vibrate([60, 40, 60]); if (sc) sc.shake = Math.max(sc.shake, 7); } else if (e.a !== undefined && roster[e.a]) pushFeed(`${roster[e.a].name} is BEAST RIDER — ram damage!`, "#FF3355", 3000); break; /* enemy beast label feed me bhi */
        case "octo": sc?.burst(e.x!, 52, e.z!, "#C084FC", 30, 240, 360, 16, 0.85); sc?.ring(e.x!, e.z!, 130, "#A855F7"); if (e.a === my) { au?.streak(); vibrate([40, 40, 40]); } break;
        case "jump": if (e.a === my) au?.jump(); sc?.burst(e.x!, 8, e.z!, "#94a3b8", 6, 90, 70, 13, 0.45, -30); break;
        case "land": if (e.a === my) au?.land(); sc?.burst(e.x!, 8, e.z!, "#94a3b8", 8, 120, 80, 14, 0.45, -30); break;
        case "driftboost": if (e.a === my) { au?.driftSnd(); au?.boost(); vibrate(25); } break;
        case "horn": au?.horn(sScale); break;
        case "portal": au?.portal(sScale); sc?.burst(e.x!, 70, e.z!, "#c084fc", 22, 190, 280, 15, 0.7); break;
        case "respawn": if (e.a === my) { setKiller(null); killerIdxRef.current = null; } sc?.burst(e.x!, 50, e.z!, "#a3e635", 20, 160, 320, 14, 0.7); sc?.ring(e.x!, e.z!, 95, "#a3e635"); if (e.a === my && sc && e.x !== undefined && e.z !== undefined) sc.snapCamera(e.x, 0, e.z, Math.atan2(-e.z, -e.x)); break; /* respawn camera wall ke peeche nahi, arena andar + uncha */
        case "kill": {
          const atk = roster[e.a ?? -1], vic = roster[e.b ?? -1];
          if (atk && vic) pushFeed(e.a === e.b ? `${vic.name} got smashed!` : e.a === my ? `You KO'd ${vic.name}! +1 KO` : e.b === my ? `${atk.name} KO'd you · ${atk.name} +1 KO` : `${atk.name} KO'd ${vic.name} · +1 KO`, uiFor(e.a ?? 0)); /* 43: feed me +1 KO point saaf */
          if (e.b === my) { killerIdxRef.current = e.a === e.b ? null : (e.a ?? null); setKiller(e.a === e.b ? { name: "your own blast", color: "#FF3355" } : atk ? { name: atk.name, color: uiFor(e.a ?? 0) } : null); }
          if (e.a === my && e.b !== my) { bumpMission("ko"); au?.streak(); vibrate([30, 40, 30]); slowRef.current = performance.now() + 650; if (sc) sc.shake = Math.max(sc.shake, 6); }
          if (e.b === my) { bumpMission("survivor"); vibrate(160); }
          break;
        }
        case "bounty": {
          const atk = roster[e.a ?? -1], vic = roster[e.b ?? -1];
          if (atk && vic && e.a !== my) pushFeed(`${atk.name} claimed the crown bounty +${e.r ?? 0} coins`, GOLD, 2200); /* 4.2s atka nahi; apna bounty sirf toast, duplicate nahi */
          if (e.a === my) {
            bountyRef.current += e.r ?? 0;
            setToast({ text: `Crown bounty +${e.r ?? 0} coins!`, color: GOLD, key: Date.now() });
            bumpMission("bounty");
          }
          break;
        }
        case "banner": {
          if (e.a === my && /DOUBLE|TRIPLE|RAMPAGE/.test(e.text || "")) bumpMission("streak");
          /* match-end banner SABKO dikhe — pehle sirf jeetne wale ko dikhta tha,
             bot 8 KO par jeete to player ko pata hi nahi chalta tha match kyun khatam hua */
          const matchEnd = /^FIRST TO \d+/.test(e.text || "");
          if (matchEnd || e.a === undefined || e.a === my) { showBanner(e.text || "", e.color || GOLD); if (e.a === my || matchEnd) au?.streak(); }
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

  function clearInputState() {
    for (const s of Object.values(pointerRef.current)) s.clear();
    const inp = inputRef.current;
    inp.steer = 0; inp.gas = false; inp.brake = false; inp.fire = false;
    inp.drift = false; inp.jump = false; inp.horn = false; inp.swap = false;
    inp.joyId = -1; inp.joyX = 0; inp.joyY = 0; inp.keys.clear();
  }
  function resetInput() {
    suppressedKeysRef.current.clear(); /* naya context (start/pause/leave/blur): purani suppression atki na rahe */
    clearInputState();
  }
  /* marne par held keys/touch reset: touch pointer-set clear hote hi ruk
     jata hai (held finger dobara pointerdown nahi bhejta), keys ko
     release tak suppress karna padta hai (auto-repeat) — respawn par
     purana input nahi, fresh press chalega */
  function resetHeldInputOnDeath() {
    for (const key of inputRef.current.keys) suppressedKeysRef.current.add(key);
    clearInputState();
  }
  function colorFor(idx: number): string {
    return CHARACTERS[(charOfRef.current[idx] ?? idx) % TOTAL].paint;
  }
  function uiFor(idx: number): string { return uiColorOf(charOfRef.current[idx] ?? idx); }
  const blankView = (): ViewKart => ({ idx: 0, name: "", color: "#fff", x: 0, z: 0, y: 0, angle: 0, hp: 100, alive: true, kills: 0, deaths: 0, dmg: 0, weapon: "none", ammo: 0, reserve: "none", reserveAmmo: 0, lvl: 0, shield: false, boost: false, magnet: false, drift: false, emote: -1, speed: 0, steer: 0, octo: false, beast: false, vy: 0, lateral: 0, grounded: true, respawn: 0, fireCd: 0, octoT: 0, beastT: 0 });
  function simView(sim: Sim, out?: ViewKart[], alpha = 1): ViewKart[] {
    const res = out ?? [];
    for (let i = 0; i < sim.karts.length; i++) {
      const k = sim.karts[i], o = res[i] ?? (res[i] = blankView());
      o.idx = k.idx; o.name = k.name; o.color = colorFor(k.idx); { const snap = Math.hypot(k.x - k.px, k.z - k.pz) > 120 || alpha >= 1; o.x = snap ? k.x : k.px + (k.x - k.px) * alpha; o.z = snap ? k.z : k.pz + (k.z - k.pz) * alpha; o.y = snap ? k.y : k.py + (k.y - k.py) * alpha; o.angle = snap ? k.angle : k.pangle + angDiff(k.angle, k.pangle) * alpha; }
      o.hp = Math.max(0, k.hp); o.alive = k.alive; o.kills = k.kills; o.deaths = k.deaths; o.dmg = Math.round(k.dmgDealt);
      o.weapon = k.weapon; o.ammo = k.ammo; o.reserve = k.reserve; o.reserveAmmo = k.reserveAmmo; o.shield = k.shieldT > 0; o.boost = k.boostT > 0 || k.smGas > 0.55; /* GAS par flames/FOV — boost dikhe bhi (bug 53) */
      o.magnet = k.magnetT > 0; o.drift = k.driftT > 0; o.emote = k.emote;
      o.speed = Math.hypot(k.vx, k.vz); o.steer = k.steer; o.octo = k.octoT > 0; o.beast = k.beastT > 0; o.lvl = k.lvl;
      o.vy = k.vy; o.lateral = -k.vx * Math.sin(k.angle) + k.vz * Math.cos(k.angle); o.grounded = k.grounded; o.respawn = k.alive ? 0 : k.respawnT; o.fireCd = Math.max(0, k.fireCd); o.octoT = Math.max(0, k.octoT); o.beastT = Math.max(0, k.beastT);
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
        o.weapon = "none"; o.ammo = 0; o.reserve = "none"; o.reserveAmmo = 0; o.shield = false; o.boost = false; o.magnet = false; o.lvl = 0; o.respawn = 0;
        o.drift = false; o.emote = -1; o.speed = 0; o.steer = 0; o.octo = false; o.beast = false; o.vy = 0; o.lateral = 0; o.grounded = true; o.respawn = 0;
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
      o.vy = 0; o.lateral = 0; o.grounded = Math.abs(o.y - lvlY(o.lvl)) < 26; o.respawn = o.alive ? 0 : (Number(c[16]) || 0) / 10; /* host state se respawn timer (tenths) */ o.fireCd = (Number(c[17]) || 0) / 100; o.octoT = (Number(c[18]) || 0) / 10; o.beastT = (Number(c[19]) || 0) / 10; /* purane host par 0 — HUD jhootha 8/10 nahi dikhayega */
    }
    res.length = curr.k.length;
    return res;
  }
  function menuView(t: number, out?: ViewKart[]): ViewKart[] {
    const res = out ?? [];
    for (let i = 0; i < TOTAL; i++) {
      const o = res[i] ?? (res[i] = blankView());
      o.idx = i; o.hp = 100; o.alive = true; o.kills = 0; o.deaths = 0; o.dmg = 0;
      o.weapon = "none"; o.ammo = 0; o.reserve = "none"; o.reserveAmmo = 0; o.shield = false; o.boost = false; o.magnet = false; o.lvl = 0; o.respawn = 0;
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
  function boardOf(view: ViewKart[], final = false): BoardRow[] {
    /* Live board stable: 0-0 KO par har chhoti hit se rank flip nahi — damage
       50-point bucket me, phir deaths, phir fixed idx. Final exact damage. */
    const dmgKey = (r: BoardRow) => final ? r.dmg : Math.floor(r.dmg / 50);
    return view.map((v) => ({ idx: v.idx, name: v.name, color: uiFor(v.idx), kills: v.kills, deaths: v.deaths, dmg: v.dmg, hp: Math.round(v.hp), alive: v.alive, level: v.idx === myIdxRef.current ? myLevel() : rosterRef.current[v.idx]?.level }))
      .sort((a, b) => b.kills - a.kills || dmgKey(b) - dmgKey(a) || a.deaths - b.deaths || a.idx - b.idx);
  }
  function finishRace(view: ViewKart[], boardOverride?: BoardRow[]) {
    resetInput();
    const epoch = raceEpochRef.current;
    if (epoch && finishedEpochRef.current === epoch) return; /* over + state fallback + watchdog may all fire — finish once */
    finishedEpochRef.current = epoch;
    const rows = boardOverride && boardOverride.length
      ? [...boardOverride].sort((a, b) => b.kills - a.kills || b.dmg - a.dmg || a.deaths - b.deaths || a.idx - b.idx)
      : boardOf(view, true);
    setResults(rows); setBoard(rows); /* final board stays correct on the over screen */
    if (epoch) lastOverRef.current = { epoch, board: rows };
    /* rejoin farm guard: rewardedRef resets on leave/rejoin, but the same
       race (code+epoch) must only ever pay once — persisted across rejoins */
    const rewardId = rewardedRaceId(codeRef.current, epoch);
    let rewardedRaces: string[] = [];
    try { rewardedRaces = parseRewardedRaces(localStorage.getItem("playridge:kart-rewarded")); } catch {}
    if (rewardId && rewardedRaces.includes(rewardId)) rewardedRef.current = true;
    if (!rewardedRef.current) {
      rewardedRef.current = true;
      if (rewardId) {
        try { localStorage.setItem("playridge:kart-rewarded", JSON.stringify(markRewardedRace(rewardedRaces, rewardId))); } catch {}
      }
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
      const dailyRun = dailyRunRef.current;
      let dailyAlreadyDone = false;
      if (dailyRun) { try { dailyAlreadyDone = localStorage.getItem(`playridge:kart-daily-${dailyRun.date}`) === "1"; } catch {} }
      const newlyDone = missionsRef.current.filter((m) => m.done && !wasDone.has(m.id) && !(dailyAlreadyDone && dailyRun && m.id === dailyRun.mission.id)).length;
      if (newlyDone) bumpStats({ missions_done: newlyDone });
      if (dailyRun && missionsRef.current.some((m) => m.id === dailyRun.mission.id && m.done)) {
        try { localStorage.setItem(`playridge:kart-daily-${dailyRun.date}`, "1"); } catch {}
        setDailyDone(true);
      }
      const idle = ko === 0 && (meRow?.dmg ?? 0) === 0; /* 0 KO + 0 damage = sirf minimal reward, gem bilkul nahi */
      const missionXp = idle ? 0 : missionsRef.current.filter((m) => m.done && !(dailyAlreadyDone && dailyRun && m.id === dailyRun.mission.id)).reduce((t, m) => t + m.xp, 0); /* daily replay farm band — mission XP din mein ek baar */
      const bounty = idle ? 0 : bountyRef.current;
      const coins = idle ? 5 : 20 + ko * 15 + (rank === 1 ? 50 : rank === 2 ? 25 : rank === 3 ? 10 : 0) + bounty;
      const xp = idle ? 5 : 30 + ko * 20 + (rank === 1 ? 40 : 0) + missionXp;
      const gems = !idle && rank === 1 ? 1 : 0;
      setReward({ coins, xp, gems, bounty, missionXp });
      const next = { ...profileRef.current, coins: profileRef.current.coins + coins, gems: profileRef.current.gems + gems, xp: profileRef.current.xp + xp };
      persistProfile(next); /* local seal turant + server-signed token seal queue me */
    }
    /* 8-KO finish ka banner results par bhi pakka dikhe — over packet bina
       banner event ke aaye tab bhi (rows[0] hi winner hai) */
    if (rows[0] && rows[0].kills >= WIN_KILLS) showBanner(`FIRST TO ${WIN_KILLS} — ${rows[0].name} WINS!`, GOLD);
    setScreen("over");
    audio().engine(false, 0, false);
    const winner = rows[0]; /* final exact board se hi winner */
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
    lastGuestInputAtRef.current = roster.map(() => 0);
    afkRef.current = roster.map(() => false); afkWarnRef.current = roster.map(() => false);
    setSharedCopied(false);
    myIdxRef.current = myIdx;
    startedRef.current = true;
    snapRef.current = { prev: null, curr: null }; snapSeqRef.current = 0; lastSnapAtRef.current = performance.now(); hostAwayRef.current = false; setNetWarn("");
    pendingEvRef.current = [];
    setFeed([]); clearBanners(); setToast(null); setKiller(null); killerIdxRef.current = null; final30Ref.current = false; lastSecRef.current = 99; setPaused(false); setReward(null); rewardedRef.current = false;
    setRematchSent(false); setRematchWanted(null);
    matchLengthRef.current = duration; setMatchLength(duration);
    setHud((h) => ({ ...h, time: duration, count: 3 }));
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
      sc.snapCamera(spx, 0, spz, Math.atan2(-spz, -spx)); /* spawn snap: purana state saaf */
      sc.topView = false; sc.freeCam = null;
    }
    audio().ensure(); audio().music(true);
    setToast({ text: `First to ${WIN_KILLS} KOs wins — or most KOs when the timer ends`, color: GOLD, key: Date.now() });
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
      { id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), bot: false, char: myChar, level: myLevel() },
      ...botChars.map((c) => ({ id: `bot-${c}`, name: BOT_NAMES[c], bot: true, char: c, level: 3 + ((c * 7) % 12) })),
    ];
    setRole("offline"); roleRef.current = "offline"; pingRef.current = 0; pingEmaRef.current = 0; setPing(0); setNetWarn("");
    beginRace(roster, 0, false);
  }
  function startDaily() {
    const d = daily || dailyChallengeFor();
    setDaily(d); dailyRunRef.current = d;
    setDiff(d.diff); diffRef.current = d.diff;
    setMapTheme(d.map); mapRef.current = d.map; sceneRef.current?.setMap(d.map);
    let dDone = false; try { dDone = localStorage.getItem(`playridge:kart-daily-${d.date}`) === "1"; } catch {}
    setStatus(`Daily ${d.date}: ${d.mission.label} · ${d.map} map · ${d.diff} bots${dDone ? " · replay (mission XP already claimed)" : ""}`);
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
      publish({ type: "pick", from: myIdRef.current, char, level: myLevel() });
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
    let migratedSim: Sim | null = null;
    if (startedRef.current && roster.length && screenRef.current !== "room") {
      const snap = snapRef.current.curr;
      const sim = createSim(roster, diffRef.current, matchLengthRef.current, mapRef.current);
      if (snap) {
        const ageS = Math.min(10, Math.max(0, (performance.now() - snap.at) / 1000));
        sim.timeLeft = Math.max(0, snap.t - ageS); sim.elapsed = snap.el + ageS;
        sim.countT = Math.max(0, snap.count - ageS);
        /* a snapshot already at WIN_KILLS is a finished race — rebuilding it
           as "race" would let play (and KO counts) run past the win */
        sim.phase = sim.timeLeft <= 0 || snap.k.some((row) => Number(row[6]) >= WIN_KILLS)
          ? "over" : sim.countT > 0 ? "count" : "race";
        sim.tadgaT = snap.tadga ? 10 : 0;
        snap.k.forEach((row, i) => {
          const k = sim.karts[i]; if (!k) return;
          k.x = row[0]; k.z = row[1]; k.y = row[2]; k.angle = row[3] / 1000;
          k.hp = row[4]; k.alive = row[5] === 1; k.kills = row[6]; k.deaths = row[7];
          k.weapon = CODE_WEAPON[row[8]] || "none"; k.ammo = row[9];
          k.reserve = CODE_WEAPON[row[14]] || "none"; k.reserveAmmo = Number(row[15]) || 0;
          k.shieldT = (row[10] & 1) ? 2 : 0; k.shieldHp = (row[10] & 1) ? SHIELD_ABSORB_SMALL : 0; k.boostT = (row[10] & 2) ? 2 : 0;
          k.magnetT = (row[10] & 4) ? 3 : 0; k.octoT = Number(row[18]) > 0 ? Math.min(15, Number(row[18]) / 10) : (row[10] & 16) ? 4 : 0; k.beastT = Number(row[19]) > 0 ? Math.min(15, Number(row[19]) / 10) : (row[10] & 32) ? 5 : 0; k.fireCd = Number(row[17]) > 0 ? Math.min(2, Number(row[17]) / 100) : 0;
          k.emote = row[11]; k.dmgDealt = Number(row[13]) || 0;
          k.vx = Math.cos(k.angle) * (Number(row[12]) || 0); k.vz = Math.sin(k.angle) * (Number(row[12]) || 0);
          k.lvl = k.y > 80 ? 1 : k.y < -60 ? 2 : 0;
          if (!k.alive) k.respawnT = Number(row[16]) > 0 ? Math.min(10, Number(row[16]) / 10) : 2.5;
        });
        snap.pk.forEach((row, i) => { if (sim.pickups[i]) sim.pickups[i].active = row[2] >= 0; });
        snapSeqRef.current = snap.seq;
      }
      roster.forEach((r, i) => {
        const k = sim.karts[i]; if (!k) return;
        if (r.id === oldHostId && !r.bot) { k.bot = true; k.personality = "aggressive"; }
        else if (!r.bot && members.some((m) => m.id === r.id)) { k.bot = false; k.personality = "human"; }
      });
      simRef.current = sim; migratedSim = sim;
      lastActiveRef.current = roster.map(() => performance.now());
      lastGuestInputAtRef.current = roster.map(() => 0);
      afkRef.current = roster.map(() => false); afkWarnRef.current = roster.map(() => false);
    }
    const announce = () => {
      publish({ type: "hostchange", from: myIdRef.current, hostId: myIdRef.current, members: membersRef.current, epoch: raceEpochRef.current, started: startedRef.current, roster: startedRef.current ? rosterRef.current : undefined, duration: matchLengthRef.current, map: mapRef.current, diff: diffRef.current });
      publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
      if (startedRef.current && simRef.current) { broadcastState(); if (simRef.current.phase === "over") publishOver(); }
    };
    announce(); setTimeout(announce, 700); setTimeout(announce, 1800);
    /* migrated into an already-finished race: guests got state+over from
       announce(); finish locally too or this screen stays in "play" */
    if (migratedSim?.phase === "over") finishRace(simView(migratedSim));
    setStatus("You are the new host — the game continues!");
    pushFeed(`You are the new host (${reason})`, GOLD);
    setToast({ text: "Host left — you are the new host. Game on!", color: GOLD, key: Date.now() });
    audio().streak(); vibrate([40, 50, 40]);
  }
  const myLevel = () => levelFromXp(profileRef.current.xp);
  function publishJoin() { /* level badge data har join/rejoin ke saath broadcast */
    publish({ type: "join", id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick(), level: myLevel() });
  }
  function refreshMyMemberLevel() {
    membersRef.current = membersRef.current.map((m) => (m.id === myIdRef.current ? { ...m, level: myLevel() } : m));
  }
  function kartDeviceId(): string {
    try {
      let id = localStorage.getItem("playridge:kart-device-id") || "";
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
        id = "kart-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
        localStorage.setItem("playridge:kart-device-id", id);
      }
      return id;
    } catch { return "kart-ephemeral"; }
  }
  async function kartTokenApi(body: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> } | null> {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 3500);
      const res = await fetch("/api/kart/token", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(body), signal: ctl.signal,
      });
      clearTimeout(timer);
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return { status: res.status, data };
    } catch { return null; /* offline/static hosting: local/public fallback */ }
  }
  /* Server-signed MQTT credentials, cached until near expiry. Null = token
     API unavailable (offline, or production secret unset): public brokers
     still work anonymously instead of locking the player out. */
  async function fetchMqttAuth(code: string, role: string): Promise<{ auth: MqttAuth; brokerUrl: string | null } | null> {
    const key = `${code}:${role}:${myIdRef.current}`;
    const cached = mqttAuthCacheRef.current;
    if (cached && cached.key === key && cached.expiresAt > Date.now() + 30000)
      return { auth: cached.auth, brokerUrl: cached.brokerUrl };
    if (Date.now() - mqttAuthFailAtRef.current < 60000) return null;
    const r = await kartTokenApi({ action: "mqtt", playerId: myIdRef.current, room: code, role });
    if (!r || r.status !== 200 || typeof r.data.token !== "string") { mqttAuthFailAtRef.current = Date.now(); return null; }
    const auth: MqttAuth = {
      username: String(r.data.username || ""), password: r.data.token,
      clientId: String(r.data.clientId || ""),
    };
    if (!auth.username || !auth.clientId) return null;
    const brokerUrl = typeof r.data.brokerUrl === "string" && /^wss:\/\//.test(r.data.brokerUrl) ? r.data.brokerUrl : null;
    mqttAuthCacheRef.current = { key, expiresAt: Number(r.data.expiresAt) || Date.now() + 600000, auth, brokerUrl };
    return { auth, brokerUrl };
  }
  /* Coin/XP persistence: local seal instantly (offline-safe), then a queued
     server seal — HMAC token chain, delta-capped on the server. The signed
     token is stored beside the profile; on load it wins over a hand-edited
     local copy. Seal failures keep the local copy and retry on next save. */
  function persistProfile(next: typeof profile) {
    profileRef.current = next; setProfile(next);
    try { localStorage.setItem("playridge:kart-profile", JSON.stringify(sealProfile(next))); } catch {}
    const seq = ++profileSaveSeqRef.current;
    profileSealQueueRef.current = profileSealQueueRef.current.then(async () => {
      let prevToken = profileTokenRef.current;
      if (!prevToken) { try { prevToken = localStorage.getItem("playridge:kart-profile-token") || ""; } catch {} }
      const r = await kartTokenApi({
        action: "profile-seal", deviceId: kartDeviceId(), profile: next,
        ...(prevToken ? { prevToken } : {}),
      });
      if (!r || r.status !== 200 || typeof r.data.token !== "string") {
        if (r?.status === 422 && seq === profileSaveSeqRef.current)
          setTimeout(() => { if (seq === profileSaveSeqRef.current) persistProfile(profileRef.current); }, 16000);
        return;
      }
      profileTokenRef.current = r.data.token;
      try { localStorage.setItem("playridge:kart-profile-token", r.data.token); } catch {}
      const signed = r.data.profile as typeof profile | undefined;
      if (signed && seq === profileSaveSeqRef.current
        && JSON.stringify(signed) !== JSON.stringify(profileRef.current)) {
        /* server clamped (bootstrap legacy caps): adopt signed copy so the
           chain and the screen agree */
        profileRef.current = signed; setProfile(signed);
        try { localStorage.setItem("playridge:kart-profile", JSON.stringify(sealProfile(signed))); } catch {}
      }
    }).catch(() => {});
  }
  /* Load-time: a valid server-signed profile beats the local copy (tamper
     rollback). Offline/503 keeps local; an invalid token is dropped and
     the local profile re-seals as bootstrap on the next save. */
  async function verifyServerProfile() {
    let token = "";
    try { token = localStorage.getItem("playridge:kart-profile-token") || ""; } catch {}
    if (!token) { persistProfile(profileRef.current); return; }
    profileTokenRef.current = token;
    const r = await kartTokenApi({ action: "profile-verify", token });
    if (!r) return;
    if (r.status === 200 && r.data.profile) {
      const signed = r.data.profile as typeof profile;
      if (JSON.stringify(signed) !== JSON.stringify(profileRef.current)) {
        profileRef.current = signed; setProfile(signed);
        try { localStorage.setItem("playridge:kart-profile", JSON.stringify(sealProfile(signed))); } catch {}
      }
    } else if (r.status === 401) {
      profileTokenRef.current = "";
      try { localStorage.removeItem("playridge:kart-profile-token"); } catch {}
      persistProfile(profileRef.current);
    }
  }
  function scheduleReconnect() {
    const r = reconnectRef.current;
    if (r.timer || roleRef.current === "offline" || !codeRef.current) return;
    r.tries += 1;
    /* Broker fallback, guests pinned nahi: code/topic SAME rehta hai, sab
       peers code se derived same broker order try karte hain (last-good
       pehle, phir rotation). Host akela ho ya guests aa chuke hon, room
       agle working broker par wahi code se dobara mil jata hai — naya code
       share karne ki zaroorat nahi. */
    setNetWarn(roleRef.current === "guest" && r.tries >= 3
      ? "Still connecting… searching servers for your room (same code)"
      : "Connection lost — reconnecting…");
    r.timer = setTimeout(() => {
      r.timer = null;
      if (roleRef.current === "offline" || !codeRef.current) return;
      connectMqtt(() => {}, true);
    }, Math.min(8000, 700 * 2 ** Math.min(r.tries - 1, 3)));
  }
  function connectMqtt(onOpen: () => void, isReconnect = false) {
    const seq = ++connectSeqRef.current;
    const code = codeRef.current, role = roleRef.current;
    mqttRef.current?.close(); mqttRef.current = null;
    mqttOpenRef.current = false; setConnected(false); connectInFlightRef.current = true;
    void (async () => {
      /* server-signed MQTT token pehle (cache se turant, warna ~ms fetch);
         API na mile to anonymous public fallback, game rukta nahi */
      const issued = role === "host" || role === "guest" ? await fetchMqttAuth(code, role) : null;
      if (seq !== connectSeqRef.current || codeRef.current !== code || roleRef.current !== role) return;
      const mqtt = new MiniMqtt();
      let customBroker = "";
      try { customBroker = localStorage.getItem("playridge:kart-broker") || ""; } catch {}
      if (issued?.brokerUrl) {
        /* deployment-configured private broker: token enforced wahan,
           public fallback nahi (auth bypass hota) */
        mqtt.customUrl = issued.brokerUrl; mqtt.authRequired = true;
      } else if (customBroker && !BROKERS.includes(customBroker)) {
        mqtt.brokerOrderIdx = null; /* local/private broker list (brokerList) */
      } else {
        const primary = brokerFromCode(code);
        mqtt.brokerOrderIdx = primary === null ? null
          : brokerOrder(primary, BROKERS.length, brokerOffsetRef.current);
        mqtt.onBroker = (idx) => {
          if (primary !== null) brokerOffsetRef.current = brokerOffsetFor(primary, idx, BROKERS.length);
        };
      }
      mqtt.auth = issued?.auth ?? null;
      mqttRef.current = mqtt;
      mqtt.onFail = () => { if (mqttRef.current !== mqtt) return; connectInFlightRef.current = false; mqttOpenRef.current = false; setConnected(false); setStatus("Connection failed — retrying…"); scheduleReconnect(); };
      mqtt.onClose = () => { if (mqttRef.current !== mqtt) return; connectInFlightRef.current = false; mqttOpenRef.current = false; setConnected(false); scheduleReconnect(); };
      mqtt.onOpen = () => {
        connectInFlightRef.current = false;
        mqttOpenRef.current = true; wasConnectedRef.current = true; setConnected(true); reconnectRef.current.tries = 0;
        mqtt.subscribe(topic());
        if (!isReconnect) { onOpen(); return; }
        /* rejoin after a drop/fallback: guest re-announces with level (host
           welcomes existing members even mid-race); host re-sends lobby/state */
        setStatus("Reconnected!");
        if (roleRef.current === "guest") {
          [0, 1600, 3200].forEach((d) => setTimeout(() => {
            if (roleRef.current === "guest" && mqttOpenRef.current && codeRef.current) publishJoin();
          }, d));
        } else if (roleRef.current === "host") {
          refreshMyMemberLevel();
          publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
          if (startedRef.current) { broadcastState(); if (simRef.current?.phase === "over") publishOver(); }
        }
      };
      const limiter = new RateLimiter();
      const MSG_TYPES = new Set(["join", "leave", "lobby", "welcome", "error", "pick", "mode", "start", "state", "over", "hostchange", "hostaway", "afk", "afkwarn", "rematch", "input", "chat", "ping", "pong"]);
      mqtt.onMsg = (t, payload) => {
        /* jitna client-side ho sake: sirf apna topic, size cap, type
           allowlist, sender-id format; baaki handleMsg ke member/host/epoch
           checks. Identity asli tabhi jab private broker token verify kare. */
        if (t !== topic() || payload.length > 65536) return;
        let m: Record<string, unknown>;
        try { m = JSON.parse(payload) as Record<string, unknown>; } catch { return; }
        if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.type !== "string" || !MSG_TYPES.has(m.type)) return;
        const sender = typeof m.from === "string" ? m.from : typeof m.id === "string" ? m.id : "";
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(sender)) return;
        if (sender !== myIdRef.current && !limiter.allow(sender, rateKindFor(m.type))) return;
        handleMsg(m);
      };
      mqtt.connect();
    })();
  }
  function createRoom() {
    dailyRunRef.current = null;
    goLandscape();
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    let code = String(preferredBroker() + 1); /* pehla char = primary broker; fallback par code same rehta hai */
    for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
    codeRef.current = code; setRoomCode(code); wasConnectedRef.current = false; brokerOffsetRef.current = 0;
    raceEpochRef.current = 0; finishedEpochRef.current = 0; lastOverRef.current = null;
    setRole("host"); roleRef.current = "host";
    startedRef.current = false;
    const me: Member = { id: myIdRef.current, name: (nameRef.current || "Player").slice(0, 12), char: myPick(), level: myLevel() };
    hostIdRef.current = myIdRef.current; hostLeftAtRef.current = 0; lastHostAtRef.current = performance.now();
    membersRef.current = [me]; setMembers([me]); setRoomMessages([]);
    setStatus("Connecting…"); setScreen("room");
    connectMqtt(() => setStatus("Room ready — share the code!"));
  }
  function joinRoom(codeOverride?: string) {
    dailyRunRef.current = null;
    const norm = normalizeRoomCode(codeOverride ?? joinCode);
    if (norm.error) { setJoinError(norm.error); setShowJoin(true); setStatus(norm.error); return; }
    /* asli code hamesha broker digit (1/2/3) se shuru hota hai — ZZZZZZ jaisa
       fake code pehle 14s tak dead room me ghumata tha, ab turant reject */
    if (brokerFromCode(norm.code) === null) {
      const err = "That code does not look right — room codes start with 1, 2 or 3. Re-check it with your friend.";
      setJoinError(err); setShowJoin(true); setStatus(err); return;
    }
    setJoinError(""); setShowJoin(false);
    const code = norm.code; setJoinCode(code);
    hostIdRef.current = ""; hostLeftAtRef.current = 0; lastHostAtRef.current = performance.now();
    goLandscape();
    audio().ensure(); audio().click();
    try { localStorage.setItem("playridge:kart-name", nameRef.current); } catch {}
    codeRef.current = code; setRoomCode(code); wasConnectedRef.current = false; brokerOffsetRef.current = 0;
    raceEpochRef.current = 0; finishedEpochRef.current = 0; lastOverRef.current = null;
    setRole("guest"); roleRef.current = "guest";
    startedRef.current = false;
    membersRef.current = []; setMembers([]); setRoomMessages([]);
    setStatus("Connecting…"); setScreen("room");
    /* Guest broker search: is broker par ~2.4s welcome na aaye to host
       fallback broker par ho sakta hai — SAME code/topic se agla broker
       search karo (2 full cycles), phir hi room-not-found. Purana code
       holder dead broker par pinned nahi rehta. */
    let joinsOnBroker = 0, brokersSearched = 0;
    const sendJoin = () => {
      if (codeRef.current !== code || roleRef.current !== "guest" || screenRef.current !== "room") return;
      if (membersRef.current.some((x) => x.id === myIdRef.current)) return;
      if (++joinsOnBroker > 2) {
        if (++brokersSearched >= BROKERS.length * 2) {
          leaveToMenu("Room not found — check the code");
          setJoinError("Room not found — check the code and try again.");
          setShowJoin(true);
          return;
        }
        joinsOnBroker = 0;
        brokerOffsetRef.current = (brokerOffsetRef.current + 1) % BROKERS.length;
        setStatus("Searching servers for your room…");
        connectMqtt(() => { setStatus("Joining room…"); sendJoin(); });
        return;
      }
      publishJoin();
      setTimeout(sendJoin, 1200);
    };
    connectMqtt(() => { setStatus("Joining room…"); sendJoin(); });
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
    if (!mqttOpenRef.current) { /* START while connecting would strand guests in the lobby —
       button dead nahi: tap = turant reconnect try (backoff timer ka wait nahi) */
      if (connectInFlightRef.current) { setStatus("Connecting… START unlocks when the room is online"); return; }
      if (reconnectRef.current.timer) { clearTimeout(reconnectRef.current.timer); reconnectRef.current.timer = null; }
      setStatus("Reconnecting… START unlocks when the room is online");
      connectMqtt(() => setStatus("Room ready — share the code!"), true);
      return;
    }
    goLandscape();
    showLoadingThen(() => hostStartNow());
  }
  function hostStartNow() {
    if (roleRef.current !== "host" || !mqttOpenRef.current) { setStatus("Connection lost — reconnecting… press START again when online"); return; }
    audio().ensure(); audio().click();
    resolveMemberChars();
    refreshMyMemberLevel();
    const humans: RosterEntry[] = membersRef.current.map((m) => ({ id: m.id, name: m.name, bot: false, char: m.char, level: m.level }));
    const taken = new Set(humans.map((h) => h.char));
    const bots: RosterEntry[] = CHARACTERS.map((_, i) => i).filter((i) => !taken.has(i))
      .slice(0, TOTAL - humans.length)
      .map((c) => ({ id: `bot-${c}`, name: BOT_NAMES[c], bot: true, char: c, level: 3 + ((c * 7) % 12) }));
    const roster = [...humans, ...bots];
    const epoch = nextEpoch(raceEpochRef.current); /* rematch = new epoch, old packets die */
    publish({ type: "start", from: myIdRef.current, epoch, roster, diff: diffRef.current, duration: matchLengthRef.current, map: mapRef.current });
    beginRace(roster, roster.findIndex((r) => r.id === myIdRef.current), false, matchLengthRef.current, epoch);
  }
  function publishOver() { /* final board travels with over, repeated once — a lost packet can't strand guests */
    const sim = simRef.current;
    if (!sim || roleRef.current !== "host") return;
    const epoch = raceEpochRef.current;
    const board = boardOf(simView(sim), true); /* over packet: exact final board */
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
    connectSeqRef.current++; brokerOffsetRef.current = 0;
    raceEpochRef.current = 0; finishedEpochRef.current = 0; lastOverRef.current = null;
    pingRef.current = 0; pingEmaRef.current = 0; setPing(0); setNetWarn("");
    hostIdRef.current = ""; hostLeftAtRef.current = 0;
    if (mqttRef.current && codeRef.current) publish({ type: "leave", from: myIdRef.current, id: myIdRef.current });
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
      (idx) => uiFor(idx));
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
    if (type === "ping" && m.from !== myIdRef.current && (m.to === myIdRef.current || m.to === undefined)) {
      if (m.from !== hostIdRef.current && !membersRef.current.some((x) => x.id === m.from)) return; /* ajnabi ping par pong flood nahi */
      publish({ type: "pong", from: myIdRef.current, to: m.from, t: m.t, n: m.n }); return;
    }
    if (type === "pong" && m.to === myIdRef.current) {
      if (m.from !== hostIdRef.current && !membersRef.current.some((x) => x.id === m.from)) return;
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
      if (m.diff !== undefined) { diffRef.current = sanitizeDifficulty(m.diff, diffRef.current); setDiff(diffRef.current); }
      hostIdRef.current = m.hostId as string; hostLeftAtRef.current = 0; hostAwayRef.current = false;
      lastHostAtRef.current = performance.now();
      if (wasHost) {
        setRole("guest"); roleRef.current = "guest"; simRef.current = null;
        publishJoin();
      }
      const hostName = members.find((x) => x.id === m.hostId)?.name || "Player";
      setStatus(`${hostName} is the new host — game on!`);
      pushFeed(`${hostName} is the new host`, GOLD);
      setToast({ text: `Host changed — ${hostName} is hosting now`, color: GOLD, key: Date.now() });
      return;
    }
    if (roleRef.current === "host") {
      if (type === "join") {
        const id = typeof m.id === "string" ? m.id : "", nm = sanitizeName(m.name);
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || id === myIdRef.current) return;
        const rosterIdx = rosterRef.current.findIndex((r) => r.id === id && !r.bot);
        if (membersRef.current.some((x) => x.id === id) || (startedRef.current && rosterIdx >= 0)) {
          /* rejoin (drop, AFK bot, or left-and-came-back): hand the kart back,
             reset the AFK clock, and resync epoch/roster/final board. */
          if (!membersRef.current.some((x) => x.id === id)) {
            membersRef.current = [...membersRef.current, { id, name: nm, char: sanitizeChar(m.char, TOTAL), level: sanitizeLevel(m.level) }];
            resolveMemberChars();
          } else {
            const lv = sanitizeLevel(m.level);
            if (lv !== undefined) {
              membersRef.current = membersRef.current.map((x) => (x.id === id ? { ...x, level: lv } : x));
              setMembers(membersRef.current);
              publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
            }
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
        if (startedRef.current) { publish({ type: "error", to: id, from: myIdRef.current, msg: "Race already started" }); return; }
        if (membersRef.current.length >= TOTAL) { publish({ type: "error", to: id, from: myIdRef.current, msg: "Room full" }); return; }
        membersRef.current = [...membersRef.current, { id, name: nm, char: sanitizeChar(m.char, TOTAL), level: sanitizeLevel(m.level) }];
        resolveMemberChars();
        publish({ type: "welcome", from: myIdRef.current, to: id, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        audio().pickup();
      } else if (type === "pick") {
        if (startedRef.current && screenRef.current !== "room") return;
        const member = membersRef.current.find((x) => x.id === m.from);
        const char = sanitizeChar(m.char, TOTAL);
        if (!member || char === undefined) return;
        membersRef.current = membersRef.current.map((x) => (x.id === member.id ? { ...x, char, level: sanitizeLevel(m.level) ?? x.level } : x));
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
          /* dead kart ka input store nahi: marte waqt held steer/gas/fire
             respawn par purana input bankar na chale (guest client bhi
             death par reset karta hai, yeh host-side belt hai) */
          if (!afkRef.current[idx]) simRef.current.karts[idx].input = simRef.current.karts[idx].alive ? inp : blankInput();
        }
      } else if (type === "rematch") {
        if (!isCurrentEpoch(m.epoch, raceEpochRef.current) || screenRef.current !== "over") return; /* stale/early rematch ask */
        if (!membersRef.current.some((x) => x.id === m.from)) return;
        const nm = sanitizeName(m.name);
        setRematchWanted(nm); pushFeed(`${nm} wants a rematch!`, GOLD); audio().pickup();
      } else if (type === "leave") {
        if (!acceptLeave({ from: m.from, id: m.id, myId: myIdRef.current })) return; /* forged leave */
        const id = m.id as string;
        membersRef.current = membersRef.current.filter((x) => x.id !== id);
        setMembers(membersRef.current);
        const idx = rosterRef.current.findIndex((r) => r.id === id);
        if (startedRef.current && simRef.current && idx >= 0 && idx !== myIdxRef.current) {
          afkRef.current[idx] = false; /* left for good — permanent bot, no AFK hand-back */
          simRef.current.karts[idx].bot = true;
          simRef.current.karts[idx].personality = "aggressive";
          simRef.current.karts[idx].input = blankInput(); /* last guest controls must not carry over to the bot */
          simRef.current.karts[idx].aiT = 0;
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
      if (hostOnly.includes(type) && !hostIdRef.current) {
        /* host abhi known nahi (welcome nahi aaya): ajnabi ka lobby/start/state
           fake room/race me kheench sakta tha. Sirf do recovery raste khule:
           lobby jisme main member hoon aur sender host-slot par hai (welcome
           kho gaya tha), aur addressed error (room full / race started). */
        if (type === "lobby") {
          const ms = sanitizeMembers(m.members, TOTAL);
          if (!(ms[0]?.id === m.from && ms.some((x) => x.id === myIdRef.current))) return;
          hostIdRef.current = m.from as string;
        } else if (type !== "error" || m.to !== myIdRef.current) return;
      }
      if (type === "welcome" && m.to === myIdRef.current) {
        /* hijack guard: once the host is known, only they (or a member with
           a newer epoch after a missed hostchange) may welcome/resync us */
        const welcomeMembers = sanitizeMembers(m.members, TOTAL);
        if (!acceptWelcome({
          from: m.from, myId: myIdRef.current, hostId: hostIdRef.current,
          knownMemberIds: membersRef.current.map((x) => x.id),
          welcomeMemberIds: welcomeMembers.map((x) => x.id),
          epoch: m.epoch, currentEpoch: raceEpochRef.current,
        })) return;
        const wasMember = membersRef.current.some((x) => x.id === myIdRef.current);
        applyMembers(welcomeMembers);
        if (typeof m.from === "string" && m.from) hostIdRef.current = m.from;
        lastHostAtRef.current = performance.now(); hostLeftAtRef.current = 0;
        applyMap(m.map);
        const epoch = parseEpoch(m.epoch);
        if (m.started === true && Array.isArray(m.roster) && epoch !== null && (epoch === raceEpochRef.current || isNewerEpoch(epoch, raceEpochRef.current))) {
          /* missed start / rejoin mid-race or into a rematch: enter that epoch */
          const roster = sanitizeRoster(m.roster, TOTAL);
          const myIdx = roster.findIndex((r) => r.id === myIdRef.current);
          if (myIdx >= 0 && (epoch !== raceEpochRef.current || screenRef.current === "room")) {
            diffRef.current = sanitizeDifficulty(m.diff, diffRef.current); setDiff(diffRef.current);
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
        /* msg allowlist: peer ka arbitrary text status me nahi dikhega */
        leaveToMenu(m.msg === "Room full" || m.msg === "Race already started" ? m.msg : "Could not join");
      } else if (type === "start") {
        const epoch = parseEpoch(m.epoch);
        if (epoch === null || !isNewerEpoch(epoch, raceEpochRef.current)) return; /* duplicate/stale/poisoned start */
        if (!Array.isArray(m.roster)) return;
        const roster = sanitizeRoster(m.roster, TOTAL);
        const myIdx = roster.findIndex((r) => r.id === myIdRef.current);
        if (myIdx < 0) return;
        lastHostAtRef.current = performance.now(); hostLeftAtRef.current = 0;
        diffRef.current = sanitizeDifficulty(m.diff); setDiff(diffRef.current);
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
          p: rows(m.p, 64), pk: sanitizePickupRows(m.pk, HALF, CODE_PICK.length), /* 32-clamp index32+ gift guest se gayab kar deta tha */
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
      } else if (type === "leave" && acceptLeave({ from: m.from, id: m.id, myId: myIdRef.current })) {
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
        Math.round(k.x), Math.round(k.z), Math.round(k.y), Math.round(wrapAngle(k.angle) * 1000),
        Math.round(Math.max(0, k.hp)), k.alive ? 1 : 0, k.kills, k.deaths,
        WEAPON_CODE[k.weapon], k.ammo,
        (k.shieldT > 0 ? 1 : 0) | (k.boostT > 0 || k.smGas > 0.55 ? 2 : 0) | (k.magnetT > 0 ? 4 : 0) | (k.driftT > 0 ? 8 : 0) | (k.octoT > 0 ? 16 : 0) | (k.beastT > 0 ? 32 : 0),
        k.emote, Math.round(Math.hypot(k.vx, k.vz)), Math.round(k.dmgDealt), WEAPON_CODE[k.reserve], k.reserveAmmo, Math.round((k.alive ? 0 : Math.max(0, k.respawnT)) * 10), /* [16] guest respawn timer, tenths */ Math.round(clamp(k.fireCd, 0, 2) * 100), Math.round(clamp(k.octoT, 0, 15) * 10), Math.round(clamp(k.beastT, 0, 15) * 10), /* [17..19] guest HUD fire/oct/beast timers */
      ]),
      p: sim.projs.slice(0, 44).map((p) => [
        Math.round(p.x), Math.round(p.z), Math.round(p.y),
        p.kind === "bullet" ? 0 : p.kind === "rocket" ? 1 : 2,
        Math.round(wrapAngle(p.angle) * 1000), p.owner,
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
    let fsTried = false;
    const firstTap = (e: PointerEvent) => { audio().ensure(); if (fsTried) return; if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[data-kart-exit]")) return; fsTried = true; /* naam firstTap hai — har tap par fullscreen dobara nahi (Esc ke baad bhi nahi); PLAY apna goLandscape khud karta hai */ if (window.matchMedia("(pointer:coarse)").matches && !(document.fullscreenElement && window.innerWidth > window.innerHeight)) goLandscape(); };
    window.addEventListener("pointerdown", firstTap);
    const onBlurReset = () => resetInput();
    const onVisReset = () => { if (document.hidden) resetInput(); };
    window.addEventListener("blur", onBlurReset);
    const onPtrRelease = (e: PointerEvent) => { for (const set of Object.values(pointerRef.current)) set.delete(e.pointerId);
      /* button ke bahar release: sirf set khaali karne se inp.steer purana reh
         jata tha aur localInput usi par fallback karke steer stuck kar deta tha */
      const ps = pointerRef.current, inp = inputRef.current;
      inp.steer = ps.steerR.size > 0 && ps.steerL.size === 0 ? 1 : ps.steerL.size > 0 && ps.steerR.size === 0 ? -1 : ps.steerR.size > 0 && ps.steerL.size > 0 ? inp.steer : 0;
      inp.gas = ps.gas.size > 0; inp.brake = ps.brake.size > 0; inp.fire = ps.fire.size > 0;
      inp.drift = ps.drift.size > 0; inp.jump = ps.jump.size > 0; inp.horn = ps.horn.size > 0; inp.swap = ps.swap.size > 0; };
    window.addEventListener("pointerup", onPtrRelease);
    window.addEventListener("pointercancel", onPtrRelease);
    document.addEventListener("visibilitychange", onVisReset);
    /* initial boot overlay nahi: home turant paint, scene peeche banta hai */
    try {
      const savedName = localStorage.getItem("playridge:kart-name");
      if (savedName) setName(savedName);
      const dly = dailyChallengeFor(); setDaily(dly);
      try { setDailyDone(localStorage.getItem(`playridge:kart-daily-${dly.date}`) === "1"); } catch {}
      const savedAccount = localStorage.getItem("playridge:kart-account");
      if (savedAccount) { try { const ac = JSON.parse(savedAccount); if (ac && ac.name) { setAccount({ ...ac, provider: "Local" }); if (!savedName) setName(ac.name); /* edit kiya naam account naam se overwrite nahi */ if (ac.email) setAuthEmail(ac.email); } } catch {} }
      const savedProfile = openProfile(localStorage.getItem("playridge:kart-profile")); /* local tag verify */
      if (savedProfile) { setProfile(savedProfile); profileRef.current = savedProfile; }
      void verifyServerProfile(); /* server-signed copy haath-edit ko rollback karti hai */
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
      /* tab-switch/hitch (>250ms gap) asli frame time nahi hai — EMA mein
         gaya toh wapas aate hi fps ~25 dikh kar quality 2 tier gir jati thi */
      if (rawDt <= 0.25) frameMs = frameMs * 0.9 + rawDt * 1000 * 0.1;
      else fpsT = 0; /* adapt eval bhi ek second taal do */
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
              /* guest input expiry: no accepted input for 500ms = not being
                 driven anymore — blank it instead of running the last
                 gas/fire/steer on until the 20s AFK takeover */
              sim.karts.forEach((k, idx) => {
                if (idx === myIdxRef.current || k.bot) return;
                const inp = k.input;
                if ((inp.mx || inp.my || inp.steer || inp.gas || inp.brake || inp.fire || inp.drift || inp.jump || inp.horn || inp.swap)
                  && isGuestInputStale(lastGuestInputAtRef.current[idx] || 0, now)) k.input = blankInput();
              });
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
          view = simView(sim, viewPool, clamp(physAcc * 60, 0, 1));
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
      /* apna kart mara (host/offline sim ya guest host-state, dono view
         se): held keys/touch usi pal reset, respawn par purana input na chale */
      if (scr === "play") {
        const meAlive = view[myIdxRef.current]?.alive ?? true;
        if (prevAliveRef.current && !meAlive) resetHeldInputOnDeath();
        prevAliveRef.current = meAlive;
      } else prevAliveRef.current = true;
      /* last 30s feel: banner + beep + vibrate ek baar, aakhri 5s har second beep */
      if (scr === "play" && countT <= 0 && timeLeft > 0 && timeLeft <= 30.5 && !final30Ref.current) {
        final30Ref.current = true; showBanner("FINAL 30 SECONDS!", "#FF3355"); audio().beep(true); vibrate([70, 50, 70]);
      }
      if (scr === "play" && countT <= 0 && timeLeft > 0 && timeLeft <= 5.5) {
        const sec = Math.ceil(timeLeft);
        if (sec !== lastSecRef.current) { lastSecRef.current = sec; audio().beep(sec <= 1); }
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
        setBoard(boardOf(view)); setFps(Math.round(fpsRef.current)); /* asal render FPS, 60 cap nahi */ 
        setHud({
          speed: Math.round((me?.speed ?? 0) * 0.36), mini: view.map((v) => ({ x: v.x, z: v.z, color: uiFor(v.idx), me: v.idx === myIdxRef.current, alive: v.alive })),
          time: timeLeft, count: countT, hp: Math.round(me?.hp ?? 100),
          weapon: me?.alive ? me.weapon : "none", ammo: me?.alive ? me.ammo : 0, reserve: me?.alive ? me.reserve : "none", reserveAmmo: me?.alive ? me.reserveAmmo : 0, /* death par HUD weapon clear, stale snapshot bhi */
          shield: !!me?.shield, boost: !!me?.boost, magnet: !!me?.magnet,
          tadga, alive: me?.alive ?? true,
          cd: clamp((simKart?.fireCd ?? me?.fireCd ?? 0) / (me?.weapon === "dhol" ? 0.9 : me?.weapon === "mine" ? 0.65 : me?.weapon === "rocket" ? 0.5 : 0.13), 0, 1),
          respawn: me && !me.alive ? Math.ceil(me.respawn) : 0, /* guest: host state wala timer; host/offline: simView se */
          octo: simKart ? Math.max(0, simKart.octoT) : (me?.octoT ?? 0), beast: simKart ? Math.max(0, simKart.beastT) : (me?.beastT ?? 0), /* guest: host snapshot ke asal timers, fixed 8/10 nahi */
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
            if (raceT > 12) next = -1; /* tutorial sirf countdown/shuru ke 12s — ladai ke beech hint nahi */
            /* loot before finishing STEER step jumps straight ahead */
            else if (co.step === 0 && me.weapon !== "none") { next = 2; co.ammo = me.ammo; }
            else if (co.step === 0 && (me.shield || me.boost || me.magnet || me.octo || raceStatsRef.current.firstGift)) next = -1;
            else if (co.step === 0 && (co.steered || inp.steer !== 0 || keys.has("a") || keys.has("d") || keys.has("arrowleft") || keys.has("arrowright") || raceT - co.since > 7)) next = 1;
            else if (co.step === 1 && me.weapon !== "none") { next = 2; co.ammo = me.ammo; }
            /* utility loot (shield/boost/magnet/repair/octo) gives no weapon to
               fire — coach must complete, not wait for a weapon that never came */
            else if (co.step === 1 && (me.shield || me.boost || me.magnet || me.octo || raceStatsRef.current.firstGift)) next = -1;
            else if (co.step === 1 && raceT - co.since > 6) next = -1;
            else if (co.step === 2 && (co.fired || inp.fire || keys.has(" ") || keys.has("f") || me.ammo < co.ammo || raceT - co.since > 5)) next = -1;
            if (next !== co.step) {
              co.step = next; co.since = raceT; setCoach(next);
              if (next === -1) { try { localStorage.setItem("playridge:kart-coached", "1"); } catch {} }
            }
          }
          let ga: { rel: number; dist: number; dir: string; heal: boolean; low: boolean } | null = null;
          /* 24: arrow HAMESHA nearest gift dikhata hai — bina weapon / kam
             ammo par tez (low), bhare ammo par halka. HP kam ho toh laal
             heal box ko pehle chunta hai. Same-level gift hamesha pehle. */
          if (countT <= 0 && me.alive) {
            const wantHeal = me.hp < 45;
            let bd = Infinity, bp: PickView | null = null;
            for (const pk of picks) {
              if (!pk.active) continue;
              const same = Math.abs(pk.y - me.y) <= 85;
              const d = dist2(me.x, me.z, pk.x, pk.z) + (same ? 0 : 900 ** 2)
                - (wantHeal && pk.kind === "repair" && same && dist2(me.x, me.z, pk.x, pk.z) < 650 ** 2 ? 450 ** 2 : 0); /* heal bias sirf paas ho tab — door heal ke peeche arrow nahi bhagta, paas gift guarantee */
              if (d < bd) { bd = d; bp = pk; }
            }
            if (bp) {
              const realD = Math.sqrt(dist2(me.x, me.z, bp.x, bp.z));
              const low = me.weapon === "none" || me.ammo <= (me.weapon === "mg" ? 6 : 2);
              if (realD > 95) ga = { rel: Math.round(angDiff(Math.atan2(bp.z - me.z, bp.x - me.x), scene.camHeading) * 57.3), dist: Math.round(realD / 10), dir: bp.y - me.y > 85 ? " ↑ flyover" : me.y - bp.y > 85 ? " ↓ tunnel" : "", heal: bp.kind === "repair", low };
            }
          }
          setGiftArrow((prev) => (prev?.rel === ga?.rel && prev?.dist === ga?.dist && prev?.dir === ga?.dir && prev?.heal === ga?.heal && prev?.low === ga?.low ? prev : ga));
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
        focusIdx: view[myIdxRef.current] && !view[myIdxRef.current].alive ? killerIdxRef.current : null,
        wheel: wheelRef.current > 0 ? WHEELS[wheelRef.current]?.color : undefined,
      });
    };
    raf = requestAnimationFrame(loop);
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return; /* naam/chat/join typing mein game keys capture nahi */
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "tab"].includes(key) && screenRef.current === "play") e.preventDefault(); /* Tab = swap, focus bahar nahi jayega */
      if (down) { if (!suppressedKeysRef.current.has(key)) inputRef.current.keys.add(key); } /* death-held key ka auto-repeat ignore, release tak */
      else { inputRef.current.keys.delete(key); suppressedKeysRef.current.delete(key); }
      { const ks = inputRef.current.keys; setKeySteer((ks.has("a") || ks.has("arrowleft") ? -1 : 0) + (ks.has("d") || ks.has("arrowright") ? 1 : 0)); }
      if (down && key === "escape" && screenRef.current === "play" && roleRef.current === "offline") { resetInput(); setPaused((p) => !p); } /* pause button jaisa hi: held steer/gas resume par stuck nahi; no pausing online */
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
        const sc = sceneRef.current; if (sc) { sc.camHeading = angle; sc.camPos.set(x - Math.cos(angle) * CAMERA_CLOSE.spawnDist, k.y + 172, z - Math.sin(angle) * CAMERA_CLOSE.spawnDist); }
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
      disposed = true; clearTimeout(initTimer);
      window.removeEventListener("resize", checkPortrait);
      window.removeEventListener("orientationchange", checkPortrait);
      window.removeEventListener("pointerdown", firstTap);
      window.removeEventListener("blur", onBlurReset);
      window.removeEventListener("pointerup", onPtrRelease);
      window.removeEventListener("pointercancel", onPtrRelease);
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
    let lastTick = performance.now();
    const iv = setInterval(() => {
      const tickNow = performance.now();
      const tickDt = Math.min(120, Math.max(0, (tickNow - lastTick) / 1000));
      lastTick = tickNow;
      let warn = "";
      if (roleRef.current !== "offline" && codeRef.current) {
        const now = performance.now();
        const rec = recoveryRef.current;
        if (pingRef.current && now - lastPongAtRef.current > 6000) { pingRef.current = 0; pingEmaRef.current = 0; setPing(0); }
        /* recovery, not just warnings: a lost reconnect timer is re-armed */
        if (!mqttOpenRef.current && wasConnectedRef.current && !connectInFlightRef.current && !reconnectRef.current.timer) scheduleReconnect();
        if (!mqttOpenRef.current) warn = reconnectRef.current.tries >= 3 && roleRef.current === "guest" ? "Still connecting… searching servers for your room (same code)" : reconnectRef.current.tries > 0 ? "Connection lost — reconnecting…" : "Connecting…";
        else if (roleRef.current === "host" && screenRef.current === "room" && now - rec.lastLobby > 4000) {
          rec.lastLobby = now; /* heartbeat: guests can tell a silent host from a quiet lobby */
          publish({ type: "lobby", from: myIdRef.current, members: membersRef.current, duration: matchLengthRef.current, map: mapRef.current });
        } else if (roleRef.current === "host" && startedRef.current && simRef.current && (screenRef.current === "play" || screenRef.current === "over")) {
          /* Background tab: rAF ruk jata hai, physics freeze hoti hai par match
             ki ghadi wall-clock se chalti rahegi — warna host wapas aane par
             timer asal beete waqt se peeche reh jata tha (drift) aur guests
             ka timer bhi atka rehta tha. Sirf clock aage badhta hai, karts
             freeze rehte hain (host AFK hai, bot takeover apna kaam karega). */
          const hsim = simRef.current;
          if (document.hidden && screenRef.current === "play" && (hsim.phase === "race" || hsim.phase === "count")) {
            if (hsim.phase === "count") {
              hsim.countT -= tickDt;
              if (hsim.countT <= 0) { hsim.countT = 0; hsim.phase = "race"; }
            } else {
              hsim.elapsed += tickDt; hsim.timeLeft -= tickDt;
              if (hsim.timeLeft <= 0) {
                hsim.timeLeft = 0; hsim.phase = "over";
                broadcastState(); publishOver(); finishRace(simView(hsim));
              }
            }
          }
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
                publishJoin();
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
              publishJoin();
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
    const onHide = () => { if (roleRef.current !== "offline" && codeRef.current) publish({ type: "leave", from: myIdRef.current, id: myIdRef.current }); };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pagehide", onHide); }; /* pehle doosra remove unreachable tha — listener leak */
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
    return () => { if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current); };
  }, []); /* banner lifetime queue timer sambhalta hai (showBanner) */
  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(""), 6000); /* status pill purana na latke */
    return () => clearTimeout(t);
  }, [status]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2100);
    return () => clearTimeout(t);
  }, [toast]);

  const saveProfile = (next: typeof profile) => persistProfile(next);
  const signInLocal = (provider: string, displayName?: string, email?: string) => {
    const clean = (displayName || name || "Player").trim().slice(0, 18) || "Player"; /* 18 = name field max, lamba edit naam katke overwrite na ho */
    const ac = { provider, name: clean, ...(email ? { email } : {}) };
    setAccount(ac); setName(clean); setShowAuth(false); setAuthError("");
    try {
      localStorage.setItem("playridge:kart-account", JSON.stringify({ ...ac, coins: profileRef.current.coins, gems: profileRef.current.gems, xp: profileRef.current.xp, savedAt: Date.now(), _srv: profileTokenRef.current || undefined }));
      localStorage.setItem("playridge:kart-name", clean);
    } catch {}
    persistProfile(profileRef.current);
    setStatus(`Local profile saved on this device · ${profileRef.current.coins} coins`);
    setToast({ text: `Welcome ${clean}! Local profile saved on this device`, color: "#A3E635", key: Date.now() });
    audio().ensure(); audio().pickup();
  };
  const signOutLocal = () => {
    try {
      const raw = localStorage.getItem("playridge:kart-account");
      const prev = raw ? JSON.parse(raw) : {};
      localStorage.setItem("playridge:kart-account-backup", JSON.stringify({ ...prev, coins: profileRef.current.coins, gems: profileRef.current.gems, xp: profileRef.current.xp, savedAt: Date.now(), _srv: profileTokenRef.current || undefined }));
      localStorage.removeItem("playridge:kart-account");
    } catch {}
    persistProfile(profileRef.current);
    setAccount(null); setStatus("Local profile removed · coins saved on this device"); audio().click();
  };
  const submitEmailAuth = () => {
    const email = authEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthError("Enter a valid email address"); return; }
    const fromEmail = email.split("@")[0].replace(/[^a-zA-Z0-9 ]/g, " ").trim();
    signInLocal("Local", authName.trim() || (name !== "Player" ? name : fromEmail) || "Player", email);
  };
  const level = levelFromXp(profile.xp);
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
  const timerSec = Math.max(0, Math.ceil(hud.time)); const timerText = `${Math.floor(timerSec / 60)}:${String(timerSec % 60).padStart(2, "0")}`; /* 180 SEC nahi, 3:00 */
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
  const levelBadgeStyle = (lv: number | string): React.CSSProperties => { const n = typeof lv === "number" ? lv : 0;
    return n >= 15 ? { background: "linear-gradient(180deg,#F0ABFC,#A855F7)", color: "#2E1065" }
      : n >= 10 ? { background: "linear-gradient(180deg,#7DD3FC,#0284C7)", color: "#082F49" }
      : n >= 5 ? { background: "linear-gradient(180deg,#86EFAC,#16A34A)", color: "#052E16" }
      : { background: "linear-gradient(180deg,#FFD23F,#FF8A00)", color: "#431407" }; }; /* level rang tier se */
  const letterInk = (c: string) => { const m = /^#([0-9a-f]{6})$/i.exec(c || ""); if (!m) return "#fff"; const n = parseInt(m[1], 16); const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return lum > 0.62 ? "#0B2A5B" : "#fff"; };
  const crownRow = board[0] && board[0].kills >= 1 && (!board[1] || board[0].kills > board[1].kills || (board[0].kills === board[1].kills && board[0].dmg > board[1].dmg)) ? board[0] : null; /* KO tie -> damage decides, same as crownIdx */

  return (
    <main className={`ks-root ks-scr-${screen}${screen === "play" ? " ks-playing" : ""}${screen === "play" && hud.count > 0 ? " ks-counting" : ""}${lowTier ? " ks-lowtier" : ""}`} style={{ "--ks-ctl": controlSize / 100 } as React.CSSProperties}>
      <div ref={containerRef} className="ks-canvas" />
      <div className={`ks-vignette ${hud.tadga && screen === "play" ? "ks-tadga-vig" : ""}`} />
      {screen === "play" && hud.alive && hud.hp <= 30 && (
        <div className="ks-lowhp" aria-hidden="true" style={{ "--ks-lowhp": 0.3 + ((30 - hud.hp) / 30) * 0.45 } as React.CSSProperties} />
      )}

      {/* top bar — reference HUD: blue/white pills */}
      {screen === "play" ? (
        <div className="ks-hud-top">
          <div className="ks-hud-left">
            <div className={`ks-pos-pill${myRank === 1 ? " ks-pos-first" : ""}`}><span className="ks-pos-icon"><Star size={11} fill="#1D7FE0" color="#1D7FE0" /><span className="ks-podium-person"/></span>{myRank > 0 ? `${myRank}${myRank === 1 ? "st" : myRank === 2 ? "nd" : myRank === 3 ? "rd" : "th"}` : "–"}<span>/ {board.length || TOTAL}</span></div>
            <div className="ks-board">
              {board.slice(0, TOTAL).map((b, i) => (
                <div key={b.idx} className={`ks-board-row ${b.idx === myIdxRef.current ? "ks-board-me" : ""} ${!b.alive ? "ks-board-dead" : ""}`}>
                  <i className="ks-board-dot" style={{ background: b.color }} />
                  <span className="ks-board-name">{b.name}</span>{b.idx === myIdxRef.current && <span className="ks-you-tag">YOU</span>}{crownRow?.idx === b.idx && <span className="ks-board-crown" title="Crown leader — KO them for bounty coins"><Crown size={14} color="#B97E00" fill="#FDE047" aria-label="Crown leader — KO them for bounty coins" /></span>}
                  <b>{b.kills}</b>
                </div>
              ))}
            </div>
            <div className="ks-minimap" aria-hidden="true">
              {hud.mini.filter((m) => m.alive).map((m, i) => (
                <i key={i} className={m.me ? "ks-mini-me" : ""} style={{ left: `${((m.x + HALF) / WORLD) * 100}%`, top: `${((m.z + HALF) / WORLD) * 100}%`, background: m.color }} />
              ))}
            </div>
            <div className="ks-speed"><Gauge size={15} /><b>{hud.speed}</b><small>km/h</small></div>
          </div>
          <div className="ks-hud-centre">
            {(hud.shield || hud.boost || hud.magnet) && (
              <div className="ks-status-chip" aria-label={[hud.shield && "Shield", hud.boost && "Boost", hud.magnet && "Magnet"].filter(Boolean).join(", ")}>
                {hud.shield && <><Shield size={14} color="#FDE047" /><small>SHIELD</small></>}
                {hud.boost && <><Zap size={14} color="#A3E635" /><small>BOOST</small></>}
                {hud.magnet && <><Magnet size={14} color="#C084FC" /><small>MAGNET</small></>}
              </div>
            )}
            <div className={`ks-timer ${hud.time <= 30 ? "ks-timer-low" : ""}`}>
              <span className="ks-clock"><Timer size={22} /></span><b>{timerText}</b>{hud.time <= 30 && hud.count <= 0 && <small>FINAL</small>}
              {hud.tadga && <span className="ks-tadga-tag">2x DAMAGE</span>}
            </div>
            {crownRow && (
              <div className="ks-crown-chip" style={{ display: "flex", alignItems: "center", gap: 5, background: "rgba(255,243,196,.96)", border: "2.5px solid #17365D", color: "#17365D", borderRadius: 999, padding: "2px 11px", fontSize: 11.5, fontWeight: 900, boxShadow: "0 3px 0 rgba(23,54,93,.8)", whiteSpace: "nowrap" }}>
                <Crown size={14} color="#B97E00" fill="#FDE047" />
                {crownRow.idx === myIdxRef.current ? `YOU LEAD — rivals hunt you · bounty +${bountyFor(crownRow.kills)}` : `LEADER ${crownRow.name} — KO them +${bountyFor(crownRow.kills)} coins`}
              </div>
            )}
          </div>
          <div className="ks-hud-right"><div className="ks-hud-icons">
            <button className="ks-sqbtn" aria-label={muted ? "Music on" : "Music off"} onClick={toggleMute}>{muted ? <VolumeX size={18} /> : <Volume2 size={18} />}</button><button className="ks-sqbtn" aria-label="Pause" onClick={() => { audio().click(); if (role === "offline") { resetInput(); setPaused(true); } else setToast({ text: "Online match can't be paused", color: "#FDE047", key: Date.now() }); }}><Settings size={18} /></button><button className="ks-sqbtn" aria-label="Leave match" onClick={() => { audio().click(); leaveToMenu(); }}><LogOut size={18} /></button>
          </div><div className="ks-fps"><span>{fps} FPS</span>{role !== "offline" && <span style={{color: pingQuality(ping).color}}>PING {ping ? `${ping}ms ${pingQuality(ping).label}` : "…"}{ping>180?" LAG":""}</span>}</div></div>
        </div>
      ) : screen === "menu" ? null : (
        <div className="ks-topbar">
          <div className="ks-top-left">
            <Link href="/" className="ks-iconbtn" aria-label="PlayRidge home" onClick={exitToPlayRidge}><Home size={20} /></Link>
            <button className="ks-iconbtn" aria-label={muted ? "Unmute" : "Mute"} onClick={toggleMute}>
              {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
          </div>
        </div>
      )}

      {screen === "play" && role !== "offline" && netWarn && (
        <div role="status" className="ks-netwarn" style={{ position: "absolute", top: "calc(252px + env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", zIndex: 40, pointerEvents: "none", background: "rgba(127,29,29,.94)", border: "2.5px solid #FCA5A5", color: "#fff", borderRadius: 999, padding: "6px 16px", fontSize: 13, fontWeight: 900, boxShadow: "0 4px 0 rgba(0,0,0,.45)", whiteSpace: "normal", textAlign: "center", maxWidth: "min(92vw,560px)" }}>{netWarn}</div>
      )}
      {status && screen !== "room" && (
        <div role="status" style={{ position: "absolute", top: netWarn ? "calc(296px + env(safe-area-inset-top))" : "calc(252px + env(safe-area-inset-top))", left: "50%", transform: "translateX(-50%)", zIndex: 40, pointerEvents: "none", background: "rgba(11,42,91,.94)", border: "2.5px solid #7DD3FC", color: "#fff", borderRadius: 999, padding: "6px 16px", fontSize: 13, fontWeight: 900, boxShadow: "0 4px 0 rgba(0,0,0,.45)", textAlign: "center", whiteSpace: "normal", maxWidth: "min(92vw,560px)" }}>{status}</div>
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
      {banner && (screen === "play" || screen === "over") && (
        <div key={banner.key} className={`ks-banner${netWarn && role !== "offline" ? " ks-banner-netwarn" : ""}`} style={{ color: banner.color }}>{banner.text}</div>
      )}
      {toast && (
        <div key={toast.key} className="ks-toast" style={{ borderColor: toast.color, color: toast.color }}>{toast.text}</div>
      )}
      {screen === "play" && hud.count > 0 && (
        <div className="ks-count" aria-label={`Starting in ${Math.ceil(hud.count)}`}>
          {Math.ceil(hud.count)}
          <span className="ks-count-name"><span><i style={{ background: uiColorOf(skin) }} />GET READY, {(name || "Player").slice(0, 12)}</span><small>{CHARACTERS[skin].name} · {MAPS[mapTheme].name}</small></span>
        </div>
      )}
      {screen === "play" && !paused && hud.count <= 0 && giftArrow && (
        <div className="ks-gift-arrow" aria-hidden="true" style={{
          left: `${Math.min(74, Math.max(26, 50 + Math.sin(giftArrow.rel / 57.3) * 32))}%`,
          top: `${Math.min(52, Math.max(25, 50 - Math.cos(giftArrow.rel / 57.3) * 27))}%`, /* arrow button zone (neeche/kinare) me nahi ghusta — peeche overlap band */
        }}>
          <ArrowBigUp size={30} fill="currentColor" style={{ transform: `rotate(${giftArrow.rel}deg)` }} />
          <span style={giftArrow.low || giftArrow.heal ? undefined : { opacity: 0.62 }}>{giftArrow.heal ? <Heart size={14} /> : <Gift size={14} />} {giftArrow.heal ? "HEAL +" : "? GIFT"} {giftArrow.dist}m{giftArrow.dir}</span>
        </div>
      )}
      {screen === "play" && hitMark && (hitMark.rel === null
        ? <div key={hitMark.key} className="ks-hitmark" aria-hidden="true"><i /><i /></div>
        : <div key={hitMark.key} className="ks-hitdir" aria-hidden="true" style={{ transform: `translate(-50%,-50%) rotate(${hitMark.rel}deg)` }}><i /></div>)}
      {screen === "play" && hitInfo && !hitInfo.blocked && <div key={"hf" + hitInfo.key} aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 23, pointerEvents: "none", background: "radial-gradient(ellipse at center,transparent 42%,rgba(255,30,60,.5) 100%)", boxShadow: "inset 0 0 90px rgba(255,30,60,.65)", animation: "ks-hitmark-fade .45s ease-out forwards" }} />}
      {screen === "play" && hitInfo && (
        <div key={"hb" + hitInfo.key} aria-hidden="true" style={{ position: "absolute", left: "50%", top: "63%", transform: "translateX(-50%)", zIndex: 24, pointerEvents: "none", background: "rgba(11,16,38,.82)", border: `2px solid ${hitInfo.color}`, borderRadius: 999, padding: "4px 16px", color: "#fff", fontWeight: 900, fontSize: 15, whiteSpace: "nowrap", textShadow: "0 2px 0 rgba(10,25,70,.85)", animation: "ks-hitmark-fade 1.6s ease-out forwards" }}>
          {hitInfo.blocked ? <>SHIELD BLOCKED <b style={{ color: "#7DD3FC" }}>-{hitInfo.amt}</b> · </> : <><b style={{ color: "#FF5A6E" }}>-{hitInfo.amt} HP</b> · </>}<span style={{ color: hitInfo.color }}>{hitInfo.name}</span>
        </div>
      )}
      {screen === "play" && healInfo && (
        <div key={"hl" + healInfo.key} aria-hidden="true" style={{ position: "absolute", left: "50%", top: "69%", transform: "translateX(-50%)", zIndex: 24, pointerEvents: "none", background: "rgba(6,40,22,.85)", border: "2px solid #4ADE80", borderRadius: 999, padding: "4px 16px", color: "#4ADE80", fontWeight: 900, fontSize: 16, whiteSpace: "nowrap", textShadow: "0 2px 0 rgba(4,40,20,.9)", animation: "ks-hitmark-fade 1.6s ease-out forwards" }}>+{healInfo.amt} HP</div>
      )}
      {screen === "play" && !paused && coach >= 0 && (
        <div className="ks-coach" role="status">
          {coach === 0 ? <><b>1/3 STEER</b><span>Kart auto-drives — {coarsePointer ? <>tap <ChevronLeft size={15} /><ChevronRight size={15} /> to steer, TURBO = extra speed</> : "press A / D to steer, W = turbo"}</span></>
            : coach === 1 ? <><b>2/3 GET A GIFT</b><span>Follow the gift arrow through a ? box (random loot) or red + box (heal). Gift Lv rises over time — higher Lv = more ammo, better loot</span></>
            : <><b>3/3 FIRE!</b><span>{coarsePointer ? "Tap the weapon button" : "Press Space to fire"}</span></>}
        </div>
      )}
      {screen === "play" && !hud.alive && (
        <div className="ks-respawn">SMASHED!{killer && <span className="ks-killer">by <b style={{ color: killer.color }}>{killer.name}</b></span>}<span>Respawning in {hud.respawn}…</span></div>
      )}


      {/* touch controls — left/right steering + one big weapon button */}
      {screen === "play" && !paused && (
        <>
          <button className={`ks-steer-btn ks-steer-l ${coach === 0 ? "ks-coach-pulse" : ""}${keySteer < 0 ? " ks-pressed" : ""}`} aria-label="Steer left" {...steerBtn(-1)}><ChevronLeft strokeWidth={4.5} /></button>
          <button className={`ks-steer-btn ks-steer-r ${coach === 0 ? "ks-coach-pulse" : ""}${keySteer > 0 ? " ks-pressed" : ""}`} aria-label="Steer right" {...steerBtn(1)}><ChevronRight strokeWidth={4.5} /></button>
          <button className="ks-pedal ks-pedal-l" aria-label="Brake reverse" {...brakeBtn}><b>BRAKE</b></button>
          <button className="ks-pedal ks-pedal-r" aria-label="Turbo boost — kart auto-accelerates on its own" {...gasBtn}><b>TURBO</b><small>AUTO-DRIVE ON</small></button>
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
            {hud.weapon !== "none" && (() => { const max = MAX_AMMO[hud.weapon], slots = 5, filled = Math.min(5, Math.max(hud.ammo > 0 ? 1 : 0, Math.ceil((hud.ammo / max) * slots))); /* 68: 5 dot = ammo %, har dot 20% */ return (
              <span className="ks-ammo-pips" aria-hidden="true">{Array.from({ length: slots }).map((_, i) => <i key={i} className={i < filled ? "on" : ""} />)}</span>); })()}
            <span className="ks-weapon-range" aria-hidden="true">{hud.weapon === "none" ? "GIFT" : "FIRE"}</span>
            {/* weapon count sirf neeche naam ke saath ek jagah — pehle button par bhi tha (do jagah) */}
          </button>
          <span className="ks-weapon-name" aria-hidden="true">{hud.weapon === "none" ? "GIFT BOX" : `${weaponLabel} x${hud.ammo}/${MAX_AMMO[hud.weapon]}`}</span>
          {hud.reserve !== "none" && (
            <button type="button" className="ks-reserve-btn" aria-label={`Reserve ${PICK_LABEL[hud.reserve as PickupKind]}, ${hud.reserveAmmo} ammo — ${coarsePointer ? "tap to swap" : "tap or press Q to swap"}`} {...holdBtn("swap")}>
              {hud.reserve === "rocket" ? <Rocket size={22} /> : hud.reserve === "mine" ? <Bomb size={22} /> : hud.reserve === "mg" ? <Zap size={22} /> : <Waves size={22} />}
              <span><b>RESERVE</b><small>x{hud.reserveAmmo} · SWAP</small></span>
            </button>
          )}
          </div>
          <div className="ks-kbd-hint" aria-hidden="true">Auto-drive on · <b>A D</b> steer · <b>W</b> turbo · <b>S</b> brake · <b>Space</b> fire · <b>Shift</b> drift · <b>J</b> jump · <b>Q</b> swap · <b>H</b> horn</div>
        </>
      )}

      {/* menu — v10 user screenshot layout, own name/artwork */}
      {screen === "menu" && !showGarage && (
        <KartHome name={name} setName={(v) => { setName(v); try { localStorage.setItem("playridge:kart-name", v); const raw = localStorage.getItem("playridge:kart-account"); if (raw) { const ac = JSON.parse(raw); ac.name = v; localStorage.setItem("playridge:kart-account", JSON.stringify(ac)); } } catch {} }} /* edit karte hi persist — pehle sirf race start par save hota tha */ coins={profile.coins} gems={profile.gems} driverLabel={`${CHARACTERS[skin].name} · ${CHARACTERS[skin].kart}`} driverColor={uiColorOf(skin)} kartPaint={CHARACTERS[skin].paint} kartAccent={CHARACTERS[skin].accent} level={level} levelXp={levelXp} levelNeed={levelNeed}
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
            <p className="ks-auth-note">Enter the 6-character room code your friend shared (it starts with 1, 2 or 3). Online: first to {WIN_KILLS} KOs or most KOs when the timer ends.</p>
            <label className="ks-auth-field"><span>Room code</span>
              <input value={joinCode} maxLength={8} placeholder="1ABC23" aria-label="Room code" autoCapitalize="characters" autoCorrect="off"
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
                <span className="ks-rf-chip ks-rf-mode"><small>MAP{role !== "host" ? " · HOST PICKS" : ""}</small>
                  <span className="ks-rf-seg" role="group" aria-label="Map">
                    {(["snow", "desert", "candy"] as MapId[]).map((m) => (
                      <button key={m} type="button" disabled={role !== "host"} aria-pressed={mapTheme === m}
                        className={mapTheme === m ? "ks-rf-seg-on" : ""}
                        onClick={() => { setMapTheme(m); mapRef.current = m; sceneRef.current?.setMap(m); try { localStorage.setItem("playridge:kart-map", m); } catch {} audio().ensure(); audio().click(); publish({ type: "mode", from: myIdRef.current, duration: matchLengthRef.current, map: m }); }}>
                        {m === "snow" ? "Snow" : m === "desert" ? "Desert" : "Candy"}
                      </button>
                    ))}
                  </span>
                </span>
                <span className="ks-rf-chip ks-rf-mode"><small>MODE · FIRST TO {WIN_KILLS} KOs OR TIMER ENDS</small>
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
                <div className="ks-room29-sec"><span><Users size={18} /> RACERS <b>{TOTAL}/{TOTAL}</b></span><span className="ks-rf-botnote">{members.length} human{members.length === 1 ? "" : "s"} · {TOTAL - members.length} {diff} bot{TOTAL - members.length === 1 ? "" : "s"} fill empty slots</span></div>
                <div className="ks-room29-slots ks-rf-slots">
                  {Array.from({ length: TOTAL }).map((_, i) => {
                    const m = members[i];
                    if (m) return (
                      <div key={m.id} className={`ks-room29-slot ${m.id === myIdRef.current ? "ks-room29-you" : ""}`}>
                        <span className="ks-room29-avatar" style={{ background: uiColorOf(m.char ?? i % TOTAL) }}>{m.name.slice(0, 1).toUpperCase()}</span>
                        <span className="ks-room29-pname"><b>{m.name}</b><small>{CHARACTERS[m.char ?? i % TOTAL].name} · {CHARACTERS[m.char ?? i % TOTAL].kart}{` · LEVEL ${m.id === myIdRef.current ? level : m.level ?? "—"}`}</small></span>
                        <span className="ks-room29-ready">{i === 0 ? "HOST" : m.id === myIdRef.current ? "YOU" : "READY"}</span>
                      </div>
                    );
                    const takenChars = new Set(members.map((x) => x.char));
                    const botChar = CHARACTERS.map((_, ci) => ci).filter((ci) => !takenChars.has(ci))[i - members.length] ?? i % TOTAL;
                    return (
                      <div key={`bot-${i}`} className="ks-room29-slot ks-room29-empty">
                        <span className="ks-room29-avatar ks-room29-botav" style={{ background: uiColorOf(botChar) }}><Bot size={17} /></span>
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
                        style={{ background: uiColorOf(ci), color: ci === 1 || ci === 4 ? "#fff" : "#17365D", opacity: takenBy && !mine ? 0.45 : 1 }}>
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
                <button className="ks-room29-start ks-rf-start" onClick={hostStart} aria-disabled={!connected} style={!connected ? { opacity: 0.75 } : undefined}>
                  <Play size={23} fill="currentColor" /> {connected ? "START GAME" : "RECONNECTING… TAP TO RETRY"}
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
                <div className="ks-g27-name ks-char-plate" style={{ borderColor: uiColorOf(previewSkin) }}>
                  {(() => { const Icon = CHAR_ICONS[previewSkin]; return <Icon size={19} color={uiColorOf(previewSkin)} />; })()}
                  <b>{CHARACTERS[previewSkin].name}</b><span style={{ color: uiColorOf(previewSkin) }}>{CHARACTERS[previewSkin].kart}</span>
                </div>
                <div className="ks-g27-choose">{garageTab === "Wheels" ? "WHEELS ARE COSMETIC ONLY — NO SPEED CHANGE" : garageTab === "Weapons" ? "WEAPONS COME FROM GIFT BOXES IN THE RACE" : `CHOOSE YOUR RACER · ${previewSkin + 1} / ${TOTAL} · SAME SPEED FOR ALL`}</div>
              </div>
              <button className="ks-g27-arrow" aria-label="Next kart" onClick={() => { setPreviewSkin((previewSkin + 1) % SKINS.length); audio().click(); }}><ChevronRight size={30} strokeWidth={3.5} /></button>
            </div>
            <aside className="ks-g27-stats">
              {([["Speed", 80, "#22C55E", Gauge], ["Handling", 82, "#38BDF8", Disc3], ["Accel.", 78, "#FACC15", Zap], ["Boost", 75, "#C084FC", Rocket]] as const) /* saare racer asal mein same performance — skin-index formula fake stats the */.map(([label, val, col, Icon]) => (
                <div key={label} className="ks-g27-stat"><span className="ks-g28-statlabel"><Icon size={15} color={col} />{label}<b className="ks-g27-statval" style={{ color: col }}>{Math.min(96, val)}</b></span><div className="ks-g27-meter"><i style={{ width: `${Math.min(96, val)}%`, background: col }} /></div></div>
              ))}
            </aside>
          </div>
          <div className="ks-g27-bottom">
            <div className="ks-g27-cards">
              {(garageTab === "Wheels" ? WHEELS.map((w, i) => ({ key: w.name, img: "", color: w.color, ring: "#1F2937", name: w.name, label: `${w.name} wheels, cosmetic only, no speed or handling change`, info: "Cosmetic only", tag: "", owned: profile.wheels.includes(i), equipped: wheel === i, price: w.price, on: previewWheel === i, pick: () => setPreviewWheel(i) }))
                : garageTab === "Weapons" ? (["rocket", "mg", "mine", "dhol", "shield", "star"] as const).map((w) => ({ key: w, img: WEAPON_IMG[w], color: "", ring: "", name: ({ rocket: "Rocket", mg: "Blaster", mine: "Bomb", dhol: "Shockwave", shield: "Shield", star: "Star" } as Record<string,string>)[w], label: ({ rocket: "Rocket", mg: "Blaster", mine: "Bomb", dhol: "Shockwave", shield: "Shield", star: "Star" } as Record<string,string>)[w], info: ({ rocket: "25 DMG · 3 ammo/gift · max 6", mg: "5 DMG/shot · 18 ammo · max 36", mine: "30 DMG · 3 ammo/gift · max 6", dhol: "28 DMG ring · 2 ammo · max 4", shield: "Blocks 35 damage · 4-5 sec", star: "Gift-box power-up" } as Record<string,string>)[w], tag: "Gift loot only", owned: false, equipped: false, price: 0, on: false, pick: () => setToast({ text: `${({ rocket: "Rocket", mg: "Blaster", mine: "Bomb", dhol: "Shockwave", shield: "Shield", star: "Star" } as Record<string,string>)[w]} — loot it from a ? gift in the race`, color: "#FDE047", key: Date.now() }) }))
                : CHARACTERS.map((ch, i) => ({ key: ch.name, img: "", color: ch.paint, ring: ch.accent, name: ch.name, label: `${ch.name} · ${ch.kart}`, info: ch.kart, tag: "", owned: profile.skins.includes(i), equipped: skin === i, price: SKIN_PRICES[i], on: previewSkin === i, pick: () => setPreviewSkin(i) }))
              ).map((c) => (
                <button key={c.key} aria-label={c.label} onClick={() => { c.pick(); audio().click(); }} className={`ks-g27-card ${c.on ? "ks-g27-card-on" : ""}`}>
                  {c.img ? <img src={c.img} alt="" draggable={false} /> : <span className="ks-g27-wheel ks-char-disc" style={{ background: c.color, borderColor: c.ring, color: c.ring }}>{garageTab === "Karts" ? (() => { const Icon = CHAR_ICONS[CHARACTERS.findIndex((ch) => ch.name === c.key)]; return Icon ? <Icon size={19} /> : null; })() : null}</span>}
                  <span className="ks-g27-cardname">{c.name}</span>
                  <span className="ks-g27-info">{c.info}</span>
                  <span className="ks-g27-price">{c.tag ? c.tag : c.equipped ? <><Check size={12} strokeWidth={3.5} /> Equipped</> : c.owned ? <><Check size={12} strokeWidth={3.5} /> Owned</> : <><Lock size={10} /> <Coins size={11} color="#F5B921" /> {c.price}</>}</span>
                </button>
              ))}
            </div>
            {(() => {
              const skinOwned = profile.skins.includes(previewSkin);
              const wheelOwned = profile.wheels.includes(previewWheel);
              const weaponsTab = garageTab === "Weapons"; /* weapons gift-loot hain — yahan BUY dabane se skin+wheel bundle charge ho jata tha */
              const cost = weaponsTab ? 0 : (skinOwned ? 0 : SKIN_PRICES[previewSkin]) + (wheelOwned ? 0 : WHEELS[previewWheel].price);
              const afford = profile.coins >= cost;
              const alreadyEquipped = !weaponsTab && cost === 0 && skin === previewSkin && wheel === previewWheel;
              return (
                <button className={`ks-g27-select ${weaponsTab ? "ks-g27-select-loot" : ""}`} disabled={weaponsTab || !afford || alreadyEquipped}
                  onClick={() => {
                    if (cost > 0) saveProfile({ ...profile, coins: profile.coins - cost,
                      skins: skinOwned ? profile.skins : [...profile.skins, previewSkin],
                      wheels: wheelOwned ? profile.wheels : [...profile.wheels, previewWheel] });
                    setSkin(previewSkin); setWheel(previewWheel);
                    try { localStorage.setItem("playridge:kart-skin", String(previewSkin)); localStorage.setItem("playridge:kart-wheel", String(previewWheel)); } catch {}
                    audio().ensure(); audio().pickup(); setShowGarage(false);
                  }}>
                  {weaponsTab ? "GIFT LOOT ONLY — NOT FOR SALE" : alreadyEquipped ? "EQUIPPED" : cost > 0 ? (afford ? `BUY · ${cost} COINS` : `NEED ${cost - profile.coins} MORE COINS`) : "SELECT"}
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
              <div className="ks-settings29-row">
                <span className="ks-settings29-ico"><CircleHelp size={21} /></span>
                <span className="ks-settings29-label"><b>TUTORIAL</b><small>Steer, gift, fire — next race</small></span>
                <button className="ks-diff" onClick={() => { try { localStorage.removeItem("playridge:kart-coached"); } catch {} coachRef.current = { step: -2, since: 0, ammo: 0, steered: false, fired: false }; setToast({ text: "Tutorial will replay in your next race", color: GOLD, key: Date.now() }); audio().click(); }}>REPLAY</button>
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
                    <div key={r.idx} className={`ks-result29-pod ${i === 1 ? "ks-result29-first" : i === 0 ? "ks-result29-second" : "ks-result29-third"}${r.idx === myIdxRef.current ? " ks-result29-pod-me" : ""}`} style={{ borderTop: `6px solid ${r.color}` }}>
                      <span className="ks-podium-kart" role="img" aria-label={`${r.name} kart`}>
                        <svg viewBox="0 0 120 72" aria-hidden="true">
                          <circle cx="63" cy="20" r="13" fill={r.color} />
                          <path d="M53 17 C58 11 69 11 74 17 C71 23 65 26 59 24 C55 23 52 20 53 17 Z" fill="#141B33" />
                          <path d="M14 52 C14 42 24 38 38 37 L54 36 C60 30 72 29 82 32 L98 36 C108 38 112 43 112 49 C112 54 106 56 96 56 L28 56 C19 56 14 55 14 52 Z" fill={r.color} />
                          <path d="M14 49 L112 49 L112 53 L14 53 Z" fill="#ffffff" opacity=".35" />
                          <path d="M20 30 L44 26 L46 33 L23 36 Z" fill={r.color} />
                          <circle cx="34" cy="57" r="11" fill="#11182E" /><circle cx="34" cy="57" r="4.5" fill="#E8EEF9" />
                          <circle cx="92" cy="57" r="11" fill="#11182E" /><circle cx="92" cy="57" r="4.5" fill="#E8EEF9" />
                        </svg>
                        <i className="ks-result29-rankbadge">{i === 1 ? <Crown size={11} /> : i === 0 ? 2 : 3}</i>
                      </span>
                      <b>{r.name}<em className="ks-level-badge" style={levelBadgeStyle(r.idx === myIdxRef.current ? level : r.level ?? (role === "offline" ? 3 + ((r.idx * 7) % 12) : "—"))}>LV {r.idx === myIdxRef.current ? level : r.level ?? (role === "offline" ? 3 + ((r.idx * 7) % 12) : "—")}</em></b>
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
                <div className="ks-result-head" aria-hidden="true"><span>#</span><span /><span>PLAYER</span><span>KO</span><span>DMG</span><span>DEATHS</span></div>
                <div className="ks-results ks-result29-list">
                  {results.map((r, i) => (
                    <div key={r.idx} className={`ks-result-row ${r.idx === myIdxRef.current ? "ks-board-me" : ""}`}>
                      <span className="ks-result-rank">{i === 0 ? <Crown size={15} color={GOLD} /> : i + 1}</span>
                      <span className="ks-result-letter" style={{ background: r.color, color: letterInk(r.color) }}>{r.name.slice(0, 1).toUpperCase()}</span>
                      <span className="ks-result-name">{r.name}<em className="ks-level-badge" style={levelBadgeStyle(r.idx === myIdxRef.current ? level : r.level ?? (role === "offline" ? 3 + ((r.idx * 7) % 12) : "—"))}>LV {r.idx === myIdxRef.current ? level : r.level ?? (role === "offline" ? 3 + ((r.idx * 7) % 12) : "—")}</em></span>
                      <span className="ks-result-ko">{r.kills} KO</span>
                      <span className="ks-result-dmg">{r.dmg} DMG</span>
                      <span className="ks-result-deaths">{r.deaths} deaths</span>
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
              <button className={`ks-result29-menu ${confirmMenu ? "ks-result29-menu-confirm" : ""}`} aria-label={confirmMenu ? "Tap again to leave to menu" : "Menu"}
                onClick={() => { if (!confirmMenu) { setConfirmMenu(true); setTimeout(() => setConfirmMenu(false), 3000); return; } setConfirmMenu(false); leaveToMenu(); }}>
                <Home size={16} /> {confirmMenu ? "TAP AGAIN TO EXIT" : "MENU"}
              </button>
            </div>
          </div>
        </div>
      )}

      {booting && (
        <div className="ks-bootload" aria-label="Loading">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/art/kart-smash.webp" alt="" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 38%" }} />
          <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,rgba(4,18,46,.55) 0%,rgba(4,18,46,.05) 40%,rgba(4,18,46,.88) 100%)" }} />
          <style>{".ks-bootload-bar span{animation:ksloadmatch .9s ease-out forwards!important}@keyframes ksloadmatch{0%{width:4%}55%{width:62%}100%{width:100%}}.ks-load-pct2::after{content:'4%';animation:ksloadpct2 .9s steps(1,end) forwards}@keyframes ksloadpct2{0%{content:'4%'}30%{content:'38%'}55%{content:'62%'}80%{content:'84%'}100%{content:'100%'}}"}</style>
          <div className="ks-bootload-left">
            <svg className="ks-bootload-tyre" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="47" fill="#0B1220"/><circle cx="50" cy="50" r="38" fill="#1E293B"/><circle cx="50" cy="50" r="24" fill="#334155"/><circle cx="50" cy="50" r="13" fill="#E2E8F0"/><circle cx="50" cy="50" r="6" fill="#F8FAFC"/></svg>
            <span><span className="ks-bootload-eyebrow">KART SMASH RIDGE</span><span className="ks-bootload-text">Loading the arena… <span className="ks-load-pct2" aria-hidden="true" style={{ color: "#FDE047" }} /></span><span className="ks-bootload-bar"><span /></span><span className="ks-bootload-map">{role === "host" ? "ONLINE ROOM" : "SOLO VS BOTS"} · {MAPS[mapTheme].name} · {matchLength === 90 ? "90 sec" : "3 min"} · first to {WIN_KILLS} KOs</span><span className="ks-bootload-racers">{CHARACTERS.map((c, ci) => <span key={c.name} className="ks-bootload-racer"><i style={{ background: uiColorOf(ci) }} />{ci === skin ? (name || "Player").slice(0, 12) : c.name}</span>)}</span><span className="ks-bootload-tip">Tip: Grab a mystery gift box — it may hold a weapon, shield, boost or repair.</span></span>
          </div>
          <div className="ks-bootload-brand"><svg width="72" height="28" viewBox="0 0 86 34" aria-hidden="true"><path d="M4 30 L26 8 L38 20 L50 4 L82 30" fill="none" stroke="#fff" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round"/></svg><div>PlayRidge</div></div>
        </div>
      )}

      <style>{KART_INLINE_CSS}</style>
    </main>
  );
}

