"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pencil, Volume2, VolumeX, Coins, Gem, LogOut } from "lucide-react";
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
};

/* Sunset Ridge home (Demo 3, Vikash confirmed 29 Dec 2026).
   One embedded CSS scene — no photo over photo. Every control is a real
   button: PLAY, length, daily, garage, create, join, snow/desert/candy,
   player name, Google, coins, diamond, sound. */
export default function KartHome(props: KartHomeProps) {
  const {
    name, setName, coins, gems, mapTheme, matchLength, dailyLabel,
    onPlay, onToggleMatchLength, onDaily, onGarage, onCreate, onJoin,
    onSelectMap, onGoogleSignIn, soundOn, onToggleSound, onFirstTap, onExit,
  } = props;

  const nameRef = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);
  useEffect(() => { if (editingName) nameRef.current?.focus(); }, [editingName]);

  return (
    <main className="kr-home" onPointerDown={() => onFirstTap?.()}>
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
            onClick={() => setEditingName((v) => !v)}>
            <Pencil aria-hidden="true" />
          </button>
        </div>
        <button type="button" className="kr-google" onClick={onGoogleSignIn}>
          <span className="kr-google-g" aria-hidden="true">G</span>
          <span>Sign in with Google</span>
        </button>
      </div>

      <section className="kr-left" aria-label="Main menu">
        <div className="kr-play-row">
          <button type="button" className="kr-play" onClick={onPlay}>PLAY</button>
          <button type="button" className="kr-length" aria-label="Toggle match length" onClick={onToggleMatchLength}>
            {matchLength === 90 ? "90 sec" : "3 min"}
          </button>
        </div>
        <button type="button" className="kr-daily" onClick={onDaily}>
          {dailyLabel || "Daily Challenge · +70 XP"}
        </button>
      </section>

      <div className="kr-hero" aria-hidden="true">
        <div className="kr-hero-shadow" />
        <img src="/kart/hero-kart.png" alt="" />
      </div>

      <nav className="kr-dock" aria-label="Game menu">
        <button type="button" className="kr-dock-btn" onClick={onGarage}>Garage</button>
        <button type="button" className="kr-dock-btn" onClick={onCreate}>Create Room</button>
        <button type="button" className="kr-dock-btn" onClick={onJoin}>Join Room</button>
        {(["snow", "desert", "candy"] as const).map((id) => (
          <button key={id} type="button"
            className={`kr-dock-btn kr-map-btn ${mapTheme === id ? "is-selected" : ""}`}
            aria-pressed={mapTheme === id}
            aria-label={`Select ${id} map`}
            onClick={() => onSelectMap?.(id)}>
            {id[0].toUpperCase() + id.slice(1)}
          </button>
        ))}
      </nav>
    </main>
  );
}
