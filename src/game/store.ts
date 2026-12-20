import { useSyncExternalStore } from "react";

export type Screen = "loading" | "title" | "intro" | "play" | "menu" | "dialogue" | "dead" | "ending";

export interface QuestView {
  id: string;
  title: string;
  desc: string;
  main: boolean;
  status: "active" | "ready" | "done";
  progress: number;
  count: number;
  text: string;
  giver: string;
}
export interface ItemView {
  id: string;
  name: string;
  desc: string;
  count: number;
  kind: string;
  equipped: boolean;
}
export interface BlessingView {
  id: string;
  name: string;
  desc: string;
}
export interface Toast {
  id: number;
  text: string;
  kind: "item" | "quest" | "level" | "info" | "gold";
}
export interface DialogueView {
  speaker: string;
  text: string;
  line: number;
  total: number;
  choices: string[] | null;
  sel: number;
  shop: { gold: number; entries: { label: string; price: number; desc: string }[] } | null;
}
export interface Settings {
  res: number;
  volume: number;
  music: number;
  sens: number;
  invertY: boolean;
  hints: boolean;
}

export interface HUD {
  screen: Screen;
  loadP: number;
  loadMsg: string;
  hp: number;
  maxHp: number;
  sp: number;
  maxSp: number;
  stamina: number;
  maxStamina: number;
  level: number;
  xp: number;
  xpNext: number;
  str: number;
  vit: number;
  agi: number;
  spi: number;
  statPoints: number;
  crit: number;
  critDmg: number;
  spdMul: number;
  blessings: BlessingView[];
  gold: number;
  hour: number;
  area: string;
  zone: "world" | "cave";
  weapon: string;
  armor: string;
  atk: number;
  def: number;
  items: ItemView[];
  quests: QuestView[];
  tracked: string | null;
  target: { name: string; hp: number; max: number } | null;
  boss: { name: string; hp: number; max: number } | null;
  prompt: string | null;
  dialogue: DialogueView | null;
  toasts: Toast[];
  banner: { id: number; text: string; sub: string } | null;
  hurt: number;
  fade: boolean;
  locked: boolean;
  hasSave: boolean;
  beacons: number;
  shards: number;
  gliding: boolean;
  settings: Settings;
  tab: "status" | "items" | "quests" | "map" | "options";
  endingText: string;
  playTime: number;
  kills: number;
  hint: string | null;
}

const initial: HUD = {
  screen: "loading",
  loadP: 0,
  loadMsg: "Preparing...",
  hp: 100,
  maxHp: 100,
  sp: 0,
  maxSp: 100,
  stamina: 100,
  maxStamina: 100,
  level: 1,
  xp: 0,
  xpNext: 28,
  str: 6,
  vit: 6,
  agi: 6,
  spi: 5,
  statPoints: 0,
  crit: 0.05,
  critDmg: 1.5,
  spdMul: 1,
  blessings: [],
  gold: 0,
  hour: 9,
  area: "",
  zone: "world",
  weapon: "",
  armor: "",
  atk: 0,
  def: 0,
  items: [],
  quests: [],
  tracked: null,
  target: null,
  boss: null,
  prompt: null,
  dialogue: null,
  toasts: [],
  banner: null,
  hurt: 0,
  fade: false,
  locked: false,
  hasSave: false,
  beacons: 0,
  shards: 0,
  gliding: false,
  settings: { res: 270, volume: 0.8, music: 0.7, sens: 1, invertY: false, hints: true },
  tab: "status",
  endingText: "",
  playTime: 0,
  kills: 0,
  hint: null,
};

type Listener = () => void;
class Store {
  state: HUD = initial;
  private ls = new Set<Listener>();
  get = () => this.state;
  set(p: Partial<HUD>) {
    this.state = { ...this.state, ...p };
    this.ls.forEach((l) => l());
  }
  sub = (l: Listener) => {
    this.ls.add(l);
    return () => {
      this.ls.delete(l);
    };
  };
}
export const store = new Store();

export function useHUD<T>(sel: (s: HUD) => T): T {
  return useSyncExternalStore(store.sub, () => sel(store.state));
}
