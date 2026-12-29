"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Play, Clock3, Gift, ChevronRight, Warehouse, Paintbrush, Users,
  Snowflake, Pencil, UserRound, Volume2, VolumeX, Coins, Gem
} from "lucide-react";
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
  onGoogleSignIn: () => void;
  soundOn: boolean;
  onToggleSound: () => void;
};

const menuItems = [
  { label: "Garage", Icon: Warehouse, action: "garage" },
  { label: "Create", Icon: Paintbrush, action: "create" },
  { label: "Join", Icon: Users, action: "join" },
  { label: "Snow Map", Icon: Snowflake, action: "map" },
] as const;

export default function KartHome(props: KartHomeProps) {
  const {
    name, setName, coins, gems, mapTheme, matchLength, dailyLabel,
    onPlay, onToggleMatchLength, onDaily, onGarage, onCreate, onJoin,
    onMapChange, onGoogleSignIn, soundOn, onToggleSound,
  } = props;

  const audioRef = useRef<HTMLAudioElement>(null);
  const startedRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);

  const startMusic = () => {
    const audio = audioRef.current;
    if (!audio || startedRef.current || !soundOn) return;
    startedRef.current = true;
    audio.volume = 0.22;
    void audio.play().catch(() => { startedRef.current = false; });
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (soundOn) {
      startedRef.current = true;
      audio.volume = 0.22;
      void audio.play().catch(() => { startedRef.current = false; });
    } else {
      audio.pause();
    }
  }, [soundOn]);

  useEffect(() => {
    if (editingName) nameRef.current?.focus();
  }, [editingName]);

  const menuAction = (action: typeof menuItems[number]["action"]) => {
    if (action === "garage") onGarage();
    if (action === "create") onCreate();
    if (action === "join") onJoin();
    if (action === "map") onMapChange();
  };

  return (
    <main className="kr-home" onPointerDown={startMusic}>
      <audio ref={audioRef} src="/kart/home-music.ogg" loop preload="none" />

      <div className="kr-bg" aria-hidden="true" />
      <div className="kr-atmosphere" aria-hidden="true" />
      <div className="kr-track-glow" aria-hidden="true" />

      <div className="kr-spin" aria-hidden="true"><img src="/kart/nova-spin.png" alt=""/></div><header className="kr-topbar">
        <img className="kr-logo" src="/kart/logo-crop.png" alt="Kart Smash Ridge — Play at the Top" />
        <div className="kr-economy">
          <div className="kr-currency kr-coins" aria-label={`${coins} coins`}>
            <span className="kr-currency-icon"><Coins size={21} strokeWidth={2.4} /></span>
            <strong>{coins.toLocaleString()}</strong>
          </div>
          <div className="kr-currency kr-gems" aria-label={`${gems} gems`}>
            <span className="kr-currency-icon"><Gem size={21} strokeWidth={2.2} /></span>
            <strong>{gems.toLocaleString()}</strong>
          </div>
          <button className="kr-sound" type="button" onClick={onToggleSound} aria-label={soundOn ? "Turn sound off" : "Turn sound on"}>
            {soundOn ? <Volume2 /> : <VolumeX />}
          </button>
        </div>
      </header>

      <section className="kr-left-panel" aria-label="Main menu">
        <div className="kr-play-row">
          <button className="kr-play" type="button" onClick={onPlay}>
            <Play className="kr-play-icon" fill="currentColor" />
            <span>PLAY</span>
          </button>
          <button className="kr-length" type="button" onClick={onToggleMatchLength} aria-label="Toggle match length">
            <Clock3 />
            <span>{matchLength === 90 ? "90 sec" : "3 min"}</span>
          </button>
        </div>

        <button className="kr-daily" type="button" onClick={onDaily}>
          <Gift />
          <span>{dailyLabel || "Daily Challenge"}</span>
          <ChevronRight className="kr-daily-arrow" />
        </button>

        <nav className="kr-menu-grid" aria-label="Game menu">
          {menuItems.map(({ label, Icon, action }) => (
            <button className="kr-menu-button" key={action} type="button" onClick={() => menuAction(action)}>
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="kr-account-row">
          <div className={`kr-player ${editingName ? "is-editing" : ""}`}>
            <span className="kr-avatar"><UserRound /></span>
            <input
              ref={nameRef}
              aria-label="Player name"
              value={name}
              maxLength={18}
              readOnly={!editingName}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setEditingName(false)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  setEditingName(false);
                  nameRef.current?.blur();
                }
              }}
            />
            <button
              className="kr-edit-name"
              type="button"
              aria-label={editingName ? "Finish editing player name" : "Edit player name"}
              onClick={() => setEditingName((value) => !value)}
            >
              <Pencil />
            </button>
          </div>

          <button className="kr-google" type="button" onClick={onGoogleSignIn}>
            <svg className="kr-google-mark" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.9 6.1-15Z"/>
              <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/>
              <path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8l6.8-5.3Z"/>
              <path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 5.9 29.5 4 24 4A20 20 0 0 0 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12Z"/>
            </svg>
            <span>Sign in with Google</span>
          </button>
        </div>
      </section>

      <section className="kr-hero" aria-label={`Featured kart: NOVA Royal GT, ${mapTheme}`}>
        <div className="kr-hero-halo" />
        <div className="kr-hero-art">
          <img src="/kart/nova-hero.png" alt="NOVA, the crowned purple monkey, driving the purple and gold Royal GT kart" />
        </div>
        <div className="kr-podium" aria-hidden="true">
          <span className="kr-podium-top" />
          <span className="kr-podium-base" />
        </div>
        <div className="kr-nameplate">NOVA <i>·</i> Royal GT</div>
      </section>
    </main>
  );
}
