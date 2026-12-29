/* Kart Smash Ridge — sculpted procedural racers (demo2 lineup, exact).
   NOVA monkey / BLAZE fox / PIXEL robot / DASH bunny / TURBO cat / VORTEX dragon.
   Self-contained: only depends on `three`. No page.tsx edits needed to use it.

   Conventions match the existing buildKart in page.tsx so it is a drop-in:
   - nose faces +Z, ground plane y=0, kart ~170 long / ~120 wide
   - rear wheels r=29 at (±50, -30), front wheels r=17.5 at (±39, +29)
   - driver meshes are named "driver" (mergeStatic category / octo toggle)
   - wheels spin around local X inside pivots; frontPivots steer around Y
   - paint[0..2] = [paint, paintDark, accentGlow] for garage recolour
   - flames[] are hidden additive boost cones at the exhausts            */
import * as THREE from "three";

export type RacerMeta = {
  name: string; kart: string; paint: string; paintDark: string; accent: string;
  head: string; face: string; earIn: string; suit: string; suitD: string;
  trim: string; hand: string; iris: string; cheek: string;
};
export const RACERS: RacerMeta[] = [
  { name: "NOVA", kart: "ROYAL GT", paint: "#7C3AED", paintDark: "#4C1D95", accent: "#F5B921",
    head: "#8B7CF0", face: "#F6D7F2", earIn: "#FFB7D1", suit: "#6D28D9", suitD: "#3B1470",
    trim: "#F5B921", hand: "#EFE9FF", iris: "#4C1D95", cheek: "#FF9DB0" },
  { name: "BLAZE", kart: "INFERNO GT", paint: "#201016", paintDark: "#0E0709", accent: "#FF6A00",
    head: "#F97316", face: "#FFF3E0", earIn: "#7C2D12", suit: "#221419", suitD: "#0F0A0C",
    trim: "#FF3D00", hand: "#FFE8C7", iris: "#92400E", cheek: "#FB923C" },
  { name: "PIXEL", kart: "CYBER X1", paint: "#EAF6FF", paintDark: "#A9CFEA", accent: "#00D5FF",
    head: "#F7FBFF", face: "#0B1626", earIn: "#00D5FF", suit: "#E8F4FF", suitD: "#9FC6E8",
    trim: "#00D5FF", hand: "#DFF4FF", iris: "#38E8FF", cheek: "#67E8F9" },
  { name: "DASH", kart: "VELOCITY R", paint: "#FFC400", paintDark: "#C98F00", accent: "#111827",
    head: "#FFD21A", face: "#FFF8D6", earIn: "#FFEDB0", suit: "#FFC400", suitD: "#111827",
    trim: "#111827", hand: "#FFF3B0", iris: "#6B3E02", cheek: "#FDBA74" },
  { name: "TURBO", kart: "BLOSSOM S", paint: "#FF8FBE", paintDark: "#E75496", accent: "#FFF0F7",
    head: "#FFA8CC", face: "#FFF0F7", earIn: "#FFC7DE", suit: "#FF7EB6", suitD: "#D63D84",
    trim: "#FFFFFF", hand: "#FFE4F1", iris: "#1D6FE0", cheek: "#FF7FA8" },
  { name: "VORTEX", kart: "PHANTOM V8", paint: "#16241B", paintDark: "#070D09", accent: "#39FF6A",
    head: "#3ECF4E", face: "#DCF8C6", earIn: "#A7E83C", suit: "#122016", suitD: "#060B07",
    trim: "#39FF6A", hand: "#B9F2A0", iris: "#92400E", cheek: "#6EE7B7" },
];

export type BuiltRacer = {
  group: THREE.Group; body: THREE.Group; driver: THREE.Group; head: THREE.Group;
  wheels: THREE.Group[]; frontPivots: THREE.Group[];
  paint: THREE.Material[]; flames: THREE.Mesh[]; meta: RacerMeta;
};

/* ---------------- material / mesh helpers ---------------- */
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
             pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0], name = ""): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true; if (name) m.name = name;
  parent.add(m); return m;
}
const sph = (r: number) => new THREE.SphereGeometry(r, 28, 22);
const cone = (r: number, h: number, seg = 16) => new THREE.ConeGeometry(r, h, seg);
const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 16);
const cyl = (rt: number, rb: number, h: number, seg = 20) => new THREE.CylinderGeometry(rt, rb, h, seg);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tor = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 12, 36, arc);
/* capsule stretched between two points (arms / legs / struts) */
function limb(parent: THREE.Object3D, a: V3, b: V3, r: number, mat: THREE.Material, name = "") {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va), len = Math.max(1, dir.length() - r * 1.2);
  const m = new THREE.Mesh(cap(r, len), mat);
  m.position.copy(va.clone().add(vb).multiplyScalar(0.5));
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true; if (name) m.name = name; parent.add(m); return m;
}

