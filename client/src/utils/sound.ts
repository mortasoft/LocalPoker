import { audioEngine, biquad, finalize, mulberry32 } from './audio/engine';

const MUTE_KEY = 'mortapoker_sfx_muted';
const VOLUME_KEY = 'mortapoker_sfx_volume';
const DEFAULT_VOLUME = 0.8;

export type WinTier = 'small' | 'medium' | 'big';

type SampleKey =
  | 'chip'
  | 'felt'
  | 'swish'
  | 'flip'
  | 'fold'
  | 'push'
  | 'tick'
  | 'click';

interface PlayOpts {
  when?: number; // seconds from now
  gain?: number;
  pan?: number;
  rate?: number;
  pitchJitter?: number; // e.g. 0.04 = ±4 %
  gainJitter?: number; // e.g. 0.15 = ±15 %
  reverb?: number; // send amount 0..1
}

/* ─────────────────────────── Sample synthesis ─────────────────────────── */

/** Ceramic/clay chip striking another chip: inharmonic, very short ring. */
function renderChip(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const n = Math.floor(sr * 0.14);
  const d = new Float32Array(n);
  const partials: [number, number, number][] = [
    [1550, 0.35, 0.028],
    [2700, 1.0, 0.016],
    [3950, 0.75, 0.011],
    [5350, 0.5, 0.008],
    [7200, 0.3, 0.005],
  ];
  const tuned = partials.map(([f, a, tau]) => [
    f * (1 + (rng() - 0.5) * 0.14),
    a * (0.75 + rng() * 0.5),
    tau * (0.8 + rng() * 0.45),
  ]);
  // Some variants contain a quick second contact (chip bouncing on the stack)
  const bounce = rng() > 0.45 ? Math.floor(sr * (0.006 + rng() * 0.012)) : -1;
  const bounceAmp = 0.35 + rng() * 0.3;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let s = 0;
    for (const [f, a, tau] of tuned) s += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t / tau);
    if (bounce > 0 && i >= bounce) {
      const tb = (i - bounce) / sr;
      for (const [f, a, tau] of tuned) {
        s += bounceAmp * a * Math.sin(2 * Math.PI * f * 1.03 * tb) * Math.exp(-tb / (tau * 0.8));
      }
    }
    // contact transient
    s += (rng() * 2 - 1) * Math.exp(-t / 0.0007) * 0.9;
    d[i] = s;
  }
  biquad(d, sr, 'highpass', 900, 0.6);
  finalize(d, sr, 0.85);
  return d;
}

/** Knuckle tap on padded felt: dull, low, short. */
function renderFelt(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const n = Math.floor(sr * 0.16);
  const d = new Float32Array(n);
  const f0 = 135 * (1 + (rng() - 0.5) * 0.18);
  const noise = new Float32Array(n);
  for (let i = 0; i < n; i++) noise[i] = rng() * 2 - 1;
  biquad(noise, sr, 'lowpass', 900 + rng() * 300, 0.7);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f0 * (1 + 0.45 * Math.exp(-t / 0.008));
    phase += (2 * Math.PI * f) / sr;
    const body = Math.sin(phase) * Math.exp(-t / 0.03);
    const thud = noise[i] * Math.exp(-t / 0.011) * 2.2;
    const knock = Math.sin(2 * Math.PI * 420 * t) * Math.exp(-t / 0.006) * 0.35;
    d[i] = body + thud + knock;
  }
  biquad(d, sr, 'lowpass', 2200, 0.7);
  finalize(d, sr, 0.9);
  return d;
}

/** Card sliding off the deck across the felt. */
function renderSwish(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const n = Math.floor(sr * (0.15 + rng() * 0.04));
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = rng() * 2 - 1;
  biquad(d, sr, 'bandpass', 3600 + rng() * 1400, 0.8);
  biquad(d, sr, 'highpass', 1200, 0.7);
  const atk = 0.028 + rng() * 0.015;
  const land = atk + 0.05 + rng() * 0.02;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const env = t < atk ? Math.pow(t / atk, 1.6) : Math.exp(-(t - atk) / 0.035);
    let s = d[i] * env;
    if (t >= land) s += (rng() * 2 - 1) * Math.exp(-(t - land) / 0.003) * 0.5; // lands on felt
    d[i] = s;
  }
  finalize(d, sr, 0.8);
  return d;
}

