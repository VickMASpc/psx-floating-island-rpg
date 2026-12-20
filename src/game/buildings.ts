// Real architecture: enterable houses with interiors, monumental boss shrines,
// rest shrines, bridges and other set pieces. Everything is vertex-coloured and
// batched into the shared PSX materials; roofs live in their own group so the
// game can hide them when the player steps inside (dollhouse view).

import * as THREE from "three";
import { GeoBuilder, RGB, hex, mat, boxGeo, cylGeo, coneGeo, blobGeo, mixc, mulc } from "./geo";
import { mulberry32, clamp, TAU } from "./noise";
import { ColliderGrid } from "./collide";

// ------------------------------------------------------------------ batcher
export interface Batch {
  mesh: THREE.Mesh;
  cx: number;
  cz: number;
  r: number;
  kind: string;
}
export class Batcher {
  size = 128;
  chunks = new Map<string, GeoBuilder>();
  constructor(public mats: Record<string, THREE.Material>) {}
  builder(matKey: string, x: number, z: number) {
    const k = `${matKey}|${Math.floor(x / this.size)}|${Math.floor(z / this.size)}`;
    let b = this.chunks.get(k);
    if (!b) this.chunks.set(k, (b = new GeoBuilder()));
    return b;
  }
  add(matKey: string, g: THREE.BufferGeometry, m: THREE.Matrix4, tint?: RGB) {
    this.builder(matKey, m.elements[12], m.elements[14]).addGeometry(g, m, tint);
  }
  build(group: THREE.Group): Batch[] {
    const out: Batch[] = [];
    for (const [k, b] of this.chunks) {
      if (!b.vertCount) continue;
      const [mk] = k.split("|");
      const g = b.build();
      const mesh = new THREE.Mesh(g, this.mats[mk]);
      group.add(mesh);
      const s = g.boundingSphere!;
      out.push({ mesh, cx: s.center.x, cz: s.center.z, r: s.radius, kind: mk });
    }
    return out;
  }
}

// ------------------------------------------------------------------ structure helper (local frame placement)
export interface GlowSpot {
  x: number;
  y: number;
  z: number;
  c: number;
}
export interface Emitter {
  kind: "fire" | "torch" | "mist" | "glow" | "beacon";
  x: number;
  y: number;
  z: number;
}

export class Struct {
  cs: number;
  sn: number;
  constructor(
    public B: Batcher,
    public col: ColliderGrid,
    public x: number,
    public y: number,
    public z: number,
    public rot: number
  ) {
    this.cs = Math.cos(rot);
    this.sn = Math.sin(rot);
  }
  wx(lx: number, lz: number) {
    return this.x + lx * this.cs + lz * this.sn;
  }
  wz(lx: number, lz: number) {
    return this.z - lx * this.sn + lz * this.cs;
  }
  box(m: string, lx: number, ly: number, lz: number, w: number, h: number, d: number, c: RGB, rot = 0, vary = 0.05, uvs = 0.25) {
    const g = boxGeo(w, h, d, c, uvs, vary);
    this.B.add(m, g, mat(this.wx(lx, lz), this.y + ly + h / 2, this.wz(lx, lz), 0, this.rot + rot, 0));
    g.dispose();
  }
  /** box anchored at its vertical centre */
  boxC(m: string, lx: number, ly: number, lz: number, w: number, h: number, d: number, c: RGB, rot = 0, vary = 0.05) {
    const g = boxGeo(w, h, d, c, 0.25, vary);
    this.B.add(m, g, mat(this.wx(lx, lz), this.y + ly, this.wz(lx, lz), 0, this.rot + rot, 0));
    g.dispose();
  }
  cyl(m: string, lx: number, ly: number, lz: number, rt: number, rb: number, h: number, seg: number, c: RGB, vary = 0.06) {
    const g = cylGeo(rt, rb, h, seg, c, vary);
    this.B.add(m, g, mat(this.wx(lx, lz), this.y + ly, this.wz(lx, lz), 0, this.rot, 0));
    g.dispose();
  }
  cone(m: string, lx: number, ly: number, lz: number, rad: number, h: number, seg: number, c: RGB) {
    const g = coneGeo(rad, h, seg, c);
    this.B.add(m, g, mat(this.wx(lx, lz), this.y + ly, this.wz(lx, lz), 0, this.rot, 0));
    g.dispose();
  }
  blob(m: string, lx: number, ly: number, lz: number, rad: number, c: RGB, rnd: () => number, squash = 1, lump = 0.25, detail = 1) {
    const g = blobGeo(rad, c, rnd, detail, squash, lump);
    this.B.add(m, g, mat(this.wx(lx, lz), this.y + ly, this.wz(lx, lz), 0, rnd() * 6, 0));
    g.dispose();
  }
  quad(m: string, a: number[], b: number[], c: number[], d: number[], color: RGB, uvs?: number[]) {
    const tr = (p: number[]) => [this.wx(p[0], p[2]), this.y + p[1], this.wz(p[0], p[2])];
    const A = tr(a);
    this.B.builder(m, A[0], A[2]).quad(A, tr(b), tr(c), tr(d), color, uvs);
  }
  /** degenerate quad = triangle */
  tri(m: string, a: number[], b: number[], c: number[], color: RGB) {
    this.quad(m, a, b, c, c, color);
  }
  obb(lx: number, lz: number, w: number, d: number) {
    this.col.obb(this.wx(lx, lz), this.wz(lx, lz), w / 2, d / 2, this.rot);
  }
  circ(lx: number, lz: number, r: number) {
    this.col.circle(this.wx(lx, lz), this.wz(lx, lz), r);
  }
}

