/* Kart Smash Ridge — sculpted procedural gift boxes, same language as racers.ts.
   Glossy clearcoat paint, bevelled extruded shell, capsule ribbon, torus bow,
   canvas emblem. Self-contained: only depends on `three`. Drop-in for page.tsx:
   ground plane y=0, box ~59 wide at scale 1 (kart is ~120 wide), never blocks road, nose/emblem faces +Z.
   Animate: group.position.y = hover, group.rotation.y spin, lid pop on loot,
   sparkles[] pulse, ring material opacity pulse.                          */
import * as THREE from "three";

export type GiftBoxMeta = {
  name: string; paint: string; paintDark: string; ribbon: string; glow: string;
};
export const GIFT_BOXES: GiftBoxMeta[] = [
  { name: "ROYAL DROP",   paint: "#7C3AED", paintDark: "#4C1D95", ribbon: "#F5B921", glow: "#FFD94D" },
  { name: "INFERNO DROP", paint: "#201016", paintDark: "#0E0709", ribbon: "#FF6A00", glow: "#FF8A00" },
  { name: "CYBER DROP",   paint: "#EAF6FF", paintDark: "#A9CFEA", ribbon: "#00D5FF", glow: "#38E8FF" },
  { name: "BLOSSOM DROP", paint: "#FF8FBE", paintDark: "#E75496", ribbon: "#FFF0F7", glow: "#FFB7D1" },
  { name: "REPAIR DROP",  paint: "#D92038", paintDark: "#7F1D1D", ribbon: "#FFFFFF", glow: "#FF4757" },
];

export type BuiltGiftBox = {
  group: THREE.Group; lid: THREE.Group; bow: THREE.Group;
  ring: THREE.Mesh; sparkles: THREE.Mesh[]; meta: GiftBoxMeta;
};

/* ---------------- helpers (same as racers.ts) ---------------- */
const cache = new Map<string, THREE.Material>();
function gloss(color: string, rough = 0.32, metal = 0.08, emissive = 0): THREE.MeshPhysicalMaterial {
  const key = `g|${color}|${rough}|${metal}|${emissive}`;
  let m = cache.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color), roughness: rough, metalness: metal,
      clearcoat: 0.85, clearcoatRoughness: 0.22,
      emissive: new THREE.Color(color), emissiveIntensity: emissive,
    });
    cache.set(key, m);
  }
  return m;
}
function basic(color: string): THREE.MeshBasicMaterial {
  const key = `b|${color}`;
  let m = cache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) { m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }); cache.set(key, m); }
  return m;
}
type V3 = [number, number, number];
function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
             pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}
const sph = (r: number) => new THREE.SphereGeometry(r, 24, 18);
const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 16);
const cyl = (rt: number, rb: number, h: number, seg = 24) => new THREE.CylinderGeometry(rt, rb, h, seg);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tor = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 12, 40, arc);

/* bevelled rounded-rect prism (extruded shape, like the kart shell) */
function roundedPrism(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const s = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: d - r, bevelEnabled: true,
    bevelThickness: r / 2, bevelSize: r / 2, bevelSegments: 5, curveSegments: 14 });
  geo.translate(0, 0, -(d - r) / 2); return geo;
}

