/* Kart Smash Ridge — premium map visuals (Worker F).
   Original, code-only assets: every texture is painted on a canvas at runtime
   and every prop is built from three.js primitives. No image files, no
   third-party art. Self-contained: depends only on `three` (+ its
   BufferGeometryUtils, already used by page.tsx).

   WHY: user screenshots showed flat plain colours, empty roads, a small
   yellow "?" gift box, a far camera and dotted pedals. This module fixes the
   first three in code; CAMERA_CLOSE + PEDAL_CLEAN_CSS below are the exact
   specs for the last two (integrator applies them in page.tsx).

   DRAW CALLS (the point of the design):
   - buildMapProps(): ALL trees/lamps/tyres/cones/bunting merge into ONE
     vertex-coloured mesh + ONE glow mesh, however many you place.
     Banner panels are one mesh each (textured) — keep them to ~4.
   - buildGiftBox(): 2 meshes (textured body + merged gold/ribbon/bow trim).
   - buildRoadStrip(): 3 meshes (asphalt + 2 kerbs). buildWallRun(): 2.
   Everything is mergeStatic-friendly: shared materials, plain geometries.

   SCALE: world units match page.tsx (WORLD=2720, deck y=150, tunnel y=-135,
   kart ~170 long x ~120 wide, gift pickup radius 82). */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type MapThemeId = "snow" | "desert" | "candy";

/* ------------------------------------------------------------------ specs */

/** Bigger premium gift: was 54 x 1.6 = ~86 units with a flat yellow "?"
 *  sprite. 118 units reads clearly at chase-cam distance (~0.7 kart lengths)
 *  without blocking the road. Holder Y keeps the base floating ~17 units. */
export const GIFT_BOX_SIZE = 96; /* 29 Dec: chhote kart ke hisaab se, road par bada block nahi */
export const GIFT_HOLDER_Y = 64; // was 42 (holder.position.y = GIFT_HOLDER_Y + bob)

/** Closer chase camera. Current page.tsx: dist 505+speed*34, height 240+,
 *  look-ahead 150, FOV 54 — kart looks small/far in screenshots.
 *  These values make the kart ~30% larger on screen while keeping the road
 *  ahead readable. Apply in the camera block:
 *    const dist   = (inTunnel ? CAMERA_CLOSE.tunnelDist
 *                  : countT>0 ? CAMERA_CLOSE.countDist
 *                  : CAMERA_CLOSE.dist + speed01 * 26) * camScale;
 *    const height = (inTunnel ? CAMERA_CLOSE.tunnelHeight
 *                  : countT>0 ? CAMERA_CLOSE.countHeight
 *                  : CAMERA_CLOSE.height + speed01 * 14) * (aspect<1.55?1.08:1);
 *    lookAt(me.x + cos(camHeading)*CAMERA_CLOSE.lookAhead,
 *           CAMERA_CLOSE.lookY + me.y*0.92, me.z + sin(camHeading)*lookAhead);
 *    targetFov = CAMERA_CLOSE.fov + speed01*4 + (boost?3:0);
 *  Also soften the narrow-screen pull-back: camScale 1.22/1.1 -> 1.12/1.05,
 *  and the spawn/reset camPos distance 620/560 -> 430. Keep the existing
 *  occlusion pull-in and arena clamp untouched. */
export const CAMERA_CLOSE = {
  /* phone recording saboot: camera bahut uncha/door, kart chhota — paas+neecha,
     lookAhead kam taaki kart screen par bada aur centre ke paas rahe */
  /* 29 Dec: camera thoda peeche+ooncha — chhota kart, phaila map, sadak aage saaf */
  dist: 304, height: 164, lookAhead: 98, lookY: 34, fov: 56,
  tunnelDist: 272, tunnelHeight: 126, countDist: 304, countHeight: 160,
  narrowScale: 1.05, midScale: 1.02, spawnDist: 292,
} as const;

/** Clean pedals: kills the weird dot grid (the <i> dots), replaces it with a
 *  solid translucent pad and 3 grip grooves. The BRAKE / GAS label is the
 *  JSX <b> ONLY — no CSS ::after label here, warna label do baar dikhta hai.
 *  Integrator: append as the LAST pedal block in the page <style> so it wins
 *  over the v14..v38 dot overrides. Desktop hide rule and
 *  --ks-ctl scaling stay as they are. */
export const PEDAL_CLEAN_CSS = `
.ks-pedal{overflow:hidden;border-radius:20px;clip-path:none;
  border:3px solid rgba(255,255,255,.85);
  box-shadow:0 8px 22px rgba(4,32,96,.30),inset 0 2px 0 rgba(255,255,255,.65);
  backdrop-filter:blur(3px)}
.ks-pedal span{display:none!important}            /* dot grid: gone */
.ks-pedal::before{content:"";position:absolute;left:16%;right:16%;top:26%;height:34%;
  background:repeating-linear-gradient(180deg,rgba(255,255,255,.85) 0 5px,transparent 5px 16px);
  border-radius:6px;opacity:.8}                   /* 3 grip grooves */
.ks-pedal-l{background:rgba(225,29,72,.42)}
.ks-pedal-r{background:rgba(22,163,74,.45)}
.ks-pedal:active{filter:brightness(1.25)}
.ks-pedal-l:active{background:rgba(225,29,72,.68)}
.ks-pedal-r:active{background:rgba(22,163,74,.70)}
`;

/* ------------------------------------------------------- canvas textures */

/* deterministic RNG so every load paints the identical map (no flicker
   between reloads, screenshots are reproducible) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type TextureOpts = { size?: number; repeat?: [number, number]; seed?: number };

function canvasTexture(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void,
                       repeat: [number, number] = [1, 1]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* draw fn at all 9 tile offsets -> blobs/speckles wrap seamlessly */
function wrapped(g: CanvasRenderingContext2D, s: number, x: number, y: number,
                 fn: (x: number, y: number) => void) {
  for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) fn(x + dx, y + dy);
}

function speckle(g: CanvasRenderingContext2D, s: number, r: () => number, n: number,
                 cols: string[], rMin: number, rMax: number, alpha = 1) {
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const x = r() * s, y = r() * s, rad = rMin + r() * (rMax - rMin);
    g.fillStyle = cols[(r() * cols.length) | 0];
    wrapped(g, s, x, y, (px, py) => { g.beginPath(); g.arc(px, py, rad, 0, 7); g.fill(); });
  }
  g.globalAlpha = 1;
}

function patches(g: CanvasRenderingContext2D, s: number, r: () => number, n: number,
                 cols: string[], rMin: number, rMax: number) {
  for (let i = 0; i < n; i++) {
    const x = r() * s, y = r() * s, rad = rMin + r() * (rMax - rMin), rot = r() * 3.2;
    g.fillStyle = cols[(r() * cols.length) | 0];
    wrapped(g, s, x, y, (px, py) => {
      g.beginPath(); g.ellipse(px, py, rad, rad * 0.45, rot, 0, 7); g.fill();
    });
  }
}

/** Asphalt road tile. Orientation: U = across the road, V = along it.
 *  Solid edge lines, dashed centre line, two dark tyre-polish bands with
 *  wavy edges, aggregate speckle, tar seams and cracks. Tile it with
 *  repeat [1, length/width] (buildRoadStrip does this for you). */
