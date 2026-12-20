import { Noise, clamp, lerp, smoothstep, TAU } from "./noise";

export const WORLD = { size: 1536, cell: 4, n: 384, half: 768, chunkCells: 32 };
const N1 = WORLD.n + 1;

export const BIOMES = ["plains", "forest", "mountain", "mesa", "marsh"] as const;
export type Biome = 0 | 1 | 2 | 3 | 4;

export type LocType = "village" | "camp" | "beacon" | "ruin" | "cave" | "shrine" | "tree" | "tower" | "outpost";
export interface Loc {
  id: string;
  name: string;
  type: LocType;
  x: number;
  z: number;
  flat: number;
  snap?: number;
  y: number;
}
const L = (id: string, name: string, type: LocType, x: number, z: number, flat: number, snap?: number): Loc => ({ id, name, type, x, z, flat, snap, y: 0 });

export const LOCS: Loc[] = [
  L("haven", "Haven Village", "village", -40, 250, 66),
  L("lakeside", "Lakeside Camp", "camp", 150, -6, 24),
  L("elderwood", "Elderwood Ruins", "beacon", -372, -62, 30),
  L("elder_tree", "The Elder Tree", "tree", -440, -175, 28),
  L("whisper", "Whisperwood Outpost", "outpost", -250, 132, 26),
  L("aerie", "Aerie Ruins", "tower", -132, -122, 26),
  L("hollow", "Hollowdeep Gate", "cave", -228, -290, 24),
  L("summit", "Aurelia Summit", "beacon", -30, -440, 20, 110),
  L("mesa_crown", "Mesa Crown", "beacon", 400, 300, 22, 150),
  L("redrock", "Redrock Outpost", "outpost", 300, 170, 26),
  L("drowned", "Shrine of Tides", "shrine", -335, 345, 32),
  L("grimtooth", "Grimtooth Camp", "camp", -470, 165, 20),
  L("mossfang", "Mossfang Hollow", "camp", -300, -230, 18),
  L("stonemaw", "Stonemaw Quarry", "camp", 250, 380, 20),
  // boss shrines — each sits in its own flattened sanctuary
  L("shrine_thorns", "Shrine of Thorns", "shrine", -305, 32, 27),
  L("shrine_embers", "Shrine of Embers", "shrine", 335, 232, 27),
  L("shrine_gale", "Shrine of Winds", "shrine", -318, -122, 27),
  L("shrine_stars", "Shrine of Stars", "shrine", -72, -368, 25),
  L("shrine_stone", "Shrine of Stone", "shrine", 322, 352, 25),
];

/** raised road causeways where routes cross rivers (decorated with bridges in props) */
export const CAUSEWAYS: { x: number; z: number; rot: number; len: number; width: number }[] = [
  // Whisper Brook × the western road (Elderwood highway)
  { x: -294, z: 35, rot: 2.26, len: 32, width: 8.5 },
];

export const ROADS: [number, number][][] = [
  [[-40, 250], [20, 180], [80, 100], [120, 40], [150, -6]],
  [[-40, 250], [60, 232], [170, 200], [300, 170]],
  [[300, 170], [350, 235], [400, 300]],
  [[-40, 250], [-120, 205], [-190, 165], [-250, 132]],
  [[-250, 132], [-290, 40], [-340, -20], [-372, -62]],
  [[-372, -62], [-405, -120], [-440, -175]],
  [[-40, 250], [-70, 120], [-110, 0], [-132, -122]],
  [[-132, -122], [-180, -205], [-228, -290]],
  [[-132, -122], [-95, -250], [-55, -350], [-30, -440]],
  [[-40, 250], [-140, 292], [-240, 328], [-335, 345]],
  [[300, 170], [280, 280], [250, 380]],
];

export interface Lake {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  level: number;
  depth: number;
}
export const LAKES: Lake[] = [
  { id: "crystal", name: "Crystal Lake", x: 270, z: -40, r: 95, level: 10, depth: 9 },
  { id: "p1", name: "Gloomfen", x: -385, z: 285, r: 30, level: 3.4, depth: 3 },
  { id: "p2", name: "Gloomfen", x: -262, z: 380, r: 27, level: 3.4, depth: 3 },
  { id: "p3", name: "Gloomfen", x: -345, z: 410, r: 34, level: 3.4, depth: 3.5 },
  { id: "p4", name: "Gloomfen", x: -235, z: 288, r: 22, level: 3.4, depth: 3 },
];

