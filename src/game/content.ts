// Static game data: items, enemies, quests and NPC conversations.

export type ItemKind = "consumable" | "weapon" | "armor" | "quest" | "junk";
export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  kind: ItemKind;
  heal?: number;
  sp?: number;
  atk?: number;
  def?: number;
  /** flat max-HP bonus while equipped */
  hp?: number;
  /** crit chance bonus (0.05 = +5%) while equipped */
  crit?: number;
  /** move/attack speed multiplier bonus while equipped */
  spd?: number;
  price: number;
}
export const ITEMS: Record<string, ItemDef> = {
  potion: { id: "potion", name: "Potion", desc: "A bitter herbal tonic. Restores 70 HP.", kind: "consumable", heal: 70, price: 40 },
  hipotion: { id: "hipotion", name: "Hi-Potion", desc: "Distilled glowcap essence. Restores 180 HP.", kind: "consumable", heal: 180, price: 120 },
  bread: { id: "bread", name: "Haven Bread", desc: "Still warm. Restores 35 HP.", kind: "consumable", heal: 35, price: 12 },
  elixir: { id: "elixir", name: "Wind Elixir", desc: "Fills the Spirit gauge to the brim.", kind: "consumable", sp: 100, price: 90 },
  sword_trav: { id: "sword_trav", name: "Traveler's Blade", desc: "Plain, reliable, a little rusty. ATK 8", kind: "weapon", atk: 8, price: 0 },
  sword_iron: { id: "sword_iron", name: "Iron Sword", desc: "Forged in Haven. ATK 16", kind: "weapon", atk: 16, price: 250 },
  sword_steel: { id: "sword_steel", name: "Steel Brand", desc: "Folded steel with a mesa-red edge. ATK 26", kind: "weapon", atk: 26, price: 0 },
  sword_gale: { id: "sword_gale", name: "Gale Fang", desc: "Light as a whisper. ATK 30, +12% crit, +5% speed", kind: "weapon", atk: 30, crit: 0.12, spd: 0.05, price: 900 },
  sword_aurel: { id: "sword_aurel", name: "Aurelian Blade", desc: "Hums with sky-song. ATK 38, +8% crit", kind: "weapon", atk: 38, crit: 0.08, price: 0 },
  sword_warden: { id: "sword_warden", name: "Warden's Edge", desc: "A shard of the Hollow King. ATK 48, +10% crit, +4% speed", kind: "weapon", atk: 48, crit: 0.1, spd: 0.04, price: 0 },
  vest: { id: "vest", name: "Leather Vest", desc: "Supple and quiet. DEF +4, +2% speed", kind: "armor", def: 4, spd: 0.02, price: 150 },
  chain: { id: "chain", name: "Chain Hauberk", desc: "Heavy rings. DEF +9, +15 HP", kind: "armor", def: 9, hp: 15, price: 420 },
  armor_moon: { id: "armor_moon", name: "Moonweave Coat", desc: "Woven from night air. DEF +11, +5% crit, +6% speed", kind: "armor", def: 11, crit: 0.05, spd: 0.06, price: 1100 },
  sunplate: { id: "sunplate", name: "Sunplate Armor", desc: "Warm to the touch. DEF +15, +40 HP", kind: "armor", def: 15, hp: 40, price: 0 },
  skyshard: { id: "skyshard", name: "Sky Shard", desc: "A sliver of fallen sky that glows faintly.", kind: "quest", price: 0 },
  glowcap: { id: "glowcap", name: "Glowcap", desc: "A softly luminous mushroom.", kind: "quest", price: 0 },
  gel: { id: "gel", name: "Slime Gel", desc: "Sticky. Sells for a few coins.", kind: "junk", price: 6 },
  fang: { id: "fang", name: "Wolf Fang", desc: "Sharp and yellowed.", kind: "junk", price: 14 },
  ear: { id: "ear", name: "Goblin Ear", desc: "Proof of a goblin's misfortune.", kind: "junk", price: 10 },
  bone: { id: "bone", name: "Old Bone", desc: "Brittle and cold.", kind: "junk", price: 8 },
  core: { id: "core", name: "Stone Core", desc: "Heavy and warm. Valuable to masons.", kind: "junk", price: 28 },
  crystal: { id: "crystal", name: "Cave Crystal", desc: "Cold light in a shard.", kind: "junk", price: 34 },
};