export function asphaltTexture(opts: TextureOpts & { tint?: string } = {}): THREE.CanvasTexture {
  const s = opts.size ?? 1024, r = rng(opts.seed ?? 7101);
  return canvasTexture(s, (g) => {
    g.fillStyle = opts.tint ?? "#232833" /* road dark */; g.fillRect(0, 0, s, s);
    patches(g, s, r, 26, ["rgba(255,255,255,.05)", "rgba(0,0,0,.14)", "rgba(90,105,135,.12)"], s * 0.08, s * 0.24);
    /* tyre-polish bands where wheels actually run */
    for (const cx of [0.30, 0.70]) {
      g.fillStyle = "rgba(8,10,16,.34)";
      g.beginPath();
      for (let y = 0; y <= s; y += s / 16) {
        const wob = Math.sin(y / s * Math.PI * 4 + cx * 20) * s * 0.012; /* 9 rad par tile seam par band jump karta tha */
        const x = (cx - 0.085) * s + wob;
        if (y === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      for (let y = s; y >= 0; y -= s / 16) {
        const wob = Math.sin(y / s * Math.PI * 4 + cx * 20) * s * 0.012; /* 9 rad par tile seam par band jump karta tha */
        g.lineTo((cx + 0.085) * s + wob, y);
      }
      g.closePath(); g.fill();
    }
    /* curved scuff arcs (drift marks), kept inside the tile */
    g.strokeStyle = "rgba(10,12,18,.4)"; g.lineCap = "round";
    for (const [cx, cy, rad, a0, a1] of [[0.24, 0.3, 0.2, 0.3, 2.1], [0.78, 0.72, 0.24, 3.5, 5.4]] as const) {
      for (const off of [-0.016, 0.016]) {
        g.lineWidth = s * 0.02; g.beginPath();
        g.arc(cx * s, cy * s, (rad + off) * s, a0, a1); g.stroke();
      }
    }
    speckle(g, s, r, 2600, ["#4a5163", "#22262f", "#5b6376", "#191d26"], 1, 3.2, 0.8);
    /* tar seams + cracks */
    g.strokeStyle = "rgba(12,14,20,.55)"; g.lineWidth = Math.max(2, s * 0.004);
    for (let i = 0; i < 5; i++) { /* wrapped: crack tile edge par kat-ta nahi */
      let x = r() * s, y = r() * s;
      const pts: [number, number][] = [[x, y]];
      for (let k = 0; k < 6; k++) { x += (r() - 0.5) * s * 0.16; y += r() * s * 0.1; pts.push([x, y]); }
      wrapped(g, s, 0, 0, (ox, oy) => {
        g.beginPath(); g.moveTo(pts[0][0] + ox, pts[0][1] + oy);
        for (const [px, py] of pts.slice(1)) g.lineTo(px + ox, py + oy);
        g.stroke();
      });
    }
    /* edge lines (worn white) */
    for (const ex of [0.085, 0.915]) { /* kerb (14 chauda, road edge ke andar) ke just andar line dikhe */
      g.fillStyle = "rgba(245,248,255,.92)";
      g.fillRect(ex * s - s * 0.011, 0, s * 0.022, s);
      speckle(g, s, r, 60, ["rgba(52,57,69,.8)"], 1, 4);
    }
    /* centre dash: one dash per tile, gap = dash, so repeats stay even */
    g.fillStyle = "#FFC400";
    g.fillRect(s * 0.487, s * 0.06, s * 0.026, s * 0.38);
    g.fillStyle = "rgba(255,255,255,.25)";
    g.fillRect(s * 0.487, s * 0.06, s * 0.009, s * 0.38);
  }, opts.repeat ?? [1, 1]);
}

/** Snow ground: ice-blue tint (pure white blew out + white kart ghul jata
 *  tha), blue-shadow drifts, ice patches, sparkle, dark scuffs. */
export function snowTexture(opts: TextureOpts = {}): THREE.CanvasTexture {
  const s = opts.size ?? 1024, r = rng(opts.seed ?? 1207);
  return canvasTexture(s, (g) => {
    g.fillStyle = "#D9EAF8"; g.fillRect(0, 0, s, s);
    patches(g, s, r, 44, ["rgba(244,250,255,.75)", "rgba(205,228,248,.8)", "rgba(140,190,235,.42)"], s * 0.07, s * 0.26);
    /* ice sheets: glossy pale-blue with crack lines */
    for (let i = 0; i < 7; i++) {
      const x = r() * s, y = r() * s, rad = s * (0.06 + r() * 0.09), rot = r() * 3;
      const cracks = Array.from({ length: 4 }, () =>
        [(r() - 0.5) * rad * 1.7, (r() - 0.5) * rad] as const);
      wrapped(g, s, x, y, (px, py) => { /* r() andar tha: 9 copies alag -> seam par ice sheet kat-ti thi */
        g.fillStyle = "rgba(125,195,245,.6)";
        g.beginPath(); g.ellipse(px, py, rad, rad * 0.62, rot, 0, 7); g.fill();
        g.strokeStyle = "rgba(255,255,255,.8)"; g.lineWidth = 2;
        for (const [dx, dy] of cracks) {
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + dx, py + dy); g.stroke();
        }
      });
    }
    g.strokeStyle = "rgba(70,110,160,.5)"; g.lineCap = "round"; g.lineWidth = s * 0.02;
    for (const [cx, cy, rad, a0, a1] of [[0.3, 0.35, 0.22, 0.2, 2.3], [0.72, 0.7, 0.26, 3.4, 5.6]] as const)
      for (const off of [-0.018, 0.018]) { g.beginPath(); g.arc(cx * s, cy * s, (rad + off) * s, a0, a1); g.stroke(); }
    speckle(g, s, r, 900, ["#ffffff", "#eaf4ff", "#b9d9f5"], 1, 3, 0.85);
  }, opts.repeat ?? [6, 6]);
}

/** Sand ground: dune ripple arcs, pebbles, darker wind patches. */
export function sandTexture(opts: TextureOpts = {}): THREE.CanvasTexture {
  const s = opts.size ?? 1024, r = rng(opts.seed ?? 3301);
  return canvasTexture(s, (g) => {
    g.fillStyle = "#DE9E52"; g.fillRect(0, 0, s, s);
    patches(g, s, r, 30, ["rgba(255,222,160,.45)", "rgba(185,108,38,.42)", "rgba(150,82,26,.34)"], s * 0.08, s * 0.28);
    g.lineCap = "round";
    for (let i = 0; i < 22; i++) {
      const x = r() * s, y = r() * s, rad = s * (0.08 + r() * 0.14);
      wrapped(g, s, x, y, (px, py) => {
        g.strokeStyle = "rgba(176,102,32,.45)"; g.lineWidth = s * 0.008;
        g.beginPath(); g.arc(px, py, rad, 0.3, 2.2); g.stroke();
        g.strokeStyle = "rgba(255,232,190,.55)"; g.lineWidth = s * 0.005;
        g.beginPath(); g.arc(px, py + s * 0.012, rad, 0.3, 2.2); g.stroke();
      });
    }
    speckle(g, s, r, 1500, ["#c9853e", "#f6cd8d", "#a96a2c", "#8a5a34"], 1, 3.4, 0.85);
    g.strokeStyle = "rgba(120,72,28,.4)"; g.lineWidth = s * 0.015;
    for (const [cx, cy, rad, a0, a1] of [[0.28, 0.32, 0.2, 0.2, 2.2], [0.74, 0.68, 0.25, 3.4, 5.5]] as const)
      for (const off of [-0.018, 0.018]) { g.beginPath(); g.arc(cx * s, cy * s, (rad + off) * s, a0, a1); g.stroke(); }
  }, opts.repeat ?? [6, 6]);
}

/** Candy ground: halka pink-cream + mint diamonds, PASTEL kam sprinkles
 *  (saturated confetti par kart padhna mushkil tha). */
export function candyGroundTexture(opts: TextureOpts = {}): THREE.CanvasTexture {
  const s = opts.size ?? 1024, r = rng(opts.seed ?? 5511);
  return canvasTexture(s, (g) => {
    g.fillStyle = "#FBE7F0"; g.fillRect(0, 0, s, s);
    const cell = s / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      if ((i + j) % 2) continue;
      g.fillStyle = "rgba(167,243,208,.2)";
      g.beginPath();
      const cx = (i + 0.5) * cell, cy = (j + 0.5) * cell;
      g.moveTo(cx, cy - cell / 2); g.lineTo(cx + cell / 2, cy);
      g.lineTo(cx, cy + cell / 2); g.lineTo(cx - cell / 2, cy);
      g.closePath(); g.fill();
    }
    patches(g, s, r, 22, ["rgba(255,255,255,.5)", "rgba(244,167,195,.18)"], s * 0.06, s * 0.2);
    const cols = ["rgba(242,127,168,.55)", "rgba(253,230,138,.6)", "rgba(147,197,253,.55)",
      "rgba(196,181,253,.55)", "rgba(167,243,208,.6)", "rgba(255,255,255,.7)"];
    for (let i = 0; i < 130; i++) {
      const x = r() * s, y = r() * s, rot = r() * 3.2;
      g.fillStyle = cols[(r() * cols.length) | 0];
      wrapped(g, s, x, y, (px, py) => {
        g.save(); g.translate(px, py); g.rotate(rot);
        g.fillRect(-s * 0.01, -s * 0.0028, s * 0.02, s * 0.0056); g.restore();
      });
    }
    speckle(g, s, r, 300, ["#ffffff", "#f6c9dc"], 1, 3, 0.6);
  }, opts.repeat ?? [6, 6]);
}

export function groundTexture(theme: MapThemeId, opts: TextureOpts = {}): THREE.CanvasTexture {
  return theme === "desert" ? sandTexture(opts)
       : theme === "candy" ? candyGroundTexture(opts) : snowTexture(opts);
}

/** Red/white kerb blocks. Repeat along the run: repeat [1, length/104]
 *  gives ~52-unit blocks on a kerb box (buildRoadStrip does this). */
export function kerbTexture(opts: TextureOpts & { vertical?: boolean } = {}): THREE.CanvasTexture {
  const s = opts.size ?? 256, r = rng(opts.seed ?? 909);
  return canvasTexture(s, (g) => {
    /* vertical: bands U ke saath badalte hain (box SIDE face, U = run ki
       lambai). Bina iske side par repeat.y height mein pinstripe moire
       banata tha aur perimeter kerb ke top par laal/safed lambai-wali
       patti aati thi, alternating blocks nahi. */
    for (let i = 0; i < 2; i++) {
      const o = i * s / 2;
      g.fillStyle = i ? "#F4F6FA" : "#E8322A";
      if (opts.vertical) g.fillRect(o, 0, s / 2, s); else g.fillRect(0, o, s, s / 2);
      const grad = opts.vertical ? g.createLinearGradient(0, s, 0, 0)
        : g.createLinearGradient(0, o, s, o);
      grad.addColorStop(0, "rgba(0,0,0,.22)"); grad.addColorStop(0.18, "rgba(255,255,255,.20)");
      grad.addColorStop(0.55, "rgba(255,255,255,0)"); grad.addColorStop(1, "rgba(0,0,0,.28)");
      g.fillStyle = grad;
      if (opts.vertical) g.fillRect(o, 0, s / 2, s); else g.fillRect(0, o, s, s / 2);
      g.fillStyle = "rgba(20,24,40,.55)";
      if (opts.vertical) g.fillRect(o + s / 2 - 5, 0, 5, s); else g.fillRect(0, o + s / 2 - 5, s, 5);
    }
    speckle(g, s, r, 260, ["rgba(30,34,48,.35)", "rgba(255,255,255,.5)"], 1, 3, 0.7);
  }, opts.repeat ?? [1, 8]);
}

const WALL_PAL: Record<MapThemeId, { base: string; dark: string; stripe: string; chev: string }> = {
  snow:   { base: "#2F6DB3", dark: "#1D4E82", stripe: "#EAF6FF", chev: "#FFC400" },
  desert: { base: "#92400E", dark: "#5F2A08", stripe: "#FDE68A", chev: "#FDE68A" },
  candy:  { base: "#F2D0E0", dark: "#C98AA8", stripe: "#FFF7FA", chev: "#D6336C" }, /* halka chev skirt mein ghul jata tha */
};

/** Arena/block wall panels: riveted plates, top stripe, chevron skirt,
 *  scuffs. Repeat [length/400, 1] on long walls. */
export function wallPanelTexture(theme: MapThemeId = "snow", opts: TextureOpts = {}): THREE.CanvasTexture {
  const s = opts.size ?? 512, r = rng(opts.seed ?? 2024), P = WALL_PAL[theme];
  return canvasTexture(s, (g) => {
    g.fillStyle = P.base; g.fillRect(0, 0, s, s);
    const grad = g.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, "rgba(255,255,255,.20)"); grad.addColorStop(0.5, "rgba(255,255,255,0)");
    grad.addColorStop(1, "rgba(0,0,0,.34)");
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
    /* two plates per tile */
    for (let i = 0; i < 2; i++) {
      const x = i * s / 2;
      g.strokeStyle = "rgba(10,10,26,.6)"; g.lineWidth = 6;
      g.strokeRect(x + 10, s * 0.16, s / 2 - 20, s * 0.62);
      g.strokeStyle = "rgba(255,255,255,.28)"; g.lineWidth = 3;
      g.strokeRect(x + 16, s * 0.16 + 6, s / 2 - 32, s * 0.62 - 12);
      g.fillStyle = "rgba(240,244,255,.9)";
      for (const [rx, ry] of [[0.06, 0.21], [0.44, 0.21], [0.06, 0.73], [0.44, 0.73]] as const) {
        g.beginPath(); g.arc(x + rx * s, ry * s, s * 0.013, 0, 7); g.fill();
        g.fillStyle = "rgba(20,24,48,.7)";
        g.beginPath(); g.arc(x + rx * s, ry * s, s * 0.006, 0, 7); g.fill();
        g.fillStyle = "rgba(240,244,255,.9)";
      }
    }
    g.fillStyle = P.stripe; g.fillRect(0, 0, s, s * 0.1);
    g.fillStyle = "rgba(255,255,255,.75)"; g.fillRect(0, s * 0.1, s, s * 0.022);
    /* chevron skirt */
    g.fillStyle = P.dark; g.fillRect(0, s * 0.82, s, s * 0.18);
    g.fillStyle = P.chev;
    for (let i = 0; i < 4; i++) {
      const x = i * s / 4;
      g.beginPath();
      g.moveTo(x, s); g.lineTo(x + s / 8, s * 0.84); g.lineTo(x + s / 4, s);
      g.lineTo(x + s * 0.19, s); g.lineTo(x + s / 8, s * 0.915); g.lineTo(x + s * 0.06, s);
      g.closePath(); g.fill();
    }
    speckle(g, s, r, 220, ["rgba(0,0,0,.3)", "rgba(255,255,255,.35)"], 1, 3.5, 0.6);
  }, opts.repeat ?? [8, 1]);
}