interface RiverDef {
  id: string;
  name: string;
  pts: [number, number][];
  toEdge?: boolean;
  startBed?: number;
  dropAt?: number;
  dropH?: number;
  minBed?: number;
  hw: number;
}
const RIVERS: RiverDef[] = [
  { id: "silverrun", name: "Silverrun", pts: [[150, -300], [192, -238], [166, -176], [210, -130], [238, -98]], dropAt: 0.55, dropH: 15, minBed: 9.6, hw: 4.5 },
  { id: "silverrun2", name: "Silverrun Outflow", pts: [[374, -46], [420, -18], [490, 8], [545, 20]], toEdge: true, startBed: 9.3, hw: 5.5 },
  { id: "brook", name: "Whisper Brook", pts: [[-335, -185], [-302, -108], [-264, -36], [-304, 58], [-362, 142], [-430, 200]], toEdge: true, dropAt: 0.3, dropH: 9, hw: 4.5 },
  { id: "gloomrun", name: "Gloom Run", pts: [[-215, 330], [-192, 395], [-178, 450]], toEdge: true, hw: 4 },
];

export interface RiverSample {
  x: number;
  z: number;
  bed: number;
  tx: number;
  tz: number;
  s: number;
  foam: number;
}
export interface RiverPath {
  def: RiverDef;
  samples: RiverSample[];
  edge?: { x: number; z: number; y: number; dx: number; dz: number };
}

export interface Islet {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  r: number;
}
export const ISLETS: Islet[] = [
  { id: "zephyr", name: "Zephyr Crown", x: -40, y: 150, z: -860, r: 52 },
  { id: "cloudbreak", name: "Cloudbreak Rock", x: 835, y: -20, z: -110, r: 40 },
  { id: "mistral", name: "Mistral Spire", x: -820, y: -35, z: -190, r: 44 },
  { id: "lowhang", name: "Lowhang Isle", x: -430, y: -55, z: 800, r: 38 },
  { id: "sunken", name: "Sunken Garden", x: 500, y: 0, z: 790, r: 42 },
  { id: "needle", name: "Needle Isle", x: 890, y: 35, z: 330, r: 32 },
  { id: "skybridge", name: "Skybridge Isle", x: -790, y: 55, z: 520, r: 36 },
  { id: "perch", name: "High Perch", x: 320, y: 105, z: -830, r: 34 },
];

export interface Updraft {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
}

export class World {
  noise: Noise;
  heights = new Float32Array(N1 * N1);
  weights = new Uint8Array(N1 * N1 * 5);
  roads = new Uint8Array(N1 * N1);
  riverDist = new Float32Array(N1 * N1).fill(1e9);
  riverBed = new Float32Array(N1 * N1);
  riverHW = new Float32Array(N1 * N1);
  riverFx = new Float32Array(N1 * N1);
  riverFz = new Float32Array(N1 * N1);
  rivers: RiverPath[] = [];
  lakes = LAKES;
  locs = LOCS;
  islets = ISLETS;
  updrafts: Updraft[] = [];
  seed: number;

  constructor(seed = 20250611) {
    this.seed = seed;
    this.noise = new Noise(seed);
  }

  // ------------------------------------------------------------ island outline
  Re(theta: number) {
    const n = this.noise;
    return 650 * (1 + 0.1 * n.fbm(Math.cos(theta) * 1.5 + 7, Math.sin(theta) * 1.5 + 3, 3) + 0.05 * Math.sin(3 * theta + 0.7));
  }
  edgeDist(x: number, z: number) {
    return this.Re(Math.atan2(z, x)) - Math.hypot(x, z);
  }

