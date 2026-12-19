import * as THREE from "three";

// Raw colour values everywhere (we author in "display" space like a PS1 would)
THREE.ColorManagement.enabled = false;

/** Uniforms shared by every material so the day/night cycle can drive them in one place */
export const SU = {
  uTime: { value: 0 },
  uFogColor: { value: new THREE.Color(0.6, 0.75, 0.9) },
  uFogNear: { value: 80 },
  uFogFar: { value: 650 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
  uSunCol: { value: new THREE.Color(1, 0.95, 0.8) },
  uAmbCol: { value: new THREE.Color(0.5, 0.6, 0.7) },
  uGndCol: { value: new THREE.Color(0.3, 0.3, 0.25) },
  uRes: { value: new THREE.Vector2(480, 270) },
  uLightPos: { value: new THREE.Vector3() },
  uLightCol: { value: new THREE.Color(1, 0.7, 0.4) },
  uLightRad: { value: 0 },
  uHaze: { value: 1 },
  uPointScale: { value: 300 },
};

const BAYER = /* glsl */ `
float bayer4(vec2 p){
  vec2 q = mod(floor(p), 4.0);
  float m[16] = float[16](0.,8.,2.,10., 12.,4.,14.,6., 3.,11.,1.,9., 15.,7.,13.,5.);
  int i = int(q.y) * 4 + int(q.x);
  return m[i] / 16.0;
}
vec3 psxQuant(vec3 c, vec2 frag){
  float d = bayer4(frag) - 0.5;
  return floor(clamp(c, 0.0, 1.0) * 31.0 + d + 0.5) / 31.0;
}
`;

const VERT = /* glsl */ `
uniform vec2 uRes;
uniform float uTime;
uniform float uSway;
uniform float uUnlit;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
uniform vec3 uGndCol;
attribute float rock;
varying vec3 vColor;
varying vec3 vLight;
varying vec2 vUv;
varying vec2 vUvA;
varying float vW;
varying vec3 vWorld;
varying float vRock;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  if (uSway > 0.0) {
    wp.x += sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.23) * uv.y * uSway;
    wp.z += cos(uTime * 1.3 + wp.z * 0.3 + wp.x * 0.1) * uv.y * uSway * 0.6;
  }
  vWorld = wp.xyz;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 hemi = mix(uGndCol, uAmbCol, n.y * 0.5 + 0.5);
  vLight = uUnlit > 0.5 ? vec3(1.0) : (hemi + uSunCol * ndl);
  vColor = color;
  vRock = rock;
  vec4 clip = projectionMatrix * viewMatrix * wp;
  if (clip.w > 0.05) {
    vec2 grid = uRes * 0.5;
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
  vUv = uv;
  vUvA = uv * clip.w;
  vW = clip.w;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uMap2;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uHaze;
uniform float uAffine;
uniform float uAlphaTest;
uniform float uOpacity;
uniform float uUvScale;
uniform float uFogMul;
uniform float uEmit;
uniform vec3 uFlash;
uniform vec3 uLightPos;
uniform vec3 uLightCol;
uniform float uLightRad;
varying vec3 vColor;
varying vec3 vLight;
varying vec2 vUv;
varying vec2 vUvA;
varying float vW;
varying vec3 vWorld;
varying float vRock;
${BAYER}
void main(){
  vec2 uv = mix(vUv, vUvA / max(vW, 0.001), uAffine) * uUvScale;
  vec4 t = texture2D(uMap, uv);
  if (vRock > 0.001) {
    vec4 t2 = texture2D(uMap2, uv * 0.7);
    t = mix(t, t2, vRock);
  }
  if (t.a < uAlphaTest) discard;
  vec3 light = vLight;
  if (uLightRad > 0.0) {
    float d = distance(vWorld, uLightPos);
    float a = clamp(1.0 - d / uLightRad, 0.0, 1.0);
    light += uLightCol * a * a * 0.95;
  }
  vec3 col = t.rgb * vColor * light * 1.12 + uEmit * t.rgb * vColor;
  col += uFlash;
  float dist = distance(vWorld, cameraPosition);
  float fog = clamp((dist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  float haze = smoothstep(-10.0, -230.0, vWorld.y) * 0.75 * uHaze;
  fog = max(fog, haze);
  fog = fog * uFogMul;
  col = mix(col, uFogColor, fog);
  col = psxQuant(col, gl_FragCoord.xy);
  gl_FragColor = vec4(col, uOpacity * t.a);
}
`;

export interface PSXOpts {
  map?: THREE.Texture;
  map2?: THREE.Texture;
  affine?: number;
  unlit?: boolean;
  alphaTest?: number;
  opacity?: number;
  transparent?: boolean;
  additive?: boolean;
  side?: THREE.Side;
  sway?: number;
  uvScale?: number;
  fogMul?: number;
  emit?: number;
  depthWrite?: boolean;
}

let whiteTex: THREE.Texture | null = null;
export function getWhite() {
  if (!whiteTex) {
    whiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    whiteTex.needsUpdate = true;
  }
  return whiteTex;
}

export function psxMaterial(o: PSXOpts = {}) {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    vertexColors: true,
    side: o.side ?? THREE.FrontSide,
    transparent: !!(o.transparent || o.additive || (o.opacity !== undefined && o.opacity < 1)),
    depthWrite: o.depthWrite ?? !(o.transparent || o.additive),
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: SU.uTime,
      uFogColor: SU.uFogColor,
      uFogNear: SU.uFogNear,
      uFogFar: SU.uFogFar,
      uSunDir: SU.uSunDir,
      uSunCol: SU.uSunCol,
      uAmbCol: SU.uAmbCol,
      uGndCol: SU.uGndCol,
      uRes: SU.uRes,
      uLightPos: SU.uLightPos,
      uLightCol: SU.uLightCol,
      uLightRad: SU.uLightRad,
      uHaze: SU.uHaze,
      uMap: { value: o.map ?? getWhite() },
      uMap2: { value: o.map2 ?? o.map ?? getWhite() },
      uAffine: { value: o.affine ?? 0 },
      uAlphaTest: { value: o.alphaTest ?? 0 },
      uOpacity: { value: o.opacity ?? 1 },
      uUvScale: { value: o.uvScale ?? 1 },
      uFogMul: { value: o.fogMul ?? 1 },
      uEmit: { value: o.emit ?? 0 },
      uSway: { value: o.sway ?? 0 },
      uUnlit: { value: o.unlit ? 1 : 0 },
      uFlash: { value: new THREE.Color(0, 0, 0) },
    },
  });
  return m;
}

