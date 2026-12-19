import * as THREE from "three";
import { World, LOCS, ISLETS, Loc } from "./world";
import { GeoBuilder, RGB, hex, mat, boxGeo, cylGeo, coneGeo, blobGeo, mixc, mulc } from "./geo";
import { mulberry32, smoothstep, clamp, TAU } from "./noise";

// ------------------------------------------------------------------ colliders
export interface Collider {
  x: number;
  z: number;
  r: number;
  hw: number;
  hd: number;
  c: number;
  s: number;
  box: boolean;
}
export class ColliderGrid {
  cs = 16;
  map = new Map<number, Collider[]>();
  private key(i: number, j: number) {
    return (i + 512) * 2048 + (j + 512);
  }
  add(c: Collider) {
    const ext = c.box ? Math.hypot(c.hw, c.hd) : c.r;
    const i0 = Math.floor((c.x - ext) / this.cs),
      i1 = Math.floor((c.x + ext) / this.cs),
      j0 = Math.floor((c.z - ext) / this.cs),
      j1 = Math.floor((c.z + ext) / this.cs);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = this.key(i, j);
        let a = this.map.get(k);
        if (!a) this.map.set(k, (a = []));
        a.push(c);
      }
  }
  circle(x: number, z: number, r: number) {
    this.add({ x, z, r, hw: 0, hd: 0, c: 1, s: 0, box: false });
  }
  obb(x: number, z: number, hw: number, hd: number, rot: number) {
    this.add({ x, z, r: 0, hw, hd, c: Math.cos(rot), s: Math.sin(rot), box: true });
  }
  /** push p out of any collider; returns true if moved */
  resolve(p: { x: number; z: number }, rad: number) {
    let moved = false;
    const i = Math.floor(p.x / this.cs),
      j = Math.floor(p.z / this.cs);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const a = this.map.get(this.key(i + di, j + dj));
        if (!a) continue;
        for (const c of a) {
          if (!c.box) {
            const dx = p.x - c.x,
              dz = p.z - c.z;
            const min = c.r + rad;
            const d2 = dx * dx + dz * dz;
            if (d2 < min * min) {
              const d = Math.sqrt(d2) || 0.001;
              p.x = c.x + (dx / d) * min;
              p.z = c.z + (dz / d) * min;
              moved = true;
            }
          } else {
            const dx = p.x - c.x,
              dz = p.z - c.z;
            const lx = dx * c.c - dz * c.s,
              lz = dx * c.s + dz * c.c;
            const cx = clamp(lx, -c.hw, c.hw),
              cz = clamp(lz, -c.hd, c.hd);
            let ox = lx - cx,
              oz = lz - cz;
            const d2 = ox * ox + oz * oz;
            if (d2 < rad * rad) {
              let nx: number, nz: number;
              if (d2 < 1e-8) {
                const px = c.hw - Math.abs(lx),
                  pz = c.hd - Math.abs(lz);
                if (px < pz) {
                  nx = Math.sign(lx || 1) * (c.hw + rad);
                  nz = lz;
                } else {
                  nx = lx;
                  nz = Math.sign(lz || 1) * (c.hd + rad);
                }
              } else {
                const d = Math.sqrt(d2);
                ox /= d;
                oz /= d;
                nx = cx + ox * rad;
                nz = cz + oz * rad;
              }
              p.x = c.x + nx * c.c + nz * c.s;
              p.z = c.z - nx * c.s + nz * c.c;
              moved = true;
            }
          }
        }
      }
    return moved;
  }
}

// ------------------------------------------------------------------ batcher
export interface Batch {
  mesh: THREE.Mesh;
  cx: number;
  cz: number;
  r: number;
  kind: string;
}
class Batcher {
  size = 128;
  chunks = new Map<string, GeoBuilder>();
  constructor(public mats: Record<string, THREE.Material>) {}
  builder(mat: string, x: number, z: number) {
    const k = `${mat}|${Math.floor(x / this.size)}|${Math.floor(z / this.size)}`;
    let b = this.chunks.get(k);
    if (!b) this.chunks.set(k, (b = new GeoBuilder()));
    return b;
  }
  add(mat: string, g: THREE.BufferGeometry, m: THREE.Matrix4, tint?: RGB) {
    this.builder(mat, m.elements[12], m.elements[14]).addGeometry(g, m, tint);
  }
  build(group: THREE.Group): Batch[] {
    const out: Batch[] = [];
    for (const [k, b] of this.chunks) {
      if (!b.vertCount) continue;
      const [mk, ci, cj] = k.split("|");
      const g = b.build();
      const mesh = new THREE.Mesh(g, this.mats[mk]);
      group.add(mesh);
      const s = g.boundingSphere!;
      out.push({ mesh, cx: s.center.x, cz: s.center.z, r: s.radius, kind: mk });
      void ci;
      void cj;
    }
    return out;
  }
}