/* glowing "?" emblem decal (canvas, like racer emblems) */
function emblemTexture(glow: string, ring: string, glyph = "?"): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"); if (!g) return null;
  g.translate(128, 128);
  g.beginPath(); g.arc(0, 0, 104, 0, 7); g.fillStyle = "rgba(10,14,28,0.88)"; g.fill();
  g.lineWidth = 13; g.strokeStyle = ring; g.stroke();
  g.beginPath(); g.arc(0, 0, 86, 0, 7); g.lineWidth = 4; g.strokeStyle = glow; g.stroke();
  g.font = `900 ${glyph === "+" ? 210 : 172}px Arial, sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 16; g.strokeStyle = "rgba(10,14,28,0.95)"; g.strokeText(glyph, 0, 10);
  g.fillStyle = glow; g.shadowColor = glow; g.shadowBlur = 18; g.fillText(glyph, 0, 10);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* ============================ buildGiftBox ============================ */
export function buildGiftBox(index: number, glyph = "?"): BuiltGiftBox {
  const idx = ((index % GIFT_BOXES.length) + GIFT_BOXES.length) % GIFT_BOXES.length;
  const M = GIFT_BOXES[idx];
  const group = new THREE.Group(); group.name = `giftbox-${M.name}`;
  /* Compact footprint: page scales x1.18, final lid ~70 wide vs kart ~120,
     so two boxes side by side still leave a clear driving line. */
  const inner = new THREE.Group(); inner.scale.setScalar(0.72); group.add(inner);
  group.userData.footprint = 70; group.userData.roadSafe = true;

  const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(M.paint),
    roughness: 0.15, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12 });
  const paintDark = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(M.paintDark),
    roughness: 0.2, metalness: 0.2, clearcoat: 0.85, clearcoatRoughness: 0.18 });
  const ribbon = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(M.ribbon),
    roughness: 0.16, metalness: 0.35, clearcoat: 0.9,
    emissive: new THREE.Color(M.ribbon), emissiveIntensity: 0.28 });
  const glowMat = basic(M.glow);
  const chrome = gloss("#C9D4E2", 0.16, 0.85);

  /* body: tapered bevelled crate + base plinth + corner studs */
  put(inner, roundedPrism(68, 54, 68, 12), paint, [0, 31, 0]);
  put(inner, roundedPrism(76, 10, 76, 6), paintDark, [0, 6, 0]);
  put(inner, cap(2.2, 58), glowMat, [0, 12, 35], [1, 1, 1], [0, 0, Math.PI / 2]); /* front light strip */
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    put(inner, sph(5.2), chrome, [sx * 31, 12, sz * 31]);          /* corner feet */
    put(inner, cap(3.4, 40), paintDark, [sx * 33, 32, sz * 33]);   /* corner pillars */
  }
  /* side panel insets */
  for (const sd of [-1, 1]) {
    put(inner, roundedPrism(44, 34, 4, 8), paintDark, [sd * 34.5, 32, 0], [1, 1, 1], [0, Math.PI / 2, 0]);
    put(inner, sph(4), glowMat, [sd * 37, 32, 0]);
  }

  /* ribbon cross wrapping the body (capsule bands, glossy) */
  for (const rotY of [0, Math.PI / 2]) {
    const band = new THREE.Group(); band.rotation.y = rotY; inner.add(band);
    put(band, box(17, 56, 3.5), ribbon, [0, 31, 34.5]);
    put(band, box(17, 56, 3.5), ribbon, [0, 31, -34.5]);
    put(band, cap(1.7, 48), glowMat, [-8.5, 31, 36]);   /* ribbon edge light */
    put(band, cap(1.7, 48), glowMat, [8.5, 31, 36]);
  }

  /* lid: wider bevelled slab + rim light + ribbon over the top */
  const lid = new THREE.Group(); lid.position.y = 58; inner.add(lid);
  put(lid, roundedPrism(78, 15, 78, 9), paint, [0, 7, 0]);
  put(lid, roundedPrism(82, 5, 82, 5), paintDark, [0, 1, 0]);
  for (const rotY of [0, Math.PI / 2]) {
    const band = new THREE.Group(); band.rotation.y = rotY; lid.add(band);
    put(band, box(17, 3.5, 80), ribbon, [0, 15, 0]);
    put(band, box(17, 15, 3.5), ribbon, [0, 7, 39.5]);
    put(band, box(17, 15, 3.5), ribbon, [0, 7, -39.5]);
  }

  /* bow: two torus loops + tails + glowing centre knot */
  const bow = new THREE.Group(); bow.position.y = 76; inner.add(bow);
  for (const sd of [-1, 1]) {
    put(bow, tor(15, 5.6), ribbon, [sd * 19, 9, 0], [1.35, 0.78, 0.55], [-0.15, sd * 0.3, sd * -0.62]);
    put(bow, cap(4.6, 20), ribbon, [sd * 20, -6, 4], [1, 1, 0.55], [0.35, 0, sd * 0.65]); /* tail */
    put(bow, sph(3.2), glowMat, [sd * 27, -16, 8]);
  }
  put(bow, sph(9), ribbon, [0, 5, 0], [1.15, 0.85, 0.9]);
  put(bow, sph(5), glowMat, [0, 6, 6]);

  /* "?" emblem chaaro taraf — box ghoomta hai, side-on par bhi ? saaf dikhe */
  const tex = emblemTexture(M.glow, M.ribbon, glyph);
  if (tex) {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    for (const sd of [1, -1]) {
      put(inner, new THREE.CircleGeometry(23, 36), mat, [0, 32, sd * 38.8], [1, 1, 1],
          sd > 0 ? [0, 0, 0] : [0, Math.PI, 0]);
      put(inner, new THREE.CircleGeometry(23, 36), mat, [sd * 38.8, 32, 0], [1, 1, 1],
          [0, sd * Math.PI / 2, 0]);
    }
  }

  /* ground glow ring + sparkles (pulse in the game loop) */
  const ring = put(inner, tor(52, 2.6), new THREE.MeshBasicMaterial({
    color: new THREE.Color(M.glow), transparent: true, opacity: 0.85 }),
    [0, 2, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  ring.castShadow = false;
  const sparkles: THREE.Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const s = put(inner, new THREE.OctahedronGeometry(i % 2 ? 3 : 4.4), glowMat,
      [Math.cos(a) * 50, 18 + (i % 3) * 22, Math.sin(a) * 50]);
    s.castShadow = false; sparkles.push(s);
  }
  return { group, lid, bow, ring, sparkles, meta: M };
}

/* Idle animation for non-merged instances. Gentle bob + slow spin + lid/bow
   breathing + sparkle orbit; footprint never grows, so road stays clear.
   Merged/cloned pickups in page.tsx keep their holder bob/spin instead. */
export function animateGiftBox(b: BuiltGiftBox, time: number, phase = 0): void {
  const t = time + phase;
  b.group.position.y = Math.sin(t * 2.6) * 4;
  b.group.rotation.y = t * 0.9;
  b.lid.position.y = 58 + Math.sin(t * 3.2) * 2.2;
  b.lid.rotation.z = Math.sin(t * 2.2) * 0.045;
  b.bow.rotation.y = Math.sin(t * 1.8) * 0.16;
  const ringMat = b.ring.material as THREE.MeshBasicMaterial;
  ringMat.opacity = 0.62 + Math.sin(t * 4) * 0.23;
  const rs = 1 + Math.sin(t * 4) * 0.05;
  b.ring.scale.set(rs, rs, 1);
  b.sparkles.forEach((sp, i) => {
    const a = (i / b.sparkles.length) * Math.PI * 2 + t * 1.4;
    sp.position.set(Math.cos(a) * 50, 30 + Math.sin(t * 3 + i * 1.7) * 14, Math.sin(a) * 50);
    sp.rotation.y = t * 3 + i;
    const sc = 0.8 + Math.sin(t * 5 + i * 2.1) * 0.25;
    sp.scale.setScalar(sc);
  });
}