/** Premium gift face: jewel gradient, gold double frame, starburst behind a
 *  big outlined "?", corner studs, sparkles. One texture on all box faces. */
export function giftFaceTexture(kind: "surprise" | "weapon" = "surprise", label = "?"): THREE.CanvasTexture {
  const s = 512, r = rng(kind === "surprise" ? 4242 : 1717);
  return canvasTexture(s, (g) => {
    const grad = g.createLinearGradient(0, 0, s, s);
    if (kind === "surprise") { grad.addColorStop(0, "#8B3DFF"); grad.addColorStop(0.55, "#6D28D9"); grad.addColorStop(1, "#3B1470"); }
    else { grad.addColorStop(0, "#FF7A1A"); grad.addColorStop(0.55, "#F0441E"); grad.addColorStop(1, "#9A1B08"); }
    g.fillStyle = grad; g.fillRect(0, 0, s, s);
    /* starburst */
    g.save(); g.translate(s / 2, s / 2);
    for (let i = 0; i < 24; i++) {
      g.rotate(Math.PI / 12);
      g.fillStyle = i % 2 ? "rgba(255,255,255,.10)" : "rgba(255,212,64,.13)";
      g.beginPath(); g.moveTo(0, 0); g.lineTo(s * 0.72, -s * 0.045); g.lineTo(s * 0.72, s * 0.045);
      g.closePath(); g.fill();
    }
    g.restore();
    /* centre medallion */
    const med = g.createRadialGradient(s / 2, s * 0.44, 10, s / 2, s / 2, s * 0.34);
    med.addColorStop(0, "rgba(255,246,200,.95)"); med.addColorStop(0.75, "rgba(255,196,0,.92)");
    med.addColorStop(1, "rgba(217,140,0,.95)");
    g.fillStyle = med; g.beginPath(); g.arc(s / 2, s / 2, s * 0.325, 0, 7); g.fill();
    g.lineWidth = s * 0.02; g.strokeStyle = "#FFF3C4";
    g.beginPath(); g.arc(s / 2, s / 2, s * 0.325, 0, 7); g.stroke();
    g.lineWidth = s * 0.008; g.strokeStyle = "rgba(146,90,0,.8)";
    g.beginPath(); g.arc(s / 2, s / 2, s * 0.295, 0, 7); g.stroke();
    /* the ? */
    g.font = `900 ${s * 0.52}px 'Lilita One', system-ui, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "rgba(60,20,120,.55)"; g.shadowBlur = 0; g.shadowOffsetY = s * 0.018;
    g.lineWidth = s * 0.045; g.strokeStyle = "#4C1D95"; g.lineJoin = "round";
    g.strokeText(label, s / 2, s * 0.525);
    g.fillStyle = "#ffffff"; g.fillText(label, s / 2, s * 0.525);
    g.shadowOffsetY = 0;
    /* gold double frame + corner studs */
    g.lineWidth = s * 0.028; g.strokeStyle = "#F5B921";
    g.strokeRect(s * 0.035, s * 0.035, s * 0.93, s * 0.93);
    g.lineWidth = s * 0.009; g.strokeStyle = "rgba(255,243,196,.9)";
    g.strokeRect(s * 0.075, s * 0.075, s * 0.85, s * 0.85);
    for (const [cx, cy] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]] as const) {
      g.fillStyle = "#FFE27A"; g.beginPath(); g.arc(cx * s, cy * s, s * 0.026, 0, 7); g.fill();
      g.fillStyle = "rgba(146,90,0,.85)"; g.beginPath(); g.arc(cx * s, cy * s, s * 0.011, 0, 7); g.fill();
    }
    /* sparkles */
    g.fillStyle = "rgba(255,255,255,.95)";
    for (let i = 0; i < 26; i++) {
      const x = s * (0.1 + r() * 0.8), y = s * (0.1 + r() * 0.8), rad = s * (0.008 + r() * 0.014);
      if (Math.hypot(x - s / 2, y - s / 2) < s * 0.36) continue;
      g.beginPath();
      g.moveTo(x, y - rad * 2); g.quadraticCurveTo(x, y, x + rad * 2, y);
      g.quadraticCurveTo(x, y, x, y + rad * 2); g.quadraticCurveTo(x, y, x - rad * 2, y);
      g.quadraticCurveTo(x, y, x, y - rad * 2); g.fill();
    }
  });
}

/** Banner panel: bold text on a striped board. Own words only. */
export function bannerTexture(text = "KART SMASH RIDGE", accent = "#FFC400"): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "#2B1B69"); grad.addColorStop(1, "#150C38");
  g.fillStyle = grad; g.fillRect(0, 0, 1024, 256);
  for (let i = -2; i < 18; i++) {
    g.fillStyle = i % 2 ? "rgba(255,255,255,.06)" : "rgba(255,255,255,.02)";
    g.save(); g.translate(i * 72, 0); g.rotate(0.5); g.fillRect(0, -80, 36, 430); g.restore();
  }
  g.fillStyle = accent; g.fillRect(0, 0, 1024, 16); g.fillRect(0, 240, 1024, 16);
  g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 5; g.strokeRect(14, 30, 996, 196);
  g.font = "900 92px 'Lilita One', system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 14; g.strokeStyle = "rgba(8,6,32,.9)"; g.lineJoin = "round";
  g.strokeText(text, 512, 132);
  g.fillStyle = "#ffffff"; g.fillText(text, 512, 132);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------- materials */

const matCache = new Map<string, THREE.Material>();
function cached<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) { m = make(); matCache.set(key, m); }
  return m;
}
export const groundMaterial = (theme: MapThemeId, repeat: [number, number] = [6, 6]) =>
  cached(`ground|${theme}|${repeat}`, () => new THREE.MeshStandardMaterial({
    map: groundTexture(theme, { repeat }), roughness: 0.82, metalness: 0.02 }));
export const asphaltMaterial = (repeat: [number, number] = [1, 5], tint?: string) =>
  cached(`asphalt|${repeat}|${tint ?? ""}`, () => new THREE.MeshStandardMaterial({
    map: asphaltTexture({ repeat, tint }), roughness: 0.92, metalness: 0.0 }));
export const kerbMaterial = (repeat: [number, number] = [1, 8], vertical = false) =>
  cached(`kerb|${repeat}|${vertical ? "v" : "h"}`, () => new THREE.MeshStandardMaterial({
    map: kerbTexture({ repeat, vertical }), roughness: 0.6, metalness: 0.02 }));
/** Kerb box ke per-face materials: top par bands lambai ke saath (V),
 *  side par bhi lambai ke saath (U, vertical texture), end plain laal.
 *  Ek hi material har face par side/top dono mein se ek ko hamesha
 *  galat orientation deta tha. alongX = run box ke X axis par hai. */
function kerbBoxMaterials(length: number, alongX: boolean): THREE.Material[] {
  const n = Math.max(1, Math.round(length / 104));
  const side = kerbMaterial([n, 1], true);
  const top = alongX ? side : kerbMaterial([1, n]);
  const end = cached("kerb-end", () => new THREE.MeshStandardMaterial({
    color: new THREE.Color("#D92B23"), roughness: 0.6, metalness: 0.02 }));
  const bottom = cached("kerb-bottom", () => new THREE.MeshStandardMaterial({
    color: new THREE.Color("#3A3F4A"), roughness: 0.8 }));
  return alongX ? [end, end, top, bottom, side, side]
                : [side, side, top, bottom, end, end];
}
export const wallPanelMaterial = (theme: MapThemeId = "snow", repeat: [number, number] = [8, 1]) =>
  cached(`wall|${theme}|${repeat}`, () => new THREE.MeshStandardMaterial({
    map: wallPanelTexture(theme, { repeat }), roughness: 0.62, metalness: 0.08 }));
/** Box ke 6 face ke liye alag repeat: ek hi material par end-face (56/26
 *  chaudi) par length wala repeat (8-15x) khinch kar flat magenta/pink
 *  smear ban jata tha. End = depth ke hisaab se, front = width se, top
 *  plain cap rang. BoxGeometry face order: +x,-x,+y,-y,+z,-z. */
const panelRepeat = (len: number) => Math.max(0.125, Math.round(len / 180 * 8) / 8);
export function wallBoxMaterials(theme: MapThemeId, w: number, d: number): THREE.Material[] {
  /* fractional repeat: 26 chaudi end-face par poora panel sikud kar
     stripe-smear banta tha; ab panel ~180u scale par crop hota hai */
  const end = wallPanelMaterial(theme, [panelRepeat(d), 1]);
  const front = wallPanelMaterial(theme, [panelRepeat(w), 1]);
  const cap = cached(`wall-cap|${theme}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(WALL_PAL[theme].dark), roughness: 0.7, metalness: 0.04 }));
  return [end, end, cap, cap, front, front];
}
/** Tunnel deewar (l2 walls + tramp side walls) ke per-face repeat materials
 *  (bug67): pehle ek hi [8,1] repeat har face par tha — 1921 lambi deewar par
 *  panel 240u khincha, 170 wali par 21u sikuda, aur 26 chaudi end-face par
 *  8 repeat ka smear. Ab wallBoxMaterials jaisa hisaab: har face ka repeat
 *  uski lambai/180 (panel ~180u har jagah), end-face 1, top plain cap.
 *  Fark sirf itna: ye transparent hain (andar hone par fade) — caller ko
 *  saare returned materials apni fade list mein rakhne hain, warna kuch
 *  face fade nahi honge. Repeat cache-shared hai, isliye ek map par
 *  buckets gin-chune hi badhte hain. */
