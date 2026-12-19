import * as THREE from "three";
import { Noise, clamp, lerp, smoothstep, mulberry32, TAU } from "./noise";
import { TexSet } from "./textures";
import { psxMaterial, waterMaterial } from "./psx";
import { GeoBuilder, RGB, hex, mat, coneGeo, blobGeo, cylGeo, mulc, mixc } from "./geo";
import { ColliderGrid } from "./props";

interface Shape {
  id: string;
  type: "c" | "s";
  x?: number;
  z?: number;
  r?: number;
  pts?: [number, number][];
  w?: number;
  h: number;
  crystals?: number;
  palette?: number[];
}

const SHAPES: Shape[] = [
  { id: "entry", type: "c", x: 0, z: 170, r: 38, h: 20, crystals: 3, palette: [0x7ad8ff] },
  { id: "t1", type: "s", pts: [[0, 150], [-20, 115], [-55, 85], [-70, 55]], w: 7, h: 10, crystals: 3, palette: [0x7ad8ff] },
  { id: "grotto", type: "c", x: -72, z: 30, r: 44, h: 26, crystals: 6, palette: [0x5affc0, 0x9aff6a] },
  { id: "t2", type: "s", pts: [[-60, 10], [-20, -5], [25, -25], [50, -40]], w: 6.5, h: 9, crystals: 3, palette: [0x6ab8ff] },
  { id: "lake", type: "c", x: 70, z: -70, r: 62, h: 34, crystals: 10, palette: [0x5ac8ff, 0x7a8aff] },
  { id: "t3", type: "s", pts: [[100, -110], [110, -150], [85, -185], [50, -200]], w: 7, h: 12, crystals: 3, palette: [0xc07aff] },
  { id: "hall", type: "c", x: 10, z: -215, r: 48, h: 36, crystals: 16, palette: [0x7aeaff, 0xff6ad8, 0xb07aff] },
  { id: "t4", type: "s", pts: [[-25, -225], [-65, -235]], w: 7, h: 12, crystals: 2, palette: [0xff6ad8] },
  { id: "arena", type: "c", x: -120, z: -232, r: 58, h: 42, crystals: 4, palette: [0xb06aff] },
  { id: "t5", type: "s", pts: [[-92, 10], [-125, -30], [-140, -66]], w: 5.5, h: 9, crystals: 2, palette: [0x5affc0] },
  { id: "alcove", type: "c", x: -140, z: -88, r: 24, h: 14, crystals: 3, palette: [0xffd06a] },
];

export interface CaveSpawn {
  kind: string;
  x: number;
  z: number;
}

export class Cave {
  half = 300;
  cell = 2.5;
  n = 240;
  N1 = 241;
  floor = new Float32Array(241 * 241);
  ceil = new Float32Array(241 * 241);
  open = new Float32Array(241 * 241);
  group = new THREE.Group();
  colliders = new ColliderGrid();
  lights: { x: number; y: number; z: number; c: RGB; r: number }[] = [];
  spawns: CaveSpawn[] = [];
  chests: { id: string; x: number; z: number }[] = [];
  glowcaps: { id: string; x: number; z: number }[] = [];
  noise = new Noise(5150);
  waterLevel = -3.4;
  entry = { x: 0, z: 186 };
  portal = { x: 0, z: 200 };
  shrine = { x: 12, z: 160 };
  arena = { x: -120, z: -232 };
  heart = { x: -120, z: -232 };
  emitters: { x: number; y: number; z: number; kind: string }[] = [];
  waterMesh: THREE.Mesh | null = null;
  lampMeshes: THREE.Mesh[] = [];

