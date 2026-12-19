// Seeded random + gradient noise helpers
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;

export function hash2(x: number, y: number) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class Noise {
  private perm = new Uint8Array(512);
  private gx = new Float32Array(256);
  private gy = new Float32Array(256);
  constructor(seed = 1337) {
    const r = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
    for (let i = 0; i < 256; i++) {
      const a = r() * TAU;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
  }
  /** perlin-ish gradient noise in [-1,1] */
  n2(x: number, y: number) {
    const xi = Math.floor(x),
      yi = Math.floor(y);
    const xf = x - xi,
      yf = y - yi;
    const X = xi & 255,
      Y = yi & 255;
    const p = this.perm;
    const g00 = p[X + p[Y]],
      g10 = p[X + 1 + p[Y]],
      g01 = p[X + p[Y + 1]],
      g11 = p[X + 1 + p[Y + 1]];
    const d00 = this.gx[g00] * xf + this.gy[g00] * yf;
    const d10 = this.gx[g10] * (xf - 1) + this.gy[g10] * yf;
    const d01 = this.gx[g01] * xf + this.gy[g01] * (yf - 1);
    const d11 = this.gx[g11] * (xf - 1) + this.gy[g11] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = d00 + (d10 - d00) * u;
    const b = d01 + (d11 - d01) * u;
    return (a + (b - a) * v) * 1.41;
  }
  fbm(x: number, y: number, oct = 4, lac = 2, gain = 0.5) {
    let amp = 1,
      f = 1,
      sum = 0,
      norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += this.n2(x * f, y * f) * amp;
      norm += amp;
      amp *= gain;
      f *= lac;
    }
    return sum / norm;
  }
  /** ridged multifractal in [0,1] */
  ridged(x: number, y: number, oct = 4, lac = 2, gain = 0.5) {
    let amp = 1,
      f = 1,
      sum = 0,
      norm = 0;
    let w = 1;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(this.n2(x * f, y * f));
      n *= n;
      n *= w;
      w = clamp(n * 1.6, 0, 1);
      sum += n * amp;
      norm += amp;
      amp *= gain;
      f *= lac;
    }
    return sum / norm;
  }
}

export function pick<T>(r: () => number, arr: T[]): T {
  return arr[Math.floor(r() * arr.length) % arr.length];
}