/* ---------------- canvas emblem / livery decals ---------------- */
function emblemTexture(idx: number, accent: string, label: string): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"); if (!g) return null;
  g.clearRect(0, 0, 256, 256); g.translate(128, 118);
  g.fillStyle = accent; g.strokeStyle = accent; g.lineJoin = "round";
  if (idx === 0) { /* crown */
    g.beginPath(); g.moveTo(-62, 34); g.lineTo(-70, -34); g.lineTo(-28, 2); g.lineTo(0, -52);
    g.lineTo(28, 2); g.lineTo(70, -34); g.lineTo(62, 34); g.closePath(); g.fill();
    g.fillRect(-62, 44, 124, 16);
    for (const x of [-70, 0, 70]) { g.beginPath(); g.arc(x, x === 0 ? -62 : -44, 11, 0, 7); g.fill(); }
  } else if (idx === 1) { /* flame */
    for (const [s, col] of [[1, "#FF3D00"], [0.66, "#FF8A00"], [0.38, "#FFD400"]] as const) {
      g.fillStyle = col; g.beginPath();
      g.moveTo(0, -78 * s); g.bezierCurveTo(52 * s, -18 * s, 58 * s, 30 * s, 26 * s, 58 * s);
      g.bezierCurveTo(8 * s, 74 * s, -34 * s, 70 * s, -46 * s, 34 * s);
      g.bezierCurveTo(-56 * s, 2 * s, -22 * s, -26 * s, 0, -78 * s); g.fill();
    }
  } else if (idx === 2) { /* pixel blocks */
    const cells = [[-1, -1], [0, -1], [1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1]];
    for (const [x, y] of cells) g.fillRect(x * 42 - 18, y * 42 - 18, 36, 36);
  } else if (idx === 3) { /* lightning */
    g.beginPath(); g.moveTo(22, -84); g.lineTo(-38, 14); g.lineTo(-2, 14);
    g.lineTo(-24, 84); g.lineTo(44, -16); g.lineTo(4, -16); g.closePath(); g.fill();
  } else if (idx === 4) { /* heart + blossom dots */
    g.beginPath(); g.moveTo(0, 66);
    g.bezierCurveTo(-86, 6, -58, -70, -24, -70); g.bezierCurveTo(-6, -70, 0, -54, 0, -44);
    g.bezierCurveTo(0, -54, 6, -70, 24, -70); g.bezierCurveTo(58, -70, 86, 6, 0, 66); g.fill();
    g.fillStyle = "#FF5C9E";
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 - 1.57;
      g.beginPath(); g.arc(Math.cos(a) * 15, -8 + Math.sin(a) * 15, 10, 0, 7); g.fill(); }
  } else { /* vortex swirl */
    g.lineWidth = 17; g.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.arc(0, 0, 56 - i * 4, i * 2.1, i * 2.1 + 3.6); g.stroke();
    }
    g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill();
  }
  g.fillStyle = accent; g.font = "900 30px Arial, sans-serif";
  g.textAlign = "center"; g.fillText(label, 0, 112);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* ============================ buildRacer ============================ */
