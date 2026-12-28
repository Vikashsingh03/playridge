/* Kart Smash Ridge — sculpted weapon visuals (PARALLEL I).
   Seeker Rocket / Lob Bomb / Rapid Blaster / Shockwave Ring, mounted on the
   kart + matching projectiles with trails. Same language as racers.ts /
   giftbox.ts: glossy clearcoat paint, bevelled extrusions, lathe trumpets,
   capsule struts, canvas emblems. Self-contained: only depends on `three`.
   No page.tsx edits needed to use it.

   Conventions match buildRacer in racers.ts so mounts are drop-in:
   - nose faces +Z, ground plane y=0, kart ~170 long / ~120 wide
   - buildWeaponMount(kind).group is already offset in kart-local coords:
     add it straight to the kart `body` group, toggle .visible per weapon
   - mount.muzzle is an Object3D at the barrel mouth (getWorldPosition it
     to spawn projectiles / muzzle flash exactly where the eye expects)
   - projectiles face +Z with the trail streaming down -Z, like buildProj
   - animateWeaponMount(mount, t, firing01) drives recoil / barrel spin /
     fuse spark / seeker-eye scan / drum membrane; t is seconds (any clock)
   - trail.update(t, intensity01) animates flame flicker + smoke cycle

   Kinds match page.tsx Weapon ("rocket" | "mine" | "mg" | "dhol");
   "bomb" / "blaster" / "shockwave" are accepted aliases.                  */
import * as THREE from "three";

export type WeaponVisualKind = "rocket" | "mine" | "mg" | "dhol";
export type WeaponAlias = WeaponVisualKind | "bomb" | "blaster" | "shockwave";
export type ProjectileKind = "rocket" | "mine" | "bullet";

export function normalizeWeaponKind(kind: WeaponAlias): WeaponVisualKind {
  if (kind === "bomb") return "mine";
  if (kind === "blaster") return "mg";
  if (kind === "shockwave") return "dhol";
  return kind;
}

export type WeaponVisualMeta = {
  kind: WeaponVisualKind; name: string; color: string; dark: string; glow: string;
};
export const WEAPON_VISUALS: Record<WeaponVisualKind, WeaponVisualMeta> = {
  rocket: { kind: "rocket", name: "SEEKER ROCKET",  color: "#FF5A3C", dark: "#8F2413", glow: "#FFB03C" },
  mine:   { kind: "mine",   name: "LOB BOMB",       color: "#F5B921", dark: "#7A5410", glow: "#FF3355" },
  mg:     { kind: "mg",     name: "RAPID BLASTER",  color: "#FF4D8D", dark: "#7E1B44", glow: "#FF9EC4" },
  dhol:   { kind: "dhol",   name: "SHOCKWAVE RING", color: "#FB923C", dark: "#7C3A0E", glow: "#FFD166" },
};

export type BuiltWeaponMount = {
  group: THREE.Group;          /* add to kart body as-is (kart-local offset) */
  kind: WeaponVisualKind;
  meta: WeaponVisualMeta;
  muzzle: THREE.Object3D;      /* barrel mouth, for spawn / flash position */
  recoil: THREE.Group;         /* upper assembly; animateWeaponMount slides it */
  spinners: THREE.Object3D[];  /* rotary barrel clusters (mg) */
  glowMats: THREE.MeshBasicMaterial[]; /* per-mount, safe to pulse opacity */
  eye: THREE.Mesh | null;      /* seeker eye (rocket) / fuse eye (mine) */
  membrane: THREE.Mesh | null; /* drum membrane (dhol) */
  setAmmo: (n: number) => void; /* ammo pip row on the mount */
};

export type BuiltTrail = {
  group: THREE.Group;          /* streams down -Z from the origin */
  update: (t: number, intensity?: number) => void;
};
export type BuiltProjectile = {
  group: THREE.Group; kind: ProjectileKind; trail: BuiltTrail;
  update: (t: number, intensity?: number) => void;
};
export type BuiltShockwave = {
  group: THREE.Group;          /* flat on ground, centred on origin */
  update: (t01: number) => void; /* 0 = just fired, 1 = fully expanded/gone */
};

/* ---------------- material / mesh helpers (same as racers.ts) ---------------- */
const cache = new Map<string, THREE.Material>();
function gloss(color: string, rough = 0.32, metal = 0.08, emissive = 0): THREE.MeshPhysicalMaterial {
  const key = `g|${color}|${rough}|${metal}|${emissive}`;
  let m = cache.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color), roughness: rough, metalness: metal,
      clearcoat: 0.45, clearcoatRoughness: 0.3,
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
/* fresh (unshared) additive glow — opacity is animated per mount/projectile */
function additive(color: string, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true,
    opacity, blending: THREE.AdditiveBlending, depthWrite: false });
}
type V3 = [number, number, number];
function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
             pos: V3, scale: V3 = [1, 1, 1], rot: V3 = [0, 0, 0], name = ""): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
  m.castShadow = true; m.receiveShadow = true; if (name) m.name = name;
  parent.add(m); return m;
}
const sph = (r: number) => new THREE.SphereGeometry(r, 26, 20);
const cone = (r: number, h: number, seg = 18) => new THREE.ConeGeometry(r, h, seg);
const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 16);
const cyl = (rt: number, rb: number, h: number, seg = 22) => new THREE.CylinderGeometry(rt, rb, h, seg);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tor = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 12, 40, arc);