  private idx(i: number, j: number) {
    return j * this.N1 + i;
  }
  private dist(s: Shape, x: number, z: number) {
    if (s.type === "c") return Math.hypot(x - s.x!, z - s.z!) / s.r!;
    let best = 1e9;
    const p = s.pts!;
    for (let i = 0; i < p.length - 1; i++) {
      const ax = p[i][0],
        az = p[i][1],
        bx = p[i + 1][0],
        bz = p[i + 1][1];
      const dx = bx - ax,
        dz = bz - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best) best = d;
    }
    return best / s.w!;
  }

  floorAt(x: number, z: number) {
    return this.sample(this.floor, x, z);
  }
  ceilAt(x: number, z: number) {
    return this.sample(this.ceil, x, z);
  }
  openAt(x: number, z: number) {
    return this.sample(this.open, x, z);
  }
  private sample(A: Float32Array, x: number, z: number) {
    const gx = clamp((x + this.half) / this.cell, 0, this.n - 1e-4);
    const gz = clamp((z + this.half) / this.cell, 0, this.n - 1e-4);
    const i = Math.floor(gx),
      j = Math.floor(gz);
    const fx = gx - i,
      fz = gz - j;
    const N1 = this.N1;
    const a = A[j * N1 + i],
      b = A[j * N1 + i + 1],
      c = A[(j + 1) * N1 + i],
      d = A[(j + 1) * N1 + i + 1];
    if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }
  slopeAt(x: number, z: number) {
    const e = 1.5;
    const dx = (this.floorAt(x + e, z) - this.floorAt(x - e, z)) / (2 * e);
    const dz = (this.floorAt(x, z + e) - this.floorAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }

  build(tex: TexSet) {
    const n = this.noise;
    const { half, cell, N1 } = this;
    const lakeShape = SHAPES.find((s) => s.id === "lake")!;
    const hallShape = SHAPES.find((s) => s.id === "hall")!;
    const arenaShape = SHAPES.find((s) => s.id === "arena")!;
    for (let j = 0; j < N1; j++)
      for (let i = 0; i < N1; i++) {
        const x = i * cell - half,
          z = j * cell - half;
        const wx = x + 6 * n.fbm(x * 0.035, z * 0.035, 2),
          wz = z + 6 * n.fbm(x * 0.035 + 40, z * 0.035, 2);
        let o = -1,
          H = 0;
        for (const s of SHAPES) {
          const v = 1 - this.dist(s, wx, wz) + 0.08 * n.fbm(x * 0.06, z * 0.06, 2);
          if (v > o) o = v;
          if (v > 0) {
            const hh = s.h * Math.sqrt(smoothstep(0, 0.32, v));
            if (hh > H) H = hh;
          }
        }
        let f = 1.6 * n.fbm(x * 0.06, z * 0.06, 3) + 0.6 * n.n2(x * 0.2, z * 0.2);
        // lake basin + island
        const dl = Math.hypot(x - lakeShape.x!, z - lakeShape.z!);
        f += -9.5 * smoothstep(54, 16, dl) + 8.4 * Math.exp(-(dl * dl) / (2 * 8 * 8));
        // crystal hall raised dais
        const dh = Math.hypot(x - hallShape.x!, z - hallShape.z!);
        f += 3.2 * smoothstep(30, 24, dh);
        // arena dais
        const da = Math.hypot(x - arenaShape.x!, z - arenaShape.z!);
        f = lerp(f, 1.5, smoothstep(34, 26, da) * 0.9) + 1.4 * smoothstep(13, 10, da);
        const id = this.idx(i, j);
        this.open[id] = o;
        const wall = smoothstep(0.03, -0.32, o) * 46;
        this.floor[id] = f + wall;
        this.ceil[id] = 3.2 + H + (o > 0 ? 1.2 * n.fbm(x * 0.09, z * 0.09, 2) : 0);
      }

    const rnd = mulberry32(31337);
    const B = new GeoBuilder();
    const E = new GeoBuilder();
    const matCave = psxMaterial({ map: tex.cave, unlit: true, uvScale: 1, affine: 0 });
    const matProp = psxMaterial({ map: tex.cave, unlit: true });
    const matEmit = psxMaterial({ map: tex.grain, unlit: true });

    const openFloor = (x: number, z: number, minO = 0.2) => {
      const o = this.openAt(x, z);
      if (o < minO) return null;
      const f = this.floorAt(x, z);
      if (f < this.waterLevel + 0.3) return null;
      return f;
    };

    // stalactites + stalagmites
    for (let k = 0; k < 900; k++) {
      const x = (rnd() - 0.5) * 2 * 285,
        z = (rnd() - 0.5) * 2 * 285;
      const o = this.openAt(x, z);
      if (o < 0.12) continue;
      const f = this.floorAt(x, z),
        c = this.ceilAt(x, z);
      if (c - f < 5) continue;
      const sz = 0.7 + rnd() * 1.6;
      const len = Math.min((c - f) * (0.25 + rnd() * 0.35), 16);
      const col = mulc(hex(0x6a6478), 0.85 + rnd() * 0.3);
      const g = coneGeo(sz, len, 5, col, 0.12, rnd);
      g.rotateX(Math.PI);
      g.translate(0, len, 0);
      B.addGeometry(g, mat(x, c - len + 0.8, z, 0, rnd() * 6, 0));
      g.dispose();
      if (rnd() < 0.55 && f > this.waterLevel + 0.3) {
        const sl = 1.5 + rnd() * 5;
        const g2 = coneGeo(0.6 + rnd() * 1.3, sl, 5, col, 0.12, rnd);
        B.addGeometry(g2, mat(x + 2, f - 0.3, z + 1.4, 0, rnd() * 6, 0));
        this.colliders.circle(x + 2, z + 1.4, 0.7);
        g2.dispose();
      }
    }

    const addCrystal = (x: number, z: number, y: number, col: number, scale: number) => {
      const c = hex(col);
      const nn = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < nn; i++) {
        const hgt = (1.6 + rnd() * 2.8) * scale;
        const g = coneGeo(0.42 * scale * (0.7 + rnd() * 0.6), hgt, 5, mulc(c, 0.8 + rnd() * 0.4), 0.2, rnd);
        const tilt = (rnd() - 0.5) * 0.9;
        g.rotateZ(tilt);
        E.addGeometry(g, mat(x + (rnd() - 0.5) * 1.4, y - 0.2, z + (rnd() - 0.5) * 1.4, 0, rnd() * 6, 0));
        g.dispose();
      }
      this.colliders.circle(x, z, 0.9 * scale);
      this.lights.push({ x, y: y + 2, z, c: c as RGB, r: 30 * Math.min(1.4, scale + 0.2) });
    };

    // crystals / glowcaps per shape
    for (const s of SHAPES) {
      const cnt = s.crystals ?? 0;
      let placed = 0,
        tries = 0;
      while (placed < cnt && tries < 400) {
        tries++;
        let x: number, z: number;
        if (s.type === "c") {
          const a = rnd() * TAU,
            d = Math.sqrt(rnd()) * s.r! * 0.85;
          x = s.x! + Math.cos(a) * d;
          z = s.z! + Math.sin(a) * d;
        } else {
          const seg = Math.floor(rnd() * (s.pts!.length - 1));
          const t = rnd();
          const a = s.pts![seg],
            b = s.pts![seg + 1];
          x = lerp(a[0], b[0], t) + (rnd() - 0.5) * s.w! * 1.4;
          z = lerp(a[1], b[1], t) + (rnd() - 0.5) * s.w! * 1.4;
        }
        const f = openFloor(x, z, 0.15);
        if (f === null) continue;
        if (this.slopeAt(x, z) > 0.8) continue;
        const col = s.palette![Math.floor(rnd() * s.palette!.length)];
        if (s.id === "grotto") {
          // mushrooms
          const c = hex(col);
          for (let i = 0; i < 4; i++) {
            const mx = x + (rnd() - 0.5) * 3,
              mz = z + (rnd() - 0.5) * 3;
            const mf = this.floorAt(mx, mz);
            const st = cylGeo(0.12, 0.2, 1.2 + rnd(), 5, hex(0xd8e8d0), 0.05, rnd);
            B.addGeometry(st, mat(mx, mf - 0.1, mz));
            const cap = blobGeo(0.7 + rnd() * 0.6, c, rnd, 1, 0.5, 0.1, 0.2);
            E.addGeometry(cap, mat(mx, mf + 1.5, mz));
            st.dispose();
            cap.dispose();
          }
          this.lights.push({ x, y: f + 2, z, c: hex(col), r: 28 });
          this.colliders.circle(x, z, 1);
        } else addCrystal(x, z, f, col, s.id === "hall" || s.id === "lake" ? 1.2 + rnd() * 0.9 : 0.8 + rnd() * 0.5);
        placed++;
      }
    }

    // arena: ring of pillars + braziers + dais lights
    const ax = this.arena.x,
      az = this.arena.z;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.2;
      const px = ax + Math.cos(a) * 38,
        pz = az + Math.sin(a) * 38;
      const f = this.floorAt(px, pz);
      const pil = cylGeo(1.8, 2.2, 24, 8, hex(0x6a6480), 0.1, rnd);
      B.addGeometry(pil, mat(px, f - 1, pz));
      pil.dispose();
      const cap = cylGeo(2.6, 2.0, 1.2, 8, hex(0x7a7490), 0.1, rnd);
      B.addGeometry(cap, mat(px, f + 22, pz));
      cap.dispose();
      this.colliders.circle(px, pz, 2.3);
      const br = coneGeo(0.7, 1.2, 5, hex(0xb06aff), 0.1, rnd);
      E.addGeometry(br, mat(px, f + 23.2, pz));
      br.dispose();
      this.lights.push({ x: px, y: f + 20, z: pz, c: hex(0xb06aff), r: 40 });
    }
    {
      const f = this.floorAt(ax, az);
      const ped = cylGeo(2.6, 3.2, 1.6, 8, hex(0x8a84a0), 0.05, rnd);
      B.addGeometry(ped, mat(ax, f - 0.4, az));
      ped.dispose();
      this.colliders.circle(ax, az, 3);
      this.lights.push({ x: ax, y: f + 5, z: az, c: hex(0xc08aff), r: 55 });
      this.heart = { x: ax, z: az };
    }
    // entrance light & lamp posts
    this.lights.push({ x: 0, y: 8, z: 196, c: [0.7, 0.6, 0.42], r: 62 });
    // shrine obelisk at entry
    {
      const sx = this.shrine.x,
        sz = this.shrine.z;
      const f = this.floorAt(sx, sz);
      const b1 = cylGeo(1.9, 2.2, 0.9, 8, hex(0x8a8a90), 0.05, rnd);
      B.addGeometry(b1, mat(sx, f - 0.4, sz));
      b1.dispose();
      const top = coneGeo(0.7, 2.2, 4, hex(0x6ad8ff), 0.02, rnd);
      const bot = coneGeo(0.7, 1.4, 4, hex(0x3a98c8), 0.02, rnd);
      bot.rotateX(Math.PI);
      bot.translate(0, 1.4, 0);
      top.translate(0, 1.4, 0);
      E.addGeometry(top, mat(sx, f + 1.6, sz));
      E.addGeometry(bot, mat(sx, f + 1.6, sz));
      top.dispose();
      bot.dispose();
      this.colliders.circle(sx, sz, 1.8);
      this.lights.push({ x: sx, y: f + 3, z: sz, c: hex(0x6ad8ff), r: 34 });
    }
    // exit arch (rocks) at the entry
    {
      const f = this.floorAt(0, 196);
      const rc = hex(0x7a7480);
      for (const sx of [-6, 6]) {
        const g = new THREE.BoxGeometry(3.4, 14, 3.4);
        const cols = new Float32Array(g.getAttribute("position").count * 3);
        for (let i = 0; i < cols.length; i += 3) {
          cols[i] = rc[0];
          cols[i + 1] = rc[1];
          cols[i + 2] = rc[2];
        }
        g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
        B.addGeometry(g, mat(sx, f + 5, 196));
        this.colliders.circle(sx, 196, 2);
        g.dispose();
      }
    }

    // chests, glowcaps, spawns
    const place = (shape: string, minDist: number, tries = 300) => {
      const s = SHAPES.find((q) => q.id === shape)!;
      for (let t = 0; t < tries; t++) {
        const a = rnd() * TAU,
          d = Math.sqrt(rnd()) * (s.type === "c" ? s.r! * 0.8 : 6);
        let x: number, z: number;
        if (s.type === "c") {
          x = s.x! + Math.cos(a) * d;
          z = s.z! + Math.sin(a) * d;
        } else {
          const seg = Math.floor(rnd() * (s.pts!.length - 1));
          const tt = rnd();
          x = lerp(s.pts![seg][0], s.pts![seg + 1][0], tt) + (rnd() - 0.5) * 4;
          z = lerp(s.pts![seg][1], s.pts![seg + 1][1], tt) + (rnd() - 0.5) * 4;
        }
        if (openFloor(x, z, 0.3) === null || this.slopeAt(x, z) > 0.5) continue;
        if (minDist && Math.hypot(x - this.entry.x, z - this.entry.z) < minDist) continue;
        return { x, z };
      }
      return { x: s.x ?? s.pts![0][0], z: s.z ?? s.pts![0][1] };
    };
    const spawn = (kind: string, shape: string, count: number, minD = 0) => {
      for (let i = 0; i < count; i++) {
        const p = place(shape, minD);
        this.spawns.push({ kind, x: p.x, z: p.z });
      }
    };
    spawn("slime_cave", "t1", 2);
    spawn("slime_cave", "grotto", 3);
    spawn("bat", "grotto", 4);
    spawn("bat", "t2", 2);
    spawn("skeleton", "t2", 1);
    spawn("bat", "lake", 5);
    spawn("skeleton", "lake", 3);
    spawn("skeleton", "t3", 2);
    spawn("skeleton", "hall", 5);
    spawn("golem_crystal", "hall", 2);
    spawn("bat", "hall", 3);
    spawn("skeleton", "alcove", 2);
    spawn("skeleton", "t5", 1);
    spawn("slime_cave", "t4", 2);
    // chests
    this.chests.push({ id: "cave_chest_alcove", x: -140 + 6, z: -88 - 8 });
    this.chests.push({ id: "cave_chest_island", x: 70 + 2.5, z: -70 + 1 });
    this.chests.push({ id: "cave_chest_hall", x: 10 + 30, z: -215 + 8 });
    this.chests.push({ id: "cave_chest_arena", x: ax + 44, z: az + 22 });
    for (let i = 0; i < 6; i++) {
      const p = place(i < 3 ? "grotto" : i < 5 ? "lake" : "t5", 12);
      this.glowcaps.push({ id: "cave_glowcap_" + i, x: p.x, z: p.z });
    }
    // drip / mote emitters
    for (const s of SHAPES) if (s.type === "c") this.emitters.push({ x: s.x!, y: 6, z: s.z!, kind: "motes" });

    // ---------- ground meshes with baked lighting
    const mk = (isCeil: boolean) => {
      const pos: number[] = [],
        nor: number[] = [],
        col: number[] = [],
        uv: number[] = [];
      for (let j = 0; j < N1; j++)
        for (let i = 0; i < N1; i++) {
          const x = i * cell - half,
            z = j * cell - half;
          const id = this.idx(i, j);
          const y = isCeil ? this.ceil[id] : this.floor[id];
          pos.push(x, y, z);
          const A = isCeil ? this.ceil : this.floor;
          const g = (ii: number, jj: number) => A[clamp(jj, 0, N1 - 1) * N1 + clamp(ii, 0, N1 - 1)];
          const dx = g(i + 1, j) - g(i - 1, j),
            dz = g(i, j + 1) - g(i, j - 1);
          const l = Math.hypot(dx, 2 * cell, dz);
          const s = isCeil ? -1 : 1;
          nor.push((-dx / l) * s, ((2 * cell) / l) * s, (-dz / l) * s);
          // base colour
          const slope = Math.sqrt(Math.max(0, 1 - (2 * cell) / l / 1)) * 2;
          let c: RGB = isCeil ? [0.34, 0.3, 0.42] : [0.36, 0.36, 0.43];
          const pn = n.fbm(x * 0.05, z * 0.05, 2);
          c = mixc(c, isCeil ? [0.26, 0.24, 0.36] : [0.3, 0.42, 0.38], smoothstep(0.0, 0.3, pn));
          if (!isCeil) {
            const dl = Math.hypot(x - lakeShape.x!, z - lakeShape.z!);
            if (dl < 56 && y < this.waterLevel + 1.5) c = mixc(c, [0.55, 0.5, 0.42], 0.6);
            if (Math.hypot(x - ax, z - az) < 13) c = mixc(c, [0.55, 0.5, 0.65], 0.7);
          }
          c = mulc(c, 1 - clamp(slope, 0, 1) * 0.25);
          // baked lights
          let lr = 0.24,
            lg = 0.26,
            lb = 0.34;
          for (const Lt of this.lights) {
            const ex = x - Lt.x,
              ey = y - Lt.y,
              ez = z - Lt.z;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 > Lt.r * Lt.r) continue;
            const a = 1 - Math.sqrt(d2) / Lt.r;
            const k = a * a * 1.25;
            lr += Lt.c[0] * k;
            lg += Lt.c[1] * k;
            lb += Lt.c[2] * k;
          }
          col.push(c[0] * Math.min(lr, 1.05) * 1.25, c[1] * Math.min(lg, 1.05) * 1.25, c[2] * Math.min(lb, 1.05) * 1.25);
          uv.push(x / 6, z / 6);
        }
      const idx: number[] = [];
      for (let j = 0; j < this.n; j++)
        for (let i = 0; i < this.n; i++) {
          const a = j * N1 + i,
            b = a + 1,
            c = a + N1,
            d = c + 1;
          if (this.open[a] < -0.45 && this.open[b] < -0.45 && this.open[c] < -0.45 && this.open[d] < -0.45) continue;
          if (isCeil) idx.push(a, b, c, b, d, c);
          else idx.push(a, c, b, b, c, d);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(new THREE.Uint32BufferAttribute(idx, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, matCave);
      m.frustumCulled = false;
      return m;
    };
    this.group.add(mk(false));
    this.group.add(mk(true));

    // bake prop lighting (vertex colours multiplied by nearest lights)
    const bakeProp = (b: GeoBuilder, emissive: boolean) => {
      if (!b.vertCount) return;
      if (!emissive) {
        for (let v = 0; v < b.vertCount; v++) {
          const x = b.pos[v * 3],
            y = b.pos[v * 3 + 1],
            z = b.pos[v * 3 + 2];
          let lr = 0.28,
            lg = 0.3,
            lb = 0.38;
          for (const Lt of this.lights) {
            const ex = x - Lt.x,
              ey = y - Lt.y,
              ez = z - Lt.z;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 > Lt.r * Lt.r) continue;
            const a = 1 - Math.sqrt(d2) / Lt.r;
            const k = a * a * 1.25;
            lr += Lt.c[0] * k;
            lg += Lt.c[1] * k;
            lb += Lt.c[2] * k;
          }
          b.col[v * 3] *= Math.min(lr, 1.05) * 1.4;
          b.col[v * 3 + 1] *= Math.min(lg, 1.05) * 1.4;
          b.col[v * 3 + 2] *= Math.min(lb, 1.05) * 1.4;
        }
      }
      const m = new THREE.Mesh(b.build(), emissive ? matEmit : matProp);
      m.frustumCulled = false;
      this.group.add(m);
    };
    bakeProp(B, false);
    bakeProp(E, true);

    // underground lake
    {
      const NS = 40,
        NR = 6;
      const pos: number[] = [],
        col: number[] = [],
        uv: number[] = [],
        foam: number[] = [],
        idx: number[] = [];
      for (let r = 0; r <= NR; r++)
        for (let s = 0; s <= NS; s++) {
          const th = (s / NS) * TAU;
          const rad = (r / NR) * 66;
          const x = lakeShape.x! + Math.cos(th) * rad,
            z = lakeShape.z! + Math.sin(th) * rad;
          pos.push(x, this.waterLevel, z);
          const d = clamp(this.waterLevel - this.floorAt(x, z), 0, 8) / 8;
          const c = mixc([0.25, 0.8, 0.85], [0.08, 0.22, 0.5], d);
          col.push(c[0], c[1], c[2]);
          uv.push(x / 20, z / 20);
          foam.push(0);
        }
      for (let r = 0; r < NR; r++)
        for (let s = 0; s < NS; s++) {
          const a = r * (NS + 1) + s,
            b = a + 1,
            c = a + NS + 1,
            d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("foam", new THREE.Float32BufferAttribute(foam, 1));
      g.setIndex(idx);
      g.computeBoundingSphere();
      const wm = waterMaterial(tex.water, 0.82, 0.08, 0.6);
      // cave water glows a bit on its own
      this.waterMesh = new THREE.Mesh(g, wm);
      this.waterMesh.frustumCulled = false;
      this.group.add(this.waterMesh);
    }
    // arena rune disc
    {
      const f = this.floorAt(ax, az);
      const rg = new THREE.PlaneGeometry(30, 30);
      rg.rotateX(-Math.PI / 2);
      const cc = new Float32Array(4 * 3);
      for (let i = 0; i < 4; i++) {
        cc[i * 3] = 0.8;
        cc[i * 3 + 1] = 0.45;
        cc[i * 3 + 2] = 1;
      }
      rg.setAttribute("color", new THREE.BufferAttribute(cc, 3));
      const rm = psxMaterial({ map: tex.rune, unlit: true, additive: true, depthWrite: false, opacity: 0.8 });
      const mesh = new THREE.Mesh(rg, rm);
      mesh.position.set(ax, f + 1.62, az);
      mesh.name = "rune";
      this.group.add(mesh);
    }
  }
}