function addTuft(b: GeoBuilder, x: number, y: number, z: number, size: number, rot: number, c: RGB, wMul = 1) {
  for (let q = 0; q < 2; q++) {
    const a = rot + q * Math.PI * 0.5;
    const ca = Math.cos(a) * size * 0.5 * wMul,
      sa = Math.sin(a) * size * 0.5 * wMul;
    const base = b.vertCount;
    b.pos.push(x - ca, y, z - sa, x + ca, y, z + sa, x + ca, y + size, z + sa, x - ca, y + size, z - sa);
    for (let i = 0; i < 4; i++) b.nor.push(0, 1, 0);
    const lo = mulc(c, 0.62);
    b.col.push(lo[0], lo[1], lo[2], lo[0], lo[1], lo[2], c[0], c[1], c[2], c[0], c[1], c[2]);
    b.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

// ------------------------------------------------------------------ structure helper (local frame placement)
class Struct {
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
  obb(lx: number, lz: number, w: number, d: number) {
    this.col.obb(this.wx(lx, lz), this.wz(lx, lz), w / 2, d / 2, this.rot);
  }
  circ(lx: number, lz: number, r: number) {
    this.col.circle(this.wx(lx, lz), this.wz(lx, lz), r);
  }
}

// ------------------------------------------------------------------ results
export interface Marker {
  id: string;
  x: number;
  y: number;
  z: number;
  rot: number;
}
export interface Emitter {
  kind: "fire" | "torch" | "mist" | "glow" | "beacon";
  x: number;
  y: number;
  z: number;
}
export interface PropsResult {
  group: THREE.Group;
  batches: Batch[];
  colliders: ColliderGrid;
  markers: Record<string, Marker>;
  emitters: Emitter[];
  windmill: THREE.Group | null;
  flames: THREE.Mesh[];
  glowSpots: { x: number; y: number; z: number; c: number }[];
}

// ------------------------------------------------------------------ main build
export function buildProps(world: World, mats: Record<string, THREE.Material>): PropsResult {
  const group = new THREE.Group();
  const B = new Batcher(mats);
  const colliders = new ColliderGrid();
  const R = mulberry32(90210);
  const markers: Record<string, Marker> = {};
  const emitters: Emitter[] = [];
  const glowSpots: PropsResult["glowSpots"] = [];
  const flames: THREE.Mesh[] = [];
  let windmill: THREE.Group | null = null;

  const palette = {
    wood: hex(0x7a5232),
    woodD: hex(0x4e3322),
    bark: hex(0x6b4a2e),
    plaster: hex(0xe8dcc0),
    stone: hex(0x9a968c),
    stoneD: hex(0x6f6c68),
    roofR: hex(0xb04a36),
    roofB: hex(0x4f6a8a),
    roofG: hex(0x5c7a3c),
    thatch: hex(0xc9a24e),
    moss: hex(0x5b7a3a),
    sandstone: hex(0xd0a468),
    glowWin: hex(0xffd27a),
  };

  // --------------------------------------------------- prototypes
  type Part = { m: string; g: THREE.BufferGeometry };
  const mkPine = (seed: number): Part[] => {
    const r = mulberry32(seed);
    const parts: Part[] = [];
    const t = cylGeo(0.3, 0.45, 3.4, 5, palette.bark, 0.1, r);
    parts.push({ m: "prop", g: t });
    const base = mixc(hex(0x1f4a2a), hex(0x2e5e2a), r());
    const layers = 4 + Math.floor(r() * 2);
    for (let i = 0; i < layers; i++) {
      const rad = (3.0 - i * 0.46) * (0.9 + r() * 0.2);
      const c = coneGeo(rad, 3.1, 7, mulc(base, 0.85 + i * 0.07), 0.12, r);
      c.translate(0, 1.7 + i * 1.7, 0);
      parts.push({ m: "foliage", g: c });
    }
    return parts;
  };
  const mkOak = (seed: number): Part[] => {
    const r = mulberry32(seed);
    const parts: Part[] = [];
    parts.push({ m: "prop", g: cylGeo(0.4, 0.6, 3.6, 6, palette.bark, 0.1, r) });
    const base = mixc(hex(0x3f7a2a), hex(0x6a9a2e), r());
    const offs = [
      [0, 5.2, 0, 2.7],
      [1.6, 4.4, 0.6, 1.9],
      [-1.5, 4.7, -0.8, 2.0],
      [0.3, 6.6, -0.4, 1.8],
    ];
    for (const o of offs) {
      const b = blobGeo(o[3], base, r, 1, 0.85, 0.3, 0.5);
      b.translate(o[0], o[1], o[2]);
      parts.push({ m: "foliage", g: b });
    }
    return parts;
  };
  const mkBirch = (seed: number): Part[] => {
    const r = mulberry32(seed);
    const parts: Part[] = [];
    parts.push({ m: "prop", g: cylGeo(0.2, 0.3, 5.5, 5, hex(0xe6e2d4), 0.18, r) });
    const base = mixc(hex(0x7aa83a), hex(0xb9c24a), r());
    for (const o of [[0, 6.2, 0, 1.9], [0.9, 5.2, 0.5, 1.3], [-0.8, 5.6, -0.6, 1.4]]) {
      const b = blobGeo(o[3], base, r, 1, 1.0, 0.3, 0.5);
      b.translate(o[0], o[1], o[2]);
      parts.push({ m: "foliage", g: b });
    }
    return parts;
  };
  const mkDead = (seed: number): Part[] => {
    const r = mulberry32(seed);
    const parts: Part[] = [];
    const col = hex(0x4a4036);
    parts.push({ m: "prop", g: cylGeo(0.18, 0.5, 5, 5, col, 0.1, r) });
    for (let i = 0; i < 4; i++) {
      const g = cylGeo(0.04, 0.16, 2.6, 4, col, 0.1, r);
      g.rotateZ((0.7 + r() * 0.5) * (i % 2 ? 1 : -1));
      g.rotateY(r() * TAU);
      g.translate(0, 2.2 + i * 0.7, 0);
      parts.push({ m: "prop", g });
    }
    return parts;
  };
  const mkCactus = (seed: number): Part[] => {
    const r = mulberry32(seed);
    const parts: Part[] = [];
    const col = hex(0x4a8a46);
    parts.push({ m: "prop", g: cylGeo(0.5, 0.6, 4.2 + r() * 1.5, 6, col, 0.1, r) });
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      const a = cylGeo(0.3, 0.3, 1.5 + r(), 5, col, 0.1, r);
      a.translate(0.9 * s, 1.5 + i * 0.6, 0);
      parts.push({ m: "prop", g: a });
      const h = cylGeo(0.3, 0.3, 0.9, 5, col, 0.1, r);
      h.rotateZ(Math.PI / 2);
      h.translate(0.45 * s, 1.5 + i * 0.6, 0);
      parts.push({ m: "prop", g: h });
    }
    return parts;
  };
  const mkBush = (seed: number, c1: number, c2: number): Part[] => {
    const r = mulberry32(seed);
    const col = mixc(hex(c1), hex(c2), r());
    const parts: Part[] = [];
    for (let i = 0; i < 3; i++) {
      const b = blobGeo(0.8 + r() * 0.5, col, r, 1, 0.8, 0.3, 0.4);
      b.translate((r() - 0.5) * 1.2, 0.5, (r() - 0.5) * 1.2);
      parts.push({ m: "foliage", g: b });
    }
    return parts;
  };
  const mkRock = (seed: number, c: RGB, squash = 0.75, rad = 1): Part[] => {
    const r = mulberry32(seed);
    const g = blobGeo(rad, c, r, 1, squash, 0.5, 0.4);
    g.translate(0, rad * squash * 0.35, 0);
    return [{ m: "rock", g }];
  };
  const mkMush = (seed: number, cap: number): Part[] => {
    const r = mulberry32(seed);
    const parts: Part[] = [];
    parts.push({ m: "prop", g: cylGeo(0.14, 0.2, 0.9, 5, hex(0xe8e0cc), 0.05, r) });
    const g = blobGeo(0.65, hex(cap), r, 1, 0.55, 0.1, 0.2);
    g.translate(0, 1.0, 0);
    parts.push({ m: "prop", g });
    return parts;
  };
  const P = {
    pine: [1, 2, 3, 4, 5].map((s) => mkPine(s * 17)),
    oak: [1, 2, 3, 4].map((s) => mkOak(s * 23)),
    birch: [1, 2, 3].map((s) => mkBirch(s * 31)),
    dead: [1, 2, 3].map((s) => mkDead(s * 41)),
    cactus: [1, 2, 3].map((s) => mkCactus(s * 43)),
    bush: [1, 2, 3, 4].map((s) => mkBush(s * 5, 0x3f7a2a, 0x6a9a2e)),
    scrub: [1, 2, 3].map((s) => mkBush(s * 9, 0x8a7a3a, 0xa8944a)),
    fern: [1, 2, 3].map((s) => mkBush(s * 13, 0x2f6a3a, 0x3f8a3a)),
    rockG: [1, 2, 3, 4, 5].map((s) => mkRock(s * 7, hex(0x8a8884), 0.75)),
    rockR: [1, 2, 3, 4].map((s) => mkRock(s * 11, hex(0xa86a48), 0.8)),
    rockD: [1, 2, 3].map((s) => mkRock(s * 19, hex(0x6a6a72), 0.8)),
    mush: [mkMush(1, 0xc83c32), mkMush(2, 0xd8a03a), mkMush(3, 0x9c5ac0)],
  };
  const place = (parts: Part[], x: number, y: number, z: number, scale: number, rot: number, tint?: RGB) => {
    const m = mat(x, y, z, 0, rot, 0, scale, scale, scale);
    for (const p of parts) B.add(p.m, p.g, m, tint);
  };
  const pickv = <T,>(arr: T[]) => arr[Math.floor(R() * arr.length) % arr.length];

  // --------------------------------------------------- scatter helpers
  const locBlocked = (x: number, z: number, extra = 0) => {
    for (const l of LOCS) if (Math.hypot(x - l.x, z - l.z) < l.flat * 1.15 + extra) return true;
    return false;
  };
  const w5 = [0, 0, 0, 0, 0];
  const inRiverOrLake = (x: number, z: number, h: number, margin = 0) => {
    const wl = world.waterAt(x, z);
    if (wl > h - 0.4 - margin) return true;
    const id = world.cellIdx(x, z);
    return world.riverDist[id] - world.riverHW[id] < 4 + margin;
  };

  // --------------------------------------------------- trees
  let treeCount = 0;
  const gb = new GeoBuilder(); // unused placeholder for TS
  void gb;
  for (let gz = -690; gz <= 690; gz += 8) {
    for (let gx = -690; gx <= 690; gx += 8) {
      const x = gx + (R() - 0.5) * 7.5,
        z = gz + (R() - 0.5) * 7.5;
      const rr = Math.hypot(x, z);
      if (rr > 580 && world.edgeDist(x, z) < 18) continue;
      const h = world.heightAt(x, z);
      if (inRiverOrLake(x, z, h, 1)) continue;
      if (locBlocked(x, z)) continue;
      if (world.roadAt(x, z) > 0.2) continue;
      const slope = world.slopeAt(x, z);
      world.weightsAt(x, z, w5);
      const grove = world.noise.fbm(x * 0.014 + 9, z * 0.014, 2);
      const clear = world.noise.fbm(x * 0.02 - 5, z * 0.02 + 40, 2);
      let p = 0;
      p += w5[0] * (0.035 + 0.6 * smoothstep(0.05, 0.28, grove));
      p += w5[1] * (0.9 * smoothstep(-0.38, -0.05, clear));
      p += w5[2] * 0.55 * (1 - smoothstep(70, 120, h)) * (1 - smoothstep(0.7, 1.2, slope)) * smoothstep(-0.2, 0.1, grove);
      p += w5[3] * 0.05;
      p += w5[4] * 0.2;
      if (R() > p) continue;
      const dom = w5.indexOf(Math.max(...w5));
      const s = 0.8 + R() * 0.7;
      const rot = R() * TAU;
      let parts: Part[];
      let cr = 0.7;
      if (dom === 2) {
        parts = pickv(P.pine);
        cr = 0.8;
      } else if (dom === 3) {
        if (R() < 0.55) {
          parts = pickv(P.cactus);
          cr = 0.7;
        } else parts = pickv(P.dead);
      } else if (dom === 4) parts = pickv(P.dead);
      else if (dom === 1) {
        const q = R();
        parts = q < 0.45 ? pickv(P.pine) : q < 0.8 ? pickv(P.oak) : pickv(P.birch);
      } else {
        const q = R();
        parts = q < 0.6 ? pickv(P.oak) : q < 0.85 ? pickv(P.birch) : pickv(P.pine);
      }
      const tint: RGB = [0.92 + R() * 0.16, 0.92 + R() * 0.16, 0.92 + R() * 0.16];
      place(parts, x, h - 0.3, z, s, rot, tint);
      colliders.circle(x, z, cr * s * 0.7);
      treeCount++;
    }
  }

  // --------------------------------------------------- bushes / rocks / mushrooms
  for (let gz = -690; gz <= 690; gz += 11) {
    for (let gx = -690; gx <= 690; gx += 11) {
      const x = gx + (R() - 0.5) * 10,
        z = gz + (R() - 0.5) * 10;
      if (Math.hypot(x, z) > 580 && world.edgeDist(x, z) < 10) continue;
      const h = world.heightAt(x, z);
      if (h < -20) continue;
      const wet = inRiverOrLake(x, z, h, 0);
      if (locBlocked(x, z, -4)) continue;
      if (world.roadAt(x, z) > 0.3) continue;
      const slope = world.slopeAt(x, z);
      world.weightsAt(x, z, w5);
      const rid = world.riverDistAt(x, z) - world.riverHW[world.cellIdx(x, z)];
      const nearWater = rid < 14;
      const q = R();
      // rocks
      let pr = w5[2] * 0.7 + w5[3] * 0.6 + w5[1] * 0.12 + w5[0] * 0.07 + w5[4] * 0.1 + (nearWater ? 0.25 : 0) + smoothstep(0.7, 1.4, slope) * 0.5;
      if (!wet && R() < pr * 0.55) {
        const big = w5[2] > 0.5 || w5[3] > 0.5 ? 0.6 + R() * R() * 3.2 : 0.5 + R() * 1.3;
        const parts = w5[3] > 0.5 ? pickv(P.rockR) : w5[2] > 0.5 && h > 80 ? pickv(P.rockD) : pickv(P.rockG);
        place(parts, x, h - 0.2 * big, z, big, R() * TAU, [0.95 + R() * 0.1, 0.95 + R() * 0.1, 0.95 + R() * 0.1]);
        if (big > 0.9) colliders.circle(x, z, big * 0.8);
        continue;
      }
      if (wet) continue;
      // bushes
      if (q < w5[0] * 0.12 + w5[1] * 0.3 + w5[4] * 0.06 && slope < 0.7) {
        place(w5[1] > 0.4 ? pickv(P.fern) : pickv(P.bush), x, h - 0.1, z, 0.8 + R() * 0.8, R() * TAU);
      } else if (q > 0.93 && w5[3] > 0.4) {
        place(pickv(P.scrub), x, h - 0.1, z, 0.8 + R() * 0.6, R() * TAU);
      } else if (q > 0.86 && (w5[1] > 0.5 || w5[4] > 0.5)) {
        place(pickv(P.mush), x, h - 0.05, z, 0.8 + R() * 1.4, R() * TAU);
      }
    }
  }

  // --------------------------------------------------- grass & flowers
  const grassMat = "grass";
  for (let gz = -690; gz <= 690; gz += 4.4) {
    for (let gx = -690; gx <= 690; gx += 4.4) {
      const x = gx + (R() - 0.5) * 4,
        z = gz + (R() - 0.5) * 4;
      if (Math.hypot(x, z) > 560 && world.edgeDist(x, z) < 6) continue;
      world.weightsAt(x, z, w5);
      const dens = w5[0] * 0.8 + w5[1] * 0.65 + w5[4] * 0.7;
      if (dens < 0.15 || R() > dens) continue;
      const h = world.heightAt(x, z);
      if (h > 75) continue;
      if (inRiverOrLake(x, z, h, -1.5)) continue;
      if (world.roadAt(x, z) > 0.45) continue;
      const slope = world.slopeAt(x, z);
      if (slope > 1.0) continue;
      const dry = world.noise.fbm(x * 0.03, z * 0.03, 2);
      let c: RGB = mixc(hex(0x5aa030), hex(0x9ab83a), clamp(dry * 2 + 0.5, 0, 1));
      if (w5[1] > 0.5) c = mixc(c, hex(0x2f7a30), 0.5);
      if (w5[4] > 0.5) c = mixc(c, hex(0x6a7a36), 0.6);
      const sz = 1.3 + R() * 1.1 + (w5[4] > 0.5 ? 0.6 : 0);
      addTuft(B.builder(grassMat, x, z), x, h - 0.1, z, sz, R() * TAU, c);
    }
  }
  // flowers: patchy
  for (let gz = -690; gz <= 690; gz += 3.2) {
    for (let gx = -690; gx <= 690; gx += 3.2) {
      const x = gx + (R() - 0.5) * 3,
        z = gz + (R() - 0.5) * 3;
      if (Math.hypot(x, z) > 560) continue;
      const pn = world.noise.fbm(x * 0.045 + 77, z * 0.045 - 13, 2);
      if (pn < 0.13 || R() > 0.45) continue;
      world.weightsAt(x, z, w5);
      if (w5[0] + w5[1] * 0.5 < 0.45) continue;
      const h = world.heightAt(x, z);
      if (h > 60 || inRiverOrLake(x, z, h, -1) || world.roadAt(x, z) > 0.3 || locBlocked(x, z, -10)) continue;
      const cols = [0xff6a9a, 0xffe05a, 0xffffff, 0x8ab4ff, 0xc08aff, 0xff8a3a];
      const ci = Math.floor((world.noise.n2(x * 0.02, z * 0.02) * 0.5 + 0.5) * 6 + R() * 0.8) % 6;
      addTuft(B.builder("flower", x, z), x, h - 0.05, z, 0.9 + R() * 0.5, R() * TAU, hex(cols[ci]));
    }
  }
  // reeds along water edges
  for (const riv of world.rivers) {
    for (let i = 0; i < riv.samples.length; i += 2) {
      const s = riv.samples[i];
      for (let k = 0; k < 3; k++) {
        const side = R() < 0.5 ? -1 : 1;
        const off = riv.def.hw + 1.5 + R() * 3.5;
        const x = s.x - s.tz * off * side + (R() - 0.5) * 2,
          z = s.z + s.tx * off * side + (R() - 0.5) * 2;
        const h = world.heightAt(x, z);
        if (h < -10) continue;
        if (R() < 0.45) addTuft(B.builder(grassMat, x, z), x, h - 0.1, z, 2.2 + R() * 1.2, R() * TAU, hex(0x7a9a3a), 0.6);
      }
    }
  }
  for (const lk of world.lakes) {
    for (let i = 0; i < (lk.id === "crystal" ? 160 : 70); i++) {
      const a = R() * TAU;
      const rr = world.lakeRadius(lk, lk.x + Math.cos(a), lk.z + Math.sin(a)) * (1.02 + R() * 0.2);
      const x = lk.x + Math.cos(a) * rr,
        z = lk.z + Math.sin(a) * rr;
      const h = world.heightAt(x, z);
      if (h < lk.level - 0.5) continue;
      addTuft(B.builder(grassMat, x, z), x, h - 0.1, z, 2.4 + R() * 1.4, R() * TAU, hex(lk.id === "crystal" ? 0x88aa44 : 0x6a8a3a), 0.6);
    }
  }

  // --------------------------------------------------- structures
  const loc = (id: string) => LOCS.find((l) => l.id === id)!;
  const stoneMat = "brick";

  const house = (S: Struct, w: number, d: number, wallH: number, style: number, roofC: RGB, r: () => number) => {
    const wallM = style === 0 ? "plank" : style === 1 ? "prop" : "brick";
    const wallC = style === 0 ? mixc(palette.wood, hex(0xa07a4a), r()) : style === 1 ? mixc(palette.plaster, hex(0xf2e8d0), r()) : mixc(palette.stone, hex(0xb0aa9a), r());
    S.box("brick", 0, -1.4, 0, w + 0.5, 1.9, d + 0.5, palette.stoneD, 0, 0.05);
    S.box(wallM, 0, 0.5, 0, w, wallH, d, wallC, 0, 0.04);
    if (style === 1) {
      // timber frame
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) S.box("plank", (sx * w) / 2, 0.5, (sz * d) / 2, 0.35, wallH + 0.1, 0.35, palette.woodD, 0, 0.03);
      S.box("plank", 0, 0.5 + wallH * 0.55, d / 2 + 0.03, w, 0.28, 0.2, palette.woodD, 0, 0.03);
      S.box("plank", 0, 0.5 + wallH * 0.55, -d / 2 - 0.03, w, 0.28, 0.2, palette.woodD, 0, 0.03);
    }
    // roof
    const y0 = 0.5 + wallH,
      o = 0.7,
      hh = Math.min(w, d) * 0.55 + 0.8;
    const W = w / 2 + o,
      D = d / 2 + o;
    S.quad("roof", [-W, y0, -D], [-W, y0, D], [0, y0 + hh, D], [0, y0 + hh, -D], roofC, [0, 0, 3, 0, 3, 3, 0, 3]);
    S.quad("roof", [W, y0, D], [W, y0, -D], [0, y0 + hh, -D], [0, y0 + hh, D], mulc(roofC, 0.82), [0, 0, 3, 0, 3, 3, 0, 3]);
    const hf = (hh * (w / 2)) / (w / 2 + o);
    S.quad(wallM, [-w / 2, y0, d / 2], [w / 2, y0, d / 2], [0, y0 + hf, d / 2], [0, y0 + hf, d / 2], wallC, [0, 0, 2, 0, 1, 1, 1, 1]);
    S.quad(wallM, [w / 2, y0, -d / 2], [-w / 2, y0, -d / 2], [0, y0 + hf, -d / 2], [0, y0 + hf, -d / 2], wallC, [0, 0, 2, 0, 1, 1, 1, 1]);
    // door & windows
    S.box("plank", 0, 0.5, d / 2 + 0.05, 1.5, 2.3, 0.2, palette.woodD, 0, 0.04);
    S.box("prop", 0, 0.5, d / 2 + 0.3, 2.4, 0.2, 1.2, palette.stoneD, 0, 0.05);
    for (const sx of [-1, 1]) {
      S.box("emit", sx * (w / 2 - 1.5), 1.8, d / 2 + 0.06, 0.9, 0.9, 0.12, palette.glowWin, 0, 0.0);
      S.box("plank", sx * (w / 2 - 1.5), 1.55, d / 2 + 0.1, 1.2, 0.12, 0.2, palette.woodD, 0, 0);
      S.box("emit", sx * (w / 2 + 0.03), 1.8, 0, 0.12, 0.9, 0.9, palette.glowWin, 0, 0.0);
    }
    // chimney
    S.box("brick", w / 2 - 1.1, y0 - 0.5, -d / 4, 0.9, hh + 0.9, 0.9, palette.stoneD, 0, 0.05);
    S.obb(0, 0, w + 0.4, d + 0.4);
  };

  const lantern = (S: Struct, lx: number, lz: number) => {
    S.box("plank", lx, 0, lz, 0.2, 3.2, 0.2, palette.woodD, 0, 0.03);
    S.box("emit", lx, 3.2, lz, 0.5, 0.6, 0.5, hex(0xffc56a), 0, 0);
    S.circ(lx, lz, 0.25);
    glowSpots.push({ x: S.wx(lx, lz), y: S.y + 3.5, z: S.wz(lx, lz), c: 0xffb060 });
  };
  const crate = (S: Struct, lx: number, lz: number, s = 1, rot = 0) => {
    S.box("plank", lx, 0, lz, s, s, s, hex(0x8a6a40), rot, 0.1);
    S.obb(lx, lz, s * 1.1, s * 1.1);
  };
  const barrel = (S: Struct, lx: number, lz: number) => {
    S.cyl("plank", lx, 0, lz, 0.5, 0.45, 1.0, 7, hex(0x7a5a38));
    S.circ(lx, lz, 0.5);
  };
  const fence = (S: Struct, x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 2.2));
    const ang = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = x0 + (x1 - x0) * t,
        z = z0 + (z1 - z0) * t;
      S.box("plank", x, 0, z, 0.22, 1.5, 0.22, palette.wood, 0, 0.05);
    }
    S.box("plank", (x0 + x1) / 2, 0.95, (z0 + z1) / 2, 0.14, 0.14, len, palette.wood, ang - S.rot, 0.04);
    S.box("plank", (x0 + x1) / 2, 0.45, (z0 + z1) / 2, 0.14, 0.14, len, palette.wood, ang - S.rot, 0.04);
  };
  const tent = (S: Struct, lx: number, lz: number, c: RGB, sc = 1) => {
    const g = coneGeo(2.4 * sc, 3.4 * sc, 5, c, 0.08, R);
    B.add("plank", g, mat(S.wx(lx, lz), S.y, S.wz(lx, lz), 0, S.rot + R() * 6, 0));
    g.dispose();
    S.circ(lx, lz, 1.6 * sc);
  };
  const campfire = (S: Struct, lx: number, lz: number) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      S.box("rock", lx + Math.cos(a) * 0.9, 0, lz + Math.sin(a) * 0.9, 0.5, 0.35, 0.5, hex(0x6a6a6a), a, 0.1);
    }
    S.box("plank", lx, 0, lz, 1.2, 0.2, 0.2, palette.woodD, 0.5);
    S.box("plank", lx, 0, lz, 1.2, 0.2, 0.2, palette.woodD, 2.1);
    S.box("emit", lx, 0.2, lz, 0.5, 0.5, 0.5, hex(0xff8a2a), 0, 0);
    emitters.push({ kind: "fire", x: S.wx(lx, lz), y: S.y + 0.5, z: S.wz(lx, lz) });
    glowSpots.push({ x: S.wx(lx, lz), y: S.y + 1.2, z: S.wz(lx, lz), c: 0xff8a40 });
  };
  const pillar = (S: Struct, lx: number, lz: number, h: number, r: number, c: RGB, broken = false) => {
    S.cyl(stoneMat, lx, -0.5, lz, r, r * 1.1, h + 0.5, 8, c);
    if (!broken) S.box("brick", lx, h, lz, r * 2.6, 0.5, r * 2.6, c, 0, 0.05);
    S.circ(lx, lz, r * 1.1);
  };

  const ground = (x: number, z: number) => world.heightAt(x, z);

  // ---------- HAVEN VILLAGE
  {
    const L0 = loc("haven");
    const cx = L0.x,
      cz = L0.z,
      cy = L0.y;
    const root = new Struct(B, colliders, cx, cy, cz, 0);
    // plaza: stone ring & central statue
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      root.box("brick", Math.cos(a) * 11.5, -0.2, Math.sin(a) * 11.5, 2.6, 0.5, 1.4, palette.stone, -a + Math.PI / 2, 0.08);
    }
    root.cyl("brick", 0, -0.3, 0, 3.8, 4.2, 1.1, 10, palette.stone);
    root.cyl("brick", 0, 0.8, 0, 1.3, 1.6, 1.6, 8, palette.stoneD);
    // hero statue
    root.box("brick", 0, 2.3, 0, 1.2, 1.9, 0.8, hex(0xb8b4a8));
    root.blob("brick", 0, 4.6, 0, 0.55, hex(0xb8b4a8), R, 1, 0.1, 0);
    root.box("brick", 0.9, 3.0, 0, 0.22, 2.8, 0.22, hex(0xd8d4c8), 0, 0.02);
    root.circ(0, 0, 4.2);
    // houses
    const spots: [number, number, number, number, number, number][] = [
      // lx, lz, w, d, h, style
      [0, -30, 11, 8, 4.4, 1], // elder's house
      [-26, -18, 8, 7, 3.6, 0],
      [26, -20, 9, 7.5, 3.6, 2], // smithy
      [-34, 4, 7.5, 6.5, 3.4, 1],
      [34, 2, 8, 7, 3.6, 0],
      [-30, 26, 8, 7, 3.4, 0],
      [-8, 36, 7.5, 7, 3.6, 1],
      [20, 34, 9, 7.5, 3.6, 0],
      [44, 24, 7, 6.5, 3.2, 1],
      [-50, -8, 7, 6, 3.2, 0],
      [-18, -44, 7, 6.5, 3.2, 0],
      [18, -46, 7.5, 6.5, 3.4, 1],
    ];
    const roofs = [palette.roofR, palette.roofB, palette.roofG, palette.thatch];
    spots.forEach((s, i) => {
      const [lx, lz, w, d, h, st] = s;
      const wx = cx + lx,
        wz = cz + lz;
      const rot = Math.atan2(-lx, -lz);
      const S = new Struct(B, colliders, wx, ground(wx, wz), wz, rot);
      house(S, w, d, h, st, i === 0 ? palette.roofR : roofs[i % 4], R);
      if (i === 0) markers.elderDoor = { id: "elderDoor", x: S.wx(0, d / 2 + 2.2), y: S.y, z: S.wz(0, d / 2 + 2.2), rot };
      if (i === 2) {
        markers.smithy = { id: "smithy", x: S.wx(0, d / 2 + 2.6), y: S.y, z: S.wz(0, d / 2 + 2.6), rot };
        S.box("brick", w / 2 + 1.4, 0, 1, 2, 1.1, 2, palette.stoneD);
        S.box("rock", w / 2 + 1.4, 1.1, 1, 0.9, 0.5, 0.6, hex(0x33333a));
        emitters.push({ kind: "fire", x: S.wx(w / 2 + 1.4, 1), y: S.y + 1.2, z: S.wz(w / 2 + 1.4, 1) });
        S.obb(w / 2 + 1.4, 1, 2, 2);
      }
      crate(S, w / 2 + 1.0, d / 2 - 0.4, 0.9, 0.3);
      if (i % 3 === 0) barrel(S, -w / 2 - 0.8, d / 2 - 0.5);
    });
    // lanterns around plaza
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      lantern(root, Math.cos(a) * 13.5, Math.sin(a) * 13.5);
    }
    // well
    {
      const wx = cx - 16,
        wz = cz + 14;
      const S = new Struct(B, colliders, wx, ground(wx, wz), wz, 0);
      S.cyl("brick", 0, -0.3, 0, 1.5, 1.6, 1.6, 9, palette.stone);
      S.box("plank", -1.3, 0, 0, 0.25, 3.4, 0.25, palette.woodD);
      S.box("plank", 1.3, 0, 0, 0.25, 3.4, 0.25, palette.woodD);
      S.quad("roof", [-1.9, 3.3, -1.5], [-1.9, 3.3, 1.5], [0, 4.4, 1.5], [0, 4.4, -1.5], palette.roofR, [0, 0, 2, 0, 2, 2, 0, 2]);
      S.quad("roof", [1.9, 3.3, 1.5], [1.9, 3.3, -1.5], [0, 4.4, -1.5], [0, 4.4, 1.5], mulc(palette.roofR, 0.8), [0, 0, 2, 0, 2, 2, 0, 2]);
      S.circ(0, 0, 1.7);
    }
    // market stalls
    for (let i = 0; i < 3; i++) {
      const wx = cx + 20 + i * 0.4,
        wz = cz + 2 + i * 8 - 4;
      const S = new Struct(B, colliders, wx, ground(wx, wz), wz, -Math.PI / 2);
      S.box("plank", 0, 0, 0, 3.4, 1.0, 1.6, palette.wood);
      for (const sx of [-1.6, 1.6]) S.box("plank", sx, 0, -0.7, 0.18, 2.8, 0.18, palette.woodD);
      const awn = [0xc8483a, 0x3a78c8, 0xe0b040][i];
      S.quad("roof", [-2, 2.6, -1.2], [2, 2.6, -1.2], [2, 3.3, 1.6], [-2, 3.3, 1.6], hex(awn), [0, 0, 3, 0, 3, 1, 0, 1]);
      S.obb(0, 0, 3.6, 1.8);
      crate(S, 2.4, 0.8, 0.8);
      if (i === 0) markers.potionStall = { id: "potionStall", x: S.wx(0, -2), y: S.y, z: S.wz(0, -2), rot: S.rot };
      if (i === 1) markers.merchant2 = { id: "merchant2", x: S.wx(0, -2), y: S.y, z: S.wz(0, -2), rot: S.rot };
    }
    // fields
    for (let f = 0; f < 3; f++) {
      const fx = cx + 52 + f * 0,
        fz = cz + 36 + f * 14;
      const S = new Struct(B, colliders, fx, ground(fx, fz), fz, 0.15);
      const cropC = [hex(0xd8b848), hex(0x6aa83a), hex(0xc86a3a)][f];
      for (let row = -3; row <= 3; row++) {
        S.box("prop", 0, -0.1, row * 1.8, 16, 0.5, 0.9, hex(0x6a4a2a), 0, 0.1);
        for (let k = -7; k <= 7; k += 1.4) S.box("grass", k, 0.3, row * 1.8, 0.5, 0.9, 0.5, cropC, 0, 0.2);
      }
      fence(S, -9, -6, 9, -6);
      fence(S, -9, 6, 9, 6);
      fence(S, -9, -6, -9, 6);
      fence(S, 9, -6, 9, 6);
    }
    // windmill
    {
      const wx = cx - 58,
        wz = cz + 22;
      const S = new Struct(B, colliders, wx, ground(wx, wz), wz, 0.6);
      S.cyl("brick", 0, -1, 0, 2.6, 3.8, 12, 10, hex(0xd8ccb0));
      S.cone("roof", 0, 11.5, 0, 3.4, 3.4, 10, palette.roofR);
      S.box("plank", 0, 0, 3.6, 1.6, 2.4, 0.4, palette.woodD);
      S.circ(0, 0, 3.9);
      windmill = new THREE.Group();
      windmill.position.set(S.wx(0, 3.3), S.y + 10, S.wz(0, 3.3));
      windmill.rotation.y = S.rot;
      const bladeMat = mats.plank;
      const hub = new THREE.Mesh(boxGeo(0.8, 0.8, 0.8, palette.woodD), bladeMat);
      windmill.add(hub);
      const bladeG = new GeoBuilder();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const arm = boxGeo(0.35, 8.4, 0.25, palette.woodD, 0.2);
        bladeG.addGeometry(arm, mat(0, 0, 0.1, 0, 0, a));
        const sail = boxGeo(1.9, 6.0, 0.1, hex(0xe8dcc0), 0.2);
        bladeG.addGeometry(sail, mat(-Math.sin(a) * -1.2 * 0 + Math.cos(a) * 1.1, Math.sin(a) * 0 + Math.sin(a) * 1.1, 0.2, 0, 0, a));
        // offset sails to one side of arm
        arm.dispose();
        sail.dispose();
      }
      const blades = new THREE.Mesh(bladeG.build(), mats.plank);
      blades.name = "blades";
      windmill.add(blades);
      group.add(windmill);
    }
    // haystacks & hay bales
    for (let i = 0; i < 6; i++) {
      const wx = cx + 40 + R() * 20,
        wz = cz + 8 + R() * 10;
      const S = new Struct(B, colliders, wx, ground(wx, wz), wz, 0);
      const g = coneGeo(1.4, 2.2, 7, hex(0xd8b84a), 0.15, R);
      B.add("prop", g, mat(wx, S.y, wz, 0, R() * 6, 0));
      colliders.circle(wx, wz, 1.3);
    }
    // outer fence segments toward the road
    glowSpots.push({ x: cx, y: cy + 8, z: cz, c: 0xffd29a });
    markers.havenCenter = { id: "havenCenter", x: cx, y: cy, z: cz, rot: 0 };
    markers.shrineHaven = { id: "shrineHaven", x: cx - 8, y: ground(cx - 8, cz - 7), z: cz - 7, rot: 0 };
  }

  // save-shrine obelisk builder
  const obelisk = (x: number, z: number, c: RGB = hex(0x6ad8ff)) => {
    const y = ground(x, z);
    const S = new Struct(B, colliders, x, y, z, 0);
    S.cyl("brick", 0, -0.4, 0, 1.9, 2.2, 0.8, 8, palette.stone);
    S.cyl("brick", 0, 0.3, 0, 1.2, 1.5, 0.6, 8, palette.stoneD);
    const g = coneGeo(0.7, 3.4, 4, c, 0.02, R);
    // inverted double pyramid crystal
    const top = coneGeo(0.7, 2.2, 4, c, 0.02, R);
    const bot = coneGeo(0.7, 1.4, 4, mulc(c, 0.6), 0.02, R);
    bot.rotateX(Math.PI);
    bot.translate(0, 1.4, 0);
    top.translate(0, 1.4, 0);
    B.add("emit", top, mat(x, y + 1.6, z, 0, 0, 0));
    B.add("emit", bot, mat(x, y + 1.6, z, 0, 0, 0));
    g.dispose();
    S.circ(0, 0, 1.8);
    emitters.push({ kind: "glow", x, y: y + 3.2, z });
    glowSpots.push({ x, y: y + 3.4, z, c: 0x6ad8ff });
  };
  obelisk(markers.shrineHaven.x, markers.shrineHaven.z);

  // beacon pedestal (flame is dynamic)
  const beaconPed = (id: string, x: number, z: number, y?: number) => {
    const yy = y ?? ground(x, z);
    const S = new Struct(B, colliders, x, yy, z, 0);
    S.cyl("brick", 0, -1.2, 0, 2.6, 3.1, 1.8, 8, palette.stoneD);
    S.cyl("brick", 0, 0.6, 0, 1.5, 1.9, 1.0, 8, palette.stone);
    S.cyl("brick", 0, 1.6, 0, 1.9, 1.1, 0.9, 8, palette.stone);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.78;
      S.box("brick", Math.cos(a) * 3.6, -0.5, Math.sin(a) * 3.6, 0.9, 3.0 + (i % 2), 0.9, palette.stone, a);
      S.circ(Math.cos(a) * 3.6, Math.sin(a) * 3.6, 0.7);
    }
    S.circ(0, 0, 2.2);
    markers[id] = { id, x, y: yy + 2.5, z, rot: 0 };
  };

  // ---------- LAKESIDE CAMP
  {
    const L0 = loc("lakeside");
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0);
    tent(S, -6, -4, hex(0xa8824a), 1.1);
    tent(S, 6, -8, hex(0x6a8a9a), 1.0);
    campfire(S, 0, 2);
    // fishing pier into the lake: towards +x
    const px = L0.x + 6,
      pz = L0.z + 8;
    const P2 = new Struct(B, colliders, px, ground(px, pz) + 0.3, pz, -0.4);
    P2.box("plank", 9, 0, 0, 20, 0.35, 3, palette.wood, 0, 0.08);
    for (let i = 0; i < 6; i++) {
      P2.box("plank", i * 3.8 - 1, -3, -1.4, 0.35, 3.6, 0.35, palette.woodD);
      P2.box("plank", i * 3.8 - 1, -3, 1.4, 0.35, 3.6, 0.35, palette.woodD);
    }
    markers.fisher = { id: "fisher", x: P2.wx(5, 0), y: P2.y + 0.4, z: P2.wz(5, 0), rot: P2.rot };
    // boat
    const bx = P2.wx(10, 3.6),
      bz = P2.wz(10, 3.6);
    const wlv = world.waterAt(bx, bz);
    const Bt = new Struct(B, colliders, bx, (wlv > -1e8 ? wlv : world.heightAt(bx, bz)) - 0.4, bz, 0.8);
    Bt.box("plank", 0, 0, 0, 4.4, 0.4, 1.6, palette.wood);
    Bt.box("plank", 0, 0.2, 0.8, 4.4, 0.7, 0.2, palette.wood);
    Bt.box("plank", 0, 0.2, -0.8, 4.4, 0.7, 0.2, palette.wood);
    Bt.box("plank", 2.2, 0.2, 0, 0.2, 0.7, 1.6, palette.wood);
    for (let i = 0; i < 3; i++) crate(S, -3 + i, 7, 0.9);
    markers.lakeside = { id: "lakeside", x: L0.x, y: L0.y, z: L0.z, rot: 0 };
  }

  // ---------- OUTPOSTS (Whisperwood & Redrock)
  const outpost = (id: string, roof: RGB, wallStyle: number) => {
    const L0 = loc(id);
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0.5);
    house(S, 8, 7, 3.4, wallStyle, roof, R);
    const S2 = new Struct(B, colliders, S.wx(-13, 3), ground(S.wx(-13, 3), S.wz(-13, 3)), S.wz(-13, 3), -0.3);
    house(S2, 6.5, 6, 3.2, wallStyle, roof, R);
    // watchtower
    const T = new Struct(B, colliders, S.wx(12, -6), ground(S.wx(12, -6), S.wz(12, -6)), S.wz(12, -6), 0);
    for (const sx of [-1.6, 1.6]) for (const sz of [-1.6, 1.6]) T.box("plank", sx, -1, sz, 0.4, 9, 0.4, palette.woodD);
    T.box("plank", 0, 6.6, 0, 4.6, 0.4, 4.6, palette.wood);
    for (const sx of [-1, 1]) T.box("plank", sx * 2.1, 7, 0, 0.2, 1.2, 4.6, palette.wood);
    T.cone("roof", 0, 8.2, 0, 3.8, 2.4, 4, roof);
    T.obb(0, 0, 4, 4);
    campfire(S, 6, 6);
    fence(S, -10, 10, 10, 10);
    barrel(S, 5, -5);
    crate(S, 6, -4, 1);
    markers[id] = { id, x: S.wx(2, 8), y: S.y, z: S.wz(2, 8), rot: 0 };
    obelisk(S.wx(-4, 10), S.wz(-4, 10));
    markers[id + "Shrine"] = { id: id + "Shrine", x: S.wx(-4, 10), y: ground(S.wx(-4, 10), S.wz(-4, 10)), z: S.wz(-4, 10), rot: 0 };
  };
  outpost("whisper", palette.roofG, 0);
  outpost("redrock", hex(0xa8603a), 2);

  // ---------- GOBLIN & BEAST CAMPS
  const roughCamp = (id: string, tents: number, skulls = true) => {
    const L0 = loc(id);
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, R() * 6);
    campfire(S, 0, 0);
    for (let i = 0; i < tents; i++) {
      const a = (i / tents) * TAU + 0.4;
      tent(S, Math.cos(a) * 8, Math.sin(a) * 8, mixc(hex(0x6a4a30), hex(0x7a3a2a), R()), 1.0 + R() * 0.3);
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      const rr = 15 + R() * 2;
      const g = coneGeo(0.22, 3.2, 4, palette.woodD, 0.1, R);
      g.rotateX(Math.PI);
      g.translate(0, 3.2, 0);
      B.add("prop", g, mat(S.wx(Math.cos(a) * rr, Math.sin(a) * rr), S.y - 0.5, S.wz(Math.cos(a) * rr, Math.sin(a) * rr), 0.1, 0, 0.1));
      g.dispose();
      colliders.circle(S.wx(Math.cos(a) * rr, Math.sin(a) * rr), S.wz(Math.cos(a) * rr, Math.sin(a) * rr), 0.3);
      if (skulls && i % 3 === 0) S.blob("rock", Math.cos(a) * rr, 3.0, Math.sin(a) * rr, 0.35, hex(0xe8e4d0), R, 1, 0.1, 0);
    }
    crate(S, 3, -3, 1);
    barrel(S, -3, 3);
    markers[id] = { id, x: S.x, y: S.y, z: S.z, rot: S.rot };
  };
  roughCamp("grimtooth", 5);
  roughCamp("mossfang", 3, false);
  roughCamp("stonemaw", 4, false);
  // quarry blocks
  {
    const L0 = loc("stonemaw");
    for (let i = 0; i < 12; i++) {
      const a = R() * TAU,
        d = 20 + R() * 12;
      const x = L0.x + Math.cos(a) * d,
        z = L0.z + Math.sin(a) * d;
      const S = new Struct(B, colliders, x, ground(x, z), z, R() * 6);
      S.box("brick", 0, -0.3, 0, 2.5 + R() * 2, 1.5 + R() * 2.5, 2.5 + R() * 2, hex(0xc09868), 0, 0.1);
      S.obb(0, 0, 3.4, 3.4);
    }
  }

  // ---------- ELDERWOOD RUINS + beacon
  {
    const L0 = loc("elderwood");
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0);
    S.cyl("brick", 0, -1, 0, 14, 15, 1.4, 14, hex(0x8a9a78));
    S.cyl("brick", 0, 0.2, 0, 11, 12, 0.5, 14, hex(0x9aa088));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const broken = R() < 0.45;
      pillar(S, Math.cos(a) * 13, Math.sin(a) * 13, broken ? 2 + R() * 3 : 7.5, 0.9, mixc(palette.stone, palette.moss, 0.3 + R() * 0.3), broken);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.8;
      S.box("brick", Math.cos(a) * 19, -0.5, Math.sin(a) * 19, 6, 2.2 + R() * 2.5, 1.2, mixc(palette.stone, palette.moss, 0.4), a + Math.PI / 2, 0.1);
      S.obb(Math.cos(a) * 19, Math.sin(a) * 19, 6.2, 1.4);
    }
    beaconPed("beacon_elderwood", L0.x, L0.z, L0.y + 0.7);
    markers.elderwoodShrine = { id: "elderwoodShrine", x: L0.x + 9, y: ground(L0.x + 9, L0.z + 18), z: L0.z + 18, rot: 0 };
    obelisk(L0.x + 9, L0.z + 18);
  }

  // ---------- ELDER TREE
  {
    const L0 = loc("elder_tree");
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0);
    const bark = hex(0x6a4a30);
    S.cyl("prop", 0, -3, 0, 5.5, 8.5, 34, 10, bark, 0.12);
    S.cyl("prop", 0, 30, 0, 4.2, 5.5, 26, 9, bark, 0.12);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const g = cylGeo(1.4, 3.2, 16, 5, bark, 0.12, R);
      g.rotateZ(0.55);
      g.translate(7, -2, 0);
      g.rotateY(a);
      B.add("prop", g, mat(L0.x, L0.y, L0.z));
      g.dispose();
    }
    const leafC = [hex(0x2f7a38), hex(0x3f8a30), hex(0x5a9a2e), hex(0x2a6a40)];
    for (let i = 0; i < 26; i++) {
      const a = R() * TAU,
        d = R() * 22;
      S.blob("foliage", Math.cos(a) * d, 46 + R() * 22, Math.sin(a) * d, 9 + R() * 8, leafC[i % 4], R, 0.7, 0.3, 1);
    }
    S.circ(0, 0, 9);
    for (let i = 0; i < 18; i++) {
      const a = R() * TAU,
        d = 16 + R() * 20;
      S.blob("prop", Math.cos(a) * d, -0.2, Math.sin(a) * d, 1.2 + R() * 1.3, hex(0x8a9a78), R, 0.7, 0.4, 1);
    }
    // glowing motes / lanterns hanging
    for (let i = 0; i < 12; i++) {
      const a = R() * TAU,
        d = 14 + R() * 8;
      S.box("emit", Math.cos(a) * d, 12 + R() * 14, Math.sin(a) * d, 0.5, 0.7, 0.5, hex(0xa8ffb0), 0, 0);
    }
    glowSpots.push({ x: L0.x, y: L0.y + 12, z: L0.z + 14, c: 0xa8ffb0 });
    emitters.push({ kind: "glow", x: L0.x + 12, y: L0.y + 6, z: L0.z + 8 });
    markers.elderTree = { id: "elderTree", x: L0.x + 14, y: ground(L0.x + 14, L0.z + 14), z: L0.z + 14, rot: 0 };
  }

  // ---------- AERIE RUINS (tower)
  {
    const L0 = loc("aerie");
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0);
    S.cyl("brick", 0, -1, 0, 6, 7, 30, 12, hex(0xa8a496));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const hh = 31 + (i % 3 === 0 ? 4 : i % 2 ? 1 : 0);
      S.box("brick", Math.cos(a) * 6, hh - 2, Math.sin(a) * 6, 2.2, 3 - (i % 2), 1.2, hex(0xa8a496), -a + Math.PI / 2, 0.1);
    }
    S.box("prop", 0, 12, 7, 2.2, 3, 0.4, hex(0x5a5a62));
    S.circ(0, 0, 7);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      pillar(S, Math.cos(a) * 18, Math.sin(a) * 18, 3 + R() * 3, 0.8, palette.stone, true);
    }
    for (let i = 0; i < 5; i++) S.box("brick", -10 + i * 2, -0.2, 11 + i * 0.1, 2, 0.4 + i * 0.35, 2, palette.stone, 0, 0.1);
    markers.aerie = { id: "aerie", x: S.wx(0, 11), y: ground(S.wx(0, 11), S.wz(0, 11)), z: S.wz(0, 11), rot: 0 };
    emitters.push({ kind: "glow", x: L0.x, y: L0.y + 34, z: L0.z });
  }

  // ---------- HOLLOWDEEP GATE
  {
    const L0 = loc("hollow");
    // face downhill
    const n = world.normalAt(L0.x + 12, L0.z + 12);
    let rot = Math.atan2(n[0], n[2]);
    if (!isFinite(rot)) rot = 0;
    rot = 0.0; // face south toward the aerie road
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, rot);
    const rc = hex(0x6a6470);
    S.box("rock", -6.5, -2, 0, 4.5, 12, 4.5, rc, 0, 0.1);
    S.box("rock", 6.5, -2, 0, 4.5, 12, 4.5, rc, 0, 0.1);
    S.box("rock", 0, 8.4, 0, 18, 3.6, 5, mulc(rc, 0.95), 0, 0.1);
    S.box("rock", -4.2, 7.4, 0, 5, 2.4, 4.5, mulc(rc, 1.05), 0, 0.1);
    S.box("rock", 4.2, 7.4, 0, 5, 2.4, 4.5, mulc(rc, 1.05), 0, 0.1);
    S.box("rock", 0, -1, -5, 22, 14, 6, mulc(rc, 0.85), 0, 0.1);
    S.box("emit", 0, 0, -1.9, 8.4, 8.4, 0.1, hex(0x06031a), 0, 0);
    S.box("emit", 0, 9.3, 2.4, 3, 0.3, 0.1, hex(0x7ad8ff), 0, 0);
    for (const sx of [-6.5, 6.5]) {
      S.box("emit", sx, 3, 2.35, 0.6, 0.6, 0.1, hex(0x7ad8ff), 0, 0);
      S.box("emit", sx, 5.5, 2.35, 0.6, 0.6, 0.1, hex(0x7ad8ff), 0, 0);
    }
    S.obb(-6.5, 0, 4.5, 4.5);
    S.obb(6.5, 0, 4.5, 4.5);
    S.obb(0, -4.5, 20, 5);
    // brazier posts
    for (const sx of [-10, 10]) {
      S.cyl("brick", sx, 0, 6, 0.5, 0.7, 2.2, 6, palette.stone);
      S.box("emit", sx, 2.2, 6, 0.9, 0.5, 0.9, hex(0x7ad8ff), 0, 0);
      emitters.push({ kind: "glow", x: S.wx(sx, 6), y: S.y + 3, z: S.wz(sx, 6) });
      glowSpots.push({ x: S.wx(sx, 6), y: S.y + 3, z: S.wz(sx, 6), c: 0x7ad8ff });
      S.circ(sx, 6, 0.8);
    }
    markers.hollow = { id: "hollow", x: S.wx(0, 1), y: S.y, z: S.wz(0, 1), rot };
    markers.hollowFront = { id: "hollowFront", x: S.wx(0, 9), y: ground(S.wx(0, 9), S.wz(0, 9)), z: S.wz(0, 9), rot };
    obelisk(S.wx(-14, 12), S.wz(-14, 12));
    markers.hollowShrine = { id: "hollowShrine", x: S.wx(-14, 12), y: ground(S.wx(-14, 12), S.wz(-14, 12)), z: S.wz(-14, 12), rot: 0 };
  }

  // ---------- SUMMIT SHRINE + beacon
  {
    const L0 = loc("summit");
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0);
    S.cyl("brick", 0, -1.5, 0, 12, 13, 2.2, 12, hex(0xb8b6b0));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      pillar(S, Math.cos(a) * 9, Math.sin(a) * 9, 6.5, 0.8, hex(0xd8d6d0));
    }
    beaconPed("beacon_summit", L0.x, L0.z, L0.y + 0.7);
    markers.summitShrine = { id: "summitShrine", x: L0.x + 7, y: ground(L0.x + 7, L0.z + 7), z: L0.z + 7, rot: 0 };
    obelisk(L0.x + 7, L0.z + 7);
  }

  // ---------- MESA CROWN + beacon
  {
    const L0 = loc("mesa_crown");
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0);
    S.cyl("rock", 0, -2, 0, 13, 14, 2.8, 12, palette.sandstone);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      S.box("rock", Math.cos(a) * 11, -0.3, Math.sin(a) * 11, 2, 4 + (i % 3) * 2.2, 2, mixc(palette.sandstone, hex(0xb8683e), 0.3), a, 0.1);
      S.circ(Math.cos(a) * 11, Math.sin(a) * 11, 1.3);
    }
    beaconPed("beacon_mesa", L0.x, L0.z, L0.y + 0.7);
    markers.mesaShrine = { id: "mesaShrine", x: L0.x - 8, y: ground(L0.x - 8, L0.z + 6), z: L0.z + 6, rot: 0 };
    obelisk(L0.x - 8, L0.z + 6);
  }

  // ---------- DROWNED SHRINE
  {
    const L0 = loc("drowned");
    const S = new Struct(B, colliders, L0.x, L0.y, L0.z, 0);
    S.cyl("brick", 0, -2, 0, 11, 12, 2.6, 12, hex(0x6a7a68));
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      S.box("brick", Math.cos(a) * 9, -0.3, Math.sin(a) * 9, 1.6, 5 + (i % 3) * 1.5, 1.6, mixc(palette.stone, palette.moss, 0.5), a, 0.1);
      S.box("emit", Math.cos(a) * 9, 3.5 + (i % 3), Math.sin(a) * 9, 0.4, 0.4, 0.1, hex(0x5affc0), 0, 0);
      S.circ(Math.cos(a) * 9, Math.sin(a) * 9, 1.1);
    }
    S.box("brick", 0, 0, 0, 3, 1.2, 3, hex(0x8a9a88));
    S.box("emit", 0, 1.2, 0, 0.9, 2.2, 0.9, hex(0x5affc0), 0, 0);
    emitters.push({ kind: "glow", x: L0.x, y: L0.y + 3, z: L0.z });
    glowSpots.push({ x: L0.x, y: L0.y + 3, z: L0.z, c: 0x5affc0 });
    S.circ(0, 0, 2.2);
    markers.drowned = { id: "drowned", x: L0.x + 14, y: ground(L0.x + 14, L0.z + 4), z: L0.z + 4, rot: 0 };
    obelisk(L0.x + 14, L0.z + 4);
  }

  // ---------- road signposts
  const signs: [string, number, number, number][] = [
    ["sign1", -40 + 12, 250 - 60, 0],
    ["sign2", -40 + 60, 250 - 14, 1.0],
    ["sign3", -40 - 62, 250 - 40, -1.2],
    ["sign4", -40 + 66, 250 + 40, 2],
  ];
  for (const [id, x, z, rot] of signs) {
    const y = ground(x, z);
    const S = new Struct(B, colliders, x, y, z, rot);
    S.box("plank", 0, 0, 0, 0.25, 2.6, 0.25, palette.woodD);
    S.box("plank", 0.5, 1.6, 0, 1.8, 0.6, 0.12, palette.wood);
    S.box("plank", -0.4, 2.2, 0, 1.6, 0.5, 0.12, palette.wood);
    S.circ(0, 0, 0.3);
    markers[id] = { id, x, y, z, rot };
  }

  // ---------- isolated treasure ruins / standing stones in the wild
  const stones: [number, number][] = [
    [120, 120],
    [-200, 20],
    [60, -250],
    [200, -200],
    [-120, 330],
    [200, 280],
    [-480, -300],
    [450, -150],
  ];
  stones.forEach(([x, z], k) => {
    if (world.edgeDist(x, z) < 40) return;
    const y = ground(x, z);
    if (inRiverOrLake(x, z, y, 3)) return;
    const S = new Struct(B, colliders, x, y, z, R() * 6);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      S.box("rock", Math.cos(a) * 4.2, -0.5, Math.sin(a) * 4.2, 1.3, 3.5 + R() * 2, 0.9, mixc(hex(0x8a8a88), palette.moss, R() * 0.4), a + Math.PI / 2, 0.1);
      S.circ(Math.cos(a) * 4.2, Math.sin(a) * 4.2, 0.8);
    }
    S.box("emit", 0, 0.2, 0, 0.6, 0.15, 0.6, hex(0xffe08a), 0, 0);
    markers["stones" + k] = { id: "stones" + k, x, y, z, rot: 0 };
  });

  // ---------- islet decoration
  for (const is of ISLETS) {
    const cnt = Math.floor(is.r * 0.55);
    for (let i = 0; i < cnt; i++) {
      const a = R() * TAU,
        d = Math.sqrt(R()) * is.r * 0.82;
      const x = is.x + Math.cos(a) * d,
        z = is.z + Math.sin(a) * d;
      const y = world.isletTop(is, x, z);
      if (y === -Infinity) continue;
      if (d < 8) continue;
      const q = R();
      if (q < 0.4) {
        place(R() < 0.5 ? pickv(P.oak) : pickv(P.birch), x, y - 0.3, z, 0.7 + R() * 0.5, R() * 6);
        colliders.circle(x, z, 0.6);
      } else if (q < 0.55) place(pickv(P.rockG), x, y - 0.2, z, 0.6 + R() * 1.2, R() * 6);
      else {
        addTuft(B.builder("grass", x, z), x, y - 0.1, z, 1.4 + R(), R() * 6, hex(0x6ab030));
        addTuft(B.builder("flower", x, z), x + 0.8, y - 0.05, z + 0.5, 1.0, R() * 6, hex([0xff6a9a, 0xffe05a, 0x8ab4ff][i % 3]));
      }
    }
    // little shrine at the centre
    const cy = world.isletTop(is, is.x, is.z);
    const S = new Struct(B, colliders, is.x, cy, is.z, R() * 6);
    S.cyl("brick", 0, -1, 0, 3.4, 3.8, 1.3, 8, palette.stone);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      S.box("brick", Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6, 0.7, 2.6, 0.7, palette.stone, a);
    }
    S.circ(0, 0, 1);
    markers["islet_" + is.id] = { id: "islet_" + is.id, x: is.x, y: cy, z: is.z, rot: 0 };
    emitters.push({ kind: "glow", x: is.x, y: cy + 3, z: is.z });
  }

  // ---------- waterfall mist emitters at the rim are added by the game (needs world.rivers)

  const batches = B.build(group);
  void treeCount;
  return { group, batches, colliders, markers, emitters, windmill, flames, glowSpots };
}

export type { Loc };
