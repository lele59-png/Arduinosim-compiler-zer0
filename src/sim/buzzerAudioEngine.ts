class BuzzerAudioEngine {
  private ctx: AudioContext | null = null;
  private osc: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private enabled = true;
  private currentFreq = 0;
  private isPlaying = false;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stop();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  update(active: boolean, freqHz: number): void {
    if (!this.enabled || !active || freqHz < 40 || freqHz > 12000) {
      this.stop();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.isPlaying || !this.osc || !this.gain) {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freqHz, ctx.currentTime);
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.035, ctx.currentTime + 0.015);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        this.osc = osc;
        this.gain = gain;
        this.isPlaying = true;
        this.currentFreq = freqHz;
      } catch {
        this.isPlaying = false;
      }
      return;
    }

    if (Math.abs(this.currentFreq - freqHz) > 2) {
      this.currentFreq = freqHz;
      try {
        this.osc.frequency.setTargetAtTime(freqHz, ctx.currentTime, 0.01);
      } catch {
        // ignore audio context teardown race
      }
    }
  }

  stop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    this.currentFreq = 0;
    try {
      if (this.gain && this.ctx) {
        this.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.01);
      }
      if (this.osc) {
        this.osc.stop((this.ctx?.currentTime ?? 0) + 0.03);
        this.osc.disconnect();
      }
      this.gain?.disconnect();
    } catch {
      // ignore audio stop errors
    }
    this.osc = null;
    this.gain = null;
  }
}

export const buzzerAudioEngine = new BuzzerAudioEngine();