// ---------------------------------------------------------------- water
const WATER_VERT = /* glsl */ `
uniform vec2 uRes;
uniform float uTime;
uniform float uWave;
attribute float foam;
varying vec3 vColor;
varying vec2 vUv;
varying float vFoam;
varying vec3 vWorld;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += sin(uTime * 1.4 + wp.x * 0.21 + wp.z * 0.17) * uWave * (1.0 - foam);
  vWorld = wp.xyz;
  vColor = color;
  vFoam = foam;
  vUv = uv;
  vec4 clip = projectionMatrix * viewMatrix * wp;
  if (clip.w > 0.05) {
    vec2 grid = uRes * 0.5;
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
}
`;
const WATER_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uTime;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uHaze;
uniform float uOpacity;
uniform float uScroll;
uniform vec3 uSunCol;
uniform vec3 uAmbCol;
varying vec3 vColor;
varying vec2 vUv;
varying float vFoam;
varying vec3 vWorld;
${BAYER}
void main(){
  float sp = uScroll * (1.0 + vFoam * 3.5);
  vec2 uv = vUv + vec2(uTime * 0.02, -uTime * 0.05 * sp);
  vec4 t = texture2D(uMap, uv);
  vec4 t2 = texture2D(uMap, uv * 1.7 + vec2(0.3, uTime * 0.03 * sp));
  float caust = (t.r + t2.r) * 0.5;
  vec3 col = vColor * (0.65 + caust * 0.6) * (0.55 + 0.6 * (uAmbCol.r + uAmbCol.g + uAmbCol.b) / 3.0 + 0.25 * uSunCol.r);
  float spark = step(0.9, caust) * 0.5;
  col += spark * uSunCol;
  col = mix(col, vec3(1.0), vFoam * smoothstep(0.35, 0.75, t.g + vFoam * 0.35) * 0.9);
  float dist = distance(vWorld, cameraPosition);
  float fog = clamp((dist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  fog = max(fog, smoothstep(-10.0, -230.0, vWorld.y) * 0.75 * uHaze);
  col = mix(col, uFogColor, fog);
  col = psxQuant(col, gl_FragCoord.xy);
  gl_FragColor = vec4(col, mix(uOpacity, 0.95, vFoam));
}
`;

export function waterMaterial(map: THREE.Texture, opacity = 0.78, wave = 0.12, scroll = 1) {
  return new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: SU.uTime,
      uRes: SU.uRes,
      uFogColor: SU.uFogColor,
      uFogNear: SU.uFogNear,
      uFogFar: SU.uFogFar,
      uHaze: SU.uHaze,
      uSunCol: SU.uSunCol,
      uAmbCol: SU.uAmbCol,
      uMap: { value: map },
      uOpacity: { value: opacity },
      uWave: { value: wave },
      uScroll: { value: scroll },
    },
  });
}

// ---------------------------------------------------------------- sky
export const SKY = {
  uTop: { value: new THREE.Color(0.2, 0.45, 0.85) },
  uHor: { value: new THREE.Color(0.7, 0.85, 0.95) },
  uBelow: { value: new THREE.Color(0.55, 0.65, 0.8) },
  uNight: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
  uSunCol: { value: new THREE.Color(1, 0.95, 0.8) },
};

export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uTop: SKY.uTop,
      uHor: SKY.uHor,
      uBelow: SKY.uBelow,
      uNight: SKY.uNight,
      uSunDir: SKY.uSunDir,
      uSunCol: SKY.uSunCol,
      uTime: SU.uTime,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uBelow; uniform float uNight;
      uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uTime;
      varying vec3 vDir;
      ${BAYER}
      float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.5));
        col = mix(col, uBelow, smoothstep(0.0, -0.35, h));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunCol * (smoothstep(0.9975, 0.9985, sd) * 2.0 + pow(sd, 12.0) * 0.28 + pow(sd, 3.0) * 0.08);
        float md = max(dot(d, -normalize(uSunDir)), 0.0);
        col = mix(col, vec3(0.85, 0.9, 1.0), smoothstep(0.9988, 0.9992, md) * uNight);
        vec3 c = floor(d * 110.0);
        float r = h3(c);
        float star = step(0.9965, r) * smoothstep(0.0, 0.2, h) * uNight;
        star *= 0.6 + 0.4 * sin(uTime * 3.0 + r * 80.0);
        col += vec3(star);
        col = psxQuant(col, gl_FragCoord.xy);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// ---------------------------------------------------------------- particles (square / round pixels)
export function particleMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uRes: SU.uRes,
      uFogColor: SU.uFogColor,
      uFogNear: SU.uFogNear,
      uFogFar: SU.uFogFar,
      uPointScale: SU.uPointScale,
    },
    vertexShader: /* glsl */ `
      uniform vec2 uRes; uniform float uPointScale;
      attribute vec4 aCol; attribute float aSize; attribute float aShape;
      varying vec4 vCol; varying float vShape; varying float vFog;
      uniform float uFogNear; uniform float uFogFar;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec4 clip = projectionMatrix * mv;
        gl_Position = clip;
        float dist = max(-mv.z, 0.1);
        gl_PointSize = clamp(aSize * uPointScale / dist, 1.0, 96.0);
        vCol = aCol; vShape = aShape;
        vFog = clamp((dist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor;
      varying vec4 vCol; varying float vShape; varying float vFog;
      ${BAYER}
      void main(){
        vec2 pc = gl_PointCoord - 0.5;
        float r = length(pc);
        if (vShape > 0.5 && r > 0.5) discard;
        float a = vCol.a;
        if (vShape > 1.5) a *= 1.0 - r * 2.0;
        if (a < bayer4(gl_FragCoord.xy) * 0.9) discard;
        vec3 col = mix(vCol.rgb, uFogColor, vFog * 0.8);
        col = psxQuant(col, gl_FragCoord.xy);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

export { BAYER };
