import * as THREE from "three";
import { EnemyDef, ENEMIES, NPCDef } from "./content";
import { Rig, buildGolem, buildHumanoid, buildSlime, buildWolf, buildBat, buildNPCRig, setFlash } from "./models";
import { Particles } from "./particles";
import { AudioEngine } from "./audio";
import { clamp, lerp } from "./noise";
import { hex } from "./geo";

export type Zone = "world" | "cave";

export interface GameAPI {
  pl: { pos: THREE.Vector3; dead: boolean; vel: THREE.Vector3 };
  zone: Zone;
  time: number;
  enemies: Enemy[];
  particles: Particles;
  audio: AudioEngine;
  groundY(x: number, z: number, y: number): number;
  groundYZ(zone: Zone, x: number, z: number, y: number): number;
  waterY(x: number, z: number): number;
  collide(p: { x: number; z: number }, r: number): void;
  hurtPlayer(dmg: number, fx: number, fz: number, knock: number): boolean;
  onEnemyHit(e: Enemy, dmg: number, crit: boolean): void;
  onEnemyKilled(e: Enemy): void;
  addShockwave(x: number, y: number, z: number, o: { maxR: number; speed: number; dmg: number; thick?: number; color?: number }): void;
  addProjectile(o: { x: number; y: number; z: number; vx: number; vy: number; vz: number; dmg: number; life?: number; color?: number; radius?: number; grav?: number }): void;
  addTelegraph(x: number, z: number, r: number, delay: number, dmg: number): void;
  spawnEnemy(kind: string, x: number, z: number, zone: Zone): Enemy;
  shake(a: number): void;
  bossEngaged(e: Enemy): void;
  bossDefeated(e: Enemy): void;
  sceneFor(z: Zone): THREE.Scene;
}