  // ------------------------------------------------------------ regions
  private blob(x: number, z: number, cx: number, cz: number, rx: number, rz: number) {
    const dx = (x - cx) / rx,
      dz = (z - cz) / rz;
    return clamp(1 - Math.sqrt(dx * dx + dz * dz), 0, 1);
  }
  regionW(x: number, z: number, out: number[]) {
    const n = this.noise;
    const wx = x + 70 * n.fbm(x * 0.004 + 3, z * 0.004, 3);
    const wz = z + 70 * n.fbm(x * 0.004 + 50, z * 0.004 + 9, 3);
    const b = this.blob.bind(this);
    const mount = Math.max(b(wx, wz, -20, -400, 430, 230), b(wx, wz, 330, -380, 250, 210));
    const forest = b(wx, wz, -390, 10, 270, 340);
    const plains = b(wx, wz, -20, 250, 420, 300) * 0.9 + b(wx, wz, 260, -40, 200, 200) * 0.6 + 0.07;
    const mesa = b(wx, wz, 390, 290, 260, 250);
    const marsh = b(wx, wz, -300, 335, 210, 170);
    const w0 = smoothstep(0, 0.9, plains);
    const w1 = smoothstep(0.0, 0.45, forest) * 1.1;
    const w2 = smoothstep(0.0, 0.5, mount) * 2.2;
    const w3 = smoothstep(0.0, 0.45, mesa) * 1.5;
    const w4 = smoothstep(0.0, 0.5, marsh) * 1.8;
    const s = w0 + w1 + w2 + w3 + w4 + 1e-6;
    out[0] = w0 / s;
    out[1] = w1 / s;
    out[2] = w2 / s;
    out[3] = w3 / s;
    out[4] = w4 / s;
  }

  private baseHeight(x: number, z: number, w: number[]) {
    const n = this.noise;
    let h = 0;
    if (w[0] > 0.002) h += w[0] * (10 + 8 * n.fbm(x * 0.0055, z * 0.0055, 3) + 1.4 * n.fbm(x * 0.04, z * 0.04, 2));
    if (w[1] > 0.002) h += w[1] * (15 + 16 * n.fbm(x * 0.0075 + 10, z * 0.0075, 4) + 6 * n.ridged(x * 0.012, z * 0.012 + 4, 3));
    if (w[2] > 0.002) {
      const mr = n.ridged(x * 0.0042 + 11, z * 0.0042 + 5, 5, 2.05, 0.5);
      let hm = 26 + 125 * Math.pow(mr, 1.15) + 9 * n.fbm(x * 0.02, z * 0.02, 2);
      const peaks = [
        [-30, -440, 112, 90],
        [235, -425, 72, 62],
        [-255, -350, 58, 58],
        [345, -385, 85, 72],
      ];
      for (const p of peaks) {
        const d2 = (x - p[0]) * (x - p[0]) + (z - p[1]) * (z - p[1]);
        hm += p[2] * Math.exp(-d2 / (2 * p[3] * p[3])) * (0.75 + 0.5 * mr);
      }
      h += w[2] * hm;
    }
    if (w[3] > 0.002) {
      const mv = n.fbm(x * 0.0045 + 40, z * 0.0045 + 20, 4) * 0.5 + 0.5;
      const raw = 14 + 86 * mv + 12 * n.ridged(x * 0.009, z * 0.009, 3);
      const k = raw / 11;
      const f = Math.floor(k);
      let hm = (f + smoothstep(0.55, 0.95, k - f)) * 11;
      const canyon = n.ridged(x * 0.011 + 90, z * 0.011, 3);
      hm -= 22 * smoothstep(0.78, 0.92, canyon);
      h += w[3] * Math.max(hm, 8);
    }
    if (w[4] > 0.002) h += w[4] * (5.6 + 1.6 * n.fbm(x * 0.03, z * 0.03, 2));
    return h;
  }

  idx(i: number, j: number) {
    return j * N1 + i;
  }

