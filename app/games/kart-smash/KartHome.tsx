"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pencil, Volume2, VolumeX, Coins, Gem, LogOut, Snowflake, Sun, Candy, Check, Wrench, Users, UserPlus, Star } from "lucide-react";
import Link from "next/link";
import "./kart-home.css";

export type KartHomeProps = {
  name: string;
  setName: (name: string) => void;
  coins: number;
  gems: number;
  mapTheme: string;
  matchLength: 90 | 180;
  dailyLabel: string;
  onPlay: () => void;
  onToggleMatchLength: () => void;
  onDaily: () => void;
  onGarage: () => void;
  onCreate: () => void;
  onJoin: () => void;
  onMapChange: () => void;
  onSelectMap?: (m: string) => void;
  onGoogleSignIn: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
  onFirstTap?: () => void;
  onExit: () => void;
  driverLabel?: string;
  driverColor?: string;
  /* equipped kart ke asal rang — hero inhi se banta hai, static photo nahi */
  kartPaint?: string;
  kartAccent?: string;
  level?: number;
  levelXp?: number;
  levelNeed?: number;
};

/* Sunset Ridge home (Demo 3, Vikash confirmed 29 Dec 2026).
   One embedded CSS scene — no photo over photo. Every control is a real
   button: PLAY, length, daily, garage, create, join, snow/desert/candy,
   player name, Google, coins, diamond, sound. */