// ------------------------------------------------------------------ shared palettes
export const PAL = {
  wood: hex(0x7a5232),
  woodD: hex(0x4e3322),
  woodL: hex(0xa07a4a),
  bark: hex(0x6b4a2e),
  plaster: hex(0xe8dcc0),
  plasterW: hex(0xf2e8d0),
  stone: hex(0x9a968c),
  stoneD: hex(0x6f6c68),
  stoneL: hex(0xb8b6b0),
  roofR: hex(0xb04a36),
  roofB: hex(0x4f6a8a),
  roofG: hex(0x5c7a3c),
  thatch: hex(0xc9a24e),
  moss: hex(0x5b7a3a),
  sandstone: hex(0xd0a468),
  glowWin: hex(0xffd27a),
  clothR: hex(0xb84a3a),
  clothB: hex(0x3a6aa8),
  clothG: hex(0x4a8a5a),
  iron: hex(0x4a4a55),
};

// ------------------------------------------------------------------ wall with holes
export interface Hole {
  cx: number;
  w: number;
  y0: number;
  y1: number;
}

/** wall along local X at depth lz (thickness t, height h) with rectangular holes */
export function wallX(S: Struct, m: string, lz: number, t: number, h: number, wallW: number, holes: Hole[], c: RGB) {
  const x0 = -wallW / 2,
    x1 = wallW / 2;
  // collect breakpoints
  const bp = new Set<number>([x0, x1]);
  for (const ho of holes) {
    bp.add(clamp(ho.cx - ho.w / 2, x0, x1));
    bp.add(clamp(ho.cx + ho.w / 2, x0, x1));
  }
  const xs = [...bp].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i],
      b = xs[i + 1];
    if (b - a < 0.02) continue;
    const mid = (a + b) / 2;
    const hit = holes.filter((ho) => mid > ho.cx - ho.w / 2 && mid < ho.cx + ho.w / 2);
    const emitSeg = (ya: number, yb: number) => {
      if (yb - ya < 0.02) return;
      S.box(m, mid, ya, lz, b - a, yb - ya, t, c, 0, 0.04);
    };
    if (hit.length === 0) emitSeg(0, h);
    else {
      let cur = 0;
      for (const ho of [...hit].sort((p, q) => p.y0 - q.y0)) {
        emitSeg(cur, ho.y0);
        cur = Math.max(cur, ho.y1);
      }
      emitSeg(cur, h);
    }
    // colliders: skip door openings (holes that reach the floor)
    const door = hit.some((ho) => ho.y0 < 0.3);
    if (!door) S.obb(mid, lz, b - a, t + 0.08);
  }
}

/** wall along local Z at x-position lx */
export function wallZ(S: Struct, m: string, lx: number, t: number, h: number, wallD: number, holes: Hole[], c: RGB) {
  // reuse wallX logic in the transposed frame: build segments manually
  const z0 = -wallD / 2,
    z1 = wallD / 2;
  const bp = new Set<number>([z0, z1]);
  for (const ho of holes) {
    bp.add(clamp(ho.cx - ho.w / 2, z0, z1));
    bp.add(clamp(ho.cx + ho.w / 2, z0, z1));
  }
  const zs = [...bp].sort((a, b) => a - b);
  for (let i = 0; i < zs.length - 1; i++) {
    const a = zs[i],
      b = zs[i + 1];
    if (b - a < 0.02) continue;
    const mid = (a + b) / 2;
    const hit = holes.filter((ho) => mid > ho.cx - ho.w / 2 && mid < ho.cx + ho.w / 2);
    const emitSeg = (ya: number, yb: number) => {
      if (yb - ya < 0.02) return;
      S.box(m, lx, ya, mid, t, yb - ya, b - a, c, 0, 0.04);
    };
    if (hit.length === 0) emitSeg(0, h);
    else {
      let cur = 0;
      for (const ho of [...hit].sort((p, q) => p.y0 - q.y0)) {
        emitSeg(cur, ho.y0);
        cur = Math.max(cur, ho.y1);
      }
      emitSeg(cur, h);
    }
    const door = hit.some((ho) => ho.y0 < 0.3);
    if (!door) S.obb(lx, mid, t + 0.08, b - a);
  }
}

// ------------------------------------------------------------------ furniture
export function f_bed(S: Struct, lx: number, lz: number, rot: number, blanket: RGB = PAL.clothB) {
  const s = new Struct(S.B, S.col, S.wx(lx, lz), S.y, S.wz(lx, lz), S.rot + rot);
  s.box("plank", 0, 0.02, 0, 2.3, 0.42, 1.25, PAL.woodD, 0, 0.05);
  s.box("prop", 0, 0.44, 0, 2.12, 0.22, 1.1, hex(0xe8e2d2), 0, 0.06);
  s.box("prop", -0.78, 0.62, 0, 0.5, 0.16, 0.95, hex(0xf2eee2), 0, 0.08);
  s.box("plank", 0.42, 0.62, 0, 1.25, 0.12, 1.12, blanket, 0, 0.1);
  s.box("plank", -1.15, 0.02, 0, 0.12, 1.05, 1.35, PAL.woodD, 0, 0.04); // headboard
  s.obb(0, 0, 2.4, 1.35);
  return { x: s.wx(-0.4, 1.2), y: s.y, z: s.wz(-0.4, 1.2) };
}

export function f_table(S: Struct, lx: number, lz: number, w: number, d: number, rot = 0) {
  const s = new Struct(S.B, S.col, S.wx(lx, lz), S.y, S.wz(lx, lz), S.rot + rot);
  s.box("plank", 0, 0.72, 0, w, 0.14, d, PAL.woodL, 0, 0.05);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) s.box("plank", (sx * (w - 0.3)) / 2, 0, (sz * (d - 0.3)) / 2, 0.16, 0.72, 0.16, PAL.woodD, 0, 0.04);
  s.obb(0, 0, w + 0.15, d + 0.15);
}

