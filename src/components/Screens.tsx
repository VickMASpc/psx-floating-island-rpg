import { useEffect, useState } from "react";
import { useHUD } from "../game/store";
import { getGame } from "../game/Game";

export function Loading() {
  const p = useHUD((s) => s.loadP);
  const m = useHUD((s) => s.loadMsg);
  const tips = ["Hold SPACE in the air to glide.", "Rest at glowing shrines to heal and save.", "Wind columns at the rim will lift you toward the floating isles.", "Roll through attacks: you are invincible for a moment.", "Sky Shards chime softly when you are near."];
  const [tip] = useState(() => tips[Math.floor(Math.random() * tips.length)]);
  return (
    <div className="absolute inset-0 bg-black flex flex-col items-center justify-center gap-6">
      <div className="font-px text-[34px] logo-grad">AELORIA</div>
      <div className="w-[420px]">
        <div className="bar-track" style={{ height: 18 }}>
          <div className="bar-fill st-fill" style={{ width: `${Math.round(p * 100)}%`, transition: "width 0.2s" }} />
        </div>
      </div>
      <div className="text-[24px] text-[#c8d0ff]">{m}</div>
      <div className="text-[20px] text-[#6a76c0] absolute bottom-10">Tip: {tip}</div>
    </div>
  );
}