// ---------------------------------------------------------------- blessings (permanent rewards from the boss shrines)
export interface BlessingDef {
  id: string;
  name: string;
  desc: string;
}
export const BLESSINGS: Record<string, BlessingDef> = {
  b_thorns: { id: "b_thorns", name: "Blessing of the Grove", desc: "The old roots hold you up. +45 Max HP" },
  b_ember: { id: "b_ember", name: "Blessing of Embers", desc: "Fire remembers every forge. +12% Attack" },
  b_gale: { id: "b_gale", name: "Blessing of the Gale", desc: "The wind walks with you. +30 Stamina, +6% speed" },
  b_stars: { id: "b_stars", name: "Blessing of the Stars", desc: "Fate leans your blade. +12% crit rate, +25% crit power" },
  b_stone: { id: "b_stone", name: "Blessing of Stone", desc: "The mountain's patience. +15% Defense, +25 HP" },
  b_tide: { id: "b_tide", name: "Blessing of the Tide", desc: "Deep water, deep spirit. +40 Max SP, +50% SP gain" },
};
export const BLESSING_BY_GUARDIAN: Record<string, string> = {
  guardian_thorns: "b_thorns",
  guardian_ember: "b_ember",
  guardian_gale: "b_gale",
  guardian_stars: "b_stars",
  guardian_stone: "b_stone",
  guardian_tide: "b_tide",
};
export const GUARDIAN_OF_SHRINE: Record<string, string> = {
  shrine_thorns: "guardian_thorns",
  shrine_embers: "guardian_ember",
  shrine_gale: "guardian_gale",
  shrine_stars: "guardian_stars",
  shrine_stone: "guardian_stone",
  shrine_tides: "guardian_tide",
};