export function f_chair(S: Struct, lx: number, lz: number, rot: number) {
  const s = new Struct(S.B, S.col, S.wx(lx, lz), S.y, S.wz(lx, lz), S.rot + rot);
  s.box("plank", 0, 0.42, 0, 0.55, 0.1, 0.55, PAL.woodL, 0, 0.05);
  s.box("plank", 0, 0.5, -0.24, 0.55, 0.75, 0.09, PAL.wood, 0, 0.05);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) s.box("plank", sx * 0.2, 0, sz * 0.2, 0.09, 0.42, 0.09, PAL.woodD, 0, 0.04);
  s.obb(0, 0, 0.62, 0.62);
}

export function f_shelf(S: Struct, lx: number, lz: number, rot: number, r: () => number) {
  const s = new Struct(S.B, S.col, S.wx(lx, lz), S.y, S.wz(lx, lz), S.rot + rot);
  s.box("plank", 0, 0, 0, 2.0, 0.1, 0.42, PAL.woodD, 0, 0.05);
  s.box("plank", -0.95, 0.55, 0, 0.1, 2.2, 0.42, PAL.woodD, 0, 0.04);
  s.box("plank", 0.95, 0.55, 0, 0.1, 2.2, 0.42, PAL.woodD, 0, 0.04);
  for (const py of [0.62, 1.3, 1.95]) s.box("plank", 0, py, 0, 1.95, 0.08, 0.4, PAL.wood, 0, 0.05);
  const potCols = [0xb85a3a, 0x8a7a4a, 0x6a8a9a, 0x9a6a8a, 0xc8a040];
  for (let i = 0; i < 7; i++) {
    const px = -0.75 + (i % 4) * 0.5 + r() * 0.12;
    const py = i < 4 ? 0.72 : 1.4;
    if (r() < 0.55) s.cyl("prop", px, py, (r() - 0.5) * 0.12, 0.13, 0.17, 0.3 + r() * 0.18, 6, hex(potCols[i % 5]), 0.1);
    else s.box("prop", px, py, (r() - 0.5) * 0.12, 0.16, 0.32 + r() * 0.14, 0.26, hex(potCols[(i + 2) % 5]), r(), 0.12);
  }
  s.box("emit", 0.6, 2.06, 0, 0.22, 0.14, 0.22, hex(0xffe08a), 0, 0);
  s.obb(0, 0, 2.1, 0.55);
}

export function f_fireplace(S: Struct, lx: number, lz: number, rot: number, glow: GlowSpot[], emitters: Emitter[]) {
  const s = new Struct(S.B, S.col, S.wx(lx, lz), S.y, S.wz(lx, lz), S.rot + rot);
  s.box("brick", 0, 0, 0, 2.3, 0.28, 1.15, PAL.stoneD, 0, 0.05);
  s.box("brick", -0.85, 0.28, 0, 0.55, 2.35, 1.05, PAL.stone, 0, 0.05);
  s.box("brick", 0.85, 0.28, 0, 0.55, 2.35, 1.05, PAL.stone, 0, 0.05);
  s.box("brick", 0, 2.63, 0, 2.3, 0.3, 1.15, PAL.stoneD, 0, 0.05);
  s.box("emit", 0, 0.35, 0, 1.15, 0.5, 0.55, hex(0xff8a2a), 0, 0);
  s.box("plank", 0, 0.62, 0.1, 1.2, 0.16, 0.16, PAL.woodD, 0.4);
  s.box("plank", 0, 0.62, 0.1, 1.2, 0.16, 0.16, PAL.woodD, -0.5);
  s.obb(0, 0, 2.4, 1.2);
  const wx = s.wx(0, 0.35),
    wz = s.wz(0, 0.35);
  emitters.push({ kind: "fire", x: wx, y: s.y + 0.75, z: wz });
  glow.push({ x: wx, y: s.y + 1.5, z: wz, c: 0xff8a40 });
}

export function f_rug(S: Struct, lx: number, lz: number, w: number, d: number, c: RGB, rot = 0) {
  S.box("plank", lx, 0.02, lz, w, 0.05, d, c, rot, 0.12);
}

export function f_candle(S: Struct, lx: number, ly: number, lz: number, glow: GlowSpot[]) {
  S.cyl("prop", lx, ly, lz, 0.07, 0.09, 0.26, 5, hex(0xe8e0c8), 0.04);
  S.box("emit", lx, ly + 0.32, lz, 0.1, 0.16, 0.1, hex(0xffd27a), 0, 0);
  glow.push({ x: S.wx(lx, lz), y: S.y + ly + 0.5, z: S.wz(lx, lz), c: 0xffc56a });
}

export function f_barrel(S: Struct, lx: number, lz: number) {
  S.cyl("plank", lx, 0, lz, 0.5, 0.45, 1.0, 7, hex(0x7a5a38));
  S.circ(lx, lz, 0.5);
}
export function f_crate(S: Struct, lx: number, lz: number, s = 1, rot = 0) {
  S.box("plank", lx, 0, lz, s, s, s, hex(0x8a6a40), rot, 0.1);
  S.obb(lx, lz, s * 1.1, s * 1.1);
}
export function f_pew(S: Struct, lx: number, lz: number, len: number) {
  S.box("plank", lx, 0.42, lz, len, 0.12, 0.55, PAL.wood, 0, 0.05);
  S.box("plank", lx, 0.52, lz - 0.26, len, 0.62, 0.1, PAL.woodL, 0, 0.05);
  for (const sx of [-1, 1]) S.box("plank", lx + sx * (len / 2 - 0.2), 0, lz, 0.14, 0.42, 0.55, PAL.woodD, 0, 0.04);
  S.obb(lx, lz, len, 0.7);
}
export function f_anvil(S: Struct, lx: number, lz: number) {
  S.box("plank", lx, 0, lz, 0.7, 0.55, 0.5, PAL.woodD);
  S.box("rock", lx, 0.55, lz, 0.55, 0.32, 0.42, PAL.iron, 0, 0.08);
  S.box("rock", lx, 0.87, lz, 0.95, 0.18, 0.3, PAL.iron, 0, 0.08);
  S.circ(lx, lz, 0.55);
}
export function f_counter(S: Struct, lx: number, lz: number, len: number, rot = 0) {
  const s = new Struct(S.B, S.col, S.wx(lx, lz), S.y, S.wz(lx, lz), S.rot + rot);
  s.box("plank", 0, 0, 0, len, 1.05, 0.8, PAL.wood, 0, 0.05);
  s.box("plank", 0, 1.05, 0, len + 0.25, 0.12, 1.05, PAL.woodL, 0, 0.05);
  s.obb(0, 0, len, 1.1);
}

