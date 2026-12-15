const MUTE_KEY = 'localpoker_sfx_muted';

class SoundEffects {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    this.muted = localStorage.getItem(MUTE_KEY) === '1';
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(value: boolean): void {
    this.muted = value;
    localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    endFreq?: number,
    delay = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  public playClick(): void {
    this.playTone(540, 0.05, 'triangle', 0.05, 380);
  }

  public playError(): void {
    this.playTone(220, 0.14, 'sawtooth', 0.06, 150);
  }

  public playCardDeal(): void {
    this.playTone(900, 0.06, 'triangle', 0.045, 420);
  }

  public playCardFlip(): void {
    this.playTone(680, 0.07, 'sine', 0.055, 1120);
  }

  public playChipBet(): void {
    this.playTone(1750, 0.05, 'sine', 0.06, 1300);
    this.playTone(2300, 0.05, 'triangle', 0.04, 1800, 0.035);
  }

  public playCheck(): void {
    this.playTone(260, 0.05, 'triangle', 0.07, 190);
    this.playTone(260, 0.05, 'triangle', 0.055, 180, 0.07);
  }

  public playFold(): void {
    this.playTone(320, 0.12, 'sine', 0.055, 140);
  }

  public playAllIn(): void {
    this.playTone(440, 0.1, 'triangle', 0.07, 660);
    this.playTone(660, 0.14, 'triangle', 0.07, 880, 0.08);
  }

  public playTurnAlert(): void {
    this.playTone(587.33, 0.08, 'sine', 0.06);
    this.playTone(880, 0.12, 'sine', 0.06, undefined, 0.08);
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.18, 'triangle', 0.07, undefined, idx * 0.075);
    });
  }

  public playReaction(): void {
    this.playTone(720, 0.07, 'sine', 0.045, 980);
  }
}

export const soundFX = new SoundEffects();