// ---------------------------------------------------------------- enemies
export interface EnemyDef {
  id: string;
  name: string;
  family: string;
  model: "slime" | "wolf" | "humanoid" | "golem" | "bat" | "warden";
  ai: "slime" | "wolf" | "melee" | "golem" | "bat" | "boss";
  hp: number;
  dmg: number;
  speed: number;
  aggro: number;
  radius: number;
  xp: number;
  gold: [number, number];
  range: number;
  windup: number;
  cooldown: number;
  scale: number;
  colors: number[];
  drops?: [string, number][];
  elite?: boolean;
  boss?: boolean;
  flying?: boolean;
  /** shrine guardian: drops a blessing when defeated */
  guardian?: boolean;
}
export const ENEMIES: Record<string, EnemyDef> = {
  slime: { id: "slime", name: "Green Slime", family: "slime", model: "slime", ai: "slime", hp: 26, dmg: 7, speed: 3.2, aggro: 14, radius: 0.8, xp: 10, gold: [1, 4], range: 1.9, windup: 0.3, cooldown: 1.3, scale: 1, colors: [0x58d058, 0x2a8a3a], drops: [["gel", 0.5], ["potion", 0.05]] },
  slime_cave: { id: "slime_cave", name: "Glow Slime", family: "slime", model: "slime", ai: "slime", hp: 44, dmg: 12, speed: 3.4, aggro: 16, radius: 0.9, xp: 18, gold: [3, 8], range: 2.0, windup: 0.3, cooldown: 1.2, scale: 1.15, colors: [0x58a8ff, 0x7a58e0], drops: [["gel", 0.5], ["crystal", 0.12]] },
  wolf: { id: "wolf", name: "Gale Wolf", family: "wolf", model: "wolf", ai: "wolf", hp: 40, dmg: 11, speed: 7.2, aggro: 24, radius: 0.9, xp: 18, gold: [2, 7], range: 2.2, windup: 0.45, cooldown: 1.6, scale: 1, colors: [0x7a7a86, 0x4a4a56], drops: [["fang", 0.55], ["bread", 0.1]] },
  goblin: { id: "goblin", name: "Mossgrin Goblin", family: "goblin", model: "humanoid", ai: "melee", hp: 52, dmg: 14, speed: 4.4, aggro: 20, radius: 0.7, xp: 24, gold: [5, 12], range: 2.0, windup: 0.5, cooldown: 1.5, scale: 0.78, colors: [0x6aa03a, 0x7a5a30, 0x5a4a2a], drops: [["ear", 0.5], ["potion", 0.1]] },
  skeleton: { id: "skeleton", name: "Rattling Warrior", family: "skeleton", model: "humanoid", ai: "melee", hp: 70, dmg: 18, speed: 4.0, aggro: 22, radius: 0.7, xp: 32, gold: [6, 16], range: 2.3, windup: 0.6, cooldown: 1.7, scale: 0.95, colors: [0xe0dccb, 0x8a8678, 0x5a5448], drops: [["bone", 0.55], ["hipotion", 0.06]] },
  bat: { id: "bat", name: "Hollow Bat", family: "bat", model: "bat", ai: "bat", hp: 20, dmg: 9, speed: 7, aggro: 22, radius: 0.6, xp: 12, gold: [1, 5], range: 1.8, windup: 0.3, cooldown: 1.8, scale: 1, colors: [0x4a3a5a, 0x2a2038], flying: true, drops: [["potion", 0.04]] },
  golem: { id: "golem", name: "Mesa Golem", family: "golem", model: "golem", ai: "golem", hp: 260, dmg: 32, speed: 2.6, aggro: 20, radius: 1.5, xp: 110, gold: [20, 40], range: 3.4, windup: 0.9, cooldown: 2.6, scale: 1.7, colors: [0xb87a4a, 0x8a5a38, 0xffa040], drops: [["core", 0.8], ["hipotion", 0.2]] },
  golem_stone: { id: "golem_stone", name: "Peak Golem", family: "golem", model: "golem", ai: "golem", hp: 300, dmg: 34, speed: 2.6, aggro: 20, radius: 1.5, xp: 120, gold: [20, 44], range: 3.4, windup: 0.9, cooldown: 2.6, scale: 1.7, colors: [0x8a8a94, 0x6a6a76, 0x80d0ff], drops: [["core", 0.8], ["hipotion", 0.2]] },
  golem_crystal: { id: "golem_crystal", name: "Crystal Golem", family: "golem2", model: "golem", ai: "golem", hp: 380, dmg: 38, speed: 2.8, aggro: 22, radius: 1.6, xp: 150, gold: [30, 60], range: 3.6, windup: 0.9, cooldown: 2.4, scale: 1.85, colors: [0x5a5a88, 0x3a3a68, 0xff70e0], drops: [["crystal", 0.9], ["hipotion", 0.25]] },
  sentinel: { id: "sentinel", name: "Aurelian Sentinel", family: "elite", model: "golem", ai: "golem", hp: 900, dmg: 44, speed: 3.2, aggro: 30, radius: 2.4, xp: 450, gold: [120, 180], range: 4.6, windup: 0.9, cooldown: 2.0, scale: 2.7, colors: [0xe8e4d0, 0xb8a860, 0x80e8ff], elite: true, drops: [["hipotion", 1]] },
  mossback: { id: "mossback", name: "Mossback Treant", family: "elite", model: "golem", ai: "golem", hp: 760, dmg: 38, speed: 3.0, aggro: 30, radius: 2.4, xp: 400, gold: [100, 160], range: 4.6, windup: 0.9, cooldown: 2.0, scale: 2.6, colors: [0x5a7a3a, 0x4a3a28, 0xb0ff60], elite: true, drops: [["hipotion", 1]] },
  ember: { id: "ember", name: "Ember Brute", family: "elite", model: "golem", ai: "golem", hp: 840, dmg: 46, speed: 3.2, aggro: 30, radius: 2.4, xp: 430, gold: [110, 170], range: 4.6, windup: 0.9, cooldown: 2.0, scale: 2.7, colors: [0x7a3a2a, 0x3a2a28, 0xff6a20], elite: true, drops: [["hipotion", 1]] },
  warden: { id: "warden", name: "The Hollow Warden", family: "boss", model: "warden", ai: "boss", hp: 2600, dmg: 48, speed: 4.2, aggro: 60, radius: 3.4, xp: 1500, gold: [400, 400], range: 6.0, windup: 0.9, cooldown: 2.0, scale: 3.4, colors: [0x4a4468, 0x2a2640, 0xd070ff], boss: true, drops: [["sword_warden", 1]] },
  // shrine guardians — bosses of the six altars, each granting a permanent blessing
  guardian_thorns: { id: "guardian_thorns", name: "Verdant Warden", family: "guardian", model: "golem", ai: "boss", hp: 1250, dmg: 27, speed: 3.4, aggro: 46, radius: 2.6, xp: 550, gold: [140, 200], range: 4.4, windup: 0.85, cooldown: 1.8, scale: 2.15, colors: [0x3a7a4a, 0x2a4a28, 0x90ff70], boss: true, guardian: true, drops: [["hipotion", 1]] },
  guardian_gale: { id: "guardian_gale", name: "Gale Warden", family: "guardian", model: "golem", ai: "boss", hp: 1400, dmg: 29, speed: 4.4, aggro: 46, radius: 2.5, xp: 620, gold: [150, 210], range: 4.4, windup: 0.8, cooldown: 1.7, scale: 2.1, colors: [0x4a7a9a, 0x2a4a6a, 0x90e0ff], boss: true, guardian: true, drops: [["elixir", 2]] },
  guardian_ember: { id: "guardian_ember", name: "Ember Warden", family: "guardian", model: "golem", ai: "boss", hp: 1550, dmg: 32, speed: 3.6, aggro: 46, radius: 2.7, xp: 700, gold: [170, 230], range: 4.6, windup: 0.85, cooldown: 1.8, scale: 2.25, colors: [0x8a3a2a, 0x4a2018, 0xff7a30], boss: true, guardian: true, drops: [["hipotion", 2]] },
  guardian_tide: { id: "guardian_tide", name: "Tide Warden", family: "guardian", model: "golem", ai: "boss", hp: 1700, dmg: 34, speed: 3.8, aggro: 46, radius: 2.7, xp: 780, gold: [190, 250], range: 4.6, windup: 0.85, cooldown: 1.8, scale: 2.3, colors: [0x2a7a7a, 0x1a4a5a, 0x60ffd8], boss: true, guardian: true, drops: [["elixir", 2], ["hipotion", 1]] },
  guardian_stone: { id: "guardian_stone", name: "Stone Warden", family: "guardian", model: "golem", ai: "boss", hp: 1950, dmg: 37, speed: 3.2, aggro: 46, radius: 2.9, xp: 880, gold: [210, 280], range: 4.8, windup: 0.95, cooldown: 2.0, scale: 2.5, colors: [0x8a8a94, 0x5a5a66, 0xffd870], boss: true, guardian: true, drops: [["sunplate", 1]] },
  guardian_stars: { id: "guardian_stars", name: "Star Warden", family: "guardian", model: "golem", ai: "boss", hp: 2250, dmg: 41, speed: 4.0, aggro: 46, radius: 2.9, xp: 1000, gold: [240, 320], range: 5.0, windup: 0.9, cooldown: 1.9, scale: 2.55, colors: [0x5a5aa8, 0x2a2a66, 0xb0c0ff], boss: true, guardian: true, drops: [["sword_gale", 1]] },
};