// ------------------------------------------------------------------ houses
export interface HouseInst {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rot: number;
  cs: number;
  sn: number;
  w: number;
  d: number;
  roof: THREE.Group;
  bed?: { x: number; y: number; z: number };
  door: { x: number; y: number; z: number };
}

export interface BuildCtx {
  B: Batcher;
  col: ColliderGrid;
  mats: Record<string, THREE.Material>;
  glow: GlowSpot[];
  emitters: Emitter[];
}

export type HouseKind = "home" | "elder" | "smithy" | "tavern" | "chapel" | "storage" | "hall";

export interface HouseOpts {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rot: number;
  w: number;
  d: number;
  wallH: number;
  style: 0 | 1 | 2; // wood / plaster+timber / stone
  roofC: RGB;
  kind: HouseKind;
  seed: number;
  chimney?: boolean;
}

export function buildHouse(C: BuildCtx, o: HouseOpts): HouseInst {
  const r = mulberry32(o.seed);
  const S = new Struct(C.B, C.col, o.x, o.y, o.z, o.rot);
  const RB = new Batcher(C.mats); // roof batcher → own group
  const R = new Struct(RB, C.col, o.x, o.y, o.z, o.rot);
  const { w, d, wallH: h } = o;
  const wallM = o.style === 0 ? "plank" : o.style === 1 ? "prop" : "brick";
  const wallC = o.style === 0 ? mixc(PAL.wood, PAL.woodL, r()) : o.style === 1 ? mixc(PAL.plaster, PAL.plasterW, r()) : mixc(PAL.stone, hex(0xb0aa9a), r());
  const t = 0.38;
  const doorW = 2.3,
    doorH = 2.75;
  const winY0 = 1.35,
    winY1 = 2.35,
    winW = 1.15;

  // ---- foundation & floor
  S.box("brick", 0, -1.5, 0, w + 1.0, 1.7, d + 1.0, PAL.stoneD, 0, 0.05);
  S.box("plank", 0, -0.12, 0, w + 0.1, 0.24, d + 0.1, o.style === 2 ? PAL.stoneD : PAL.woodD, 0, 0.04);

  // ---- walls (front is +z, door at x=0)
  const frontWin = [-w * 0.28, w * 0.28].map((cx) => ({ cx, w: winW, y0: winY0, y1: winY1 }));
  wallX(S, wallM, d / 2, t, h, w, [{ cx: 0, w: doorW, y0: -0.2, y1: doorH }, ...frontWin], wallC);
  wallX(S, wallM, -d / 2, t, h, w, [{ cx: -w * 0.22, w: winW, y0: winY0, y1: winY1 }, { cx: w * 0.22, w: winW, y0: winY0, y1: winY1 }], wallC);
  wallZ(S, wallM, -w / 2, t, h, d, [{ cx: 0, w: winW, y0: winY0, y1: winY1 }], wallC);
  wallZ(S, wallM, w / 2, t, h, d, [{ cx: 0, w: winW, y0: winY0, y1: winY1 }], wallC);

  // window glass (glow) + sills + frames
  const glass = (lx: number, lz: number, rot: number) => {
    S.box("emit", lx, (winY0 + winY1) / 2, lz, rot ? 0.1 : winW, winY1 - winY0, rot ? winW : 0.1, PAL.glowWin, 0, 0);
  };
  for (const cx of [-w * 0.28, w * 0.28]) glass(cx, d / 2 + 0.02, 0);
  for (const cx of [-w * 0.22, w * 0.22]) glass(cx, -d / 2 - 0.02, 0);
  glass(-w / 2 - 0.02, 0, 1);
  glass(w / 2 + 0.02, 0, 1);
  // timber trim
  S.box("plank", 0, h + 0.06, d / 2, w + 0.3, 0.22, t + 0.18, PAL.woodD, 0, 0.04);
  S.box("plank", 0, h + 0.06, -d / 2, w + 0.3, 0.22, t + 0.18, PAL.woodD, 0, 0.04);
  S.box("plank", -w / 2, h + 0.06, 0, t + 0.18, 0.22, d + 0.3, PAL.woodD, 0, 0.04);
  S.box("plank", w / 2, h + 0.06, 0, t + 0.18, 0.22, d + 0.3, PAL.woodD, 0, 0.04);
  if (o.style === 1) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box("plank", (sx * w) / 2, 0.5, (sz * d) / 2, 0.35, h + 0.1, 0.35, PAL.woodD, 0, 0.03);
  }
  // door: frame + opened leaf swung inward beside the opening
  S.box("plank", -doorW / 2 - 0.12, 0, d / 2, 0.22, doorH + 0.2, t + 0.1, PAL.woodD, 0, 0.04);
  S.box("plank", doorW / 2 + 0.12, 0, d / 2, 0.22, doorH + 0.2, t + 0.1, PAL.woodD, 0, 0.04);
  S.box("plank", 0, doorH + 0.1, d / 2, doorW + 0.5, 0.22, t + 0.1, PAL.woodD, 0, 0.04);
  const leaf = new Struct(C.B, C.col, S.wx(-doorW / 2 + 0.15, d / 2 - 1.1), o.y, S.wz(-doorW / 2 + 0.15, d / 2 - 1.1), o.rot + 1.35);
  leaf.box("plank", 0, 0, 0, 1.05, doorH - 0.15, 0.12, PAL.wood, 0, 0.05);
  leaf.box("emit", 0.32, doorH * 0.55, 0.08, 0.14, 0.14, 0.1, hex(0xd8b048), 0, 0);
  // steps
  S.box("brick", 0, -0.42, d / 2 + 1.0, doorW + 1.2, 0.35, 1.5, PAL.stone, 0, 0.06);
  S.box("brick", 0, -0.22, d / 2 + 0.55, doorW + 0.6, 0.28, 0.9, PAL.stone, 0, 0.06);

  // ---- roof group: slopes, gables, ceiling, ridge, chimney
  const o2 = 0.75;
  const hh = Math.min(w, d) * 0.5 + 1.1;
  const W = w / 2 + o2,
    D = d / 2 + o2,
    y0 = h + 0.15;
  R.quad("roof", [-W, y0, -D], [-W, y0, D], [0, y0 + hh, D], [0, y0 + hh, -D], o.roofC, [0, 0, 3, 0, 3, 3, 0, 3]);
  R.quad("roof", [W, y0, D], [W, y0, -D], [0, y0 + hh, -D], [0, y0 + hh, D], mulc(o.roofC, 0.82), [0, 0, 3, 0, 3, 3, 0, 3]);
  const hf = (hh * (w / 2)) / (w / 2 + o2);
  R.tri(wallM, [-w / 2, y0 - 0.15, d / 2], [w / 2, y0 - 0.15, d / 2], [0, y0 + hf, d / 2], wallC);
  R.tri(wallM, [w / 2, y0 - 0.15, -d / 2], [-w / 2, y0 - 0.15, -d / 2], [0, y0 + hf, -d / 2], wallC);
  R.box("plank", 0, y0 + hh - 0.12, 0, w * 0.25, 0.26, d * 1.02 + 1.2, PAL.woodD, 0, 0.05); // ridge beam
  R.box("plank", 0, y0 - 0.18, D, w + 1.4, 0.2, 0.28, PAL.woodD, 0, 0.05);
  R.box("plank", 0, y0 - 0.18, -D, w + 1.4, 0.2, 0.28, PAL.woodD, 0, 0.05);
  R.box("plank", 0, h - 0.06, 0, w - 0.15, 0.18, d - 0.15, PAL.woodD, 0, 0.04); // ceiling (hides with roof)
  if (o.chimney !== false) {
    R.box("brick", w / 2 - 1.15, h - 0.6, -d / 4, 1.0, hh + 1.4, 1.0, PAL.stoneD, 0, 0.05);
    R.box("brick", w / 2 - 1.15, h + hh + 0.8, -d / 4, 1.3, 0.35, 1.3, PAL.stone, 0, 0.05);
    if (o.kind !== "smithy") C.emitters.push({ kind: "glow", x: R.wx(w / 2 - 1.15, -d / 4), y: o.y + h + hh + 1.3, z: R.wz(w / 2 - 1.15, -d / 4) });
  }

  // ---- interior
  let bed: HouseInst["bed"];
  const cx = 0,
    cz = 0;
  void cx;
  void cz;
  if (o.kind === "home" || o.kind === "hall" || o.kind === "elder") {
    const bedPos = f_bed(S, -w / 2 + 1.7, -d / 2 + 1.4, 0, [PAL.clothB, PAL.clothR, PAL.clothG][Math.floor(r() * 3)]);
    bed = bedPos;
    f_table(S, w * 0.16, d * 0.1, 1.9, 1.15, r() * 0.4 - 0.2);
    f_chair(S, w * 0.16 - 1.45, d * 0.1, Math.PI / 2);
    if (r() < 0.7) f_chair(S, w * 0.16 + 1.45, d * 0.1, -Math.PI / 2);
    f_shelf(S, w / 2 - 0.75, -d / 2 + 1.5, -Math.PI / 2, r);
    f_rug(S, w * 0.1, d * 0.08, 3.2, 2.2, mixc(hex(0x8a3a3a), hex(0x3a5a8a), r()), r() * 0.3);
    f_fireplace(S, -w / 2 + 1.45, d * 0.22, Math.PI / 2, C.glow, C.emitters);
    f_candle(S, w * 0.16 - 0.6, 0.86, d * 0.1 - 0.3, C.glow);
    if (r() < 0.6) {
      f_barrel(S, w / 2 - 1.1, d / 2 - 1.2);
      f_crate(S, w / 2 - 1.9, d / 2 - 1.3, 0.8, r());
    }
    if (o.kind === "elder") {
      // extra bookshelves + long council table
      f_shelf(S, -w / 2 + 2.8, -d / 2 + 0.65, 0, r);
      f_shelf(S, 0, -d / 2 + 0.65, 0, r);
      f_candle(S, -w / 2 + 1.2, 0.86, -d / 2 + 2.6, C.glow);
      f_candle(S, w / 2 - 1.2, 0.86, -d / 2 + 2.6, C.glow);
      f_rug(S, 0, d * 0.16, 4.6, 3.0, hex(0x5a2a4a));
    }
  } else if (o.kind === "smithy") {
    f_fireplace(S, -w / 2 + 1.55, -d / 2 + 1.7, Math.PI / 2, C.glow, C.emitters); // forge
    f_anvil(S, -w * 0.12, d * 0.05);
    f_barrel(S, -w * 0.12 + 1.6, d * 0.05 + 0.6);
    f_shelf(S, w / 2 - 0.75, -d / 2 + 1.6, -Math.PI / 2, r);
    f_crate(S, w / 2 - 1.4, d / 2 - 1.4, 0.95, r());
    f_crate(S, w / 2 - 2.3, d / 2 - 1.1, 0.75, r());
    // weapon rack
    S.box("plank", 0.4, 1.5, -d / 2 + 0.45, 2.3, 0.12, 0.14, PAL.woodD);
    for (let i = 0; i < 3; i++) {
      S.box("prop", -0.3 + i * 0.7, 1.62, -d / 2 + 0.55, 0.09, 1.35, 0.09, PAL.iron, (i - 1) * 0.12, 0.06);
    }
    f_candle(S, w / 2 - 1.0, 0.86, d / 2 - 1.0, C.glow);
    C.glow.push({ x: S.wx(-w / 2 + 1.55, -d / 2 + 1.7), y: o.y + 1.9, z: S.wz(-w / 2 + 1.55, -d / 2 + 1.7), c: 0xff7a30 });
  } else if (o.kind === "tavern") {
    f_counter(S, -w / 2 + 2.6, 0, Math.min(5.5, d * 0.7), Math.PI / 2);
    f_table(S, w * 0.22, -d * 0.22, 2.1, 1.2, 0.1);
    f_chair(S, w * 0.22, -d * 0.22 + 1.35, Math.PI);
    f_chair(S, w * 0.22, -d * 0.22 - 1.35, 0);
    f_table(S, w * 0.22, d * 0.26, 2.1, 1.2, -0.12);
    f_chair(S, w * 0.22, d * 0.26 + 1.35, Math.PI);
    f_chair(S, w * 0.22, d * 0.26 - 1.35, 0);
    f_fireplace(S, w / 2 - 1.5, 0, -Math.PI / 2, C.glow, C.emitters);
    f_shelf(S, -w / 2 + 0.7, -d / 2 + 1.4, Math.PI / 2, r);
    f_barrel(S, -w / 2 + 1.1, d / 2 - 1.3);
    f_barrel(S, -w / 2 + 2.1, d / 2 - 1.1);
    f_candle(S, w * 0.22 - 0.7, 0.86, -d * 0.22, C.glow);
    f_candle(S, w * 0.22 + 0.7, 0.86, d * 0.26, C.glow);
    f_rug(S, w * 0.2, 0, 3.4, 4.2, hex(0x6a3a2a));
  } else if (o.kind === "chapel") {
    // rows of pews facing the altar wall (-z)
    for (let i = 0; i < 3; i++) f_pew(S, 0, d * 0.16 + i * 1.5, Math.min(5.2, w * 0.7));
    S.box("brick", 0, 0, -d / 2 + 1.15, 3.2, 1.05, 1.15, PAL.stone, 0, 0.05);
    S.box("emit", 0, 1.05, -d / 2 + 1.15, 1.1, 1.7, 0.5, hex(0x8ae0ff), 0, 0);
    S.box("brick", 0, 2.75, -d / 2 + 1.15, 3.6, 0.28, 1.35, PAL.stoneD, 0, 0.05);
    S.obb(0, -d / 2 + 1.15, 3.4, 1.3);
    f_candle(S, -1.6, 1.05, -d / 2 + 1.15, C.glow);
    f_candle(S, 1.6, 1.05, -d / 2 + 1.15, C.glow);
    f_rug(S, 0, -d * 0.12, 2.2, d * 0.55, hex(0x3a4a8a));
    C.glow.push({ x: S.wx(0, -d / 2 + 1.15), y: o.y + 2.2, z: S.wz(0, -d / 2 + 1.15), c: 0x8ae0ff });
    C.emitters.push({ kind: "glow", x: S.wx(0, -d / 2 + 1.15), y: o.y + 1.8, z: S.wz(0, -d / 2 + 1.15) });
  } else {
    // storage
    for (let i = 0; i < 3; i++) f_crate(S, -w / 2 + 1.3 + (i % 2) * 1.2, -d / 2 + 1.2 + Math.floor(i / 2) * 1.3, 0.9, r());
    f_barrel(S, w / 2 - 1.2, -d / 2 + 1.2);
    f_barrel(S, w / 2 - 1.2, -d / 2 + 2.3);
    f_shelf(S, 0, -d / 2 + 0.7, 0, r);
    f_candle(S, 0.8, 0.86, d / 2 - 1.4, C.glow);
    bed = f_bed(S, w / 2 - 1.7, d / 2 - 1.7, Math.PI, PAL.clothR);
  }

  // window glow spots for night readability
  C.glow.push({ x: S.wx(0, d / 2 + 1.6), y: o.y + 2.0, z: S.wz(0, d / 2 + 1.6), c: 0xffc56a });

  const roofGroup = new THREE.Group();
  RB.build(roofGroup);

  return {
    id: o.id,
    name: o.name,
    x: o.x,
    y: o.y,
    z: o.z,
    rot: o.rot,
    cs: S.cs,
    sn: S.sn,
    w,
    d,
    roof: roofGroup,
    bed,
    door: { x: S.wx(0, d / 2 + 1.6), y: o.y, z: S.wz(0, d / 2 + 1.6) },
  };
}

