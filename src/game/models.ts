import * as THREE from "three";
import { boxGeo, coneGeo, blobGeo, cylGeo, hex, mulc, mixc, RGB, mat as mat4 } from "./geo";
import { psxMaterial } from "./psx";
import { getTextures } from "./textures";
import { mulberry32 } from "./noise";

export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  parts: Record<string, THREE.Group>;
  mats: THREE.ShaderMaterial[];
  height: number;
  extra: Record<string, THREE.Object3D>;
}

function actorMat(opacity = 1, affine = 0.75) {
  const t = getTextures();
  return psxMaterial({ map: t.grain, affine, opacity, transparent: opacity < 1 });
}
function emitMat() {
  return psxMaterial({ unlit: true, affine: 0.5 });
}
const rnd = mulberry32(5);

function bx(w: number, h: number, d: number, c: RGB, pivotTop = false, vary = 0.06) {
  const g = boxGeo(w, h, d, c, 0.5, vary, rnd);
  if (pivotTop) g.translate(0, -h / 2, 0);
  return g;
}
function mesh(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const me = new THREE.Mesh(g, m);
  me.position.set(x, y, z);
  parent.add(me);
  return me;
}
function grp(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function setFlash(rig: Rig, v: number, r = 1, g = 0.3, b = 0.3) {
  for (const m of rig.mats) (m.uniforms.uFlash.value as THREE.Color).setRGB(v * r, v * g, v * b);
}

// ---------------------------------------------------------------- humanoid
export interface HumanoidOpts {
  skin: number;
  hair: number;
  shirt: number;
  pants: number;
  boots?: number;
  hat?: number;
  beard?: boolean;
  cape?: number;
  female?: boolean;
  scale?: number;
  weapon?: "sword" | "club" | "none" | "rusty";
  ears?: boolean;
  eyes?: number;
  bulk?: number;
  headScale?: number;
  bony?: boolean;
}

export function buildHumanoid(o: HumanoidOpts): Rig {
  const root = new THREE.Group();
  const body = grp(root);
  const m = actorMat();
  const em = emitMat();
  const mats = [m, em];
  const skin = hex(o.skin),
    hair = hex(o.hair),
    shirt = hex(o.shirt),
    pants = hex(o.pants),
    boots = hex(o.boots ?? 0x3a2a1c);
  const bulk = o.bulk ?? 1;
  const parts: Record<string, THREE.Group> = {};
  const extra: Record<string, THREE.Object3D> = {};

  // legs
  const legY = 0.85;
  for (const s of [-1, 1]) {
    const leg = grp(body, s * 0.14 * bulk, legY, 0);
    mesh(leg, bx(0.2 * bulk, 0.62, 0.22 * bulk, pants, true), m, 0, 0, 0);
    mesh(leg, bx(0.22 * bulk, 0.2, 0.32 * bulk, boots, true), m, 0, -0.64, 0.04);
    parts[s < 0 ? "legL" : "legR"] = leg;
  }
  // torso
  const torso = grp(body, 0, legY, 0);
  parts.torso = torso;
  mesh(torso, bx(0.52 * bulk, 0.7, 0.3 * bulk, shirt), m, 0, 0.35, 0);
  mesh(torso, bx(0.54 * bulk, 0.1, 0.32 * bulk, hex(0x3a2a1a)), m, 0, 0.02, 0);
  if (o.bony) {
    for (let i = 0; i < 3; i++) mesh(torso, bx(0.5, 0.05, 0.33, hex(0x4a4438)), m, 0, 0.25 + i * 0.14, 0);
  }
  if (o.female) mesh(torso, bx(0.56 * bulk, 0.28, 0.32 * bulk, mulc(pants, 1.1)), m, 0, -0.08, 0);
  // arms
  for (const s of [-1, 1]) {
    const arm = grp(torso, s * 0.35 * bulk, 0.62, 0);
    mesh(arm, bx(0.16 * bulk, 0.4, 0.17 * bulk, shirt, true), m, 0, 0, 0);
    mesh(arm, bx(0.14 * bulk, 0.34, 0.15 * bulk, skin, true), m, 0, -0.4, 0);
    parts[s < 0 ? "armL" : "armR"] = arm;
  }
  // head
  const head = grp(torso, 0, 0.72, 0);
  parts.head = head;
  const hs = o.headScale ?? 1;
  head.scale.setScalar(hs);
  mesh(head, bx(0.34, 0.34, 0.34, skin, false, 0.03), m, 0, 0.19, 0);
  mesh(head, bx(0.36, 0.12, 0.36, hair, false, 0.1), m, 0, 0.36, -0.01);
  mesh(head, bx(0.36, 0.3, 0.12, hair, false, 0.1), m, 0, 0.22, -0.14);
  if (o.female) {
    mesh(head, bx(0.38, 0.4, 0.1, hair, false, 0.1), m, 0, 0.1, -0.17);
    for (const s of [-1, 1]) mesh(head, bx(0.06, 0.3, 0.2, hair, false, 0.1), m, s * 0.19, 0.12, -0.05);
  } else for (const s of [-1, 1]) mesh(head, bx(0.05, 0.14, 0.14, hair, false, 0.1), m, s * 0.19, 0.28, 0);
  const eyeC = o.eyes !== undefined ? hex(o.eyes) : hex(0x1a1a22);
  for (const s of [-1, 1]) mesh(head, bx(0.06, 0.06, 0.03, eyeC, false, 0), o.eyes !== undefined ? em : m, s * 0.08, 0.22, 0.175);
  if (o.beard) mesh(head, bx(0.3, 0.16, 0.1, hair, false, 0.1), m, 0, 0.05, 0.13);
  if (o.hat !== undefined) {
    mesh(head, bx(0.58, 0.05, 0.58, hex(o.hat), false, 0.05), m, 0, 0.4, 0);
    mesh(head, bx(0.32, 0.18, 0.32, hex(o.hat), false, 0.05), m, 0, 0.49, 0);
  }
  if (o.ears) {
    for (const s of [-1, 1]) {
      const e = mesh(head, bx(0.4, 0.07, 0.15, skin, false, 0.04), m, s * 0.33, 0.27, -0.02);
      e.rotation.z = s * 0.35;
    }
    mesh(head, bx(0.1, 0.1, 0.1, skin, false, 0.04), m, 0, 0.17, 0.2); // nose
  }
  // cape
  if (o.cape !== undefined) {
    const cape = grp(torso, 0, 0.66, -0.16);
    mesh(cape, bx(0.5 * bulk, 0.95, 0.05, hex(o.cape), true, 0.08), m, 0, 0, 0);
    parts.cape = cape;
  }
  // weapon (in right hand)
  const hand = parts.armR;
  if (o.weapon && o.weapon !== "none") {
    const w = grp(hand, 0, -0.72, 0.06);
    w.rotation.x = 0.9;
    if (o.weapon === "club") {
      mesh(w, bx(0.1, 0.9, 0.1, hex(0x6a4a2a), false, 0.1), m, 0, 0.4, 0);
      mesh(w, bx(0.22, 0.34, 0.22, hex(0x5a3a1c), false, 0.1), m, 0, 0.86, 0);
    } else {
      const bc = o.weapon === "rusty" ? hex(0x9a8870) : hex(0xdde6f0);
      mesh(w, bx(0.07, 1.0, 0.025, bc, false, 0.03), m, 0, 0.62, 0);
      mesh(w, bx(0.3, 0.06, 0.07, hex(0xc8a040), false, 0.03), m, 0, 0.12, 0);
      mesh(w, bx(0.07, 0.22, 0.07, hex(0x4a2a18), false, 0.03), m, 0, 0, 0);
      if (o.weapon === "sword") mesh(w, bx(0.025, 0.9, 0.03, hex(0x9ae8ff), false, 0), em, 0, 0.64, 0.0);
    }
    parts.weapon = w;
  }
  root.scale.setScalar(o.scale ?? 1);
  return { root, body, parts, mats, height: 1.9 * (o.scale ?? 1), extra };
}

export function buildPlayerRig(): Rig {
  const rig = buildHumanoid({ skin: 0xf0c8a0, hair: 0x6a3a22, shirt: 0x2a8a8a, pants: 0x4a3a2c, boots: 0x3a2412, cape: 0xc83a3a, weapon: "sword" });
  const m = rig.mats[0];
  // scarf + backpack
  mesh(rig.parts.torso, bx(0.36, 0.12, 0.34, hex(0xe8d8a0), false, 0.04), m, 0, 0.68, 0.0);
  mesh(rig.parts.torso, bx(0.34, 0.42, 0.18, hex(0x8a5a30), false, 0.06), m, 0, 0.4, -0.24);
  // glider (kite) over the back
  const gm = psxMaterial({ unlit: true, side: THREE.DoubleSide, affine: 0.3 });
  rig.mats.push(gm);
  const gl = new THREE.Group();
  const g = new THREE.BufferGeometry();
  const P = [
    [0, 0, 1.5],
    [-2.0, 0, -0.9],
    [0, 0.25, -0.5],
    [2.0, 0, -0.9],
  ];
  const pos: number[] = [],
    col: number[] = [],
    uv: number[] = [],
    nor: number[] = [];
  const tri = (a: number, b: number, c: number, col1: RGB) => {
    for (const k of [a, b, c]) {
      pos.push(P[k][0], P[k][1], P[k][2]);
      col.push(col1[0], col1[1], col1[2]);
      uv.push(P[k][0] * 0.3, P[k][2] * 0.3);
      nor.push(0, 1, 0);
    }
  };
  tri(0, 1, 2, hex(0xe8f4ff));
  tri(0, 2, 3, hex(0xc83a3a));
  tri(2, 1, 3, hex(0x2a8a8a));
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  gl.add(new THREE.Mesh(g, gm));
  gl.position.set(0, 2.35, 0.0);
  gl.visible = false;
  rig.parts.torso.add(gl);
  rig.extra.glider = gl;
  // sword trail
  const tm = psxMaterial({ unlit: true, additive: true, side: THREE.DoubleSide, opacity: 0.8, depthWrite: false });
  rig.mats.push(tm);
  const tg = new THREE.BufferGeometry();
  const tp: number[] = [],
    tc: number[] = [],
    tu: number[] = [],
    tn: number[] = [],
    ti: number[] = [];
  const N = 12;
  for (let i = 0; i <= N; i++) {
    const a = -1.2 + (i / N) * 2.4;
    for (const rr of [0.7, 2.5]) {
      tp.push(Math.sin(a) * rr, 0, Math.cos(a) * rr);
      const k = (i / N) * (rr > 1 ? 0.9 : 0.2);
      tc.push(0.6 + k * 0.4, 0.9 + k * 0.1, 1);
      tu.push(0, 0);
      tn.push(0, 1, 0);
    }
    if (i < N) ti.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  tg.setAttribute("position", new THREE.Float32BufferAttribute(tp, 3));
  tg.setAttribute("color", new THREE.Float32BufferAttribute(tc, 3));
  tg.setAttribute("uv", new THREE.Float32BufferAttribute(tu, 2));
  tg.setAttribute("normal", new THREE.Float32BufferAttribute(tn, 3));
  tg.setIndex(ti);
  const trail = new THREE.Mesh(tg, tm);
  trail.visible = false;
  trail.position.set(0, 1.15, 0);
  rig.root.add(trail);
  rig.extra.trail = trail;
  return rig;
}

export function buildNPCRig(look: { skin: number; hair: number; shirt: number; pants: number; hat?: number; beard?: boolean; cape?: number; scale?: number; female?: boolean }): Rig {
  return buildHumanoid({ ...look, weapon: "none" });
}

// ---------------------------------------------------------------- creatures
export function buildSlime(c0: number, c1: number, scale = 1): Rig {
  const root = new THREE.Group();
  const body = grp(root);
  const m = actorMat(0.88, 0.5);
  const em = emitMat();
  const g = blobGeo(0.85, hex(c0), rnd, 1, 0.78, 0.12, 0.3);
  const b = mesh(body, g, m, 0, 0.5, 0);
  void b;
  const core = blobGeo(0.35, hex(c1), rnd, 0, 0.9, 0.2, 0);
  mesh(body, core, m, 0, 0.45, 0);
  for (const s of [-1, 1]) {
    mesh(body, bx(0.2, 0.22, 0.06, hex(0xffffff), false, 0), em, s * 0.28, 0.75, 0.68);
    mesh(body, bx(0.09, 0.14, 0.07, hex(0x101018), false, 0), em, s * 0.28, 0.74, 0.7);
  }
  root.scale.setScalar(scale);
  return { root, body, parts: {}, mats: [m, em], height: 1.1 * scale, extra: {} };
}

export function buildWolf(c0: number, c1: number): Rig {
  const root = new THREE.Group();
  const body = grp(root);
  const m = actorMat();
  const em = emitMat();
  const fur = hex(c0),
    dark = hex(c1);
  mesh(body, bx(0.62, 0.58, 1.25, fur), m, 0, 0.78, 0);
  mesh(body, bx(0.5, 0.3, 0.5, dark), m, 0, 1.02, 0.3);
  const head = grp(body, 0, 0.98, 0.78);
  mesh(head, bx(0.42, 0.4, 0.42, fur), m, 0, 0.0, 0.05);
  mesh(head, bx(0.24, 0.2, 0.32, dark), m, 0, -0.06, 0.34);
  for (const s of [-1, 1]) {
    mesh(head, bx(0.1, 0.2, 0.08, dark), m, s * 0.15, 0.28, 0);
    mesh(head, bx(0.07, 0.06, 0.04, hex(0xffd040), false, 0), em, s * 0.11, 0.06, 0.27);
  }
  const parts: Record<string, THREE.Group> = { head };
  const legs: [string, number, number][] = [["legFL", -0.2, 0.45], ["legFR", 0.2, 0.45], ["legBL", -0.2, -0.45], ["legBR", 0.2, -0.45]];
  for (const [n, x, z] of legs) {
    const l = grp(body, x, 0.62, z);
    mesh(l, bx(0.16, 0.62, 0.18, dark, true), m, 0, 0, 0);
    parts[n] = l;
  }
  const tail = grp(body, 0, 1.0, -0.62);
  mesh(tail, bx(0.14, 0.14, 0.6, fur, false), m, 0, 0, -0.28);
  tail.rotation.x = -0.4;
  parts.tail = tail;
  return { root, body, parts, mats: [m, em], height: 1.3, extra: {} };
}

export function buildBat(c0: number, c1: number): Rig {
  const root = new THREE.Group();
  const body = grp(root);
  const m = actorMat(1, 0.5);
  const em = emitMat();
  mesh(body, blobGeo(0.38, hex(c0), rnd, 1, 1.0, 0.1, 0.2), m, 0, 0, 0);
  for (const s of [-1, 1]) {
    mesh(body, bx(0.08, 0.2, 0.06, hex(c1)), m, s * 0.17, 0.35, 0.05);
    mesh(body, bx(0.06, 0.05, 0.03, hex(0xff4040), false, 0), em, s * 0.1, 0.06, 0.32);
    const w = grp(body, s * 0.3, 0.1, 0);
    mesh(w, bx(0.9, 0.04, 0.5, hex(c1), false, 0.1), m, s * 0.45, 0, 0);
    mesh(w, bx(0.5, 0.04, 0.4, hex(c0), false, 0.1), m, s * 1.1, 0, 0.0);
    root.userData[s < 0 ? "wl" : "wr"] = w;
  }
  const parts: Record<string, THREE.Group> = { wl: root.userData.wl, wr: root.userData.wr };
  return { root, body, parts, mats: [m, em], height: 0.8, extra: {} };
}

export function buildGolem(colors: number[], scale: number, boss = false): Rig {
  const root = new THREE.Group();
  const body = grp(root);
  const m = actorMat(1, 0.55);
  const em = emitMat();
  const rock = hex(colors[0]),
    dark = hex(colors[1]),
    glow = hex(colors[2]);
  const legs: Record<string, THREE.Group> = {};
  for (const s of [-1, 1]) {
    const leg = grp(body, s * 0.38, 0.9, 0);
    mesh(leg, bx(0.52, 0.9, 0.55, dark, true), m, 0, 0, 0);
    mesh(leg, bx(0.6, 0.22, 0.7, rock, true), m, 0, -0.78, 0.04);
    legs[s < 0 ? "legL" : "legR"] = leg;
  }
  const torso = grp(body, 0, 0.9, 0);
  mesh(torso, bx(1.15, 0.9, 0.8, rock, false, 0.12), m, 0, 0.55, 0);
  mesh(torso, bx(1.35, 0.5, 0.9, dark, false, 0.12), m, 0, 1.1, 0);
  mesh(torso, bx(0.55, 0.45, 0.06, glow, false, 0), em, 0, 0.6, 0.42);
  mesh(torso, bx(0.9, 0.12, 0.06, glow, false, 0), em, 0, 0.95, 0.42);
  // moss/ crystals on back
  const spikeCol = boss ? hex(0xd070ff) : mixc(glow, rock, 0.5);
  for (let i = 0; i < (boss ? 7 : 3); i++) {
    const g = coneGeo(0.18 + rnd() * 0.12, 0.9 + rnd() * 0.8, 5, spikeCol, 0.2, rnd);
    g.rotateX(-0.5 - rnd() * 0.3);
    g.rotateY((rnd() - 0.5) * 1.4);
    mesh(torso, g, boss ? em : m, (rnd() - 0.5) * 1.0, 0.9 + rnd() * 0.6, -0.4);
  }
  const head = grp(torso, 0, 1.38, 0.05);
  mesh(head, bx(0.5, 0.45, 0.5, rock, false, 0.1), m, 0, 0.2, 0);
  mesh(head, bx(0.58, 0.12, 0.5, dark, false, 0.1), m, 0, 0.45, 0);
  for (const s of [-1, 1]) {
    mesh(head, bx(0.13, 0.08, 0.06, glow, false, 0), em, s * 0.14, 0.24, 0.26);
    if (boss) {
      const horn = coneGeo(0.1, 0.8, 5, hex(0xd070ff), 0.1, rnd);
      horn.rotateZ(s * -0.5);
      mesh(head, horn, em, s * 0.24, 0.45, 0);
    }
  }
  const arms: Record<string, THREE.Group> = {};
  for (const s of [-1, 1]) {
    const arm = grp(torso, s * 0.85, 1.2, 0);
    mesh(arm, bx(0.5, 1.0, 0.5, rock, true, 0.12), m, 0, 0, 0);
    mesh(arm, bx(0.55, 0.8, 0.55, dark, true, 0.12), m, 0, -0.95, 0);
    mesh(arm, bx(0.72, 0.6, 0.72, rock, true, 0.12), m, 0, -1.7, 0);
    mesh(arm, bx(0.3, 0.1, 0.06, glow, false, 0), em, 0, -1.2, 0.3);
    arms[s < 0 ? "armL" : "armR"] = arm;
  }
  root.scale.setScalar(scale * 0.62);
  return { root, body, parts: { torso, head, ...arms, ...legs }, mats: [m, em], height: 3.4 * scale * 0.62, extra: {} };
}

// small helper meshes used by the game (pickups, chests, beacon flame, etc.)
export function buildChest(): THREE.Group {
  const g = new THREE.Group();
  const m = actorMat(1, 0.3);
  const em = emitMat();
  mesh(g, bx(1.3, 0.8, 0.85, hex(0x8a5a2a), false, 0.08), m, 0, 0.4, 0);
  mesh(g, bx(1.34, 0.1, 0.9, hex(0xc8a040), false, 0.05), m, 0, 0.82, 0);
  mesh(g, bx(0.12, 0.85, 0.9, hex(0xc8a040), false, 0.05), m, 0.45, 0.42, 0);
  mesh(g, bx(0.12, 0.85, 0.9, hex(0xc8a040), false, 0.05), m, -0.45, 0.42, 0);
  const lid = grp(g, 0, 0.8, -0.42);
  mesh(lid, bx(1.3, 0.38, 0.85, hex(0x9a6a34), false, 0.08), m, 0, 0.19, 0.42);
  mesh(lid, bx(0.16, 0.2, 0.06, hex(0xffe08a), false, 0), em, 0, 0.1, 0.87);
  g.userData.lid = lid;
  g.userData.mats = [m, em];
  return g;
}

export function buildCrystal(color: number, scale = 1, spin = true): THREE.Group {
  const g = new THREE.Group();
  const em = emitMat();
  const top = coneGeo(0.35 * scale, 0.9 * scale, 5, hex(color), 0.05, rnd);
  const bot = coneGeo(0.35 * scale, 0.5 * scale, 5, mulc(hex(color), 0.7), 0.05, rnd);
  bot.rotateX(Math.PI);
  bot.translate(0, 0.5 * scale, 0);
  mesh(g, top, em, 0, 0.5 * scale, 0);
  mesh(g, bot, em, 0, 0.5 * scale, 0);
  g.userData.spin = spin;
  g.userData.mats = [em];
  return g;
}

export function buildFlame(color: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const em = psxMaterial({ unlit: true, additive: true, opacity: 0.9, depthWrite: false });
  const c = hex(color);
  for (let i = 0; i < 3; i++) {
    const cone = coneGeo((0.9 - i * 0.2) * scale, (2.6 - i * 0.5) * scale, 5, mixc(c, [1, 1, 0.8], i * 0.3), 0, rnd);
    mesh(g, cone, em, 0, 0, 0).rotation.y = i;
  }
  g.userData.mats = [em];
  return g;
}

export function buildBeam(color: number, h = 400, r = 3): THREE.Mesh {
  const g = cylGeo(r * 0.5, r, h, 6, hex(color), 0, rnd);
  const m = psxMaterial({ unlit: true, additive: true, opacity: 0.45, depthWrite: false, fogMul: 0.6, side: THREE.DoubleSide });
  const me = new THREE.Mesh(g, m);
  return me;
}

export function buildHeart(): THREE.Group {
  const g = new THREE.Group();
  const em = emitMat();
  const top = coneGeo(1.6, 4.0, 6, hex(0xc08aff), 0.1, rnd);
  const bot = coneGeo(1.6, 2.6, 6, hex(0x7a4ad0), 0.1, rnd);
  bot.rotateX(Math.PI);
  bot.translate(0, 2.6, 0);
  mesh(g, top, em, 0, 2.6, 0);
  mesh(g, bot, em, 0, 2.6, 0);
  g.userData.mats = [em];
  g.userData.em = em;
  return g;
}

export { mat4 };