export function tunnelWallBoxMaterials(theme: MapThemeId, w: number, d: number): THREE.MeshStandardMaterial[] {
  const mk = (len: number) => {
    const r = panelRepeat(len);
    return cached(`tunwall|${theme}|${r}`, () => new THREE.MeshStandardMaterial({
      map: wallPanelTexture(theme, { repeat: [r, 1] }), roughness: 0.8, transparent: true, opacity: 0.98 }));
  };
  const end = mk(d), front = mk(w);
  const cap = cached(`tunwall-cap|${theme}`, () => new THREE.MeshStandardMaterial({
    color: new THREE.Color(WALL_PAL[theme].dark), roughness: 0.8, transparent: true, opacity: 0.98 }));
  return [end, end, cap, cap, front, front];
}

/* ------------------------------------------------- merged-parts plumbing */

type Xf = { x: number; y: number; z: number; rotY: number; scale: number };
const xfMatrix = (xf: Xf) => new THREE.Matrix4().compose(
  new THREE.Vector3(xf.x, xf.y, xf.z),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0, xf.rotY, 0)),
  new THREE.Vector3(xf.scale, xf.scale, xf.scale));

/** Collects transformed, vertex-coloured geometries and merges them into a
 *  single mesh. This is what keeps a whole arena of props at 1-2 draws. */
class Parts {
  private geos: THREE.BufferGeometry[] = [];
  private col = new THREE.Color();
  add(base: THREE.Matrix4, geo: THREE.BufferGeometry, color: string,
      x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz));
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m.premultiply(base));
    for (const a of Object.keys(g.attributes))
      if (!["position", "normal", "uv"].includes(a)) g.deleteAttribute(a);
    this.col.set(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = this.col.r; arr[i * 3 + 1] = this.col.g; arr[i * 3 + 2] = this.col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    this.geos.push(g);
  }
  build(material: THREE.Material, cast = true, receive = cast): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const merged = this.geos.length === 1 ? this.geos[0] : mergeGeometries(this.geos, false);
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = cast; mesh.receiveShadow = receive;
    return mesh;
  }
}

const solidMat = () => cached("prop-solid", () => new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide }));
const glowMat = () => cached("prop-glow", () => new THREE.MeshBasicMaterial({ vertexColors: true }));

type Kit = { solid: Parts; glow: Parts; panels: THREE.Mesh[] };
const newKit = (): Kit => ({ solid: new Parts(), glow: new Parts(), panels: [] });
function kitGroup(kit: Kit, cast = true): THREE.Group {
  const g = new THREE.Group();
  const s = kit.solid.build(solidMat(), cast, true); if (s) g.add(s);
  const gl = kit.glow.build(glowMat(), false); if (gl) g.add(gl);
  for (const p of kit.panels) g.add(p);
  return g;
}

/* shared primitive geometries (never disposed, reused by every prop) */
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  cylTaper: new THREE.CylinderGeometry(0.32, 0.5, 1, 12),
  cylFlare: new THREE.CylinderGeometry(0.5, 0.34, 1, 12), /* upar chauda (cupcake wrapper) */
  cone: new THREE.ConeGeometry(0.5, 1, 14),
  sph: new THREE.SphereGeometry(0.5, 16, 12),
  torus: new THREE.TorusGeometry(0.5, 0.17, 10, 22),
  archTop: new THREE.TorusGeometry(0.5, 0.17, 10, 28, Math.PI), /* upper half only */
  tri: (() => { /* bunting flag, origin at top edge centre */
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(
      new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0, -1, 0]), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 0.5, 0]), 2));
    g.computeVertexNormals();
    return g;
  })(),
};
const BUNTING = ["#F0566E", "#F5C542", "#4FBF7F", "#6AA8E8", "#F27FA8", "#F58A4C"]; /* pastel-leaning: neon confetti kart ko kha jata tha */

/* ------------------------------------------------------------ prop parts */
/* Local space: base centre at origin, +Z is "facing the arena". Heights are
   in world units at scale 1 (tree ~300, lamp ~330) so they read over the
   92-high outer wall from the chase camera. */

function addTree(kit: Kit, base: THREE.Matrix4, theme: MapThemeId, variant: number) {
  const p = kit.solid;
  if (theme === "desert" && variant % 2 === 0) { /* cactus */
    p.add(base, GEO.cyl, "#2E9E5B", 0, 95, 0, 0, 0, 0, 62, 190, 62);
    p.add(base, GEO.sph, "#35B868", 0, 190, 0, 0, 0, 0, 62, 62, 62);
    for (const sd of [-1, 1]) {
      p.add(base, GEO.cyl, "#2E9E5B", sd * 52, 118, 0, 0, 0, sd * 1.2, 34, 66, 34);
      p.add(base, GEO.cyl, "#35B868", sd * 76, 152, 0, 0, 0, 0, 34, 84, 34);
      p.add(base, GEO.sph, "#35B868", sd * 76, 194, 0, 0, 0, 0, 34, 34, 34);
    }
    p.add(base, GEO.sph, "#FF4D8D", 0, 226, 0, 0, 0, 0, 30, 22, 30);
    return;
  }
  if (theme === "desert") { /* palm: rz negative = top +x, crown (+24) ki taraf lean.
     Positive rz top ko -x le jata tha, crown trunk se alag float karta tha. */
    p.add(base, GEO.cylTaper, "#A96A2C", 0, 110, 0, 0, 0, -0.14, 44, 220, 44);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      p.add(base, GEO.cone, i % 2 ? "#2E9E5B" : "#37C978",
        Math.cos(a) * 52 + 24, 228, Math.sin(a) * 52, Math.sin(a) * 1.05, 0, -Math.cos(a) * 1.05, 32, 126, 12); /* palm patte chhote: camera block nahi */
    }
    p.add(base, GEO.sph, "#7C4A1E", 30, 218, 0, 0, 0, 0, 42, 36, 42);
    return;
  }
  if (theme === "candy") { /* lollipop tree */
    for (let i = 0; i < 5; i++) /* pehla segment bottom y=0 (26 par 3 float tha) */
      p.add(base, GEO.cyl, i % 2 ? "#FF4D8D" : "#ffffff", 0, 23 + i * 44, 0, 0, 0, 0, 40, 46, 40);
    const topCol = variant % 2 ? "#A855F7" : "#EC4899";
    p.add(base, GEO.sph, topCol, 0, 300, 0, 0, 0, 0, 230, 230, 92);
    p.add(base, GEO.torus, "#ffffff", 0, 300, 40, 0, 0, 0, 150, 150, 60);
    p.add(base, GEO.torus, topCol, 0, 300, 46, 0, 0, 0, 84, 84, 60);
    p.add(base, GEO.sph, "#ffffff", 0, 300, 50, 0, 0, 0, 44, 44, 30);
    /* peeche se bhi swirl: block-top tree har taraf se dikhta hai */
    p.add(base, GEO.torus, "#ffffff", 0, 300, -40, 0, 0, 0, 150, 150, 60);
    p.add(base, GEO.torus, topCol, 0, 300, -46, 0, 0, 0, 84, 84, 60);
    p.add(base, GEO.sph, "#ffffff", 0, 300, -50, 0, 0, 0, 44, 44, 30);
    return;
  }
  if (theme === "snow" && variant % 3 === 1) { /* round snowball canopy tree */
    p.add(base, GEO.cylTaper, "#6B4423", 0, 70, 0, 0, 0, 0.08, 42, 140, 42);
    p.add(base, GEO.sph, "#1B8A5A", 0, 235, 0, 0, 0, 0, 235, 205, 235);
    p.add(base, GEO.sph, "#ffffff", -28, 292, 18, 0, 0, 0, 150, 72, 150);
    p.add(base, GEO.sph, "#27AE74", 72, 185, 42, 0, 0, 0, 118, 104, 118);
    for (let i = 0; i < 6; i++) { const a = i * 2.1;
      p.add(base, GEO.sph, BUNTING[i % BUNTING.length], Math.cos(a) * 110, 205 + (i % 3) * 34, Math.sin(a) * 110, 0, 0, 0, 16, 16, 16); } /* 96 par canopy (r~112) ke andar buried the */
    return;
  }
  /* snow pine (also the generic tree) */
  p.add(base, GEO.cylTaper, "#6B4423", 0, 42, 0, 0, 0, 0, 46, 84, 46);
  const tiers: [number, number, number][] = [[250, 150, 130], [196, 140, 222], [138, 128, 306]];
  tiers.forEach(([w, h, y], i) => {
    p.add(base, GEO.cone, i % 2 ? "#147A52" : "#0E6B45", 0, y, 0, 0, i * 0.5, 0, w, h, w);
    p.add(base, GEO.cone, "#ffffff", 0, y + h * 0.3, 0, 0, i * 0.5, 0, w * 0.52, h * 0.42, w * 0.52);
  });
  for (let i = 0; i < 8; i++) { /* baubles: rad = us height par cone surface -4
       (purana 96/79/62/45: aadhe float, aadhe cone ke andar buried) */
    const a = i * 2.4, y = 110 + (i % 4) * 52, rad = [75, 87, 51, 52][i % 4];
    p.add(base, GEO.sph, BUNTING[i % BUNTING.length],
      Math.cos(a) * rad, y, Math.sin(a) * rad, 0, 0, 0, 17, 17, 17);
  }
  p.add(base, GEO.sph, "#FFC400", 0, 382, 0, 0, 0, 0, 30, 38, 30);
}

function addLamp(kit: Kit, base: THREE.Matrix4, accent: string) {
  const p = kit.solid;
  p.add(base, GEO.cyl, "#26314E", 0, 16, 0, 0, 0, 0, 64, 32, 64);
  p.add(base, GEO.cyl, "#33415F", 0, 165, 0, 0, 0, 0, 26, 300, 26);
  p.add(base, GEO.cyl, accent, 0, 250, 0, 0, 0, 0, 34, 18, 34);
  p.add(base, GEO.box, "#33415F", 0, 322, 44, -0.32, 0, 0, 20, 16, 108); /* rx+ par arm head ke 14 neeche float karta tha */
  p.add(base, GEO.box, "#1B2440", 0, 330, 92, 0, 0, 0, 52, 22, 74);
  kit.glow.add(base, GEO.box, "#FFE9A8", 0, 317, 92, 0, 0, 0, 42, 8, 62);
  kit.glow.add(base, GEO.sph, "#FFF6D8", 0, 308, 92, 0, 0, 0, 46, 30, 46);
}

