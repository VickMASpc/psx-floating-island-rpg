import { useEffect, useRef } from "react";
import { useHUD } from "../game/store";
import { getGame } from "../game/Game";

const wrapPi = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

function Bar({ v, max, cls, h = 11 }: { v: number; max: number; cls: string; h?: number }) {
  const pct = Math.max(0, Math.min(100, (v / Math.max(1, max)) * 100));
  return (
    <div className="bar-track" style={{ height: h }}>
      <div className={`bar-fill ${cls}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function drawIcon(ctx: CanvasRenderingContext2D, type: string, x: number, y: number, s: number, lit = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#000";
  switch (type) {
    case "village":
      ctx.fillStyle = "#ffe45a";
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.strokeRect(-s, -s, s * 2, s * 2);
      break;
    case "camp":
    case "outpost":
      ctx.fillStyle = type === "camp" ? "#ff6a4a" : "#ffb04a";
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.2);
      ctx.lineTo(s * 1.1, s);
      ctx.lineTo(-s * 1.1, s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "beacon":
    case "beaconlit":
      ctx.fillStyle = lit ? "#9ae8ff" : "#8a8a9a";
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.5);
      ctx.lineTo(s, 0);
      ctx.lineTo(0, s * 1.5);
      ctx.lineTo(-s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "cave":
    case "gate":
      ctx.fillStyle = "#b06aff";
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.45, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "boss":
      ctx.fillStyle = "#ff4a8a";
      ctx.beginPath();
      ctx.arc(0, 0, s * 1.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case "shrine":
      ctx.fillStyle = "#6ad8ff";
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.75, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case "islet":
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.8, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "lake":
      break;
    default:
      ctx.fillStyle = "#e0d8ff";
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
  }
  ctx.restore();
}

function Minimap() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 50) return;
      last = t;
      const g = getGame();
      const cv = ref.current;
      if (!g || !cv) return;
      const info = g.getMapInfo();
      const ctx = cv.getContext("2d")!;
      const S = cv.width,
        c = S / 2;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, S, S);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, c - 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#0a0f3a";
      ctx.fillRect(0, 0, S, S);
      const R = info.zone === "world" ? 190 : 80;
      const img = info.zone === "world" ? info.world : info.cave;
      const sc = c / R;
      ctx.translate(c, c);
      ctx.rotate(info.camYaw - Math.PI);
      if (img) {
        const k = (info.half * 2) / img.width;
        const sx = (info.x + info.half) / k - R / k,
          sy = (info.z + info.half) / k - R / k;
        try {
          ctx.drawImage(img, sx, sy, (2 * R) / k, (2 * R) / k, -R * sc, -R * sc, 2 * R * sc, 2 * R * sc);
        } catch {
          /* out of range */
        }
      }
      for (const m of info.markers) {
        const dx = (m.x - info.x) * sc,
          dz = (m.z - info.z) * sc;
        if (Math.hypot(dx, dz) > c - 6) continue;
        drawIcon(ctx, m.type, dx, dz, 4, m.lit);
      }
      ctx.restore();
      // N marker
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(info.camYaw - Math.PI);
      ctx.fillStyle = "#ff5a5a";
      ctx.font = "16px VT323";
      ctx.textAlign = "center";
      ctx.fillText("N", 0, -(c - 12) + 4);
      ctx.restore();
      // player arrow
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(-(info.yaw - info.camYaw));
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(5.5, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-5.5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={144} height={144} className="rounded-full border-2 border-[#dfe6ff] shadow-[0_0_0_2px_#04062a]" style={{ imageRendering: "pixelated", background: "#0a0f3a" }} />;
}

function Compass() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const g = getGame();
      const cv = ref.current;
      if (!g || !cv) return;
      const ctx = cv.getContext("2d")!;
      const W = cv.width,
        H = cv.height;
      ctx.clearRect(0, 0, W, H);
      const bearing = Math.atan2(Math.sin(g.camYaw), -Math.cos(g.camYaw));
      const span = Math.PI * 0.9;
      ctx.font = "20px VT323";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(10,14,60,0.55)";
      ctx.fillRect(0, 6, W, H - 12);
      ctx.strokeStyle = "#aab4ee";
      ctx.strokeRect(0.5, 6.5, W - 1, H - 13);
      for (let deg = 0; deg < 360; deg += 15) {
        const rel = wrapPi((deg * Math.PI) / 180 - bearing);
        if (Math.abs(rel) > span / 2) continue;
        const x = W / 2 + (rel / (span / 2)) * (W / 2);
        const cardinal = deg % 90 === 0;
        ctx.fillStyle = cardinal ? "#ffe45a" : "#aab4ee";
        ctx.fillRect(x - 1, cardinal ? 9 : 12, 2, cardinal ? 8 : 5);
        if (cardinal) {
          ctx.fillStyle = deg === 0 ? "#ff6a6a" : "#fff";
          ctx.fillText(["N", "E", "S", "W"][deg / 90], x, 32);
        } else if (deg % 45 === 0) {
          ctx.fillStyle = "#8a96dd";
          ctx.font = "16px VT323";
          ctx.fillText(["NE", "SE", "SW", "NW"][(deg - 45) / 90], x, 30);
          ctx.font = "20px VT323";
        }
      }
      const p = g.pl.pos;
      for (const t of g.getCompassTargets()) {
        const rel = wrapPi(Math.atan2(t.x - p.x, -(t.z - p.z)) - bearing);
        const x = W / 2 + Math.max(-1, Math.min(1, rel / (span / 2))) * (W / 2 - 8);
        const d = Math.round(Math.hypot(t.x - p.x, t.z - p.z));
        ctx.fillStyle = "#ffe45a";
        ctx.strokeStyle = "#000";
        ctx.beginPath();
        ctx.moveTo(x, 8);
        ctx.lineTo(x + 6, 16);
        ctx.lineTo(x, 24);
        ctx.lineTo(x - 6, 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (Math.abs(rel) < span / 2) {
          ctx.fillStyle = "#fff";
          ctx.font = "15px VT323";
          ctx.fillText(`${d}m`, x, H + 4);
          ctx.font = "20px VT323";
        }
      }
      ctx.fillStyle = "#fff";
      ctx.fillRect(W / 2 - 1, 6, 2, 5);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={520} height={44} style={{ imageRendering: "pixelated", textShadow: "2px 2px 0 #000" }} />;
}

const fmtTime = (h: number) => {
  const hh = Math.floor(h) % 24,
    mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
};

export function Hud() {
  const s = useHUD((x) => x);
  const talking = s.screen === "dialogue";
  const quest = s.quests.find((q) => q.id === s.tracked) ?? s.quests.find((q) => q.status !== "done");
  const low = s.hp / s.maxHp < 0.3;
  const night = s.hour < 5.5 || s.hour > 19.5;
  return (
    <div className="absolute inset-0 pointer-events-none select-none font-['VT323']">
      {s.hurt > 0 && <div key={s.hurt} className="absolute inset-0 hurt-flash" />}
      {low && <div className="absolute inset-0" style={{ boxShadow: "inset 0 0 90px rgba(200,0,0,0.5)", animation: "blink 1.2s steps(2) infinite" }} />}

      {/* status */}
      <div className="absolute left-3 top-3 psx-win px-3 py-2 w-[300px]">
        <div className="flex items-baseline justify-between leading-none mb-1">
          <span className="font-px text-[11px] text-[#ffe45a]">
            LV {s.level}
            {s.statPoints > 0 && <span className="text-[#9dffa0]"> · +{s.statPoints}</span>}
          </span>
          <span className="text-[20px]">Wayfarer</span>
          <span className="text-[18px] text-[#ffe45a]">{s.gold} G</span>
        </div>
        <div className="flex items-center gap-2 leading-none">
          <span className="w-7 text-[18px] text-[#9dffa0]">HP</span>
          <div className="flex-1">
            <Bar v={s.hp} max={s.maxHp} cls={low ? "hp-low" : "hp-fill"} h={13} />
          </div>
          <span className="text-[18px] w-[70px] text-right">
            {s.hp}/{s.maxHp}
          </span>
        </div>
        <div className="flex items-center gap-2 leading-none mt-[3px]">
          <span className="w-7 text-[18px] text-[#a0f0ff]">ST</span>
          <div className="flex-1">
            <Bar v={s.stamina} max={s.maxStamina} cls="st-fill" h={9} />
          </div>
          <span className="w-[70px]" />
        </div>
        <div className="flex items-center gap-2 leading-none mt-[3px]">
          <span className="w-7 text-[18px] text-[#ffe08a]">SP</span>
          <div className="flex-1">
            <Bar v={s.sp} max={s.maxSp} cls="sp-fill" h={9} />
          </div>
          <span className="text-[16px] w-[70px] text-right text-[#ffe08a]">{s.sp >= 50 ? "F READY" : ""}</span>
        </div>
        <div className="flex items-center gap-2 leading-none mt-[3px]">
          <span className="w-7 text-[16px] text-[#e0b0ff]">XP</span>
          <div className="flex-1">
            <Bar v={s.xp} max={s.xpNext} cls="xp-fill" h={6} />
          </div>
          <span className="w-[70px]" />
        </div>
      </div>

      {/* minimap */}
      <div className="absolute right-3 top-3 flex flex-col items-end gap-1">
        <Minimap />
        <div className="psx-win-dark px-3 py-0.5 text-[20px] leading-tight text-right min-w-[144px]">
          <div className="text-[#ffe45a]">{s.area || " "}</div>
          <div className="text-[16px] text-[#c8d0ff]">
            {s.zone === "world" ? (night ? "☾ " : "☀ ") : "◆ "}
            {s.zone === "world" ? fmtTime(s.hour) : "Underground"} · Beacons {s.beacons}/3
          </div>
        </div>
      </div>

      {/* compass */}
      <div className="absolute left-1/2 -translate-x-1/2 top-2">
        <Compass />
      </div>

      {/* target */}
      {s.target && (
        <div className="absolute left-1/2 -translate-x-1/2 top-[62px] psx-win-dark px-3 py-1 w-[300px]">
          <div className="text-[20px] leading-none mb-1">{s.target.name}</div>
          <Bar v={s.target.hp} max={s.target.max} cls="hp-low" h={9} />
        </div>
      )}

      {/* boss */}
      {s.boss && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-[70px] w-[620px]">
          <div className="font-px text-[12px] text-center text-[#ffb0f0] mb-2 tracking-widest" style={{ textShadow: "2px 2px 0 #000" }}>
            {s.boss.name.toUpperCase()}
          </div>
          <Bar v={s.boss.hp} max={s.boss.max} cls="boss-fill" h={16} />
        </div>
      )}

      {/* quest tracker */}
      {quest && !talking && (
        <div className="absolute left-3 bottom-3 psx-win-dark px-3 py-2 w-[300px]">
          <div className="text-[16px] text-[#ffe45a] leading-none">{quest.main ? "★ MAIN QUEST" : "◆ SIDE QUEST"}</div>
          <div className="text-[22px] leading-tight">{quest.title}</div>
          <div className="text-[18px] text-[#c8d0ff] leading-tight">
            {quest.status === "ready" ? `Return to ${quest.giver}` : `${quest.text}: ${quest.progress}/${quest.count}`}
          </div>
        </div>
      )}
      {!quest && !talking && s.quests.length === 0 && (
        <div className="absolute left-3 bottom-3 psx-win-dark px-3 py-2 w-[300px]">
          <div className="text-[16px] text-[#ffe45a] leading-none">◆ OBJECTIVE</div>
          <div className="text-[20px] leading-tight">Find Elder Mirel in Haven Village.</div>
        </div>
      )}

      {/* quick info */}
      {!talking && <div className="absolute right-3 bottom-3 psx-win-dark px-3 py-2 text-[18px] leading-tight text-right">
        <div>
          <span className="text-[#ffe45a]">R</span> Heal ×{(s.items.find((i) => i.id === "potion")?.count ?? 0) + (s.items.find((i) => i.id === "bread")?.count ?? 0) + (s.items.find((i) => i.id === "hipotion")?.count ?? 0)}
        </div>
        <div>
          <span className="text-[#ffe45a]">F</span> Whirlwind {s.sp >= 50 ? "✔" : `${s.sp}/50`}
            {s.statPoints > 0 && <span className="ml-3 text-[#9dffa0]">TAB: spend {s.statPoints} pts</span>}
        </div>
        <div className="text-[#a0f0ff]">{s.gliding ? "≈ GLIDING ≈" : "SPACE hold: glide"}</div>
      </div>}

      {/* prompt & hints */}
      <div className="absolute left-1/2 -translate-x-1/2 bottom-[96px] flex flex-col items-center gap-2">
        {s.hint && !talking && !s.boss && <div className="psx-win-dark px-4 py-1 text-[21px] text-[#e8f0ff]">{s.hint}</div>}
        {s.prompt && !talking && (
          <div className="psx-win px-4 py-1 text-[26px]">
            <span className="text-[#ffe45a]">[E]</span> {s.prompt}
          </div>
        )}
      </div>

      {/* toasts */}
      <div className="absolute right-3 top-[250px] flex flex-col items-end gap-1 w-[360px]">
        {s.toasts.map((t) => (
          <div key={t.id} className={`toast-anim psx-win-dark px-3 py-0.5 text-[21px] ${t.kind === "quest" ? "text-[#ffe45a]" : t.kind === "level" ? "text-[#9dffa0]" : t.kind === "gold" ? "text-[#ffd060]" : "text-white"}`}>
            {t.kind === "item" ? "◆ " : t.kind === "quest" ? "★ " : t.kind === "level" ? "▲ " : t.kind === "gold" ? "● " : ""}
            {t.text}
          </div>
        ))}
      </div>

      {/* banner */}
      {s.banner && (
        <div key={s.banner.id} className="absolute left-0 right-0 top-[24%] text-center banner-anim">
          <div className="font-px text-[26px] text-[#fff4c0] tracking-[0.22em]" style={{ textShadow: "3px 3px 0 #1a0a30, 0 0 18px rgba(255,220,120,0.6)" }}>
            {s.banner.text}
          </div>
          {s.banner.sub && <div className="text-[26px] text-[#c8d8ff] mt-2" style={{ textShadow: "2px 2px 0 #000" }}>{s.banner.sub}</div>}
        </div>
      )}
    </div>
  );
}