export function buildRacer(index: number): BuiltRacer {
  const idx = ((index % 6) + 6) % 6;
  const R = RACERS[idx];
  const group = new THREE.Group(); group.name = `racer-${R.name}`;
  const body = new THREE.Group(); group.add(body);

  /* glossy showroom paint (fresh per racer so garage recolour is safe) */
  const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(R.paint),
    roughness: 0.14, metalness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12 });
  const paintDark = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(R.paintDark),
    roughness: 0.2, metalness: 0.2, clearcoat: 0.85, clearcoatRoughness: 0.18 });
  const accent = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(R.accent),
    roughness: 0.16, metalness: 0.35, clearcoat: 0.9,
    emissive: new THREE.Color(R.accent), emissiveIntensity: idx === 3 ? 0.02 : 0.22 });
  const chrome = gloss("#C9D4E2", 0.16, 0.85);
  const darkMetal = gloss("#232B38", 0.34, 0.55);
  const tyre = gloss("#1B2230", 0.88, 0.02);

  /* ---------- sculpted kart shell: extruded side profile, bevelled ---------- */
  {
    const p = new THREE.Shape(); /* x = forward, y = up */
    p.moveTo(86, 12);
    p.quadraticCurveTo(88, 23, 66, 29);          /* rounded nose tip */
    p.quadraticCurveTo(40, 36, 14, 35);          /* hood sweep */
    p.quadraticCurveTo(-6, 34, -18, 30);         /* cockpit dip */
    p.quadraticCurveTo(-44, 36, -62, 33);        /* rear deck */
    p.quadraticCurveTo(-76, 29, -74, 17);
    p.quadraticCurveTo(-72, 8, -54, 7);
    p.lineTo(60, 6); p.quadraticCurveTo(84, 6, 86, 12);
    const geo = new THREE.ExtrudeGeometry(p, { depth: 50, bevelEnabled: true,
      bevelThickness: 9, bevelSize: 7, bevelSegments: 6, curveSegments: 18 });
    geo.translate(0, 0, -25);
    put(body, geo, paint, [0, 0, 0], [1, 1, 1], [0, -Math.PI / 2, 0]);
    /* tapered nose cone over the hood (lathe, squashed) */
    const nosePts = [new THREE.Vector2(2, 0), new THREE.Vector2(15, 8), new THREE.Vector2(21, 26),
      new THREE.Vector2(23, 46), new THREE.Vector2(18, 62), new THREE.Vector2(8, 72)];
    put(body, new THREE.LatheGeometry(nosePts, 26), paint, [0, 18, 86], [1.25, 0.62, 1], [-Math.PI / 2, 0, 0]);
    /* centre hood stripe + splitter + diffuser */
    put(body, sph(22), accent, [0, 31, 46], [0.34, 0.2, 1.65]);
    put(body, cap(6.5, 62), paintDark, [0, 7, 80], [1, 1, 1.5], [0, 0, Math.PI / 2]);
    for (let i = -2; i <= 2; i++)
      put(body, box(3, 15, 22), paintDark, [i * 13, 12, -68], [1, 1, 1], [0.3, 0, 0]);
    /* cockpit tub rim + seat */
    put(body, tor(27, 5), paintDark, [0, 36, -16], [1.05, 0.55, 1.25], [Math.PI / 2, 0, 0]);
    put(body, cap(17, 20), gloss("#1E2735", 0.6), [0, 40, -42], [1.05, 1, 0.4], [-0.22, 0, 0]);
    put(body, cap(18, 10), gloss("#2A3648", 0.6), [0, 27, -18], [1, 0.55, 1], [Math.PI / 2, 0, 0]);
    put(body, cap(4, 30), accent, [0, 52, -47], [1, 1, 1], [0, 0, Math.PI / 2]); /* seat top trim */
  }
  /* side pods, fenders, lights, exhaust trumpets, cannons */
  const flames: THREE.Mesh[] = [];
  for (const sd of [-1, 1]) {
    put(body, cap(14, 34), paint, [sd * 33, 19, -2], [0.85, 1, 1], [Math.PI / 2, 0, 0]);
    put(body, cap(3, 46), accent, [sd * 41, 24, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    put(body, cap(1.9, 34), basic(idx === 3 ? "#FFC400" : R.accent), [sd * 38, 10, 4], [1, 1, 1], [Math.PI / 2, 0, 0]);
    put(body, tor(33, 6, Math.PI), paint, [sd * 50, 29, -30], [1, 1, 1], [0, Math.PI / 2, 0]); /* rear arch */
    put(body, tor(21, 4.6, Math.PI), paint, [sd * 39, 18, 29], [1, 1, 1], [0, Math.PI / 2, 0]); /* front arch */
    put(body, sph(6.4), basic("#FFF3B0"), [sd * 17, 21, 72], [1.25, 0.8, 0.6]);             /* headlight */
    put(body, sph(6), basic("#FF3355"), [sd * 23, 25, -66], [1.4, 0.75, 0.55]);              /* tail light */
    /* upswept exhaust: pipe + lathe trumpet + dark bore */
    limb(body, [sd * 30, 26, -46], [sd * 40, 58, -66], 4.2, chrome);
    const tipPts = [new THREE.Vector2(3.4, 0), new THREE.Vector2(6.8, 6), new THREE.Vector2(9.6, 15),
      new THREE.Vector2(10.4, 24), new THREE.Vector2(8.4, 27)];
    put(body, new THREE.LatheGeometry(tipPts, 22), darkMetal, [sd * 42, 68, -72], [0.82, 0.82, 0.82], [-2.25, 0, 0]);
    put(body, cyl(5, 5, 4), basic("#0B0F1A"), [sd * 43, 71, -72], [1, 1, 1], [0.9, 0, 0]);
    const flame = put(body, cone(5, 26, 12),
      new THREE.MeshBasicMaterial({ color: 0xff8a3c, transparent: true, opacity: 0.5,
        blending: THREE.AdditiveBlending, depthWrite: false }),
      [sd * 44, 74, -88], [1, 1, 1], [-Math.PI / 2 - 0.5, 0, 0]);
    flame.visible = false; flames.push(flame);
    /* side cannon (battle kart) */
    limb(body, [sd * 34, 30, -8], [sd * 36, 29, 14], 3.2, chrome);
    put(body, cyl(6.4, 6.4, 9, 16), darkMetal, [sd * 36, 29, 19], [1, 1, 1], [Math.PI / 2, 0, 0]);
    put(body, cyl(4.4, 4.4, 3, 14), basic("#0B0F1A"), [sd * 36, 29, 24], [1, 1, 1], [Math.PI / 2, 0, 0]);
    put(body, sph(9.5), paint, [sd * 33, 30, -10]);
  }
  /* rear wing: airfoil blade + struts + emblem endplates */
  {
    for (const sd of [-1, 1]) {
      limb(body, [sd * 24, 34, -50], [sd * 26, 64, -58], 3.4, darkMetal);
      put(body, box(3.5, 17, 30), accent, [sd * 48, 70, -60], [1, 1, 1], [-0.16, 0, 0]);
    }
    put(body, cap(9, 84), idx === 2 || idx === 4 ? accent : paintDark,
      [0, 72, -60], [1, 0.3, 1.6], [0, 0, Math.PI / 2]);
    put(body, box(98, 2.6, 8), accent, [0, 75.5, -66], [1, 1, 1], [-0.16, 0, 0]);
  }
  /* per-racer kart emblem sculpture on the nose / spine */
  if (idx === 0) { /* gold crown */
    put(body, cyl(12, 13.5, 6, 20), accent, [0, 36, 50], [1, 1, 1], [0.5, 0, 0]);
    for (let i = -2; i <= 2; i++)
      put(body, cone(3.4, 12, 8), accent, [i * 5.6, 43 - Math.abs(i) * 1.4, 47], [1, 1, 1], [0.45, 0, i * -0.12]);
  } else if (idx === 1) { /* flame tongues */
    for (let i = -2; i <= 2; i++) {
      put(body, cone(4.6 - Math.abs(i) * 0.7, 30 - Math.abs(i) * 4, 10),
        gloss(i % 2 ? "#FF8A00" : "#FF3D00", 0.3, 0.05, 0.35),
        [i * 8.5, 30, 44], [1, 0.55, 1], [Math.PI / 2 + 0.4, 0, 0]);
      put(body, cone(3.6, 20, 10), gloss("#FF6A00", 0.3, 0.05, 0.35),
        [i * 18, 82, -62], [1, 1, 0.5], [-0.3, 0, i * -0.2]);
    }
  } else if (idx === 2) { /* cyan light blades + core */
    for (const sd of [-1, 1])
      put(body, box(3, 3, 56), basic("#00D5FF"), [sd * 16, 30, 34], [1, 1, 1], [0.06, sd * 0.15, 0]);
    put(body, sph(8), basic("#00D5FF"), [0, 31, 58], [1, 0.8, 0.8]);
  } else if (idx === 3) { /* black bolt */
    put(body, box(9, 3, 32), gloss("#111827", 0.3), [3, 34, 46], [1, 1, 1], [0.4, 0.5, 0]);
    put(body, box(7, 2.6, 22), gloss("#111827", 0.3), [-4, 32, 60], [1, 1, 1], [0.4, -0.55, 0]);
  } else if (idx === 4) { /* sakura blossoms */
    for (const [fx, fz] of [[0, 58], [-21, 36], [21, 36], [-36, -4], [36, -4]] as const) {
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2;
        put(body, sph(4.6), gloss("#FFF5FA", 0.45),
          [fx + Math.cos(a) * 4.6, 33, fz + Math.sin(a) * 4.6], [1, 0.38, 1]); }
      put(body, sph(2.3), gloss("#FF5C9E", 0.4), [fx, 34, fz]);
    }
  } else { /* dragon spine spikes */
    for (let i = 0; i < 4; i++)
      put(body, cone(5.4 - i * 0.5, 20 - i * 2, 8), accent,
        [0, 38 - i * 2, 36 - i * 24], [0.7, 1, 1], [-0.45, 0, 0]);
  }
  /* emblem + kart-name decals: nose and both pods */
  {
    const tex = emblemTexture(idx, idx === 3 ? "#111827" : R.accent, R.kart);
    if (tex) {
      const dm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2 });
      const nose = put(body, new THREE.PlaneGeometry(40, 40), dm, [0, 40, 52], [1, 1, 1], [-0.95, 0, 0]);
      nose.renderOrder = 3; nose.castShadow = false;
      for (const sd of [-1, 1]) {
        const side = put(body, new THREE.PlaneGeometry(36, 36), dm,
          [sd * 45.5, 22, -2], [1, 1, 1], [0, sd * Math.PI / 2, 0]);
        side.renderOrder = 3; side.castShadow = false;
      }
    }
  }

  /* ---------- wheels: fat tyre torus + neon ring + spokes + hub ---------- */
  const wheels: THREE.Group[] = [], frontPivots: THREE.Group[] = [];
  for (const [wx, wz, front] of [[-39, 29, 1], [39, 29, 1], [-50, -30, 0], [50, -30, 0]] as const) {
    const r = front ? 17.5 : 29, sd = wx > 0 ? 1 : -1;
    const pivot = new THREE.Group(); pivot.position.set(wx, r, wz); body.add(pivot);
    const wheel = new THREE.Group(); pivot.add(wheel);
    put(wheel, cyl(r - 5, r - 5, 17, 30), tyre, [0, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
    put(wheel, tor(r - 6.5, 7.6), tyre, [0, 0, 0], [1, 1, 1], [0, Math.PI / 2, 0]);
    put(wheel, cyl(r * 0.52, r * 0.52, 18.5, 24), paintDark, [0, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
    put(wheel, tor(r * 0.58, 2.5), accent, [sd * 8.6, 0, 0], [1, 1, 1], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 3; i++)
      put(wheel, box(3, r * 1.05, 5.5), accent, [sd * 8.8, 0, 0], [1, 1, 1], [(i / 3) * Math.PI, 0, 0]);
    put(wheel, cyl(r * 0.3, r * 0.3, 5, 20), gloss("#F8FAFC", 0.25, 0.4),
      [sd * 9.4, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
    put(wheel, sph(4.6), idx === 4 ? gloss("#FF5C9E", 0.35) : darkMetal, [sd * 12, 0, 0]);
    wheels.push(wheel); if (front) frontPivots.push(pivot);
  }

  /* ============================ DRIVER ============================ */
  const driver = new THREE.Group(); driver.name = "driver";
  driver.position.set(0, 0, -4); driver.scale.setScalar(1.08); /* 29 Dec video: driver kart par chhota padta tha, rear view mein dikhta hi nahi tha */ body.add(driver);
  const D = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3,
             scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) =>
    put(driver, geo, mat, pos, scale, rot, "driver");
  const suit = gloss(R.suit, 0.42), suitD = gloss(R.suitD, 0.5),
    trim = gloss(R.trim, 0.3, 0.25), handM = gloss(R.hand, 0.45),
    headM = gloss(R.head, 0.42, 0.03, 0.1),
    faceM = gloss(R.face, 0.46, 0.02, 0.22), earInM = gloss(R.earIn, 0.5);

  /* torso: capsule suit + chest panel + belt + collar */
  D(cap(12.5, 13), suit, [0, 52, -12], [1, 1, 0.88], [0.14, 0, 0]);
  D(cap(9, 9), trim, [0, 53, -2.5], [0.88, 1, 0.42], [0.14, 0, 0]);
  D(tor(12.6, 2.6), suitD, [0, 41, -10], [1, 1, 0.9], [Math.PI / 2 + 0.14, 0, 0]);
  D(tor(9.5, 3.2), trim, [0, 65, -13], [1, 1, 1], [Math.PI / 2 - 0.25, 0, 0]);
  if (idx === 2) D(sph(4), basic("#00D5FF"), [0, 55, 2.5], [1, 1, 0.5]);       /* chest core */
  if (idx === 1) for (let i = -1; i <= 1; i++)                                  /* flame suit trim */
    D(cone(3, 11, 8), gloss("#FF6A00", 0.35, 0.05, 0.3), [i * 7, 47, 1], [1, 1, 0.5], [0.3, 0, i * -0.2]);
  /* arms bent to the wheel, gloves, legs, shoes */
  for (const sd of [-1, 1]) {
    limb(driver, [sd * 13, 60, -12], [sd * 24, 50, -2], 5.4, suit, "driver");
    limb(driver, [sd * 24, 50, -2], [sd * 11, 47, 13], 4.6, suit, "driver");
    D(sph(6.4), trim, [sd * 24, 50, -2]);                                       /* elbow pad */
    D(sph(6.8), handM, [sd * 11, 47, 14], [1, 0.9, 1.1]);                       /* glove */
    limb(driver, [sd * 9, 40, -8], [sd * 13, 33, 10], 6, suitD, "driver");
    limb(driver, [sd * 13, 33, 10], [sd * 12, 28, 24], 5, suitD, "driver");
    D(cap(5.4, 10), gloss(idx === 3 ? "#111827" : "#FFFFFF", 0.35),
      [sd * 12, 27, 29], [1, 0.8, 1], [Math.PI / 2, 0, 0]);                     /* shoe */
    D(box(9, 2.6, 15), trim, [sd * 12, 22.5, 29]);
  }
  /* steering wheel + column */
  limb(driver, [0, 34, 2], [0, 45, 12], 2.6, darkMetal, "driver");
  D(tor(11.5, 3.1), darkMetal, [0, 47, 14], [1, 1, 1], [-0.5, 0, 0]);
  D(sph(4.2), paint, [0, 47, 15]);
  for (const sd of [-1, 1]) D(box(10, 2.4, 2.4), darkMetal, [sd * 5.5, 47, 14.6], [1, 1, 1], [-0.5, 0, sd * 0.15]);

  /* ---------- BIG sculpted head ---------- */
  const head = new THREE.Group(); head.name = "driver";
  head.position.set(0, 82, -8); head.scale.setScalar(0.92); driver.add(head);
  const H = (geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3,
             scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0]) =>
    put(head, geo, mat, pos, scale, rot, "driver");
  H(sph(26), headM, [0, 0, 0], [idx === 0 ? 1.1 : 1.02, 0.98, 0.95]);
  if (idx !== 2) {
    H(sph(22), faceM, [0, -4, 12], [0.8, 0.84, 0.58]);                          /* face plate */
    for (const sd of [-1, 1]) {
      H(sph(9), faceM, [sd * 15, -10, 14], [1, 0.85, 0.7]);                     /* cheeks */
      H(sph(4.4), gloss(R.cheek, 0.55), [sd * 19, -9, 18], [1, 0.65, 0.4]);     /* blush */
    }
  }
  /* ears per species */
  for (const sd of [-1, 1]) {
    if (idx === 0) { /* monkey round ears */
      H(sph(14), headM, [sd * 30, 4, -2], [0.42, 1, 1]);
      H(sph(9), earInM, [sd * 34, 4, 0], [0.3, 1, 1]);
      H(tor(5.5, 1.5), trim, [sd * 34, -13, 0], [1, 1, 1], [0, Math.PI / 2, 0]); /* gold earring */
    } else if (idx === 1 || idx === 4) { /* fox / cat pointy ears */
      H(cone(11, 30, 18), headM, [sd * 19, 28, -3], [1, 1, 0.72], [0, 0, sd * -0.22]);
      H(cone(6, 19, 14), earInM, [sd * 19, 26, 2], [1, 1, 0.5], [0, 0, sd * -0.22]);
      if (idx === 1) H(cone(5, 12, 12), gloss("#2A1408", 0.5), [sd * 22.6, 39, -3], [1, 1, 0.7], [0, 0, sd * -0.22]);
    } else if (idx === 2) { /* robot ear discs */
      H(cyl(10.5, 10.5, 7, 24), gloss("#D7E9F7", 0.25, 0.4), [sd * 29, 1, -2], [1, 1, 1], [0, 0, Math.PI / 2]);
      H(cyl(6, 6, 8.4, 20), basic("#00D5FF"), [sd * 29, 1, -2], [1, 1, 1], [0, 0, Math.PI / 2]);
    } else if (idx === 3) { /* bunny long ears, one flopped */
      const flop = sd > 0 ? -0.3 : -0.06;
      H(cap(8, 52), headM, [sd * 17, 58, -2], [1, 1, 0.62], [0, 0, sd * flop]);
      H(cap(4.6, 42), gloss("#FF8FAB", 0.5), [sd * 17.5, 57, 3], [1, 1, 0.5], [0, 0, sd * flop]);
    } else { /* dragon fin ears */
      H(cone(12, 32, 4), earInM, [sd * 29, 10, -5], [0.32, 1, 1], [0, 0, sd * -0.85]);
      H(cone(9, 24, 4), headM, [sd * 28, -3, -6], [0.32, 1, 1], [0, 0, sd * -1.18]);
    }
  }
  /* eyes: big glossy layered (robot = glowing visor ovals) */
  if (idx === 2) {
    H(sph(23.5), gloss("#0B1626", 0.12, 0.4), [0, 0, 14], [0.94, 0.84, 0.7]);    /* visor */
    /* visor clean, no rim ring */
    for (const sd of [-1, 1]) {
      H(sph(5.6), basic("#38E8FF"), [sd * 10.5, 3, 29], [0.82, 1.4, 0.4]);
      H(sph(1.8), basic("#FFFFFF"), [sd * 12, 7, 31]);
    }
    H(cap(1.7, 9), basic("#38E8FF"), [0, -11, 28.5], [1, 1, 1], [0, 0, Math.PI / 2]);
  } else {
    for (const sd of [-1, 1]) {
      H(sph(10.5), basic("#FFFFFF"), [sd * 11.5, 3, 19], [0.86, 1.22, 0.55]);
      H(sph(6), basic(R.iris), [sd * 11.5, 3, 24.4], [1, 1.22, 0.5]);
      H(sph(3.1), basic("#10131C"), [sd * 11.5, 3, 26.8], [1, 1.28, 0.5]);
      H(sph(1.7), basic("#FFFFFF"), [sd * 13.2, 6.6, 26.6]);
      H(sph(0.9), basic("#FFFFFF"), [sd * 9.6, 0.4, 27]);
      /* upper lid line */
      H(tor(9.4, 1.5, Math.PI), gloss(idx === 1 ? "#7C2D12" : idx === 5 ? "#14532D" : R.head, 0.5),
        [sd * 11.5, 5.5, 21], [0.9, 1.15, 1]);
      if (idx === 1 || idx === 5) /* fierce angled brows */
        H(cap(1.9, 10), gloss(idx === 1 ? "#7C2D12" : "#14532D", 0.5),
          [sd * 11.5, 14.5, 20], [1, 1, 0.7], [0, 0, Math.PI / 2 + sd * 0.45]);
      if (idx === 4) for (let wI = 0; wI < 3; wI++) /* cat whiskers */
        H(cyl(0.55, 0.55, 19, 6), basic("#FFFFFF"),
          [sd * 21, -11 - wI * 3.6, 17], [1, 1, 1], [0, 0, Math.PI / 2 - sd * (0.08 + wI * 0.17)]);
    }
  }
  /* muzzle / snout / mouth per species */
  if (idx === 1) { /* fox pointed muzzle + cheek fur */
    H(cone(13.5, 30, 20), faceM, [0, -13, 23], [1.05, 1, 0.82], [Math.PI / 2 + 0.18, 0, 0]);
    H(sph(4.2), gloss("#1A0E08", 0.3), [0, -15, 35], [1.15, 0.85, 0.8]);
    for (const sd of [-1, 1]) {
      H(cone(7, 20, 12), gloss("#FFF3E0", 0.5), [sd * 24, -14, 6], [0.7, 1, 1], [0, 0, sd * 1.9]);
      H(cone(1.9, 6.5, 8), basic("#FFFFFF"), [sd * 6, -22, 27], [1, 1, 1], [Math.PI, 0, 0]);
    }
  } else if (idx === 5) { /* dragon boxy snout */
    H(cap(11.5, 15), gloss("#7ED957", 0.42), [0, -13, 19], [1.18, 1, 0.85], [Math.PI / 2, 0, 0]);
    H(cap(9, 11), faceM, [0, -21, 17], [1.1, 0.7, 0.8], [Math.PI / 2, 0, 0]);      /* lower jaw */
    H(sph(8), headM, [0, -5, 20], [1.25, 0.6, 0.8]);                            /* brow ridge */
    for (const sd of [-1, 1]) {
      H(sph(3), gloss("#0B3D1E", 0.4), [sd * 6, -9, 30.5]);
      H(cone(2.8, 10, 10), basic("#FFFFFF"), [sd * 10, -24, 26], [1, 1, 1], [Math.PI, 0, 0]);
      H(cone(2.2, 8, 10), basic("#FFFFFF"), [sd * 4.5, -25, 27], [1, 1, 1], [Math.PI, 0, 0]);
      H(cone(3.4, 10, 8), earInM, [sd * 17, -16, 8], [0.6, 1, 1], [0, 0, sd * 2.2]); /* jaw spikes */
    }
  } else if (idx !== 2) {
    H(sph(11.5), faceM, [0, -15, 18], [1.18, 0.8, 0.78]);
    H(sph(3.4), gloss(idx === 4 ? "#F04E92" : idx === 3 ? "#F59E0B" : "#8B5CF6", 0.35),
      [0, -9.5, 27.5], [1.25, 0.8, 0.7]);
    H(tor(6.8, 1.7, Math.PI), basic("#5B2A3A"), [0, -17.5, 26.5], [1, 1, 1], [0, 0, Math.PI]); /* smile */
    if (idx === 3) { /* bunny buck teeth */
      H(box(8.5, 8, 3), basic("#FFFFFF"), [0, -21, 25]);
      H(box(1.2, 8, 3.2), gloss("#D8C9A8", 0.5), [0, -21, 25.2]);
    }
    if (idx === 0) H(sph(5), gloss("#E8A2C8", 0.5), [0, -19, 24], [1.3, 0.7, 0.6]); /* monkey lips */
    if (idx === 4) H(cone(1.6, 5.5, 8), basic("#FFFFFF"), [5, -21, 24], [1, 1, 1], [Math.PI, 0, 0]);
  }
  /* signature accessory */
  if (idx === 0) { /* tilted gold crown + purple tuft */
    for (let i = -1; i <= 1; i++)
      H(cone(5, 17, 10), gloss("#6D28D9", 0.45), [i * 8 - 6, 27, -4], [1, 1, 0.8], [0, 0, i * -0.4]);
    const crown = new THREE.Group(); crown.position.set(11, 27, -2); crown.rotation.z = -0.18;
    crown.name = "driver"; head.add(crown);
    put(crown, cyl(13.5, 15, 8, 24, ), gloss("#F5B921", 0.2, 0.65), [0, 0, 0], [1, 1, 1], [0, 0, 0], "driver");
    put(crown, tor(14.2, 2), gloss("#FFD766", 0.18, 0.65), [0, -4, 0], [1, 1, 1], [Math.PI / 2, 0, 0], "driver");
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * 13, z = Math.sin(a) * 13;
      put(crown, cone(3.6, 12, 8), gloss("#F5B921", 0.2, 0.65), [x, 9, z], [1, 1, 1], [0, 0, 0], "driver");
      put(crown, sph(2.3), gloss("#FFD766", 0.18, 0.65), [x, 16, z], [1, 1, 1], [0, 0, 0], "driver");
      put(crown, sph(2.4), basic(i % 2 ? "#FF4D8D" : "#38E8FF"), [Math.cos(a) * 14.6, 0, Math.sin(a) * 14.6],
        [1, 1, 1], [0, 0, 0], "driver");
    }
  } else if (idx === 1) { /* layered flame hair swept back */
    const cols = ["#E63A00", "#FF6A00", "#FF8A00", "#FFB300"];
    for (let i = 0; i < 7; i++) {
      const t = i - 3;
      H(cone(7.4 - Math.abs(t) * 0.9, 46 - Math.abs(t) * 5, 12),
        gloss(cols[Math.min(3, Math.abs(t))], 0.38, 0.03, 0.42),
        [t * 7, 36, -8 - Math.abs(t) * 1.6], [1, 1, 0.66], [-0.28, 0, t * -0.18]);
    }
    H(cone(6, 34, 12), gloss("#FFD400", 0.38, 0.03, 0.45), [0, 40, -4], [1, 1, 0.6], [-0.18, 0, 0]);
    H(cone(3.6, 22, 10), gloss("#FFF3B0", 0.38, 0.03, 0.5), [0, 38, -1], [1, 1, 0.55], [-0.12, 0, 0]);
  } else if (idx === 2) { /* antenna + glowing orb + head seam */
    H(cyl(2, 2.6, 26, 10), gloss("#164E63", 0.3, 0.5), [0, 36, -3]);
    H(sph(5), gloss("#B9D9F2", 0.25, 0.4), [0, 24, -3]);
    H(sph(8), basic("#38E8FF"), [0, 53, -3]);
    H(sph(2.6), basic("#FFFFFF"), [2.6, 56.5, 2.5]);
    H(tor(28.6, 1.3), basic("#9ADFFF"), [0, 6, 0], [1, 1, 0.96], [Math.PI / 2 - 0.35, 0, 0]);
  } else if (idx === 3) { /* backwards black cap, yellow bolt, rear brim */
    H(new THREE.SphereGeometry(29, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
      gloss("#111827", 0.38), [0, 10, -7], [1.02, 0.8, 0.95], [0.3, 0, 0]);
    H(cap(2.8, 22), gloss("#FFC400", 0.35), [0, 25, -2], [1, 1, 1], [Math.PI / 2 - 0.2, 0, 0]);
    H(cap(6.5, 22), gloss("#111827", 0.4), [0, 15, -33], [1.4, 0.3, 1], [0.25, 0, 0]);
    H(box(5, 10, 2), basic("#FFD400"), [0, 17, 23.5], [1, 1, 1], [0.25, 0, 0.35]);
    H(tor(29.5, 2.2), gloss("#FFC400", 0.35), [0, 15, -3], [1.04, 0.9, 1], [Math.PI / 2 - 0.22, 0, 0]);
  } else if (idx === 4) { /* big bow + sakura flower + hair tuft */
    for (const sd of [-1, 1]) {
      H(sph(11.5), gloss("#FF4E9A", 0.36), [16 + sd * 11.5, 27, 2], [1.3, 0.8, 0.52], [0, sd * 0.3, sd * 0.5]);
      H(sph(6), gloss("#FF8FBE", 0.4), [16 + sd * 11.5, 27, 6], [1.2, 0.65, 0.4], [0, 0, sd * 0.5]);
    }
    H(sph(6.2), gloss("#F04E92", 0.36), [16, 27, 5]);
    H(sph(2.6), basic("#FFD166"), [16, 27, 10.5]);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2;
      H(sph(3.6), gloss("#FFFFFF", 0.45),
        [-19 + Math.cos(a) * 4.8, 19 + Math.sin(a) * 4.8, 15], [1, 1, 0.45]); }
    H(sph(2.7), gloss("#FFD166", 0.45), [-19, 19, 17.5]);
    H(cone(4.5, 13, 10), gloss("#FF7EB6", 0.45), [0, 29, 4], [1, 1, 0.7], [0.3, 0, 0.25]);
  } else { /* dragon head spikes + headphones with glow rings */
    for (let i = 0; i < 4; i++)
      H(cone(5 - i * 0.6, 18 - i * 2.6, 10), gloss("#A7E83C", 0.4),
        [0, 27 - i * 4, 2 - i * 9], [0.7, 1, 1], [-0.4 - i * 0.16, 0, 0]);
    H(tor(30.5, 4), gloss("#0B0F0C", 0.35), [0, 2, -2], [1, 1.05, 1]);
    for (const sd of [-1, 1]) {
      H(cyl(12.5, 12.5, 9, 26), gloss("#0B0F0C", 0.35), [sd * 31, 1, -2], [1, 1, 1], [0, 0, Math.PI / 2]);
      H(tor(8.2, 2), basic("#39FF6A"), [sd * 36, 1, -2], [1, 1, 1], [0, Math.PI / 2, 0]);
      H(sph(3.4), gloss("#39FF6A", 0.3, 0.2, 0.4), [sd * 36.5, 1, -2]);
    }
  }

  return { group, body, driver, head, wheels, frontPivots,
           paint: [paint, paintDark, accent], flames, meta: R };
}
export default buildRacer;
