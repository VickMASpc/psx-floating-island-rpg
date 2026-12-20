import * as THREE from "three";
import { World, WORLD, LOCS, ISLETS, buildWorld } from "./world";
import { getTextures, TexSet } from "./textures";
import { psxMaterial, skyMaterial, SU } from "./psx";
import { buildTerrain, buildWater, buildUnderside, buildIslets, buildCloudSea, buildSkyClouds, TerrainChunk, WaterfallInfo } from "./terrainMesh";
import { buildProps, PropsResult, Batch } from "./props";
import { Cave } from "./cave";
import { Particles } from "./particles";
import { AudioEngine, Mood } from "./audio";
import { applyEnv, applyCaveEnv, applyTitleEnv, clampHour, envState } from "./env";
import { clamp, lerp, mulberry32, smoothstep, TAU } from "./noise";
import { Enemy, NPC, GameAPI, Zone } from "./actors";
import { ENEMIES, ITEMS, QUESTS, NPCS, WORLD_SPAWNS, talk, Ctx, DialogueNode, ShopEntry, QState, BLESSINGS, BLESSING_BY_GUARDIAN, GUARDIAN_OF_SHRINE } from "./content";
import { buildPlayerRig, buildChest, buildCrystal, buildFlame, buildBeam, buildHeart, setFlash, Rig } from "./models";
import { store, Screen, ItemView, QuestView, DialogueView, Settings } from "./store";
import { renderWorldMap, renderCaveMap } from "./mapgen";
import { hex } from "./geo";

const HOURS_PER_SEC = 24 / (15 * 60);
const SAVE_KEY = "aeloria_save_v1";
const angDiff = (a: number, b: number) => {
  let d = b - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
};
const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

interface Interactable {
  id: string;
  kind: string;
  x: number;
  y: number;
  z: number;
  r: number;
  zone: Zone;
  prompt: () => string | null;
  use: () => void;
  auto?: boolean;
  obj?: THREE.Object3D;
  update?: (dt: number, t: number) => void;
  done?: boolean;
}
interface Pickup {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  amount: number;
  t: number;
  zone: Zone;
}
interface Projectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dmg: number;
  life: number;
  radius: number;
  grav: number;
  color: number;
  zone: Zone;
}
interface Shockwave {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  r: number;
  speed: number;
  maxR: number;
  dmg: number;
  thick: number;
  hit: boolean;
  zone: Zone;
}
interface Telegraph {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  r: number;
  t: number;
  delay: number;
  dmg: number;
  zone: Zone;
}
interface QState2 {
  status: "active" | "ready" | "done";
  kills: number;
  count: number;
}

function flatGeo(geo: THREE.BufferGeometry, color: [number, number, number]) {
  geo.rotateX(-Math.PI / 2);
  const n = geo.getAttribute("position").count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = color[0];
    c[i * 3 + 1] = color[1];
    c[i * 3 + 2] = color[2];
  }
  geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return geo;
}

export class Game implements GameAPI {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  scene = new THREE.Scene();
  caveScene = new THREE.Scene();
  particles: Particles;
  audio = new AudioEngine();
  tex!: TexSet;
  world!: World;
  cave = new Cave();
  props!: PropsResult;
  chunks: TerrainChunk[] = [];
  batches: Batch[] = [];
  falls: WaterfallInfo[] = [];
  sky!: THREE.Mesh;
  cloudSea: { mesh: THREE.Mesh; speed: number; step: number }[] = [];
  mapCanvas: HTMLCanvasElement | null = null;
  caveMap: HTMLCanvasElement | null = null;
  dmgLayer: HTMLDivElement;

  screen: Screen = "loading";
  zone: Zone = "world";
  time = 0;
  hour = 9.5;
  playTime = 0;
  kills = 0;
  enemies: Enemy[] = [];
  npcs: NPC[] = [];
  inter: Interactable[] = [];
  pickups: Pickup[] = [];
  projectiles: Projectile[] = [];
  waves: Shockwave[] = [];
  telegraphs: Telegraph[] = [];
  beacons: Record<string, { flame: THREE.Group; beam: THREE.Mesh; lit: boolean; x: number; y: number; z: number }> = {};
  shrineGuardians: Record<string, Enemy> = {};
  heartObj: THREE.Group | null = null;
  windmill: THREE.Group | null = null;
  lastTarget: Enemy | null = null;
  boss: Enemy | null = null;

  // input
  keys = new Set<string>();
  pressed = new Set<string>();
  mouseDX = 0;
  mouseDY = 0;
  lockFailed = false;
  lockErr = 0;
  wasLocked = false;
  dragging = false;
  dragMoved = false;
  btn = 0;
  camYaw = 0;
  camPitch = 0.35;
  camDist = 7.5;
  camCur = 7.5;
  fovCur = 62;
  shakeAmt = 0;
  hitstop = 0;

  // gameplay state
  inv: Record<string, number> = { potion: 3, sword_trav: 1 };
  flags: Record<string, boolean> = {};
  qs: Record<string, QState2> = {};
  tracked: string | null = null;
  settings: Settings = { ...store.get().settings };
  dlg: { node: DialogueNode; line: number; showChoices: boolean; sel: number; shop?: { speaker: string; stock: ShopEntry[]; sell: boolean; msg: string } } | null = null;
  pl = {
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    yaw: 0,
    hp: 100,
    maxHp: 100,
    stamina: 100,
    maxStamina: 100,
    sp: 0,
    level: 1,
    xp: 0,
    gold: 0,
    stats: { str: 6, vit: 6, agi: 6, spi: 5 } as { str: number; vit: number; agi: number; spi: number },
    statPoints: 0,
    maxSp: 100,
    grounded: true,
    gliding: false,
    swimming: false,
    sprinting: false,
    rolling: 0,
    rollDir: [0, 1] as [number, number],
    attackT: 0,
    attackDur: 0.4,
    combo: 0,
    comboT: 0,
    buffered: false,
    hitDone: false,
    specialT: 0,
    invuln: 0,
    hurtT: 0,
    dead: false,
    deadT: 0,
    weapon: "sword_trav",
    armor: "",
    staminaDelay: 0,
    coyote: 0,
    stepT: 0,
    airT: 0,
    lastSafe: new THREE.Vector3(),
    safeT: 0,
    respawn: { zone: "world" as Zone, x: 0, y: 0, z: 0 },
    waterFlag: false,
    landT: 0,
    jumpHeld: false,
  };
  rig!: Rig;
  hudT = 0;
  areaT = 0;
  lastArea = "";
  bannerId = 0;
  toastId = 0;
  combatT = 0;
  emitAcc = { fall: 0, fire: 0, glow: 0, amb: 0, draft: 0, snow: 0 };
  interactNear: Interactable | null = null;
  hintT = 0;
  hintStage = 0;
  fadeTimer = 0;
  saveT = 0;
  introT = 0;
  raf = 0;
  lastNow = 0;
  disposed = false;
  visT = 0;
  titleAng = 0.6;
  playerShadow!: THREE.Mesh;
  lantern = { on: false };
  moodNow: Mood = "none";
  resizeObs?: ResizeObserver;
  handlers: [EventTarget, string, EventListener, AddEventListenerOptions?][] = [];