let ENEMY_ID = 1;
const angDiff = (a: number, b: number) => {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export type EState = "idle" | "chase" | "windup" | "attack" | "recover" | "stagger" | "return" | "dead";

export class Enemy {
  id = ENEMY_ID++;
  def: EnemyDef;
  rig: Rig;
  pos = new THREE.Vector3();
  home = new THREE.Vector3();
  yaw = Math.random() * 6.28;
  hp: number;
  maxHp: number;
  state: EState = "idle";
  t = 0;
  cd = 0.5;
  vy = 0;
  kx = 0;
  kz = 0;
  flash = 0;
  alive = true;
  deadT = 0;
  respawnT = 0;
  zone: Zone;
  wanderT = Math.random() * 3;
  wanderA = 0;
  walk = Math.random() * 6;
  speedNow = 0;
  hitDone = false;
  pattern = "";
  patN = 0;
  atkN = 0;
  hop = 0;
  engaged = false;
  lastHitT = -10;
  summonCd = 8;
  dashX = 0;
  dashZ = 0;
  uid: string;
  dormant = false;
  baseY = 0;

  constructor(def: EnemyDef, x: number, z: number, zone: Zone, g: GameAPI) {
    this.def = def;
    this.zone = zone;
    this.maxHp = def.hp;
    this.hp = def.hp;
    this.uid = def.id + "_" + this.id;
    switch (def.model) {
      case "slime":
        this.rig = buildSlime(def.colors[0], def.colors[1], def.scale);
        break;
      case "wolf":
        this.rig = buildWolf(def.colors[0], def.colors[1]);
        break;
      case "bat":
        this.rig = buildBat(def.colors[0], def.colors[1]);
        break;
      case "golem":
        this.rig = buildGolem(def.colors, def.scale, def.boss);
        break;
      case "warden":
        this.rig = buildGolem(def.colors, def.scale, true);
        break;
      default:
        if (def.id === "skeleton")
          this.rig = buildHumanoid({ skin: def.colors[0], hair: def.colors[0], shirt: def.colors[1], pants: def.colors[2], boots: def.colors[2], weapon: "rusty", scale: def.scale, eyes: 0xff5030, bony: true, bulk: 0.85 });
        else this.rig = buildHumanoid({ skin: def.colors[0], hair: 0x2a1a10, shirt: def.colors[1], pants: def.colors[2], weapon: "club", scale: def.scale, ears: true, eyes: 0xffe040, headScale: 1.25 });
    }
    this.pos.set(x, g.groundYZ(zone, x, z, 400), z);
    if (this.def.flying) this.pos.y += 2.5;
    this.home.copy(this.pos);
    this.rig.root.position.copy(this.pos);
    g.sceneFor(zone).add(this.rig.root);
  }

  dispose(g: GameAPI) {
    g.sceneFor(this.zone).remove(this.rig.root);
  }

  respawn(g: GameAPI) {
    this.hp = this.maxHp;
    this.alive = true;
    this.state = "idle";
    this.pos.copy(this.home);
    this.pos.y = g.groundYZ(this.zone, this.home.x, this.home.z, 400) + (this.def.flying ? 2.5 : 0);
    this.rig.root.visible = true;
    this.rig.root.scale.setScalar(1);
    this.engaged = false;
    this.deadT = 0;
  }

  hurt(g: GameAPI, dmg: number, dx: number, dz: number, knock: number, crit = false) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.flash = 1;
    this.lastHitT = g.time;
    const l = Math.hypot(dx, dz) || 1;
    const kr = this.def.boss ? 0.0 : this.def.elite ? 0.15 : this.def.model === "golem" ? 0.35 : 1;
    this.kx += (dx / l) * knock * kr;
    this.kz += (dz / l) * knock * kr;
    const s0 = this.state as EState;
    if (s0 === "idle" || s0 === "return") this.state = "chase";
    if (!this.def.boss && !this.def.elite && s0 !== "dead") {
      if (s0 === "windup" || s0 === "chase" || s0 === "idle" || s0 === "attack" || dmg > this.maxHp * 0.25) {
        this.state = "stagger";
        this.t = 0;
      }
    }
    // alert friends
    for (const o of g.enemies) {
      if (o !== this && o.alive && o.zone === this.zone && o.state === "idle" && o.def.family === this.def.family && Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < 16) o.state = "chase";
    }
    g.onEnemyHit(this, dmg, crit);
    if (this.hp <= 0) this.die(g);
  }

  die(g: GameAPI) {
    this.alive = false;
    this.state = "dead";
    this.deadT = 0;
    this.respawnT = this.def.elite || this.def.boss ? 1e9 : 150;
    const c = hex(this.def.colors[0]);
    g.particles.burst(this.pos.x, this.pos.y + this.rig.height * 0.5, this.pos.z, 26, 6, 0.9, 0.35, c[0], c[1], c[2], 8);
    g.particles.burst(this.pos.x, this.pos.y + this.rig.height * 0.5, this.pos.z, 12, 4, 0.7, 0.3, 1, 1, 0.8, 4);
    g.audio.sfx("die");
    if (this.def.boss) g.bossDefeated(this);
    g.onEnemyKilled(this);
  }

  private face(tx: number, tz: number, dt: number, rate = 9) {
    const want = Math.atan2(tx - this.pos.x, tz - this.pos.z);
    this.yaw += clamp(angDiff(this.yaw, want), -rate * dt, rate * dt);
  }

  private step(g: GameAPI, dirx: number, dirz: number, speed: number, dt: number, ignoreSteep = false) {
    const l = Math.hypot(dirx, dirz);
    if (l < 1e-4 || speed <= 0) return;
    const sx = (dirx / l) * speed * dt,
      sz = (dirz / l) * speed * dt;
    const nx = this.pos.x + sx,
      nz = this.pos.z + sz;
    if (this.def.flying) {
      this.pos.x = nx;
      this.pos.z = nz;
      return;
    }
    const gy = g.groundY(nx, nz, this.pos.y + 1);
    if (gy === -Infinity) return;
    if (!ignoreSteep && gy - this.pos.y > Math.hypot(sx, sz) * 2.0 + 0.35) return;
    const wl = g.waterY(nx, nz);
    if (wl > gy + 1.0) return;
    this.pos.x = nx;
    this.pos.z = nz;
  }

  update(g: GameAPI, dt: number) {
    const def = this.def;
    const root = this.rig.root;
    if (!this.alive) {
      this.deadT += dt;
      const k = clamp(this.deadT / 0.7, 0, 1);
      root.scale.setScalar(Math.max(0.001, 1 - k));
      root.rotation.y += dt * 8;
      this.respawnT -= dt;
      if (k >= 1) root.visible = false;
      if (this.respawnT < 0 && !def.boss && !def.elite) {
        const d = Math.hypot(g.pl.pos.x - this.home.x, g.pl.pos.z - this.home.z);
        if (d > 110 || this.zone !== g.zone) this.respawn(g);
      }
      return;
    }
    this.t += dt;
    this.cd -= dt;
    this.flash = Math.max(0, this.flash - dt * 4);
    setFlash(this.rig, this.flash * 0.7, 1, 1, 1);
    const pl = g.pl.pos;
    const dx = pl.x - this.pos.x,
      dz = pl.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const alivePl = !g.pl.dead;
    let moving = 0;

    // knockback
    if (Math.abs(this.kx) + Math.abs(this.kz) > 0.05) {
      this.step(g, this.kx, this.kz, Math.hypot(this.kx, this.kz), dt, true);
      const d = Math.pow(0.002, dt);
      this.kx *= d;
      this.kz *= d;
    }

    if (def.ai === "boss") {
      this.bossAI(g, dt, dx, dz, dist, alivePl);
    } else
      switch (this.state) {
        case "idle": {
          this.wanderT -= dt;
          if (this.wanderT < 0) {
            this.wanderT = 2 + Math.random() * 3;
            this.wanderA = Math.random() < 0.4 ? -1 : Math.random() * 6.28;
          }
          if (this.wanderA >= 0 && def.ai !== "slime") {
            const hx = this.home.x - this.pos.x,
              hz = this.home.z - this.pos.z;
            if (Math.hypot(hx, hz) < 8) {
              this.step(g, Math.sin(this.wanderA), Math.cos(this.wanderA), def.speed * 0.3, dt);
              moving = def.speed * 0.3;
              this.yaw += clamp(angDiff(this.yaw, this.wanderA), -3 * dt, 3 * dt);
            } else this.wanderA = Math.atan2(hx, hz);
          }
          if (alivePl && dist < def.aggro * (g.zone === "cave" ? 0.8 : 1) && Math.abs(pl.y - this.pos.y) < 22) {
            this.state = "chase";
            this.t = 0;
            for (const o of g.enemies) if (o !== this && o.alive && o.zone === this.zone && o.state === "idle" && o.def.family === def.family && Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < 14) o.state = "chase";
          }
          break;
        }
        case "chase": {
          if (!alivePl || dist > def.aggro * 2.4 || Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z) > 85) {
            this.state = "return";
            break;
          }
          this.face(pl.x, pl.z, dt);
          const sp = def.speed;
          if (def.ai === "wolf" && dist < 8 && this.cd > 0.2) {
            // circle
            const s = Math.sin(g.time * 0.7 + this.id) > 0 ? 1 : -1;
            this.step(g, Math.cos(this.yaw) * s * 1 + Math.sin(this.yaw) * (dist > 4 ? 0.4 : -0.3), -Math.sin(this.yaw) * s + Math.cos(this.yaw) * (dist > 4 ? 0.4 : -0.3), sp * 0.7, dt);
            moving = sp * 0.7;
          } else if (def.ai === "slime") {
            this.hop += dt / 0.7;
            if (this.hop > 1) this.hop = 0;
            if (this.hop < 0.55) {
              this.step(g, dx, dz, sp, dt);
              moving = sp;
            }
          } else if (def.ai === "bat") {
            const orbit = dist < 7 ? 1 : 0;
            this.step(g, dx + (orbit ? -dz * 0.9 : 0), dz + (orbit ? dx * 0.9 : 0), sp * 0.8, dt);
            moving = sp;
          } else if (dist > def.range * 0.85) {
            this.step(g, dx, dz, sp, dt);
            moving = sp;
          }
          if (dist < def.range * (def.ai === "wolf" ? 2.3 : 0.95) && this.cd <= 0 && Math.abs(pl.y - this.pos.y) < 3.5) {
            this.state = "windup";
            this.t = 0;
            this.hitDone = false;
          }
          break;
        }
        case "windup": {
          if (this.t < def.windup * 0.75) this.face(pl.x, pl.z, dt, 12);
          if (def.ai === "wolf") this.step(g, -Math.sin(this.yaw), -Math.cos(this.yaw), 1.2, dt);
          if (this.t >= def.windup * (def.elite && this.atkN % 3 === 2 ? 1.5 : 1)) {
            this.state = "attack";
            this.t = 0;
            this.hitDone = false;
            this.atkN++;
            this.dashX = Math.sin(this.yaw);
            this.dashZ = Math.cos(this.yaw);
            if (def.ai === "golem") this.slam(g);
            else if (def.ai !== "wolf" && def.ai !== "slime" && def.ai !== "bat") {
              // plain melee swing
              this.meleeHit(g, def.range + 0.9, def.dmg, 1.0);
            }
            g.audio.sfx("swing");
          }
          break;
        }
        case "attack": {
          if (def.ai === "wolf") {
            this.step(g, this.dashX, this.dashZ, 13, dt);
            moving = 13;
            if (!this.hitDone && dist < 1.9 + 0.5) {
              this.hitDone = true;
              g.hurtPlayer(def.dmg, this.pos.x, this.pos.z, 7);
            }
            if (this.t > 0.38) this.endAttack();
          } else if (def.ai === "slime") {
            this.step(g, this.dashX, this.dashZ, 7.5, dt);
            moving = 7.5;
            if (!this.hitDone && dist < 1.8) {
              this.hitDone = true;
              g.hurtPlayer(def.dmg, this.pos.x, this.pos.z, 6);
            }
            if (this.t > 0.5) this.endAttack();
          } else if (def.ai === "bat") {
            this.step(g, dx, dz, 14, dt);
            moving = 14;
            if (!this.hitDone && dist < 1.6 && Math.abs(pl.y + 1 - this.pos.y) < 1.8) {
              this.hitDone = true;
              g.hurtPlayer(def.dmg, this.pos.x, this.pos.z, 4);
            }
            if (this.t > 0.7) this.endAttack();
          } else if (this.t > (def.ai === "golem" ? 0.55 : 0.35)) this.endAttack();
          break;
        }
        case "recover": {
          if (this.t > 0.45) {
            this.state = "chase";
            this.t = 0;
          }
          break;
        }
        case "stagger": {
          if (this.t > 0.38) {
            this.state = "chase";
            this.t = 0;
            this.cd = Math.max(this.cd, 0.4);
          }
          break;
        }
        case "return": {
          const hx = this.home.x - this.pos.x,
            hz = this.home.z - this.pos.z;
          const hd = Math.hypot(hx, hz);
          this.yaw += clamp(angDiff(this.yaw, Math.atan2(hx, hz)), -8 * dt, 8 * dt);
          this.step(g, hx, hz, def.speed * 0.9, dt);
          moving = def.speed * 0.9;
          this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.15 * dt);
          if (hd < 2) this.state = "idle";
          if (alivePl && dist < def.aggro * 0.7 && hd < 30) this.state = "chase";
          break;
        }
      }

    // collision & ground
    g.collide(this.pos, def.radius * (this.rig.root.scale.x > 0 ? 1 : 1) * (def.model === "golem" || def.model === "warden" ? 0.6 : 0.8));
    if (def.flying) {
      const gy = g.groundY(this.pos.x, this.pos.z, this.pos.y);
      let ty = (gy === -Infinity ? this.home.y : gy) + 2.6 + Math.sin(g.time * 2 + this.id) * 0.5;
      if (this.state === "attack" || this.state === "windup") ty = Math.max(pl.y + 1.0, ty - 1.4);
      if (g.zone === "cave" && gy !== -Infinity) ty = Math.min(ty, gy + 9);
      this.pos.y = lerp(this.pos.y, ty, Math.min(1, dt * 4));
    } else {
      const gy = g.groundY(this.pos.x, this.pos.z, this.pos.y + 1);
      if (gy === -Infinity) {
        this.vy -= 30 * dt;
        this.pos.y += this.vy * dt;
        if (this.pos.y < -300) this.hp = 0;
      } else if (this.pos.y > gy + 0.05) {
        this.vy -= 30 * dt;
        this.pos.y = Math.max(gy, this.pos.y + this.vy * dt);
        if (this.pos.y === gy) this.vy = 0;
      } else {
        this.vy = 0;
        this.pos.y = Math.min(gy, this.pos.y + 14 * dt);
        if (gy - this.pos.y > 2) this.pos.y = gy;
      }
    }
    this.speedNow = lerp(this.speedNow, moving, Math.min(1, dt * 8));
    this.animate(dt);
    root.position.copy(this.pos);
    if (def.ai === "slime") root.position.y += Math.abs(Math.sin(this.hop * Math.PI)) * (this.state === "chase" ? 0.9 : 0);
    root.rotation.y = this.yaw;
  }

  private endAttack() {
    this.state = "recover";
    this.t = 0;
    this.cd = this.def.cooldown * (0.85 + Math.random() * 0.4);
  }

  private meleeHit(g: GameAPI, reach: number, dmg: number, knock: number) {
    const pl = g.pl.pos;
    const dx = pl.x - this.pos.x,
      dz = pl.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > reach + 0.4 || Math.abs(pl.y - this.pos.y) > 3.2) return false;
    const a = Math.abs(angDiff(this.yaw, Math.atan2(dx, dz)));
    if (a > 1.3) return false;
    return g.hurtPlayer(dmg, this.pos.x, this.pos.z, 6 * knock);
  }

  private slam(g: GameAPI) {
    const def = this.def;
    const sc = def.scale * 0.62;
    const fx = this.pos.x + Math.sin(this.yaw) * 2.6 * sc,
      fz = this.pos.z + Math.cos(this.yaw) * 2.6 * sc;
    const pl = g.pl.pos;
    const d = Math.hypot(pl.x - fx, pl.z - fz);
    const R = 2.9 * sc + 1.2;
    g.particles.burst(fx, this.pos.y + 0.4, fz, 22, 7, 0.8, 0.5, 0.6, 0.55, 0.5, 9);
    g.shake(def.elite ? 0.5 : 0.28);
    g.audio.sfx("boom");
    if (d < R && Math.abs(pl.y - this.pos.y) < 3) g.hurtPlayer(def.dmg, this.pos.x, this.pos.z, 9);
    if (def.elite && this.atkN % 3 === 0) g.addShockwave(this.pos.x, this.pos.y, this.pos.z, { maxR: 15, speed: 13, dmg: def.dmg * 0.6, color: def.colors[2] });
  }

  // ------------------------------------------------------------ boss
  private bossAI(g: GameAPI, dt: number, dx: number, dz: number, dist: number, alivePl: boolean) {
    const def = this.def;
    const pl = g.pl.pos;
    const frac = this.hp / this.maxHp;
    const phase = frac > 0.6 ? 1 : frac > 0.3 ? 2 : 3;
    const spd = def.speed * (1 + (phase - 1) * 0.18);
    const ax = g.zone === "cave" ? this.home.x : this.home.x,
      az = this.home.z;
    const fromHome = Math.hypot(pl.x - ax, pl.z - az);
    this.summonCd -= dt;
    switch (this.state) {
      case "idle":
        if (alivePl && fromHome < 56 && dist < 46) {
          this.state = "chase";
          this.engaged = true;
          this.t = 0;
          g.audio.sfx("roar");
          g.shake(0.6);
          g.bossEngaged(this);
        }
        break;
      case "chase": {
        if (!alivePl || fromHome > 90) {
          this.state = "return";
          this.engaged = false;
          break;
        }
        this.face(pl.x, pl.z, dt, 5);
        if (dist > 6.5) this.step(g, dx, dz, spd, dt);
        this.speedNow = spd;
        if (this.t > (phase === 3 ? 0.8 : 1.4) && this.cd <= 0) {
          const r = Math.random();
          this.patN++;
          if (dist < 10) this.pattern = r < 0.55 ? "swipe" : "slam";
          else if (r < 0.3) this.pattern = "shards";
          else if (r < 0.55) this.pattern = "charge";
          else if (r < 0.8 && phase >= 2) this.pattern = "rain";
          else this.pattern = "slam";
          if (phase >= 2 && this.summonCd < 0 && g.enemies.filter((e) => e.alive && e.def.id === "bat" && e.zone === this.zone).length < 3) {
            this.pattern = "summon";
            this.summonCd = 24;
          }
          this.state = "windup";
          this.t = 0;
          this.hitDone = false;
        }
        break;
      }
      case "windup": {
        const dur = { swipe: 0.8, slam: 1.1, shards: 0.9, charge: 1.0, rain: 0.8, summon: 1.3 }[this.pattern] ?? 0.9;
        const k = phase === 3 ? 0.75 : 1;
        if (this.pattern !== "slam") this.face(pl.x, pl.z, dt, 7);
        if (this.t > dur * k) {
          this.state = "attack";
          this.t = 0;
          this.dashX = Math.sin(this.yaw);
          this.dashZ = Math.cos(this.yaw);
          this.bossStrike(g, phase);
        }
        break;
      }
      case "attack": {
        if (this.pattern === "charge") {
          this.step(g, this.dashX, this.dashZ, 22, dt, true);
          this.speedNow = 22;
          if (!this.hitDone && dist < 5.5) {
            this.hitDone = true;
            g.hurtPlayer(def.dmg * 1.1, this.pos.x, this.pos.z, 12);
          }
          if (this.t > 0.85) this.bossEnd(phase);
        } else if (this.t > 0.5) this.bossEnd(phase);
        break;
      }
      case "recover":
        if (this.t > 0.9 - phase * 0.15) {
          this.state = "chase";
          this.t = 0;
        }
        break;
      case "return": {
        const hx = this.home.x - this.pos.x,
          hz = this.home.z - this.pos.z;
        this.face(this.home.x, this.home.z, dt);
        this.step(g, hx, hz, 8, dt);
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.1 * dt);
        if (Math.hypot(hx, hz) < 3) this.state = "idle";
        break;
      }
      case "stagger":
        this.state = "chase";
        break;
    }
  }

  private bossEnd(phase: number) {
    this.state = "recover";
    this.t = 0;
    this.cd = 0.6 - phase * 0.1;
  }

  private bossStrike(g: GameAPI, phase: number) {
    const def = this.def;
    const pl = g.pl.pos;
    switch (this.pattern) {
      case "swipe": {
        const dx = pl.x - this.pos.x,
          dz = pl.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 10 && Math.abs(angDiff(this.yaw, Math.atan2(dx, dz))) < 1.2) g.hurtPlayer(def.dmg, this.pos.x, this.pos.z, 11);
        g.particles.burst(this.pos.x + Math.sin(this.yaw) * 5, this.pos.y + 1, this.pos.z + Math.cos(this.yaw) * 5, 24, 8, 0.7, 0.5, 0.8, 0.4, 1, 3);
        g.audio.sfx("swing3");
        g.shake(0.3);
        break;
      }
      case "slam":
        g.addShockwave(this.pos.x, this.pos.y, this.pos.z, { maxR: 30, speed: 17, dmg: def.dmg * 0.9, color: 0xd070ff });
        if (phase >= 3) setTimeout(() => g.addShockwave(this.pos.x, this.pos.y, this.pos.z, { maxR: 30, speed: 17, dmg: def.dmg * 0.9, color: 0xff70d0 }), 650);
        g.audio.sfx("boom");
        g.shake(0.8);
        break;
      case "shards": {
        const n = phase === 1 ? 5 : phase === 2 ? 7 : 9;
        const base = Math.atan2(pl.x - this.pos.x, pl.z - this.pos.z);
        for (let i = 0; i < n; i++) {
          const a = base + (i - (n - 1) / 2) * 0.2;
          g.addProjectile({ x: this.pos.x + Math.sin(a) * 3, y: this.pos.y + 4.4, z: this.pos.z + Math.cos(a) * 3, vx: Math.sin(a) * 24, vy: -1.5, vz: Math.cos(a) * 24, dmg: def.dmg * 0.55, life: 3, color: 0xd070ff, radius: 1.0 });
        }
        g.audio.sfx("special");
        break;
      }
      case "charge":
        g.audio.sfx("roar");
        break;
      case "rain": {
        const n = phase === 2 ? 7 : 10;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28,
            r = i === 0 ? 0 : 3 + Math.random() * 11;
          g.addTelegraph(pl.x + Math.cos(a) * r, pl.z + Math.sin(a) * r, 3.4, 0.9 + i * 0.12, def.dmg * 0.65);
        }
        break;
      }
      case "summon": {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * 6.28;
          g.spawnEnemy("bat", this.pos.x + Math.cos(a) * 8, this.pos.z + Math.sin(a) * 8, this.zone).state = "chase";
        }
        g.particles.burst(this.pos.x, this.pos.y + 3, this.pos.z, 40, 9, 1.0, 0.5, 0.7, 0.3, 1, 0);
        g.audio.sfx("roar");
        g.shake(0.4);
        break;
      }
    }
  }

  // ------------------------------------------------------------ animation
  private animate(dt: number) {
    const p = this.rig.parts;
    const def = this.def;
    this.walk += this.speedNow * dt * (def.model === "golem" || def.model === "warden" ? 0.9 : 1.5);
    const amp = clamp(this.speedNow / 4, 0, 1);
    const sw = Math.sin(this.walk) * 0.8 * amp;
    const windK = this.state === "windup" ? clamp(this.t / Math.max(0.1, def.windup), 0, 1) : 0;
    const atkK = this.state === "attack" ? clamp(this.t / 0.3, 0, 1) : 0;
    const flashW = this.state === "windup" ? 0.35 + 0.35 * Math.sin(this.t * 30) : 0;
    if (this.state === "windup") setFlash(this.rig, flashW * 0.6, 1, 0.8, 0.1);
    switch (def.model) {
      case "humanoid":
      case "golem":
      case "warden": {
        if (p.legL) p.legL.rotation.x = sw;
        if (p.legR) p.legR.rotation.x = -sw;
        const heavy = def.model !== "humanoid";
        if (heavy) {
          const raise = this.state === "windup" ? -2.7 * windK : this.state === "attack" ? -2.7 + 2.5 * atkK : 0;
          const pat = this.pattern;
          if (p.armL) p.armL.rotation.x = this.state === "windup" || this.state === "attack" ? raise : -sw * 0.5;
          if (p.armR) p.armR.rotation.x = this.state === "windup" || this.state === "attack" ? raise * (pat === "swipe" ? 0.6 : 1) : sw * 0.5;
          if (p.torso) {
            p.torso.rotation.x = this.state === "windup" ? -0.25 * windK : this.state === "attack" ? 0.3 * atkK : 0;
            p.torso.position.y = 0.9 + Math.sin(this.walk * 2) * 0.03 * amp;
          }
          if (p.head) p.head.rotation.y = Math.sin(this.t * 0.7) * 0.2;
        } else {
          if (p.armL) p.armL.rotation.x = -sw * 0.9;
          const raise = this.state === "windup" ? -2.5 * windK : this.state === "attack" ? -2.5 + 2.3 * atkK : sw * 0.9;
          if (p.armR) p.armR.rotation.x = raise;
          if (p.torso) p.torso.rotation.y = this.state === "windup" ? 0.4 * windK : 0;
        }
        break;
      }
      case "wolf": {
        const gal = Math.sin(this.walk * 1.3) * 0.9 * amp;
        if (p.legFL) p.legFL.rotation.x = gal;
        if (p.legFR) p.legFR.rotation.x = gal * 0.8;
        if (p.legBL) p.legBL.rotation.x = -gal;
        if (p.legBR) p.legBR.rotation.x = -gal * 0.8;
        if (p.tail) p.tail.rotation.y = Math.sin(g_time(this)) * 0.4;
        this.rig.body.position.y = this.state === "windup" ? -0.18 * windK : 0;
        this.rig.body.rotation.x = this.state === "attack" ? -0.35 : this.state === "windup" ? 0.2 * windK : 0;
        if (p.head) p.head.rotation.x = this.state === "windup" ? 0.5 * windK : Math.sin(this.walk) * 0.08;
        break;
      }
      case "slime": {
        const idle = 1 + Math.sin(this.t * 3 + this.id) * 0.06;
        let sy = idle,
          sxz = 1 / Math.sqrt(idle);
        if (this.state === "windup") {
          sy = 1 - 0.45 * windK;
          sxz = 1 + 0.3 * windK;
        } else if (this.state === "attack") {
          sy = 1.35;
          sxz = 0.85;
        } else if (this.state === "chase") {
          const h = this.hop;
          sy = h < 0.55 ? 1 + 0.25 * Math.sin(h * Math.PI * 1.8) : 0.82 + (h - 0.55) * 0.4;
          sxz = 1 / Math.sqrt(sy);
        }
        this.rig.body.scale.set(sxz, sy, sxz);
        break;
      }
      case "bat": {
        const f = Math.sin(this.t * 22) * 0.9;
        if (p.wl) p.wl.rotation.z = f;
        if (p.wr) p.wr.rotation.z = -f;
        this.rig.body.rotation.x = this.state === "attack" ? 0.7 : 0.1;
        break;
      }
    }
  }
}
function g_time(e: Enemy) {
  return e.t * 6 + e.id;
}

