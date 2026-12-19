import * as THREE from "three";
import { Noise, mulberry32 } from "./noise";

// All textures are tiny procedural canvases sampled with nearest filtering for that chunky 32-bit-less look.

type Painter = (x: number, y: number, n: Noise, r: () => number) => [number, number, number, number];

function make(size: number, fn: Painter, seed = 1, wrap = true): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const n = new Noise(seed);
  const r = mulberry32(seed * 7 + 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [R, G, B, A] = fn(x, y, n, r);
      const i = (y * size + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, R));
      img.data[i + 1] = Math.max(0, Math.min(255, G));
      img.data[i + 2] = Math.max(0, Math.min(255, B));
      img.data[i + 3] = Math.max(0, Math.min(255, A));
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  else t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// tileable noise: sample on a torus
function tn(n: Noise, x: number, y: number, size: number, f = 1) {
  const a = (x / size) * Math.PI * 2,
    b = (y / size) * Math.PI * 2;
  const rr = (size * f) / (Math.PI * 2);
  return n.n2(Math.cos(a) * rr + 20, Math.sin(a) * rr + 20) * 0.5 + n.n2(Math.cos(b) * rr + 70, Math.sin(b) * rr + 70) * 0.5 + n.n2(Math.cos(a) * rr + Math.cos(b) * rr * 0.7, Math.sin(a) * rr + Math.sin(b) * rr);
}

export interface TexSet {
  grain: THREE.Texture;
  rock: THREE.Texture;
  brick: THREE.Texture;
  plank: THREE.Texture;
  roof: THREE.Texture;
  leaf: THREE.Texture;
  tuft: THREE.Texture;
  flower: THREE.Texture;
  cloud: THREE.Texture;
  water: THREE.Texture;
  fall: THREE.Texture;
  cave: THREE.Texture;
  rune: THREE.Texture;
}

let cache: TexSet | null = null;