function addBanner(kit: Kit, xf: Xf, text: string, accent: string) {
  const base = xfMatrix(xf), p = kit.solid;
  for (const sd of [-1, 1]) {
    p.add(base, GEO.cyl, "#26314E", sd * 300, 150, 0, 0, 0, 0, 30, 300, 30);
    p.add(base, GEO.sph, accent, sd * 300, 316, 0, 0, 0, 0, 44, 44, 44);
    p.add(base, GEO.cyl, "#1B2440", sd * 300, 14, 0, 0, 0, 0, 72, 28, 72);
  }
  /* bunting string under the panel */
  for (let i = 0; i < 11; i++) {
    const t = i / 10, x = -270 + t * 540, y = 156 - Math.sin(t * Math.PI) * 34; /* panel bottom 157: 148 par string hawa mein thi */
    p.add(base, GEO.tri, BUNTING[i % BUNTING.length], x, y, 6, 0, 0, (t - 0.5) * 0.35, 46, 52, 1);
  }
  const front = cached(`banner|${text}|${accent}`, () => new THREE.MeshStandardMaterial({
      map: bannerTexture(text, accent), roughness: 0.5, metalness: 0.05 }));
  /* BoxGeometry ke -z face ka UV pehle se ulta mapped hai (u=0 x=+300 par),
     isliye same texture peeche se bhi seedha padhta hai. repeat.x=-1 lagane
     se hi back text mirror ho raha tha — front material hi dono taraf. */
  const edge = new THREE.MeshStandardMaterial({ color: "#1B2440", roughness: 0.6 });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(600, 150, 14), [edge, edge, edge, edge, front, front]);
  panel.position.set(xf.x, xf.y + 232 * xf.scale, xf.z);
  panel.rotation.y = xf.rotY;
  panel.scale.setScalar(xf.scale);
  panel.castShadow = true;
  kit.panels.push(panel);
}

function addTyreStack(kit: Kit, base: THREE.Matrix4, variant: number) {
  const cols = ["#E8322A", "#F4F6FA", "#2B6CB0", "#FFC400"];
  /* torus tube vertical thickness 27.2: pehla centre 13 (bottom ~0, pehle 4
     float), spacing 27 (31 par layers ke beech gap float karta tha) */
  for (let i = 0; i < 3; i++) { /* flat stack: torus rotated X 90 only (any Y spin tilts it) */
    kit.solid.add(base, GEO.torus, cols[(variant + i) % cols.length],
      (i % 2 ? 6 : -4), 13 + i * 27, (i % 2 ? -3 : 5), Math.PI / 2, 0, 0, 80, 80, 80);
  }
  kit.solid.add(base, GEO.cyl, "#232838", 0, 84, 0, 0, 0, 0, 56, 10, 56); /* stack top ~82 par baitha, 96 par float tha */
}

function addCone(kit: Kit, base: THREE.Matrix4) {
  const p = kit.solid;
  p.add(base, GEO.box, "#C2410C", 0, 7, 0, 0, 0.4, 0, 78, 14, 78);
  p.add(base, GEO.cone, "#FF6A00", 0, 58, 0, 0, 0, 0, 66, 96, 66);
  p.add(base, GEO.cylTaper, "#ffffff", 0, 56, 0, 0, 0, 0, 52, 26, 52);
  p.add(base, GEO.sph, "#FF8A3D", 0, 107, 0, 0, 0, 0, 16, 14, 16);
}

/* ------------------------------------------- interior landmarks (Worker 3)
   Theme identity INSIDE the arena, not just outside the wall. Footprint
   ~260 wide / 260-340 tall at scale 1, so scale 0.72 sits on a 300x180
   hiding-block top and scale 1 reads as a corner landmark. Same merged
   Parts path as every other prop: any number = 1 solid + 1 glow draw.
   Variants cycle 4 per theme so neighbouring blocks never repeat. */

