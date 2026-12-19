import { World, WORLD } from "./world";
import { Cave } from "./cave";
import { clamp, smoothstep } from "./noise";

/** Renders a hillshaded parchment-style map of the island (north up, z negative = north). */
export async function renderWorldMap(world: World, size = 512): Promise<HTMLCanvasElement> {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const k = WORLD.size / size;
  const w5 = [0, 0, 0, 0, 0];
  const L = [-0.5, 0.8, -0.35];
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) * k - WORLD.half,
        z = (py + 0.5) * k - WORLD.half;
      const o = (py * size + px) * 4;
      const edge = world.edgeDist(x, z);
      if (edge < -3) {
        img.data[o + 3] = 0;
        continue;
      }
      const h = world.heightAt(x, z);
      const n = world.normalAt(x, z);
      const shade = clamp(0.62 + (n[0] * L[0] + n[1] * L[1] + n[2] * L[2] - 0.8) * 0.9, 0.25, 1.15);
      world.weightsAt(x, z, w5);
      let r = 0.45 * w5[0] + 0.28 * w5[1] + 0.55 * w5[2] + 0.82 * w5[3] + 0.32 * w5[4];
      let g = 0.65 * w5[0] + 0.5 * w5[1] + 0.52 * w5[2] + 0.5 * w5[3] + 0.42 * w5[4];
      let b = 0.3 * w5[0] + 0.25 * w5[1] + 0.48 * w5[2] + 0.32 * w5[3] + 0.28 * w5[4];
      const snow = smoothstep(120, 150, h) * w5[2];
      r += (1 - r) * snow;
      g += (1 - g) * snow;
      b += (1 - b) * snow;
      const road = world.roadAt(x, z);
      r += (0.78 - r) * road * 0.8;
      g += (0.66 - g) * road * 0.8;
      b += (0.45 - b) * road * 0.8;
      const wl = world.waterAt(x, z);
      if (wl > h) {
        r = 0.2;
        g = 0.5;
        b = 0.8;
      }
      const rim = 1 - smoothstep(0, 10, edge);
      r = r * shade * (1 - rim * 0.35);
      g = g * shade * (1 - rim * 0.35);
      b = b * shade * (1 - rim * 0.35);
      img.data[o] = clamp(r, 0, 1) * 255;
      img.data[o + 1] = clamp(g, 0, 1) * 255;
      img.data[o + 2] = clamp(b, 0, 1) * 255;
      img.data[o + 3] = 255;
    }
    if (py % 64 === 63) await new Promise((r) => setTimeout(r, 0));
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function renderCaveMap(cave: Cave, size = 240): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const k = (cave.half * 2) / size;
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) * k - cave.half,
        z = (py + 0.5) * k - cave.half;
      const o = (py * size + px) * 4;
      const open = cave.openAt(x, z);
      const f = cave.floorAt(x, z);
      if (open < -0.05) {
        img.data[o] = 12;
        img.data[o + 1] = 10;
        img.data[o + 2] = 24;
        img.data[o + 3] = 255;
        continue;
      }
      const water = f < cave.waterLevel;
      const v = clamp(0.5 + (f - 0) * 0.02, 0.3, 0.9);
      img.data[o] = water ? 40 : 110 * v;
      img.data[o + 1] = water ? 110 : 120 * v;
      img.data[o + 2] = water ? 190 : 160 * v;
      img.data[o + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}
