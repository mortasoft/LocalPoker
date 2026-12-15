import { audioEngine } from './audio/engine';

/**
 * Adaptive, generative lounge-jazz score built from stems that crossfade with context:
 *  - lobby   : warm & present (Rhodes comping, walking bass, brushes, vibraphone melody)
 *  - table   : minimal (soft bass + light brushes, faint pad)
 *  - tension : table + subtle heartbeat pulse, low ostinato and an atmospheric pad
 * Notes are scheduled ahead on the audio clock (look-ahead scheduler) for tight timing.
 */

export type MusicTrack = 'menu' | 'game' | null;
export type MusicIntensity = 'calm' | 'tension';
type Mode = 'lobby' | 'table' | 'tension';
type Stem = 'keys' | 'bass' | 'drums' | 'melody' | 'pad' | 'pulse';

const MUSIC_ENABLED_KEY = 'mortapoker_music_enabled';
const MUSIC_VOLUME_KEY = 'mortapoker_music_volume';
const DEFAULT_VOLUME = 0.45;

const BPM = 78;
const SWING = 0.62;
const LOOKAHEAD = 0.18;
const TICK_MS = 25;

const MIX: Record<Mode, Record<Stem, number>> = {
  lobby: { keys: 1, bass: 0.9, drums: 0.75, melody: 0.75, pad: 0.3, pulse: 0 },
  table: { keys: 0.22, bass: 0.8, drums: 0.55, melody: 0, pad: 0.35, pulse: 0 },
  tension: { keys: 0.12, bass: 0.85, drums: 0.45, melody: 0, pad: 0.7, pulse: 0.75 },
};

interface Chord {
  voicing: number[]; // MIDI, mid register
  bass: number[]; // [root, 3rd, 5th, 7th] low register
}

// D dorian ii–V flavoured 8-bar cycle
const PROGRESSION: Chord[] = [
  { voicing: [53, 57, 60, 64], bass: [38, 41, 45, 48] }, // Dm9
  { voicing: [53, 57, 59, 64], bass: [43, 47, 50, 41] }, // G13
  { voicing: [52, 55, 59, 62], bass: [36, 40, 43, 47] }, // Cmaj9
  { voicing: [55, 60, 64, 69], bass: [45, 48, 52, 43] }, // Am7
  { voicing: [53, 57, 62, 65], bass: [46, 50, 53, 45] }, // Bbmaj7
  { voicing: [50, 55, 58, 62], bass: [40, 43, 46, 38] }, // Em7b5
  { voicing: [49, 55, 58, 61], bass: [45, 49, 52, 43] }, // A7b9
  { voicing: [53, 57, 60, 64], bass: [38, 41, 45, 48] }, // Dm9
];

const MELODY_SCALE = [69, 71, 72, 74, 76, 77, 79, 81, 84];
const RHYTHMS: number[][] = [
  [0, 3, 4],
  [1, 2, 5],
  [0, 2, 3, 6],
  [3, 5],
  [],
  [0, 5, 6],
];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

class LoungeMusic {
  private enabled: boolean;
  private volume: number;
  private track: MusicTrack = null;
  private intensity: MusicIntensity = 'calm';
  private mode: Mode = 'lobby';

  private stems = new Map<Stem, GainNode>();
  private stemTargets = new Map<Stem, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private nextTime = 0;
  private step = 0; // eighth-note index in the 8-bar cycle (0..63)
  private melodyPlan: (number | null)[] = [];
  private noise: AudioBuffer | null = null;

  constructor() {
    const savedEnabled = localStorage.getItem(MUSIC_ENABLED_KEY);
    this.enabled = savedEnabled === null ? true : savedEnabled === '1';
    const rawVol = Number(localStorage.getItem(MUSIC_VOLUME_KEY));
    this.volume = Number.isFinite(rawVol) && rawVol >= 0 && rawVol <= 1 ? rawVol : DEFAULT_VOLUME;
    // Browsers block audio before a gesture: start as soon as one happens.
    audioEngine.onUnlock(() => this.startLoop());
  }