function addLandmark(kit: Kit, base: THREE.Matrix4, theme: MapThemeId, variant: number) {
  const p = kit.solid, g = kit.glow, v = ((variant % 4) + 4) % 4;
  if (theme === "snow") {
    if (v === 0) { /* igloo */
      p.add(base, GEO.sph, "#F4F9FF", 0, 42, 0, 0, 0, 0, 300, 262, 300);
      p.add(base, GEO.sph, "#DCEEFF", 0, 4, 0, 0, 0, 0, 322, 60, 322);
      for (let i = 0; i < 8; i++) { if (i === 2) continue; /* i=2 doorway (+z) par hai */
        const a = (i / 8) * Math.PI * 2;
        p.add(base, GEO.box, i % 2 ? "#EAF4FF" : "#CFE8FF", Math.cos(a) * 144, 52, Math.sin(a) * 144, 0, -a, 0, 62, 34, 20); } /* 128 par dome (r~149) ke andar buried the */
      p.add(base, GEO.box, "#1B3A5C", 0, 46, 138, 0, 0, 0, 74, 92, 46); /* doorway */
      p.add(base, GEO.torus, "#BFE3FF", 0, 52, 156, 0, 0, 0, 96, 110, 34);
      p.add(base, GEO.cyl, "#33415F", 0, 196, 0, 0, 0, 0, 10, 92, 10);
      p.add(base, GEO.tri, "#38BDF8", 0, 213, 0, 0, 0, Math.PI / 2, 58, 34, 1); /* kinara pole par, tip +x; pehle pole se alag float, tip pole ki taraf */
    } else if (v === 1) { /* snowman */
      p.add(base, GEO.sph, "#FFFFFF", 0, 62, 0, 0, 0, 0, 190, 150, 190);
      p.add(base, GEO.sph, "#F4F9FF", 0, 168, 0, 0, 0, 0, 138, 124, 138);
      p.add(base, GEO.sph, "#FFFFFF", 0, 262, 0, 0, 0, 0, 102, 96, 102);
      p.add(base, GEO.cone, "#FF7A1A", 0, 258, 72, Math.PI / 2, 0, 0, 26, 72, 26); /* carrot */
      for (const sd of [-1, 1]) {
        p.add(base, GEO.sph, "#1B2440", sd * 24, 282, 42, 0, 0, 0, 15, 15, 15);
        p.add(base, GEO.cyl, "#6B4423", sd * 96, 196, 0, 0, 0, sd * 1.05, 13, 118, 13); /* stick arm */
      }
      p.add(base, GEO.torus, "#E8322A", 0, 216, 0, Math.PI / 2, 0, 0, 104, 104, 52); /* scarf */
      p.add(base, GEO.box, "#E8322A", 38, 168, 60, 0.2, 0, 0.15, 34, 76, 12); /* z52 par pet ke andar buried tha */
      p.add(base, GEO.cyl, "#26314E", 0, 316, 0, 0, 0, 0.12, 118, 14, 118); /* hat brim */
      p.add(base, GEO.cyl, "#33415F", 4, 348, 0, 0, 0, 0.12, 76, 58, 76);
      for (let i = 0; i < 3; i++) p.add(base, GEO.sph, "#1B2440", 0, 188 - i * 36, [62, 64, 63][i], 0, 0, 0, 15, 15, 15); /* 58/54 wale button pet ke andar buried the */
    } else if (v === 2) { /* frozen fountain */
      p.add(base, GEO.cyl, "#BFE3FF", 0, 30, 0, 0, 0, 0, 290, 60, 290);
      p.add(base, GEO.cyl, "#EAF4FF", 0, 66, 0, 0, 0, 0, 308, 22, 308);
      g.add(base, GEO.cyl, "#7DD3FC", 0, 74, 0, 0, 0, 0, 258, 10, 258); /* ice disc */
      p.add(base, GEO.cylTaper, "#DCEEFF", 0, 140, 0, 0, 0, 0, 72, 140, 72);
      p.add(base, GEO.cyl, "#BFE3FF", 0, 216, 0, 0, 0, 0, 168, 26, 168);
      g.add(base, GEO.cyl, "#BAE6FD", 0, 232, 0, 0, 0, 0, 140, 8, 140);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2;
        g.add(base, GEO.cone, "#E0F2FE", Math.cos(a) * 62, 168, Math.sin(a) * 62, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5, 20, 92, 20); }
      p.add(base, GEO.cone, "#38BDF8", 0, 292, 0, 0, 0, 0, 52, 96, 52); /* centre crystal */
      g.add(base, GEO.sph, "#E0F2FE", 0, 348, 0, 0, 0, 0, 30, 30, 30);
    } else { /* ice crystal cluster */
      p.add(base, GEO.sph, "#94A3B8", 0, 8, 0, 0, 0, 0, 280, 66, 280);
      const shards: [number, number, number, number, string][] = [
        [0, 0, 300, 0, "#38BDF8"], [-72, 30, 205, 0.34, "#7DD3FC"], [76, 22, 228, -0.3, "#BAE6FD"],
        [-42, -62, 158, 0.2, "#E0F2FE"], [52, -58, 176, -0.22, "#38BDF8"]];
      for (const [x, z, h, tilt, col] of shards) {
        p.add(base, GEO.cone, col, x, h / 2 + 18, z, tilt * 0.6, 0, tilt, 86, h, 86);
        g.add(base, GEO.sph, "#FFFFFF", x - tilt * h * 0.45, h + 26, z + tilt * 0.3 * h, 0, 0, 0, 22, 22, 22); /* rx tilt tip ko +z le jata hai; glow peeche float karta tha */
      }
    }
    return;
  }
  if (theme === "desert") {
    if (v === 0) { /* oasis */
      p.add(base, GEO.sph, "#E8C07A", 0, 2, 0, 0, 0, 0, 320, 52, 320);
      g.add(base, GEO.cyl, "#0EA5E9", -18, 19, 18, 0, 0, 0, 218, 12, 176); /* water: 26 par kinara ret ke upar cake jaisa khada tha */
      g.add(base, GEO.cyl, "#7DD3FC", -18, 26, 18, 0, 0, 0, 168, 6, 132);
      for (const [x, z, lean] of [[96, -64, 0.16], [-108, -78, -0.12]] as const) {
        p.add(base, GEO.cylTaper, "#A96A2C", x, 108, z, 0, 0, lean, 40, 216, 40);
        for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2;
          /* crown cluster trunk axis par: frond base y~197 par axis offset
             ~-89*sin(lean); -190*lean crown ko trunk se ~16 alag kar deta tha */
          p.add(base, GEO.cone, i % 2 ? "#2E9E5B" : "#37C978",
            x + lean * -95 + Math.cos(a) * 70, 232, z + Math.sin(a) * 70, Math.sin(a) * 1.15, 0, -Math.cos(a) * 1.15, 42, 172, 13); }
      }
      for (let i = 0; i < 5; i++) { const a = i * 1.35 + 0.4;
        p.add(base, GEO.sph, "#B45309", Math.cos(a) * 132, 22, Math.sin(a) * 118, 0, a, 0, 58, 42, 48); }
    } else if (v === 1) { /* ruins */
      p.add(base, GEO.box, "#D9A45B", 0, 16, 0, 0, 0.2, 0, 300, 32, 240);
      const cols: [number, number, number][] = [[-102, -58, 252], [0, -66, 178], [102, -58, 288]];
      for (const [x, z, h] of cols) {
        p.add(base, GEO.cyl, "#E8C07A", x, h / 2 + 30, z, 0, 0, 0, 56, h, 56);
        p.add(base, GEO.box, "#C98F3D", x, h + 42, z, 0, 0.3, 0, 78, 24, 78);
        p.add(base, GEO.box, "#C98F3D", x, 40, z, 0, 0.3, 0, 78, 22, 78);
      }
      p.add(base, GEO.box, "#D9A45B", -52, 322, -58, 0, 0, 0.1, 238, 34, 72); /* tilted lintel */
      p.add(base, GEO.cyl, "#E8C07A", 58, 48, 74, Math.PI / 2, 0, 0.5, 52, 168, 52); /* fallen column */
      p.add(base, GEO.sph, "#B45309", -112, 26, 82, 0, 0, 0, 72, 48, 62);
    } else if (v === 2) { /* red-rock stack */
      const strata: [number, number, number, string][] = [
        [300, 74, 38, "#92400E"], [252, 66, 106, "#B45309"], [204, 60, 168, "#D97706"], [150, 54, 224, "#B45309"]];
      strata.forEach(([w, h, y, col], i) =>
        p.add(base, GEO.box, col, (i % 2 ? 14 : -12), y, (i % 2 ? -8 : 10), 0, i * 0.22, 0, w, h, w * 0.82));
      p.add(base, GEO.sph, "#92400E", 0, 268, 0, 0, 0, 0, 128, 62, 108);
      p.add(base, GEO.cyl, "#2E9E5B", 162, 74, 92, 0, 0, 0, 40, 148, 40); /* cactus: 128,84 par strata ke andar buried tha */
      p.add(base, GEO.sph, "#FF4D8D", 162, 162, 92, 0, 0, 0, 24, 18, 24);
    } else { /* market stall */
      for (const sd of [-1, 1]) p.add(base, GEO.cyl, "#7C4A1E", sd * 118, 110, 62, 0, 0, 0, 20, 220, 20);
      for (let i = 0; i < 5; i++)
        p.add(base, GEO.box, i % 2 ? "#FDE68A" : "#E8322A", -118 + i * 59, 238, 18, 0.42, 0, 0, 60, 12, 196);
      p.add(base, GEO.box, "#A96A2C", 0, 62, 30, 0, 0, 0, 252, 20, 128); /* counter */
      const goods = ["#FF7A1A", "#37C978", "#E8322A", "#FFC400", "#A855F7"];
      goods.forEach((col, i) => p.add(base, GEO.sph, col, -96 + i * 48, 92, 30, 0, 0, 0, 42, 36, 42));
      addCrateCluster(kit, base, theme, 3, -86, -72);
      addCrateCluster(kit, base, theme, 2, 92, -66);
    }
    return;
  }
  /* candy */
  if (v === 0) { /* cupcake */
    p.add(base, GEO.cyl, "#FDE68A", 0, 14, 0, 0, 0, 0, 276, 28, 276); /* plate */
    p.add(base, GEO.cylFlare, "#EC4899", 0, 88, 0, 0, 0, 0, 208, 128, 208); /* wrapper upar chauda; taper ulta tha */
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2;
      p.add(base, GEO.box, "#F9A8D4", Math.cos(a) * 92, 88, Math.sin(a) * 92, 0, -a, 0, 20, 122, 14); }
    p.add(base, GEO.sph, "#FFF1F2", 0, 168, 0, 0, 0, 0, 236, 112, 236); /* frosting */
    p.add(base, GEO.sph, "#FBCFE8", 0, 224, 0, 0, 0, 0, 168, 92, 168);
    p.add(base, GEO.sph, "#FFF1F2", 0, 272, 0, 0, 0, 0, 102, 72, 102);
    p.add(base, GEO.sph, "#E8322A", 0, 322, 0, 0, 0, 0, 46, 46, 46); /* cherry */
    p.add(base, GEO.cyl, "#2E9E5B", 12, 352, 0, 0, 0, -0.5, 9, 44, 9);
    BUNTING.forEach((col, i) => { const a = i * 1.7;
      const [rad, y]: [number, number] = [[92, 196], [74, 232], [42, 272]][i % 3] as [number, number]; /* upar wali layer par rad74 hawa mein tha */
      p.add(base, GEO.box, col, Math.cos(a) * rad, y, Math.sin(a) * rad, a, a, 0, 26, 9, 9); });
  } else if (v === 1) { /* jelly dome + gumdrops */
    p.add(base, GEO.cyl, "#FFFFFF", 0, 16, 0, 0, 0, 0, 332, 32, 332); /* gumdrop plate kinare se bahar float karte the */
    p.add(base, GEO.sph, "#BBF7D0", 0, 30, 0, 0, 0, 0, 252, 218, 252);
    p.add(base, GEO.sph, "#D9F99D", -44, 128, 58, 0, 0, 0.4, 92, 46, 60); /* highlight dome (top 139) ke upar float karta tha */
    g.add(base, GEO.sph, "#ECFCCB", 0, 258, 0, 0, 0, 0, 34, 30, 34);
    const drops = ["#EC4899", "#A855F7", "#38BDF8", "#FFC400", "#FF7A1A", "#37C978"];
    drops.forEach((col, i) => { const a = (i / 6) * Math.PI * 2 + 0.3;
      p.add(base, GEO.cone, col, Math.cos(a) * 138, 58, Math.sin(a) * 138, 0, 0, 0, 56, 88, 56);
      p.add(base, GEO.sph, "#FFFFFF", Math.cos(a) * 138, 104, Math.sin(a) * 138, 0, 0, 0, 18, 16, 18); });
  } else if (v === 2) { /* donut on a stand */
    p.add(base, GEO.cyl, "#9D174D", 0, 16, 0, 0, 0, 0, 190, 32, 190);
    p.add(base, GEO.cyl, "#FFFFFF", 0, 96, 0, 0, 0, 0, 34, 132, 34);
    p.add(base, GEO.torus, "#E8A85C", 0, 252, 0, 0, 0, 0, 300, 300, 300); /* dough */
    for (const sd of [-1, 1]) { /* icing dono taraf: peeche plain dough dikhta tha */
      p.add(base, GEO.torus, "#EC4899", 0, 262, sd * 26, 0, 0, 0, 284, 284, 250);
      BUNTING.concat(BUNTING).forEach((col, i) => { const a = i * 0.83;
        p.add(base, GEO.box, col, Math.cos(a) * 118, 252 + Math.sin(a) * 118, sd * 60, a, 0, a * 2, 30, 10, 10); }); /* z74 icing surface (~63) se aage float tha */
    }
  } else { /* striped candy poles */
    const poles: [number, number, number, string][] = [
      [-92, -30, 252, "#EC4899"], [0, 42, 322, "#A855F7"], [92, -30, 252, "#38BDF8"]];
    for (const [x, z, h, col] of poles) {
      for (let i = 0; i < 6; i++)
        p.add(base, GEO.cyl, i % 2 ? "#FFFFFF" : col, x, 24 + (i * h) / 6, z, 0, 0, 0, 44, h / 6 + 4, 44);
      p.add(base, GEO.sph, col, x, h + 58, z, 0, 0, 0, 96, 96, 96);
      p.add(base, GEO.torus, "#FFFFFF", x, h + 58, z + 42, 0, 0, 0, 58, 58, 30); /* z34 par ring sphere mein buried tha */
    }
    p.add(base, GEO.sph, "#FBCFE8", 0, 6, 0, 0, 0, 0, 300, 52, 240);
  }
}

/** Drive-through gateway: pillars at x=+-230 (outside a 340-wide road),
 *  ~400 clear opening, top ~385. Place spanning a ramp/tunnel mouth or
 *  deck straight — karts pass UNDER it, pillars never on the drive line. */
function addArch(kit: Kit, base: THREE.Matrix4, theme: MapThemeId) {
  const p = kit.solid;
  const pal = theme === "snow" ? ["#BFE3FF", "#38BDF8", "#EAF4FF"]
    : theme === "desert" ? ["#B45309", "#D97706", "#FDE68A"] : ["#FBCFE8", "#FFFFFF", "#F9A8D4"];
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 4; i++) /* pehla block bottom y=0 (30 par 1 float tha) */
      p.add(base, GEO.box, pal[i % 2], sd * 230, 29 + i * 56, 0, 0, i * 0.12, 0, 72, 58, 72);
    p.add(base, GEO.box, pal[2], sd * 230, 241, 0, 0, 0, 0, 96, 30, 96); /* bottom 226 = pillar top; 262 par cap hawa mein tha */
    kit.glow.add(base, GEO.sph, theme === "desert" ? "#FFE9A8" : "#FFFFFF", sd * 230, 273, 0, 0, 0, 0, 34, 34, 34); /* cap top 256 par baitha; 300 par float tha */
  }
  p.add(base, GEO.archTop, pal[0], 0, 215, 0, 0, 0, 0, 460, 380, 120);
  p.add(base, GEO.archTop, pal[1], 0, 215, 34, 0, 0, 0, 402, 330, 70);
  for (let i = 0; i < 7; i++) { const a = Math.PI * (0.12 + (i / 6) * 0.76);
    for (const sd of [-1, 1]) /* dono taraf; z52 arch face (z20) se aage float tha */
      kit.glow.add(base, GEO.sph, BUNTING[i % BUNTING.length],
        Math.cos(a) * 222, 215 + Math.sin(a) * 184, sd * 20, 0, 0, 0, 24, 24, 24); }
}

/** Stacked crates with accent edge trim — cover dressing for corners and
 *  block sides. count = stack height-ish; ox/oz offset inside a landmark. */