// ------------------------------------------------------------------ boss shrine
export interface ShrineInst {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rot: number;
  r: number;
  altar: { x: number; y: number; z: number };
  accent: number;
}

export function buildBossShrine(C: BuildCtx, o: { id: string; name: string; x: number; y: number; z: number; rot: number; r: number; accent: number; seed: number; ruins?: number }): ShrineInst {
  const r = mulberry32(o.seed);
  const S = new Struct(C.B, C.col, o.x, o.y, o.z, o.rot);
  const R2 = o.r;
  const acc = hex(o.accent);
  const st = mixc(PAL.stone, PAL.moss, 0.22);
  const stD = mixc(PAL.stoneD, PAL.moss, 0.3);

  // ---- two-tier circular platform
  S.cyl("brick", 0, -1.6, 0, R2, R2 + 1.4, 1.9, 18, stD);
  S.cyl("brick", 0, -0.45, 0, R2 * 0.82, R2 * 0.9, 0.75, 18, st);
  S.cyl("brick", 0, 0.28, 0, R2 * 0.55, R2 * 0.62, 0.32, 16, mixc(st, PAL.stoneL, 0.3));
  // radial floor cracks
  for (let i = 0; i < 7; i++) {
    const a = r() * TAU,
      rr = R2 * (0.3 + r() * 0.5);
    S.box("brick", Math.cos(a) * rr, 0.61, Math.sin(a) * rr, 1.6 + r() * 2.4, 0.06, 0.35, stD, a, 0.2);
  }
  // stairs on the +z side
  for (let i = 0; i < 4; i++) {
    S.box("brick", 0, -1.62 + i * 0.5, R2 * 0.92 - i * 1.05, 6.4 - i * 0.3, 0.52, 1.25, st, 0, 0.06);
  }
  // low broken outer wall segments
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.31;
    if (Math.abs(a - Math.PI / 2) < 0.55) continue; // stair gap
    const hgt = 0.7 + r() * 1.5;
    S.box("brick", Math.cos(a) * R2 * 0.97, 0.3, Math.sin(a) * R2 * 0.97, 2.6, hgt, 0.8, stD, -a + Math.PI / 2, 0.1);
    S.obb(Math.cos(a) * R2 * 0.97, Math.sin(a) * R2 * 0.97, 2.6, 0.9);
  }
  // pillars
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.39;
    const broken = r() < (o.ruins ?? 0.42);
    const ph = broken ? 1.6 + r() * 2.6 : 5.6 + r() * 1.6;
    const px = Math.cos(a) * R2 * 0.62,
      pz = Math.sin(a) * R2 * 0.62;
    S.cyl("brick", px, -0.2, pz, 0.62, 0.78, ph + 0.4, 8, mixc(st, PAL.stoneL, r() * 0.35));
    if (!broken) {
      S.box("brick", px, ph + 0.2, pz, 1.75, 0.42, 1.75, stD, a, 0.06);
      S.box("brick", px, ph + 0.62, pz, 1.35, 0.28, 1.35, st, a, 0.06);
    } else {
      // rubble at the base
      S.blob("rock", px + (r() - 0.5) * 2.2, 0.05, pz + (r() - 0.5) * 2.2, 0.55 + r() * 0.5, stD, r, 0.65, 0.5);
    }
    S.circ(px, pz, 0.85);
    if (!broken && i % 2 === 0) {
      S.box("emit", px, ph - 0.4, pz, 0.28, 0.28, 0.28, mulc(acc, 1), 0, 0);
      C.glow.push({ x: S.wx(px, pz), y: o.y + ph + 0.2, z: S.wz(px, pz), c: o.accent });
    }
  }

  // ---- altar at the centre
  S.box("brick", 0, 0.55, 0, 4.4, 0.75, 3.4, stD, 0, 0.05);
  S.box("brick", 0, 1.3, 0, 3.1, 0.55, 2.3, st, 0, 0.05);
  S.box("brick", 0, 1.85, 0, 2.1, 0.35, 1.55, mixc(st, PAL.stoneL, 0.5), 0, 0.05);
  S.circ(0, 0, 2.6);
  // the shrine crystal: double pyramid above the altar
  {
    const top = coneGeo(0.85, 2.4, 5, acc, 0.02, r);
    top.translate(0, 2.2, 0);
    const bot = coneGeo(0.85, 1.5, 5, mulc(acc, 0.6), 0.02, r);
    bot.rotateX(Math.PI);
    bot.translate(0, 2.2, 0);
    C.B.add("emit", top, mat(S.wx(0, 0), o.y + 2.6, S.wz(0, 0), 0, 0, 0));
    C.B.add("emit", bot, mat(S.wx(0, 0), o.y + 2.6, S.wz(0, 0), 0, 0, 0));
    top.dispose();
    bot.dispose();
  }
  C.glow.push({ x: o.x, y: o.y + 5.2, z: o.z, c: o.accent });
  C.emitters.push({ kind: "glow", x: o.x, y: o.y + 4.4, z: o.z });

  // ---- braziers at the diagonals
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    const bx = Math.cos(a) * R2 * 0.52,
      bz = Math.sin(a) * R2 * 0.52;
    S.cyl("brick", bx, 0.55, bz, 0.34, 0.5, 1.55, 7, stD);
    S.cyl("rock", bx, 1.95, bz, 0.62, 0.4, 0.55, 8, PAL.iron, 0.08);
    S.box("emit", bx, 2.15, bz, 0.72, 0.35, 0.72, hex(0xffa040), 0, 0);
    S.circ(bx, bz, 0.6);
    const wx = S.wx(bx, bz),
      wz = S.wz(bx, bz);
    C.emitters.push({ kind: "fire", x: wx, y: o.y + 2.5, z: wz });
    C.glow.push({ x: wx, y: o.y + 3.1, z: wz, c: 0xff9a50 });
  }

  // ---- banner poles flanking the stairs
  for (const sx of [-1, 1]) {
    const px = sx * 4.6,
      pz = R2 * 0.86;
    S.cyl("plank", px, 0.3, pz, 0.14, 0.18, 5.2, 6, PAL.woodD);
    S.box("plank", px, 5.4, pz, 1.0, 0.16, 0.16, PAL.woodD);
    const bm = "plank";
    S.quad(bm, [px - 0.75, 5.2, pz], [px + 0.75, 5.2, pz], [px + 0.6, 2.2, pz], [px - 0.6, 2.2, pz], mixc(acc, [1, 1, 1], 0.15), [0, 0, 1, 0, 1, 2, 0, 2]);
    S.circ(px, pz, 0.3);
    C.glow.push({ x: S.wx(px, pz), y: o.y + 5.6, z: S.wz(px, pz), c: o.accent });
  }

  // ---- rubble scattered on the terrace
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU,
      rr = R2 * (0.28 + r() * 0.55);
    S.blob("rock", Math.cos(a) * rr, 0.32, Math.sin(a) * rr, 0.4 + r() * 0.55, stD, r, 0.6, 0.5);
  }

  return {
    id: o.id,
    name: o.name,
    x: o.x,
    y: o.y,
    z: o.z,
    rot: o.rot,
    r: R2,
    altar: { x: S.wx(0, 4.4), y: o.y + 0.35, z: S.wz(0, 4.4) },
    accent: o.accent,
  };
}