/* capsule strut between two kart-local points (mount brackets, rails) */
function strut(parent: THREE.Object3D, a: V3, b: V3, r: number, mat: THREE.Material) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const d = vb.clone().sub(va), len = Math.max(1, d.length() - r * 1.2);
  const m = new THREE.Mesh(cap(r, len), mat);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
}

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

/* swept fin: extruded shape, thin, root at origin extending +Y, chord on Z */
function finGeo(chord: number, span: number, thick = 2.2): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-chord / 2, 0); s.lineTo(chord / 2, 0);
  s.quadraticCurveTo(chord * 0.28, span * 0.72, -chord * 0.06, span);
  s.quadraticCurveTo(-chord * 0.34, span * 0.55, -chord / 2, 0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true,
    bevelThickness: 0.7, bevelSize: 0.7, bevelSegments: 2, curveSegments: 10 });
  geo.translate(0, 0, -thick / 2); geo.rotateY(Math.PI / 2); return geo;
}

/* soft radial sprite texture (smoke puffs / glow), painted once */
let puffTex: THREE.Texture | null = null;
function radialTexture(): THREE.Texture | null {
  if (puffTex) return puffTex;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"); if (!g) return null;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.55)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  puffTex = new THREE.CanvasTexture(c); puffTex.colorSpace = THREE.SRGBColorSpace;
  return puffTex;
}

/* weapon emblem decal: dark roundel, glowing glyph + name (canvas) */
function emblemTexture(meta: WeaponVisualMeta): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"); if (!g) return null;
  g.translate(128, 118);
  g.beginPath(); g.arc(0, 0, 96, 0, 7); g.fillStyle = "rgba(10,14,28,0.9)"; g.fill();
  g.lineWidth = 12; g.strokeStyle = meta.color; g.stroke();
  g.beginPath(); g.arc(0, 0, 78, 0, 7); g.lineWidth = 4; g.strokeStyle = meta.glow; g.stroke();
  g.fillStyle = meta.glow; g.shadowColor = meta.glow; g.shadowBlur = 22;
  if (meta.kind === "rocket") {           /* missile glyph */
    g.beginPath(); g.moveTo(0, -58); g.quadraticCurveTo(24, -18, 20, 34);
    g.lineTo(-20, 34); g.quadraticCurveTo(-24, -18, 0, -58); g.fill();
    g.beginPath(); g.moveTo(-20, 20); g.lineTo(-46, 56); g.lineTo(-14, 50); g.fill();
    g.beginPath(); g.moveTo(20, 20); g.lineTo(46, 56); g.lineTo(14, 50); g.fill();
  } else if (meta.kind === "mine") {      /* bomb glyph */
    g.beginPath(); g.arc(0, 16, 44, 0, 7); g.fill();
    g.fillRect(-14, -44, 28, 18);
    g.lineWidth = 8; g.strokeStyle = meta.glow;
    g.beginPath(); g.moveTo(0, -44); g.quadraticCurveTo(26, -66, 44, -52); g.stroke();
    g.beginPath(); g.arc(48, -50, 9, 0, 7); g.fill();
  } else if (meta.kind === "mg") {        /* bolt glyph */
    g.beginPath(); g.moveTo(16, -62); g.lineTo(-34, 12); g.lineTo(-2, 12);
    g.lineTo(-16, 62); g.lineTo(34, -14); g.lineTo(2, -14); g.closePath(); g.fill();
  } else {                                /* shockwave rings glyph */
    g.lineWidth = 10; g.strokeStyle = meta.glow;
    for (const r of [18, 38, 58]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill();
  }
  g.shadowBlur = 0; g.fillStyle = "#FFFFFF";
  g.font = "900 25px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(meta.name, 0, 122);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function addEmblem(parent: THREE.Object3D, meta: WeaponVisualMeta,
                   pos: V3, size: number, rot: V3) {
  const tex = emblemTexture(meta); if (!tex) return;
  const m = put(parent, new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2 }), pos, [1, 1, 1], rot);
  m.renderOrder = 3; m.castShadow = false;
}