export interface SpawnRule {
  kind: string;
  cx: number;
  cz: number;
  r: number;
  count: number;
  minR?: number;
}
export const WORLD_SPAWNS: SpawnRule[] = [
  { kind: "slime", cx: -40, cz: 250, r: 190, minR: 80, count: 16 },
  { kind: "slime", cx: 230, cz: 40, r: 110, minR: 40, count: 6 },
  { kind: "wolf", cx: -150, cz: 120, r: 50, count: 3 },
  { kind: "wolf", cx: 110, cz: 110, r: 50, count: 3 },
  { kind: "wolf", cx: -20, cz: -60, r: 60, count: 3 },
  { kind: "wolf", cx: -330, cz: 40, r: 70, count: 3 },
  { kind: "wolf", cx: 60, cz: -230, r: 60, count: 3 },
  { kind: "goblin", cx: -470, cz: 165, r: 24, count: 6 },
  { kind: "goblin", cx: -300, cz: -230, r: 20, count: 4 },
  { kind: "goblin", cx: -400, cz: 60, r: 70, count: 4 },
  { kind: "golem", cx: 400, cz: 300, r: 60, count: 2 },
  { kind: "golem", cx: 300, cz: 380, r: 40, count: 2 },
  { kind: "golem", cx: 430, cz: 230, r: 50, count: 1 },
  { kind: "golem_stone", cx: -100, cz: -330, r: 70, count: 3 },
  { kind: "golem_stone", cx: 250, cz: -380, r: 70, count: 2 },
  { kind: "skeleton", cx: -132, cz: -122, r: 28, count: 4 },
  { kind: "skeleton", cx: -372, cz: -62, r: 26, count: 4 },
  { kind: "skeleton", cx: -335, cz: 345, r: 26, count: 5 },
  { kind: "skeleton", cx: -228, cz: -270, r: 20, count: 2 },
];