// ------------------------------------------------------------------ small rest shrine (safe)
export function buildRestShrine(C: BuildCtx, o: { id: string; x: number; y: number; z: number; rot: number; seed: number; accent?: number }) {
  const r = mulberry32(o.seed);
  const S = new Struct(C.B, C.col, o.x, o.y, o.z, o.rot);
  const acc = hex(o.accent ?? 0x6ad8ff);
  S.cyl("brick", 0, -0.9, 0, 3.2, 3.7, 1.25, 10, PAL.stone);
  S.cyl("brick", 0, 0.32, 0, 2.3, 2.7, 0.5, 10, PAL.stoneD);
  // crystal obelisk
  S.cyl("brick", 0, 0.82, 0, 1.05, 1.35, 0.55, 8, PAL.stone);
  const top = coneGeo(0.62, 2.1, 4, acc, 0.02, r);
  top.translate(0, 1.45, 0);
  const bot = coneGeo(0.62, 1.35, 4, mulc(acc, 0.6), 0.02, r);
  bot.rotateX(Math.PI);
  bot.translate(0, 1.45, 0);
  C.B.add("emit", top, mat(S.wx(0, 0), o.y + 1.75, S.wz(0, 0), 0, 0, 0));
  C.B.add("emit", bot, mat(S.wx(0, 0), o.y + 1.75, S.wz(0, 0), 0, 0, 0));
  top.dispose();
  bot.dispose();
  S.circ(0, 0, 1.7);
  C.emitters.push({ kind: "glow", x: o.x, y: o.y + 3.2, z: o.z });
  C.glow.push({ x: o.x, y: o.y + 3.4, z: o.z, c: o.accent ?? 0x6ad8ff });
  // two votive braziers + bench
  for (const sx of [-1, 1]) {
    S.cyl("brick", sx * 2.5, 0.32, 1.2, 0.28, 0.4, 1.15, 6, PAL.stoneD);
    S.box("emit", sx * 2.5, 1.55, 1.2, 0.55, 0.3, 0.55, hex(0xffc56a), 0, 0);
    S.circ(sx * 2.5, 1.2, 0.45);
    C.glow.push({ x: S.wx(sx * 2.5, 1.2), y: o.y + 2.1, z: S.wz(sx * 2.5, 1.2), c: 0xffb060 });
    C.emitters.push({ kind: "fire", x: S.wx(sx * 2.5, 1.2), y: o.y + 1.8, z: S.wz(sx * 2.5, 1.2) });
  }
  f_pew(S, 0, -2.35, 3.4);
  return { id: o.id, x: o.x, y: o.y, z: o.z };
}

