import type { AudioMixSettings } from '../types/project';

/**
 * Lightweight Web Audio synthesizer for previewing BGM presets and transition whooshes
 * in real time during studio playback without external audio dependencies.
 */
export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private voiceAudio: HTMLAudioElement | null = null;
  private isMuted = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new window.AudioContext();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public startBgm(mix: AudioMixSettings, muted: boolean) {
    this.isMuted = muted;
    try {
      const ctx = this.ensureContext();
      this.stopBgm();

      const gain = ctx.createGain();
      const targetVol = muted
        ? 0
        : (mix.bgmVolume / 100) * (mix.duckingEnabled ? 0.06 : 0.14);
      gain.gain.setValueAtTime(targetVol, ctx.currentTime);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, ctx.currentTime);

      const baseFreq =
        mix.bgmPreset === 'finance-minimal'
          ? 110
          : mix.bgmPreset === 'cinematic-rise'
          ? 98
          : 130.81;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(baseFreq, ctx.currentTime);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(baseFreq * 1.5, ctx.currentTime);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start();
      osc2.start();

      this.bgmGain = gain;
      this.osc1 = osc1;
      this.osc2 = osc2;
    } catch {
      // AudioContext blocked before user gesture
    }
  }

  public updateMix(mix: AudioMixSettings, muted: boolean) {
    this.isMuted = muted;
    if (this.bgmGain && this.ctx) {
      const targetVol = muted
        ? 0
        : (mix.bgmVolume / 100) * (mix.duckingEnabled ? 0.06 : 0.14);
      this.bgmGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.08);
    }
    if (this.voiceAudio) {
      this.voiceAudio.volume = muted ? 0 : Math.min(1, mix.voiceVolume / 100);
    }
  }

  public playTransitionSfx(mix: AudioMixSettings) {
    if (this.isMuted || mix.sfxVolume <= 0) return;
    try {
      const ctx = this.ensureContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(85, ctx.currentTime + 0.16);
      gain.gain.setValueAtTime((mix.sfxVolume / 100) * 0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.19);
    } catch {
      // Ignore audio errors
    }
  }

  public playSceneVoice(audioUrl: string | undefined, offsetSec: number, mix: AudioMixSettings) {
    this.stopVoice();
    if (!audioUrl) return;
    try {
      const audio = new Audio(audioUrl);
      audio.volume = this.isMuted ? 0 : Math.min(1, mix.voiceVolume / 100);
      audio.currentTime = Math.max(0, offsetSec);
      void audio.play().catch(() => {});
      this.voiceAudio = audio;
    } catch {
      // Ignore playback interruption
    }
  }

  public stopVoice() {
    if (this.voiceAudio) {
      this.voiceAudio.pause();
      this.voiceAudio = null;
    }
  }

  public stopBgm() {
    try {
      this.osc1?.stop();
      this.osc2?.stop();
    } catch {
      // Already stopped
    }
    this.osc1 = null;
    this.osc2 = null;
    this.bgmGain = null;
  }

  public stopAll() {
    this.stopVoice();
    this.stopBgm();
  }
}
