"use client";
import Link from "next/link";
import { silence } from "@/lib/sound";
import { useEffect, useRef, useState } from "react";

type Level = 0 | 1 | 2;
const NAMES = ["EASY", "NORMAL", "HARD"];
const COLORS = ["#38b24a", "#f7b733", "#9b3de0"];
const FACES = ["◕‿◕", "◣_◢", "◣︵◢"];
const SHAPES = [
  [[1],[1]],
  [[1,0,0],[0,1,0],[0,0,1]],[[0,0,1],[0,1,0],[1,0,0]],
  [[1,1],[1,0]],[[1,1],[0,1]],[[1,0],[1,1]],[[0,1],[1,1]],
  [[1,0],[1,1],[0,1]],[[0,1],[1,1],[1,0]],
  [[1,0],[1,0],[1,1]],[[0,1],[0,1],[1,1]],[[1,1],[1,0],[1,0]],[[1,1],[0,1],[0,1]],
  [[1,1,1],[0,1,0]],[[0,1,0],[1,1,1]],[[1,0],[1,1],[1,0]],[[0,1],[1,1],[0,1]],
  [[1],[1],[1],[1],[1]],[[1,1,1,1,1]],
  [[1,1,1],[0,1,0],[0,1,0]],[[0,1,0],[0,1,0],[1,1,1]],[[1,0,0],[1,1,1],[1,0,0]],[[0,0,1],[1,1,1],[0,0,1]],
  [[1,1],[1,0],[1,1]],[[1,1],[0,1],[1,1]],[[1,0,1],[1,1,1]],[[1,1,1],[1,0,1]],
];
const EASY = SHAPES.slice(0, 11);
const NORMAL = SHAPES.slice(0, 21);
const HARD = SHAPES;
const HOLE = new Set([30,31,32,39,40,41,48,49,50]);
type Piece = number[][];
const pick = (level: Level): Piece => {
  const list = level === 0 ? EASY : level === 1 ? NORMAL : HARD;
  return list[Math.floor(Math.random() * list.length)];
};
const emptyBoard = (level: Level = 1) => Array.from({ length: 81 }, (_, i) => level === 2 && HOLE.has(i));