// ------------------------------------------------------------------ bridge (decorates a terrain causeway)
export function buildBridge(C: BuildCtx, o: { x: number; y: number; z: number; rot: number; len: number; width: number; seed: number }) {
  const r = mulberry32(o.seed);
  const S = new Struct(C.B, C.col, o.x, o.y, o.z, o.rot);
  const half = o.len / 2,
    hw = o.width / 2;
  // deck edging stones
  S.box("brick", 0, 0.06, hw - 0.28, o.len, 0.32, 0.62, PAL.stone, 0, 0.06);
  S.box("brick", 0, 0.06, -hw + 0.28, o.len, 0.32, 0.62, PAL.stone, 0, 0.06);
  // parapets with colliders (segments leave the deck walkable)
  for (const sz of [-1, 1]) {
    S.box("brick", 0, 0.38, sz * (hw - 0.28), o.len, 0.85, 0.42, PAL.stoneD, 0, 0.07);
    S.obb(0, sz * (hw - 0.28), o.len, 0.5);
    for (let i = -2; i <= 2; i++) {
      S.box("brick", i * (o.len / 5), 1.2, sz * (hw - 0.28), 0.75, 0.45, 0.75, PAL.stone, 0, 0.08);
    }
  }
  // side arches (decorative facing)
  for (const sz of [-1, 1]) {
    for (const i of [-0.22, 0.22]) {
      S.box("brick", i * o.len, -1.4, sz * (hw + 0.15), o.len * 0.34, 2.9, 0.5, PAL.stoneD, 0, 0.1);
    }
    S.box("brick", 0, -1.8, sz * (hw + 0.15), o.len * 0.2, 1.2, 0.5, PAL.stoneD, 0, 0.1);
  }
  // abutments
  for (const sx of [-1, 1]) {
    S.box("brick", sx * (half - 0.4), -1.2, 0, 2.4, 3.2, o.width + 0.8, PAL.stoneD, 0, 0.08);
    S.obb(sx * (half - 0.4), 0, 2.4, o.width + 0.8);
    // end posts with lanterns
    for (const sz of [-1, 1]) {
      const px = sx * (half - 1.1),
        pz = sz * (hw - 0.28);
      S.box("brick", px, 1.28, pz, 0.6, 1.05, 0.6, PAL.stone, 0, 0.07);
      S.box("emit", px, 2.33, pz, 0.5, 0.55, 0.5, hex(0xffc56a), 0, 0);
      C.glow.push({ x: S.wx(px, pz), y: o.y + 2.9, z: S.wz(px, pz), c: 0xffb060 });
    }
  }
  // scattered wear stones on the deck
  for (let i = 0; i < 5; i++) {
    S.box("brick", (r() - 0.5) * o.len * 0.8, 0.24, (r() - 0.5) * o.width * 0.5, 1.3 + r(), 0.1, 1.0 + r() * 0.6, PAL.stone, r() * 0.6, 0.14);
  }
}