// ---------------------------------------------------------------- quests
export interface QuestReward {
  xp: number;
  gold: number;
  items?: [string, number][];
}
export interface QuestDef {
  id: string;
  title: string;
  desc: string;
  main?: boolean;
  goal: { type: "kill" | "collect" | "event"; target: string; count: number; text: string };
  reward: QuestReward;
  auto?: boolean;
  giver: string;
}
export const QUESTS: Record<string, QuestDef> = {
  mq2: { id: "mq2", title: "Three Wind Beacons", main: true, giver: "Elder Mirel", desc: "Aeloria's winds are failing. Light the ancient beacons at Aurelia Summit, Elderwood Ruins and Mesa Crown. Each is guarded by a sentinel of the old world.", goal: { type: "event", target: "beacon", count: 3, text: "Wind Beacons lit" }, reward: { xp: 400, gold: 250, items: [["hipotion", 3]] } },
  mq3: { id: "mq3", title: "Into Hollowdeep", main: true, giver: "Elder Mirel", auto: true, desc: "The Aether Heart lies below the Spire Mountains. Enter Hollowdeep Gate and defeat the Hollow Warden that guards it.", goal: { type: "event", target: "boss_warden", count: 1, text: "Hollow Warden defeated" }, reward: { xp: 1000, gold: 400, items: [["elixir", 2]] } },
  mq4: { id: "mq4", title: "Heart of the Island", main: true, giver: "Elder Mirel", auto: true, desc: "With the Warden fallen, touch the Aether Heart and awaken Aeloria's winds.", goal: { type: "event", target: "heart", count: 1, text: "Aether Heart restored" }, reward: { xp: 2000, gold: 1000 } },
  sq_wolf: { id: "sq_wolf", title: "Wolf Trouble", giver: "Hunter Brann", desc: "Gale wolves are thinning Haven's flocks. Brann wants six of them gone.", goal: { type: "kill", target: "wolf", count: 6, text: "Gale Wolves slain" }, reward: { xp: 160, gold: 150, items: [["potion", 3]] } },
  sq_goblin: { id: "sq_goblin", title: "Goblin Menace", giver: "Farmer Odo", desc: "Goblins from Grimtooth Camp keep raiding the western farms. Cull them.", goal: { type: "kill", target: "goblin", count: 8, text: "Goblins defeated" }, reward: { xp: 240, gold: 220, items: [["potion", 3], ["vest", 1]] } },
  sq_shards: { id: "sq_shards", title: "Fallen Sky", giver: "Scholar Pell", desc: "Sky Shards rest on the floating isles beyond the rim. Glide from high ground, ride the updrafts, and bring Pell seven of them.", goal: { type: "collect", target: "skyshard", count: 7, text: "Sky Shards collected" }, reward: { xp: 500, gold: 300, items: [["sword_aurel", 1]] } },
  sq_glow: { id: "sq_glow", title: "Glowcap Gathering", giver: "Herbalist Wren", desc: "Wren needs five glowcaps. They grow in the Whisperwood hollows and in the damp caves.", goal: { type: "collect", target: "glowcap", count: 5, text: "Glowcaps gathered" }, reward: { xp: 200, gold: 120, items: [["hipotion", 3], ["elixir", 1]] } },
  sq_golem: { id: "sq_golem", title: "Cores of Stone", giver: "Foreman Dagna", desc: "The golems on Ember Mesa keep wrecking Redrock's diggings. Break four of them.", goal: { type: "kill", target: "golem", count: 4, text: "Golems shattered" }, reward: { xp: 450, gold: 300, items: [["sword_steel", 1]] } },
  sq_bones: { id: "sq_bones", title: "Restless Dead", giver: "The Wanderer", desc: "The old dead walk the Drowned Shrine and the ruins. Lay ten skeletons to rest.", goal: { type: "kill", target: "skeleton", count: 10, text: "Skeletons laid to rest" }, reward: { xp: 380, gold: 260, items: [["sunplate", 1]] } },
};

// ---------------------------------------------------------------- dialogue
export interface Choice {
  label: string;
  run: () => void;
}
export interface DialogueNode {
  speaker: string;
  lines: string[];
  choices?: Choice[];
  done?: () => void;
}
export interface ShopEntry {
  item: string;
  price: number;
}
export type QState = "new" | "active" | "ready" | "done";
export interface Ctx {
  q(id: string): QState;
  start(id: string): void;
  turnIn(id: string): void;
  prog(id: string): number;
  flag(k: string): boolean;
  set(k: string, v?: boolean): void;
  give(item: string, n?: number): void;
  has(item: string): number;
  say(n: DialogueNode): void;
  shop(speaker: string, stock: ShopEntry[], sell?: boolean): void;
  beacons(): number;
  shards(): number;
}

