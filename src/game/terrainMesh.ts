import * as THREE from "three";
import { World, WORLD, ISLETS, Islet } from "./world";
import { TexSet } from "./textures";
import { psxMaterial, waterMaterial } from "./psx";
import { smoothstep, clamp, mulberry32, TAU } from "./noise";
import { GeoBuilder, RGB, mat, blobGeo, hex } from "./geo";

export interface TerrainChunk {
  mesh: THREE.Mesh;
  cx: number;
  cz: number;
  r: number;
}
export interface WaterfallInfo {
  x: number;
  z: number;
  y: number;
  dx: number;
  dz: number;
  w: number;
}

const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// --------------------------------------------------------------- terrain colour
const C = {
  plain: [0.4, 0.66, 0.22] as RGB,
  plainB: [0.6, 0.74, 0.28] as RGB,
  forest: [0.2, 0.44, 0.16] as RGB,
  forestB: [0.3, 0.5, 0.2] as RGB,
  alpine: [0.34, 0.5, 0.24] as RGB,
  rockM: [0.52, 0.47, 0.43] as RGB,
  rockH: [0.62, 0.6, 0.62] as RGB,
  snow: [0.96, 0.98, 1.0] as RGB,
  mesaA: [0.84, 0.5, 0.3] as RGB,
  mesaB: [0.64, 0.3, 0.2] as RGB,
  sand: [0.88, 0.72, 0.48] as RGB,
  marsh: [0.28, 0.4, 0.2] as RGB,
  mud: [0.34, 0.3, 0.2] as RGB,
  shore: [0.82, 0.76, 0.52] as RGB,
  dirt: [0.64, 0.53, 0.36] as RGB,
  cliff: [0.5, 0.44, 0.38] as RGB,
  rim: [0.44, 0.35, 0.22] as RGB,
};

const _w = [0, 0, 0, 0, 0];
function terrainColor(world: World, x: number, z: number, h: number, ny: number, id: number): { c: RGB; rock: number } {
  const n = world.noise;
  const patch = n.fbm(x * 0.03, z * 0.03, 2);
  const fine = n.n2(x * 0.3, z * 0.3) * 0.5;
  for (let k = 0; k < 5; k++) _w[k] = world.weights[id * 5 + k] / 255;
  const tan = Math.sqrt(Math.max(0, 1 - ny * ny)) / Math.max(ny, 0.05);
  let r = 0,
    g = 0,
    b = 0;
  const add = (c: RGB, w: number) => {
    r += c[0] * w;
    g += c[1] * w;
    b += c[2] * w;
  };
  add(mix3(C.plain, C.plainB, smoothstep(-0.1, 0.25, patch)), _w[0]);
  add(mix3(C.forest, C.forestB, smoothstep(-0.15, 0.2, patch)), _w[1]);
  // mountain
  let m = mix3(C.alpine, C.rockM, smoothstep(40, 85, h + patch * 25));
  m = mix3(m, C.rockH, smoothstep(105, 150, h + patch * 15));
  const snow = smoothstep(122, 142, h + patch * 22) * (1 - smoothstep(1.0, 1.7, tan));
  m = mix3(m, C.snow, snow);
  add(m, _w[2]);
  // mesa
  const band = Math.sin(h * 0.62 + patch * 3) * 0.5 + 0.5;
  let me = mix3(C.mesaA, C.mesaB, band);
  me = mix3(me, C.sand, (1 - smoothstep(0.1, 0.4, tan)) * 0.65);
  add(me, _w[3]);
  add(mix3(C.marsh, C.mud, smoothstep(6.4, 4.6, h) * 0.8 + 0.2 * smoothstep(0, 0.3, patch)), _w[4]);
  let col: RGB = [r, g, b];
  // cliffs
  const rockAmt = smoothstep(0.85, 1.45, tan);
  const cliffCol: RGB = mix3(C.cliff, [0.64, 0.4, 0.28], _w[3]);
  col = mix3(col, cliffCol, rockAmt * (1 - snow * 0.7));
  // shores
  const rd = world.riverDist[id] - world.riverHW[id];
  let sand = 1 - smoothstep(1.5, 8, rd);
  for (const lk of world.lakes) {
    const d = Math.hypot(x - lk.x, z - lk.z) / lk.r;
    if (d < 1.5) sand = Math.max(sand, 1 - smoothstep(1.0, 1.35, d));
  }
  col = mix3(col, C.shore, sand * 0.85 * (1 - rockAmt));
  // roads
  const rv = world.roads[id] / 255;
  col = mix3(col, C.dirt, rv * 0.85);
  // rim
  const edgeT = world.edgeDist(x, z);
  col = mix3(col, C.rim, 1 - smoothstep(0, 16, edgeT));
  if (edgeT < 1) col = mix3(col, C.cliff, clamp(1 - edgeT / 8, 0, 1));
  const shade = 1 + fine * 0.14 - 0.1 * smoothstep(0.7, 1.5, tan);
  return { c: [col[0] * shade, col[1] * shade, col[2] * shade], rock: clamp(rockAmt * 0.9 + (edgeT < 2 ? 0.8 : 0), 0, 1) };
}