/* shared sculpted missile (loaded in tube + projectile), nose +Z, origin centre */
function buildMissile(meta: WeaponVisualMeta, r: number, len: number): THREE.Group {
  const g = new THREE.Group();
  const white = gloss("#F8FAFC", 0.18, 0.15);
  const paintM = gloss(meta.color, 0.16, 0.2, 0.18);
  const dark = gloss("#232B38", 0.34, 0.55);
  /* lathe body: nozzle flare -> barrel -> ogive nose */
  const pts = [new THREE.Vector2(r * 0.62, -len / 2), new THREE.Vector2(r * 0.92, -len / 2 + r * 0.7),
    new THREE.Vector2(r, -len * 0.28), new THREE.Vector2(r, len * 0.16),
    new THREE.Vector2(r * 0.94, len * 0.3), new THREE.Vector2(r * 0.66, len * 0.42),
    new THREE.Vector2(r * 0.3, len * 0.5), new THREE.Vector2(0.01, len * 0.55)];
  put(g, new THREE.LatheGeometry(pts, 26), white, [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  /* painted nose cap + seeker eye + body bands */
  put(g, cone(r * 0.72, len * 0.3, 22), paintM, [0, 0, len * 0.4], [1, 1, 1], [Math.PI / 2, 0, 0]);
  put(g, sph(r * 0.34), basic("#0B1626"), [0, 0, len * 0.52], [1, 1, 0.7]);
  put(g, sph(r * 0.15), basic(meta.glow), [r * 0.12, r * 0.14, len * 0.56]);
  for (const [z, tube] of [[len * 0.14, r * 0.16], [-len * 0.3, r * 0.2]] as const)
    put(g, tor(r * 1.0, tube), paintM, [0, 0, z]);
  put(g, tor(r * 0.98, r * 0.1), gloss("#FFC400", 0.25, 0.4), [0, 0, -len * 0.08]);
  /* 4 swept fins + nozzle bore */
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const fin = put(g, finGeo(len * 0.34, r * 1.5), paintM,
      [Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, -len * 0.36]);
    fin.rotation.z = a - Math.PI / 2;
  }
  put(g, cyl(r * 0.58, r * 0.78, r * 0.9, 18), dark, [0, 0, -len / 2 - r * 0.2], [1, 1, 1], [Math.PI / 2, 0, 0]);
  put(g, cyl(r * 0.44, r * 0.44, 2, 16), basic("#0B0F1A"), [0, 0, -len / 2 - r * 0.62], [1, 1, 1], [Math.PI / 2, 0, 0]);
  return g;
}

/* shared sculpted bomb (cradled + projectile), origin centre, fuse up */
function buildBomb(meta: WeaponVisualMeta, r: number): { group: THREE.Group; eye: THREE.Mesh } {
  const g = new THREE.Group();
  const shell = gloss("#3D4666", 0.22, 0.45);
  const gold = gloss(meta.color, 0.2, 0.5, 0.12);
  put(g, sph(r), shell, [0, 0, 0], [1, 0.94, 1]);
  /* equator + meridian bands, gold studs around the equator */
  put(g, tor(r * 0.99, r * 0.13), gold, [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
  put(g, tor(r * 0.97, r * 0.09), gold, [0, 0, 0], [1, 0.94, 1]);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    put(g, cone(r * 0.16, r * 0.42, 10), gold,
      [Math.cos(a) * r * 1.02, 0, Math.sin(a) * r * 1.02], [1, 1, 1],
      [Math.sin(a) * Math.PI / 2, 0, -Math.cos(a) * Math.PI / 2]);
  }
  /* cap, fuse cord, spark star, blinking eye */
  put(g, cyl(r * 0.34, r * 0.46, r * 0.42, 18), gold, [0, r * 0.98, 0]);
  put(g, tor(r * 0.3, r * 0.09, Math.PI * 1.25), gloss("#8A5A2B", 0.7),
    [r * 0.18, r * 1.32, 0], [1, 1, 1], [0, 0, -0.7]);
  const spark = put(g, sph(r * 0.2), basic("#FFD94D"), [r * 0.52, r * 1.5, 0], [1, 1, 1], [0, 0, 0], "fuse-spark");
  spark.castShadow = false;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    const spike = put(g, cone(r * 0.07, r * 0.62, 6), basic("#FFB03C"),
      [r * 0.52, r * 1.5, 0], [1, 1, 1], [0, 0, a], "fuse-spark");
    spike.castShadow = false;
  }
  const eye = put(g, sph(r * 0.3), additive(meta.glow, 0.95), [0, r * 0.34, r * 0.9], [1, 1, 0.55]);
  eye.castShadow = false;
  put(g, tor(r * 0.3, r * 0.07), gold, [0, r * 0.34, r * 0.94]);
  return { group: g, eye };
}

/* ============================ projectile trails ============================ */
/* Layered: additive flame cones + cycling smoke sprites + spark points.
   Streams down -Z; update(t) is deterministic in t so screenshots and
   pause-frames look right. intensity 0..1 scales flame + smoke opacity. */
export function buildProjectileTrail(kind: ProjectileKind,
                                     color?: string): BuiltTrail {
  const meta = kind === "rocket" ? WEAPON_VISUALS.rocket
    : kind === "mine" ? WEAPON_VISUALS.mine : WEAPON_VISUALS.mg;
  const glow = color ?? meta.glow;
  const group = new THREE.Group(); group.name = `trail-${kind}`;
  const flames: { mesh: THREE.Mesh; base: number; phase: number }[] = [];
  const smokes: { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; phase: number }[] = [];
  const tex = radialTexture();

  if (kind !== "mine") { /* rocket + bullet: hot core flame, 3 nested cones */
    const len = kind === "rocket" ? 78 : 64;
    const layers: [number, string, number][] = kind === "rocket"
      ? [[13, "#FF6A00", 0.55], [8.5, "#FFB03C", 0.8], [4.5, "#FFF3B0", 0.95]]
      : [[7, "#E91E63", 0.18], [4.5, "#FF4D8D", 0.3], [2.2, "#FF9EC4", 0.45]];
    layers.forEach(([r, c, op], i) => {
      const m = put(group, cone(r, len * (1 - i * 0.22), 16), additive(c, op),
        [0, 0, -len * (1 - i * 0.22) / 2], [1, 1, 1], [-Math.PI / 2, 0, 0]);
      m.castShadow = false; m.receiveShadow = false; m.renderOrder = 6;
      flames.push({ mesh: m, base: op, phase: i * 1.7 });
    });
    if (tex) { /* muzzle glow sprite at the origin */
      const mat = new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(glow),
        transparent: true, opacity: kind === "bullet" ? 0.22 : 0.65, blending: THREE.AdditiveBlending, depthWrite: false });
      const s = new THREE.Sprite(mat); s.scale.set(kind === "rocket" ? 44 : 22, kind === "rocket" ? 44 : 22, 1);
      s.renderOrder = 7; group.add(s);
      smokes.push({ sprite: s, mat, phase: -1 }); /* phase -1 = steady glow */
    }
  }

  /* smoke / puff cycle: sprites drift -Z, grow, fade (bomb = dotted puffs) */
  if (tex) {
    const count = kind === "rocket" ? 16 : kind === "mine" ? 12 : 8;
    const reach = kind === "rocket" ? 190 : kind === "mine" ? 150 : 110;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0,
        color: new THREE.Color(kind === "bullet" ? "#FFD6E8" : "#E8EDF7"),
        depthWrite: false });
      const s = new THREE.Sprite(mat); s.renderOrder = 5; group.add(s);
      smokes.push({ sprite: s, mat, phase: i / count });
      s.userData.reach = reach;
    }
  }

  /* spark points scattered along the stream */
  const sparkCount = kind === "bullet" ? 26 : 40;
  const pos = new Float32Array(sparkCount * 3);
  const seeds: number[] = [];
  for (let i = 0; i < sparkCount; i++) {
    seeds.push(Math.random() * 10);
    pos[i * 3] = (Math.random() - 0.5) * 14;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 14;
    pos[i * 3 + 2] = -Math.random() * (kind === "rocket" ? 170 : 130);
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const sparkMat = new THREE.PointsMaterial({ color: new THREE.Color(glow), size: 5.5,
    transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending,
    depthWrite: false, sizeAttenuation: true });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.renderOrder = 6; sparks.frustumCulled = false; group.add(sparks);

  const update = (t: number, intensity = 1) => {
    const k = Math.max(0, Math.min(1, intensity));
    group.visible = k > 0.01;
    for (const f of flames) {
      const flick = 0.86 + 0.14 * Math.sin(t * 41 + f.phase) + 0.07 * Math.sin(t * 97 + f.phase * 2);
      f.mesh.scale.set(1, 1, flick * (0.55 + 0.45 * k));
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = f.base * k;
    }
    for (const s of smokes) {
      if (s.phase < 0) { s.mat.opacity = (kind === "bullet" ? 0.22 : 0.65) * k; continue; }
      const reach = s.sprite.userData.reach as number;
      const u = (s.phase + t * (kind === "mine" ? 0.55 : 0.9)) % 1;
      const grow = kind === "mine" ? 14 + u * 28 : 16 + u * 40;
      s.sprite.position.set(Math.sin((s.phase + u) * 9) * 5 * u,
        u * (kind === "mine" ? 14 : 9), -14 - u * reach);
      s.sprite.scale.set(grow, grow, 1);
      s.mat.opacity = (kind === "mine" ? 0.5 : 0.34) * Math.sin(Math.PI * Math.min(1, u * 1.15)) * k;
      s.mat.rotation = s.phase * 6 + t * 0.6;
    }
    sparkMat.opacity = 0.9 * k;
    const arr = sparkGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < sparkCount; i++)
      arr[i * 3 + 1] += Math.sin(t * 23 + seeds[i]) * 0.06;
    sparkGeo.attributes.position.needsUpdate = true;
  };
  update(0, 1);
  return { group, update };
}