export function getTextures(): TexSet {
  if (cache) return cache;
  const grain = make(
    32,
    (x, y, n, r) => {
      const v = 0.86 + tn(n, x, y, 32, 3) * 0.1 + (r() - 0.5) * 0.12;
      const dark = r() > 0.93 ? 0.8 : 1;
      const k = v * dark * 255;
      return [k, k * 1.0, k * 0.97, 255];
    },
    11
  );
  const rock = make(
    32,
    (x, y, n, r) => {
      const strata = Math.sin((y + tn(n, x, y, 32, 2) * 5) * 0.9) * 0.5 + 0.5;
      const crack = Math.abs(tn(n, x * 1.5, y, 32, 3)) < 0.06 ? 0.55 : 1;
      const v = (0.62 + strata * 0.2 + (r() - 0.5) * 0.14) * crack;
      return [v * 255, v * 250, v * 245, 255];
    },
    21
  );
  const brick = make(
    32,
    (x, y, _n, r) => {
      const row = Math.floor(y / 8);
      const off = row % 2 ? 8 : 0;
      const bx = (x + off) % 16;
      const by = y % 8;
      const mortar = by === 0 || bx === 0;
      const v = mortar ? 0.45 : 0.82 + (r() - 0.5) * 0.18 - ((Math.floor((x + off) / 16) * 7 + row * 3) % 5) * 0.025;
      return [v * 255, v * 252, v * 246, 255];
    },
    31
  );
  const plank = make(
    32,
    (x, y, n, r) => {
      const col = Math.floor(x / 8);
      const edge = x % 8 === 0;
      const grainv = Math.sin(y * 0.7 + col * 3 + n.n2(x * 0.3, y * 0.08) * 6) * 0.06;
      const v = edge ? 0.5 : 0.85 + grainv + (r() - 0.5) * 0.06 - (col % 2) * 0.05;
      return [v * 255, v * 250, v * 240, 255];
    },
    41
  );
  const roof = make(
    32,
    (x, y, _n, r) => {
      const row = Math.floor(y / 6);
      const off = row % 2 ? 4 : 0;
      const bx = (x + off) % 8;
      const by = y % 6;
      const edge = by === 5 || bx === 0;
      const v = edge ? 0.55 : 0.88 + (r() - 0.5) * 0.16 - by * 0.015;
      return [v * 255, v * 250, v * 245, 255];
    },
    51
  );
  const leaf = make(
    32,
    (x, y, n, r) => {
      const v = 0.8 + tn(n, x, y, 32, 4) * 0.16 + (r() - 0.5) * 0.2;
      const spot = r() > 0.88 ? 0.7 : 1;
      const k = v * spot * 255;
      return [k, k, k * 0.95, 255];
    },
    61
  );
  const tuft = make(
    32,
    (x, y, _n, r) => {
      // blades: columns with random heights
      const bladeId = Math.floor(x / 3);
      const rr = Math.abs(Math.sin(bladeId * 91.7 + 3.1));
      const lean = Math.sin(bladeId * 17.3) * 3;
      const height = 12 + rr * 20;
      const yy = 31 - y;
      const cx = x - lean * (yy / 32);
      const inBlade = Math.floor(cx / 3) === bladeId && yy < height && cx % 3 < 2;
      if (!inBlade) return [0, 0, 0, 0];
      const k = 0.6 + (yy / height) * 0.5 + (r() - 0.5) * 0.1;
      return [k * 235, k * 255, k * 215, 255];
    },
    71,
    false
  );
  const flower = make(
    16,
    (x, y, _n, _r) => {
      const dx = x - 7.5,
        yy = 15 - y;
      if (Math.abs(dx) < 0.8 && yy < 9 && yy >= 0) return [70, 150, 60, 255];
      if (yy >= 9 && yy < 14 && Math.abs(dx) < 3.2 && Math.abs(dx) + Math.abs(yy - 11.5) < 4.2) return [255, 255, 255, 255];
      if (yy >= 5 && yy < 7 && Math.abs(dx) < 3 && Math.abs(dx) > 0.9) return [60, 140, 55, 255];
      return [0, 0, 0, 0];
    },
    81,
    false
  );
  const cloud = make(
    64,
    (x, y, n) => {
      const dx = (x - 31.5) / 32,
        dy = (y - 31.5) / 32;
      const d = Math.sqrt(dx * dx + dy * dy);
      const v = n.fbm(x * 0.07, y * 0.07, 3) * 0.5 + 0.55 - d * 0.95;
      const a = Math.max(0, Math.min(1, v * 2.2));
      const shade = 0.88 + n.n2(x * 0.1 + 9, y * 0.1) * 0.12 - (y / 64) * 0.12;
      return [shade * 255, shade * 255, shade * 255, a > 0.45 ? 255 : a > 0.2 ? 150 : 0];
    },
    91,
    false
  );
  const water = make(
    32,
    (x, y, n) => {
      const a = tn(n, x, y, 32, 3);
      const b = tn(n, x + 11, y + 5, 32, 5);
      const c = 1 - Math.abs(a - b) * 3.2;
      const v = Math.max(0, c);
      return [(0.55 + v * 0.45) * 255, (0.6 + v * 0.4) * 255, (0.7 + v * 0.3) * 255, 255];
    },
    101
  );
  const fall = make(
    32,
    (x, y, n, r) => {
      const streak = n.n2(x * 0.9, y * 0.08) * 0.5 + 0.5;
      const v = 0.55 + streak * 0.5 + (r() - 0.5) * 0.1;
      return [v * 255, v * 255, v * 255, 255];
    },
    111
  );
  const cave = make(
    32,
    (x, y, n, r) => {
      const v = 0.7 + tn(n, x, y, 32, 3) * 0.2 + (r() - 0.5) * 0.15;
      const vein = Math.abs(tn(n, x, y, 32, 4)) < 0.05 ? 1.3 : 1;
      return [v * vein * 255, v * vein * 252, v * vein * 255, 255];
    },
    121
  );
  const rune = make(
    32,
    (x, y) => {
      const dx = x - 15.5,
        dy = y - 15.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      const ring = Math.abs(d - 13) < 1 || Math.abs(d - 8) < 0.8;
      const spokes = d > 4 && d < 13 && Math.abs(Math.sin(ang * 4)) < 0.1;
      const glyph = Math.abs(d - 10.5) < 1.5 && Math.sin(ang * 12) > 0.5;
      const v = ring || spokes || glyph ? 1 : 0.08;
      return [v * 255, v * 255, v * 255, 255];
    },
    131,
    false
  );
  cache = { grain, rock, brick, plank, roof, leaf, tuft, flower, cloud, water, fall, cave, rune };
  return cache;
}
