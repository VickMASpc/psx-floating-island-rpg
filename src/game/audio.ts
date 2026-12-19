// Fully procedural audio: generative music, ambience and sound effects via WebAudio.

export type Mood = "day" | "night" | "cave" | "combat" | "boss" | "title" | "none";

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicBus!: GainNode;
  sfxBus!: GainNode;
  reverbSend!: GainNode;
  noiseBuf!: AudioBuffer;
  windGain!: GainNode;
  windFilter!: BiquadFilterNode;
  waterGain!: GainNode;
  caveGain!: GainNode;
  mood: Mood = "none";
  volume = 0.8;
  musicVol = 0.7;
  private nextT = 0;
  private step = 0;
  private bar = 0;
  private timer: number | null = null;
  private birdT = 0;
  private dripT = 0;

  init() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicVol * 0.5;
    this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.9;
    this.sfxBus.connect(this.master);
    // reverb
    const conv = ctx.createConvolver();
    const len = ctx.sampleRate * 2.8;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    conv.buffer = ir;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.6;
    this.reverbSend.connect(conv);
    const rg = ctx.createGain();
    rg.gain.value = 0.7;
    conv.connect(rg).connect(this.musicBus);
    // noise buffer
    const nb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // ambient beds
    const mkNoise = () => {
      const s = ctx.createBufferSource();
      s.buffer = nb;
      s.loop = true;
      s.start();
      return s;
    };
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 500;
    this.windFilter.Q.value = 0.7;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;
    mkNoise().connect(this.windFilter).connect(this.windGain).connect(this.master);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lg = ctx.createGain();
    lg.gain.value = 260;
    lfo.connect(lg).connect(this.windFilter.frequency);
    lfo.start();
    const wf = ctx.createBiquadFilter();
    wf.type = "lowpass";
    wf.frequency.value = 600;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0;
    mkNoise().connect(wf).connect(this.waterGain).connect(this.master);
    // cave drone
    this.caveGain = ctx.createGain();
    this.caveGain.gain.value = 0;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 220;
    for (const f of [36.7, 55.1, 73.6]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = (Math.random() - 0.5) * 12;
      o.connect(lp);
      o.start();
    }
    lp.connect(this.caveGain).connect(this.master);
    this.nextT = ctx.currentTime + 0.2;
    this.timer = window.setInterval(() => this.schedule(), 100);
  }

  setVolumes(master: number, music: number) {
    this.volume = master;
    this.musicVol = music;
    if (this.ctx) {
      this.master.gain.value = master;
      this.musicBus.gain.value = music * 0.5;
    }
  }
  setMood(m: Mood) {
    this.mood = m;
  }

  /** called each frame with environment info */
  tick(dt: number, env: { wind: number; water: number; cave: boolean; day: boolean; outdoors: boolean }) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.windGain.gain.setTargetAtTime(env.cave ? 0.02 : 0.03 + env.wind * 0.1, t, 0.4);
    this.waterGain.gain.setTargetAtTime(env.water * 0.16, t, 0.3);
    this.caveGain.gain.setTargetAtTime(env.cave ? 0.05 : 0, t, 0.8);
    if (env.outdoors && env.day && !env.cave) {
      this.birdT -= dt;
      if (this.birdT < 0) {
        this.birdT = 1.5 + Math.random() * 5;
        this.bird();
      }
    }
    if (env.cave) {
      this.dripT -= dt;
      if (this.dripT < 0) {
        this.dripT = 1 + Math.random() * 4;
        this.tone(1200 + Math.random() * 1400, 0.12, "sine", 0.06, 0, 0.4, true);
      }
    }
  }

  // ------------------------------------------------------- primitives
  tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slideTo?: number, rev = false, bus?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== undefined && slideTo > 0 && slideTo !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo > 5 ? slideTo : freq * slideTo), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(bus ?? this.sfxBus);
    if (rev) g.connect(this.reverbSend);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  noise(dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, when = 0, q = 1, bus?: AudioNode) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus ?? this.sfxBus);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  }
  private bird() {
    const base = 1800 + Math.random() * 1600;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.tone(base * (1 + Math.random() * 0.3), 0.08, "sine", 0.025, i * 0.1, base * 1.5);
  }

  // ------------------------------------------------------- sfx
  sfx(name: string) {
    if (!this.ctx) return;
    switch (name) {
      case "swing":
        this.noise(0.18, 0.28, "bandpass", 1800, 500, 0, 1.5);
        break;
      case "swing3":
        this.noise(0.28, 0.35, "bandpass", 1200, 300, 0, 1.2);
        this.tone(220, 0.2, "triangle", 0.08, 0, 0.5);
        break;
      case "hit":
        this.tone(160, 0.14, "sine", 0.4, 0, 0.35);
        this.noise(0.09, 0.4, "highpass", 1400, 800);
        this.tone(900, 0.05, "square", 0.05);
        break;
      case "crit":
        this.tone(200, 0.2, "sine", 0.45, 0, 0.3);
        this.noise(0.14, 0.45, "highpass", 2400, 1000);
        this.tone(1400, 0.15, "triangle", 0.12, 0, 0.5);
        break;
      case "hurt":
        this.tone(260, 0.28, "sawtooth", 0.2, 0, 0.5);
        this.noise(0.12, 0.3, "lowpass", 900, 300);
        break;
      case "die":
        this.tone(300, 0.4, "sawtooth", 0.18, 0, 0.25);
        this.noise(0.3, 0.3, "lowpass", 1200, 200);
        break;
      case "pickup":
        this.tone(880, 0.1, "square", 0.08);
        this.tone(1320, 0.14, "square", 0.08, 0.07);
        break;
      case "coin":
        this.tone(1568, 0.07, "square", 0.07);
        this.tone(2093, 0.12, "square", 0.07, 0.06);
        break;
      case "chest":
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, "triangle", 0.18, i * 0.09, undefined, true));
        break;
      case "jump":
        this.noise(0.1, 0.1, "bandpass", 500, 900);
        this.tone(300, 0.12, "sine", 0.1, 0, 2);
        break;
      case "land":
        this.noise(0.12, 0.3, "lowpass", 700, 200);
        break;
      case "roll":
        this.noise(0.3, 0.2, "bandpass", 600, 1400, 0, 0.8);
        break;
      case "levelup":
        [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone(f, 0.5, "triangle", 0.2, i * 0.1, undefined, true));
        break;
      case "ui":
        this.tone(660, 0.05, "square", 0.05);
        break;
      case "ui2":
        this.tone(880, 0.06, "square", 0.05);
        this.tone(1320, 0.08, "square", 0.05, 0.05);
        break;
      case "talk":
        this.tone(300 + Math.random() * 140, 0.04, "square", 0.035);
        break;
      case "beacon":
        [220, 330, 440, 660, 880].forEach((f, i) => this.tone(f, 2.4, "sine", 0.14, i * 0.12, undefined, true));
        this.noise(2.0, 0.15, "bandpass", 300, 1800, 0, 0.7);
        break;
      case "potion":
        for (let i = 0; i < 4; i++) this.tone(400 + i * 80, 0.1, "sine", 0.12, i * 0.09, 1.5);
        break;
      case "boom":
        this.tone(90, 0.6, "sine", 0.6, 0, 0.3);
        this.noise(0.5, 0.5, "lowpass", 1400, 90);
        break;
      case "portal":
        this.tone(110, 1.4, "sawtooth", 0.14, 0, 3, true);
        this.noise(1.2, 0.2, "bandpass", 200, 3000, 0, 1);
        break;
      case "glide":
        this.noise(0.5, 0.18, "bandpass", 400, 1400, 0, 0.7);
        break;
      case "special":
        this.noise(0.5, 0.35, "bandpass", 400, 2400, 0, 1);
        this.tone(440, 0.4, "triangle", 0.14, 0, 3, true);
        break;
      case "splash":
        this.noise(0.3, 0.3, "bandpass", 1600, 500, 0, 0.6);
        break;
      case "stepGrass":
        this.noise(0.07, 0.07, "bandpass", 900 + Math.random() * 300, 500, 0, 0.8);
        break;
      case "stepStone":
        this.noise(0.05, 0.1, "highpass", 2000, 1500);
        this.tone(180 + Math.random() * 40, 0.04, "square", 0.025);
        break;
      case "stepWater":
        this.noise(0.12, 0.12, "bandpass", 1400, 600, 0, 0.5);
        break;
      case "stepSand":
        this.noise(0.09, 0.06, "lowpass", 1400, 500);
        break;
      case "shard":
        [1568, 1976, 2349, 3136].forEach((f, i) => this.tone(f, 0.5, "sine", 0.1, i * 0.06, undefined, true));
        break;
      case "roar":
        this.tone(70, 1.2, "sawtooth", 0.3, 0, 0.6, true);
        this.noise(1.0, 0.35, "lowpass", 800, 150);
        break;
      case "heart":
        [130, 196, 261, 392, 523, 784].forEach((f, i) => this.tone(f, 4, "sine", 0.18, i * 0.25, undefined, true));
        break;
    }
  }

  // ------------------------------------------------------- music
  private schedule() {
    const ctx = this.ctx;
    if (!ctx || this.mood === "none") return;
    while (this.nextT < ctx.currentTime + 0.35) {
      this.playStep(this.nextT - ctx.currentTime);
      const bpm = this.mood === "boss" ? 150 : this.mood === "combat" ? 132 : this.mood === "night" ? 54 : this.mood === "cave" ? 50 : this.mood === "title" ? 60 : 68;
      this.nextT += 60 / bpm / 4;
      this.step++;
      if (this.step % 16 === 0) this.bar++;
    }
  }
  private pad(freq: number, when: number, dur: number, vol: number, bright = 900) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = bright;
    for (const det of [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = freq;
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    f.connect(g);
    g.connect(this.musicBus);
    g.connect(this.reverbSend);
  }
  private pluck(freq: number, when: number, vol: number, type: OscillatorType = "triangle", dur = 0.9) {
    this.tone(freq, dur, type, vol, when, undefined, true, this.musicBus);
  }
  private bell(freq: number, when: number, vol: number) {
    this.tone(freq, 2.4, "sine", vol, when, undefined, true, this.musicBus);
    this.tone(freq * 2.76, 1.4, "sine", vol * 0.35, when, undefined, true, this.musicBus);
  }
  private playStep(when: number) {
    const s = this.step % 16;
    const bar = this.bar;
    const mood = this.mood;
    if (mood === "day" || mood === "title") {
      const chords = [
        [50, 57, 61, 64, 66],
        [47, 54, 57, 62, 66],
        [43, 50, 54, 59, 62],
        [45, 52, 57, 61, 64],
      ];
      const c = chords[Math.floor(bar / 2) % 4];
      if (s === 0 && bar % 2 === 0) for (const n of c) this.pad(mtof(n), when, 7.2, 0.035, 1000);
      const scale = [62, 64, 66, 69, 71, 74, 76, 78, 81];
      if (s % 2 === 0 && Math.random() < 0.34) this.pluck(mtof(scale[Math.floor(Math.random() * scale.length)]), when, 0.06);
      if (s === 0 && bar % 2 === 0) this.pluck(mtof(c[0] - 12), when, 0.14, "sine", 3);
      if (s === 8 && bar % 4 === 1) this.bell(mtof(scale[Math.floor(Math.random() * 5) + 4]), when, 0.04);
    } else if (mood === "night") {
      const chords = [
        [45, 52, 57, 60, 64],
        [41, 48, 53, 57, 60],
        [48, 55, 59, 62, 64],
        [43, 50, 55, 59, 62],
      ];
      const c = chords[Math.floor(bar / 2) % 4];
      if (s === 0 && bar % 2 === 0) for (const n of c) this.pad(mtof(n), when, 9.5, 0.04, 700);
      const sc = [57, 60, 62, 64, 67, 69, 72, 74, 76];
      if (s % 4 === 0 && Math.random() < 0.3) this.bell(mtof(sc[Math.floor(Math.random() * sc.length)]), when, 0.05);
    } else if (mood === "cave") {
      if (s === 0 && bar % 3 === 0) {
        for (const n of [38, 45, 50]) this.pad(mtof(n), when, 10, 0.05, 420);
      }
      const sc = [64, 65, 67, 69, 70, 72, 76, 77];
      if (s % 8 === 0 && Math.random() < 0.4) this.bell(mtof(sc[Math.floor(Math.random() * sc.length)]), when, 0.06);
    } else if (mood === "combat" || mood === "boss") {
      const boss = mood === "boss";
      const root = boss ? 38 : 45;
      const prog = boss ? [0, 0, 1, 0, 3, 3, 1, -2] : [0, 0, -4, -2];
      const r = root + prog[bar % prog.length];
      if (s % 4 === 0) this.tone(150, 0.14, "sine", 0.5, when, 0.3, false, this.musicBus);
      if (s === 4 || s === 12) this.noise(0.14, 0.3, "bandpass", 2400, 1800, when, 1, this.musicBus);
      if (s % 2 === 0) this.noise(0.03, 0.08, "highpass", 6000, 6000, when, 1, this.musicBus);
      if (s % 2 === 0) this.pluck(mtof(r), when, 0.18, "sawtooth", 0.2);
      const arp = boss ? [0, 3, 6, 9, 12, 9, 6, 3] : [0, 3, 7, 10, 12, 10, 7, 3];
      if (s % 2 === 1) this.pluck(mtof(r + 24 + arp[(s >> 1) % 8]), when, 0.07, "square", 0.18);
      if (s === 0) for (const n of [r + 12, r + 19]) this.pad(mtof(n), when, 3.4, 0.04, 1400);
    }
  }
  dispose() {
    if (this.timer) clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