/* ============================ projectiles ============================ */
export function buildProjectile(kind: ProjectileKind): BuiltProjectile {
  const group = new THREE.Group(); group.name = `projectile-${kind}`;
  let trail: BuiltTrail;
  if (kind === "rocket") {
    const missile = buildMissile(WEAPON_VISUALS.rocket, 8, 62);
    group.add(missile);
    trail = buildProjectileTrail("rocket");
    trail.group.position.z = -36; group.add(trail.group);
  } else if (kind === "mine") {
    const { group: bomb } = buildBomb(WEAPON_VISUALS.mine, 20);
    group.add(bomb);
    trail = buildProjectileTrail("mine");
    trail.group.position.z = -16; group.add(trail.group);
  } else { /* bullet: glowing tracer slug + energy rings */
    const core = put(group, sph(5.5), basic("#FF7EB6"), [0, 0, 6], [1, 1, 2.1]);
    core.castShadow = false;
    const shell = put(group, sph(8.5), additive("#FF4D8D", 0.16), [0, 0, 2], [1, 1, 2.0]);
    shell.castShadow = false; shell.renderOrder = 6;
    for (const z of [-16, -30]) {
      const ring = put(group, tor(z === -16 ? 8 : 6, 1.6), additive("#FF4D8D", 0.3), [0, 0, z]);
      ring.castShadow = false; ring.renderOrder = 6;
    }
    trail = buildProjectileTrail("bullet");
    trail.group.position.z = -8; group.add(trail.group);
  }
  return { group, kind, trail, update: (t, i) => trail.update(t, i) };
}

/* ============================ shockwave blast ============================ */
/* Ground rings + dome for the dhol firing moment. update(0..1) expands to
   EXACTLY 260 units outer radius = damage radius = preview ring (90).
   Ring torus centre 50 + tube 7 = 57 outer, isliye scale max 260/57;
   dome r52 -> x5, disc r50 -> x5.2, teeno 260 par rukte hain. Caller
   group scale 1 rakhe (pehle 0.8 tha, ring 212 par ruk jata tha). */
