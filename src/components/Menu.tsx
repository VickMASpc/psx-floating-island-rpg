import { useEffect, useRef, useState } from "react";
import { useHUD, store } from "../game/store";
import { getGame } from "../game/Game";
import { drawIcon } from "./Hud";

const fmtPlay = (s: number) => `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;

function FullMap() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const g = getGame();
      const cv = ref.current;
      if (!g || !cv) return;
      const info = g.getMapInfo();
      const ctx = cv.getContext("2d")!;
      const S = cv.width;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = "#0a0f3a";
      ctx.fillRect(0, 0, S, S);
      // parchment grid
      ctx.strokeStyle = "rgba(170,180,238,0.15)";
      for (let i = 0; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo((i * S) / 8, 0);
        ctx.lineTo((i * S) / 8, S);
        ctx.moveTo(0, (i * S) / 8);
        ctx.lineTo(S, (i * S) / 8);
        ctx.stroke();
      }
      const img = info.zone === "world" ? info.world : info.cave;
      const ext = info.zone === "world" ? info.half * 1.3 : info.half;
      const inset = (S * (1 - info.half / ext)) / 2;
      if (img) ctx.drawImage(img, inset, inset, S - inset * 2, S - inset * 2);
      const k = S / (ext * 2);
      ctx.font = "18px VT323";
      ctx.textAlign = "center";
      for (const m of info.markers) {
        const x = (m.x + ext) * k,
          y = (m.z + ext) * k;
        drawIcon(ctx, m.type, x, y, 6, m.lit);
        if (m.type !== "islet" || true) {
          ctx.fillStyle = "#fff";
          ctx.strokeStyle = "#000";
          ctx.lineWidth = 3;
          ctx.strokeText(m.label, x, y - 11);
          ctx.fillText(m.label, x, y - 11);
        }
      }
      for (const t of g.getCompassTargets()) {
        const x = (t.x + ext) * k,
          y = (t.z + ext) * k;
        ctx.strokeStyle = "#ffe45a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 11 + Math.sin(performance.now() / 200) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      const px = (info.x + ext) * k,
        py = (info.z + ext) * k;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.PI - info.yaw);
      ctx.fillStyle = "#ff4a4a";
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(8, 9);
      ctx.lineTo(0, 5);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "#ffe45a";
      ctx.font = "22px VT323";
      ctx.textAlign = "left";
      ctx.fillText("N ↑", 8, 22);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={560} height={560} className="border-2 border-[#dfe6ff]" style={{ imageRendering: "pixelated", width: 500, height: 500 }} />;
}

const TABS: { id: "status" | "items" | "quests" | "map" | "options"; label: string }[] = [
  { id: "status", label: "CHARACTER" },
  { id: "items", label: "ITEMS" },
  { id: "quests", label: "QUESTS" },
  { id: "map", label: "MAP" },
  { id: "options", label: "OPTIONS" },
];

export function Menu() {
  const s = useHUD((x) => x);
  const g = getGame()!;
  const [sel, setSel] = useState(0);
  const [qsel, setQsel] = useState(0);
  const items = s.items;
  const it = items[Math.min(sel, items.length - 1)];
  const quests = s.quests;
  const q = quests[Math.min(qsel, quests.length - 1)];
  return (
    <div data-ui className="absolute inset-0 flex items-center justify-center bg-black/55 pointer-events-auto">
      <div className="psx-win w-[960px] h-[640px] flex flex-col p-3">
        <div className="flex gap-1 mb-2 border-b-2 border-[#8a98ee] pb-2">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => g.setTab(t.id)} className={`font-px text-[11px] px-3 py-2 ${s.tab === t.id ? "bg-[#ffe45a] text-[#10104a]" : "text-[#c8d0ff] hover:text-white"}`} style={s.tab === t.id ? { textShadow: "none" } : undefined}>
              {t.label}
            </button>
          ))}
          <div className="flex-1" />
          <span className="text-[20px] text-[#ffe45a] self-center">{s.gold} G</span>
        </div>

        <div className="flex-1 overflow-hidden">
          {s.tab === "status" && (
            <div className="grid grid-cols-[1.02fr_1.12fr_0.96fr] gap-5 h-full">
              {/* attributes & vitals */}
              <div className="text-[23px] leading-[1.22] overflow-y-auto pr-1">
                <div className="flex items-center justify-between mb-2">
                  <div className="font-px text-[13px] text-[#ffe45a]">WAYFARER · LV {s.level}</div>
                  {s.statPoints > 0 && (
                    <div className="font-px text-[10px] bg-[#9dffa0] text-[#10104a] px-2 py-1 animate-pulse" style={{ textShadow: "none" }}>
                      {s.statPoints} PTS TO SPEND
                    </div>
                  )}
                </div>
                <div className="psx-win-dark p-2 mb-3">
                  <div className="font-px text-[10px] text-[#aab4ee] mb-1">ATTRIBUTES</div>
                  {([
                    ["STR", "str", "attack · crit power"],
                    ["VIT", "vit", "max HP · defense"],
                    ["AGI", "agi", "crit rate · speed"],
                    ["SPI", "spi", "max SP · SP gain"],
                  ] as const).map(([k, key, desc]) => (
                    <div key={k} className="flex items-center gap-2 border-b border-[#2a3590] py-[3px]">
                      <span className="w-[52px] text-[#ffe45a]">{k}</span>
                      <span className="w-8 text-right">{s[key]}</span>
                      <button
                        onClick={() => g.allocateStat(key)}
                        disabled={s.statPoints <= 0}
                        className={`w-8 h-7 font-px text-[11px] border-2 ${s.statPoints > 0 ? "border-[#9dffa0] text-[#9dffa0] hover:bg-[#9dffa0] hover:text-[#10104a]" : "border-[#2a3590] text-[#4a5590]"}`}
                        style={{ textShadow: "none" }}
                      >
                        +
                      </button>
                      <span className="text-[15px] text-[#8a98ee] leading-tight">{desc}</span>
                    </div>
                  ))}
                </div>
                <Row k="HP" v={`${s.hp} / ${s.maxHp}`} />
                <Row k="Stamina" v={`${Math.round(s.stamina)} / ${s.maxStamina}`} />
                <Row k="Spirit" v={`${s.sp} / ${s.maxSp}`} />
                <Row k="EXP" v={`${s.xp} / ${s.xpNext}`} />
                <Row k="Gold" v={`${s.gold} G`} />
              </div>
              {/* combat, gear, blessings, journey */}
              <div className="text-[22px] leading-[1.2] overflow-y-auto pr-1">
                <div className="font-px text-[11px] text-[#ffe45a] mb-1">COMBAT</div>
                <Row k="Attack" v={`${s.atk}`} />
                <Row k="Defense" v={`${s.def}`} />
                <Row k="Crit rate" v={`${Math.round(s.crit * 100)}%`} />
                <Row k="Crit power" v={`${Math.round(s.critDmg * 100)}%`} />
                <Row k="Move speed" v={`×${s.spdMul.toFixed(2)}`} />
                <div className="font-px text-[11px] text-[#ffe45a] mt-3 mb-1">EQUIPMENT</div>
                <Row k="Weapon" v={s.weapon || "None"} />
                <Row k="Armor" v={s.armor} />
                <div className="font-px text-[11px] text-[#ffe45a] mt-3 mb-1">BLESSINGS</div>
                {s.blessings.length === 0 ? (
                  <div className="text-[17px] text-[#8a98ee] leading-tight">None yet. Six shrines across the island guard them — pray at their altars and defeat the guardians.</div>
                ) : (
                  s.blessings.map((b) => (
                    <div key={b.id} className="mb-1">
                      <div className="text-[#9dffa0]">{b.name}</div>
                      <div className="text-[15px] text-[#aab4ee] leading-tight">{b.desc}</div>
                    </div>
                  ))
                )}
                <div className="font-px text-[11px] text-[#ffe45a] mt-3 mb-1">JOURNEY</div>
                <Row k="Beacons lit" v={`${s.beacons} / 3`} />
                <Row k="Sky Shards" v={`${s.shards} / 7`} />
                <Row k="Foes defeated" v={`${s.kills}`} />
                <Row k="Play time" v={fmtPlay(s.playTime)} />
              </div>
              {/* controls */}
              <div className="text-[20px] leading-[1.18] text-[#d8e0ff] overflow-y-auto">
                <div className="font-px text-[11px] text-[#ffe45a] mb-2">CONTROLS</div>
                {[
                  ["W A S D", "Move"],
                  ["Mouse / Arrows", "Look"],
                  ["Shift", "Sprint"],
                  ["Space", "Jump · hold in air to glide"],
                  ["J / Left click", "Attack (3-hit combo)"],
                  ["K / Right click", "Dodge roll (invincible)"],
                  ["F", "Whirlwind (50 SP)"],
                  ["E", "Interact / Talk / Open"],
                  ["R", "Quick heal"],
                  ["Tab / M / I", "Menu / Map / Items"],
                  ["Wheel", "Camera zoom"],
                ].map(([a, b]) => (
                  <div key={a} className="flex justify-between border-b border-[#2a3590] py-[1px]">
                    <span className="text-[#ffe45a]">{a}</span>
                    <span>{b}</span>
                  </div>
                ))}
                <div className="mt-3 text-[17px] text-[#9aa8ee] leading-tight">Sleep in a bed to pass the night. Rest at shrines to heal and save. The wind columns at the rim lift you toward the floating isles.</div>
              </div>
            </div>
          )}

          {s.tab === "items" && (
            <div className="grid grid-cols-[1fr_1.1fr] gap-4 h-full">
              <div className="overflow-y-auto pr-2 text-[24px]">
                {items.length === 0 && <div className="text-[#9aa8ee]">Your pack is empty.</div>}
                {items.map((i, k) => (
                  <button key={i.id} onClick={() => setSel(k)} onDoubleClick={() => g.useItem(i.id)} className={`psx-btn ${k === sel ? "sel" : ""}`}>
                    <span className={i.kind === "quest" ? "text-[#ffe45a]" : ""}>{i.name}</span>
                    {i.equipped && <span className="text-[#9dffa0] text-[18px]"> [E]</span>}
                    <span className="float-right">×{i.count}</span>
                  </button>
                ))}
              </div>
              <div className="psx-win-dark p-3 text-[23px] leading-tight">
                {it ? (
                  <>
                    <div className="font-px text-[13px] text-[#ffe45a] mb-2">{it.name.toUpperCase()}</div>
                    <div className="text-[#d8e0ff] mb-3">{it.desc}</div>
                    <div className="text-[18px] text-[#9aa8ee] mb-3">Type: {it.kind}</div>
                    {(it.kind === "consumable" || it.kind === "weapon" || it.kind === "armor") && (
                      <button onClick={() => g.useItem(it.id)} className="font-px text-[11px] bg-[#ffe45a] text-[#10104a] px-4 py-2 hover:bg-white" style={{ textShadow: "none" }}>
                        {it.kind === "consumable" ? "USE" : it.equipped ? (it.kind === "armor" ? "UNEQUIP" : "EQUIPPED") : "EQUIP"}
                      </button>
                    )}
                  </>
                ) : (
                  <div className="text-[#9aa8ee]">Select an item.</div>
                )}
              </div>
            </div>
          )}

          {s.tab === "quests" && (
            <div className="grid grid-cols-[1fr_1.4fr] gap-4 h-full">
              <div className="overflow-y-auto pr-2 text-[23px]">
                {quests.length === 0 && <div className="text-[#9aa8ee]">No quests yet. Speak to the people of Haven.</div>}
                {quests.map((x, k) => (
                  <button key={x.id} onClick={() => setQsel(k)} className={`psx-btn ${k === qsel ? "sel" : ""}`}>
                    <span className={x.status === "done" ? "text-[#7c86bb] line-through" : x.main ? "text-[#ffe45a]" : ""}>{x.title}</span>
                    {x.status === "ready" && <span className="text-[#9dffa0] text-[18px]"> ✔</span>}
                    {s.tracked === x.id && <span className="float-right text-[#a0f0ff] text-[16px]">TRACKED</span>}
                  </button>
                ))}
              </div>
              <div className="psx-win-dark p-3 text-[22px] leading-tight overflow-y-auto">
                {q ? (
                  <>
                    <div className="font-px text-[12px] text-[#ffe45a] mb-2">{q.main ? "MAIN QUEST" : "SIDE QUEST"}</div>
                    <div className="text-[28px] mb-1">{q.title}</div>
                    <div className="text-[#c8d0ff] mb-3">{q.desc}</div>
                    <div className="mb-1">
                      {q.status === "done" ? "Completed." : q.status === "ready" ? `Return to ${q.giver} to claim your reward.` : `${q.text}: ${q.progress}/${q.count}`}
                    </div>
                    <div className="text-[18px] text-[#9aa8ee] mb-3">Giver: {q.giver}</div>
                    {q.status !== "done" && (
                      <button onClick={() => getGame()!.setTracked(q.id)} className="font-px text-[11px] bg-[#a0f0ff] text-[#10104a] px-4 py-2 hover:bg-white" style={{ textShadow: "none" }}>
                        TRACK
                      </button>
                    )}
                  </>
                ) : (
                  <div className="text-[#9aa8ee]">Select a quest.</div>
                )}
              </div>
            </div>
          )}

          {s.tab === "map" && (
            <div className="flex gap-4 h-full">
              <FullMap />
              <div className="text-[20px] leading-tight text-[#d8e0ff] pt-2">
                <div className="font-px text-[12px] text-[#ffe45a] mb-3">LEGEND</div>
                {[
                  ["■", "#ffe45a", "Village"],
                  ["▲", "#ff6a4a", "Camp / Outpost"],
                  ["◆", "#9ae8ff", "Wind Beacon"],
                  ["●", "#6ad8ff", "Rest shrine"],
                  ["●", "#b06aff", "Hollowdeep Gate"],
                  ["◇", "#ffffff", "Floating isle"],
                  ["◎", "#ffe45a", "Tracked objective"],
                ].map(([i, c, t]) => (
                  <div key={t}>
                    <span style={{ color: c }}>{i}</span> {t}
                  </div>
                ))}
                <div className="mt-4 text-[#9aa8ee]">You are the red arrow. North is up.</div>
                <div className="mt-2 text-[#9aa8ee]">Rest at shrines to heal, save, and set your return point.</div>
              </div>
            </div>
          )}

          {s.tab === "options" && (
            <div className="text-[24px] leading-[1.35] max-w-[620px]">
              <Slider label="Master volume" v={s.settings.volume} on={(v) => g.setSetting("volume", v)} />
              <Slider label="Music volume" v={s.settings.music} on={(v) => g.setSetting("music", v)} />
              <Slider label="Look speed" v={s.settings.sens} min={0.3} max={2.5} on={(v) => g.setSetting("sens", v)} />
              <div className="flex items-center justify-between py-1">
                <span>Render resolution</span>
                <div className="flex gap-2">
                  {[
                    [224, "PS1"],
                    [270, "270p"],
                    [360, "360p"],
                    [540, "540p"],
                  ].map(([r, l]) => (
                    <button key={r} onClick={() => g.setSetting("res", r as number)} className={`px-2 text-[20px] border-2 ${s.settings.res === r ? "bg-[#ffe45a] text-[#10104a] border-white" : "border-[#8a98ee] text-[#c8d0ff]"}`} style={s.settings.res === r ? { textShadow: "none" } : undefined}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <Toggle label="Invert camera Y" v={s.settings.invertY} on={(v) => g.setSetting("invertY", v)} />
              <Toggle label="Guide hints" v={s.settings.hints} on={(v) => g.setSetting("hints", v)} />
              <div className="flex gap-3 mt-5">
                <button onClick={() => { g.save(); g.toast("Game saved", "info"); }} className="font-px text-[11px] bg-[#9dffa0] text-[#10104a] px-4 py-2 hover:bg-white" style={{ textShadow: "none" }}>
                  SAVE GAME
                </button>
                <button onClick={() => g.quitToTitle()} className="font-px text-[11px] bg-[#ff9a8a] text-[#2a0a0a] px-4 py-2 hover:bg-white" style={{ textShadow: "none" }}>
                  QUIT TO TITLE
                </button>
              </div>
              <div className="text-[18px] text-[#9aa8ee] mt-4">Progress is also saved automatically every few minutes and when you rest at a shrine.</div>
            </div>
          )}
        </div>

        <div className="flex justify-between items-center pt-2 border-t-2 border-[#8a98ee] mt-2">
          <span className="text-[18px] text-[#9aa8ee]">Tab / Esc: resume · M: map · I: items</span>
          <button onClick={() => g.resume()} className="font-px text-[12px] bg-[#ffe45a] text-[#10104a] px-5 py-2 hover:bg-white" style={{ textShadow: "none" }}>
            RESUME ▶
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between border-b border-[#2a3590] py-[2px]">
      <span className="text-[#aab4ee]">{k}</span>
      <span>{v}</span>
    </div>
  );
}
function Slider({ label, v, on, min = 0, max = 1 }: { label: string; v: number; on: (v: number) => void; min?: number; max?: number }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.05} value={v} onChange={(e) => on(parseFloat(e.target.value))} />
    </div>
  );
}
function Toggle({ label, v, on }: { label: string; v: boolean; on: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span>{label}</span>
      <button onClick={() => on(!v)} className={`px-3 text-[20px] border-2 ${v ? "bg-[#ffe45a] text-[#10104a] border-white" : "border-[#8a98ee] text-[#c8d0ff]"}`} style={v ? { textShadow: "none" } : undefined}>
        {v ? "ON" : "OFF"}
      </button>
    </div>
  );
}
export { store };