export function Title() {
  const hasSave = useHUD((s) => s.hasSave);
  const [sel, setSel] = useState(hasSave ? 1 : 0);
  const [help, setHelp] = useState(false);
  const g = getGame()!;
  const options = [
    { label: "NEW GAME", ok: true },
    { label: "CONTINUE", ok: hasSave },
    { label: "CONTROLS", ok: true },
  ];
  const act = (i: number) => {
    if (!options[i].ok) return;
    if (i === 0) g.startNewGame();
    else if (i === 1) g.continueGame();
    else setHelp((h) => !h);
  };
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (help) {
        if (e.code === "Escape" || e.code === "Enter") setHelp(false);
        return;
      }
      if (e.code === "ArrowDown" || e.code === "KeyS") setSel((s) => (s + 1) % 3);
      else if (e.code === "ArrowUp" || e.code === "KeyW") setSel((s) => (s + 2) % 3);
      else if (e.code === "Enter" || e.code === "Space") act(sel);
      g.audio.init();
    };
    window.addEventListener("keydown", kd);
    return () => window.removeEventListener("keydown", kd);
  });
  return (
    <div data-ui className="absolute inset-0 pointer-events-auto" onMouseDown={() => g.audio.init()}>
      <div className="absolute inset-0 vignette" />
      <div className="absolute inset-x-0 top-[9%] text-center">
        <div className="font-px text-[84px] logo-grad leading-none tracking-[0.1em]">AELORIA</div>
        <div className="font-px text-[14px] text-[#e8f0ff] mt-5 tracking-[0.35em]" style={{ textShadow: "3px 3px 0 #1a1040" }}>
          CHRONICLES OF THE SKY ISLAND
        </div>
      </div>
      <div className="absolute left-1/2 -translate-x-1/2 bottom-[13%] w-[320px] psx-win p-3">
        {options.map((o, i) => (
          <button key={o.label} onMouseEnter={() => setSel(i)} onClick={() => act(i)} className={`psx-btn font-px text-[15px] py-2 ${sel === i ? "sel" : ""} ${o.ok ? "" : "disabled"}`}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="absolute bottom-3 inset-x-0 text-center text-[18px] text-[#c8d0ff]" style={{ textShadow: "2px 2px 0 #000" }}>
        ↑↓ select · ENTER confirm · best with headphones &amp; fullscreen (F11)
      </div>
      {help && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center" onClick={() => setHelp(false)}>
          <div className="psx-win p-6 w-[720px] text-[23px] leading-[1.3]">
            <div className="font-px text-[14px] text-[#ffe45a] mb-4">HOW TO PLAY</div>
            <div className="grid grid-cols-2 gap-x-8">
              {[
                ["W A S D", "Move"],
                ["Mouse", "Look (click to capture)"],
                ["Shift", "Sprint"],
                ["Space", "Jump · hold to glide"],
                ["J / L-Click", "Attack combo"],
                ["K / R-Click", "Dodge roll"],
                ["F", "Whirlwind special"],
                ["E", "Interact / talk"],
                ["R", "Quick heal"],
                ["Tab / M / I", "Menu / map / items"],
              ].map(([a, b]) => (
                <div key={a} className="flex justify-between border-b border-[#2a3590]">
                  <span className="text-[#ffe45a]">{a}</span>
                  <span>{b}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 text-[#c8d0ff]">Explore a massive floating island: plains, forests, towering peaks, a mesa, a marsh, waterfalls over the rim, and the cavern of Hollowdeep. Glide from high places and ride the wind columns to reach the floating isles.</div>
            <div className="mt-3 text-[#9aa8ee] text-center">Click or press ENTER to close</div>
          </div>
        </div>
      )}
    </div>
  );
}

const PAGES = [
  "Beneath the clouds, there is nothing.\nAbove them, only wind.",
  "Aeloria has drifted on that wind since before the first king.\nBut each season the wind grows quieter, and the island sinks a little lower.",
  "You arrive in the village of Haven at the break of morning,\nwith a worn blade, a borrowed cloak...\nand a rumor that someone here can save the sky.",
];

export function Intro() {
  const [page, setPage] = useState(0);
  const [n, setN] = useState(0);
  const text = PAGES[page];
  useEffect(() => {
    setN(0);
    const id = setInterval(() => setN((v) => v + 1), 38);
    return () => clearInterval(id);
  }, [page]);
  const next = () => {
    const g = getGame()!;
    if (n < text.length) return setN(text.length);
    g.audio.sfx("ui");
    if (page < PAGES.length - 1) setPage(page + 1);
    else g.beginPlay(true);
  };
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.code === "Enter" || e.code === "Space") next();
      if (e.code === "Escape") getGame()!.beginPlay(true);
    };
    window.addEventListener("keydown", kd);
    return () => window.removeEventListener("keydown", kd);
  });
  return (
    <div data-ui className="absolute inset-0 bg-black/90 flex flex-col items-center justify-center pointer-events-auto" onClick={next}>
      <div className="text-[32px] leading-[1.5] text-center text-[#e8f0ff] whitespace-pre-line min-h-[160px] px-10" style={{ textShadow: "2px 2px 0 #000" }}>
        {text.slice(0, n)}
        <span style={{ animation: "blink 0.7s steps(2) infinite" }}>▮</span>
      </div>
      <div className="absolute bottom-8 text-[20px] text-[#6a76c0]">click / ENTER to continue · ESC to skip</div>
    </div>
  );
}

export function Dead() {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{ background: "radial-gradient(ellipse at center, rgba(60,0,0,0.5), rgba(0,0,0,0.9))" }}>
      <div className="font-px text-[44px] text-[#c01818] tracking-[0.2em]" style={{ textShadow: "4px 4px 0 #000", animation: "bannerIn 3s ease-out forwards" }}>
        YOU DIED
      </div>
    </div>
  );
}

export function Ending() {
  const s = useHUD((x) => x);
  const g = getGame()!;
  const [n, setN] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setN((v) => v + 1), 40);
    return () => clearInterval(id);
  }, []);
  return (
    <div data-ui className="absolute inset-0 pointer-events-auto flex items-center justify-center" style={{ background: "radial-gradient(ellipse at center, rgba(255,230,150,0.35), rgba(10,10,40,0.95))" }}>
      <div className="psx-win p-8 w-[760px] text-center">
        <div className="font-px text-[30px] logo-grad mb-5">THE WINDS RETURN</div>
        <div className="text-[27px] leading-[1.35] min-h-[120px]">{s.endingText.slice(0, n)}</div>
        <div className="mt-4 text-[22px] text-[#ffe45a]">
          Level {s.level} · {s.kills} foes defeated · {Math.floor(s.playTime / 60)} min · Beacons {s.beacons}/3 · Shards {s.shards}/7
        </div>
        <button onClick={() => g.continueAfterEnding()} className="mt-6 font-px text-[13px] bg-[#ffe45a] text-[#10104a] px-6 py-3 hover:bg-white" style={{ textShadow: "none" }}>
          CONTINUE EXPLORING
        </button>
      </div>
    </div>
  );
}