function addCrateCluster(kit: Kit, base: THREE.Matrix4, theme: MapThemeId,
                         count = 3, ox = 0, oz = 0) {
  const p = kit.solid;
  const body = theme === "snow" ? "#7C5A36" : theme === "desert" ? "#C97F35" : "#B45309";
  const trim = THEME_ACCENT[theme];
  /* y = size/2 (ground) ya neeche wale crate ka top + size/2: pehle
     2nd float 6, 3rd float 8, 4th zameen ke 8 neeche dhansa tha */
  const spots: [number, number, number, number][] = [
    [0, 52, 0, 0.1], [104, 46, 18, -0.18], [48, 144, -6, 0.32], [-96, 52, 30, 0.5], [120, 138, 44, 0.05]];
  spots.slice(0, Math.max(1, Math.min(5, count + 1))).forEach(([x, y, z, rot], i) => {
    const s = 104 - (i % 3) * 12, sn = Math.sin(rot), cs = Math.cos(rot);
    p.add(base, GEO.box, i % 2 ? "#E8A85C" : body, ox + x, y, oz + z, 0, rot, 0, s, s, s);
    /* trim/plank offset bhi rot se ghumao: bina ghumaye rotated trim crate
       kinare se alag float karta tha. Offset s/2-6: bahar wala face 1
       proud, crate face se coplanar z-fight nahi. */
    for (const e of [-1, 1]) {
      const o = e * (s / 2 - 6);
      p.add(base, GEO.box, trim, ox + x + o * sn, y + s / 2 - 5, oz + z + o * cs, 0, rot, 0, s + 6, 11, 14);
      p.add(base, GEO.box, trim, ox + x + o * cs, y + s / 2 - 5, oz + z - o * sn, 0, rot, 0, 14, 11, s + 6);
    }
    const po = s / 2 + 3;
    p.add(base, GEO.box, "#5B3A1E", ox + x + po * sn, y, oz + z + po * cs, 0, rot, 0, s * 0.72, 16, 6);
  });
}

/* -------------------------------------------------------- prop builders */

export type PropKind = "tree" | "lamp" | "banner" | "tyres" | "cone"
  | "landmark" | "arch" | "crate";
export type PropPlacement = {
  kind: PropKind; x: number; z: number; y?: number;
  rotY?: number; scale?: number; variant?: number; text?: string;
};
const THEME_ACCENT: Record<MapThemeId, string> = { snow: "#38BDF8", desert: "#FBBF24", candy: "#FF8FBE" };

/** Place any number of props; returns ONE group of ~2-6 draw calls total.
 *  Placement rule (no collision exists for props): keep them OUTSIDE the
 *  outer wall, ON TOP of blocks/deck corners, or behind spawn pads — never
 *  on a drive line, or karts will clip through them. */
export function buildMapProps(theme: MapThemeId, placements: PropPlacement[]): THREE.Group {
  const kit = newKit();
  placements.forEach((pl, i) => {
    const xf: Xf = { x: pl.x, y: pl.y ?? 0, z: pl.z, rotY: pl.rotY ?? 0, scale: pl.scale ?? 1 };
    const base = xfMatrix(xf), v = pl.variant ?? i;
    if (pl.kind === "tree") addTree(kit, base, theme, v);
    else if (pl.kind === "lamp") addLamp(kit, base, THEME_ACCENT[theme]);
    else if (pl.kind === "tyres") addTyreStack(kit, base, v);
    else if (pl.kind === "cone") addCone(kit, base);
    else if (pl.kind === "landmark") addLandmark(kit, base, theme, v);
    else if (pl.kind === "arch") addArch(kit, base, theme);
    else if (pl.kind === "crate") addCrateCluster(kit, base, theme, 3);
    else addBanner(kit, xf, pl.text ?? "KART SMASH RIDGE", THEME_ACCENT[theme]);
  });
  const g = kitGroup(kit);
  g.name = `map-props-${theme}`;
  return g;
}

/** Ready-made perimeter dressing: trees + lamps alternating outside the
 *  wall, one banner mid-side facing in, tyre stacks at the corners.
 *  half = HALF (1360). Spacing half/4: chhote arena par bhi kinara bhara
 *  lage. ~44 props, still ~6 draw calls (merged). */
export function defaultPerimeterProps(theme: MapThemeId, half = 1360): PropPlacement[] {
  const out: PropPlacement[] = [], off = half + 185, step = Math.round(half / 4);
  for (let side = 0; side < 4; side++) {
    const rotY = -side * Math.PI / 2; // local +Z faces arena centre on every side
    for (let t = -3 * step; t <= 3 * step; t += step) {
      if (t === 0) continue; // banner spot
      const kind: PropKind = ((t / step + side) % 2 === 0) ? "tree" : "lamp";
      const x = side === 0 ? t : side === 1 ? off : side === 2 ? -t : -off;
      const z = side === 0 ? -off : side === 1 ? t : side === 2 ? off : -t;
      /* y=-6: perimeter floor (WORLD) ke bahar hai, neeche water y=-6 hai —
         y=0 par saare props paani ke 6 upar float karte the */
      out.push({ kind, x, z, y: -6, rotY, scale: 0.82 });
    }
    const bx = side === 1 ? off : side === 3 ? -off : 0;
    const bz = side === 0 ? -off : side === 2 ? off : 0;
    out.push({ kind: "banner", x: bx, z: bz, y: -6, rotY, scale: 0.72, /* 0.85 par panel kinara +-255, bagal tree (340, canopy r~103) se overlap */ text: theme === "candy" ? "SUGAR S-CURVE" : theme === "desert" ? "CANYON CROSS" : "FROST RING" });
    const cx = (side === 0 || side === 1) ? off : -off;
    const cz = (side === 1 || side === 2) ? off : -off;
    out.push({ kind: "tyres", x: cx, z: cz, y: -6, rotY, scale: 0.9 });
    out.push({ kind: "cone", x: cx * 0.94, z: cz, y: -6, scale: 0.92 });
    out.push({ kind: "cone", x: cx, z: cz * 0.94, y: -6, scale: 0.92 });
  }
  return out;
}

/* single-prop convenience builders (same merged-parts path) */
const one = (theme: MapThemeId, kind: PropKind, variant = 0) =>
  buildMapProps(theme, [{ kind, x: 0, z: 0, variant }]);
export const buildTree = (theme: MapThemeId = "snow", variant = 0) => one(theme, "tree", variant);
export const buildLamp = (theme: MapThemeId = "snow") => one(theme, "lamp");
export const buildBanner = (theme: MapThemeId = "snow", text = "KART SMASH RIDGE") =>
  buildMapProps(theme, [{ kind: "banner", x: 0, z: 0, text }]);
export const buildTyreStack = (variant = 0) => one("snow", "tyres", variant);
export const buildCone = () => one("snow", "cone");
export const buildLandmark = (theme: MapThemeId = "snow", variant = 0) => one(theme, "landmark", variant);
export const buildArch = (theme: MapThemeId = "snow") => one(theme, "arch");
export const buildCrateCluster = (theme: MapThemeId = "snow") => one(theme, "crate");

/** Interior landmark placements for integrator: pass the hiding-block tops
 *  (or any off-drive-line spots) and this cycles landmark/arch/crate so the
 *  arena interior gets theme identity + cover dressing in ONE merged group.
 *  Spots are {x,z} with optional y (block top), scale, rotY. Arches are only
 *  emitted when a spot sets kind:"arch" explicitly (they span a road), so
 *  block-top spots never get a gateway dumped on them. */
export function interiorLandmarkProps(
  theme: MapThemeId,
  spots: { x: number; z: number; y?: number; scale?: number; rotY?: number;
           kind?: "landmark" | "arch" | "crate" }[],
): PropPlacement[] {
  return spots.map((s, i) => ({
    kind: s.kind ?? (i % 3 === 2 ? "crate" : "landmark"),
    x: s.x, z: s.z, y: s.y ?? 0,
    scale: s.scale ?? (s.kind === "arch" ? 1 : 0.72),
    rotY: s.rotY ?? Math.atan2(-s.x, -s.z),
    variant: i,
  }));
}

/* ------------------------------------------------------------- gift box */

/** Premium gift/weapon box, 2 draw calls. Body = giftFaceTexture on every
 *  face; trim (lid, ribbons, gold edges, bow, studs) merges into one
 *  vertex-coloured mesh. Drop-in for pickupItem():
 *    return buildGiftBox({ kind: isGift ? "surprise" : "weapon" });
 *  and set holder bob around GIFT_HOLDER_Y. Delete the old "?" sprite —
 *  the face texture carries a bigger, sharper ?. Spin/bob stay in sync(). */
export function buildGiftBox(opts: {
  kind?: "surprise" | "weapon"; size?: number; halo?: boolean;
} = {}): THREE.Group {
  const kind = opts.kind ?? "surprise", S = opts.size ?? GIFT_BOX_SIZE;
  const gold = "#F5B921", ribbon = kind === "surprise" ? "#FF3355" : "#FFC400";
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(S, S, S),
    cached(`gift|${kind}`, () => new THREE.MeshStandardMaterial({
      map: giftFaceTexture(kind), roughness: 0.34, metalness: 0.12,
      emissive: new THREE.Color(kind === "surprise" ? "#6D28D9" : "#F0441E"),
      emissiveIntensity: 0.14 })));
  body.name = "gift-body";
  group.add(body);

  const trim = new Parts(), I = new THREE.Matrix4();
  const lidY = S / 2 + S * 0.07;
  trim.add(I, GEO.box, gold, 0, lidY, 0, 0, 0, 0, S * 1.1, S * 0.15, S * 1.1);          // lid slab
  trim.add(I, GEO.box, ribbon, 0, lidY + S * 0.078, 0, 0, 0, 0, S * 1.12, S * 0.03, S * 0.2); // lid ribbon
  trim.add(I, GEO.box, ribbon, 0, lidY + S * 0.078, 0, 0, 0, 0, S * 0.2, S * 0.03, S * 1.12);
  for (let i = 0; i < 4; i++) { /* twin side ribbons flanking the ? medallion */
    const a = i * Math.PI / 2, dx = Math.sin(a), dz = Math.cos(a);
    for (const off of [-0.33, 0.33])
      trim.add(I, GEO.box, ribbon,
        dx * (S / 2 + 2) + dz * off * S, 0, dz * (S / 2 + 2) - dx * off * S,
        0, a, 0, S * 0.11, S * 1.0, 5);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                                  // gold corner bars + studs
    trim.add(I, GEO.box, gold, sx * S / 2, 0, sz * S / 2, 0, Math.PI / 4, 0, S * 0.07, S * 1.02, S * 0.07);
    trim.add(I, GEO.sph, "#FFE27A", sx * S / 2, -S / 2, sz * S / 2, 0, 0, 0, S * 0.11, S * 0.11, S * 0.11);
  }
  trim.add(I, GEO.box, gold, 0, -S / 2 - 2, 0, 0, 0, 0, S * 1.04, S * 0.06, S * 1.04);  // base plinth
  for (const sd of [-1, 1])                                                              // bow loops
    trim.add(I, GEO.torus, ribbon, sd * S * 0.22, lidY + S * 0.22, 0,
      -0.35, sd * 0.5, sd * 0.65, S * 0.44, S * 0.36, S * 0.44);
  trim.add(I, GEO.sph, gold, 0, lidY + S * 0.2, 0, 0, 0, 0, S * 0.2, S * 0.16, S * 0.2); // knot
  const trimMesh = trim.build(cached("gift-trim", () => new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.32, metalness: 0.35 })));
  if (trimMesh) { trimMesh.name = "gift-trim"; group.add(trimMesh); }

  if (opts.halo) { /* optional ground ring; off by default (extra draw) */
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(S * 0.72, S * 0.86, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.75,
        side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -S / 2 - 14;
    group.add(ring);
  }
  group.userData = { giftSize: S, holderY: GIFT_HOLDER_Y, kind };
  return group;
}

