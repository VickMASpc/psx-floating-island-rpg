import * as THREE from "three";

// Lightweight geometry accumulator used for every low-poly prop in the game.
// Everything is vertex coloured, flat/smooth shaded as requested.

export type RGB = [number, number, number];
export const hex = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mulc = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  get vertCount() {
    return this.pos.length / 3;
  }

  /** push geometry with a transform and colour tint */
  addGeometry(g: THREE.BufferGeometry, m: THREE.Matrix4, tint?: RGB) {
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    const c = g.getAttribute("color");
    const u = g.getAttribute("uv");
    const base = this.vertCount;
    _nm.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      _v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(m);
      this.pos.push(_v.x, _v.y, _v.z);
      if (n) {
        _n.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(_nm).normalize();
        this.nor.push(_n.x, _n.y, _n.z);
      } else this.nor.push(0, 1, 0);
      let r = 1,
        gg = 1,
        b = 1;
      if (c) {
        r = c.getX(i);
        gg = c.getY(i);
        b = c.getZ(i);
      }
      if (tint) {
        r *= tint[0];
        gg *= tint[1];
        b *= tint[2];
      }
      this.col.push(r, gg, b);
      if (u) this.uv.push(u.getX(i), u.getY(i));
      else this.uv.push(0, 0);
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }

  /** push a single quad (4 corners CCW seen from the front) */
  quad(a: number[], b: number[], c: number[], d: number[], color: RGB | RGB[], uvs = [0, 0, 1, 0, 1, 1, 0, 1]) {
    const base = this.vertCount;
    const e1 = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const e2 = new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const nn = e1.cross(e2).normalize();
    const pts = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      this.pos.push(pts[i][0], pts[i][1], pts[i][2]);
      this.nor.push(nn.x, nn.y, nn.z);
      const cc = Array.isArray(color[0]) ? (color as RGB[])[i] : (color as RGB);
      this.col.push(cc[0], cc[1], cc[2]);
      this.uv.push(uvs[i * 2], uvs[i * 2 + 1]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.vertCount > 65000 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();

export function mat(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  E.set(rx, ry, rz, "YXZ");
  Q.setFromEuler(E);
  P.set(x, y, z);
  S.set(sx, sy, sz);
  return M.clone().compose(P, Q, S);
}

export function paint(g: THREE.BufferGeometry, color: RGB, vary = 0, r: () => number = Math.random, topBright = 0) {
  const n = g.getAttribute("position").count;
  const arr = new Float32Array(n * 3);
  const nor = g.getAttribute("normal");
  const pos = g.getAttribute("position");
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const hgt = Math.max(0.001, bb.max.y - bb.min.y);
  for (let i = 0; i < n; i++) {
    const v = 1 + (r() - 0.5) * vary;
    let k = v;
    if (topBright) k *= 1 + topBright * ((pos.getY(i) - bb.min.y) / hgt - 0.5);
    if (nor) k *= 0.86 + 0.14 * nor.getY(i);
    arr[i * 3] = color[0] * k;
    arr[i * 3 + 1] = color[1] * k;
    arr[i * 3 + 2] = color[2] * k;
  }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
}

/** Shared low-poly primitives (return fresh geometry, uv in world-ish tiles) */
export function boxGeo(w: number, h: number, d: number, color: RGB, uvScale = 0.25, vary = 0.0, r: () => number = Math.random) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute("uv");
  const nor = g.getAttribute("normal");
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nor.getX(i)),
      ny = Math.abs(nor.getY(i));
    let su = w,
      sv = h;
    if (nx > 0.5) {
      su = d;
      sv = h;
    } else if (ny > 0.5) {
      su = w;
      sv = d;
    }
    uv.setXY(i, uv.getX(i) * su * uvScale, uv.getY(i) * sv * uvScale);
  }
  paint(g, color, vary, r);
  return g;
}

export function cylGeo(rTop: number, rBot: number, h: number, seg: number, color: RGB, vary = 0.06, r: () => number = Math.random, uvs = 0.3) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, false);
  g.translate(0, h / 2, 0);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvs * seg * 0.5, uv.getY(i) * h * uvs);
  paint(g, color, vary, r, 0.2);
  return g;
}

export function coneGeo(rad: number, h: number, seg: number, color: RGB, vary = 0.08, r: () => number = Math.random) {
  const g = new THREE.ConeGeometry(rad, h, seg, 1, false);
  g.translate(0, h / 2, 0);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * seg * 0.4, uv.getY(i) * 1.2);
  paint(g, color, vary, r, 0.35);
  return g;
}

/** lumpy, flat shaded blob (rocks, foliage clumps) */
export function blobGeo(rad: number, color: RGB, rnd: () => number, detail = 1, squash = 1, lump = 0.25, topBright = 0.3) {
  const ico = new THREE.IcosahedronGeometry(rad, detail);
  const p = ico.getAttribute("position");
  const seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) {
      k = 1 + (rnd() - 0.5) * lump;
      seen.set(key, k);
    }
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * squash, p.getZ(i) * k);
  }
  // IcosahedronGeometry is non-indexed: computeVertexNormals gives flat shading
  ico.computeVertexNormals();
  const uv = ico.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3);
  paint(ico, color, 0.12, rnd, topBright);
  return ico;
}