export default function KartHome(props: KartHomeProps) {
  const {
    name, setName, coins, gems, mapTheme, matchLength, dailyLabel,
    onPlay, onToggleMatchLength, onDaily, onGarage, onCreate, onJoin,
    onSelectMap, onGoogleSignIn, soundOn, onToggleSound, onFirstTap, onExit, driverLabel, driverColor,
    kartPaint = "#7C3AED", kartAccent = "#F5B921", level = 1, levelXp = 0, levelNeed = 100,
  } = props;
  const xpPct = levelNeed > 0 ? Math.min(100, Math.max(0, (levelXp / levelNeed) * 100)) : 0;

  const nameRef = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);
  useEffect(() => { if (editingName) nameRef.current?.focus(); }, [editingName]);

  return (
    <main className="kr-home" data-map={mapTheme} onPointerDown={() => onFirstTap?.()}>
      <div className="kr-scene" aria-hidden="true">
        <div className="kr-sun" />
        <svg className="kr-mountains kr-mountains-back" viewBox="0 0 1000 300" preserveAspectRatio="none">
          <polygon points="0,300 0,210 150,110 260,190 400,70 540,180 660,90 800,200 920,120 1000,190 1000,300" />
        </svg>
        <svg className="kr-mountains kr-mountains-front" viewBox="0 0 1000 300" preserveAspectRatio="none">
          <polygon points="0,300 0,250 190,150 340,250 520,140 700,260 850,170 1000,250 1000,300" />
        </svg>
      </div>

      <img className="kr-logo" src="/kart/logo.png" alt="Kart Smash Ridge — Play at the Top" />

      <Link href="/" data-kart-exit className="kr-pill kr-exit" aria-label="Exit to PlayRidge home" onClick={onExit}>
        <LogOut aria-hidden="true" /><span>EXIT</span>
      </Link>

      <div className="kr-economy">
        <button type="button" className="kr-pill kr-coins" aria-label={`${coins} coins — open garage`} onClick={onGarage}>
          <span className="kr-coin-icon"><Coins aria-hidden="true" /></span>
          <strong>{coins.toLocaleString()}</strong>
        </button>
        <button type="button" className="kr-pill kr-gems" aria-label={`${gems} diamonds — open garage`} onClick={onGarage}>
          <span className="kr-gem-icon"><Gem aria-hidden="true" /></span>
          <strong>{gems.toLocaleString()}</strong>
        </button>
        <button type="button" className="kr-pill kr-sound" aria-label={soundOn ? "Turn sound off" : "Turn sound on"} onClick={onToggleSound}>
          {soundOn ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
        </button>
      </div>

      <div className="kr-account">
        <div className={`kr-player ${editingName ? "is-editing" : ""}`}>
          <input
            ref={nameRef}
            aria-label="Player name"
            value={name}
            maxLength={18}
            readOnly={!editingName}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setEditingName(false)}
            onKeyDown={(e) => { if (e.key === "Enter") { setEditingName(false); nameRef.current?.blur(); } }}
          />
          <button type="button" className="kr-edit-name"
            aria-label={editingName ? "Finish editing player name" : "Edit player name"}
            onPointerDown={(e) => e.preventDefault()} /* input blur pehle editing band kar deta tha, phir click toggle use dobara khol deta tha — pencil loop */
            onClick={() => { if (editingName) nameRef.current?.blur(); setEditingName((v) => !v); }}>
            <Pencil aria-hidden="true" />
          </button>
        </div>
        <button type="button" className="kr-google" onClick={onGoogleSignIn}>
          <span className="kr-google-g" aria-hidden="true">G</span>
          <span>Sign in with Google</span>
        </button>
      </div>

      <div className="kr-level" role="img" aria-label={`Level ${level}, ${levelXp} of ${levelNeed} XP to next level`}>
        <span className="kr-level-badge"><Star aria-hidden="true" />LV {level}</span>
        <span className="kr-level-track"><i style={{ width: `${xpPct}%` }} /></span>
        <span className="kr-level-text">{levelXp}/{levelNeed} XP</span>
      </div>

      <section className="kr-left" aria-label="Main menu">
        <div className="kr-play-row">
          <button type="button" className="kr-play" onClick={onPlay}>PLAY</button>
          <button type="button" className="kr-length" aria-label="Toggle match length. First to 8 KOs wins, or most KOs when the timer ends" title="First to 8 KOs wins — or most KOs when the timer ends" onClick={onToggleMatchLength}>
            <span style={{ display: "block", lineHeight: 1.05 }}>{matchLength === 90 ? "90 sec" : "3 min"}</span>
            <small style={{ display: "block", lineHeight: 1.05, fontSize: "0.62em", opacity: 0.85 }}>or first to 8 KOs</small>
          </button>
        </div>
        <button type="button" className="kr-daily" onClick={onDaily}>
          {dailyLabel || "Daily Challenge"}
        </button>
        <div key={mapTheme} className="kr-map-preview" aria-live="polite">
          {mapTheme === "snow" ? <Snowflake aria-hidden="true" /> : mapTheme === "candy" ? <Candy aria-hidden="true" /> : <Sun aria-hidden="true" />}
          <span><b>{mapTheme === "snow" ? "FROST RING" : mapTheme === "candy" ? "SUGAR S-CURVE" : "CANYON CROSS"}</b>
          <small>{mapTheme === "snow" ? "Snow flyover loop + tunnel" : mapTheme === "candy" ? "Candy S-flyover + U-tunnel" : "Desert canyon cross"}</small></span>
          <em>SELECTED</em>
        </div>
      </section>

      {/* Hero = equipped kart hi: body paint + trim accent garage wale rangon se.
          Static monkey photo har skin par galat lagti thi, isliye SVG kart. */}
      <div className="kr-hero" role="img" aria-label={driverLabel ? `Equipped kart: ${driverLabel}` : "Equipped kart"}
        style={{ "--kr-paint": kartPaint, "--kr-accent": kartAccent } as React.CSSProperties}>
        <div className="kr-hero-shadow" />
        <svg className="kr-hero-kart" viewBox="0 0 560 320" aria-hidden="true">
          <defs>
            <linearGradient id="kr-paint-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity=".55" />
              <stop offset="38%" stopColor={kartPaint} />
              <stop offset="100%" stopColor={kartPaint} />
            </linearGradient>
            <linearGradient id="kr-accent-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity=".6" />
              <stop offset="45%" stopColor={kartAccent} />
              <stop offset="100%" stopColor={kartAccent} />
            </linearGradient>
          </defs>
          {/* speed lines */}
          <g stroke={kartAccent} strokeWidth="7" strokeLinecap="round" opacity=".55">
            <path d="M18 128 H96" /><path d="M6 168 H78" /><path d="M26 208 H88" />
          </g>
          {/* rear spoiler */}
          <path d="M96 92 L176 78 L186 104 L108 118 Z" fill="url(#kr-accent-grad)" />
          <path d="M150 104 L172 104 L182 158 L158 158 Z" fill="#1B2340" />
          {/* driver: suit + helmet in equipped colours */}
          <path d="M252 196 C252 150 276 128 306 128 C336 128 356 152 358 196 L340 214 L268 214 Z" fill={kartPaint} />
          <path d="M252 196 C252 150 276 128 306 128 L306 214 L268 214 Z" fill="#ffffff" opacity=".18" />
          <circle cx="307" cy="102" r="46" fill="url(#kr-accent-grad)" />
          <path d="M268 92 C286 74 330 74 348 94 C340 116 318 126 296 122 C278 118 266 108 268 92 Z" fill="#141B33" />
          <path d="M278 88 C294 78 322 78 336 88" stroke="#ffffff" strokeWidth="7" strokeLinecap="round" fill="none" opacity=".75" />
          <path d="M261 102 a46 46 0 0 1 92 0" fill="none" stroke={kartPaint} strokeWidth="10" />
          {/* kart body */}
          <path d="M84 238 C84 206 116 192 168 188 L238 182 C258 160 300 152 344 160 L438 178 C486 186 512 206 512 232 C512 254 492 264 452 264 L150 264 C108 264 84 256 84 238 Z" fill="url(#kr-paint-grad)" />
          <path d="M84 238 C84 206 116 192 168 188 L238 182 C258 160 300 152 344 160 L438 178 C486 186 512 206 512 232 L512 238 L84 238 Z" fill="#ffffff" opacity=".14" />
          {/* nose stripe + side stripe in accent */}
          <path d="M392 168 L438 178 C486 186 512 206 512 232 L512 240 L428 240 C420 214 408 190 392 168 Z" fill="url(#kr-accent-grad)" />
          <path d="M96 232 L500 232 L500 246 L96 246 Z" fill={kartAccent} opacity=".9" />
          {/* seat + steering */}
          <path d="M232 186 L252 138 L286 138 L276 186 Z" fill="#1B2340" />
          <ellipse cx="356" cy="176" rx="30" ry="12" fill="none" stroke="#1B2340" strokeWidth="9" transform="rotate(-18 356 176)" />
          {/* exhausts */}
          <path d="M92 214 L52 202 L58 186 L96 198 Z" fill="#9AA7C7" />
          <path d="M92 230 L54 224 L58 208 L96 214 Z" fill="#C7D2EC" />
          {/* wheels: accent rim ring = garage wheel trim */}
          <g>
            <circle cx="160" cy="262" r="44" fill="#11182E" /><circle cx="160" cy="262" r="30" fill="none" stroke={kartAccent} strokeWidth="7" />
            <circle cx="160" cy="262" r="13" fill="#E8EEF9" />
            <circle cx="436" cy="262" r="44" fill="#11182E" /><circle cx="436" cy="262" r="30" fill="none" stroke={kartAccent} strokeWidth="7" />
            <circle cx="436" cy="262" r="13" fill="#E8EEF9" />
          </g>
        </svg>
        {driverLabel && (
          <div className="kr-driver-plate" style={{ borderColor: driverColor || kartAccent }}>
            <small>EQUIPPED</small>
            <span className="kr-plate-dot" style={{ background: kartPaint }} />
            <b>{driverLabel}</b>
            <span className="kr-plate-dot" style={{ background: kartAccent }} />
          </div>
        )}
      </div>

      <nav className="kr-dock" aria-label="Game menu">
        <div className="kr-dock-group" role="group" aria-label="Garage and rooms">
          <button type="button" className="kr-dock-btn" onClick={onGarage}><Wrench aria-hidden="true" />Garage</button>
          <button type="button" className="kr-dock-btn" onClick={onCreate}><Users aria-hidden="true" />Create Room</button>
          <button type="button" className="kr-dock-btn" onClick={onJoin}><UserPlus aria-hidden="true" />Join Room</button>
        </div>
        <div className="kr-dock-group kr-arena-group" role="group" aria-label="Select arena">
          <span className="kr-arena-label" aria-hidden="true">ARENA</span>
          {(["snow", "desert", "candy"] as const).map((id) => (
            <button key={id} type="button"
              className={`kr-dock-btn kr-map-btn ${mapTheme === id ? "is-selected" : ""}`}
              aria-pressed={mapTheme === id}
              aria-label={`Select ${id} arena`}
              onClick={() => onSelectMap?.(id)}>
              {id === "snow" ? <Snowflake aria-hidden="true" /> : id === "candy" ? <Candy aria-hidden="true" /> : <Sun aria-hidden="true" />}
              {id[0].toUpperCase() + id.slice(1)}
              {mapTheme === id && <Check aria-hidden="true" />}
            </button>
          ))}
        </div>
      </nav>
    </main>
  );
}