/* ---------------------------------------------- ground / road / wall runs */

/** Textured arena floor (replaces the single flat floorTexture plane).
 *  repeat 6 => one 1024 tile per ~533 units: detail stays crisp up close. */
export function buildGroundPlane(theme: MapThemeId, size = 2720): THREE.Mesh {
  const rep = Math.max(2, Math.round(size / 533));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), groundMaterial(theme, [rep, rep]));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  m.name = `ground-${theme}`;
  return m;
}

/** Asphalt strip with red/white kerbs. Local: length along +Z, width X,
 *  top at y=0. For a deck top: position y=DECK_Y+4, rotY = alongX ? PI/2 : 0,
 *  width = seg width-8, length = seg length. Ramps: tilt rotX by slope. */
export function buildRoadStrip(length: number, width: number, opts: {
  kerbs?: boolean; tint?: string; kerbH?: number;
} = {}): THREE.Group {
  const g = new THREE.Group();
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    asphaltMaterial([1, Math.max(1, Math.round(length / width * 2) / 2)], opts.tint) /* quantized repeat: shared materials */);
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  g.add(road);
  if (opts.kerbs !== false) {
    const kh = opts.kerbH ?? 14;
    for (const sd of [-1, 1]) {
      const kerb = new THREE.Mesh(
        new THREE.BoxGeometry(14, kh, length), /* barrier visual patla: kart side kerb ke andar clip kam dikhe */
        kerbBoxMaterials(length, false));
      /* kerb road edge ke ANDAR flush: bahar rakhne par deck par overhang
         float karta tha aur tunnel mein poora kerb deewar box ke andar
         buried ho jata tha (sirf sliver dikhta) */
      kerb.position.set(sd * (width / 2 - 7), kh / 2 - 2, 0);
      kerb.castShadow = true; kerb.receiveShadow = true;
      g.add(kerb);
    }
  }
  return g;
}

/** Panelled wall run with white top rail. Local: length along X, base y=0.
 *  Outer arena wall: 4 runs of WORLD+96 at +- (HALF+28), rotY per side. */
export function buildWallRun(length: number, height = 92, theme: MapThemeId = "snow"): THREE.Group {
  const g = new THREE.Group();
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(length, height, 56),
    wallBoxMaterials(theme, length, 56)); /* end-face smear fix */
  wall.position.y = height / 2;
  wall.castShadow = true; wall.receiveShadow = true;
  g.add(wall);
  /* rail ek sira 51 chhota: 4 runs ke corner par dono rail top coplanar
     overlap karke z-fight karte the; chhota sira bagal wali rail ke inner
     kinare par exact milta hai (caller length = WORLD+96) */
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(length - 51, 12, 62),
    cached(`wall-rail|${theme}`, () => new THREE.MeshStandardMaterial({
      color: new THREE.Color(WALL_PAL[theme].stripe), roughness: 0.45, metalness: 0.05 })));
  rail.position.set(-25.5, height + 6, 0);
  rail.castShadow = true;
  g.add(rail);
  return g;
}

/** Red/white kerb frame just inside the outer wall (ground-level edge
 *  definition the old baked floor border used to provide). */
export function buildPerimeterKerb(half = 1360): THREE.Group {
  const g = new THREE.Group(), len = half * 2 - 60;
  for (let i = 0; i < 4; i++) {
    /* ek sira 24 chhota (centre -12 shift): corner par dono kerb top
       coplanar overlap z-fight karta tha; bagal wala kerb corner bharta hai */
    const kerb = new THREE.Mesh(
      new THREE.BoxGeometry(len - 24, 16, 18), /* perimeter kerb patla — kart clip kam */
      kerbBoxMaterials(len, true));
    const a = i * Math.PI / 2;
    kerb.position.set(Math.sin(a) * (half - 45) - Math.cos(a) * 12, 6,
      Math.cos(a) * (half - 45) + Math.sin(a) * 12);
    kerb.rotation.y = a;
    kerb.castShadow = true; kerb.receiveShadow = true;
    g.add(kerb);
  }
  return g;
}

/* -------------------------------------------------------- tunnel dressing */

/** Premium tunnel interior dressing: ceiling light strip + cross light bars,
 *  wall guide-light strips, hazard warning stripes along both wall bases,
 *  ceiling beams + wall ribs for depth, glowing exit frames at both ends and
 *  floor edge guide lines. Everything merges into TWO meshes (solid + glow),
 *  so a whole tunnel costs 2 draw calls however long it is.
 *
 *  Local space matches buildRoadStrip: length along +Z, width X, floor y=0.
 *  width = INNER clear width (deewar ke inner faces ke beech), seg width
 *  nahi: seg 360 pass karne par wall strips/ribs/hazard deewar box (inner
 *  face +-167) ke andar buried ho jate the. Page Wd-26 pass karta hai.
 *  Default height 123 = real interior (TUN_Y -135 to roof underside -12);
 *  beams/lights sit at y>=104 so a jumping kart (roof clamp TUN_Y+108)
 *  never visually clips them, and wall strips are flush (<=8 units proud)
 *  so drive lines and wall collision are untouched. No collision added.
 *
 *  Integrator (page.tsx, tunnel seg branch — do NOT add to the fading roof
 *  group, the lights must stay visible from inside):
 *    const dress: THREE.Group[] = [];              // before the segs loop
 *    // inside `else if (s.k === "tunnel")`, after the road strip:
 *    const d = buildTunnelDressing(id, L, Wd - 26); // inner clear width
 *    d.position.set(s.x, TUN_Y, s.z);
 *    d.rotation.y = alongX ? Math.PI / 2 : 0;
 *    dress.push(d);
 *    // after the mergeStatic calls, before `return G`:
 *    dress.forEach((d) => G.add(d));               // stays out of the merge */
export function buildTunnelDressing(
  theme: MapThemeId, length: number, width: number, height = 123,
): THREE.Group {
  const accent = THEME_ACCENT[theme];
  const dark = theme === "desert" ? "#4A3220" : theme === "candy" ? "#571C3D" : "#2B2F52";
  const kit = newKit(), I = new THREE.Matrix4();
  const hw = width / 2, hl = length / 2, ceil = height - 6;

  /* ceiling: continuous centre light strip + housing */
  kit.solid.add(I, GEO.box, dark, 0, ceil + 3, 0, 0, 0, 0, 64, 8, length);
  kit.glow.add(I, GEO.box, "#FFF3C4", 0, ceil - 2, 0, 0, 0, 0, 44, 5, length - 30);
  /* ceiling side light strips (accent) */
  for (const sd of [-1, 1]) {
    kit.solid.add(I, GEO.box, dark, sd * (hw - 46), ceil + 2, 0, 0, 0, 0, 30, 7, length);
    kit.glow.add(I, GEO.box, accent, sd * (hw - 46), ceil - 3, 0, 0, 0, 0, 20, 4, length - 30);
  }

  /* beams + wall ribs + cross light bars, every ~280 units */
  const bays = Math.max(1, Math.round(length / 280));
  for (let i = 0; i <= bays; i++) {
    const z = -hl + (i / bays) * length;
    if (i > 0 && i < bays) { /* interior beam (ends get the exit frame) */
      kit.solid.add(I, GEO.box, dark, 0, ceil - 4, z, 0, 0, 0, width, 13, 22);
      kit.glow.add(I, GEO.box, "#FFF3C4", 0, ceil - 12, z, 0, 0, 0, width * 0.62, 4, 12);
      for (const sd of [-1, 1]) /* rib down each wall */
        kit.solid.add(I, GEO.box, dark, sd * (hw - 4), (ceil - 10) / 2, z, 0, 0, 0, 8, ceil - 10, 20);
    }
  }

  for (const sd of [-1, 1]) {
    /* wall guide-light strip (accent) + thin white strip below it */
    kit.glow.add(I, GEO.box, accent, sd * (hw - 3), 80, 0, 0, 0, 0, 5, 9, length - 24);
    kit.glow.add(I, GEO.box, "#FFFFFF", sd * (hw - 3), 68, 0, 0, 0, 0, 5, 4, length - 24);
    /* hazard warning stripes along the wall base, alternating yellow/black
       diagonal bars (rotated in the wall plane) */
    const n = Math.max(2, Math.floor(length / 72));
    for (let i = 0; i < n; i++) {
      const z = -hl + 36 + i * 72;
      /* y=24: rotated bar ka neeche wala corner y~0 par (20 par floor ke
         ~4 neeche dhans jata tha) */
      kit.solid.add(I, GEO.box, i % 2 ? "#16181F" : "#FFC400",
        sd * (hw - 3), 24, z, sd * 0.62, 0, 0, 5, 30, 40);
    }
    /* floor edge guide line on the asphalt, inside the kerb */
    kit.glow.add(I, GEO.box, accent, sd * (hw - 46), 3, 0, 0, 0, 0, 9, 3, length - 40);
  }

  /* glowing exit frames at both ends: posts + top bar + hazard corners */
  for (const ez of [-1, 1]) {
    const z = ez * (hl - 12);
    for (const sd of [-1, 1]) {
      kit.solid.add(I, GEO.box, dark, sd * (hw - 9), ceil / 2, z, 0, 0, 0, 18, ceil, 18);
      kit.glow.add(I, GEO.box, "#7CFFB2", sd * (hw - 20), ceil / 2, z, 0, 0, 0, 6, ceil - 14, 8);
      kit.solid.add(I, GEO.box, "#FFC400", sd * (hw - 9), 16, z, 0, 0, 0, 20, 32, 20); /* w20: inner face post se 1 proud, coplanar z-fight nahi */
      kit.solid.add(I, GEO.box, "#16181F", sd * (hw - 9), 16, z, 0.62, 0, 0, 22, 12, 34); /* w22: peele block se 1 aur proud, teeno face alag plane par */
    }
    kit.solid.add(I, GEO.box, dark, 0, ceil - 2, z, 0, 0, 0, width, 16, 18);
    kit.glow.add(I, GEO.box, "#7CFFB2", 0, ceil - 13, z, 0, 0, 0, width - 36, 6, 8);
  }

  const g = kitGroup(kit, false); /* andar ki dressing sun shadow cast na kare */
  g.name = `tunnel-dressing-${theme}`;
  return g;
}
