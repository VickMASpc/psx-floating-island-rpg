import { useEffect, useRef, useState } from "react";
import { Game, setGame } from "../game/Game";
import { useHUD } from "../game/store";
import { Hud } from "./Hud";
import { Menu } from "./Menu";
import { Loading, Title, Intro, Dead, Ending, DialogueBox } from "./Screens";

const calcZoom = () => Math.max(0.6, Math.min(1.35, window.innerHeight / 780));

export function GameView() {
  const [zoom, setZoom] = useState(calcZoom());
  useEffect(() => {
    const f = () => setZoom(calcZoom());
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  const host = useRef<HTMLDivElement>(null);
  const screen = useHUD((s) => s.screen);
  const fade = useHUD((s) => s.fade);
  const err = useRef<string | null>(null);

  useEffect(() => {
    const g = new Game(host.current!);
    setGame(g);
    g.init().catch((e) => {
      console.error(e);
      err.current = String(e);
    });
    return () => {
      g.dispose();
      setGame(null);
    };
  }, []);

  return (
    <div className="fixed inset-0 bg-black overflow-hidden">
      <div ref={host} className="absolute inset-0" />
      <div className="absolute inset-0 pointer-events-none" style={{ zoom }}>
      {screen === "loading" && <Loading />}
      {screen === "title" && <Title />}
      {screen === "intro" && <Intro />}
      {(screen === "play" || screen === "menu" || screen === "dialogue" || screen === "dead") && <Hud />}
      {screen === "menu" && <Menu />}
      {screen === "dialogue" && <DialogueBox />}
      {screen === "dead" && <Dead />}
      {screen === "ending" && <Ending />}
      </div>
      <div className="absolute inset-0 pointer-events-none scanlines opacity-40" />
      <div className="absolute inset-0 pointer-events-none vignette" />
      <div className="absolute inset-0 bg-black pointer-events-none" style={{ opacity: fade ? 1 : 0, transition: "opacity 0.5s linear" }} />
    </div>
  );
}
