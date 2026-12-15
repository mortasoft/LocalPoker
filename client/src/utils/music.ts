export type MusicTrack = 'menu' | 'game' | null;

const MUSIC_ENABLED_KEY = 'localpoker_music_enabled';
const MUSIC_VOLUME_KEY = 'localpoker_music_volume';
const DEFAULT_VOLUME = 0.45;
const TOTAL_STEPS = 32;

interface BarHarmony {
  chord: number[];
  bassRoot: number;
  bassFifth: number;
}

const LOUNGE_BARS: BarHarmony[] = [
  { chord: [57, 60, 64, 67], bassRoot: 45, bassFifth: 52 }, // Am7
  { chord: [62, 65, 69, 72], bassRoot: 50, bassFifth: 57 }, // Dm7
  { chord: [55, 59, 62, 65], bassRoot: 43, bassFifth: 50 }, // G7
  { chord: [60, 64, 67, 71], bassRoot: 48, bassFifth: 55 }, // Cmaj7
];

const LOUNGE_MELODY: Array<number | null> = [
  76, null, 72, null, 74, null, 72, null,
  77, null, 74, null, 72, null, 69, null,
  74, null, 71, null, 67, null, 71, null,
  76, null, 72, null, 71, null, null, null,
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class LoungeMusic {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private track: MusicTrack = null;
  private enabled: boolean;
  private volume: number;

  constructor() {
    this.enabled = localStorage.getItem(MUSIC_ENABLED_KEY) === '1';
    const rawVol = Number(localStorage.getItem(MUSIC_VOLUME_KEY));
    this.volume = Number.isFinite(rawVol) && rawVol >= 0 && rawVol <= 1 ? rawVol : DEFAULT_VOLUME;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getVolume(): number {
    return this.volume;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    localStorage.setItem(MUSIC_ENABLED_KEY, next ? '1' : '0');
    if (next) {
      this.startLoop();
    } else {
      this.stopLoop();
    }
  }

  public setVolume(next: number): void {
    this.volume = Math.max(0, Math.min(1, next));
    localStorage.setItem(MUSIC_VOLUME_KEY, String(this.volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume * 0.18, this.ctx.currentTime, 0.05);
    }
  }

  public setTrack(next: MusicTrack): void {
    if (this.track === next) return;
    this.track = next;
    if (next && this.enabled) {
      this.startLoop();
    } else if (!next) {
      this.stopLoop();
    }
  }

  private ensureContext(): boolean {
    if (typeof window === 'undefined') return false;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume * 0.18;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return true;
  }

  private scheduleNote(midi: number, duration: number, type: OscillatorType, gainAmt: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(midiToFreq(midi), now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainAmt, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private tick(): void {
    if (!this.enabled || !this.track || !this.ensureContext()) return;
    const idx = this.step % TOTAL_STEPS;
    const bar = LOUNGE_BARS[Math.floor(idx / 8) % LOUNGE_BARS.length];
    const beatInBar = idx % 8;

    if (beatInBar === 0) {
      this.scheduleNote(bar.bassRoot, 0.65, 'triangle', 0.35);
      bar.chord.forEach((n) => this.scheduleNote(n, 1.1, 'sine', 0.12));
    } else if (beatInBar === 4) {
      this.scheduleNote(bar.bassFifth, 0.55, 'triangle', 0.25);
    }

    const melodyNote = LOUNGE_MELODY[idx];
    if (melodyNote && this.track === 'game') {
      this.scheduleNote(melodyNote, 0.42, 'sine', 0.16);
    }

    this.step = (this.step + 1) % TOTAL_STEPS;
  }

  private startLoop(): void {
    if (!this.enabled || !this.track) return;
    if (!this.ensureContext()) return;
    if (this.timer) return;
    const stepMs = 320; // ~93 BPM eighth notes
    this.timer = setInterval(() => this.tick(), stepMs);
  }

  private stopLoop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export const loungeMusic = new LoungeMusic();