  /* ───────── public API ───────── */

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    localStorage.setItem(MUSIC_ENABLED_KEY, next ? '1' : '0');
    if (next) this.startLoop();
    else this.fadeOutAndStop();
  }

  public setVolume(next: number): void {
    this.volume = Math.max(0, Math.min(1, next));
    localStorage.setItem(MUSIC_VOLUME_KEY, String(this.volume));
    this.applyBusGain(0.1);
  }

  public setTrack(next: MusicTrack): void {
    if (this.track === next) return;
    this.track = next;
    if (!next) {
      this.fadeOutAndStop();
      return;
    }
    this.updateMode();
    this.startLoop();
  }

  /** Raise or relax the tension layer at the table (heads-up, all-in, big pots…). */
  public setIntensity(next: MusicIntensity): void {
    if (this.intensity === next) return;
    this.intensity = next;
    this.updateMode();
  }

  /* ───────── graph ───────── */

  private ensureGraph(): AudioContext | null {
    const ctx = audioEngine.get();
    if (!ctx) return null;
    if (!this.stems.size) {
      (Object.keys(MIX.lobby) as Stem[]).forEach((stem) => {
        const g = ctx.createGain();
        g.gain.value = 0;
        g.connect(audioEngine.musicBus);
        this.stems.set(stem, g);
      });
      // shared noise buffer for brushes / hats
      const len = Math.floor(ctx.sampleRate * 0.5);
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return ctx;
  }

  private applyBusGain(tc: number): void {
    const ctx = audioEngine.get();
    if (!ctx) return;
    const target = this.enabled && this.track ? this.volume * 0.55 : 0;
    audioEngine.musicBus.gain.setTargetAtTime(target, ctx.currentTime, tc);
  }

  private updateMode(): void {
    const mode: Mode = this.track === 'menu' ? 'lobby' : this.intensity === 'tension' ? 'tension' : 'table';
    this.mode = mode;
    const ctx = audioEngine.get();
    if (!ctx || !this.stems.size) return;
    const tc = mode === 'tension' ? 0.9 : 1.4;
    for (const [stem, g] of this.stems) {
      const target = MIX[mode][stem];
      this.stemTargets.set(stem, target);
      g.gain.setTargetAtTime(target, ctx.currentTime, tc);
    }
  }

  private startLoop(): void {
    if (!this.enabled || !this.track) return;
    const ctx = this.ensureGraph();
    if (!ctx) return;
    if (ctx.state !== 'running') {
      ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') this.startLoop();
        })
        .catch(() => {});
      return;
    }
    this.updateMode();
    this.applyBusGain(0.6);
    if (this.timer) return;
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), TICK_MS);
  }

  private fadeOutAndStop(): void {
    this.applyBusGain(0.25);
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private stemOn(stem: Stem): boolean {
    return (this.stemTargets.get(stem) ?? 0) > 0.01 || (this.stems.get(stem)?.gain.value ?? 0) > 0.01;
  }

  /* ───────── scheduler ───────── */

  private schedule(): void {
    const ctx = audioEngine.get();
    if (!ctx || !this.enabled || !this.track) return;
    if (ctx.state !== 'running') return;
    // If the tab slept, don't try to catch up with a burst of notes.
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    const beat = 60 / BPM;
    while (this.nextTime < ctx.currentTime + LOOKAHEAD) {
      this.playStep(ctx, this.step, this.nextTime, beat);
      const onBeat = this.step % 2 === 0;
      this.nextTime += beat * (onBeat ? SWING : 1 - SWING);
      this.step = (this.step + 1) % (PROGRESSION.length * 8);
    }
  }

  private playStep(ctx: AudioContext, step: number, t: number, beat: number): void {
    const barIdx = Math.floor(step / 8);
    const s = step % 8; // eighth in bar
    const chord = PROGRESSION[barIdx];
    const next = PROGRESSION[(barIdx + 1) % PROGRESSION.length];
    const mode = this.mode;

    if (s === 0 && barIdx === 0) this.planMelody();

    /* drums: brushes + soft kick */
    if (this.stemOn('drums')) {
      const hatsEvery = mode === 'lobby' ? 1 : 2;
      if (s % hatsEvery === 0 || (mode === 'lobby' && s % 2 === 1)) {
        const accent = s % 2 === 1 ? 0.32 : 0.2;
        this.hat(ctx, t, accent * (0.85 + Math.random() * 0.3));
      }
      if (s === 2 || s === 6) this.brush(ctx, t, mode === 'lobby' ? 0.3 : 0.2);
      if (s === 0) this.kick(ctx, t, mode === 'lobby' ? 0.5 : 0.35);
      if (mode === 'lobby' && s === 5 && Math.random() < 0.35) this.kick(ctx, t, 0.25);
    }

    /* bass */
    if (this.stemOn('bass')) {
      if (mode === 'lobby') {
        if (s % 2 === 0) {
          const q = s / 2;
          let note = chord.bass[0];
          if (q === 1) note = chord.bass[Math.random() < 0.5 ? 1 : 2];
          if (q === 2) note = chord.bass[Math.random() < 0.6 ? 2 : 3];
          if (q === 3) note = next.bass[0] + (Math.random() < 0.5 ? 1 : -1);
          this.bassNote(ctx, t, note, beat * 0.9, 0.55);
        }
      } else if (s === 0) {
        this.bassNote(ctx, t, chord.bass[0], beat * 2.6, 0.6);
      } else if (s === 4) {
        this.bassNote(ctx, t, chord.bass[2] - 12 >= 28 ? chord.bass[2] - 12 : chord.bass[2], beat * 1.8, 0.42);
      }
    }

    /* keys: Rhodes-like comping */
    if (this.stemOn('keys')) {
      if (mode === 'lobby') {
        if (s === 0) this.chordEP(ctx, t, chord.voicing, beat * 1.1, 0.5);
        if (s === 3) this.chordEP(ctx, t, chord.voicing, beat * 0.6, 0.38);
        if (s === 7 && Math.random() < 0.3) this.chordEP(ctx, t, next.voicing, beat * 0.5, 0.3);
      } else if (s === 0 && barIdx % 2 === 0) {
        this.chordEP(ctx, t, chord.voicing, beat * 3.5, 0.4);
      }
    }

    /* melody: sparse vibraphone */
    if (this.stemOn('melody')) {
      const m = this.melodyPlan[step];
      if (m) this.vibe(ctx, t, m, 0.22);
    }

    /* pad: every two bars */
    if (this.stemOn('pad') && s === 0 && barIdx % 2 === 0) {
      this.padChord(ctx, t, chord.voicing, beat * 8, mode === 'tension' ? 0.5 : 0.35, mode === 'tension');
    }

    /* tension pulse: heartbeat + muted ostinato */
    if (this.stemOn('pulse')) {
      if (s === 0 || s === 4) {
        this.heart(ctx, t, 0.55);
        this.heart(ctx, t + beat * 0.32, 0.32);
      }
      this.ostinato(ctx, t, chord.bass[0] - 12 >= 26 ? chord.bass[0] - 12 : chord.bass[0], s % 2 === 0 ? 0.22 : 0.13);
    }
  }

  private planMelody(): void {
    this.melodyPlan = new Array(PROGRESSION.length * 8).fill(null);
    for (let bar = 0; bar < PROGRESSION.length; bar++) {
      const rhythm = RHYTHMS[Math.floor(Math.random() * RHYTHMS.length)];
      const tones = PROGRESSION[bar].voicing.map((n) => n + 12).filter((n) => n >= 64 && n <= 84);
      let idx = Math.floor(Math.random() * MELODY_SCALE.length);
      rhythm.forEach((pos, i) => {
        // land on a chord tone on strong positions, step through the scale otherwise
        let note: number;
        if (pos % 2 === 0 && tones.length) {
          note = tones[Math.floor(Math.random() * tones.length)];
        } else {
          idx = Math.max(0, Math.min(MELODY_SCALE.length - 1, idx + (Math.random() < 0.5 ? -1 : 1) * (1 + (i % 2))));
          note = MELODY_SCALE[idx];
        }
        this.melodyPlan[bar * 8 + pos] = note;
      });
    }
  }

  /* ───────── instruments ───────── */

  private out(stem: Stem, ctx: AudioContext, reverb = 0): GainNode {
    const g = ctx.createGain();
    g.connect(this.stems.get(stem)!);
    if (reverb > 0) {
      const s = ctx.createGain();
      s.gain.value = reverb;
      g.connect(s);
      s.connect(audioEngine.reverbSend);
    }
    return g;
  }

  private hat(ctx: AudioContext, t: number, gain: number): void {
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 7000;
    const g = this.out('drums', ctx, 0.05);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * 0.25, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(hp);
    hp.connect(g);
    src.start(t, Math.random() * 0.4, 0.07);
  }

  private brush(ctx: AudioContext, t: number, gain: number): void {
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3200;
    bp.Q.value = 0.6;
    const g = this.out('drums', ctx, 0.12);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * 0.22, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    src.connect(bp);
    bp.connect(g);
    src.start(t, Math.random() * 0.2, 0.26);
  }

  private kick(ctx: AudioContext, t: number, gain: number): void {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    const g = this.out('drums', ctx);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * 0.5, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.32);
  }

  private bassNote(ctx: AudioContext, t: number, midi: number, dur: number, gain: number): void {
    const f = mtof(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(380, t + 0.25);
    const g = this.out('bass', ctx);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * 0.5, t + 0.012);
    g.gain.exponentialRampToValueAtTime(gain * 0.22, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    lp.connect(g);
    for (const [type, amp] of [
      ['triangle', 0.8],
      ['sine', 0.6],
    ] as [OscillatorType, number][]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = amp;
      o.connect(og);
      og.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  /** FM electric piano voice (Rhodes-ish bell + warm body). */
  private chordEP(ctx: AudioContext, t: number, notes: number[], dur: number, gain: number): void {
    const bus = this.out('keys', ctx, 0.3);
    bus.gain.value = gain * 0.11;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    lp.connect(bus);
    notes.forEach((m, i) => {
      const f = mtof(m);
      const tt = t + i * 0.008 + Math.random() * 0.006; // slight human roll
      const car = ctx.createOscillator();
      car.frequency.value = f;
      const mod = ctx.createOscillator();
      mod.frequency.value = f;
      const modG = ctx.createGain();
      modG.gain.setValueAtTime(f * 1.4, tt);
      modG.gain.exponentialRampToValueAtTime(f * 0.15, tt + 0.35);
      mod.connect(modG);
      modG.connect(car.frequency);
      const vca = ctx.createGain();
      vca.gain.setValueAtTime(0, tt);
      vca.gain.linearRampToValueAtTime(1, tt + 0.006);
      vca.gain.exponentialRampToValueAtTime(0.35, tt + 0.4);
      vca.gain.exponentialRampToValueAtTime(0.0001, tt + dur + 0.6);
      car.connect(vca);
      vca.connect(lp);
      car.start(tt);
      mod.start(tt);
      car.stop(tt + dur + 0.7);
      mod.stop(tt + dur + 0.7);
    });
  }

  private vibe(ctx: AudioContext, t: number, midi: number, gain: number): void {
    const f = mtof(midi);
    const g = this.out('melody', ctx, 0.45);
    g.gain.value = gain * 0.35;
    const trem = ctx.createGain();
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.18;
    lfo.connect(lfoG);
    lfoG.connect(trem.gain);
    trem.gain.value = 0.82;
    trem.connect(g);
    for (const [ratio, amp, dec] of [
      [1, 1, 1.4],
      [4, 0.12, 0.25],
      [10, 0.04, 0.08],
    ] as [number, number, number][]) {
      const o = ctx.createOscillator();
      o.frequency.value = f * ratio;
      const vg = ctx.createGain();
      vg.gain.setValueAtTime(0, t);
      vg.gain.linearRampToValueAtTime(amp, t + 0.004);
      vg.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(vg);
      vg.connect(trem);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
    lfo.start(t);
    lfo.stop(t + 1.5);
  }

  private padChord(ctx: AudioContext, t: number, notes: number[], dur: number, gain: number, dark: boolean): void {
    const g = this.out('pad', ctx, 0.55);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * 0.09, t + dur * 0.3);
    g.gain.setValueAtTime(gain * 0.09, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur * 1.05);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.8;
    lp.frequency.value = dark ? 520 : 800;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain();
    lfoG.gain.value = dark ? 260 : 350;
    lfo.connect(lfoG);
    lfoG.connect(lp.frequency);
    lp.connect(g);
    const voiced = dark ? [notes[0] - 12, ...notes] : notes;
    for (const m of voiced) {
      for (const det of [-9, 8]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.detune.value = det;
        const og = ctx.createGain();
        og.gain.value = 1 / voiced.length;
        o.connect(og);
        og.connect(lp);
        o.start(t);
        o.stop(t + dur * 1.1);
      }
    }
    lfo.start(t);
    lfo.stop(t + dur * 1.1);
  }

  private heart(ctx: AudioContext, t: number, gain: number): void {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(62, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 160;
    const g = this.out('pulse', ctx);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * 0.6, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(lp);
    lp.connect(g);
    o.start(t);
    o.stop(t + 0.3);
  }

  private ostinato(ctx: AudioContext, t: number, midi: number, gain: number): void {
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = mtof(midi);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);
    lp.frequency.exponentialRampToValueAtTime(160, t + 0.12);
    const g = this.out('pulse', ctx, 0.15);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * 0.18, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(lp);
    lp.connect(g);
    o.start(t);
    o.stop(t + 0.18);
  }
}

export const loungeMusic = new LoungeMusic();