export interface NPCDef {
  id: string;
  name: string;
  marker: string;
  dx?: number;
  dz?: number;
  look: { skin: number; hair: number; shirt: number; pants: number; hat?: number; beard?: boolean; cape?: number; scale?: number; female?: boolean };
}
export const NPCS: NPCDef[] = [
  { id: "mirel", name: "Elder Mirel", marker: "elderDoor", look: { skin: 0xe0b890, hair: 0xe8e8e8, shirt: 0x5a4a9a, pants: 0x3a3060, cape: 0x7a5ac8, female: true } },
  { id: "torv", name: "Torv the Smith", marker: "smithy", look: { skin: 0xc89870, hair: 0x2a1a10, shirt: 0x8a5a3a, pants: 0x3a3a3a, beard: true, scale: 1.1 } },
  { id: "lysa", name: "Lysa the Merchant", marker: "potionStall", look: { skin: 0xf0c8a0, hair: 0xa03a2a, shirt: 0x3a8a6a, pants: 0x4a3a2a, female: true } },
  { id: "brann", name: "Hunter Brann", marker: "merchant2", look: { skin: 0xd0a078, hair: 0x4a3018, shirt: 0x4a6a3a, pants: 0x5a4a30, hat: 0x3a5a2a } },
  { id: "kiri", name: "Kiri", marker: "havenCenter", dx: 5, dz: 8, look: { skin: 0xf0c8a0, hair: 0x2a2a60, shirt: 0xe0a030, pants: 0x4a4a7a, scale: 0.7 } },
  { id: "odo", name: "Farmer Odo", marker: "havenCenter", dx: 46, dz: 24, look: { skin: 0xd8a880, hair: 0x6a5a40, shirt: 0xb84a3a, pants: 0x4a5a7a, hat: 0xd8b84a } },
  { id: "pell", name: "Scholar Pell", marker: "aerie", look: { skin: 0xe0c0a0, hair: 0x5a5a5a, shirt: 0x3a6aa8, pants: 0x2a2a3a, beard: true, cape: 0x2a4a88 } },
  { id: "hob", name: "Old Hob", marker: "fisher", look: { skin: 0xc09878, hair: 0xd8d8d8, shirt: 0x5a7a8a, pants: 0x4a4030, hat: 0xa08a50, beard: true } },
  { id: "wren", name: "Herbalist Wren", marker: "whisper", dx: 3, dz: 2, look: { skin: 0xe8c8a0, hair: 0x3a7a4a, shirt: 0x6a9a4a, pants: 0x5a4a30, female: true, cape: 0x4a8a5a } },
  { id: "dagna", name: "Foreman Dagna", marker: "redrock", dx: 3, dz: 2, look: { skin: 0xb88862, hair: 0x2a1a10, shirt: 0xc87a3a, pants: 0x4a3a2a, hat: 0xe0c040, female: true } },
  { id: "sol", name: "Hermit Sol", marker: "hollowFront", dx: 6, dz: -2, look: { skin: 0xd0a888, hair: 0xe8e8e8, shirt: 0x7a7a8a, pants: 0x5a5a6a, beard: true, cape: 0x6a5a8a } },
  { id: "wanderer", name: "The Wanderer", marker: "drowned", look: { skin: 0xb8c0b8, hair: 0x2a2a3a, shirt: 0x3a4a5a, pants: 0x2a2a30, cape: 0x1a3a4a } },
];

const BEACON_NAMES = ["", "one", "two", "three"];