/** Crisp card snap when turned face-up on the board. */
function renderFlip(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const n = Math.floor(sr * 0.1);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = rng() * 2 - 1;
  biquad(d, sr, 'bandpass', 2400 + rng() * 800, 1.1);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const snap = d[i] * Math.exp(-t / 0.008) * 1.4;
    const body = Math.sin(2 * Math.PI * 240 * t) * Math.exp(-t / 0.014) * 0.35;
    d[i] = snap + body;
  }
  finalize(d, sr, 0.8);
  return d;
}

/** Soft slide with falling cutoff + gentle tonal drop: "stepping back". */
function renderFold(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const dur = 0.42;
  const n = Math.floor(sr * dur);
  const d = new Float32Array(n);
  let lp = 0;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const p = t / dur;
    const cutoff = 2600 * Math.pow(500 / 2600, p);
    const a = 1 - Math.exp((-2 * Math.PI * cutoff) / sr);
    lp += (rng() * 2 - 1 - lp) * a;
    const env = Math.sin(Math.PI * Math.min(1, p * 1.15)) * (1 - p * 0.4);
    const f = 420 * Math.pow(250 / 420, p);
    phase += (2 * Math.PI * f) / sr;
    const tone = Math.sin(phase) * 0.16 * Math.exp(-t / 0.18);
    d[i] = lp * env * 1.8 + tone;
  }
  biquad(d, sr, 'lowpass', 2200, 0.6);
  biquad(d, sr, 'lowpass', 2800, 0.6);
  finalize(d, sr, 0.7);
  return d;
}

/** Big stack being pushed across felt (brown-ish noise swell). */
function renderPush(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const dur = 0.55;
  const n = Math.floor(sr * dur);
  const d = new Float32Array(n);
  let brown = 0;
  for (let i = 0; i < n; i++) {
    brown = (brown + (rng() * 2 - 1) * 0.08) * 0.985;
    d[i] = brown;
  }
  biquad(d, sr, 'lowpass', 1100, 0.6);
  biquad(d, sr, 'highpass', 120, 0.6);
  for (let i = 0; i < n; i++) {
    const p = i / n;
    d[i] *= Math.pow(Math.sin(Math.PI * Math.min(1, p * 1.2)), 1.3);
  }
  finalize(d, sr, 0.75);
  return d;
}

/** Wood-block tick for the turn countdown. */
function renderTick(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const n = Math.floor(sr * 0.07);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    d[i] =
      Math.sin(2 * Math.PI * 1150 * t) * Math.exp(-t / 0.012) +
      Math.sin(2 * Math.PI * 2650 * t) * Math.exp(-t / 0.005) * 0.4 +
      (rng() * 2 - 1) * Math.exp(-t / 0.0015) * 0.3;
  }
  finalize(d, sr, 0.8);
  return d;
}

/** Soft, short UI tick (no harsh edges). */
function renderClick(sr: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const n = Math.floor(sr * 0.05);
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    d[i] =
      Math.sin(2 * Math.PI * 1500 * t) * Math.exp(-t / 0.006) +
      Math.sin(2 * Math.PI * 650 * t) * Math.exp(-t / 0.01) * 0.5 +
      (rng() * 2 - 1) * Math.exp(-t / 0.001) * 0.15;
  }
  finalize(d, sr, 0.7);
  return d;
}

const RENDERERS: Record<SampleKey, { fn: (sr: number, seed: number) => Float32Array; variants: number }> = {
  chip: { fn: renderChip, variants: 6 },
  felt: { fn: renderFelt, variants: 3 },
  swish: { fn: renderSwish, variants: 4 },
  flip: { fn: renderFlip, variants: 3 },
  fold: { fn: renderFold, variants: 3 },
  push: { fn: renderPush, variants: 2 },
  tick: { fn: renderTick, variants: 1 },
  click: { fn: renderClick, variants: 2 },
};

/* ─────────────────────────── Player ─────────────────────────── */