// --------------------------------------------------------------- main terrain
export function buildTerrain(world: World, tex: TexSet) {
  const group = new THREE.Group();
  const chunks: TerrainChunk[] = [];
  const mat0 = psxMaterial({ map: tex.grain, map2: tex.rock, uvScale: 1 });
  const { n, cell, half, chunkCells } = WORLD;
  const N1 = n + 1;
  const nc = n / chunkCells;
  const H = world.heights;
  const hAt = (i: number, j: number) => H[Math.min(Math.max(j, 0), n) * N1 + Math.min(Math.max(i, 0), n)];
  for (let cj = 0; cj < nc; cj++) {
    for (let ci = 0; ci < nc; ci++) {
      const i0 = ci * chunkCells,
        j0 = cj * chunkCells;
      const vc = chunkCells + 1;
      const pos = new Float32Array(vc * vc * 3);
      const nor = new Float32Array(vc * vc * 3);
      const col = new Float32Array(vc * vc * 3);
      const uv = new Float32Array(vc * vc * 2);
      const rk = new Float32Array(vc * vc);
      let minY = 1e9,
        maxY = -1e9;
      for (let j = 0; j < vc; j++)
        for (let i = 0; i < vc; i++) {
          const gi = i0 + i,
            gj = j0 + j;
          const x = gi * cell - half,
            z = gj * cell - half;
          const h = hAt(gi, gj);
          const dx = hAt(gi + 1, gj) - hAt(gi - 1, gj),
            dz = hAt(gi, gj + 1) - hAt(gi, gj - 1);
          const l = Math.hypot(dx, 2 * cell, dz);
          const nx = -dx / l,
            ny = (2 * cell) / l,
            nz = -dz / l;
          const o = j * vc + i;
          pos[o * 3] = x;
          pos[o * 3 + 1] = h;
          pos[o * 3 + 2] = z;
          nor[o * 3] = nx;
          nor[o * 3 + 1] = ny;
          nor[o * 3 + 2] = nz;
          const tc = terrainColor(world, x, z, h, ny, gj * N1 + gi);
          col[o * 3] = tc.c[0];
          col[o * 3 + 1] = tc.c[1];
          col[o * 3 + 2] = tc.c[2];
          rk[o] = tc.rock;
          uv[o * 2] = x / 7;
          uv[o * 2 + 1] = z / 7;
          if (h > -30) {
            minY = Math.min(minY, h);
            maxY = Math.max(maxY, h);
          }
        }
      const idx: number[] = [];
      for (let j = 0; j < chunkCells; j++)
        for (let i = 0; i < chunkCells; i++) {
          const a = j * vc + i,
            b = a + 1,
            c = a + vc,
            d = c + 1;
          const ha = pos[a * 3 + 1],
            hb = pos[b * 3 + 1],
            hc = pos[c * 3 + 1],
            hd = pos[d * 3 + 1];
          if (ha < -20 && hb < -20 && hc < -20 && hd < -20) continue;
          idx.push(a, c, b, b, c, d);
        }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setAttribute("rock", new THREE.BufferAttribute(rk, 1));
      g.setIndex(idx);
      const cxw = (i0 + chunkCells / 2) * cell - half,
        czw = (j0 + chunkCells / 2) * cell - half;
      const rad = Math.hypot((chunkCells * cell) / 2, (maxY - minY) / 2 + 1) + 4;
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cxw, (minY + maxY) / 2, czw), rad);
      const mesh = new THREE.Mesh(g, mat0);
      group.add(mesh);
      chunks.push({ mesh, cx: cxw, cz: czw, r: rad });
    }
  }
  return { group, chunks };
}

