import * as THREE from "three";
import { SU, SKY } from "./psx";
import { clamp, smoothstep, lerp } from "./noise";

type C3 = [number, number, number];
const mixC = (a: C3, b: C3, t: number): C3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const DAY = {
  top: [0.22, 0.48, 0.92] as C3,
  hor: [0.76, 0.89, 0.99] as C3,
  below: [0.64, 0.76, 0.92] as C3,
  sun: [1.0, 0.95, 0.82] as C3,
  amb: [0.5, 0.58, 0.72] as C3,
  gnd: [0.3, 0.28, 0.24] as C3,
};
const TWI = {
  top: [0.3, 0.3, 0.64] as C3,
  hor: [1.0, 0.62, 0.4] as C3,
  below: [0.72, 0.5, 0.58] as C3,
  sun: [1.0, 0.55, 0.3] as C3,
  amb: [0.54, 0.42, 0.54] as C3,
  gnd: [0.28, 0.2, 0.2] as C3,
};
const NIGHT = {
  top: [0.01, 0.02, 0.09] as C3,
  hor: [0.07, 0.09, 0.22] as C3,
  below: [0.05, 0.07, 0.17] as C3,
  sun: [0.17, 0.23, 0.44] as C3,
  amb: [0.17, 0.2, 0.34] as C3,
  gnd: [0.07, 0.07, 0.12] as C3,
};

const tmp = new THREE.Vector3();

export interface EnvState {
  day: number;
  elev: number;
  fogFar: number;
}
export const envState: EnvState = { day: 1, elev: 1, fogFar: 760 };

/** Updates all shared uniforms for the given hour (0-24). */
export function applyEnv(hour: number, mistBoost = 0) {
  const ang = ((hour - 6) / 12) * Math.PI;
  const elev = Math.sin(ang);
  const day = smoothstep(-0.06, 0.3, elev);
  const tw = (1 - smoothstep(0.0, 0.4, Math.abs(elev + 0.03))) * 0.95;
  const pick = (k: keyof typeof DAY) => {
    let c = mixC(NIGHT[k], DAY[k], day);
    c = mixC(c, TWI[k], tw);
    return c;
  };
  const top = pick("top"),
    hor = pick("hor"),
    below = pick("below"),
    sun = pick("sun"),
    amb = pick("amb"),
    gnd = pick("gnd");
  SKY.uTop.value.setRGB(...top);
  SKY.uHor.value.setRGB(...hor);
  SKY.uBelow.value.setRGB(...below);
  SKY.uNight.value = 1 - smoothstep(-0.12, 0.1, elev);
  tmp.set(Math.cos(ang) * 0.85, Math.sin(ang), 0.45).normalize();
  SKY.uSunDir.value.copy(tmp);
  SKY.uSunCol.value.setRGB(day > 0.05 ? 1.0 : 0.5, day > 0.05 ? 0.9 : 0.6, day > 0.05 ? 0.7 : 0.8);
  if (elev > -0.04) {
    SU.uSunDir.value.set(tmp.x, Math.max(tmp.y, 0.12), tmp.z).normalize();
  } else {
    SU.uSunDir.value.set(-tmp.x, -tmp.y, -tmp.z).normalize();
  }
  SU.uSunCol.value.setRGB(...sun);
  SU.uAmbCol.value.setRGB(...amb);
  SU.uGndCol.value.setRGB(...gnd);
  SU.uFogColor.value.setRGB(hor[0] * 0.97, hor[1] * 0.97, hor[2] * 0.99);
  const far = lerp(430, 800, day) * (1 - 0.18 * tw) * (1 - mistBoost * 0.3);
  SU.uFogFar.value = far;
  SU.uFogNear.value = 70;
  SU.uHaze.value = 1;
  envState.day = day;
  envState.elev = elev;
  envState.fogFar = far;
  return { day, tw, elev };
}

export function applyCaveEnv() {
  SU.uSunCol.value.setRGB(0.0, 0.0, 0.0);
  SU.uAmbCol.value.setRGB(0.62, 0.62, 0.78);
  SU.uGndCol.value.setRGB(0.34, 0.32, 0.44);
  SU.uFogColor.value.setRGB(0.03, 0.035, 0.08);
  SU.uFogNear.value = 5;
  SU.uFogFar.value = 150;
  SU.uHaze.value = 0;
  envState.fogFar = 150;
}

export function applyTitleEnv(hour: number) {
  const r = applyEnv(hour);
  SU.uFogFar.value = 1600;
  SU.uFogNear.value = 260;
  envState.fogFar = 1600;
  return r;
}

export const clampHour = (h: number) => ((h % 24) + 24) % 24;
export { clamp };