export default function Blocks() {
  const [screen, setScreen] = useState<"menu" | "level" | "count" | "play" | "novacant" | "over">("menu");
  const [level, setLevel] = useState<Level>(1);
  const [count, setCount] = useState(3);
  useEffect(() => { window.scrollTo(0, 0); }, [screen]);
  useEffect(() => {
    if (screen !== "novacant") return;
    const t = setTimeout(() => setScreen("over"), 1800);
    return () => clearTimeout(t);
  }, [screen]);
  const [board, setBoard] = useState<boolean[]>(emptyBoard);
  const [pieces, setPieces] = useState<(Piece | null)[]>([null, null, null]);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [clearing, setClearing] = useState<Set<number>>(new Set());
  const [drag, setDrag] = useState<{ i: number; x: number; y: number; row: number; col: number } | null>(null);
  const [music, setMusic] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const musicTimer = useRef<number | undefined>(undefined);
  const musicRef = useRef<HTMLAudioElement | null>(null);
  const streakRef = useRef(false);

  useEffect(() => setBest(Number(localStorage.getItem("playridge:blocks-best") || 0)), []);
  useEffect(() => () => { window.clearInterval(musicTimer.current); musicRef.current?.pause(); musicRef.current = null; }, []);

  function tone(freq: number, time = 0.12, type: OscillatorType = "sine", vol = 0.08) {
    try {
      ctxRef.current ??= new AudioContext();
      const ctx = ctxRef.current;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type; osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + time);
      osc.connect(gain).connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + time);
    } catch {}
  }
  function toggleMusic() {
    if (!musicRef.current) {
      musicRef.current = new Audio("/blocks.mp3");
      musicRef.current.loop = true;
      musicRef.current.volume = 0.55;
    }
    if (music) musicRef.current.pause();
    else void musicRef.current.play();
    try { localStorage.setItem("kp:muted", music ? "0" : "1"); } catch {}
    setMusic(!music);
  }
  function start() {
    if (!musicRef.current) {
      musicRef.current = new Audio("/blocks.mp3");
      musicRef.current.loop = true;
      musicRef.current.volume = 0.55;
    }
    void musicRef.current.play();
    setMusic(true);
    try { localStorage.setItem("kp:muted", "1"); } catch {} silence();
    tone(660, 0.15, "triangle");
    setScreen("count"); setCount(3);
    let n = 3;
    const timer = setInterval(() => {
      n--;
      if (n > 0) { setCount(n); tone(660, 0.15, "triangle"); }
      else if (n === 0) { setCount(0); tone(990, 0.3, "triangle", 0.12); }
      else {
        clearInterval(timer);
        setBoard(emptyBoard(level)); setScore(0); setClearing(new Set());
        setPieces([pick(0), pick(level), pick(level)]);
        setScreen("play");
      }
    }, 800);
  }
  function canPlace(b: boolean[], piece: Piece, row: number, col: number) {
    return piece.every((line, r) => line.every((cell, c) =>
      !cell || (row + r >= 0 && row + r < 9 && col + c >= 0 && col + c < 9 && !b[(row + r) * 9 + col + c])));
  }
  function fits(b: boolean[], piece: Piece) {
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (canPlace(b, piece, r, c)) return true;
    return false;
  }
  function place(i: number, row: number, col: number) {
    const piece = pieces[i];
    if (!piece || clearing.size) return;
    if (!canPlace(board, piece, row, col)) { tone(160, 0.15, "square", 0.05); return; }
    const next = [...board];
    let placed = 0;
    piece.forEach((line, r) => line.forEach((cell, c) => {
      if (cell) { next[(row + r) * 9 + col + c] = true; placed++; }
    }));
    const clear = new Set<number>();
    let lines = 0;
    const check = (cells: number[]) => {
      const real = level === 2 ? cells.filter((x) => !HOLE.has(x)) : cells;
      if (real.length && real.every((x) => next[x])) { lines++; real.forEach((x) => clear.add(x)); }
    };
    for (let r = 0; r < 9; r++) check(Array.from({ length: 9 }, (_, c) => r * 9 + c));
    for (let c = 0; c < 9; c++) check(Array.from({ length: 9 }, (_, r) => r * 9 + c));
    for (let br = 0; br < 3; br++) for (let bc = 0; bc < 3; bc++) {
      if (level === 2 && br === 1 && bc === 1) continue;
      const cells: number[] = [];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push((br * 3 + r) * 9 + bc * 3 + c);
      check(cells);
    }
    let rest: (Piece | null)[] = pieces.map((p, j) => (j === i ? null : p));
    if (rest.every((p) => !p)) {
      const cellsOf = (p: Piece) => p.flat().filter(Boolean).length;
      const makeSet = () => [pick(level), pick(level), pick(level)];
      rest = makeSet();
      for (let t = 0; t < 40; t++) {
        const total = rest.reduce((sum, p) => sum + (p ? cellsOf(p) : 0), 0);
        const hasSmall = rest.some((p) => p && cellsOf(p) <= 3);
        if (total <= 12 && hasSmall && rest.some((p) => p && fits(next, p))) break;
        rest = makeSet();
      }
    }
    const total = score + placed + lines * 25 + (lines > 1 ? (lines - 1) * 10 : 0) + (streakRef.current ? 1 : 0);
    streakRef.current = lines > 0;
    setScore(total); setPieces(rest);
    if (total > best) { setBest(total); localStorage.setItem("playridge:blocks-best", String(total)); }
    if (clear.size) {
      tone(880, 0.25, "triangle", 0.12); setTimeout(() => tone(1175, 0.3, "triangle", 0.1), 90);
      setBoard(next); setClearing(clear);
      setTimeout(() => {
        clear.forEach((x) => { next[x] = false; });
        setBoard([...next]); setClearing(new Set());
        if (!rest.some((p) => p && fits(next, p))) { tone(220, 0.6, "sawtooth", 0.07); setScreen("novacant"); }
      }, 320);
    } else {
      tone(440, 0.1, "triangle", 0.09);
      setBoard(next);
      if (!rest.some((p) => p && fits(next, p))) { tone(220, 0.6, "sawtooth", 0.07); setScreen("novacant"); }
    }
  }
  function move(e: React.PointerEvent) {
    if (!drag || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const cell = rect.width / 9;
    const piece = pieces[drag.i];
    const w = piece ? piece[0].length : 1, h = piece ? piece.length : 1;
    const col = Math.round((e.clientX - rect.left) / cell - w / 2);
    const row = Math.round((e.clientY - 76 - rect.top) / cell - h / 2);
    setDrag({ ...drag, x: e.clientX, y: e.clientY, row, col });
  }
  const preview = new Set<number>();
  const hint = new Set<number>();
  let previewOk = false;
  if (drag && pieces[drag.i]) {
    previewOk = canPlace(board, pieces[drag.i]!, drag.row, drag.col);
    pieces[drag.i]!.forEach((line, r) => line.forEach((cell, c) => {
      const rr = drag.row + r, cc = drag.col + c;
      if (cell && rr >= 0 && rr < 9 && cc >= 0 && cc < 9) preview.add(rr * 9 + cc);
    }));
    if (previewOk) {
      const trial = [...board];
      preview.forEach((x) => { trial[x] = true; });
      const mark = (cells: number[]) => {
        const real = level === 2 ? cells.filter((x) => !HOLE.has(x)) : cells;
        if (real.length && real.every((x) => trial[x])) real.forEach((x) => hint.add(x));
      };
      for (let r = 0; r < 9; r++) mark(Array.from({ length: 9 }, (_, c) => r * 9 + c));
      for (let c = 0; c < 9; c++) mark(Array.from({ length: 9 }, (_, r) => r * 9 + c));
      for (let br = 0; br < 3; br++) for (let bc = 0; bc < 3; bc++) {
        if (level === 2 && br === 1 && bc === 1) continue;
        const cells: number[] = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells.push((br * 3 + r) * 9 + bc * 3 + c);
        mark(cells);
      }
    }
  }
  useEffect(() => {
    (window as unknown as { __blocks?: unknown }).__blocks = {
      state: () => ({ screen, level, score, board: [...board], pieces }),
      place, canPlace, fits,
    };
  });
  const pieceView = (piece: Piece, size: number) => piece.map((line, r) => (
    <span key={r} style={{ display: "flex", gap: 3 }}>
      {line.map((cell, c) => (
        <i key={c} className={cell ? "bk-on" : ""} style={{ width: size, height: size, borderRadius: 4, display: "block",
          background: cell ? "#f6c97b" : "transparent", boxShadow: cell ? "0 2px 3px #0005" : "none" }} />
      ))}
    </span>
  ));

  return (
    <main className="bk" onPointerMove={move}
      onPointerUp={() => { if (drag) place(drag.i, drag.row, drag.col); setDrag(null); }}>
      <style>{`
        body:has(.bk) header,body:has(.bk) nav,body:has(.bk) footer,body:has(.bk) .bottom{display:none!important}
        .bk{position:fixed;inset:0;z-index:999;width:100vw;height:100dvh;background:#7a4a5e;color:#fff;
          font-family:Arial,Helvetica,sans-serif;display:flex;overflow-y:auto;
          padding:max(12px,env(safe-area-inset-top)) 12px max(12px,env(safe-area-inset-bottom));
          touch-action:none;user-select:none;-webkit-user-select:none}
        .bk-wrap{width:min(540px,100%);margin:auto;text-align:center}
        .bk-title{font-size:52px;font-weight:900;letter-spacing:2px;margin:26px 0 18px;text-shadow:0 4px 0 #0004}
        .bk-card{background:#fff;color:#333;border-radius:26px;padding:30px 26px 38px;box-shadow:0 18px 40px #0005}
        .bk-card h2{font-size:34px;margin:0 0 6px;letter-spacing:1px}
        .bk-line{height:8px;background:#f2544a;transform:skewX(-24deg);margin:10px 8px 22px}
        .bk-card p{font-size:19px;font-weight:700;line-height:1.45;text-align:left;margin:0 4px 30px}
        .bk-tut{background:#38b24a;color:#fff;border:0;border-radius:16px;width:100%;padding:17px;
          font-size:22px;font-weight:900;cursor:pointer;margin-bottom:18px}
        .bk-play{background:#1f7fd1;color:#fff;border:0;border-radius:20px;width:100%;padding:22px;
          font-size:34px;font-weight:900;cursor:pointer;box-shadow:0 8px 0 #155a94}
        .bk-play:active{transform:translateY(4px);box-shadow:0 4px 0 #155a94}
        .bk-back{display:inline-block;background:#e08a63;color:#fff;border:0;border-radius:14px 14px 0 0;
          padding:13px 54px;font-size:21px;font-weight:900;cursor:pointer;margin-top:22px;text-decoration:none}
        .bk-level{position:absolute;inset:0;background:#3d4a57;overflow-y:auto;display:flex;flex-direction:column;
          justify-content:center;padding:max(20px,env(safe-area-inset-top)) 16px max(20px,env(safe-area-inset-bottom))}
        .bk-face{width:150px;height:150px;font-weight:900;color:#111;border-radius:50%;background:#f7b733;border:14px solid #111;
          outline:12px solid #fff;margin:0 auto -64px;position:relative;z-index:2;display:flex;
          align-items:center;justify-content:center;font-size:44px}
        .bk-panel{background:#2f3b47;border-radius:28px;padding:96px 30px 44px;width:min(480px,100%);margin:0 auto;text-align:center}
        .bk-panel h2{font-size:46px;margin:0 0 34px;letter-spacing:2px}
        .bk-slider{width:100%;accent-color:#f7b733;height:44px;cursor:pointer}
        .bk-panel p{font-size:21px;font-weight:700;line-height:1.4;margin:8px 0 38px}
        .bk-go{border:0;border-radius:20px;width:78%;padding:22px;font-size:32px;font-weight:900;color:#fff;cursor:pointer}
        .bk-top{display:flex;justify-content:space-between;align-items:center;margin:0}
        .bk-ball{background:#fff;box-shadow:0 4px 14px #0003;color:#e33;border-radius:50%;width:66px;height:66px;display:flex;align-items:center;
          justify-content:center;font-weight:900;font-size:20px;text-decoration:none;flex:none}
        .bk-ball.exit{color:#333;font-size:15px;letter-spacing:1px;writing-mode:vertical-rl}
        .bk-banner{background:#f6c94c;color:#333;border-radius:9px;padding:5px 42px;font-weight:700;
          display:flex;flex-direction:column;line-height:1.08;box-shadow:-14px 0 0 -6px #d9a92e,14px 0 0 -6px #d9a92e}
        .bk-banner b{font-size:30px}
        .bk-board{width:min(100%,56dvh);margin-inline:auto;display:grid;grid-template-columns:repeat(9,1fr);gap:2px;background:#5e2f1f;border:8px solid #f0a878;border-radius:16px;padding:0;margin-top:26px;position:relative}
        .bk-cell{aspect-ratio:1;border-radius:1px;background:#6e3524;transition:background .15s}
        .bk-cell.alt{background:#96502f}
        .bk-cell.hole{background:#2b1a24;border-radius:0;box-shadow:0 0 0 2px #2b1a24}
        .bk-cell.filled{background:#f6c97b;box-shadow:inset 0 0 0 1px #e8a37c}
        .bk-cell.bk-preview{background:#f6c97b}
        .bk-cell.bk-bad{background:#e2544a}
        .bk-cell.clearing{background:#fff}
        .bk-cell.bk-hint{background:#fff;animation:bkhint .4s ease-in-out infinite alternate}
        @keyframes bkhint{from{opacity:.75}to{opacity:1}}
        .bk-tray{display:flex;justify-content:space-around;align-items:center;min-height:118px;margin-top:6px}
        .bk-piece{display:flex;flex-direction:column;gap:3px;align-items:center;cursor:grab;padding:16px;touch-action:none}
        .bk-piece.stuck{opacity:.9}.bk-piece.stuck i.bk-on{background:#7a3f2c!important}
        .bk-drag{position:fixed;transform:translate(-50%,calc(-50% - 76px));pointer-events:none;z-index:60;
          display:flex;flex-direction:column;gap:3px;align-items:center;filter:drop-shadow(0 8px 8px #0006)}
        .bk-count{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
          font-size:170px;font-weight:900;color:#fff;text-shadow:0 10px 30px #0008;animation:bkpop .75s ease}
        @keyframes bkpop{0%{transform:scale(.35);opacity:0}55%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
        .bk-novacant{text-align:center;color:#fff;font-size:34px;font-weight:900;line-height:1.15;margin-top:18px;text-shadow:0 3px 0 #0003}
        .bk-over h2{font-size:44px;margin:22px 0 6px}
        .bk-over button{background:#f6c94c;color:#333;border:0;border-radius:16px;padding:16px 30px;
          font-size:20px;font-weight:900;cursor:pointer;margin:8px}
        @media (max-width:480px){
          .bk{padding:max(10px,env(safe-area-inset-top)) 10px max(10px,env(safe-area-inset-bottom))}
          .bk-title{font-size:40px;margin:14px 0 12px}
          .bk-card{padding:22px 18px 28px;border-radius:22px}
          .bk-card h2{font-size:27px}
          .bk-card p{font-size:16px;margin-bottom:22px}
          .bk-tut{padding:14px;font-size:19px}
          .bk-play{padding:17px;font-size:28px}
          .bk-face{width:118px;height:118px;margin-bottom:-52px}
          .bk-panel{padding:76px 20px 34px}
          .bk-panel h2{font-size:36px;margin-bottom:24px}
          .bk-ball{width:54px;height:54px;font-size:17px}
          .bk-banner{padding:4px 28px}.bk-banner b{font-size:24px}
          .bk-board{border-width:6px;margin-top:18px}
          .bk-tray{min-height:128px;margin-top:8px}
          .bk-piece{padding:10px}
        }
        @media (max-height:520px){
          .bk-title{font-size:32px;margin:4px 0 8px}
          .bk-card{padding:16px 18px 20px}.bk-card p{margin-bottom:14px}
          .bk-face{width:84px;height:84px;margin-bottom:-40px;font-size:30px}
          .bk-panel{padding:56px 20px 22px}.bk-panel h2{font-size:30px;margin-bottom:10px}
          .bk-panel p{margin:2px 0 14px}.bk-go{padding:14px;font-size:24px}
          .bk-ball{width:48px;height:48px}.bk-board{width:min(100%,46dvh);margin-top:10px}
          .bk-tray{min-height:82px;margin-top:2px}.bk-piece{padding:6px}
        }
        .bk-bell{background:#fff;border:0;border-radius:50%;width:46px;height:46px;font-size:21px;cursor:pointer;flex:none}
        .bk-music{background:#ffffff26;color:#fff;border:0;border-radius:99px;padding:11px 24px;
          font-weight:900;cursor:pointer;margin-top:16px}
      `}</style>

      {screen === "menu" && (
        <div className="bk-wrap">
          <div className="bk-title">BLOCKS</div>
          <div className="bk-card">
            <h2>SINGLE PLAYER</h2>
            <div className="bk-line" />
            <p>Place blocks in the 9x9 board and fill rows, columns or squares to clear them from the game.</p>
            <button className="bk-tut" onClick={() => { tone(660); setScreen("level"); }}>▶ TUTORIAL ▶</button>
            <button className="bk-play" onClick={() => { tone(660); setScreen("level"); }}>👤 PLAY</button>
          </div>
          <Link href="/" className="bk-back">Back</Link>
          <div></div>
        </div>
      )}

      {screen === "level" && (
        <div className="bk-level">
          <div className="bk-face" style={{ background: COLORS[level] }}>{FACES[level]}</div>
          <div className="bk-panel">
            <h2>{NAMES[level]}</h2>
            <input className="bk-slider" type="range" min={0} max={2} step={1} value={level}
              style={{ accentColor: COLORS[level] }}
              onChange={(e) => { setLevel(Number(e.target.value) as Level); tone(520 + Number(e.target.value) * 140); }} />
            <p>Drag to adjust<br />difficulty</p>
            <button className="bk-go" style={{ background: COLORS[level] }} onClick={start}>PLAY</button>
          </div>
          <div style={{ textAlign: "center", marginTop: 26 }}>
            <button className="bk-music" onClick={() => setScreen("menu")}>‹ Back</button>
          </div>
        </div>
      )}

      {(screen === "count" || screen === "play" || screen === "novacant" || screen === "over") && (
        <div className="bk-wrap">
          <div className="bk-top">
            <span className="bk-ball">{score}</span>
            <span className="bk-banner">Today<b>{best}</b></span>
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button className="bk-bell" aria-label="Music" onClick={toggleMusic}>{music ? "🔔" : "🔕"}</button>
              <Link href="/" className="bk-ball exit">EXIT</Link>
            </span>
          </div>
          <div className="bk-board" ref={boardRef}>
            {board.map((filled, i) => (
              <div key={i} className={"bk-cell" +
                (level === 2 && HOLE.has(i) ? " hole" :
                 clearing.has(i) ? " clearing" :
                 hint.has(i) && !preview.has(i) ? " bk-hint" :
                 preview.has(i) ? (previewOk ? " bk-preview" : " bk-bad") :
                 filled ? " filled" :
                 (Math.floor(i / 27) + Math.floor((i % 9) / 3)) % 2 ? " alt" : "")} />
            ))}
            {screen === "count" && <div className="bk-count" key={count}>{count === 0 ? "GO!" : count}</div>}
          </div>

          {screen === "novacant" ? (
            <>
              <div className="bk-novacant">No more<br />vacant space</div>
              <div className="bk-tray">
                {pieces.map((piece, i) => piece && (
                  <div key={i} className="bk-piece stuck">{pieceView(piece, 25)}</div>
                ))}
              </div>
            </>
          ) : screen === "over" ? (
            <div className="bk-over">
              <h2>GAME OVER</h2>
              <p>Score {score} · Best {best}</p>
              <button onClick={start}>▶ Play again</button>
              <button onClick={() => setScreen("menu")}>Menu</button>
            </div>
          ) : (
            <div className="bk-tray">
              {pieces.map((piece, i) => piece && (
                <div key={i} className={"bk-piece" + (fits(board, piece) ? "" : " stuck")}
                  style={drag?.i === i ? { opacity: 0.2 } : undefined}
                  onPointerDown={(e) => { tone(520, 0.07, "triangle", 0.05);
                    setDrag({ i, x: e.clientX, y: e.clientY, row: -9, col: -9 }); }}>
                  {pieceView(piece, 25)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {drag && pieces[drag.i] && (
        <div className="bk-drag" style={{ left: drag.x, top: drag.y }}>
          {pieceView(pieces[drag.i]!, 38)}
        </div>
      )}
    </main>
  );
}