// --------------------------------------------------------------- rock underside (island & islets)
interface RockCfg {
  cx: number;
  cz: number;
  cy: number;
  R: (theta: number) => number;
  rimY: (theta: number) => number;
  depth: number;
  ns: number;
  K: number;
  inset: number;
  up: number;
  bulge: number;
  seed: number;
  spike: number;
  mossTop: number;
}

function buildRock(world: World, c: RockCfg, tex: TexSet) {
  const n = world.noise;
  const rnd = mulberry32(c.seed);
  const { ns, K } = c;
  const pos: number[] = [],
    col: number[] = [],
    uv: number[] = [];
  const rockA = hex(0x6e5a48),
    rockB = hex(0x514a58),
    rockC = hex(0x3c3948),
    moss = hex(0x3f6a2c),
    dirt = hex(0x6b5233);
  for (let k = 0; k <= K; k++) {
    const f = k / K;
    for (let i = 0; i <= ns; i++) {
      const th = -Math.PI + (i / ns) * TAU;
      const cs = Math.cos(th),
        sn = Math.sin(th);
      const R = c.R(th);
      const rimY = c.rimY(th);
      let rho: number, y: number;
      const mod = smoothstep(0.03, 0.22, f);
      const nn = n.fbm(cs * 2.2 + 31 + c.seed * 0.01, sn * 2.2 + f * 3.6, 3);
      const sp = n.ridged(cs * 3.4 + f * 1.7 + c.seed * 0.03, sn * 3.4 + 5, 3);
      if (k === 0) {
        rho = R - c.inset;
        y = rimY + c.up;
      } else {
        const fy = Math.pow(f, 1.08);
        y = rimY - c.depth * fy;
        rho = R * Math.pow(Math.max(0, 1 - Math.pow(f, 1.35)), 0.72) * (1 + c.bulge * Math.sin(Math.min(f * 9, Math.PI)));
        rho *= 1 + (0.3 * nn + c.spike * (sp - 0.35)) * mod;
        y -= mod * c.depth * 0.09 * Math.pow(sp, 3);
      }
      pos.push(c.cx + cs * rho, c.cy + y, c.cz + sn * rho);
      // colour
      const band = Math.sin((c.cy + y) * 0.2 + nn * 3.2) * 0.5 + 0.5;
      let cc = mixRGB(rockA, rockB, smoothstep(0.1, 0.6, f));
      cc = mixRGB(cc, rockC, smoothstep(0.55, 1.0, f));
      cc = cc.map((v) => v * (0.86 + band * 0.22)) as RGB;
      if (f < c.mossTop && nn > 0.0) cc = mixRGB(cc, moss, smoothstep(0, 0.25, nn) * (1 - f / c.mossTop));
      if (f < 0.05) cc = mixRGB(cc, dirt, 1 - f / 0.05);
      const j = 0.92 + rnd() * 0.16;
      col.push(cc[0] * j, cc[1] * j, cc[2] * j);
      uv.push((i / ns) * ((TAU * R) / 16), (-y / 14) * 1);
    }
  }
  const idx: number[] = [];
  const row = ns + 1;
  for (let k = 0; k < K; k++)
    for (let i = 0; i < ns; i++) {
      const a = k * row + i,
        b = a + 1,
        cc = (k + 1) * row + i + 1,
        d = (k + 1) * row + i;
      idx.push(a, b, cc, a, cc, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, psxMaterial({ map: tex.rock, uvScale: 1 }));
  return m;
}
function mixRGB(a: RGB, b: RGB, t: number): RGB {
  return mix3(a, b, t);
}

// --------------------------------------------------------------- water
interface WBuf {
  pos: number[];
  col: number[];
  uv: number[];
  foam: number[];
  idx: number[];
}
const newW = (): WBuf => ({ pos: [], col: [], uv: [], foam: [], idx: [] });
function wGeo(b: WBuf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute("foam", new THREE.Float32BufferAttribute(b.foam, 1));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  return g;
}

export function buildWater(world: World, tex: TexSet) {
  const group = new THREE.Group();
  const falls: WaterfallInfo[] = [];
  const wm = waterMaterial(tex.water, 0.8, 0.1, 1);
  const fm = waterMaterial(tex.fall, 0.92, 0, 3.2);

  // lakes
  for (const lake of world.lakes) {
    const b = newW();
    const NS = 40,
      NR = 5;
    const pond = lake.id !== "crystal";
    for (let r = 0; r <= NR; r++) {
      for (let s = 0; s <= NS; s++) {
        const th = (s / NS) * TAU;
        const rr = world.lakeRadius(lake, lake.x + Math.cos(th), lake.z + Math.sin(th));
        const rad = (r / NR) * rr * 1.14;
        const x = lake.x + Math.cos(th) * rad,
          z = lake.z + Math.sin(th) * rad;
        b.pos.push(x, lake.level, z);
        const depth = clamp(lake.level - world.heightAt(x, z), 0, lake.depth + 1) / (lake.depth + 1);
        const c: RGB = pond ? mix3([0.3, 0.55, 0.4], [0.15, 0.3, 0.25], depth) : mix3([0.35, 0.78, 0.82], [0.1, 0.3, 0.55], depth);
        b.col.push(c[0], c[1], c[2]);
        b.uv.push(x / 24, z / 24);
        b.foam.push(0);
      }
    }
    for (let r = 0; r < NR; r++)
      for (let s = 0; s < NS; s++) {
        const a = r * (NS + 1) + s,
          bb = a + 1,
          c = a + NS + 1,
          d = c + 1;
        b.idx.push(a, c, bb, bb, c, d);
      }
    group.add(new THREE.Mesh(wGeo(b), wm));
  }

  // rivers + waterfalls
  const rb = newW();
  const fb = newW();
  for (const riv of world.rivers) {
    const hw = riv.def.hw + 1.6;
    const ss = riv.samples;
    const inLake = (x: number, z: number) => world.lakes.some((l) => Math.hypot(x - l.x, z - l.z) < world.lakeRadius(l, x, z) * 1.02);
    for (let i = 0; i < ss.length - 1; i++) {
      const p = ss[i],
        q = ss[i + 1];
      if (inLake(p.x, p.z) || inLake(q.x, q.z)) continue;
      const base = rb.pos.length / 3;
      for (const [s, k] of [[p, 0], [q, 1]] as const) {
        const nx = -s.tz,
          nz = s.tx;
        const y = s.bed + 0.6;
        for (const side of [-1, 1]) {
          rb.pos.push(s.x + nx * hw * side, y, s.z + nz * hw * side);
          const shallow = 1 - clamp((1 - Math.abs(side)) * 0, 0, 1);
          const c: RGB = mix3([0.35, 0.72, 0.8], [0.2, 0.5, 0.7], 0.3 * shallow);
          rb.col.push(c[0], c[1], c[2]);
          rb.uv.push((side + 1) * 0.5 * 0.35, s.s / 9);
          rb.foam.push(s.foam * 0.9);
        }
        void k;
      }
      // quad: p-, p+, q-, q+
      rb.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
    if (riv.edge) {
      const e = riv.edge;
      const nx = -e.dz,
        nz = e.dx;
      const steps = 16;
      const base = fb.pos.length / 3;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const drop = 320 * t * t;
        const out = 2.2 + 13 * (1 - Math.exp(-drop / 18));
        const w = hw * (1 + t * 1.2);
        const y = e.y - drop;
        for (const side of [-1, 1]) {
          fb.pos.push(e.x + e.dx * out + nx * w * side, y, e.z + e.dz * out + nz * w * side);
          const c: RGB = mix3([0.8, 0.92, 1.0], [0.6, 0.8, 0.95], t);
          fb.col.push(c[0], c[1], c[2]);
          fb.uv.push((side + 1) * 0.5 * 0.6, drop / 12);
          fb.foam.push(0.8);
        }
        if (k < steps) {
          const a = base + k * 2;
          fb.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      falls.push({ x: e.x, z: e.z, y: e.y, dx: e.dx, dz: e.dz, w: hw });
    }
  }
  group.add(new THREE.Mesh(wGeo(rb), wm));
  if (fb.pos.length) group.add(new THREE.Mesh(wGeo(fb), fm));
  return { group, falls };
}

// --------------------------------------------------------------- main island underside
export function buildUnderside(world: World, tex: TexSet) {
  const m = buildRock(
    world,
    {
      cx: 0,
      cz: 0,
      cy: 0,
      R: (th) => world.Re(th),
      rimY: () => -2,
      depth: 470,
      ns: 112,
      K: 30,
      inset: 9,
      up: 7,
      bulge: 0.011,
      seed: 7,
      spike: 0.55,
      mossTop: 0.2,
    },
    tex
  );
  m.frustumCulled = false;
  return m;
}

// --------------------------------------------------------------- floating islets
export function buildIslets(world: World, tex: TexSet) {
  const group = new THREE.Group();
  const topMat = psxMaterial({ map: tex.grain, map2: tex.rock, uvScale: 1 });
  for (const is of ISLETS) {
    const R = is.r;
    const ns = 30,
      nr = 7;
    const pos: number[] = [],
      col: number[] = [],
      uv: number[] = [],
      rk: number[] = [],
      nor: number[] = [];
    const topY = (d: number, x: number, z: number) => world.isletTop(is, x, z) > -Infinity ? world.isletTop(is, x, z) : isletRim(world, is, d, x, z);
    for (let r = 0; r <= nr; r++) {
      for (let s = 0; s <= ns; s++) {
        const th = (s / ns) * TAU - Math.PI;
        const d = (r / nr) * 0.995;
        const x = is.x + Math.cos(th) * d * R,
          z = is.z + Math.sin(th) * d * R;
        const y = topY(d, x, z);
        pos.push(x, y, z);
        nor.push(0, 1, 0);
        const edge = smoothstep(0.7, 0.99, d);
        const cc = mix3(mix3([0.38, 0.62, 0.22], [0.5, 0.72, 0.28], (world.noise.n2(x * 0.1, z * 0.1) + 1) * 0.5), [0.4, 0.32, 0.22], edge);
        col.push(cc[0], cc[1], cc[2]);
        uv.push(x / 7, z / 7);
        rk.push(edge * 0.8);
      }
    }
    const idx: number[] = [];
    for (let r = 0; r < nr; r++)
      for (let s = 0; s < ns; s++) {
        const a = r * (ns + 1) + s,
          b = a + 1,
          c = a + ns + 1,
          d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("rock", new THREE.Float32BufferAttribute(rk, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    // computeVertexNormals may flip orientation depending on winding; ensure up
    const na = g.getAttribute("normal");
    if (na.getY(0) < 0) {
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = t;
      }
      g.setIndex(idx);
      g.computeVertexNormals();
    }
    g.computeBoundingSphere();
    group.add(new THREE.Mesh(g, topMat));
    const rimYAt = (th: number) => {
      const x = is.x + Math.cos(th) * R * 0.995,
        z = is.z + Math.sin(th) * R * 0.995;
      return topY(0.995, x, z) - is.y;
    };
    const rock = buildRock(
      world,
      {
        cx: is.x,
        cz: is.z,
        cy: is.y,
        R: () => R * 0.995,
        rimY: rimYAt,
        depth: R * 2.4,
        ns: 30,
        K: 12,
        inset: 0,
        up: 0,
        bulge: 0.05,
        seed: 100 + Math.floor(is.x),
        spike: 0.6,
        mossTop: 0.25,
      },
      tex
    );
    group.add(rock);
  }
  return group;
}
function isletRim(world: World, is: Islet, d: number, x: number, z: number) {
  // continue the formula smoothly right at the boundary
  const dd = Math.min(d, 0.9995);
  const n = world.noise.fbm(x * 0.05 + is.x, z * 0.05, 2);
  return is.y + 3.5 * (1 - dd * dd) + 1.6 * n - (dd > 0.82 ? (dd - 0.82) * 14 : 0);
}

// --------------------------------------------------------------- clouds
export function buildCloudSea(tex: TexSet) {
  const group = new THREE.Group();
  const planes: { mesh: THREE.Mesh; speed: number; step: number }[] = [];
  const layers = [
    { y: -238, a: 0.5, scale: 12, speed: 2.2 },
    { y: -262, a: 0.4, scale: 9, speed: 1.4 },
    { y: -292, a: 0.3, scale: 7, speed: 0.8 },
  ];
  for (const L of layers) {
    const geo = new THREE.PlaneGeometry(5600, 5600, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const nrm = geo.getAttribute("normal");
    for (let i = 0; i < nrm.count; i++) nrm.setY(i, 1);
    const colr = new Float32Array(4 * 3).fill(1);
    geo.setAttribute("color", new THREE.BufferAttribute(colr, 3));
    const m = psxMaterial({ map: tex.cloud, alphaTest: 0.45, uvScale: L.scale * 2, side: THREE.DoubleSide, affine: 0 });
    const uvA = geo.getAttribute("uv");
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 6.2, uvA.getY(i) * 6.2);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.y = L.y;
    mesh.frustumCulled = false;
    group.add(mesh);
    planes.push({ mesh, speed: L.speed, step: 5600 / (L.scale * 2 * 6.2) });
  }
  return { group, planes };
}

export function buildSkyClouds(tex: TexSet) {
  const rnd = mulberry32(777);
  const b = new GeoBuilder();
  const mk = (cx: number, cy: number, cz: number, s: number, flat: number) => {
    const n = 5 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const g = blobGeo(1, [1, 1, 1], rnd, 1, flat, 0.35, 0.5);
      const ox = (rnd() - 0.5) * 2.4 * s,
        oz = (rnd() - 0.5) * 1.4 * s,
        oy = (rnd() - 0.4) * 0.5 * s * flat;
      const sc = s * (0.45 + rnd() * 0.5);
      const tint = 0.92 + rnd() * 0.08;
      b.addGeometry(g, mat(cx + ox, cy + oy, cz + oz, 0, rnd() * 6, 0, sc, sc, sc), [tint, tint, tint]);
      g.dispose();
    }
  };
  // clouds drifting above & around the island
  for (let i = 0; i < 46; i++) {
    const a = rnd() * TAU,
      d = 250 + rnd() * 1100;
    mk(Math.cos(a) * d, 150 + rnd() * 230, Math.sin(a) * d, 26 + rnd() * 30, 0.42);
  }
  // towering cumulus beyond the rim
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU,
      d = 950 + rnd() * 700;
    mk(Math.cos(a) * d, -230 + rnd() * 260, Math.sin(a) * d, 90 + rnd() * 110, 0.7);
  }
  const g = b.build();
  const m = new THREE.Mesh(g, psxMaterial({ map: tex.grain, uvScale: 1, emit: 0.3 }));
  m.frustumCulled = false;
  return m;
}