function useTyper(text: string) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    let i = 0;
    const id = setInterval(() => {
      i += 2;
      setN(i);
      if (i % 6 === 0) getGame()?.audio.sfx("talk");
      if (i >= text.length) clearInterval(id);
    }, 24);
    return () => clearInterval(id);
  }, [text]);
  return text.slice(0, n);
}

export function DialogueBox() {
  const d = useHUD((s) => s.dialogue);
  const g = getGame()!;
  const text = useTyper(d?.text ?? "");
  if (!d) return null;
  const done = text.length >= d.text.length;
  if (d.shop) {
    const e = d.shop.entries[Math.min(d.sel, d.shop.entries.length - 1)];
    return (
      <div data-ui className="absolute inset-x-0 bottom-6 flex justify-center pointer-events-auto">
        <div className="psx-win w-[900px] p-4 relative">
          <div className="absolute -top-5 left-6 psx-win px-4 py-0 text-[22px] text-[#ffe45a]">{d.speaker}</div>
          <div className="flex justify-between text-[22px] text-[#c8d0ff] mb-2">
            <span>{d.text}</span>
            <span className="text-[#ffe45a]">Gold: {d.shop.gold}</span>
          </div>
          <div className="grid grid-cols-[1fr_1fr] gap-4">
            <div>
              {d.shop.entries.map((en, i) => (
                <button
                  key={en.label + i}
                  onMouseEnter={() => {
                    const gm = getGame();
                    if (gm?.dlg) {
                      gm.dlg.sel = i;
                      gm.syncDialogue();
                    }
                  }}
                  onClick={() => g.choose(i)}
                  className={`psx-btn text-[24px] ${i === d.sel ? "sel" : ""}`}
                >
                  {en.label}
                  {en.price > 0 && <span className={`float-right ${d.shop!.gold >= en.price ? "text-[#ffe45a]" : "text-[#ff7a6a]"}`}>{en.price} G</span>}
                  {en.price < 0 && <span className="float-right text-[#9dffa0]">+{-en.price} G</span>}
                </button>
              ))}
            </div>
            <div className="psx-win-dark p-3 text-[22px] text-[#d8e0ff] min-h-[100px]">{e?.desc || "Come again!"}</div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div data-ui className="absolute inset-x-0 bottom-6 flex justify-center pointer-events-auto" onClick={() => !d.choices && g.advance()}>
      <div className="psx-win w-[900px] min-h-[170px] p-5 relative">
        <div className="absolute -top-5 left-6 psx-win px-4 py-0 text-[22px] text-[#ffe45a]">{d.speaker}</div>
        <div className="text-[28px] leading-[1.25] min-h-[100px]">{text}</div>
        {d.choices && done ? (
          <div className="mt-2 border-t border-[#4a58c0] pt-2">
            {d.choices.map((c, i) => (
              <button key={c} onMouseEnter={() => {
                const gm = getGame();
                if (gm?.dlg) {
                  gm.dlg.sel = i;
                  gm.syncDialogue();
                }
              }} onClick={(ev) => { ev.stopPropagation(); g.choose(i); }} className={`psx-btn text-[26px] ${i === d.sel ? "sel" : ""}`}>
                {i + 1}. {c}
              </button>
            ))}
          </div>
        ) : (
          done && <div className="absolute right-5 bottom-3 text-[#ffe45a] text-[24px]" style={{ animation: "blink 0.8s steps(2) infinite" }}>▼</div>
        )}
        <div className="absolute left-5 bottom-2 text-[16px] text-[#8a98ee]">{d.total > 1 ? `${d.line + 1}/${d.total}` : ""}</div>
      </div>
    </div>
  );
}