class SoundEffects {
  private muted: boolean;
  private volume: number;
  private samples = new Map<SampleKey, AudioBuffer[]>();
  private roundRobin = new Map<SampleKey, number>();

  constructor() {
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
    const raw = Number(localStorage.getItem(VOLUME_KEY));
    this.volume = Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : DEFAULT_VOLUME;
    // Pre-render samples on the first gesture so playback is instant afterwards.
    audioEngine.onUnlock(() => {
      this.ensureSamples();
      this.applyVolume();
    });
  }

  /* ---------- settings ---------- */

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
    this.applyVolume();
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    localStorage.setItem(VOLUME_KEY, String(this.volume));
    this.applyVolume();
  }

  private applyVolume(): void {
    const ctx = audioEngine.get();
    if (!ctx) return;
    audioEngine.sfxBus.gain.setTargetAtTime(this.muted ? 0 : this.volume, ctx.currentTime, 0.02);
  }

  /* ---------- core ---------- */

  private ctx(): AudioContext | null {
    if (this.muted) return null;
    const ctx = audioEngine.get();
    if (!ctx) return null;
    this.ensureSamples();
    return ctx;
  }

  private ensureSamples(): void {
    if (this.samples.size) return;
    const ctx = audioEngine.get();
    if (!ctx) return;
    const sr = ctx.sampleRate;
    (Object.keys(RENDERERS) as SampleKey[]).forEach((key, k) => {
      const { fn, variants } = RENDERERS[key];
      const list: AudioBuffer[] = [];
      for (let v = 0; v < variants; v++) {
        const data = fn(sr, 1000 * (k + 1) + v * 7919);
        const buf = ctx.createBuffer(1, data.length, sr);
        buf.getChannelData(0).set(data);
        list.push(buf);
      }
      this.samples.set(key, list);
    });
    this.applyVolume();
  }

  /** Round-robin that never repeats the previous variant. */
  private pick(key: SampleKey): AudioBuffer | null {
    const list = this.samples.get(key);
    if (!list || !list.length) return null;
    if (list.length === 1) return list[0];
    const prev = this.roundRobin.get(key) ?? -1;
    let next = Math.floor(Math.random() * (list.length - 1));
    if (next >= prev) next += 1;
    if (prev < 0) next = Math.floor(Math.random() * list.length);
    this.roundRobin.set(key, next);
    return list[next];
  }

  private play(key: SampleKey, opts: PlayOpts = {}): void {
    const ctx = this.ctx();
    if (!ctx) return;
    const buf = this.pick(key);
    if (!buf) return;
    const {
      when = 0,
      gain = 1,
      pan = 0,
      rate = 1,
      pitchJitter = 0.04,
      gainJitter = 0.12,
      reverb = 0.08,
    } = opts;
    const t = ctx.currentTime + Math.max(0, when);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * pitchJitter);
    const g = ctx.createGain();
    g.gain.value = gain * (1 + (Math.random() * 2 - 1) * gainJitter);
    src.connect(g);
    let out: AudioNode = g;
    if (pan !== 0 && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p);
      out = p;
    }
    out.connect(audioEngine.sfxBus);
    if (reverb > 0) {
      const s = ctx.createGain();
      s.gain.value = reverb;
      out.connect(s);
      s.connect(audioEngine.reverbSend);
    }
    src.start(t);
  }

  /** Pitched voice for musical cues (bell / celesta-like). */
  private bell(freq: number, when: number, gain: number, decay = 0.9, reverb = 0.35, pan = 0): void {
    const ctx = this.ctx();
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const out = ctx.createGain();
    out.gain.value = gain;
    let dest: AudioNode = out;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      out.connect(p);
      dest = p;
    }
    dest.connect(audioEngine.sfxBus);
    const send = ctx.createGain();
    send.gain.value = reverb;
    dest.connect(send);
    send.connect(audioEngine.reverbSend);

    const partials: [number, number, number][] = [
      [1, 1, decay],
      [2, 0.32, decay * 0.55],
      [3.01, 0.1, decay * 0.3],
      [4.2, 0.05, decay * 0.18],
    ];
    for (const [ratio, amp, dec] of partials) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + dec + 0.05);
    }
  }

  /** Warm, slow-blooming chord pad (used only for big wins). */
  private pad(midis: number[], when: number, dur: number, gain: number): void {
    const ctx = this.ctx();
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(2400, t + dur * 0.45);
    lp.frequency.linearRampToValueAtTime(900, t + dur);
    const vca = ctx.createGain();
    vca.gain.setValueAtTime(0, t);
    vca.gain.linearRampToValueAtTime(gain, t + dur * 0.3);
    vca.gain.setTargetAtTime(0, t + dur * 0.55, dur * 0.18);
    lp.connect(vca);
    vca.connect(audioEngine.sfxBus);
    const send = ctx.createGain();
    send.gain.value = 0.6;
    vca.connect(send);
    send.connect(audioEngine.reverbSend);
    for (const m of midis) {
      const f = 440 * Math.pow(2, (m - 69) / 12);
      for (const det of [-7, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det;
        const g = ctx.createGain();
        g.gain.value = 0.12 / midis.length;
        o.connect(g);
        g.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.4);
      }
    }
  }

  /** Low dramatic accent (soft timpani-like hit). */
  private boom(when: number, gain: number, pan = 0): void {
    const ctx = this.ctx();
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(78, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.connect(g);
    let dest: AudioNode = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan * 0.5;
      g.connect(p);
      dest = p;
    }
    dest.connect(audioEngine.sfxBus);
    o.start(t);
    o.stop(t + 0.85);
  }

  /** Scatter N chip clacks with natural, slightly accelerating timing. */
  private chips(count: number, opts: { when?: number; spread: number; gain: number; pan?: number; decay?: number }): void {
    const { when = 0, spread, gain, pan = 0, decay = 0.85 } = opts;
    let t = when;
    let g = gain;
    for (let i = 0; i < count; i++) {
      this.play('chip', {
        when: t,
        gain: g,
        pan: pan + (Math.random() - 0.5) * 0.12,
        pitchJitter: 0.05,
        gainJitter: 0.2,
        rate: 1 + (Math.random() - 0.5) * 0.08,
      });
      const step = (spread / Math.max(1, count)) * (0.55 + Math.random() * 0.9);
      t += step;
      g *= decay + Math.random() * 0.12;
    }
  }

  /* ─────────────── Public cues ─────────────── */

  public playClick(): void {
    this.play('click', { gain: 0.35, pitchJitter: 0.03, reverb: 0 });
  }

  /** Neutral, never punitive. */
  public playError(): void {
    this.bell(392, 0, 0.12, 0.25, 0.1);
    this.bell(370, 0.09, 0.1, 0.3, 0.1);
  }

  /** One card dealt (call once per card, timed with the animation). */
  public playCardDeal(when = 0, pan = 0): void {
    this.play('swish', { when, gain: 0.45, pan: pan * 0.7, pitchJitter: 0.05 });
  }

  public playCardFlip(when = 0): void {
    this.play('flip', { when, gain: 0.6, pitchJitter: 0.04 });
  }

  /** Check: two dry, dull taps on the felt. */
  public playCheck(pan = 0): void {
    const gap = 0.085 + Math.random() * 0.02;
    this.play('felt', { gain: 0.5, pan, reverb: 0.04 });
    this.play('felt', { when: gap, gain: 0.38, pan, reverb: 0.04 });
  }

  /** Fold: soft slide with a falling tone. */
  public playFold(pan = 0): void {
    this.play('fold', { gain: 0.75, pan, pitchJitter: 0.03, reverb: 0.06 });
  }

  /** Call: clean clink of a few chips. */
  public playCall(pan = 0): void {
    this.chips(2 + Math.round(Math.random()), { spread: 0.09, gain: 0.7, pan });
  }

  /** Bet (first chips into the street): same family as call, a touch fuller. */
  public playBet(pan = 0): void {
    this.chips(3, { spread: 0.1, gain: 0.75, pan });
  }

  /** Raise: richer, denser cascade with more energy. */
  public playRaise(pan = 0): void {
    this.play('felt', { gain: 0.35, pan, reverb: 0 });
    this.chips(6 + Math.round(Math.random() * 2), { when: 0.01, spread: 0.22, gain: 0.85, pan, decay: 0.88 });
  }

  /** All-in: heavy stack push + brief low dramatic accent. */
  public playAllIn(pan = 0): void {
    audioEngine.duckMusic(0.5, 0.7, 1.4);
    this.play('push', { gain: 0.6, pan, pitchJitter: 0.03, reverb: 0.05 });
    this.chips(11, { when: 0.08, spread: 0.42, gain: 0.85, pan, decay: 0.92 });
    this.boom(0.05, 0.55, pan);
    this.pad([38, 45, 50], 0.04, 1.1, 0.16);
  }

  /** Bets collected into the pot at the end of a street. */
  public playChipsToPot(): void {
    this.play('push', { gain: 0.22, rate: 1.4, reverb: 0.04 });
    this.chips(4, { when: 0.12, spread: 0.18, gain: 0.45 });
  }

  /** Re-buy / chips arriving in front of you. */
  public playRebuy(): void {
    this.chips(7, { spread: 0.3, gain: 0.7, decay: 0.9 });
  }

  /** Backwards-compatible alias. */
  public playChipBet(pan = 0): void {
    this.playCall(pan);
  }

  public playTurnAlert(): void {
    this.bell(659.25, 0, 0.26, 0.7, 0.3);
    this.bell(880, 0.11, 0.23, 0.9, 0.3);
  }

  /** Countdown tick when your time is almost up (neutral wood-block). */
  public playTimerTick(urgent = false): void {
    this.play('tick', { gain: urgent ? 0.4 : 0.28, rate: urgent ? 1.12 : 1, pitchJitter: 0.01, reverb: 0 });
  }

  /**
   * Local player won. Scales emotionally with the size of the pot:
   * small = brief and pleasant, big = fuller, satisfying resolution.
   */
  public playWin(tier: WinTier = 'small', pan = 0): void {
    if (tier === 'small') {
      this.bell(783.99, 0, 0.16, 0.8, 0.3);
      this.bell(1046.5, 0.1, 0.15, 1.0, 0.3);
      this.chips(3, { when: 0.18, spread: 0.12, gain: 0.5, pan });
      return;
    }
    if (tier === 'medium') {
      audioEngine.duckMusic(0.35, 0.8, 1.2);
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.bell(f, i * 0.085, 0.15, 1.1, 0.35));
      this.chips(6, { when: 0.2, spread: 0.3, gain: 0.6, pan, decay: 0.9 });
      this.play('push', { when: 0.15, gain: 0.25, rate: 1.2, pan });
      return;
    }
    // big
    audioEngine.duckMusic(0.6, 1.8, 1.8);
    this.pad([48, 55, 59, 62, 64], 0, 2.6, 0.22); // Cmaj9 bloom
    this.boom(0, 0.3);
    [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) =>
      this.bell(f, 0.06 + i * 0.075, 0.14, 1.4, 0.45, (i - 2.5) * 0.12)
    );
    this.play('push', { when: 0.25, gain: 0.45, pan });
    this.chips(12, { when: 0.3, spread: 0.65, gain: 0.7, pan, decay: 0.93 });
    for (let i = 0; i < 5; i++) {
      this.bell(2093 + Math.random() * 1200, 0.7 + Math.random() * 0.9, 0.035, 0.6, 0.6, Math.random() * 1.2 - 0.6);
    }
  }

  /** Someone else won: neutral, quiet chips sliding to their seat. No "loss" sound. */
  public playPotToOther(pan = 0): void {
    this.play('push', { gain: 0.2, rate: 1.25, pan, reverb: 0.03 });
    this.chips(3, { when: 0.15, spread: 0.15, gain: 0.32, pan });
  }

  public playReaction(): void {
    const ctx = this.ctx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(520, t);
    o.frequency.exponentialRampToValueAtTime(980 * (1 + (Math.random() - 0.5) * 0.08), t + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g);
    g.connect(audioEngine.sfxBus);
    o.start(t);
    o.stop(t + 0.15);
  }
}

export const soundFX = new SoundEffects();