export function buildShockwaveBlast(color = WEAPON_VISUALS.dhol.color): BuiltShockwave {
  const group = new THREE.Group(); group.name = "shockwave-blast";
  const rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; lag: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const mat = additive(i === 0 ? "#FFD166" : color, 0.95 - i * 0.18);
    const m = put(group, tor(50, 7 - i * 1.6, Math.PI * 2), mat,
      [0, 4 + i * 3, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    m.castShadow = false; m.receiveShadow = false; m.renderOrder = 6;
    rings.push({ mesh: m, mat, lag: i * 0.14 });
  }
  const domeMat = additive(color, 0.16);
  const dome = put(group, new THREE.SphereGeometry(52, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    domeMat, [0, 2, 0]);
  dome.castShadow = false; dome.receiveShadow = false; dome.renderOrder = 5;
  domeMat.side = THREE.DoubleSide;
  const discMat = additive("#FFD166", 0.22);
  const disc = put(group, new THREE.CircleGeometry(50, 36), discMat,
    [0, 3, 0], [1, 1, 1], [-Math.PI / 2, 0, 0]);
  disc.castShadow = false; disc.receiveShadow = false; disc.renderOrder = 5;

  const update = (t01: number) => {
    const t = Math.max(0, Math.min(1, t01));
    group.visible = t < 1;
    for (const r of rings) {
      const u = Math.max(0, Math.min(1, (t - r.lag) / (1 - r.lag)));
      const s = 0.7 + u * (260 / 57 - 0.7);
      r.mesh.scale.set(s, s, 1 - u * 0.55);
      r.mat.opacity = (1 - r.lag * 0.7) * (1 - u * 0.75) * (u > 0 ? 1 : 0);
    }
    const ds = 0.7 + t * 4.3;
    dome.scale.set(ds, ds * (1 - t * 0.45), ds);
    domeMat.opacity = 0.16 * (1 - t);
    disc.scale.setScalar(0.7 + t * 4.5);
    discMat.opacity = 0.22 * (1 - t);
  };
  update(0);
  return { group, update };
}

/* ============================ kart mounts ============================ */
const CHROME = () => gloss("#C9D4E2", 0.16, 0.85);
const DARK = () => gloss("#232B38", 0.34, 0.55);

/* ammo pip row: HAMESHA 5 dot (68) — har dot = max ammo ka 20%, HUD ke
   5-dot indicator jaisa hi matlab. setAmmo lights the first n. */
function ammoPips(parent: THREE.Object3D, meta: WeaponVisualMeta,
                  pos: V3, count: number, rotY = 0): (n: number) => void {
  const pips: THREE.Mesh[] = [];
  const row = new THREE.Group(); row.position.set(...pos); row.rotation.y = rotY;
  parent.add(row);
  const spacing = 46 / Math.max(1, count);
  put(row, roundedPrism(54, 11, 4, 4), DARK(), [0, 0, -1]);
  for (let i = 0; i < count; i++) {
    const p = put(row, sph(Math.min(3.1, spacing * 0.34)), additive(meta.glow, 0.95),
      [(i - (count - 1) / 2) * spacing, 0, 2]);
    p.castShadow = false; pips.push(p);
  }
  return (n: number) => pips.forEach((p, i) => { p.visible = i < n; });
}

function mountRocket(meta: WeaponVisualMeta): BuiltWeaponMount {
  const group = new THREE.Group(); group.name = "weapon-mount-rocket";
  const recoil = new THREE.Group(); group.add(recoil);
  const glowMats: THREE.MeshBasicMaterial[] = [];
  const paintM = gloss(meta.color, 0.16, 0.2, 0.15);
  const darkM = gloss(meta.dark, 0.3, 0.3);
  let eye: THREE.Mesh | null = null;

  for (const sd of [-1, 1]) { /* twin shoulder launch tubes */
    const pod = new THREE.Group();
    pod.position.set(sd * 44, 52, -2); pod.rotation.x = -0.06; pod.scale.setScalar(0.92); recoil.add(pod);
    /* tube: lathe shell with flared muzzle + rear cap */
    const tubePts = [new THREE.Vector2(7, -40), new THREE.Vector2(10.5, -36),
      new THREE.Vector2(11.5, -18), new THREE.Vector2(11.5, 22),
      new THREE.Vector2(13, 34), new THREE.Vector2(14, 42), new THREE.Vector2(12, 44)];
    put(pod, new THREE.LatheGeometry(tubePts, 26), darkM, [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    put(pod, tor(12.6, 2.2), paintM, [0, 0, 40]);
    put(pod, tor(11.8, 1.9), CHROME(), [0, 0, -6]);
    put(pod, tor(11.8, 1.9), paintM, [0, 0, -28]);
    put(pod, cyl(10, 12.5, 8, 20), DARK(), [0, 0, -42], [1, 1, 1], [Math.PI / 2, 0, 0]);
    /* loaded missile, nose proud of the muzzle */
    const missile = buildMissile(meta, 8, 64);
    missile.position.z = 20; pod.add(missile);
    if (sd > 0) eye = missile.children.find((c) => c.position.z > 40) as THREE.Mesh ?? null;
    /* top rail + sight + side stripe */
    put(pod, roundedPrism(7, 5, 58, 2), DARK(), [0, 16.5, 2]);
    put(pod, box(3, 9, 3), paintM, [0, 21, 26]);
    put(pod, sph(3), basic(meta.glow), [0, 26, 26]);
    put(pod, cap(2.2, 52), basic(meta.glow), [sd * 11.8, -3, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    addEmblem(pod, meta, [sd * 12.4, 4, -16], 26, [0, sd * Math.PI / 2, 0]);
    /* brackets down to the side pod + rear brace */
    strut(group, [sd * 40, 44, 24], [sd * 36, 26, 18], 3.6, CHROME());
    strut(group, [sd * 42, 44, -22], [sd * 34, 28, -26], 3.6, CHROME());
    strut(group, [sd * 44, 62, -34], [sd * 30, 40, -46], 3, DARK());
    put(group, sph(6), paintM, [sd * 38, 32, 18]);
    put(group, sph(6), paintM, [sd * 36, 34, -26]);
  }
  /* cross beam behind the seat tying the pods together */
  strut(recoil, [-42, 52, -34], [42, 52, -34], 3.2, DARK());
  const setAmmo = ammoPips(group, meta, [0, 60, -38], 5);
  const muzzle = new THREE.Object3D(); muzzle.position.set(42, 52, 42); recoil.add(muzzle);
  return { group, kind: "rocket", meta, muzzle, recoil, spinners: [], glowMats, eye, membrane: null, setAmmo };
}

function mountMine(meta: WeaponVisualMeta): BuiltWeaponMount {
  const group = new THREE.Group(); group.name = "weapon-mount-mine";
  const recoil = new THREE.Group(); group.add(recoil);
  const glowMats: THREE.MeshBasicMaterial[] = [];
  const gold = gloss(meta.color, 0.2, 0.5, 0.12);
  const darkM = gloss(meta.dark, 0.32, 0.35);

  /* rear-deck cradle: bowl + claw arms + base plinth (under the wing) */
  put(group, cyl(28, 34, 9, 26), darkM, [0, 44, -66]);
  put(group, tor(29, 3.4), gold, [0, 49, -66], [1, 1, 1], [Math.PI / 2, 0, 0]);
  for (const sd of [-1, 1]) {
    strut(group, [sd * 26, 46, -54], [sd * 20, 30, -30], 3.6, CHROME());
    strut(group, [sd * 26, 46, -78], [sd * 22, 28, -70], 3.6, CHROME());
    /* claw arm curling over the bomb */
    const claw = put(recoil, tor(27, 3.6, Math.PI * 0.62), CHROME(),
      [sd * 14, 68, -68], [1, 1, 1], [0, Math.PI / 2, sd > 0 ? 2.5 : 0.64]);
    claw.castShadow = true;
    put(recoil, sph(5), gold, [sd * 26, 56, -68]);
  }
  /* the bomb itself, fuse up, eye facing rear traffic */
  const { group: bomb, eye } = buildBomb(meta, 28);
  bomb.position.set(0, 76, -66); bomb.scale.setScalar(0.72); bomb.rotation.y = Math.PI; recoil.add(bomb);
  glowMats.push(eye.material as THREE.MeshBasicMaterial);
  /* spare mini-bombs in side racks */
  for (const sd of [-1, 1]) {
    put(group, roundedPrism(20, 8, 44, 4), darkM, [sd * 42, 30, -34]);
    for (const dz of [-46, -24]) {
      const mini = buildBomb(meta, 12);
      mini.group.position.set(sd * 43, 44, dz); group.add(mini.group);
      glowMats.push(mini.eye.material as THREE.MeshBasicMaterial);
    }
    strut(group, [sd * 42, 28, -14], [sd * 36, 22, -6], 3, CHROME());
  }
  addEmblem(group, meta, [0, 52, -96], 34, [0, Math.PI, 0]);
  const setAmmo = ammoPips(group, meta, [0, 34, -92], 5, Math.PI);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 126, -72); recoil.add(muzzle);
  return { group, kind: "mine", meta, muzzle, recoil, spinners: [], glowMats, eye, membrane: null, setAmmo };
}

function mountMg(meta: WeaponVisualMeta): BuiltWeaponMount {
  const group = new THREE.Group(); group.name = "weapon-mount-mg";
  const recoil = new THREE.Group(); group.add(recoil);
  const glowMats: THREE.MeshBasicMaterial[] = [];
  const spinners: THREE.Object3D[] = [];
  const paintM = gloss(meta.color, 0.16, 0.2, 0.18);
  const darkM = gloss(meta.dark, 0.3, 0.3);

  for (const sd of [-1, 1]) { /* twin rotary blasters on the front pods */
    const gun = new THREE.Group();
    gun.position.set(sd * 40, 40, 22); gun.scale.setScalar(0.88); recoil.add(gun);
    /* receiver: bevelled body + top sight + side drum magazine */
    put(gun, roundedPrism(20, 19, 46, 6), darkM, [0, 0, -6]);
    put(gun, roundedPrism(16, 7, 30, 3), paintM, [0, 12, -8]);
    put(gun, box(3, 8, 3), DARK(), [0, 18, 2]);
    put(gun, sph(2.8), basic(meta.glow), [0, 22.5, 2]);
    const drum = put(gun, cyl(13, 13, 9, 24), paintM, [sd * 13, -4, -16], [1, 1, 1], [0, 0, Math.PI / 2]);
    put(gun, tor(13, 2), CHROME(), [sd * 17.5, -4, -16], [1, 1, 1], [0, Math.PI / 2, 0]);
    put(gun, sph(4), basic(meta.glow), [sd * 18, -4, -16]);
    void drum;
    /* energy coils around the barrel shroud */
    put(gun, cyl(10.5, 11.5, 26, 22), DARK(), [0, 0, 26], [1, 1, 1], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++)
      put(gun, tor(11.6, 2.4), gloss(meta.color, 0.2, 0.3, 0.22), [0, 0, 18 + i * 9]);
    /* rotary cluster: 3 barrels + centre spike, spins on Z */
    const cluster = new THREE.Group(); cluster.position.set(0, 0, 38); gun.add(cluster);
    put(cluster, cyl(8.5, 8.5, 6, 18), CHROME(), [0, 0, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const bx = Math.cos(a) * 5.6, by = Math.sin(a) * 5.6;
      put(cluster, cyl(3.1, 3.1, 30, 12), DARK(), [bx, by, 16], [1, 1, 1], [Math.PI / 2, 0, 0]);
      put(cluster, cyl(3.9, 3.9, 6, 12), paintM, [bx, by, 30], [1, 1, 1], [Math.PI / 2, 0, 0]);
      put(cluster, cyl(2.2, 2.2, 2, 10), basic("#0B0F1A"), [bx, by, 33.5], [1, 1, 1], [Math.PI / 2, 0, 0]);
    }
    put(cluster, cone(3, 14, 12), paintM, [0, 0, 10], [1, 1, 1], [Math.PI / 2, 0, 0]);
    spinners.push(cluster);
    /* muzzle glow disc (pulsed while firing) */
    const glowMat = additive(meta.color, 0.1); glowMats.push(glowMat);
    const disc = put(gun, cyl(9, 9, 2, 18), glowMat, [0, 0, 72], [1, 1, 1], [Math.PI / 2, 0, 0]);
    disc.castShadow = false; disc.renderOrder = 6;
    addEmblem(gun, meta, [sd * 10.6, 1, -8], 26, [0, sd * Math.PI / 2, 0]);
    /* mount legs to the pod + pivot ball */
    put(group, sph(8.5), paintM, [sd * 38, 30, 16]);
    strut(group, [sd * 40, 36, 10], [sd * 34, 22, 2], 3.6, CHROME());
    strut(group, [sd * 41, 34, 34], [sd * 36, 22, 34], 3.6, CHROME());
  }
  /* ammo belt arching over the cockpit between the drums */
  const belt = put(recoil, tor(46, 3.2, Math.PI), DARK(), [0, 44, 6], [1, 0.62, 1]);
  belt.castShadow = true;
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI;
    put(recoil, sph(3.4), gloss("#FFC400", 0.25, 0.45),
      [Math.cos(a) * 46, 44 + Math.sin(a) * 28.5, 6]);
  }
  const setAmmo = ammoPips(group, meta, [0, 80, 6], 5);
  const muzzle = new THREE.Object3D(); muzzle.position.set(40, 40, 86); recoil.add(muzzle);
  return { group, kind: "mg", meta, muzzle, recoil, spinners, glowMats, eye: null, membrane: null, setAmmo };
}

function mountDhol(meta: WeaponVisualMeta): BuiltWeaponMount {
  const group = new THREE.Group(); group.name = "weapon-mount-dhol";
  const recoil = new THREE.Group(); group.add(recoil);
  const glowMats: THREE.MeshBasicMaterial[] = [];
  const paintM = gloss(meta.color, 0.16, 0.2, 0.2);
  const darkM = gloss(meta.dark, 0.3, 0.3);

  /* halo emitter ring behind/above the driver — reads as 360° shockwave */
  const halo = new THREE.Group(); halo.position.set(0, 128, -64); halo.rotation.x = 0.42; halo.scale.setScalar(0.82);
  recoil.add(halo);
  put(halo, tor(41, 5.5), darkM, [0, 0, 0]);
  put(halo, tor(41, 2.8), gloss(meta.color, 0.2, 0.3, 0.75), [0, 0, 4]);
  put(halo, tor(33, 2.2), gloss(meta.glow, 0.25, 0.2, 0.65), [0, 0, 2.5]);
  const membraneMat = additive(meta.glow, 0.1); glowMats.push(membraneMat);
  const membrane = put(halo, new THREE.CircleGeometry(33, 36), membraneMat, [0, 0, 0]);
  membrane.castShadow = false; membrane.renderOrder = 5;
  membraneMat.side = THREE.DoubleSide;
  for (let i = 0; i < 8; i++) { /* emitter studs around the ring */
    const a = (i / 8) * Math.PI * 2;
    put(halo, sph(4.2), i % 2 ? paintM : CHROME(),
      [Math.cos(a) * 41, Math.sin(a) * 41, 2]);
    put(halo, sph(2), basic(meta.glow),
      [Math.cos(a) * 41, Math.sin(a) * 41, 6.5]);
  }
  put(halo, sph(5.5), paintM, [0, 0, 4], [1, 1, 0.7]);
  put(halo, sph(3.6), basic("#FFF3B0"), [0, 0, 9]);
  /* halo support struts down to the rear deck */
  strut(group, [-26, 100, -62], [-26, 36, -52], 3.6, CHROME());
  strut(group, [26, 100, -62], [26, 36, -52], 3.6, CHROME());
  strut(group, [0, 96, -64], [0, 38, -50], 4, DARK());

  for (const sd of [-1, 1]) { /* side dhol drums: lathe shell + skin + rope lacing */
    const drumG = new THREE.Group();
    drumG.position.set(sd * 44, 44, -18); drumG.rotation.z = sd * 0.12; recoil.add(drumG);
    const shellPts = [new THREE.Vector2(13, -17), new THREE.Vector2(18, -8),
      new THREE.Vector2(19.5, 0), new THREE.Vector2(18, 8), new THREE.Vector2(13, 17)];
    put(drumG, new THREE.LatheGeometry(shellPts, 26), paintM, [0, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
    for (const ex of [-17, 17]) {
      put(drumG, cyl(13.5, 13.5, 3, 24), gloss("#FFF6E8", 0.55), [ex, 0, 0], [1, 1, 1], [0, 0, Math.PI / 2]);
      put(drumG, tor(13.5, 2), darkM, [ex * 1.02, 0, 0], [1, 1, 1], [0, Math.PI / 2, 0]);
    }
    for (let i = 0; i < 8; i++) { /* rope lacing zig-zag */
      const a = (i / 8) * Math.PI * 2, a2 = a + Math.PI / 8;
      strut(drumG, [-15, Math.cos(a) * 16.5, Math.sin(a) * 16.5],
        [15, Math.cos(a2) * 16.5, Math.sin(a2) * 16.5], 1.5, gloss("#FFF6E8", 0.6));
    }
    put(drumG, tor(19.8, 1.8), gloss(meta.glow, 0.25, 0.2, 0.5), [0, 0, 0], [1, 1, 1], [0, Math.PI / 2, 0]);
    addEmblem(drumG, meta, [sd * 19.5, 0, 0], 24, [0, sd * Math.PI / 2, 0]);
    strut(group, [sd * 42, 34, -30], [sd * 34, 24, -34], 3.6, CHROME());
    strut(group, [sd * 42, 34, -6], [sd * 34, 24, -2], 3.6, CHROME());
    put(group, sph(6), paintM, [sd * 38, 28, -18]);
  }
  const setAmmo = ammoPips(group, meta, [0, 40, -52], 5);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 128, -60); recoil.add(muzzle);
  return { group, kind: "dhol", meta, muzzle, recoil, spinners: [], glowMats,
    eye: null, membrane, setAmmo };
}

export function buildWeaponMount(kind: WeaponAlias): BuiltWeaponMount {
  const k = normalizeWeaponKind(kind);
  const meta = WEAPON_VISUALS[k];
  if (k === "rocket") return mountRocket(meta);
  if (k === "mine") return mountMine(meta);
  if (k === "mg") return mountMg(meta);
  return mountDhol(meta);
}

/* ============================ animation ============================ */
/* Call every frame for the visible mount. t = seconds, firing01 = 0..1
   (1 on the firing frame, decay it in the caller). Pure transform/material
   writes — no allocation. */
export function animateWeaponMount(m: BuiltWeaponMount, t: number, firing01 = 0) {
  const f = Math.max(0, Math.min(1, firing01));
  /* recoil slide + idle bob */
  m.recoil.position.z = -f * (m.kind === "dhol" ? 3 : 7);
  m.recoil.position.y = Math.sin(t * 5.2) * 0.7 + f * (m.kind === "mine" ? 4 : 1.2);
  /* rotary barrels spin up while firing, slow idle turn otherwise */
  for (const s of m.spinners) s.rotation.z = t * (2.2 + f * 34);
  /* glow pulse: muzzle disc / bomb eyes / membrane */
  const pulse = 0.72 + 0.28 * Math.sin(t * (m.kind === "mine" ? 9 : 6));
  m.glowMats.forEach((mat, i) => {
    mat.opacity = Math.min(0.85, (i === 0 ? 0.25 + f * 0.45 : 0.95) * pulse + f * 0.2);
  });
  /* fuse sparks flicker (named meshes inside bomb groups) */
  if (m.kind === "mine") {
    m.group.traverse((o) => {
      if (o.name === "fuse-spark") {
        const s = 0.75 + 0.45 * Math.abs(Math.sin(t * 17 + o.id));
        o.scale.setScalar(s); o.rotation.z = t * 9 + o.id;
      }
    });
  }
  /* seeker eye scans side to side */
  if (m.kind === "rocket" && m.eye) m.eye.position.x = Math.sin(t * 2.6) * 2.4;
  /* drum membrane thumps */
  if (m.membrane) {
    const thump = 1 + Math.sin(t * 7) * 0.03 + f * 0.16 * Math.sin(t * 40);
    m.membrane.scale.set(thump, thump, 1);
  }
}

/* ============================ HUD spec ============================ */
/** Small ammo card + FIRE button with icon AND text label (never icon-only,
 *  never a big card). Integrator: append as the LAST weapon-HUD block in the
 *  page <style>; markup:
 *    <div class="ks-ammo-card"><svg class="ks-ammo-ico">…</svg>
 *      <b>SEEKER ROCKET</b><i>×6</i></div>
 *    <button class="ks-fire-btn"><svg class="ks-fire-ico">…</svg>FIRE</button>
 *  Icons are inline SVG only (lucide Rocket/Bomb/Zap/Radio), never emoji. */
export const WEAPON_HUD_CSS = `
.ks-ammo-card{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;
  border-radius:999px;background:rgba(10,16,34,.72);border:1.5px solid rgba(255,255,255,.35);
  color:#fff;font:800 12px/1 system-ui,sans-serif;letter-spacing:.06em;backdrop-filter:blur(4px)}
.ks-ammo-card b{font-weight:900}.ks-ammo-card i{font-style:normal;opacity:.85}
.ks-ammo-ico{width:16px;height:16px;flex:none}
.ks-fire-btn{display:inline-flex;flex-direction:column;align-items:center;justify-content:center;
  gap:2px;width:76px;height:76px;border-radius:50%;border:3px solid rgba(255,255,255,.9);
  background:radial-gradient(circle at 35% 30%,#FF8A5C,#E63E1F 70%);color:#fff;
  font:900 13px/1 system-ui,sans-serif;letter-spacing:.12em;
  box-shadow:0 6px 18px rgba(230,62,31,.45),inset 0 2px 0 rgba(255,255,255,.5)}
.ks-fire-btn:active{filter:brightness(1.2);transform:scale(.96)}
.ks-fire-ico{width:24px;height:24px}
`;
