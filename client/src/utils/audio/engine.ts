/**
 * Shared Web Audio engine: one low-latency AudioContext with separate
 * music / sfx buses, a gentle master compressor and a synthetic room reverb.
 */

type Listener = () => void;

class AudioEngine {
  private ctx: AudioContext | null = null;
  public master!: GainNode;
  public sfxBus!: GainNode;
  public musicBus!: GainNode;
  /** music ducking stage (sidechain-like dips for big SFX moments) */
  private musicDuck!: GainNode;
  public reverbSend!: GainNode;
  private unlockListeners: Listener[] = [];
  private unlocked = false;

  constructor() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      const ctx = this.get();
      if (ctx && ctx.state !== 'running') void ctx.resume();
      if (ctx && !this.unlocked) {
        this.unlocked = true;
        this.unlockListeners.forEach((fn) => fn());
      }
    };
    // Resume as early as possible in the gesture so the first sound has no lag.
    for (const ev of ['pointerdown', 'touchstart', 'keydown']) {
      window.addEventListener(ev, unlock, { capture: true, passive: true });
    }
  }

  /** Runs once the context exists and a user gesture happened (or immediately if already). */
  public onUnlock(fn: Listener): void {
    if (this.unlocked) fn();
    else this.unlockListeners.push(fn);
  }

  public get(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        this.ctx = new Ctor({ latencyHint: 'interactive' });
      } catch {
        this.ctx = new Ctor();
      }
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private buildGraph(ctx: AudioContext): void {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.18;

    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);

    this.musicDuck = ctx.createGain();
    this.musicDuck.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(this.musicDuck);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.makeImpulse(ctx, 2.4, 2.8);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.32;
    const reverbTone = ctx.createBiquadFilter();
    reverbTone.type = 'lowpass';
    reverbTone.frequency.value = 5200;
    this.reverbSend = ctx.createGain();
    this.reverbSend.connect(reverb);
    reverb.connect(reverbTone);
    reverbTone.connect(reverbReturn);
    reverbReturn.connect(this.master);
  }

  private makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // pre-delay ~12ms, darker tail as it decays
        if (i < ctx.sampleRate * 0.012) {
          d[i] = 0;
          continue;
        }
        const white = Math.random() * 2 - 1;
        const k = 0.25 + 0.6 * t;
        lp = lp + (white - lp) * (1 - k);
        d[i] = lp * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  /** Briefly dip the music so a big moment cuts through. */
  public duckMusic(depth = 0.45, hold = 0.8, release = 1.2): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const g = this.musicDuck.gain;
    const now = ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(1 - depth, now + 0.06);
    g.setValueAtTime(1 - depth, now + hold);
    g.setTargetAtTime(1, now + hold, release / 3);
  }
}

export const audioEngine = new AudioEngine();

/* ───────────── small DSP helpers used to pre-render samples ───────────── */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** RBJ biquad, processed in place. */
export function biquad(
  data: Float32Array,
  sr: number,
  type: 'lowpass' | 'highpass' | 'bandpass',
  freq: number,
  q = 0.707
): void {
  const w0 = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (type === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (type === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
}

/**
 * Final conditioning for every sample: starts exactly at zero (micro fade-in of a
 * few samples so the first sample is a zero crossing), ends at zero, peak-normalized.
 */
export function finalize(data: Float32Array, sr: number, peak = 0.9): void {
  const fadeIn = Math.max(4, Math.floor(sr * 0.0004));
  const fadeOut = Math.floor(sr * 0.006);
  for (let i = 0; i < fadeIn && i < data.length; i++) data[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut && i < data.length; i++) data[data.length - 1 - i] *= i / fadeOut;
  data[0] = 0;
  let max = 0;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
  if (max > 0) {
    const k = peak / max;
    for (let i = 0; i < data.length; i++) data[i] *= k;
  }
}