  // ------------------------------------------------------------ generation
  async generate(progress?: (p: number, msg: string) => void) {
    const { n: cells, half, cell } = WORLD;
    const tick = async (p: number, m: string) => {
      progress?.(p, m);
      await new Promise((r) => setTimeout(r, 0));
    };
    await tick(0.02, "Shaping the sky island...");
    const w = [0, 0, 0, 0, 0];
    const noise = this.noise;
    for (let j = 0; j <= cells; j++) {
      for (let i = 0; i <= cells; i++) {
        const x = i * cell - half,
          z = j * cell - half;
        this.regionW(x, z, w);
        const id = this.idx(i, j);
        for (let k = 0; k < 5; k++) this.weights[id * 5 + k] = Math.round(w[k] * 255);
        let h = this.baseHeight(x, z, w);
        const theta = Math.atan2(z, x);
        const edgeT = this.Re(theta) - Math.hypot(x, z);
        const rimBase = 6 + 2 * noise.fbm(x * 0.02, z * 0.02, 2);
        h = lerp(rimBase, h, smoothstep(0, 105, edgeT));
        this.heights[id] = h;
      }
      if (j % 48 === 0) await tick(0.02 + (j / cells) * 0.2, "Raising mountains and valleys...");
    }

    // snap peak locations to the highest point nearby
    for (const loc of this.locs) {
      if (!loc.snap) continue;
      let best = -1e9,
        bx = loc.x,
        bz = loc.z;
      const r = loc.snap;
      for (let z = loc.z - r; z <= loc.z + r; z += cell) {
        for (let x = loc.x - r; x <= loc.x + r; x += cell) {
          if (Math.hypot(x - loc.x, z - loc.z) > r) continue;
          const h = this.rawGrid(x, z);
          if (h > best) {
            best = h;
            bx = x;
            bz = z;
          }
        }
      }
      loc.x = bx;
      loc.z = bz;
    }

    // flatten around locations
    for (const loc of this.locs) {
      const c = this.rawGrid(loc.x, loc.z);
      const R = loc.flat * 1.3;
      const i0 = Math.max(0, Math.floor((loc.x - R + half) / cell)),
        i1 = Math.min(cells, Math.ceil((loc.x + R + half) / cell));
      const j0 = Math.max(0, Math.floor((loc.z - R + half) / cell)),
        j1 = Math.min(cells, Math.ceil((loc.z + R + half) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = i * cell - half,
            z = j * cell - half;
          const d = Math.hypot(x - loc.x, z - loc.z);
          const wgt = 1 - smoothstep(loc.flat * 0.6, loc.flat * 1.3, d);
          if (wgt <= 0) continue;
          const id = this.idx(i, j);
          this.heights[id] = lerp(this.heights[id], c, wgt);
        }
    }

    await tick(0.3, "Filling lakes...");
    // lakes
    for (const lake of this.lakes) {
      const R = lake.r * 2.0;
      const i0 = Math.max(0, Math.floor((lake.x - R + half) / cell)),
        i1 = Math.min(cells, Math.ceil((lake.x + R + half) / cell));
      const j0 = Math.max(0, Math.floor((lake.z - R + half) / cell)),
        j1 = Math.min(cells, Math.ceil((lake.z + R + half) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = i * cell - half,
            z = j * cell - half;
          const d = Math.hypot(x - lake.x, z - lake.z);
          const rr = this.lakeRadius(lake, x, z);
          const u = d / rr;
          const bowl = u < 1 ? lake.level - lake.depth * (1 - u * u) : lake.level + (u - 1) * rr * 0.22;
          const wgt = 1 - smoothstep(1.1, 1.9, u);
          if (wgt <= 0) continue;
          const id = this.idx(i, j);
          this.heights[id] = lerp(this.heights[id], bowl, wgt);
        }
    }

    await tick(0.38, "Carving rivers...");
    this.buildRivers();

    await tick(0.5, "Laying roads...");
    for (const road of ROADS) {
      const pts = this.catmull(road, 5);
      for (const p of pts) {
        const R = 9;
        const i0 = Math.max(0, Math.floor((p[0] - R + half) / cell)),
          i1 = Math.min(cells, Math.ceil((p[0] + R + half) / cell));
        const j0 = Math.max(0, Math.floor((p[1] - R + half) / cell)),
          j1 = Math.min(cells, Math.ceil((p[1] + R + half) / cell));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const d = Math.hypot(i * cell - half - p[0], j * cell - half - p[1]);
            const v = Math.round(255 * (1 - smoothstep(2.5, 8.5, d)));
            const id = this.idx(i, j);
            if (v > this.roads[id]) this.roads[id] = v;
          }
      }
    }

    await tick(0.46, "Spanning the rivers...");
    // raised causeways where roads cross rivers
    for (const cw of CAUSEWAYS) {
      const cs = Math.cos(cw.rot),
        sn = Math.sin(cw.rot);
      // deck height = highest bank at both ends
      let deck = -1e9;
      for (const s of [-1, 1]) {
        for (const t of [-0.32, 0.32]) {
          const lx = s * cw.len * 0.44,
            lz = t * cw.width;
          const x = cw.x + lx * cs + lz * sn,
            z = cw.z - lx * sn + lz * cs;
          deck = Math.max(deck, this.heightAt(x, z));
        }
      }
      deck += 0.55;
      const R = cw.len / 2 + 10;
      const i0 = Math.max(0, Math.floor((cw.x - R + half) / cell)),
        i1 = Math.min(cells, Math.ceil((cw.x + R + half) / cell));
      const j0 = Math.max(0, Math.floor((cw.z - R + half) / cell)),
        j1 = Math.min(cells, Math.ceil((cw.z + R + half) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = i * cell - half,
            z = j * cell - half;
          const dx = x - cw.x,
            dz = z - cw.z;
          const lx = dx * cs - dz * sn,
            lz = dx * sn + dz * cs;
          const along = smoothstep(cw.len / 2 + 8, cw.len / 2 - 3, Math.abs(lx));
          const across = 1 - smoothstep(cw.width * 0.5 - 1, cw.width * 0.5 + 7, Math.abs(lz));
          const wgt = along * across;
          if (wgt <= 0) continue;
          const id = this.idx(i, j);
          this.heights[id] = lerp(this.heights[id], deck, wgt * 0.95);
        }
    }

    // edge lip
    for (let j = 0; j <= cells; j++)
      for (let i = 0; i <= cells; i++) {
        const x = i * cell - half,
          z = j * cell - half;
        const edgeT = this.edgeDist(x, z);
        if (edgeT < 0) {
          const t = clamp(-edgeT / 7, 0, 1);
          const id = this.idx(i, j);
          this.heights[id] = lerp(this.heights[id], -45, t);
        }
      }

    for (const loc of this.locs) loc.y = this.heightAt(loc.x, loc.z);

    // updrafts near rim pointing at islets, plus a few scenic ones
    for (const is of this.islets) {
      const a = Math.atan2(is.z, is.x);
      const rr = this.Re(a) + 38;
      this.updrafts.push({ x: Math.cos(a) * rr, z: Math.sin(a) * rr, r: 24, y0: -120, y1: is.y + 70 });
    }
    await tick(0.55, "World shaped.");
  }

  lakeRadius(lake: Lake, x: number, z: number) {
    const a = Math.atan2(z - lake.z, x - lake.x);
    return lake.r * (1 + 0.14 * this.noise.fbm(Math.cos(a) * 1.4 + lake.x * 0.01, Math.sin(a) * 1.4 + lake.z * 0.01, 2));
  }

  /** nearest grid height (during generation) */
  private rawGrid(x: number, z: number) {
    const i = clamp(Math.round((x + WORLD.half) / WORLD.cell), 0, WORLD.n);
    const j = clamp(Math.round((z + WORLD.half) / WORLD.cell), 0, WORLD.n);
    return this.heights[this.idx(i, j)];
  }

  private catmull(pts: [number, number][], step: number) {
    const out: [number, number][] = [];
    const P = (i: number) => pts[clamp(i, 0, pts.length - 1)];
    for (let s = 0; s < pts.length - 1; s++) {
      const p0 = P(s - 1),
        p1 = P(s),
        p2 = P(s + 1),
        p3 = P(s + 2);
      const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const segs = Math.max(2, Math.ceil(len / step));
      for (let k = 0; k < segs; k++) {
        const t = k / segs,
          t2 = t * t,
          t3 = t2 * t;
        const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
    return out;
  }

  private buildRivers() {
    const { n: cells, half, cell } = WORLD;
    for (const def of RIVERS) {
      const knots = def.pts.map((p) => [p[0], p[1]] as [number, number]);
      let edge: RiverPath["edge"];
      if (def.toEdge) {
        const last = knots[knots.length - 1];
        const a = Math.atan2(last[1], last[0]);
        const rr = this.Re(a) - 1.5;
        knots.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
      const pts = this.catmull(knots, 3);
      const hs = pts.map((p) => this.rawGrid(p[0], p[1]));
      // smooth terrain profile
      const sm = hs.map((_, i) => {
        let s = 0,
          c = 0;
        for (let k = -6; k <= 6; k++) {
          const q = hs[clamp(i + k, 0, hs.length - 1)];
          s += q;
          c++;
        }
        return s / c;
      });
      const samples: RiverSample[] = [];
      let sLen = 0;
      const total = pts.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
      let prev = def.startBed ?? sm[0] - 1.8;
      for (let i = 0; i < pts.length; i++) {
        if (i) sLen += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        let drop = 0;
        if (def.dropAt !== undefined) {
          const s0 = def.dropAt * total;
          drop = (def.dropH ?? 0) * smoothstep(s0, s0 + 9, sLen);
        }
        let bed = Math.min(prev, sm[i] - 1.8 - drop);
        if (i === pts.length - 1 && def.toEdge) bed = Math.min(bed, 4.4);
        bed = Math.max(bed, def.minBed ?? 3);
        const nx = pts[Math.min(i + 1, pts.length - 1)],
          pv = pts[Math.max(i - 1, 0)];
        let tx = nx[0] - pv[0],
          tz = nx[1] - pv[1];
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl;
        tz /= tl;
        samples.push({ x: pts[i][0], z: pts[i][1], bed, tx, tz, s: sLen, foam: 0 });
        prev = bed;
      }
      for (let i = 1; i < samples.length; i++) {
        const slope = (samples[i - 1].bed - samples[i].bed) / 3;
        samples[i].foam = clamp((slope - 0.12) * 2.2, 0, 1);
      }
      if (def.toEdge) {
        const l = samples[samples.length - 1];
        edge = { x: l.x, z: l.z, y: l.bed + 0.6, dx: l.tx, dz: l.tz };
      }
      this.rivers.push({ def, samples, edge });

      // splat
      const hw = def.hw;
      const R = hw + 24;
      for (const p of samples) {
        const i0 = Math.max(0, Math.floor((p.x - R + half) / cell)),
          i1 = Math.min(cells, Math.ceil((p.x + R + half) / cell));
        const j0 = Math.max(0, Math.floor((p.z - R + half) / cell)),
          j1 = Math.min(cells, Math.ceil((p.z + R + half) / cell));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const d = Math.hypot(i * cell - half - p.x, j * cell - half - p.z);
            const id = this.idx(i, j);
            if (d < this.riverDist[id]) {
              this.riverDist[id] = d;
              this.riverBed[id] = p.bed;
              this.riverHW[id] = hw;
              this.riverFx[id] = p.tx;
              this.riverFz[id] = p.tz;
            }
          }
      }
    }
    // carve
    for (let id = 0; id < this.riverDist.length; id++) {
      const d = this.riverDist[id];
      if (d > 60) continue;
      const hw = this.riverHW[id];
      const target = this.riverBed[id] + 3 * smoothstep(hw - 0.5, hw + 5.5, d);
      const wgt = 1 - smoothstep(hw + 5, hw + 22, d);
      if (wgt <= 0) continue;
      this.heights[id] = lerp(this.heights[id], target, wgt);
    }
  }

  // ------------------------------------------------------------ queries
  heightAt(x: number, z: number) {
    const gx = clamp((x + WORLD.half) / WORLD.cell, 0, WORLD.n - 1e-4);
    const gz = clamp((z + WORLD.half) / WORLD.cell, 0, WORLD.n - 1e-4);
    const i = Math.floor(gx),
      j = Math.floor(gz);
    const fx = gx - i,
      fz = gz - j;
    const H = this.heights;
    const a = H[j * N1 + i],
      b = H[j * N1 + i + 1],
      c = H[(j + 1) * N1 + i],
      d = H[(j + 1) * N1 + i + 1];
    if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
    return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }
  normalAt(x: number, z: number, out: [number, number, number] = [0, 1, 0]) {
    const e = 2;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    out[0] = -dx / l;
    out[1] = (2 * e) / l;
    out[2] = -dz / l;
    return out;
  }
  slopeAt(x: number, z: number) {
    const e = 2;
    const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }
  cellIdx(x: number, z: number) {
    const i = clamp(Math.round((x + WORLD.half) / WORLD.cell), 0, WORLD.n);
    const j = clamp(Math.round((z + WORLD.half) / WORLD.cell), 0, WORLD.n);
    return this.idx(i, j);
  }
  weightsAt(x: number, z: number, out: number[] = [0, 0, 0, 0, 0]) {
    const id = this.cellIdx(x, z) * 5;
    for (let k = 0; k < 5; k++) out[k] = this.weights[id + k] / 255;
    return out;
  }
  roadAt(x: number, z: number) {
    return this.roads[this.cellIdx(x, z)] / 255;
  }
  riverDistAt(x: number, z: number) {
    return this.riverDist[this.cellIdx(x, z)];
  }
  /** water surface level at x,z (or -Infinity) */
  waterAt(x: number, z: number) {
    for (const lake of this.lakes) {
      const d = Math.hypot(x - lake.x, z - lake.z);
      if (d > lake.r * 1.3) continue;
      if (d < this.lakeRadius(lake, x, z) * 1.1) return lake.level;
    }
    const id = this.cellIdx(x, z);
    const d = this.riverDist[id];
    if (d < this.riverHW[id] + 1.2) return this.riverBed[id] + 0.6;
    return -Infinity;
  }
  flowAt(x: number, z: number): [number, number] | null {
    const id = this.cellIdx(x, z);
    const d = this.riverDist[id];
    if (d < this.riverHW[id] + 1.2) return [this.riverFx[id], this.riverFz[id]];
    return null;
  }
  isletTop(is: Islet, x: number, z: number) {
    const d = Math.hypot(x - is.x, z - is.z) / is.r;
    if (d >= 1) return -Infinity;
    const n = this.noise.fbm(x * 0.05 + is.x, z * 0.05, 2);
    return is.y + 3.5 * (1 - d * d) + 1.6 * n - (d > 0.82 ? (d - 0.82) * 14 : 0);
  }
  /** walkable ground height at x,z for something currently at height y */
  groundAt(x: number, z: number, y: number) {
    let g = -Infinity;
    if (Math.abs(x) < WORLD.half - 1 && Math.abs(z) < WORLD.half - 1) {
      const h = this.heightAt(x, z);
      if (h > -30) g = h;
    }
    for (const is of this.islets) {
      const dx = x - is.x;
      if (dx > is.r || dx < -is.r) continue;
      const t = this.isletTop(is, x, z);
      if (t > -Infinity && y >= t - 4 && t > g) g = t;
    }
    return g;
  }

  // ------------------------------------------------------------ naming
  areaName(x: number, z: number) {
    for (const l of this.locs) if (Math.hypot(x - l.x, z - l.z) < Math.max(l.flat * 1.4, 36)) return l.name;
    for (const lake of this.lakes) if (lake.id === "crystal" && Math.hypot(x - lake.x, z - lake.z) < lake.r * 1.5) return lake.name;
    const w = this.weightsAt(x, z);
    let best = 0;
    for (let k = 1; k < 5; k++) if (w[k] > w[best]) best = k;
    const h = this.heightAt(x, z);
    if (best === 2) return h > 125 ? "Frostpeak Heights" : "Aurelia Peaks";
    return ["Verdant Plains", "Whisperwood", "Aurelia Peaks", "Ember Mesa", "Gloomfen"][best];
  }
  biomeAt(x: number, z: number): Biome {
    const w = this.weightsAt(x, z);
    let best = 0;
    for (let k = 1; k < 5; k++) if (w[k] > w[best]) best = k;
    return best as Biome;
  }
}

export async function buildWorld(progress?: (p: number, msg: string) => void) {
  const w = new World();
  await w.generate(progress);
  return w;
}

export { TAU };