// ------------------------------------------------------------------ NPC
export class NPC {
  rig: Rig;
  pos = new THREE.Vector3();
  yaw: number;
  t = Math.random() * 10;
  def: NPCDef;
  baseYaw: number;
  constructor(def: NPCDef, x: number, y: number, z: number, yaw: number, scene: THREE.Scene) {
    this.def = def;
    this.rig = buildNPCRig(def.look);
    this.pos.set(x, y, z);
    this.yaw = yaw;
    this.baseYaw = yaw;
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = yaw;
    scene.add(this.rig.root);
  }
  update(dt: number, px: number, pz: number) {
    this.t += dt;
    const dx = px - this.pos.x,
      dz = pz - this.pos.z;
    const d = Math.hypot(dx, dz);
    let target = this.baseYaw;
    if (d < 9) target = Math.atan2(dx, dz);
    this.yaw += clamp(angDiff(this.yaw, target), -3 * dt, 3 * dt);
    this.rig.root.rotation.y = this.yaw;
    const p = this.rig.parts;
    p.torso.position.y = 0.85 + Math.sin(this.t * 1.6) * 0.012;
    p.armL.rotation.x = Math.sin(this.t * 1.3) * 0.04;
    p.armR.rotation.x = Math.sin(this.t * 1.3 + 1) * 0.04 + (d < 9 ? -0.15 : 0);
    if (p.head) p.head.rotation.y = d < 9 ? clamp(angDiff(this.yaw, Math.atan2(dx, dz)), -0.6, 0.6) : Math.sin(this.t * 0.4) * 0.25;
    if (p.cape) p.cape.rotation.x = 0.08 + Math.sin(this.t * 2) * 0.05;
  }
}

export { ENEMIES };
