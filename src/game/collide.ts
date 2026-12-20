// 2D collider grid used by props, buildings and the cave for player/enemy collision.

export interface Collider {
  x: number;
  z: number;
  r: number;
  hw: number;
  hd: number;
  c: number;
  s: number;
  box: boolean;
}
export class ColliderGrid {
  cs = 16;
  map = new Map<number, Collider[]>();
  private key(i: number, j: number) {
    return (i + 512) * 2048 + (j + 512);
  }
  add(c: Collider) {
    const ext = c.box ? Math.hypot(c.hw, c.hd) : c.r;
    const i0 = Math.floor((c.x - ext) / this.cs),
      i1 = Math.floor((c.x + ext) / this.cs),
      j0 = Math.floor((c.z - ext) / this.cs),
      j1 = Math.floor((c.z + ext) / this.cs);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = this.key(i, j);
        let a = this.map.get(k);
        if (!a) this.map.set(k, (a = []));
        a.push(c);
      }
  }
  circle(x: number, z: number, r: number) {
    this.add({ x, z, r, hw: 0, hd: 0, c: 1, s: 0, box: false });
  }
  obb(x: number, z: number, hw: number, hd: number, rot: number) {
    this.add({ x, z, r: 0, hw, hd, c: Math.cos(rot), s: Math.sin(rot), box: true });
  }
  /** push p out of any collider; returns true if moved */
  resolve(p: { x: number; z: number }, rad: number) {
    let moved = false;
    const i = Math.floor(p.x / this.cs),
      j = Math.floor(p.z / this.cs);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const a = this.map.get(this.key(i + di, j + dj));
        if (!a) continue;
        for (const c of a) {
          if (!c.box) {
            const dx = p.x - c.x,
              dz = p.z - c.z;
            const min = c.r + rad;
            const d2 = dx * dx + dz * dz;
            if (d2 < min * min) {
              const d = Math.sqrt(d2) || 0.001;
              p.x = c.x + (dx / d) * min;
              p.z = c.z + (dz / d) * min;
              moved = true;
            }
          } else {
            const dx = p.x - c.x,
              dz = p.z - c.z;
            const lx = dx * c.c - dz * c.s,
              lz = dx * c.s + dz * c.c;
            const cx = lx < -c.hw ? -c.hw : lx > c.hw ? c.hw : lx,
              cz = lz < -c.hd ? -c.hd : lz > c.hd ? c.hd : lz;
            let ox = lx - cx,
              oz = lz - cz;
            const d2 = ox * ox + oz * oz;
            if (d2 < rad * rad) {
              let nx: number, nz: number;
              if (d2 < 1e-8) {
                const px = c.hw - Math.abs(lx),
                  pz = c.hd - Math.abs(lz);
                if (px < pz) {
                  nx = Math.sign(lx || 1) * (c.hw + rad);
                  nz = lz;
                } else {
                  nx = lx;
                  nz = Math.sign(lz || 1) * (c.hd + rad);
                }
              } else {
                const d = Math.sqrt(d2);
                ox /= d;
                oz /= d;
                nx = cx + ox * rad;
                nz = cz + oz * rad;
              }
              p.x = c.x + nx * c.c + nz * c.s;
              p.z = c.z - nx * c.s + nz * c.c;
              moved = true;
            }
          }
        }
      }
    return moved;
  }
}