export function talk(id: string, c: Ctx) {
  const say = c.say;
  const S = (speaker: string, lines: string[], done?: () => void, choices?: Choice[]) => say({ speaker, lines, done, choices });
  switch (id) {
    case "mirel": {
      const nm = "Elder Mirel";
      if (!c.flag("met_mirel")) {
        S(nm, [
          "Traveler... you came. The wind brought you, I think.",
          "Look at the sky, child. Aeloria — this island — has drifted on the winds since before the first king. But the winds are failing.",
          "Each season we sink lower. The clouds beneath us grow thick, and the rim cracks and sheds its stone.",
          "Three Wind Beacons once kept the currents flowing: one atop Aurelia Summit in the north, one in the Elderwood Ruins to the west, and one on the Mesa Crown in the east.",
          "Light them, and the island may breathe again. Then we must wake the Aether Heart, deep in Hollowdeep.",
          "Take these. And remember: leap from the high places and spread your cloak to the wind — and seek the rising pillars of air at the rim. There is more sky out there than you can guess.",
        ], () => {
          c.set("met_mirel");
          c.give("potion", 3);
          c.give("bread", 2);
          c.start("mq2");
        });
        return;
      }
      const q2 = c.q("mq2");
      if (q2 === "active") {
        S(nm, [`${c.beacons()} of 3 beacons burn. The Summit lies north, the Ruins west past Whisperwood, the Mesa Crown east of the lake.`, "Be careful. Each beacon has a guardian that still remembers its orders."]);
        return;
      }
      if (q2 === "ready") {
        S(nm, ["I felt it before you spoke. The air moves. The windmill turns by itself!", "You have done what we could not. But the Heart still sleeps, and a hunger waits beside it.", "Hollowdeep Gate stands at the foot of the Aurelia Peaks, northwest of the Aerie Ruins. Take this, you will need it."], () => c.turnIn("mq2"));
        return;
      }
      if (c.q("mq3") === "active") {
        S(nm, ["The Gate is northwest of the Aerie Ruins, where the old road climbs into the mountains.", "The Hollow Warden was once the Heart's guardian. Now it only guards. Strike when it rests."]);
        return;
      }
      if (c.q("mq4") === "active") {
        S(nm, ["You have beaten the Warden! Now go, touch the Heart. Wake Aeloria."]);
        return;
      }
      S(nm, ["The winds are steady. Haven sleeps easy. Thank you, traveler.", "Explore, if you wish. There is much of this island you have not seen — especially the sky beyond the rim."]);
      return;
    }
    case "torv": {
      const nm = "Torv the Smith";
      S(nm, ["Hah! Another adventurer. Mind the anvil. Need steel, or armor?"], undefined, [
        { label: "Browse wares", run: () => c.shop(nm, [{ item: "sword_iron", price: 250 }, { item: "vest", price: 150 }, { item: "chain", price: 420 }]) },
        { label: "Chat", run: () => S(nm, ["Folk say the mesa golems carry cores that hum with fire. A fine smith could make a real blade from those... if somebody brought a few.", "Foreman Dagna at Redrock Outpost pays well for them."]) },
        { label: "Leave", run: () => undefined },
      ]);
      return;
    }
    case "lysa": {
      const nm = "Lysa the Merchant";
      S(nm, ["Welcome to Lysa's! Tonics, bread, elixirs. I also buy monster scraps."], undefined, [
        { label: "Buy supplies", run: () => c.shop(nm, [{ item: "potion", price: 40 }, { item: "hipotion", price: 120 }, { item: "bread", price: 12 }, { item: "elixir", price: 90 }], true) },
        { label: "Sell loot", run: () => c.shop(nm, [], true) },
        { label: "Leave", run: () => undefined },
      ]);
      return;
    }
    case "brann": {
      const nm = "Hunter Brann";
      const s = c.q("sq_wolf");
      if (s === "new") {
        S(nm, ["Quiet, quiet. See the tracks? Gale wolves. They run the plains in packs and they've taken half my flock.", "Six of them gone and I'll sleep better. Interested?"], undefined, [
          { label: "I'll handle it.", run: () => S(nm, ["Good. Let them lunge, roll aside, and strike while they gather themselves. They're easy meat."], () => c.start("sq_wolf")) },
          { label: "Not now.", run: () => undefined },
        ]);
      } else if (s === "active") S(nm, [`${Math.min(6, c.prog("sq_wolf"))}/6 wolves. Keep at it.`]);
      else if (s === "ready") S(nm, ["Not a howl in the night! Take your pay, friend."], () => c.turnIn("sq_wolf"));
      else S(nm, ["Plenty of wild game now. Thank you."]);
      return;
    }
    case "kiri": {
      S("Kiri", [
        "Hi! Did you know if you jump off a cliff and hold your arms out, you float? I did it from the windmill once. Mama was SO mad.",
        "At the edge of the island there are columns of wind you can ride up. I saw a shiny thing on a floating rock, but I can't reach it.",
      ]);
      return;
    }
    case "odo": {
      const nm = "Farmer Odo";
      const s = c.q("sq_goblin");
      if (s === "new") {
        S(nm, ["Ruined, I tell you! Goblins out of Grimtooth Camp, deep in Whisperwood. They took my turnips and my best hoe!", "Eight of the little thieves would square us. Will you?"], undefined, [
          { label: "Leave it to me.", run: () => S(nm, ["Bless you! Their camp is far west, past the outpost."], () => c.start("sq_goblin")) },
          { label: "Sorry, no.", run: () => undefined },
        ]);
      } else if (s === "active") S(nm, [`${Math.min(8, c.prog("sq_goblin"))}/8 goblins down. Please hurry.`]);
      else if (s === "ready") S(nm, ["My turnips are safe! Take these, and this old vest."], () => c.turnIn("sq_goblin"));
      else S(nm, ["Best harvest in years. Thank you!"]);
      return;
    }
    case "pell": {
      const nm = "Scholar Pell";
      const s = c.q("sq_shards");
      if (s === "new") {
        S(nm, [
          "Marvelous, a visitor! These are the Aerie Ruins — an old observatory. We charted the sky from here.",
          "Pieces of the old sky keep falling to rest on the floating isles beyond the rim. Sky Shards. Seven of them, glittering.",
          "To reach them you must fly. Climb Aurelia, leap, and let the wind hold you. At the rim there are updrafts — great columns of air. Fly into one and the sky will lift you.",
        ], undefined, [
          { label: "I'll bring them.", run: () => S(nm, ["Splendid! Shards chime when close. A mountain is the best launch point for the north isle."], () => c.start("sq_shards")) },
          { label: "Later.", run: () => undefined },
        ]);
      } else if (s === "active") S(nm, [`You carry ${c.shards()} of 7 shards. Isles lie in every direction around the rim.`, "They are marked as white diamonds on your map, out beyond the rim."]);
      else if (s === "ready") S(nm, ["Seven! Oh, they sing together. Take the Aurelian Blade. It is the only fitting thing."], () => c.turnIn("sq_shards"));
      else S(nm, ["The sky is wonderful, isn't it?"]);
      return;
    }
    case "hob": {
      S("Old Hob", [
        "Nothing biting. Hasn't bitten in years. But the lake is calm, and that's enough.",
        "Something glows at the bottom of the Crystal Lake at night. I don't fish near it.",
        "There's a hidden chest on a rock in the deep caves, the old tales say. Dive into Hollowdeep's lake...",
      ]);
      return;
    }
    case "wren": {
      const nm = "Herbalist Wren";
      const s = c.q("sq_glow");
      if (s === "new") {
        S(nm, ["Shh, you'll startle the moths. Welcome to Whisperwood.", "I'm short on glowcaps. They shine in the hollows at dusk, and deep in the caverns. Five would do."], undefined, [
          { label: "I'll gather them.", run: () => S(nm, ["Look for the faint blue glow beneath the roots."], () => c.start("sq_glow")) },
          { label: "Maybe later.", run: () => undefined },
        ]);
      } else if (s === "active") S(nm, [`${Math.min(5, c.prog("sq_glow"))}/5 glowcaps. They glow brightest at night.`]);
      else if (s === "ready") S(nm, ["Lovely! The glow is perfect. Here, I made a few tonics."], () => c.turnIn("sq_glow"));
      else S(nm, ["The forest is kinder with you around."]);
      return;
    }
    case "dagna": {
      const nm = "Foreman Dagna";
      const s = c.q("sq_golem");
      if (s === "new") {
        S(nm, ["Redrock Outpost. We dig, golems smash. Four of 'em broke through the quarry wall this week.", "Smash four, and I'll hand over a Steel Brand I've been saving."], undefined, [
          { label: "Deal.", run: () => S(nm, ["Strike the legs of the big ones — they stagger. And watch for the ground slam."], () => c.start("sq_golem")) },
          { label: "Not today.", run: () => undefined },
        ]);
      } else if (s === "active") S(nm, [`${Math.min(4, c.prog("sq_golem"))}/4 golems cracked. They hang around the mesa and the quarry.`]);
      else if (s === "ready") S(nm, ["Ha! That's a quarry cleared. The Steel Brand is yours."], () => c.turnIn("sq_golem"));
      else S(nm, ["Quarry is quiet. For now."]);
      return;
    }
    case "sol": {
      const nm = "Hermit Sol";
      if (!c.flag("sol_gift")) {
        S(nm, ["Careful, traveler. The Gate breathes cold. Light fades inside; the crystals will have to do.", "A Warden sleeps at the bottom of Hollowdeep, a thing of stone and purple fire. Take this."], () => {
          c.set("sol_gift");
          c.give("hipotion", 2);
        });
      } else S(nm, ["Bring a lantern of courage. And more tonics than you think you need."]);
      return;
    }
    case "wanderer": {
      const nm = "The Wanderer";
      const s = c.q("sq_bones");
      if (s === "new") {
        S(nm, ["This shrine drowned long ago. Those who tended it still pace here.", "Ten of them, give or take. Would you lay them down? I haven't the strength."], undefined, [
          { label: "I'll do it.", run: () => S(nm, ["Thank you. They crowd the shrine, the Aerie ruins, and the deep places."], () => c.start("sq_bones")) },
          { label: "No.", run: () => undefined },
        ]);
      } else if (s === "active") S(nm, [`${Math.min(10, c.prog("sq_bones"))}/10 laid to rest.`]);
      else if (s === "ready") S(nm, ["I can hear the quiet at last. Take Sunplate. It kept the sun's heat through all those years."], () => c.turnIn("sq_bones"));
      else S(nm, ["The marsh is quiet now."]);
      return;
    }
  }
  void BEACON_NAMES;
}
