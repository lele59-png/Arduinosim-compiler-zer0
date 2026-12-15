class TactileAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastClickMs = 0;
  private lastErrorMs = 0;
  private lastSerialRxMs = 0;
  private lastSerialTxMs = 0;
  private lastSuccessMs = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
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

  private scheduleTone(
    ctx: AudioContext,
    opts: {
      startOffsetSec?: number;
      durationSec: number;
      freqStart: number;
      freqEnd?: number;
      type: OscillatorType;
      peakGain: number;
    }
  ): void {
    try {
      const t0 = ctx.currentTime + (opts.startOffsetSec ?? 0);
      const t1 = t0 + opts.durationSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = opts.type;
      osc.frequency.setValueAtTime(opts.freqStart, t0);
      if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t1);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(opts.peakGain, t0 + Math.min(0.006, opts.durationSec * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t1 + 0.01);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore cleanup race
        }
      };
    } catch {
      // ignore Web Audio autoplay / teardown errors
    }
  }

  /** Subtle mechanical micro-tick for button clicks, tabs, and checkboxes. */
  playClick(): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastClickMs < 40) return;
    this.lastClickMs = now;

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.scheduleTone(ctx, {
      durationSec: 0.022,
      freqStart: 1350,
      freqEnd: 620,
      type: 'triangle',
      peakGain: 0.038,
    });
  }

  /** Confirmation chirp when user explicitly turns tactile sound effects ON. */
  playToggleOn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.scheduleTone(ctx, {
      startOffsetSec: 0,
      durationSec: 0.045,
      freqStart: 660,
      type: 'sine',
      peakGain: 0.04,
    });
    this.scheduleTone(ctx, {
      startOffsetSec: 0.045,
      durationSec: 0.07,
      freqStart: 988,
      type: 'sine',
      peakGain: 0.048,
    });
  }

  /** Clean ascending 2-note chime for compiler / upload / repair success. */
  playCompileSuccess(): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastSuccessMs < 250) return;
    this.lastSuccessMs = now;

    const ctx = this.ensureContext();
    if (!ctx) return;

    // Slight delay if a button click just triggered this action so notes don't clip
    const baseOffset = now - this.lastClickMs < 60 ? 0.028 : 0;
    this.scheduleTone(ctx, {
      startOffsetSec: baseOffset,
      durationSec: 0.085,
      freqStart: 523.25, // C5
      type: 'sine',
      peakGain: 0.06,
    });
    this.scheduleTone(ctx, {
      startOffsetSec: baseOffset + 0.075,
      durationSec: 0.14,
      freqStart: 783.99, // G5
      type: 'sine',
      peakGain: 0.065,
    });
  }

  /** Distinct descending double-pulse alert for compile/upload errors or critical faults. */
  playErrorAlert(): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastErrorMs < 260) return;
    this.lastErrorMs = now;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const baseOffset = now - this.lastClickMs < 60 ? 0.028 : 0;
    this.scheduleTone(ctx, {
      startOffsetSec: baseOffset,
      durationSec: 0.09,
      freqStart: 240,
      freqEnd: 185,
      type: 'sawtooth',
      peakGain: 0.045,
    });
    this.scheduleTone(ctx, {
      startOffsetSec: baseOffset + 0.105,
      durationSec: 0.125,
      freqStart: 185,
      freqEnd: 135,
      type: 'sawtooth',
      peakGain: 0.05,
    });
  }

  /** Crisp high-tick dual blip when user transmits serial data (TX). */
  playSerialTx(): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastSerialTxMs < 45) return;
    this.lastSerialTxMs = now;

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.scheduleTone(ctx, {
      startOffsetSec: 0,
      durationSec: 0.018,
      freqStart: 1760,
      type: 'sine',
      peakGain: 0.032,
    });
    this.scheduleTone(ctx, {
      startOffsetSec: 0.022,
      durationSec: 0.018,
      freqStart: 2093,
      type: 'sine',
      peakGain: 0.03,
    });
  }

  /** Rate-limited soft telemetry chirp when Serial data arrives (RX). */
  playSerialRx(): void {
    if (!this.enabled) return;
    const now = performance.now();
    if (now - this.lastSerialRxMs < 95) return;
    this.lastSerialRxMs = now;

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.scheduleTone(ctx, {
      durationSec: 0.014,
      freqStart: 1280,
      freqEnd: 1480,
      type: 'sine',
      peakGain: 0.022,
    });
  }
}

export const tactileAudioEngine = new TactileAudioEngine();