  constructor(container: HTMLElement) {
    this.container = container;
    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText = "width:100%;height:100%;display:block;image-rendering:pixelated;image-rendering:crisp-edges;background:#000;outline:none";
    this.canvas.tabIndex = 0;
    container.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: "high-performance", alpha: false });
    this.renderer.setPixelRatio(1);
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 2600);
    this.particles = new Particles(3600);
    this.dmgLayer = document.createElement("div");
    this.dmgLayer.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
    container.appendChild(this.dmgLayer);
    this.scene.add(this.particles.points);
    this.bindEvents();
    this.resize();
  }

  // ------------------------------------------------------------------ GameAPI
  sceneFor(z: Zone) {
    return z === "world" ? this.scene : this.caveScene;
  }
  groundY(x: number, z: number, y: number) {
    return this.groundYZ(this.zone, x, z, y);
  }
  groundYZ(zone: Zone, x: number, z: number, y: number) {
    if (zone === "world") return this.world.groundAt(x, z, y);
    return this.cave.floorAt(x, z);
  }
  waterY(x: number, z: number) {
    if (this.zone === "world") return this.world.waterAt(x, z);
    const c = this.cave;
    if (c.floorAt(x, z) < c.waterLevel - 0.1 && Math.hypot(x - 70, z + 70) < 66) return c.waterLevel;
    return -Infinity;
  }
  collide(p: { x: number; z: number }, r: number) {
    (this.zone === "world" ? this.props.colliders : this.cave.colliders).resolve(p, r);
  }
  shake(a: number) {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  // ------------------------------------------------------------------ init
  async init() {
    const prog = (p: number, m: string) => store.set({ loadP: p, loadMsg: m });
    const tick = () => new Promise((r) => setTimeout(r, 16));
    prog(0.01, "Painting textures...");
    await tick();
    this.tex = getTextures();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 14), skyMaterial());
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    this.scene.add(this.sky);
    this.world = await buildWorld((p, m) => prog(0.02 + p * 0.5, m));
    if (this.disposed) return;
    prog(0.56, "Raising the terrain...");
    await tick();
    const t = buildTerrain(this.world, this.tex);
    this.scene.add(t.group);
    this.chunks = t.chunks;
    prog(0.62, "Carving the floating rock...");
    await tick();
    this.scene.add(buildUnderside(this.world, this.tex));
    this.scene.add(buildIslets(this.world, this.tex));
    const w = buildWater(this.world, this.tex);
    this.scene.add(w.group);
    this.falls = w.falls;
    const cs = buildCloudSea(this.tex);
    this.scene.add(cs.group);
    this.cloudSea = cs.planes;
    this.scene.add(buildSkyClouds(this.tex));
    prog(0.7, "Planting forests and raising villages...");
    await tick();
    const T = this.tex;
    const mats: Record<string, THREE.Material> = {
      prop: psxMaterial({ map: T.grain }),
      brick: psxMaterial({ map: T.brick }),
      plank: psxMaterial({ map: T.plank }),
      roof: psxMaterial({ map: T.roof, side: THREE.DoubleSide }),
      foliage: psxMaterial({ map: T.leaf }),
      rock: psxMaterial({ map: T.rock }),
      grass: psxMaterial({ map: T.tuft, alphaTest: 0.5, side: THREE.DoubleSide, sway: 0.4 }),
      flower: psxMaterial({ map: T.flower, alphaTest: 0.5, side: THREE.DoubleSide, sway: 0.25 }),
      emit: psxMaterial({ map: T.grain, unlit: true }),
    };
    this.props = buildProps(this.world, mats);
    this.scene.add(this.props.group);
    this.batches = this.props.batches;
    this.windmill = this.props.windmill;
    prog(0.82, "Digging the caverns of Hollowdeep...");
    await tick();
    this.cave.build(this.tex);
    this.caveScene.add(this.cave.group);
    this.caveMap = renderCaveMap(this.cave);
    prog(0.9, "Waking the inhabitants...");
    await tick();
    // player
    this.rig = buildPlayerRig();
    this.scene.add(this.rig.root);
    const sh = new THREE.Mesh(flatGeo(new THREE.CircleGeometry(0.55, 10), [0, 0, 0]), psxMaterial({ unlit: true, opacity: 0.4, depthWrite: false }));
    sh.renderOrder = 2;
    this.playerShadow = sh;
    this.scene.add(sh);
    this.spawnWorld();
    prog(0.95, "Drawing the map...");
    this.mapCanvas = await renderWorldMap(this.world);
    // initial placement
    const hv = this.world.locs.find((l) => l.id === "haven")!;
    this.pl.respawn = { zone: "world", x: this.props.markers.shrineHaven.x + 3, y: 0, z: this.props.markers.shrineHaven.z + 3 };
    this.pl.pos.set(this.pl.respawn.x, this.world.heightAt(this.pl.respawn.x, this.pl.respawn.z), this.pl.respawn.z);
    void hv;
    this.recalcStats(true);
    store.set({ hasSave: !!localStorage.getItem(SAVE_KEY) });
    prog(1, "Ready");
    this.hour = 17.3;
    this.setScreen("title");
    this.audio.setMood("none");
    this.raf = requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------------ world population
  addInteract(i: Interactable) {
    this.inter.push(i);
    return i;
  }

  spawnEnemy(kind: string, x: number, z: number, zone: Zone) {
    const e = new Enemy(ENEMIES[kind], x, z, zone, this);
    this.enemies.push(e);
    return e;
  }

  private spot(cx: number, cz: number, r: number, minR = 0, tries = 40) {
    for (let k = 0; k < tries; k++) {
      const a = Math.random() * TAU;
      const d = Math.sqrt(lerp((minR / r) ** 2, 1, Math.random())) * r;
      const x = cx + Math.cos(a) * d,
        z = cz + Math.sin(a) * d;
      const g = this.world.groundAt(x, z, 500);
      if (g === -Infinity) continue;
      if (this.world.waterAt(x, z) > g - 0.3) continue;
      if (this.world.slopeAt(x, z) > 0.7) continue;
      if (this.world.edgeDist(x, z) < 30) continue;
      if (Math.hypot(x + 40, z - 250) < 75) continue;
      return { x, z };
    }
    return null;
  }

  private spawnWorld() {
    const W = this.world;
    const P = this.props;
    const loc = (id: string) => LOCS.find((l) => l.id === id)!;
    const ctx = this.ctx();
    const gnd = (x: number, z: number) => W.heightAt(x, z);

    // NPCs
    for (const def of NPCS) {
      const m = P.markers[def.marker];
      if (!m) continue;
      const x = m.x + (def.dx ?? 0),
        z = m.z + (def.dz ?? 0);
      const p = { x, z };
      P.colliders.resolve(p, 0.8);
      const y = W.groundAt(p.x, p.z, 400);
      const yaw = Math.atan2(40 - p.x - 80, 250 - p.z) * 0 + m.rot + Math.PI;
      const npc = new NPC(def, p.x, y === -Infinity ? m.y : y, p.z, yaw, this.scene);
      this.npcs.push(npc);
      this.addInteract({ id: "npc_" + def.id, kind: "npc", x: p.x, y, z: p.z, r: 3.6, zone: "world", prompt: () => `Talk to ${def.name}`, use: () => talk(def.id, ctx) });
    }

    // chests
    const chestDefs: { id: string; loc: string; dx: number; dz: number; gold: number; items?: [string, number][] }[] = [
      { id: "ch_lake", loc: "lakeside", dx: 13, dz: -13, gold: 60, items: [["potion", 2]] },
      { id: "ch_elder", loc: "elderwood", dx: -9, dz: -7, gold: 90, items: [["hipotion", 1]] },
      { id: "ch_grim", loc: "grimtooth", dx: 5, dz: -4, gold: 90, items: [["chain", 1]] },
      { id: "ch_moss", loc: "mossfang", dx: 4, dz: 4, gold: 70, items: [["elixir", 1]] },
      { id: "ch_stone", loc: "stonemaw", dx: 5, dz: 5, gold: 120, items: [["hipotion", 1]] },
      { id: "ch_aerie", loc: "aerie", dx: 11, dz: -11, gold: 60, items: [["potion", 3]] },
      { id: "ch_drown", loc: "drowned", dx: 0, dz: 9, gold: 100, items: [["hipotion", 2]] },
      { id: "ch_summit", loc: "summit", dx: -7, dz: 7, gold: 150, items: [["elixir", 2]] },
      { id: "ch_mesa", loc: "mesa_crown", dx: 7, dz: -8, gold: 150, items: [["hipotion", 2]] },
      { id: "ch_red", loc: "redrock", dx: 15, dz: 9, gold: 50, items: [["bread", 3]] },
      { id: "ch_haven", loc: "haven", dx: -72, dz: 38, gold: 40, items: [["bread", 3]] },
      { id: "ch_mossfang2", loc: "mossfang", dx: -30, dz: -22, gold: 80, items: [["potion", 2]] },
    ];
    for (const c of chestDefs) {
      const L = loc(c.loc);
      const p = { x: L.x + c.dx, z: L.z + c.dz };
      P.colliders.resolve(p, 1);
      this.makeChest(c.id, p.x, gnd(p.x, p.z), p.z, "world", c.gold, c.items);
    }
    for (const is of ISLETS) {
      const x = is.x - 6,
        z = is.z - 4;
      const y = W.isletTop(is, x, z);
      const items: [string, number][] = is.id === "zephyr" ? [["hipotion", 2]] : is.id === "perch" ? [["elixir", 2]] : [["potion", 2]];
      this.makeChest("ch_" + is.id, x, y, z, "world", 120 + Math.floor(Math.random() * 0), items);
      // sky shard
      const sx = is.x + 7,
        sz = is.z + 3;
      const sy = W.isletTop(is, sx, sz) + 1.6;
      const key = "shard_" + is.id;
      if (!this.flags[key]) {
        const mesh = buildCrystal(0x80f0ff, 1.8);
        mesh.position.set(sx, sy, sz);
        this.scene.add(mesh);
        this.addInteract({
          id: key,
          kind: "shard",
          x: sx,
          y: sy,
          z: sz,
          r: 2.8,
          zone: "world",
          auto: true,
          obj: mesh,
          prompt: () => null,
          use: () => {
            if (this.flags[key]) return;
            this.flags[key] = true;
            this.giveItem("skyshard", 1);
            this.audio.sfx("shard");
            this.particles.burst(sx, sy, sz, 40, 8, 1.3, 0.4, 0.5, 0.95, 1, 0);
            this.scene.remove(mesh);
            this.toast(`Sky Shards: ${this.inv.skyshard ?? 0}/7`, "item");
          },
          update: (dt, t) => {
            mesh.rotation.y += dt * 1.6;
            mesh.position.y = sy + Math.sin(t * 2 + sx) * 0.25;
          },
        });
      }
    }

    // glowcaps
    const R = mulberry32(777);
    let gc = 0;
    for (let tries = 0; tries < 800 && gc < 10; tries++) {
      const x = -520 + R() * 330,
        z = -250 + R() * 560;
      const w = W.weightsAt(x, z);
      if (w[1] < 0.7) continue;
      const g = W.groundAt(x, z, 500);
      if (g === -Infinity || W.waterAt(x, z) > g - 0.3 || W.slopeAt(x, z) > 0.5 || W.edgeDist(x, z) < 40) continue;
      if (LOCS.some((l) => Math.hypot(l.x - x, l.z - z) < l.flat * 1.3)) continue;
      this.makeGlowcap("glowcap_" + gc, x, g, z, "world");
      gc++;
    }
    for (const g of this.cave.glowcaps) this.makeGlowcap(g.id, g.x, this.cave.floorAt(g.x, g.z), g.z, "cave");

    // beacons
    for (const id of ["beacon_summit", "beacon_elderwood", "beacon_mesa"]) {
      const m = P.markers[id];
      const flame = buildFlame(0xa8f0ff, 1.1);
      flame.position.set(m.x, m.y + 0.2, m.z);
      flame.visible = false;
      this.scene.add(flame);
      const beam = buildBeam(0xaaf0ff, 520, 3.2);
      beam.position.set(m.x, m.y + 260, m.z);
      beam.visible = false;
      this.scene.add(beam);
      this.beacons[id] = { flame, beam, lit: !!this.flags[id], x: m.x, y: m.y, z: m.z };
      if (this.flags[id]) this.lightBeacon(id, true);
      this.addInteract({
        id,
        kind: "beacon",
        x: m.x,
        y: m.y,
        z: m.z,
        r: 6,
        zone: "world",
        prompt: () => (this.beacons[id].lit ? null : "Light the Wind Beacon"),
        use: () => {
          if (!this.beacons[id].lit) this.lightBeacon(id, false);
        },
      });
    }

    // rest shrines (safe havens)
    for (const rs of P.rests) {
      this.addInteract({ id: rs.id, kind: "shrine", x: rs.x, y: rs.y, z: rs.z, r: 4.5, zone: "world", prompt: () => `Rest at ${rs.name}`, use: () => this.rest({ zone: "world", x: rs.x + 2, y: rs.y, z: rs.z + 2 }, rs.name) });
    }
    // cave shrine
    {
      const s = this.cave.shrine;
      this.addInteract({ id: "shrine_cave", kind: "shrine", x: s.x, y: this.cave.floorAt(s.x, s.z), z: s.z, r: 4.5, zone: "cave", prompt: () => "Rest at Hollowdeep Shrine", use: () => this.rest({ zone: "cave", x: s.x - 3, y: this.cave.floorAt(s.x - 3, s.z), z: s.z - 2 }, "Hollowdeep Shrine") });
    }
    // beds in the enterable houses
    for (const b of P.buildings) {
      if (!b.bed) continue;
      const bed = b.bed;
      this.addInteract({ id: "bed_" + b.id, kind: "bed", x: bed.x, y: bed.y, z: bed.z, r: 2.4, zone: "world", prompt: () => "Sleep until dawn", use: () => this.sleep(bed, b.name) });
    }
    // boss shrines — pray at the altar to challenge the guardian
    for (const sh of P.shrines) {
      const gid = GUARDIAN_OF_SHRINE[sh.id];
      const bid = BLESSING_BY_GUARDIAN[gid];
      const bdef = BLESSINGS[bid];
      this.addInteract({
        id: "altar_" + sh.id,
        kind: "bossShrine",
        x: sh.altar.x,
        y: sh.altar.y,
        z: sh.altar.z,
        r: 5.2,
        zone: "world",
        prompt: () => {
          const g = this.shrineGuardians[sh.id];
          if (g && g.alive) return null;
          if (this.flags[bid]) return `Rest at the ${sh.name} altar`;
          return `Pray at the ${sh.name} altar`;
        },
        use: () => {
          const g = this.shrineGuardians[sh.id];
          if (g && g.alive) return;
          if (this.flags[bid]) {
            this.rest({ zone: "world", x: sh.altar.x + 3, y: sh.altar.y, z: sh.altar.z + 3 }, sh.name);
            return;
          }
          if (this.fadeTimer > 0) return;
          this.fadeTimer = 1;
          this.fade(true);
          this.audio.sfx("beacon");
          this.shake(0.5);
          setTimeout(() => {
            const e = this.spawnEnemy(gid, sh.x + 3, sh.z + 9, "world");
            e.engaged = true;
            this.shrineGuardians[sh.id] = e;
            this.boss = e;
            this.banner(e.def.name, `Guardian of the ${sh.name}`);
            this.toast(`${bdef.name} awaits the victor`, "quest");
            this.audio.sfx("roar");
            this.shake(0.7);
            this.fade(false);
            this.fadeTimer = 0.2;
          }, 600);
        },
      });
    }
    // signposts
    const signText: Record<string, string> = {
      sign1: "NORTH: Aerie Ruins · Hollowdeep Gate · Aurelia Peaks",
      sign2: "EAST: Crystal Lake · Redrock Outpost · Ember Mesa",
      sign3: "WEST: Whisperwood · Elderwood Ruins · Grimtooth Camp",
      sign4: "SOUTH-EAST: Stonemaw Quarry · Mesa Crown",
    };
    for (const id of Object.keys(signText)) {
      const m = P.markers[id];
      this.addInteract({ id, kind: "sign", x: m.x, y: m.y, z: m.z, r: 3.2, zone: "world", prompt: () => "Read signpost", use: () => this.say({ speaker: "Signpost", lines: [signText[id]] }) });
    }
    // wishing stones
    for (let k = 0; k < 8; k++) {
      const m = P.markers["stones" + k];
      if (!m) continue;
      const key = "stones" + k;
      this.addInteract({
        id: key,
        kind: "stones",
        x: m.x,
        y: m.y,
        z: m.z,
        r: 6,
        zone: "world",
        prompt: () => (this.flags[key] ? null : "Touch the ancient stones"),
        use: () => {
          if (this.flags[key]) return;
          this.flags[key] = true;
          const g = 30 + Math.floor(Math.random() * 60);
          this.pl.gold += g;
          this.toast(`The stones hum... +${g} gold`, "gold");
          const pool = ["potion", "hipotion", "elixir", "bread"];
          this.giveItem(pool[k % 4], 1);
          this.audio.sfx("shard");
          this.particles.burst(m.x, m.y + 1, m.z, 30, 5, 1.2, 0.3, 1, 0.9, 0.5, -2);
        },
      });
    }
    // portal into the cave
    {
      const h = P.markers.hollow;
      this.addInteract({
        id: "portal_in",
        kind: "portal",
        x: h.x,
        y: h.y,
        z: h.z,
        r: 3.2,
        zone: "world",
        auto: true,
        prompt: () => null,
        use: () => this.changeZone("cave"),
      });
    }
    {
      const c = this.cave.portal;
      this.addInteract({ id: "portal_out", kind: "portal", x: c.x, y: 0, z: c.z, r: 5, zone: "cave", auto: true, prompt: () => null, use: () => this.changeZone("world") });
    }
    // cave chests
    const cc: Record<string, { gold: number; items: [string, number][] }> = {
      cave_chest_alcove: { gold: 180, items: [["sword_steel", 1]] },
      cave_chest_island: { gold: 250, items: [["elixir", 2], ["hipotion", 2]] },
      cave_chest_hall: { gold: 200, items: [["hipotion", 3]] },
      cave_chest_arena: { gold: 400, items: [["elixir", 3], ["hipotion", 3]] },
    };
    for (const c of this.cave.chests) this.makeChest(c.id, c.x, this.cave.floorAt(c.x, c.z), c.z, "cave", cc[c.id].gold, cc[c.id].items);
    // heart
    {
      const hx = this.cave.heart.x,
        hz = this.cave.heart.z;
      const hy = this.cave.floorAt(hx, hz) + 1.4;
      const heart = buildHeart();
      heart.position.set(hx, hy + 1, hz);
      heart.scale.setScalar(0.8);
      this.caveScene.add(heart);
      this.heartObj = heart;
      this.addInteract({
        id: "heart",
        kind: "heart",
        x: hx,
        y: hy,
        z: hz,
        r: 7,
        zone: "cave",
        prompt: () => (this.flags.heart ? null : "Touch the Aether Heart"),
        use: () => {
          if (this.flags.heart) return;
          if (!this.flags.boss_warden) return this.say({ speaker: "The Heart", lines: ["A cold light pulses. Something enormous still guards it..."] });
          if (this.beaconsLit() < 3) return this.say({ speaker: "The Aether Heart", lines: ["The Heart stirs, but the winds above are not awake.", `Light all three Wind Beacons first. (${this.beaconsLit()}/3)`] });
          this.restoreHeart();
        },
        update: (dt, t) => {
          heart.rotation.y += dt * (this.flags.heart ? 1.2 : 0.4);
          heart.position.y = hy + 1.6 + Math.sin(t * 1.4) * 0.35;
        },
      });
    }

    // enemies: rules
    for (const r of WORLD_SPAWNS) {
      for (let i = 0; i < r.count; i++) {
        const s = this.spot(r.cx, r.cz, r.r, r.minR ?? 0);
        if (s) this.spawnEnemy(r.kind, s.x, s.z, "world");
      }
    }
    const elites: [string, string, number, number][] = [
      ["sentinel", "summit", 11, 12],
      ["mossback", "elderwood", 8, 24],
      ["ember", "mesa_crown", 10, 11],
    ];
    for (const [k, l, dx, dz] of elites) {
      if (this.flags["dead_" + k]) continue;
      const L = loc(l);
      this.spawnEnemy(k, L.x + dx, L.z + dz, "world");
    }
    for (const s of this.cave.spawns) this.spawnEnemy(s.kind, s.x, s.z, "cave");
    if (!this.flags.boss_warden) {
      const w = this.spawnEnemy("warden", this.cave.arena.x + 4, this.cave.arena.z + 10, "cave");
      this.boss = w;
    }
  }

  private makeChest(id: string, x: number, y: number, z: number, zone: Zone, gold: number, items?: [string, number][]) {
    const mesh = buildChest();
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.random() * TAU;
    this.sceneFor(zone).add(mesh);
    const lid = mesh.userData.lid as THREE.Group;
    let open = !!this.flags[id];
    let ot = open ? 1 : 0;
    if (zone === "world") this.props.colliders.circle(x, z, 0.9);
    else this.cave.colliders.circle(x, z, 0.9);
    this.addInteract({
      id,
      kind: "chest",
      x,
      y,
      z,
      r: 3.2,
      zone,
      obj: mesh,
      prompt: () => (open ? null : "Open chest"),
      use: () => {
        if (open) return;
        open = true;
        this.flags[id] = true;
        this.audio.sfx("chest");
        this.pl.gold += gold;
        this.toast(`+${gold} gold`, "gold");
        for (const [it, n] of items ?? []) this.giveItem(it, n);
        this.particles.burst(x, y + 1, z, 30, 5, 1.0, 0.35, 1, 0.9, 0.4, -1);
      },
      update: (dt) => {
        if (open && ot < 1) ot = Math.min(1, ot + dt * 2);
        lid.rotation.x = -ot * 1.9;
      },
    });
  }

  private makeGlowcap(id: string, x: number, y: number, z: number, zone: Zone) {
    if (this.flags[id]) return;
    const g = new THREE.Group();
    const cap = buildCrystal(0x70c8ff, 0.7, false);
    g.add(cap);
    g.position.set(x, y, z);
    this.sceneFor(zone).add(g);
    this.addInteract({
      id,
      kind: "glowcap",
      x,
      y,
      z,
      r: 2.6,
      zone,
      obj: g,
      prompt: () => "Pick glowcap",
      use: () => {
        if (this.flags[id]) return;
        this.flags[id] = true;
        this.giveItem("glowcap", 1);
        this.sceneFor(zone).remove(g);
        this.audio.sfx("pickup");
        this.particles.burst(x, y + 0.5, z, 14, 3, 1, 0.25, 0.4, 0.8, 1, -1);
        const it = this.inter.find((q) => q.id === id);
        if (it) it.done = true;
      },
      update: (_dt, t) => {
        g.position.y = y + Math.sin(t * 2 + x) * 0.08;
      },
    });
  }

  private lightBeacon(id: string, silent: boolean) {
    const b = this.beacons[id];
    b.lit = true;
    b.flame.visible = true;
    b.beam.visible = true;
    this.flags[id] = true;
    if (silent) return;
    this.audio.sfx("beacon");
    this.shake(0.4);
    this.particles.burst(b.x, b.y + 1, b.z, 80, 12, 2, 0.5, 0.6, 0.95, 1, -2);
    const names: Record<string, string> = { beacon_summit: "Aurelia Summit", beacon_elderwood: "Elderwood Ruins", beacon_mesa: "Mesa Crown" };
    this.toast(`Wind Beacon lit: ${names[id]}`, "quest");
    this.event("beacon");
    this.banner("The Wind Stirs", `${this.beaconsLit()} / 3 Beacons`);
    this.syncHUD(true);
  }
  beaconsLit() {
    return ["beacon_summit", "beacon_elderwood", "beacon_mesa"].filter((k) => this.flags[k]).length;
  }

  // ------------------------------------------------------------------ events
  private bindEvents() {
    const on = (t: EventTarget, ev: string, fn: (e: never) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(ev, fn as EventListener, opts);
      this.handlers.push([t, ev, fn as EventListener, opts]);
    };
    on(window, "resize", () => this.resize());
    on(window, "blur", () => this.keys.clear());
    on(window, "keydown", (e: KeyboardEvent) => this.onKey(e, true));
    on(window, "keyup", (e: KeyboardEvent) => this.onKey(e, false));
    on(window, "mousemove", (e: MouseEvent) => {
      if (this.screen !== "play") return;
      if (document.pointerLockElement === this.canvas) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      } else if (this.dragging) {
        if (Math.abs(e.movementX) + Math.abs(e.movementY) > 0) this.dragMoved = true;
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    on(window, "mousedown", (e: MouseEvent) => {
      if (this.screen !== "play") return;
      if ((e.target as HTMLElement)?.closest?.("[data-ui]")) return;
      this.audio.init();
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && !this.lockFailed) {
        this.requestLock();
        return;
      }
      if (locked) {
        if (e.button === 0) this.pressed.add("Mouse0");
        if (e.button === 2) this.pressed.add("Mouse2");
      } else {
        // pointer lock unavailable: drag to look, click to attack
        this.dragging = true;
        this.dragMoved = false;
        if (e.button === 2) this.pressed.add("Mouse2");
      }
      this.btn |= 1 << e.button;
    });
    on(window, "mouseup", (e: MouseEvent) => {
      this.btn &= ~(1 << e.button);
      if (this.dragging && !this.dragMoved && this.screen === "play" && e.button === 0) this.pressed.add("Mouse0");
      this.dragging = false;
    });
    on(window, "contextmenu", (e: Event) => e.preventDefault());
    on(window, "wheel", (e: WheelEvent) => {
      if (this.screen === "play") this.camDist = clamp(this.camDist + Math.sign(e.deltaY) * 0.8, 3.2, 14);
    });
    on(document, "pointerlockchange", () => {
      const locked = document.pointerLockElement === this.canvas;
      store.set({ locked });
      if (locked) this.wasLocked = true;
      if (!locked && this.wasLocked && this.screen === "play") this.openMenu("status");
    });
    on(document, "pointerlockerror", () => {
      this.lockErr++;
      if (this.lockErr >= 2) this.lockFailed = true;
    });
  }

  requestLock() {
    try {
      const r = (this.canvas.requestPointerLock() as unknown) as Promise<void> | undefined;
      r?.catch?.(() => {
        this.lockFailed = true;
      });
    } catch {
      this.lockFailed = true;
    }
  }

  private onKey(e: KeyboardEvent, down: boolean) {
    const c = e.code;
    if (["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(c) && this.screen !== "loading") e.preventDefault();
    if (!down) {
      this.keys.delete(c);
      return;
    }
    if (e.repeat) return;
    this.keys.add(c);
    this.audio.init();
    const s = this.screen;
    if (s === "play") {
      this.pressed.add(c);
      if (c === "Tab" || c === "Escape") this.openMenu("status");
      else if (c === "KeyM") this.openMenu("map");
      else if (c === "KeyI") this.openMenu("items");
      else if (c === "KeyH") {
        this.settings.hints = !this.settings.hints;
        store.set({ settings: { ...this.settings } });
      }
    } else if (s === "menu") {
      if (c === "Escape" || c === "Tab") this.resume();
      else if (c === "KeyM") store.get().tab === "map" ? this.resume() : this.setTab("map");
      else if (c === "KeyI") store.get().tab === "items" ? this.resume() : this.setTab("items");
    } else if (s === "dialogue") {
      if (c === "KeyE" || c === "Space" || c === "Enter") this.advance();
      else if (c === "ArrowUp" || c === "KeyW") this.moveSel(-1);
      else if (c === "ArrowDown" || c === "KeyS") this.moveSel(1);
      else if (c === "Escape") this.closeDialogue();
      else if (/^Digit[1-9]$/.test(c)) this.choose(parseInt(c.slice(5)) - 1);
    }
  }

  // ------------------------------------------------------------------ settings / sizing
  resize() {
    const w = this.container.clientWidth || window.innerWidth,
      h = this.container.clientHeight || window.innerHeight;
    const rh = this.settings.res;
    const rw = Math.max(200, Math.round((rh * w) / h));
    this.renderer.setSize(rw, rh, false);
    this.camera.aspect = rw / rh;
    this.camera.updateProjectionMatrix();
    SU.uRes.value.set(rw, rh);
    SU.uPointScale.value = (rh * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360);
  }
  setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.settings[k] = v;
    store.set({ settings: { ...this.settings } });
    if (k === "res") this.resize();
    if (k === "volume" || k === "music") this.audio.setVolumes(this.settings.volume, this.settings.music);
  }

  // ------------------------------------------------------------------ screens
  setScreen(s: Screen) {
    this.screen = s;
    store.set({ screen: s });
  }
  private fade(on: boolean) {
    store.set({ fade: on });
  }
  startNewGame() {
    this.audio.init();
    this.audio.setVolumes(this.settings.volume, this.settings.music);
    this.resetState();
    this.setScreen("intro");
    this.introT = 0;
    this.audio.setMood("title");
    this.audio.sfx("ui2");
  }
  continueGame() {
    this.audio.init();
    this.audio.setVolumes(this.settings.volume, this.settings.music);
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return this.startNewGame();
    try {
      this.resetState();
      this.loadSave(JSON.parse(raw));
      this.beginPlay(false);
    } catch {
      this.startNewGame();
    }
  }
  beginPlay(intro = true) {
    this.fade(true);
    setTimeout(() => {
      this.zone = "world";
      this.rig.root.visible = true;
      const r = this.pl.respawn;
      if (intro) {
        this.pl.pos.set(r.x, this.world.heightAt(r.x, r.z), r.z);
        this.hour = 9.3;
      }
      this.placeRig();
      this.pl.lastSafe.copy(this.pl.pos);
      this.camYaw = this.pl.yaw + Math.PI;
      this.camYaw = Math.atan2(40 - this.pl.pos.x, 250 - this.pl.pos.z) * 0 + 0;
      this.setScreen("play");
      this.fade(false);
      this.requestLock();
      this.banner(this.world.areaName(this.pl.pos.x, this.pl.pos.z), "");
      this.lastArea = this.world.areaName(this.pl.pos.x, this.pl.pos.z);
      this.hintStage = 0;
      this.hintT = 0;
      this.syncHUD(true);
    }, 500);
  }
  private resetState() {
    this.inv = { potion: 3, sword_trav: 1 };
    this.flags = {};
    this.qs = {};
    this.tracked = null;
    const p = this.pl;
    p.level = 1;
    p.xp = 0;
    p.gold = 0;
    p.weapon = "sword_trav";
    p.armor = "";
    p.dead = false;
    p.sp = 0;
    this.kills = 0;
    this.playTime = 0;
    this.recalcStats(true);
    this.lastTarget = null;
    // respawn world entities that were killed or changed
    for (const e of this.enemies) if (!e.alive && !e.def.boss && !e.def.elite) e.respawn(this);
    for (const e of this.enemies) if ((e.def.boss || e.def.elite) && !e.alive) e.respawn(this);
    for (const k of Object.keys(this.beacons)) {
      this.beacons[k].lit = false;
      this.beacons[k].flame.visible = false;
      this.beacons[k].beam.visible = false;
    }
    this.pl.respawn = { zone: "world", x: this.props.markers.shrineHaven.x + 3, y: 0, z: this.props.markers.shrineHaven.z + 3 };
    this.pl.pos.set(this.pl.respawn.x, this.world.heightAt(this.pl.respawn.x, this.pl.respawn.z), this.pl.respawn.z);
    this.pl.vel.set(0, 0, 0);
  }
  openMenu(tab: "status" | "items" | "quests" | "map" | "options") {
    if (this.screen !== "play") return;
    this.setScreen("menu");
    store.set({ tab });
    this.syncHUD(true);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.audio.sfx("ui");
  }
  setTab(tab: "status" | "items" | "quests" | "map" | "options") {
    store.set({ tab });
    this.audio.sfx("ui");
  }
  resume() {
    if (this.screen !== "menu") return;
    this.setScreen("play");
    this.wasLocked = false;
    if (!this.lockFailed) this.requestLock();
    this.audio.sfx("ui");
  }
  quitToTitle() {
    this.save();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.wasLocked = false;
    this.zone = "world";
    this.rig.root.visible = false;
    this.hour = 17.3;
    this.setScreen("title");
    this.audio.setMood("none");
    store.set({ hasSave: true, target: null, boss: null, prompt: null });
  }

  // ------------------------------------------------------------------ stats / items
  atk() {
    const p = this.pl;
    let v = (ITEMS[p.weapon]?.atk ?? 8) + p.stats.str * 1.2 + p.level * 0.8;
    if (this.flags.b_ember) v *= 1.12;
    return v;
  }
  defense() {
    const p = this.pl;
    let v = (ITEMS[p.armor]?.def ?? 0) + p.stats.vit * 1.0 + p.level * 0.5;
    if (this.flags.b_stone) v *= 1.15;
    return v;
  }
  critChance() {
    const p = this.pl;
    let c = 0.08 + (p.stats.agi - 5) * 0.008 + (ITEMS[p.weapon]?.crit ?? 0) + (ITEMS[p.armor]?.crit ?? 0);
    if (this.flags.b_stars) c += 0.12;
    return clamp(c, 0.02, 0.65);
  }
  critPower() {
    let v = 1.75 + (this.pl.stats.str - 5) * 0.008;
    if (this.flags.b_stars) v += 0.25;
    return v;
  }
  speedMul() {
    const p = this.pl;
    let v = 1 + (p.stats.agi - 5) * 0.006 + (ITEMS[p.weapon]?.spd ?? 0) + (ITEMS[p.armor]?.spd ?? 0);
    if (this.flags.b_gale) v += 0.06;
    return clamp(v, 0.85, 1.35);
  }
  xpNext(l = this.pl.level) {
    return Math.floor(28 * Math.pow(l, 1.32));
  }
  recalcStats(full = false) {
    const p = this.pl;
    const w = ITEMS[p.weapon],
      a = ITEMS[p.armor];
    p.maxHp = Math.round(100 + p.level * 5 + p.stats.vit * 8 + (w?.hp ?? 0) + (a?.hp ?? 0) + (this.flags.b_thorns ? 45 : 0) + (this.flags.b_stone ? 25 : 0));
    p.maxStamina = Math.round(100 + p.stats.agi * 2.5 + (this.flags.b_gale ? 30 : 0));
    p.maxSp = Math.round(100 + p.stats.spi * 5 + (this.flags.b_tide ? 40 : 0));
    if (full) {
      p.hp = p.maxHp;
      p.stamina = p.maxStamina;
    }
    p.hp = Math.min(p.hp, p.maxHp);
    p.sp = Math.min(p.sp, p.maxSp);
  }
  allocateStat(k: "str" | "vit" | "agi" | "spi") {
    const p = this.pl;
    if (p.statPoints <= 0) return;
    p.statPoints--;
    p.stats[k]++;
    this.recalcStats();
    this.audio.sfx("ui");
    this.toast(`${k.toUpperCase()} +1`, "level");
    this.syncHUD(true);
  }
  giveItem(id: string, n = 1) {
    this.inv[id] = (this.inv[id] ?? 0) + n;
    const it = ITEMS[id];
    this.toast(`${it.name}${n > 1 ? " ×" + n : ""}`, "item");
    this.audio.sfx("pickup");
    if (it.kind === "weapon" && ITEMS[this.pl.weapon].atk! < it.atk!) this.pl.weapon = id;
    if (it.kind === "armor" && (ITEMS[this.pl.armor]?.def ?? 0) < it.def!) this.pl.armor = id;
    this.checkQuests();
    this.syncHUD(true);
  }
  useItem(id: string) {
    const it = ITEMS[id];
    const p = this.pl;
    if (!it || !(this.inv[id] > 0)) return;
    if (it.kind === "weapon") {
      p.weapon = id;
    } else if (it.kind === "armor") {
      p.armor = p.armor === id ? "" : id;
    } else if (it.kind === "consumable") {
      if (it.heal && p.hp >= p.maxHp && !it.sp) return this.toast("HP is already full", "info");
      if (it.heal) p.hp = Math.min(p.maxHp, p.hp + it.heal);
      if (it.sp) p.sp = Math.min(p.maxSp, p.sp + it.sp);
      this.inv[id]--;
      if (this.inv[id] <= 0) delete this.inv[id];
      this.audio.sfx("potion");
      this.particles.burst(p.pos.x, p.pos.y + 1, p.pos.z, 16, 3, 1, 0.25, 0.4, 1, 0.5, -2);
      this.floatText(p.pos.x, p.pos.y + 2.2, p.pos.z, it.heal ? `+${it.heal}` : "SP", "#7aff7a");
    }
    this.audio.sfx("ui");
    this.syncHUD(true);
  }
  quickHeal() {
    for (const id of ["potion", "bread", "hipotion"]) if (this.inv[id] > 0 && this.pl.hp < this.pl.maxHp) return this.useItem(id);
    if (this.pl.hp >= this.pl.maxHp) this.toast("HP is already full", "info");
    else this.toast("No healing items!", "info");
  }
  addXp(n: number) {
    const p = this.pl;
    p.xp += n;
    while (p.level < 30 && p.xp >= this.xpNext()) {
      p.xp -= this.xpNext();
      p.level++;
      p.statPoints += 3;
      this.recalcStats(true);
      this.audio.sfx("levelup");
      this.toast(`LEVEL UP! Level ${p.level}`, "level");
      this.toast("3 attribute points to spend (TAB → Character)", "level");
      this.banner("Level Up!", `Level ${p.level} · 3 attribute points`);
      this.particles.burst(p.pos.x, p.pos.y + 1, p.pos.z, 60, 9, 1.4, 0.4, 1, 0.95, 0.5, -3);
    }
  }
  toast(text: string, kind: "item" | "quest" | "level" | "info" | "gold") {
    const id = ++this.toastId;
    const list = [...store.get().toasts, { id, text, kind }].slice(-6);
    store.set({ toasts: list });
    setTimeout(() => store.set({ toasts: store.get().toasts.filter((t) => t.id !== id) }), 3600);
  }
  banner(text: string, sub: string) {
    const id = ++this.bannerId;
    store.set({ banner: { id, text, sub } });
    setTimeout(() => {
      if (store.get().banner?.id === id) store.set({ banner: null });
    }, 3800);
  }
  floatText(x: number, y: number, z: number, text: string, color: string, big = false) {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1 || v.z < -1) return;
    const el = document.createElement("div");
    el.textContent = text;
    el.className = "dmg-float";
    el.style.left = `${(v.x * 0.5 + 0.5) * 100}%`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * 100}%`;
    el.style.color = color;
    if (big) el.style.fontSize = "34px";
    this.dmgLayer.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  // ------------------------------------------------------------------ quests
  private ctx(): Ctx {
    return {
      q: (id) => this.questState(id),
      start: (id) => this.startQuest(id),
      turnIn: (id) => this.finishQuest(id),
      prog: (id) => this.questProgress(id),
      flag: (k) => !!this.flags[k],
      set: (k, v = true) => {
        this.flags[k] = v;
      },
      give: (i, n = 1) => this.giveItem(i, n),
      has: (i) => this.inv[i] ?? 0,
      say: (n) => this.openDialogue(n),
      shop: (s, stock, sell = false) => this.openShop(s, stock, sell),
      beacons: () => this.beaconsLit(),
      shards: () => this.inv.skyshard ?? 0,
    };
  }
  say(n: DialogueNode) {
    this.openDialogue(n);
  }
  questState(id: string): QState {
    return this.qs[id]?.status === undefined ? "new" : this.qs[id].status;
  }
  questProgress(id: string) {
    const q = this.qs[id];
    const d = QUESTS[id];
    if (!q || !d) return 0;
    if (d.goal.type === "kill") return q.kills;
    if (d.goal.type === "collect") return this.inv[d.goal.target] ?? 0;
    return q.count;
  }
  startQuest(id: string) {
    if (this.qs[id]) return;
    this.qs[id] = { status: "active", kills: 0, count: 0 };
    const d = QUESTS[id];
    this.toast(`Quest accepted: ${d.title}`, "quest");
    this.audio.sfx("ui2");
    if (!this.tracked || d.main) this.tracked = id;
    this.checkQuests();
    this.syncHUD(true);
  }
  checkQuests() {
    for (const id of Object.keys(this.qs)) {
      const q = this.qs[id];
      if (q.status !== "active" && q.status !== "ready") continue;
      const d = QUESTS[id];
      const p = this.questProgress(id);
      if (p >= d.goal.count) {
        if (q.status === "active") {
          if (d.auto) {
            this.finishQuest(id);
          } else {
            q.status = "ready";
            this.toast(`Quest complete: ${d.title} — return to ${d.giver}`, "quest");
            this.audio.sfx("ui2");
          }
        }
      } else if (q.status === "ready") q.status = "active";
    }
  }
  finishQuest(id: string) {
    const q = this.qs[id];
    const d = QUESTS[id];
    if (!q || q.status === "done") return;
    if (d.goal.type === "collect") {
      this.inv[d.goal.target] = Math.max(0, (this.inv[d.goal.target] ?? 0) - d.goal.count);
      if (this.inv[d.goal.target] === 0) delete this.inv[d.goal.target];
    }
    q.status = "done";
    this.addXp(d.reward.xp);
    this.pl.gold += d.reward.gold;
    this.toast(`Quest finished: ${d.title}  (+${d.reward.xp} XP${d.reward.gold ? ", +" + d.reward.gold + "g" : ""})`, "quest");
    for (const [it, n] of d.reward.items ?? []) this.giveItem(it, n);
    this.audio.sfx("levelup");
    if (this.tracked === id) this.tracked = null;
    if (id === "mq2") this.startQuest("mq3");
    if (id === "mq3") this.startQuest("mq4");
    if (!this.tracked) {
      const next = Object.keys(this.qs).find((k) => this.qs[k].status !== "done");
      this.tracked = next ?? null;
    }
    this.syncHUD(true);
  }
  event(name: string) {
    for (const id of Object.keys(this.qs)) {
      const q = this.qs[id];
      const d = QUESTS[id];
      if (q.status === "active" && d.goal.type === "event" && d.goal.target === name) q.count++;
    }
    this.checkQuests();
  }
  private countKill(family: string) {
    for (const id of Object.keys(this.qs)) {
      const q = this.qs[id];
      const d = QUESTS[id];
      if (q.status === "active" && d.goal.type === "kill" && d.goal.target === family) q.kills++;
    }
    this.checkQuests();
  }

  // ------------------------------------------------------------------ dialogue
  openDialogue(node: DialogueNode) {
    this.dlg = { node, line: 0, showChoices: false, sel: 0 };
    if (this.screen !== "dialogue") this.setScreen("dialogue");
    this.audio.sfx("ui");
    this.syncDialogue();
  }
  openShop(speaker: string, stock: ShopEntry[], sell: boolean) {
    this.dlg = { node: { speaker, lines: [""] }, line: 0, showChoices: true, sel: 0, shop: { speaker, stock, sell, msg: "What'll it be?" } };
    if (this.screen !== "dialogue") this.setScreen("dialogue");
    this.syncDialogue();
  }
  private shopEntries() {
    const d = this.dlg!.shop!;
    const out: { label: string; price: number; desc: string; kind: string }[] = d.stock.map((s) => ({ label: ITEMS[s.item].name, price: s.price, desc: ITEMS[s.item].desc, kind: "buy" }));
    if (d.sell) {
      const total = this.lootValue();
      out.push({ label: "Sell all loot", price: -total, desc: total ? `Sell monster scraps for ${total} gold.` : "You have nothing to sell.", kind: "sell" });
    }
    out.push({ label: "Leave", price: 0, desc: "", kind: "leave" });
    return out;
  }
  private lootValue() {
    let t = 0;
    for (const k of Object.keys(this.inv)) if (ITEMS[k]?.kind === "junk") t += ITEMS[k].price * this.inv[k];
    return t;
  }
  syncDialogue() {
    const d = this.dlg;
    if (!d) {
      store.set({ dialogue: null });
      return;
    }
    let view: DialogueView;
    if (d.shop) {
      const entries = this.shopEntries();
      view = { speaker: d.shop.speaker, text: d.shop.msg, line: 0, total: 1, choices: entries.map((e) => e.label), sel: d.sel, shop: { gold: this.pl.gold, entries: entries.map((e) => ({ label: e.label, price: e.price, desc: e.desc })) } };
    } else {
      const last = d.line >= d.node.lines.length - 1;
      view = { speaker: d.node.speaker, text: d.node.lines[d.line], line: d.line, total: d.node.lines.length, choices: d.showChoices && d.node.choices ? d.node.choices.map((c) => c.label) : null, sel: d.sel, shop: null };
      void last;
    }
    store.set({ dialogue: view });
  }
  advance() {
    const d = this.dlg;
    if (!d) return;
    if (d.shop || d.showChoices) return this.choose(d.sel);
    if (d.line < d.node.lines.length - 1) {
      d.line++;
      this.audio.sfx("ui");
      this.syncDialogue();
      return;
    }
    if (d.node.choices && d.node.choices.length) {
      d.showChoices = true;
      d.sel = 0;
      this.syncDialogue();
      return;
    }
    const done = d.node.done;
    this.closeDialogue();
    done?.();
  }
  moveSel(dir: number) {
    const d = this.dlg;
    if (!d) return;
    const n = d.shop ? this.shopEntries().length : d.showChoices && d.node.choices ? d.node.choices.length : 0;
    if (!n) return;
    d.sel = (d.sel + dir + n) % n;
    this.audio.sfx("ui");
    this.syncDialogue();
  }
  choose(i: number) {
    const d = this.dlg;
    if (!d) return;
    if (d.shop) {
      const entries = this.shopEntries();
      const e = entries[i];
      if (!e) return;
      if (e.kind === "leave") return this.closeDialogue();
      if (e.kind === "sell") {
        const total = this.lootValue();
        if (!total) {
          d.shop.msg = "Nothing worth buying in your pack.";
        } else {
          for (const k of Object.keys(this.inv)) if (ITEMS[k]?.kind === "junk") delete this.inv[k];
          this.pl.gold += total;
          d.shop.msg = `Pleasure. ${total} gold for the lot.`;
          this.audio.sfx("coin");
        }
      } else {
        const st = d.shop.stock[i];
        if (this.pl.gold < st.price) {
          d.shop.msg = "You're short on gold, friend.";
          this.audio.sfx("hurt");
        } else {
          this.pl.gold -= st.price;
          this.inv[st.item] = (this.inv[st.item] ?? 0) + 1;
          const it = ITEMS[st.item];
          if (it.kind === "weapon" && ITEMS[this.pl.weapon].atk! < it.atk!) this.pl.weapon = st.item;
          if (it.kind === "armor" && (ITEMS[this.pl.armor]?.def ?? 0) < it.def!) this.pl.armor = st.item;
          d.shop.msg = `Bought ${it.name}. ${it.kind !== "consumable" ? "Equipped!" : ""}`;
          this.audio.sfx("coin");
        }
      }
      this.syncHUD(true);
      this.syncDialogue();
      return;
    }
    const ch = d.node.choices?.[i];
    if (!ch) return;
    this.closeDialogue();
    ch.run();
  }
  closeDialogue() {
    this.dlg = null;
    store.set({ dialogue: null });
    if (this.screen === "dialogue") this.setScreen("play");
  }

  // ------------------------------------------------------------------ save / load
  save() {
    const p = this.pl;
    const data = {
      v: 1,
      level: p.level,
      xp: p.xp,
      gold: p.gold,
      stats: p.stats,
      statPoints: p.statPoints,
      inv: this.inv,
      weapon: p.weapon,
      armor: p.armor,
      qs: this.qs,
      flags: this.flags,
      tracked: this.tracked,
      hour: this.hour,
      kills: this.kills,
      playTime: this.playTime,
      respawn: p.respawn,
      pos: this.zone === "world" ? [p.pos.x, p.pos.y, p.pos.z] : null,
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      store.set({ hasSave: true });
    } catch {
      /* ignore */
    }
  }
  private loadSave(d: Record<string, unknown>) {
    const p = this.pl;
    p.level = (d.level as number) ?? 1;
    p.xp = (d.xp as number) ?? 0;
    p.gold = (d.gold as number) ?? 0;
    p.stats = (d.stats as { str: number; vit: number; agi: number; spi: number }) ?? p.stats;
    p.statPoints = (d.statPoints as number) ?? 0;
    this.inv = (d.inv as Record<string, number>) ?? { potion: 3 };
    p.weapon = (d.weapon as string) ?? "sword_trav";
    p.armor = (d.armor as string) ?? "";
    this.qs = (d.qs as Record<string, QState2>) ?? {};
    this.flags = (d.flags as Record<string, boolean>) ?? {};
    this.tracked = (d.tracked as string) ?? null;
    this.hour = (d.hour as number) ?? 9;
    this.kills = (d.kills as number) ?? 0;
    this.playTime = (d.playTime as number) ?? 0;
    const r = d.respawn as { zone: Zone; x: number; y: number; z: number } | undefined;
    if (r) p.respawn = r;
    this.recalcStats(true);
    const pos = d.pos as number[] | null;
    let x = p.respawn.x,
      z = p.respawn.z;
    if (pos && Math.abs(pos[0]) < 700 && this.world.edgeDist(pos[0], pos[2]) > 5) {
      x = pos[0];
      z = pos[2];
    } else if (p.respawn.zone === "cave") {
      const h = this.props.markers.hollowFront;
      x = h.x;
      z = h.z;
    }
    p.pos.set(x, this.world.groundAt(x, z, 500) + 0.2, z);
    // sync world state
    for (const k of Object.keys(this.beacons)) {
      if (this.flags[k]) this.lightBeacon(k, true);
    }
    for (const i of this.inter) {
      if (i.kind === "shard" && this.flags[i.id] && i.obj) i.obj.visible = false;
      if (i.kind === "glowcap" && this.flags[i.id] && i.obj) i.obj.visible = false;
    }
    for (const e of this.enemies) {
      if (e.def.elite && this.flags["dead_" + e.def.id]) {
        e.alive = false;
        e.rig.root.visible = false;
      }
      if (e.def.boss && this.flags.boss_warden) {
        e.alive = false;
        e.rig.root.visible = false;
      }
    }
    if (this.flags.heart && this.heartObj) this.heartObj.visible = true;
    this.pl.hp = this.pl.maxHp;
  }

  rest(point: { zone: Zone; x: number; y: number; z: number }, name: string) {
    const p = this.pl;
    p.respawn = point;
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    p.sp = Math.max(p.sp, 40);
    this.audio.sfx("potion");
    this.audio.sfx("shard");
    this.particles.burst(p.pos.x, p.pos.y + 1, p.pos.z, 50, 5, 1.6, 0.35, 0.5, 0.9, 1, -2);
    this.toast(`Rested at ${name}. Progress saved.`, "info");
    for (const e of this.enemies) if (e.alive && e.zone === this.zone && !e.def.boss && !e.def.elite && e.state !== "idle") e.state = "return";
    this.save();
    this.syncHUD(true);
  }

  sleep(point: { x: number; y: number; z: number }, name: string) {
    if (this.combatT > 0) return this.toast("Not while danger is near!", "info");
    this.fade(true);
    this.audio.sfx("potion");
    setTimeout(() => {
      const p = this.pl;
      this.hour = 7.5;
      p.hp = p.maxHp;
      p.stamina = p.maxStamina;
      p.sp = p.maxSp;
      p.respawn = { zone: "world", x: point.x, y: point.y, z: point.z };
      this.save();
      this.toast(`You sleep at ${name} until dawn. Progress saved.`, "info");
      this.audio.sfx("shard");
      this.particles.burst(p.pos.x, p.pos.y + 1, p.pos.z, 40, 5, 1.2, 0.35, 0.6, 0.85, 1, -2);
      this.fade(false);
      this.syncHUD(true);
    }, 750);
  }

  // ------------------------------------------------------------------ zone changes
  changeZone(to: Zone) {
    if (this.zone === to || this.fadeTimer > 0) return;
    this.fadeTimer = 1;
    this.fade(true);
    this.audio.sfx("portal");
    setTimeout(() => {
      this.zone = to;
      const p = this.pl;
      if (to === "cave") {
        this.caveScene.add(this.rig.root);
        this.caveScene.add(this.playerShadow);
        this.caveScene.add(this.particles.points);
        const e = this.cave.entry;
        p.pos.set(e.x, this.cave.floorAt(e.x, e.z), e.z);
        this.camYaw = Math.PI;
        this.banner("Hollowdeep", "The Cavern of Echoes");
        this.lastArea = "Hollowdeep";
        this.flags.cave_entered = true;
        this.camPitch = 0.25;
      } else {
        this.scene.add(this.rig.root);
        this.scene.add(this.playerShadow);
        this.scene.add(this.particles.points);
        const h = this.props.markers.hollowFront;
        p.pos.set(h.x, this.world.heightAt(h.x, h.z), h.z);
        this.camYaw = 0;
        this.lastArea = "";
      }
      p.vel.set(0, 0, 0);
      p.lastSafe.copy(p.pos);
      this.placeRig();
      this.fade(false);
      this.fadeTimer = 0.2;
    }, 650);
  }

  // ------------------------------------------------------------------ combat API
  hurtPlayer(dmg: number, fx: number, fz: number, knock: number) {
    const p = this.pl;
    if (p.dead || p.invuln > 0 || this.screen !== "play") return false;
    const final = Math.max(1, Math.round((dmg * 100) / (100 + this.defense() * 4)));
    p.hp -= final;
    p.invuln = 0.65;
    p.hurtT = 0.35;
    p.sp = Math.min(p.maxSp, p.sp + 3 + p.stats.spi * 0.2);
    const dx = p.pos.x - fx,
      dz = p.pos.z - fz;
    const l = Math.hypot(dx, dz) || 1;
    p.vel.x += (dx / l) * knock * 1.4;
    p.vel.z += (dz / l) * knock * 1.4;
    if (p.grounded) p.vel.y = 3;
    p.attackT = 0;
    p.combo = 0;
    this.audio.sfx("hurt");
    this.shake(0.35 + Math.min(0.5, final / 60));
    store.set({ hurt: store.get().hurt + 1 });
    this.floatText(p.pos.x, p.pos.y + 2.3, p.pos.z, `-${final}`, "#ff6a6a");
    this.particles.burst(p.pos.x, p.pos.y + 1.1, p.pos.z, 12, 5, 0.6, 0.3, 1, 0.3, 0.3, 6);
    this.hitstop = 0.06;
    if (p.hp <= 0) this.killPlayer();
    return true;
  }
  private killPlayer() {
    const p = this.pl;
    p.hp = 0;
    p.dead = true;
    p.deadT = 0;
    this.setScreen("dead");
    this.audio.sfx("die");
    this.audio.setMood("none");
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.wasLocked = false;
  }
  private respawnPlayer() {
    const p = this.pl;
    const r = p.respawn;
    this.fade(true);
    setTimeout(() => {
      const penalty = Math.floor(p.gold * 0.1);
      p.gold -= penalty;
      if (r.zone !== this.zone) {
        this.zone = r.zone;
        const sc = this.sceneFor(this.zone);
        sc.add(this.rig.root);
        sc.add(this.playerShadow);
        sc.add(this.particles.points);
      }
      p.pos.set(r.x, this.zone === "world" ? this.world.heightAt(r.x, r.z) : this.cave.floorAt(r.x, r.z), r.z);
      p.vel.set(0, 0, 0);
      p.hp = p.maxHp;
      p.stamina = p.maxStamina;
      p.dead = false;
      p.invuln = 2;
      this.rig.root.rotation.x = 0;
      this.placeRig();
      this.setScreen("play");
      this.requestLock();
      this.fade(false);
      if (penalty) this.toast(`Lost ${penalty} gold`, "info");
      for (const e of this.enemies) if (e.alive && e.state !== "idle" && !e.def.boss) e.state = "return";
    }, 700);
  }

  onEnemyHit(e: Enemy, dmg: number, crit: boolean) {
    this.lastTarget = e;
    this.floatText(e.pos.x, e.pos.y + e.rig.height + 0.4, e.pos.z, String(Math.round(dmg)), crit ? "#ffe45a" : "#ffffff", crit);
    const c = crit ? [1, 0.9, 0.3] : [1, 1, 1];
    this.particles.burst(e.pos.x, e.pos.y + e.rig.height * 0.55, e.pos.z, crit ? 16 : 8, 6, 0.4, 0.22, c[0], c[1], c[2], 8);
  }
  onEnemyKilled(e: Enemy) {
    const d = e.def;
    this.kills++;
    this.addXp(d.xp);
    const gold = Math.round(lerp(d.gold[0], d.gold[1], Math.random()));
    if (gold > 0) this.spawnCoins(e.pos.x, e.pos.y + 0.8, e.pos.z, gold, e.zone);
    for (const [it, ch] of d.drops ?? []) if (Math.random() < ch) this.giveItem(it, 1);
    this.countKill(d.family === "elite" || d.family === "boss" ? d.id : d.family);
    if (d.family === "golem2") this.countKill("golem");
    if (d.elite) {
      this.flags["dead_" + d.id] = true;
      this.toast(`${d.name} defeated!`, "quest");
      this.banner("Guardian Defeated", d.name);
    }
    this.pl.sp = Math.min(this.pl.maxSp, this.pl.sp + 8);
    if (this.lastTarget === e) this.lastTarget = null;
  }
  bossEngaged(e: Enemy) {
    const first = this.boss !== e || !e.engaged;
    this.boss = e;
    if (first) this.banner(e.def.name, e.def.guardian ? "Shrine Guardian" : "Guardian of the Aether Heart");
  }
  bossDefeated(e: Enemy) {
    e.engaged = false;
    this.shake(0.8);
    if (e.def.guardian) {
      this.grantBlessing(e);
      return;
    }
    this.flags.boss_warden = true;
    this.event("boss_warden");
    this.banner("The Warden Falls", "The Heart awaits");
    this.audio.sfx("heart");
    this.toast("The Hollow Warden is defeated!", "quest");
  }
  private grantBlessing(e: Enemy) {
    const bid = BLESSING_BY_GUARDIAN[e.def.id];
    if (!bid) return;
    const b = BLESSINGS[bid];
    this.flags["dead_" + e.def.id] = true;
    if (this.flags[bid]) return;
    this.flags[bid] = true;
    this.audio.sfx("heart");
    this.shake(0.6);
    this.banner(b.name, b.desc);
    this.toast(`Blessing gained: ${b.name}`, "quest");
    this.recalcStats();
    this.particles.burst(this.pl.pos.x, this.pl.pos.y + 1.5, this.pl.pos.z, 140, 16, 2.4, 0.5, 0.8, 0.9, 1, -3);
    this.save();
    this.syncHUD(true);
  }
  private spawnCoins(x: number, y: number, z: number, total: number, zone: Zone) {
    const n = clamp(Math.round(total / 6), 1, 7);
    for (let i = 0; i < n; i++) {
      const mesh = buildCrystal(0xffd040, 0.34, true);
      const a = Math.random() * TAU;
      const pos = new THREE.Vector3(x, y, z);
      this.sceneFor(zone).add(mesh);
      this.pickups.push({ mesh, pos, vel: new THREE.Vector3(Math.cos(a) * 3, 6 + Math.random() * 3, Math.sin(a) * 3), amount: Math.max(1, Math.round(total / n)), t: 0, zone });
    }
  }
  addShockwave(x: number, y: number, z: number, o: { maxR: number; speed: number; dmg: number; thick?: number; color?: number }) {
    const geo = flatGeo(new THREE.RingGeometry(0.93, 1, 48), [1, 1, 1]);
    const c = hex(o.color ?? 0xd070ff);
    const cc = geo.getAttribute("color") as THREE.BufferAttribute;
    for (let i = 0; i < cc.count; i++) cc.setXYZ(i, c[0], c[1], c[2]);
    const mesh = new THREE.Mesh(geo, psxMaterial({ unlit: true, additive: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
    mesh.position.set(x, y + 0.5, z);
    mesh.scale.setScalar(0.5);
    this.sceneFor(this.zone).add(mesh);
    this.waves.push({ mesh, x, y, z, r: 0.5, speed: o.speed, maxR: o.maxR, dmg: o.dmg, thick: o.thick ?? 2.4, hit: false, zone: this.zone });
  }
  addProjectile(o: { x: number; y: number; z: number; vx: number; vy: number; vz: number; dmg: number; life?: number; color?: number; radius?: number; grav?: number }) {
    const geo = new THREE.OctahedronGeometry(0.5, 0);
    const c = hex(o.color ?? 0xd070ff);
    const n = geo.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c[0];
      col[i * 3 + 1] = c[1];
      col[i * 3 + 2] = c[2];
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.scale(0.9, 1.5, 0.9);
    const mesh = new THREE.Mesh(geo, psxMaterial({ unlit: true }));
    mesh.position.set(o.x, o.y, o.z);
    this.sceneFor(this.zone).add(mesh);
    this.projectiles.push({ mesh, pos: new THREE.Vector3(o.x, o.y, o.z), vel: new THREE.Vector3(o.vx, o.vy, o.vz), dmg: o.dmg, life: o.life ?? 3, radius: o.radius ?? 0.9, grav: o.grav ?? 0, color: o.color ?? 0xd070ff, zone: this.zone });
  }
  addTelegraph(x: number, z: number, r: number, delay: number, dmg: number) {
    const geo = flatGeo(new THREE.CircleGeometry(r, 20), [1, 0.2, 0.3]);
    const mesh = new THREE.Mesh(geo, psxMaterial({ unlit: true, additive: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    const y = this.groundY(x, z, 500);
    mesh.position.set(x, (y === -Infinity ? 0 : y) + 0.25, z);
    this.sceneFor(this.zone).add(mesh);
    this.telegraphs.push({ mesh, x, z, r, t: 0, delay, dmg, zone: this.zone });
  }

  // ------------------------------------------------------------------ main loop
  loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.lastNow) / 1000 || 0.016);
    this.lastNow = now;
    try {
      this.frame(dt);
    } catch (err) {
      console.error(err);
    }
  };

  private frame(dt: number) {
    if (this.screen === "loading") return;
    this.time += dt;
    SU.uTime.value = this.time;
    const playing = this.screen === "play";
    if (this.hitstop > 0) this.hitstop -= dt;
    const sim = playing ? dt * (this.hitstop > 0 ? 0.08 : 1) : 0;
    const title = this.screen === "title" || this.screen === "intro";
    // environment
    if (title) applyTitleEnv(17.3);
    else if (this.zone === "world") {
      if (playing) this.hour = clampHour(this.hour + dt * HOURS_PER_SEC);
      applyEnv(this.hour);
    } else applyCaveEnv();
    this.renderer.setClearColor(SU.uFogColor.value, 1);

    if (title) this.titleCamera(dt);
    else {
      if (sim > 0) {
        this.playTime += sim;
        this.updatePlayer(sim);
        this.updateEnemies(sim);
        this.updateFXObjects(sim);
        this.updateInteract(sim);
        this.updateHints(sim);
        this.saveT += sim;
        if (this.saveT > 120 && !this.pl.dead && this.combatT <= 0) {
          this.saveT = 0;
          this.save();
        }
      } else if (this.screen === "dialogue") {
        for (const i of this.inter) if (i.update && i.zone === this.zone) i.update(dt, this.time);
      }
      for (const n of this.npcs) n.update(dt, this.pl.pos.x, this.pl.pos.z);
      if (this.pl.dead) this.updateDead(dt);
      this.updateCamera(dt);
    }
    if (this.windmill) {
      const bl = this.windmill.getObjectByName("blades");
      if (bl) bl.rotation.z += dt * (this.beaconsLit() >= 3 || this.flags.heart ? 0.9 : 0.25);
    }
    this.updateBuildings();
    this.updateWorldFX(dt);
    this.updateAudio(dt);
    this.updateVisibility(dt);
    this.updateDayVisuals();
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.syncHUD(false);
    }
    this.render();
  }

  private render() {
    const sc = this.zone === "world" ? this.scene : this.caveScene;
    this.renderer.render(sc, this.camera);
  }

  private titleCamera(dt: number) {
    this.titleAng += dt * 0.035;
    const R = 1190,
      a = this.titleAng;
    const h = 170 + Math.sin(a * 1.7) * 70;
    this.camera.position.set(Math.cos(a) * R, h, Math.sin(a) * R);
    this.camera.lookAt(0, 20 + Math.sin(a * 2.1) * 30, 0);
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.sky.position.copy(this.camera.position);
  }

  private updateDayVisuals() {
    if (this.zone === "world") {
      this.sky.position.copy(this.camera.position);
      for (const c of this.cloudSea) {
        c.mesh.position.x = Math.round(this.camera.position.x / c.step) * c.step + ((this.time * c.speed) % c.step);
        c.mesh.position.z = Math.round(this.camera.position.z / c.step) * c.step;
      }
    }
    // lantern
    const p = this.pl;
    const night = 1 - envState.day;
    if (this.screen !== "title" && this.screen !== "intro" && !p.dead) {
      if (this.zone === "cave") {
        SU.uLightRad.value = 24;
        SU.uLightCol.value.setRGB(1.0, 0.72, 0.42);
      } else {
        SU.uLightRad.value = night > 0.25 ? 14 * night : 0;
        SU.uLightCol.value.setRGB(1.0, 0.75, 0.45);
      }
      SU.uLightPos.value.set(p.pos.x, p.pos.y + 2.4, p.pos.z);
    } else SU.uLightRad.value = 0;
  }

  private updateVisibility(dt: number) {
    this.visT -= dt;
    if (this.visT > 0) return;
    this.visT = 0.15;
    const c = this.camera.position;
    const far = envState.fogFar * 1.02;
    if (this.zone === "world") {
      for (const ch of this.chunks) ch.mesh.visible = Math.hypot(ch.cx - c.x, ch.cz - c.z) - ch.r < far;
      for (const b of this.batches) {
        const lim = b.kind === "grass" || b.kind === "flower" ? 190 : far;
        b.mesh.visible = Math.hypot(b.cx - c.x, b.cz - c.z) - b.r < lim;
      }
    }
    for (const e of this.enemies) {
      if (e.zone !== this.zone) {
        e.rig.root.visible = false;
        continue;
      }
      if (!e.alive) continue;
      e.rig.root.visible = this.zone === "cave" ? true : Math.hypot(e.pos.x - c.x, e.pos.z - c.z) < far;
    }
  }

  // ------------------------------------------------------------------ player
  private placeRig() {
    const p = this.pl;
    this.rig.root.position.copy(p.pos);
    this.rig.root.rotation.set(0, p.yaw, 0);
    this.playerShadow.position.set(p.pos.x, p.pos.y + 0.08, p.pos.z);
  }

  private updateDead(dt: number) {
    const p = this.pl;
    p.deadT += dt;
    this.rig.root.rotation.x = -Math.min(1.5, p.deadT * 3);
    if (p.deadT > 3.2 && this.screen === "dead") {
      p.deadT = -100;
      this.respawnPlayer();
    }
  }

  private updatePlayer(dt: number) {
    const p = this.pl;
    if (p.dead) return;
    const K = this.keys;
    const down = (...c: string[]) => c.some((k) => K.has(k));
    const pr = (...c: string[]) => c.some((k) => this.pressed.has(k));
    // camera look
    const sens = 0.0024 * this.settings.sens;
    this.camYaw -= this.mouseDX * sens;
    this.camPitch += this.mouseDY * sens * (this.settings.invertY ? -1 : 1);
    this.mouseDX = this.mouseDY = 0;
    const kr = 2.2 * dt;
    if (K.has("ArrowLeft")) this.camYaw += kr;
    if (K.has("ArrowRight")) this.camYaw -= kr;
    if (K.has("ArrowUp")) this.camPitch -= kr * 0.7;
    if (K.has("ArrowDown")) this.camPitch += kr * 0.7;
    this.camPitch = clamp(this.camPitch, -0.3, 1.3);

    p.invuln -= dt;
    p.hurtT -= dt;
    p.coyote -= dt;
    p.comboT -= dt;
    p.staminaDelay -= dt;
    if (p.rolling > 0) p.rolling -= dt;
    if (p.attackT > 0) p.attackT -= dt;
    if (p.specialT > 0) p.specialT -= dt;
    p.safeT -= dt;
    this.combatT -= dt;

    // input vector
    let ix = (down("KeyD") ? 1 : 0) - (down("KeyA") ? 1 : 0);
    let iz = (down("KeyW") ? 1 : 0) - (down("KeyS") ? 1 : 0);
    const mag = Math.hypot(ix, iz);
    if (mag > 1) {
      ix /= mag;
      iz /= mag;
    }
    const fx = Math.sin(this.camYaw),
      fz = Math.cos(this.camYaw);
    const rx = -Math.cos(this.camYaw),
      rz = Math.sin(this.camYaw);
    const mx = fx * iz + rx * ix,
      mz = fz * iz + rz * ix;
    const moving = Math.hypot(mx, mz) > 0.1;

    // environment queries
    const gh = this.groundY(p.pos.x, p.pos.z, p.pos.y + 0.6);
    const wl = this.waterY(p.pos.x, p.pos.z);
    const depth = wl > -Infinity && gh > -Infinity ? wl - gh : wl > -Infinity ? 10 : 0;
    const wasSwim = p.swimming;
    p.swimming = wl > -Infinity && depth > 1.35 && p.pos.y < wl + 0.25;
    const wading = !p.swimming && wl > -Infinity && depth > 0.3 && p.pos.y < wl + 0.1;
    if (p.swimming && !wasSwim) {
      this.audio.sfx("splash");
      this.particles.burst(p.pos.x, wl + 0.2, p.pos.z, 18, 4, 0.7, 0.35, 0.8, 0.95, 1, 9, 1);
    }

    // actions
    const wantAttack = pr("KeyJ", "Mouse0");
    const wantDodge = pr("KeyK", "Mouse2", "ControlLeft");
    const wantSpecial = pr("KeyF");
    const wantJump = pr("Space");
    if (pr("KeyR")) this.quickHeal();
    if (pr("KeyE")) this.interact();

    // dodge
    if (wantDodge && p.rolling <= 0 && p.stamina >= 18 && !p.swimming && p.specialT <= 0) {
      p.rolling = 0.5;
      p.invuln = Math.max(p.invuln, 0.42);
      p.stamina -= 18;
      p.staminaDelay = 0.7;
      const dx = moving ? mx : Math.sin(p.yaw),
        dz = moving ? mz : Math.cos(p.yaw);
      const l = Math.hypot(dx, dz) || 1;
      p.rollDir = [dx / l, dz / l];
      p.yaw = Math.atan2(dx, dz);
      p.attackT = 0;
      p.combo = 0;
      this.audio.sfx("roll");
    }
    // attack
    if (wantAttack && p.rolling <= 0 && p.specialT <= 0) {
      if (p.attackT <= 0) this.startAttack(mx, mz, moving);
      else if (p.attackT < p.attackDur * 0.6) p.buffered = true;
    }
    if (p.attackT <= 0 && p.buffered && p.rolling <= 0) {
      p.buffered = false;
      this.startAttack(mx, mz, moving);
    }
    // attack hit frame
    if (p.attackT > 0 && !p.hitDone && p.attackDur - p.attackT > p.attackDur * 0.32) {
      p.hitDone = true;
      this.doSwordHit();
    }
    if (p.attackT <= 0 && p.comboT < 0) p.combo = 0;
    // special
    if (wantSpecial && p.sp >= 50 && p.specialT <= 0 && p.rolling <= 0) {
      p.sp -= 50;
      p.specialT = 0.7;
      p.invuln = Math.max(p.invuln, 0.7);
      p.attackT = 0;
      this.audio.sfx("special");
      this.doSpin();
    }

    // horizontal movement
    p.sprinting = down("ShiftLeft", "ShiftRight") && moving && p.stamina > 4 && p.grounded && !p.swimming && p.attackT <= 0;
    let speed = (p.sprinting ? 11.5 : 6.6) * this.speedMul();
    if (p.swimming) speed = 4.2 * this.speedMul();
    else if (wading) speed *= 0.78;
    if (p.attackT > 0 || p.specialT > 0) speed *= 0.3;
    if (p.grounded && !p.swimming) {
      const sl = this.zone === "world" ? this.world.slopeAt(p.pos.x, p.pos.z) : this.cave.slopeAt(p.pos.x, p.pos.z);
      speed *= clamp(1.25 - sl * 0.35, 0.5, 1);
    }
    let tvx = mx * speed,
      tvz = mz * speed;
    if (p.gliding) {
      const gs = 15;
      if (moving) {
        tvx = mx * gs;
        tvz = mz * gs;
      } else {
        tvx = Math.sin(p.yaw) * gs * 0.7;
        tvz = Math.cos(p.yaw) * gs * 0.7;
      }
    }
    if (p.rolling > 0) {
      const k = 1 - (0.5 - p.rolling) * 0.9;
      tvx = p.rollDir[0] * 15 * k;
      tvz = p.rollDir[1] * 15 * k;
    }
    const accel = p.rolling > 0 ? 200 : p.gliding ? 12 : p.grounded ? 55 : 14;
    p.vel.x = approach(p.vel.x, tvx, accel * dt);
    p.vel.z = approach(p.vel.z, tvz, accel * dt);
    // river current
    if (this.zone === "world" && (p.swimming || wading)) {
      const f = this.world.flowAt(p.pos.x, p.pos.z);
      if (f) {
        p.vel.x += f[0] * 7 * dt;
        p.vel.z += f[1] * 7 * dt;
      }
    }
    // facing
    if (p.rolling <= 0 && p.specialT <= 0 && (moving || p.gliding) && (p.attackT <= 0 || p.attackDur - p.attackT < 0.12)) {
      const want = moving ? Math.atan2(mx, mz) : p.yaw;
      p.yaw += clamp(angDiff(p.yaw, want), -16 * dt, 16 * dt);
    }

    // apply horizontal with collisions
    const hdist = Math.hypot(p.vel.x, p.vel.z) * dt;
    if (hdist > 0) {
      const tryMove = (nx: number, nz: number) => {
        const g2 = this.groundY(nx, nz, p.pos.y + 0.4);
        const dh = g2 - p.pos.y;
        if (g2 === -Infinity) return true;
        if (p.grounded) {
          if (dh > hdist * 2.2 + 0.3) return false;
        } else if (dh > 0.45) return false;
        return true;
      };
      let nx = p.pos.x + p.vel.x * dt,
        nz = p.pos.z + p.vel.z * dt;
      if (!tryMove(nx, nz)) {
        if (tryMove(nx, p.pos.z)) nz = p.pos.z;
        else if (tryMove(p.pos.x, nz)) nx = p.pos.x;
        else {
          nx = p.pos.x;
          nz = p.pos.z;
          p.vel.x *= 0.2;
          p.vel.z *= 0.2;
        }
      }
      p.pos.x = nx;
      p.pos.z = nz;
    }
    this.collide(p.pos, 0.45);
    if (this.zone === "world" && p.pos.y < 40) {
      // gentle nudge away from the rock when falling beside the rim
      const ed = this.world.edgeDist(p.pos.x, p.pos.z);
      if (p.pos.y < 0 && ed < 5 && ed > -14) {
        const l = Math.hypot(p.pos.x, p.pos.z) || 1;
        p.pos.x += (p.pos.x / l) * 6 * dt;
        p.pos.z += (p.pos.z / l) * 6 * dt;
      }
    }

    // vertical
    const g = this.groundY(p.pos.x, p.pos.z, p.pos.y + 0.6);
    let vy = p.vel.y;
    const wasGrounded = p.grounded;
    if (p.swimming) {
      const target = wl - 1.0;
      p.pos.y += (target - p.pos.y) * Math.min(1, dt * 7);
      vy = 0;
      p.grounded = false;
      p.gliding = false;
      if (wantJump) {
        vy = 9.5;
        p.pos.y += 0.3;
        p.swimming = false;
      }
    } else if (p.grounded) {
      if (wantJump && p.rolling <= 0) {
        vy = 11.6;
        p.grounded = false;
        p.coyote = 0;
        this.audio.sfx("jump");
      } else if (g === -Infinity || p.pos.y - g > 0.4 + hdist * 1.8) {
        p.grounded = false;
        p.coyote = 0.1;
        vy = Math.min(vy, 0);
      } else {
        p.pos.y = g;
        vy = 0;
      }
    } else {
      if (wantJump && p.coyote > 0) {
        vy = 11.6;
        p.coyote = 0;
        this.audio.sfx("jump");
      }
      const height = g === -Infinity ? 99 : p.pos.y - g;
      const holding = down("Space");
      const canGlide = this.zone === "world" && holding && vy < 1 && height > 3.2 && !p.swimming && p.rolling <= 0;
      if (canGlide && !p.gliding) {
        p.gliding = true;
        this.audio.sfx("glide");
      }
      if (!canGlide) p.gliding = false;
      if (p.gliding) vy = approach(vy, -4.3, 30 * dt);
      else vy -= 31 * dt;
      // updrafts
      if (this.zone === "world") {
        for (const u of this.world.updrafts) {
          const d = Math.hypot(p.pos.x - u.x, p.pos.z - u.z);
          if (d < u.r && p.pos.y > u.y0 && p.pos.y < u.y1) {
            vy = p.gliding ? approach(vy, 10.5, 36 * dt) : approach(vy, 4, 14 * dt);
            if (Math.random() < 0.2) this.particles.emit(p.pos.x + (Math.random() - 0.5) * 2, p.pos.y - 1, p.pos.z + (Math.random() - 0.5) * 2, 0, 8, 0, 0.8, 0.25, 0.8, 1, 1, 0.8, 0, 0);
          }
        }
      }
      p.pos.y += vy * dt;
      if (this.zone === "cave") {
        const ce = this.cave.ceilAt(p.pos.x, p.pos.z);
        if (p.pos.y + 1.9 > ce) {
          p.pos.y = ce - 1.9;
          vy = Math.min(vy, 0);
        }
      }
      if (g > -Infinity && p.pos.y <= g && vy <= 0) {
        p.pos.y = g;
        p.grounded = true;
        const impact = -p.vel.y;
        if (impact > 14 && !p.gliding) {
          this.audio.sfx("land");
          this.particles.burst(p.pos.x, p.pos.y + 0.2, p.pos.z, 8, 3, 0.5, 0.3, 0.7, 0.65, 0.5, 6);
          this.shake(Math.min(0.5, impact / 60));
          p.landT = 0.2;
        }
        if (impact > 31 && !p.gliding) {
          const dmg = Math.round((impact - 31) * 3.4);
          this.hurtPlayer(dmg, p.pos.x, p.pos.z, 0);
        }
        vy = 0;
        p.gliding = false;
      }
    }
    if (!p.gliding && this.rig.extra.glider) this.rig.extra.glider.visible = false;
    p.vel.y = vy;
    // stamina
    if (p.sprinting) {
      p.stamina -= 15 * dt;
      p.staminaDelay = 0.6;
    }
    if (p.staminaDelay <= 0 && !p.sprinting) p.stamina = Math.min(p.maxStamina, p.stamina + (p.grounded ? 30 : 12) * dt);
    p.stamina = Math.max(0, p.stamina);
    if (p.hp < p.maxHp && this.combatT <= 0) p.hp = Math.min(p.maxHp, p.hp + dt * 0.4);

    // void respawn
    if (p.pos.y < -275) {
      this.toast("You fell through the clouds...", "info");
      p.pos.copy(p.lastSafe);
      p.pos.y += 1;
      p.vel.set(0, 0, 0);
      p.hp -= p.maxHp * 0.2;
      this.fade(true);
      setTimeout(() => this.fade(false), 400);
      this.audio.sfx("hurt");
      if (p.hp <= 0) this.killPlayer();
    }
    if (p.grounded && !p.swimming && p.safeT <= 0 && this.zone === "world") {
      const ed = this.world.edgeDist(p.pos.x, p.pos.z);
      if (ed > 14 && !wading && this.world.slopeAt(p.pos.x, p.pos.z) < 0.9) {
        p.lastSafe.copy(p.pos);
        p.safeT = 0.6;
      }
    } else if (this.zone === "cave" && p.grounded && p.safeT <= 0 && !p.swimming) {
      p.lastSafe.copy(p.pos);
      p.safeT = 0.6;
    }

    // footsteps
    if (p.grounded && !p.swimming && Math.hypot(p.vel.x, p.vel.z) > 1.5 && p.rolling <= 0) {
      p.stepT += Math.hypot(p.vel.x, p.vel.z) * dt;
      if (p.stepT > (p.sprinting ? 3.6 : 2.7)) {
        p.stepT = 0;
        const surf = wading ? "stepWater" : this.zone === "cave" ? "stepStone" : this.world.roadAt(p.pos.x, p.pos.z) > 0.5 || this.world.biomeAt(p.pos.x, p.pos.z) === 3 ? "stepSand" : this.world.heightAt(p.pos.x, p.pos.z) > 90 ? "stepStone" : "stepGrass";
        this.audio.sfx(surf);
        if (wading) this.particles.burst(p.pos.x, wl + 0.1, p.pos.z, 4, 2.5, 0.4, 0.2, 0.8, 0.95, 1, 8, 1);
      }
    }
    if (wasGrounded !== p.grounded && !p.grounded) p.airT = 0;
    p.airT += dt;
    this.pressed.clear();
    this.animatePlayer(dt, moving, wading);
    this.placeRig();
    this.rig.root.position.y += p.swimming ? 0 : 0;
    this.playerShadow.visible = p.grounded && !p.swimming;
    this.playerShadow.position.set(p.pos.x, p.pos.y + 0.08, p.pos.z);
    this.playerShadow.scale.setScalar(1);
    if (p.hurtT > 0) setFlash(this.rig, p.hurtT * 1.5, 1, 0.2, 0.2);
    else if (p.invuln > 0 && p.rolling <= 0 && p.specialT <= 0) setFlash(this.rig, Math.sin(this.time * 40) > 0 ? 0.25 : 0, 1, 1, 1);
    else setFlash(this.rig, 0);
  }

  private startAttack(mx: number, mz: number, moving: boolean) {
    const p = this.pl;
    if (p.stamina < 4) return;
    p.combo = p.comboT > 0 && p.combo < 3 ? p.combo + 1 : 1;
    p.comboT = 0.9;
    p.attackDur = [0, 0.4, 0.4, 0.62][p.combo];
    p.attackT = p.attackDur;
    p.hitDone = false;
    p.buffered = false;
    p.stamina -= 7;
    p.staminaDelay = 0.6;
    // auto-aim
    let best: Enemy | null = null,
      bd = 7;
    const dirX = moving ? mx : Math.sin(p.yaw),
      dirZ = moving ? mz : Math.cos(p.yaw);
    for (const e of this.enemies) {
      if (!e.alive || e.zone !== this.zone) continue;
      const dx = e.pos.x - p.pos.x,
        dz = e.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz) - e.def.radius;
      if (d > bd) continue;
      const a = Math.abs(angDiff(Math.atan2(dirX, dirZ), Math.atan2(dx, dz)));
      if (a > 1.2) continue;
      bd = d;
      best = e;
    }
    if (best) p.yaw = Math.atan2(best.pos.x - p.pos.x, best.pos.z - p.pos.z);
    else if (moving) p.yaw = Math.atan2(mx, mz);
    const lunge = p.combo === 3 ? 8 : 5.5;
    p.vel.x += Math.sin(p.yaw) * lunge;
    p.vel.z += Math.cos(p.yaw) * lunge;
    this.audio.sfx(p.combo === 3 ? "swing3" : "swing");
    const tr = this.rig.extra.trail;
    tr.visible = true;
  }

  private doSwordHit() {
    const p = this.pl;
    const c = p.combo;
    const range = c === 3 ? 4.0 : 3.3;
    const arc = c === 3 ? 1.5 : 1.25;
    const mult = [0, 1, 1.1, 1.8][c];
    let hit = false;
    for (const e of this.enemies) {
      if (!e.alive || e.zone !== this.zone) continue;
      const dx = e.pos.x - p.pos.x,
        dz = e.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > range + e.def.radius * 0.8) continue;
      if (Math.abs(e.pos.y - p.pos.y) > 3 + e.rig.height * 0.5) continue;
      const a = Math.abs(angDiff(p.yaw, Math.atan2(dx, dz)));
      if (a > arc && d > e.def.radius + 0.9) continue;
      const crit = Math.random() < this.critChance();
      const dmg = this.atk() * mult * (0.88 + Math.random() * 0.24) * (crit ? this.critPower() : 1);
      e.hurt(this, dmg, dx, dz, c === 3 ? 12 : 6, crit);
      this.audio.sfx(crit ? "crit" : "hit");
      p.sp = Math.min(p.maxSp, p.sp + 6);
      hit = true;
      this.combatT = 6;
    }
    if (hit) {
      this.hitstop = c === 3 ? 0.09 : 0.05;
      this.shake(c === 3 ? 0.35 : 0.15);
    }
  }
  private doSpin() {
    const p = this.pl;
    this.shake(0.3);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      this.particles.emit(p.pos.x + Math.cos(a) * 1.2, p.pos.y + 1, p.pos.z + Math.sin(a) * 1.2, Math.cos(a) * 11, 0.5, Math.sin(a) * 11, 0.5, 0.35, 0.6, 0.95, 1, 1, 0, 0, 1.5);
    }
    for (const e of this.enemies) {
      if (!e.alive || e.zone !== this.zone) continue;
      const dx = e.pos.x - p.pos.x,
        dz = e.pos.z - p.pos.z;
      if (Math.hypot(dx, dz) > 5.6 + e.def.radius) continue;
      e.hurt(this, this.atk() * 2.2, dx, dz, 16, true);
      this.combatT = 6;
    }
    this.audio.sfx("crit");
  }

  private animatePlayer(dt: number, moving: boolean, wading: boolean) {
    const p = this.pl;
    const P = this.rig.parts;
    const body = this.rig.body;
    const speed = Math.hypot(p.vel.x, p.vel.z);
    p.landT = Math.max(0, p.landT - dt);
    const walkAmp = clamp(speed / 7, 0, 1.2);
    const ph = (this.time * (p.sprinting ? 13 : 9.5)) % TAU;
    const sw = Math.sin(ph) * 0.85 * walkAmp;
    // defaults
    body.rotation.set(0, 0, 0);
    body.position.set(0, 0, 0);
    P.torso.rotation.set(0, 0, 0);
    P.head.rotation.set(0, 0, 0);
    P.legL.rotation.set(0, 0, 0);
    P.legR.rotation.set(0, 0, 0);
    P.armL.rotation.set(0, 0, 0);
    P.armR.rotation.set(0, 0, 0);
    const glider = this.rig.extra.glider;
    glider.visible = p.gliding;
    const trail = this.rig.extra.trail as THREE.Mesh;
    const atkK = p.attackT > 0 ? 1 - p.attackT / p.attackDur : 0;
    if (p.attackT <= 0 && p.specialT <= 0) trail.visible = false;
    if (p.dead) {
      return;
    }
    if (p.specialT > 0) {
      const k = 1 - p.specialT / 0.7;
      body.rotation.y = k * TAU * 2;
      P.armR.rotation.x = -1.57;
      P.armL.rotation.x = -1.57;
      P.armR.rotation.z = -0.5;
      P.armL.rotation.z = 0.5;
      trail.visible = true;
      trail.rotation.set(0, k * TAU * 2, 0);
      trail.scale.set(1.4, 1, 1.4);
      (trail.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.7;
    } else if (p.rolling > 0) {
      const k = 1 - p.rolling / 0.5;
      body.rotation.x = k * TAU;
      body.position.y = 0.55;
      P.armL.rotation.x = -1.2;
      P.armR.rotation.x = -1.2;
      P.legL.rotation.x = -1.2;
      P.legR.rotation.x = -1.2;
    } else if (p.attackT > 0) {
      const c = p.combo;
      const e = atkK < 0.3 ? atkK / 0.3 : 1;
      const sw2 = atkK < 0.3 ? 0 : clamp((atkK - 0.3) / 0.35, 0, 1);
      const ease = sw2 * sw2 * (3 - 2 * sw2);
      if (c === 3) {
        P.armR.rotation.x = lerp(-0.3, -3.0, e) + ease * 2.8;
        P.armL.rotation.x = lerp(0, -2.4, e) + ease * 2.2;
        P.torso.rotation.x = lerp(0, -0.25, e) + ease * 0.6;
        body.position.y = 0.0;
      } else {
        const dir = c === 1 ? 1 : -1;
        P.armR.rotation.x = -1.4;
        P.armR.rotation.z = dir * lerp(-0.2, 1.1, e) - dir * ease * 2.2;
        P.torso.rotation.y = dir * lerp(0.2, 0.9, e) - dir * ease * 1.8;
        P.armL.rotation.x = -0.6;
      }
      P.legL.rotation.x = 0.5;
      P.legR.rotation.x = -0.4;
      trail.visible = atkK > 0.3 && atkK < 0.8;
      if (trail.visible) {
        const m = trail.material as THREE.ShaderMaterial;
        m.uniforms.uOpacity.value = 0.75 * (1 - Math.abs(atkK - 0.5) * 2.2);
        if (c === 3) trail.rotation.set(Math.PI / 2 * (1 - ease * 2), 0, 0);
        else trail.rotation.set(c === 1 ? 0.15 : -0.15, c === 1 ? 0 : 0, 0);
        trail.scale.set(1, 1, 1);
        trail.rotation.y = (c === 1 ? 1 : -1) * (ease - 0.5) * 1.0 * 0;
        if (c === 3) trail.position.set(0, 1.3, 0);
        else trail.position.set(0, 1.15, 0);
        trail.scale.x = c === 2 ? -1 : 1;
      }
    } else if (p.swimming) {
      body.rotation.x = 1.1;
      body.position.y = 0.35;
      const s2 = Math.sin(this.time * 6);
      P.armL.rotation.x = -2.4 + s2 * 0.8;
      P.armR.rotation.x = -2.4 - s2 * 0.8;
      P.legL.rotation.x = s2 * 0.5;
      P.legR.rotation.x = -s2 * 0.5;
      P.head.rotation.x = -0.9;
    } else if (p.gliding) {
      body.rotation.x = 0.35;
      P.armL.rotation.x = -3.0;
      P.armR.rotation.x = -3.0;
      P.armL.rotation.z = 0.25;
      P.armR.rotation.z = -0.25;
      P.legL.rotation.x = 0.2 + Math.sin(this.time * 5) * 0.08;
      P.legR.rotation.x = 0.35;
      glider.rotation.z = clamp(angDiff(p.yaw, Math.atan2(this.pl.vel.x, this.pl.vel.z)) * -0.5, -0.4, 0.4);
    } else if (!p.grounded) {
      const up = p.vel.y > 0;
      P.armL.rotation.x = up ? -2.6 : -1.0;
      P.armR.rotation.x = up ? -2.6 : -1.0;
      P.armL.rotation.z = 0.5;
      P.armR.rotation.z = -0.5;
      P.legL.rotation.x = up ? -0.6 : 0.5;
      P.legR.rotation.x = up ? 0.3 : -0.3;
    } else if (moving || speed > 1) {
      P.legL.rotation.x = sw;
      P.legR.rotation.x = -sw;
      P.armL.rotation.x = -sw * 0.9;
      P.armR.rotation.x = sw * 0.9 - 0.25;
      body.position.y = Math.abs(Math.cos(ph)) * 0.07 * walkAmp;
      body.rotation.x = p.sprinting ? 0.22 : 0.06;
      P.torso.rotation.y = Math.sin(ph) * 0.12 * walkAmp;
    } else {
      const b = Math.sin(this.time * 1.8);
      P.torso.position.y = 0.85 + b * 0.01;
      P.armL.rotation.x = b * 0.04;
      P.armR.rotation.x = -0.25 + b * 0.04;
      P.head.rotation.y = Math.sin(this.time * 0.5) * 0.2;
    }
    if (wading && p.grounded) body.position.y -= 0.12;
    if (p.landT > 0) body.position.y -= p.landT * 0.8;
    if (P.cape) P.cape.rotation.x = 0.12 + clamp(speed / 12, 0, 1) * 0.7 + (p.gliding ? 0.9 : 0) + (p.grounded ? 0 : Math.max(0, -p.vel.y) * 0.03) + Math.sin(this.time * 6) * 0.05 * (0.4 + speed * 0.1);
    void dt;
  }

  // ------------------------------------------------------------------ camera
  /** dollhouse view: hide a house's roof while the player is inside */
  private updateBuildings() {
    const p = this.pl.pos;
    for (const b of this.props.buildings) {
      const dx = p.x - b.x,
        dz = p.z - b.z;
      if (dx * dx + dz * dz > 95 * 95) {
        if (!b.roof.visible) b.roof.visible = true;
        continue;
      }
      const lx = dx * b.cs - dz * b.sn;
      const lz = dx * b.sn + dz * b.cs;
      const inside = Math.abs(lx) < b.w / 2 + 1.4 && Math.abs(lz) < b.d / 2 + 1.4 && p.y > b.y - 2.5 && p.y < b.y + 8;
      const vis = !inside;
      if (b.roof.visible !== vis) b.roof.visible = vis;
    }
  }

  private updateCamera(dt: number) {
    const p = this.pl;
    const cam = this.camera;
    if (this.screen === "menu") return;
    const tgt = new THREE.Vector3(p.pos.x, p.pos.y + (p.swimming ? 0.8 : 1.75), p.pos.z);
    const cp = Math.cos(this.camPitch),
      sp = Math.sin(this.camPitch);
    const dir = new THREE.Vector3(-Math.sin(this.camYaw) * cp, sp, -Math.cos(this.camYaw) * cp);
    const want = this.camDist * (p.gliding ? 1.45 : p.sprinting ? 1.1 : 1);
    // collision along the boom
    let limit = want;
    const steps = 10;
    for (let k = 1; k <= steps; k++) {
      const d = (want * k) / steps;
      const x = tgt.x + dir.x * d,
        y = tgt.y + dir.y * d,
        z = tgt.z + dir.z * d;
      const gy = this.groundY(x, z, y + 3);
      let blocked = gy > -Infinity && y < gy + 0.55;
      if (this.zone === "cave" && y > this.cave.ceilAt(x, z) - 0.4) blocked = true;
      if (blocked) {
        limit = Math.max(1.4, (want * (k - 1)) / steps - 0.2);
        break;
      }
    }
    this.camCur = limit < this.camCur ? limit : lerp(this.camCur, limit, Math.min(1, dt * 3));
    cam.position.set(tgt.x + dir.x * this.camCur, tgt.y + dir.y * this.camCur, tgt.z + dir.z * this.camCur);
    if (this.shakeAmt > 0.001) {
      cam.position.x += (Math.random() - 0.5) * this.shakeAmt * 0.9;
      cam.position.y += (Math.random() - 0.5) * this.shakeAmt * 0.9;
      cam.position.z += (Math.random() - 0.5) * this.shakeAmt * 0.9;
      this.shakeAmt *= Math.pow(0.02, dt);
    }
    cam.lookAt(tgt.x, tgt.y + 0.2, tgt.z);
    const wantFov = 62 + (p.sprinting ? 5 : 0) + (p.gliding ? 12 : 0);
    if (Math.abs(this.fovCur - wantFov) > 0.05) {
      this.fovCur = lerp(this.fovCur, wantFov, Math.min(1, dt * 4));
      cam.fov = this.fovCur;
      cam.updateProjectionMatrix();
      SU.uPointScale.value = (SU.uRes.value.y * 0.5) / Math.tan((cam.fov * Math.PI) / 360);
    }
    if (this.screen === "title") cam.fov = 58;
  }

  // ------------------------------------------------------------------ enemies & fx objects
  private updateEnemies(dt: number) {
    const p = this.pl.pos;
    let anyChase = false;
    for (const e of this.enemies) {
      if (e.zone !== this.zone) continue;
      const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z);
      if (!e.alive) {
        e.update(this, dt);
        continue;
      }
      if (d > 200 && e.state === "idle") continue;
      e.update(this, dt);
      if (e.state === "chase" || e.state === "windup" || e.state === "attack") {
        if (d < 40) anyChase = true;
      }
    }
    if (anyChase) this.combatT = Math.max(this.combatT, 4);
    // respawn dead enemies in other zone (so they come back)
    for (const e of this.enemies) if (e.zone !== this.zone && !e.alive && !e.def.boss && !e.def.elite) e.respawnT -= dt;
    if (this.boss && (!this.boss.alive || !this.boss.engaged)) this.boss = this.boss.alive ? null : null;
  }

  private updateFXObjects(dt: number) {
    const p = this.pl;
    // pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      if (k.zone !== this.zone) continue;
      k.t += dt;
      const g = this.groundY(k.pos.x, k.pos.z, k.pos.y + 1);
      k.vel.y -= 22 * dt;
      k.pos.addScaledVector(k.vel, dt);
      if (g > -Infinity && k.pos.y < g + 0.4) {
        k.pos.y = g + 0.4;
        k.vel.y = Math.abs(k.vel.y) * 0.35;
        k.vel.x *= 0.7;
        k.vel.z *= 0.7;
      }
      const dx = p.pos.x - k.pos.x,
        dy = p.pos.y + 1 - k.pos.y,
        dz = p.pos.z - k.pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (k.t > 0.5 && d < 6.5) {
        const s = 16 * dt;
        k.pos.x += (dx / d) * s;
        k.pos.y += (dy / d) * s;
        k.pos.z += (dz / d) * s;
        k.vel.set(0, 0, 0);
      }
      k.mesh.position.copy(k.pos);
      k.mesh.rotation.y += dt * 6;
      if (d < 1.3 && k.t > 0.3 && !p.dead) {
        p.gold += k.amount;
        this.audio.sfx("coin");
        this.sceneFor(k.zone).remove(k.mesh);
        this.pickups.splice(i, 1);
        this.toast(`+${k.amount} gold`, "gold");
      }
    }
    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.vel.y -= pr.grav * dt;
      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      pr.mesh.rotation.y += dt * 8;
      const c = hex(pr.color);
      if (Math.random() < 0.6) this.particles.emit(pr.pos.x, pr.pos.y, pr.pos.z, 0, 0, 0, 0.4, 0.4, c[0], c[1], c[2], 1, 0, 2);
      const g = this.groundY(pr.pos.x, pr.pos.z, pr.pos.y);
      const hitG = g > -Infinity && pr.pos.y < g + 0.2;
      const d = Math.hypot(pr.pos.x - p.pos.x, pr.pos.y - (p.pos.y + 1), pr.pos.z - p.pos.z);
      let dead = pr.life <= 0 || hitG;
      if (d < pr.radius + 0.6 && !p.dead) {
        this.hurtPlayer(pr.dmg, pr.pos.x - pr.vel.x * 0.1, pr.pos.z - pr.vel.z * 0.1, 6);
        dead = true;
      }
      if (dead) {
        this.particles.burst(pr.pos.x, pr.pos.y, pr.pos.z, 12, 5, 0.5, 0.3, c[0], c[1], c[2], 4);
        this.sceneFor(pr.zone).remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
    // shockwaves
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += w.speed * dt;
      w.mesh.scale.setScalar(w.r);
      (w.mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.85 * (1 - w.r / w.maxR);
      const g = this.groundY(w.x + 0, w.z, w.y);
      if (g > -Infinity) w.mesh.position.y = g + 0.5;
      const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
      if (!w.hit && Math.abs(d - w.r) < w.thick && p.pos.y < w.y + 2.0 && !p.dead) {
        w.hit = true;
        this.hurtPlayer(w.dmg, w.x, w.z, 9);
      }
      if (Math.random() < 0.9) {
        const a = Math.random() * TAU;
        this.particles.emit(w.x + Math.cos(a) * w.r, w.y + 0.4, w.z + Math.sin(a) * w.r, 0, 2.5, 0, 0.5, 0.45, 0.8, 0.5, 1, 0.8, 2, 0, 2);
      }
      if (w.r >= w.maxR) {
        this.sceneFor(w.zone).remove(w.mesh);
        this.waves.splice(i, 1);
      }
    }
    // telegraphs
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      t.t += dt;
      const k = t.t / t.delay;
      (t.mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.25 + 0.35 * Math.abs(Math.sin(t.t * 14));
      t.mesh.scale.setScalar(0.4 + 0.6 * Math.min(1, k));
      if (k >= 1) {
        this.particles.burst(t.x, t.mesh.position.y + 0.5, t.z, 30, 9, 0.8, 0.5, 0.85, 0.4, 1, 6);
        this.audio.sfx("boom");
        this.shake(0.25);
        if (Math.hypot(p.pos.x - t.x, p.pos.z - t.z) < t.r && p.pos.y < t.mesh.position.y + 2.5) this.hurtPlayer(t.dmg, t.x, t.z, 8);
        this.sceneFor(t.zone).remove(t.mesh);
        this.telegraphs.splice(i, 1);
      }
    }
    // interact visuals
    for (const it of this.inter) if (it.update && it.zone === this.zone && !it.done) it.update(dt, this.time);
    // beacons visuals
    for (const k of Object.keys(this.beacons)) {
      const b = this.beacons[k];
      if (b.lit) {
        b.flame.rotation.y += dt * 2;
        b.flame.scale.setScalar(1 + Math.sin(this.time * 9 + b.x) * 0.08);
      }
    }
    // chest/boss etc: boss bar
    void 0;
  }

  // ------------------------------------------------------------------ interaction
  private updateInteract(_dt: number) {
    const p = this.pl.pos;
    let best: Interactable | null = null,
      bd = 1e9;
    for (const it of this.inter) {
      if (it.zone !== this.zone || it.done) continue;
      const d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d > it.r || Math.abs(it.y - p.y) > 9) continue;
      if (it.auto) {
        if (it.kind === "portal" && this.fadeTimer <= 0 && this.screen === "play") {
          if (it.id === "portal_out" && p.z < 192) continue;
          it.use();
        } else if (it.kind === "shard") it.use();
        continue;
      }
      if (!it.prompt()) continue;
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    this.interactNear = best;
    this.fadeTimer = Math.max(0, this.fadeTimer - _dt);
    const prompt = best ? best.prompt() : null;
    if (store.get().prompt !== prompt) store.set({ prompt });
  }
  private interact() {
    if (this.interactNear) this.interactNear.use();
  }

  private restoreHeart() {
    this.flags.heart = true;
    this.event("heart");
    this.audio.sfx("heart");
    this.shake(1);
    const h = this.cave.heart;
    this.particles.burst(h.x, this.cave.floorAt(h.x, h.z) + 4, h.z, 200, 20, 3, 0.6, 0.85, 0.6, 1, -2);
    this.fade(true);
    setTimeout(() => {
      this.fade(false);
      this.ending();
    }, 1600);
  }
  private ending() {
    store.set({ endingText: "The Aether Heart blazes, and a great wind rolls up from the depths of Hollowdeep. Far above, three beacons answer. Aeloria shudders, and begins, slowly, to rise." });
    this.setScreen("ending");
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.wasLocked = false;
    this.save();
  }
  continueAfterEnding() {
    this.setScreen("play");
    this.requestLock();
    this.toast("The winds blow free. Keep exploring!", "info");
    this.changeZone("world");
  }

  private updateHints(dt: number) {
    if (!this.settings.hints) {
      if (store.get().hint) store.set({ hint: null });
      return;
    }
    this.hintT += dt;
    const hints = [
      [0, "WASD — move · Mouse — look"],
      [8, "SPACE — jump · hold to glide · E — interact"],
      [16, "J — attack · K — dodge roll · TAB — menu"],
    ] as const;
    let h: string | null = null;
    for (const [t, s] of hints) if (this.hintT >= t && this.hintT < t + 7) h = s;
    if (store.get().hint !== h) store.set({ hint: h });
  }

  // ------------------------------------------------------------------ ambient fx & audio
  private updateWorldFX(dt: number) {
    const cam = this.camera.position;
    const P = this.particles;
    const title = this.screen === "title" || this.screen === "intro";
    const E = this.emitAcc;
    if (this.zone === "world") {
      // waterfalls
      E.fall += dt;
      const fr = 1 / 40;
      let guard = 0;
      while (E.fall > fr && guard++ < 6) {
        E.fall -= fr;
        for (const f of this.falls) {
          const d = Math.hypot(f.x - cam.x, f.z - cam.z);
          if (d > (title ? 1300 : 650)) continue;
          const t = Math.random();
          const drop = 320 * t * t;
          const out = 2.2 + 13 * (1 - Math.exp(-drop / 18)) + 1 + Math.random() * 5;
          const side = (Math.random() - 0.5) * f.w * (1 + t);
          const x = f.x + f.dx * out - f.dz * side,
            z = f.z + f.dz * out + f.dx * side;
          const big = 1 + t * 4;
          P.emit(x, f.y - drop, z, f.dx * 2 + (Math.random() - 0.5) * 2, -1 + Math.random() * 3, f.dz * 2 + (Math.random() - 0.5) * 2, 1.6 + Math.random(), 0.9 * big, 1, 1, 1, 0.5, 0, 2, 0.5, 1.5);
        }
      }
      // fires
      E.fire += dt;
      if (E.fire > 1 / 30) {
        E.fire = 0;
        for (const em of this.props.emitters) {
          if (Math.abs(em.x - cam.x) > 110 || Math.abs(em.z - cam.z) > 110) continue;
          if (em.kind === "fire") {
            P.emit(em.x + (Math.random() - 0.5) * 0.5, em.y, em.z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4, 1.8 + Math.random(), (Math.random() - 0.5) * 0.4, 0.7, 0.34, 1, 0.55 + Math.random() * 0.4, 0.15, 1, -1.2, 0, 0.3);
            if (Math.random() < 0.15) P.emit(em.x, em.y + 0.8, em.z, 0.3, 1.5, 0.2, 2.2, 0.5, 0.35, 0.35, 0.38, 0.5, -0.5, 2, 0.4, 0.5);
          } else if (em.kind === "glow") {
            if (Math.random() < 0.25) P.emit(em.x + (Math.random() - 0.5) * 3, em.y + (Math.random() - 0.5) * 2, em.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 0.6, 0.6, (Math.random() - 0.5) * 0.6, 2.5, 0.3, 0.5, 0.95, 1, 0.9, 0, 2);
          }
        }
        for (const k of Object.keys(this.beacons)) {
          const b = this.beacons[k];
          if (!b.lit || Math.hypot(b.x - cam.x, b.z - cam.z) > 250) continue;
          for (let j = 0; j < 2; j++) P.emit(b.x + (Math.random() - 0.5) * 1.2, b.y + 0.5, b.z + (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1, 5 + Math.random() * 5, (Math.random() - 0.5) * 1, 1.6, 0.7, 0.6, 0.95, 1, 0.9, -1, 2, 0.2, 0.5);
        }
        for (const it of this.inter) if (it.kind === "shard" && !this.flags[it.id] && Math.hypot(it.x - cam.x, it.z - cam.z) < 300 && Math.random() < 0.35) P.emit(it.x + (Math.random() - 0.5) * 2, it.y + Math.random() * 2, it.z + (Math.random() - 0.5) * 2, 0, 1, 0, 1.4, 0.25, 0.6, 0.95, 1, 1, 0, 2);
      }
      // updraft streams
      E.draft += dt;
      if (E.draft > 0.04) {
        E.draft = 0;
        for (const u of this.world.updrafts) {
          if (Math.hypot(u.x - cam.x, u.z - cam.z) > 500) continue;
          const a = Math.random() * TAU,
            r = Math.sqrt(Math.random()) * u.r * 0.9;
          const y = lerp(u.y0, u.y1, Math.random() * 0.5) + (cam.y - 40) * 0;
          P.emit(u.x + Math.cos(a) * r, Math.max(y, cam.y - 80 + Math.random() * 120), u.z + Math.sin(a) * r, 0, 10 + Math.random() * 6, 0, 2.2, 0.55, 0.8, 0.95, 1, 0.55, 0, 2);
        }
      }
      // ambient motes / fireflies / snow
      E.amb += dt;
      if (E.amb > 0.08 && !title) {
        E.amb = 0;
        const night = 1 - envState.day;
        const ox = (Math.random() - 0.5) * 50,
          oz = (Math.random() - 0.5) * 50,
          oy = Math.random() * 10 - 2;
        const x = cam.x + ox,
          z = cam.z + oz;
        const gh = this.world.heightAt(x, z);
        const y = Math.max(gh + 0.5 + Math.random() * 5, cam.y - 4 + oy);
        if (gh > -20 && y - gh < 14) {
          if (night > 0.4 && this.world.weightsAt(x, z)[2] < 0.5) P.emit(x, y, z, (Math.random() - 0.5) * 1, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 1, 4, 0.2, 0.8, 1, 0.3, 1, 0, 2);
          else if (night < 0.4) P.emit(x, y, z, 0.5, 0.2, 0.2, 5, 0.1, 1, 0.98, 0.8, 0.6, 0, 0);
        }
        if (gh > 90 && this.world.weightsAt(cam.x, cam.z)[2] > 0.4) {
          for (let j = 0; j < 3; j++) P.emit(cam.x + (Math.random() - 0.5) * 60, cam.y + 14 + Math.random() * 8, cam.z + (Math.random() - 0.5) * 60, 2 + Math.random() * 2, -2.5, 1, 6, 0.14, 1, 1, 1, 0.9, 0, 0);
        }
      }
    } else {
      E.amb += dt;
      if (E.amb > 0.06) {
        E.amb = 0;
        const x = cam.x + (Math.random() - 0.5) * 36,
          z = cam.z + (Math.random() - 0.5) * 36;
        const f = this.cave.floorAt(x, z);
        const c = this.cave.ceilAt(x, z);
        if (this.cave.openAt(x, z) > 0.1 && c - f > 4) P.emit(x, f + 1 + Math.random() * Math.min(10, c - f - 2), z, (Math.random() - 0.5) * 0.6, 0.2, (Math.random() - 0.5) * 0.6, 5, 0.18, 0.5, 0.85, 1, 0.6, 0, 2);
      }
      E.fire += dt;
      if (E.fire > 0.1) {
        E.fire = 0;
        const L = this.cave.lights;
        for (let k = 0; k < 4; k++) {
          const l = L[Math.floor(Math.random() * L.length)];
          if (!l || Math.hypot(l.x - cam.x, l.z - cam.z) > 70) continue;
          P.emit(l.x + (Math.random() - 0.5) * 3, l.y + (Math.random() - 0.5) * 2, l.z + (Math.random() - 0.5) * 3, 0, 0.5, 0, 2.5, 0.25, l.c[0], l.c[1], l.c[2], 0.8, 0, 2);
        }
      }
    }
    P.update(dt);
  }

  private updateAudio(dt: number) {
    const a = this.audio;
    if (!a.ctx) return;
    const title = this.screen === "title" || this.screen === "intro";
    let mood: Mood = "day";
    if (title) mood = "title";
    else if (this.screen === "dead") mood = "none";
    else if (this.boss && this.boss.alive && this.boss.engaged) mood = "boss";
    else if (this.combatT > 0) mood = "combat";
    else if (this.zone === "cave") mood = "cave";
    else if (envState.day < 0.35) mood = "night";
    if (mood !== this.moodNow) {
      this.moodNow = mood;
      a.setMood(mood);
    }
    let water = 0;
    for (const f of this.falls) {
      const d = Math.hypot(f.x - this.camera.position.x, f.z - this.camera.position.z);
      water = Math.max(water, clamp(1 - d / 160, 0, 1));
    }
    if (this.zone === "world") {
      const wl = this.world.waterAt(this.pl.pos.x, this.pl.pos.z);
      if (wl > -Infinity) water = Math.max(water, 0.35);
      const dr = this.world.riverDistAt(this.pl.pos.x, this.pl.pos.z);
      if (dr < 30) water = Math.max(water, 0.4 * (1 - dr / 30));
    }
    const altitude = clamp((this.camera.position.y - 20) / 220, 0, 1);
    a.tick(dt, { wind: this.zone === "world" ? Math.max(altitude, this.pl.gliding ? 1 : 0) : 0, water, cave: this.zone === "cave", day: envState.day > 0.5, outdoors: this.zone === "world" && !title });
  }

  // ------------------------------------------------------------------ HUD sync
  syncHUD(force: boolean) {
    const p = this.pl;
    const s = store.get();
    const items: ItemView[] = Object.keys(this.inv)
      .filter((k) => this.inv[k] > 0 && ITEMS[k])
      .map((k) => ({ id: k, name: ITEMS[k].name, desc: ITEMS[k].desc, count: this.inv[k], kind: ITEMS[k].kind, equipped: p.weapon === k || p.armor === k }))
      .sort((a, b) => ["consumable", "weapon", "armor", "quest", "junk"].indexOf(a.kind) - ["consumable", "weapon", "armor", "quest", "junk"].indexOf(b.kind));
    const quests: QuestView[] = Object.keys(this.qs).map((id) => {
      const d = QUESTS[id];
      const q = this.qs[id];
      return { id, title: d.title, desc: d.desc, main: !!d.main, status: q.status, progress: Math.min(d.goal.count, this.questProgress(id)), count: d.goal.count, text: d.goal.text, giver: d.giver };
    });
    quests.sort((a, b) => Number(b.main) - Number(a.main) || (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0));
    const area = this.zone === "cave" ? "Hollowdeep" : this.screen === "title" ? "" : this.world.areaName(p.pos.x, p.pos.z);
    if (area !== this.lastArea && area && this.screen === "play") {
      this.lastArea = area;
      this.banner(area, this.zone === "cave" ? "The Cavern of Echoes" : "");
    }
    let target: { name: string; hp: number; max: number } | null = null;
    const lt = this.lastTarget;
    if (lt && lt.alive && this.time - lt.lastHitT < 6 && !lt.def.boss && lt.zone === this.zone) target = { name: lt.def.name, hp: Math.max(0, lt.hp), max: lt.maxHp };
    let boss: { name: string; hp: number; max: number } | null = null;
    if (this.boss && this.boss.alive && this.boss.engaged) boss = { name: this.boss.def.name, hp: Math.max(0, this.boss.hp), max: this.boss.maxHp };
    const patch = {
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      sp: Math.round(p.sp),
      stamina: Math.round(p.stamina),
      maxStamina: p.maxStamina,
      level: p.level,
      xp: p.xp,
      xpNext: this.xpNext(),
      gold: p.gold,
      maxSp: p.maxSp,
      str: p.stats.str,
      vit: p.stats.vit,
      agi: p.stats.agi,
      spi: p.stats.spi,
      statPoints: p.statPoints,
      crit: this.critChance(),
      critDmg: this.critPower(),
      spdMul: this.speedMul(),
      blessings: Object.keys(BLESSINGS)
        .filter((k) => this.flags[k])
        .map((k) => BLESSINGS[k]),
      hour: this.hour,
      area,
      zone: this.zone,
      weapon: ITEMS[p.weapon]?.name ?? "",
      armor: ITEMS[p.armor]?.name ?? "None",
      atk: Math.round(this.atk()),
      def: Math.round(this.defense()),
      target,
      boss,
      gliding: p.gliding,
      beacons: this.beaconsLit(),
      shards: this.inv.skyshard ?? 0,
      tracked: this.tracked,
      playTime: Math.floor(this.playTime),
      kills: this.kills,
    };
    // avoid redundant React work
    const changed = force || Object.keys(patch).some((k) => (patch as Record<string, unknown>)[k] !== (s as unknown as Record<string, unknown>)[k] && typeof (patch as Record<string, unknown>)[k] !== "object");
    const objChanged = JSON.stringify(target) !== JSON.stringify(s.target) || JSON.stringify(boss) !== JSON.stringify(s.boss);
    if (changed || objChanged) {
      store.set({ ...patch, ...(force ? { items, quests } : {}) });
    }
    if (force) store.set({ items, quests });
    if (this.screen === "dialogue" && force) this.syncDialogue();
  }

  // minimap / map helpers
  getMapInfo() {
    const p = this.pl.pos;
    const markers: { x: number; z: number; type: string; label: string; lit?: boolean }[] = [];
    if (this.zone === "world") {
      for (const l of this.world.locs) markers.push({ x: l.x, z: l.z, type: l.type, label: l.name });
      for (const k of Object.keys(this.beacons)) markers.push({ x: this.beacons[k].x, z: this.beacons[k].z, type: "beaconlit", label: "Wind Beacon", lit: this.beacons[k].lit });
      for (const is of ISLETS) markers.push({ x: is.x, z: is.z, type: "islet", label: is.name });
      for (const sh of this.props.shrines) markers.push({ x: sh.x, z: sh.z, type: "boss", label: sh.name });
      for (const rs of this.props.rests) markers.push({ x: rs.x, z: rs.z, type: "shrine", label: rs.name });
      for (const l of this.world.lakes) if (l.id === "crystal") markers.push({ x: l.x, z: l.z, type: "lake", label: l.name });
    } else {
      markers.push({ x: this.cave.portal.x, z: this.cave.portal.z - 6, type: "gate", label: "Exit" });
      markers.push({ x: this.cave.shrine.x, z: this.cave.shrine.z, type: "shrine", label: "Shrine" });
      markers.push({ x: this.cave.arena.x, z: this.cave.arena.z, type: "boss", label: "Warden's Arena" });
    }
    return { x: p.x, z: p.z, yaw: this.pl.yaw, camYaw: this.camYaw, zone: this.zone, markers, world: this.mapCanvas, cave: this.caveMap, half: this.zone === "world" ? WORLD.half : this.cave.half };
  }
  getCompassTargets() {
    const out: { x: number; z: number; label: string }[] = [];
    const t = this.tracked;
    const loc = (id: string) => this.world.locs.find((l) => l.id === id)!;
    if (!t) {
      if (!this.flags.met_mirel) out.push({ x: this.props.markers.elderDoor.x, z: this.props.markers.elderDoor.z, label: "Mirel" });
      return out;
    }
    if (t === "mq2") for (const k of Object.keys(this.beacons)) if (!this.beacons[k].lit) out.push({ x: this.beacons[k].x, z: this.beacons[k].z, label: "Beacon" });
    if (t === "mq3" || t === "mq4") {
      if (this.zone === "world") out.push({ x: this.props.markers.hollow.x, z: this.props.markers.hollow.z, label: "Hollowdeep" });
      else out.push({ x: this.cave.arena.x, z: this.cave.arena.z, label: t === "mq4" ? "Heart" : "Warden" });
    }
    const giver: Record<string, string> = { sq_wolf: "brann", sq_goblin: "odo", sq_shards: "pell", sq_glow: "wren", sq_golem: "dagna", sq_bones: "wanderer" };
    if (giver[t] && this.qs[t]?.status === "ready") {
      const n = this.npcs.find((q) => q.def.id === giver[t]);
      if (n) out.push({ x: n.pos.x, z: n.pos.z, label: n.def.name });
    }
    if (t === "sq_wolf" && this.qs[t]?.status === "active") out.push({ x: loc("haven").x - 150, z: loc("haven").z - 130, label: "Wolves" });
    if (t === "sq_goblin" && this.qs[t]?.status === "active") out.push({ x: loc("grimtooth").x, z: loc("grimtooth").z, label: "Grimtooth" });
    if (t === "sq_golem" && this.qs[t]?.status === "active") out.push({ x: loc("mesa_crown").x, z: loc("mesa_crown").z + 130, label: "Golems" });
    if (t === "sq_bones" && this.qs[t]?.status === "active") out.push({ x: loc("drowned").x, z: loc("drowned").z, label: "Skeletons" });
    if (t === "sq_shards" && this.qs[t]?.status === "active") for (const is of ISLETS) if (!this.flags["shard_" + is.id]) out.push({ x: is.x, z: is.z, label: is.name });
    return out;
  }
  setTracked(id: string | null) {
    this.tracked = id;
    this.syncHUD(true);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const [t, e, f, o] of this.handlers) t.removeEventListener(e, f, o);
    this.audio.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    this.dmgLayer.remove();
  }
}

let current: Game | null = null;
export function setGame(g: Game | null) {
  current = g;
}
export function getGame() {
  return current;
}
export { smoothstep };
