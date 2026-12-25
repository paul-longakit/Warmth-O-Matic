import { resolveCdnAssetUrl } from '../../sdk/rundot';
import type { DomainEvent, PlayerSettings } from '../types';
import { dbToGain, pickNoRepeatIndex, sampleVariation, sliderToGain } from './audioMixer';

export { clamp01, dbToGain, pickNoRepeatIndex, sampleVariation, semitonesToRate, sliderToGain } from './audioMixer';

export interface WarmthAudioProbe {
  getRms: () => number;
  isRunning: () => boolean;
  isMuted: () => boolean;
  getBusGains: () => {
    master: number;
    music: number;
    musicDuck: number;
    sfx: number;
    ambience: number;
    ui: number;
  };
}

declare global {
  interface Window {
    __warmthAudioProbe?: WarmthAudioProbe;
  }
}

type PoolKey = 'bell' | 'cup' | 'coin' | 'plop' | 'wood' | 'metal' | 'uiClick' | 'uiOpen' | 'uiClose';

const AUDIO_FILES: Record<PoolKey | 'music' | 'hearth' | 'wind' | 'pour', string[]> = {
  music: ['audio/music_winter_loop.ogg'],
  hearth: ['audio/amb_hearth_loop.ogg'],
  wind: ['audio/amb_wind_loop.ogg'],
  pour: ['audio/sfx_pour_loop.ogg'],
  bell: ['audio/sfx_bell_01.ogg', 'audio/sfx_bell_02.ogg', 'audio/sfx_bell_03.ogg'],
  cup: ['audio/sfx_cup_01.ogg', 'audio/sfx_cup_02.ogg', 'audio/sfx_cup_03.ogg'],
  coin: ['audio/sfx_coin_01.ogg', 'audio/sfx_coin_02.ogg', 'audio/sfx_coin_03.ogg'],
  plop: ['audio/sfx_plop_01.ogg', 'audio/sfx_plop_02.ogg'],
  wood: ['audio/sfx_wood_01.ogg', 'audio/sfx_wood_02.ogg', 'audio/sfx_wood_03.ogg'],
  metal: ['audio/sfx_metal_01.ogg', 'audio/sfx_metal_02.ogg'],
  uiClick: ['audio/ui_click_01.ogg', 'audio/ui_click_02.ogg'],
  uiOpen: ['audio/ui_open_01.ogg'],
  uiClose: ['audio/ui_close_01.ogg'],
};

const MAX_SFX_VOICES = 14;
const DUCK_GAIN = dbToGain(-9);
const DUCK_ATTACK_SEC = 0.15;
const DUCK_RELEASE_SEC = 0.4;

// Warm cozy winter progression: Fmaj7 -> Dm9 -> Bbmaj7 -> C9sus4 (frequencies in Hz)
const CHORD_PROGRESSION: ReadonlyArray<{ bass: number; pad: number[]; melody: number[] }> = [
  { bass: 87.31, pad: [174.61, 220.0, 261.63, 329.63], melody: [523.25, 440.0, 392.0, 523.25] },
  { bass: 73.42, pad: [146.83, 220.0, 261.63, 329.63], melody: [440.0, 523.25, 659.25, 587.33] },
  { bass: 116.54, pad: [233.08, 293.66, 349.23, 440.0], melody: [587.33, 523.25, 440.0, 392.0] },
  { bass: 130.81, pad: [196.0, 261.63, 293.66, 349.23], melody: [523.25, 440.0, 392.0, 349.23] },
];

const DEFAULT_SETTINGS: PlayerSettings = {
  musicVolume: 0.45,
  sfxVolume: 0.7,
  ambienceVolume: 0.55,
  uiVolume: 0.7,
  muted: false,
  uiScale: 1,
  reducedMotion: false,
  shakeStrength: 0.75,
  reduceFlashing: false,
};

/**
 * Multi-bus adaptive Web Audio mixer for Warmth-O-Matic.
 * Graph:
 *   Music -> MusicDuck -> Master -> SafetyLimiter -> destination
 *   SFX              -> Master
 *   Ambience         -> Master
 *   UI               -> Master
 *   SafetyLimiter    -> AnalyserNode (passive probe only; NOT reconnected to destination)
 *
 * Loads verified CC0 .ogg assets via resolveCdnAssetUrl with automatic warm procedural
 * Rhodes/music-box and foley fallbacks if any file fails to load or decode.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private settings: PlayerSettings = { ...DEFAULT_SETTINGS };

  // Mixing buses
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private probeAnalyser: AnalyserNode | null = null;
  private probeBuffer: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(512 * 4));
  private musicBus: GainNode | null = null;
  private musicDuckBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private uiBus: GainNode | null = null;

  // Decoded CC0 audio buffers & take selection history
  private buffers: Map<string, AudioBuffer[]> = new Map();
  private lastTakeIndex: Map<PoolKey, number> = new Map();
  private assetsLoadStarted = false;

  // Loop instances (guarded against duplicates)
  private musicSource: AudioBufferSourceNode | null = null;
  private proceduralMusicTimer: number | null = null;
  private proceduralMusicStep = 0;
  private proceduralMusicGain: GainNode | null = null;
  private proceduralMusicStarted = false;

  private hearthSource: AudioBufferSourceNode | null = null;
  private hearthGain: GainNode | null = null;
  private hearthFallbackSource: AudioBufferSourceNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windFallbackSource: AudioBufferSourceNode | null = null;
  private isGustActive = false;

  // Pour loop (started on brew start, stopped on brew end / discard / expire)
  private pourSource: AudioBufferSourceNode | null = null;
  private pourGain: GainNode | null = null;

  // Polyphony & state tracking
  private activeSfxVoices = 0;
  private duckReleaseTimer: number | null = null;
  private duckUntilMs = 0;
  private suspendedByPause = false;
  private disposed = false;
  private pendingTimeouts: Set<number> = new Set();

  public unlock(): void {
    if (typeof window === 'undefined' || this.disposed) return;

    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;

      this.ctx = new AC();
      this.setupMixingGraph();
      this.applyBusGains(true);
      this.installProbe();

      // Start immediate warm procedural ambience & music so the first gesture has instant cozy sound
      this.startProceduralAmbienceFallback();
      this.startProceduralMusicFallback();
    }

    if (this.ctx.state === 'suspended' && !this.suspendedByPause) {
      void this.ctx.resume().catch(() => {});
    }

    if (!this.assetsLoadStarted && this.ctx) {
      this.assetsLoadStarted = true;
      void this.loadAllCdnAssets();
    }
  }

  public updateSettings(settings: PlayerSettings): void {
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.applyBusGains(false);
  }

  public setPaused(paused: boolean): void {
    this.suspendedByPause = paused;
    if (paused) {
      this.stopPourLoop();
      this.stopProceduralMusicTimer();
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      if (!this.musicSource && this.proceduralMusicStarted && !this.disposed) {
        this.scheduleProceduralMusicStep();
      }
    }
  }

  public getSignalRms(): number {
    if (!this.probeAnalyser || !this.ctx || this.ctx.state !== 'running') {
      return 0;
    }
    this.probeAnalyser.getFloatTimeDomainData(this.probeBuffer);
    let sumSq = 0;
    for (let i = 0; i < this.probeBuffer.length; i++) {
      const v = this.probeBuffer[i];
      sumSq += v * v;
    }
    return Math.sqrt(sumSq / this.probeBuffer.length);
  }

  public handleEvent(event: DomainEvent): void {
    if (!this.ctx || this.disposed) return;

    // Gust ambience state updates even if currently muted so returning from mute has right weather
    if (event.type === 'gust:changed') {
      this.isGustActive = event.active;
      this.applyAmbienceMix();
      return;
    }

    if (event.type === 'day:completed') {
      this.stopPourLoop();
      this.triggerDuck(1800);
      if (this.canPlaySfx()) {
        this.playBellBurst(0.95);
        this.scheduleTimeout(() => this.playCoinPool(0.75), 140);
        this.scheduleTimeout(() => this.playTone(1046.5, 0.45, 'triangle', 0.16, this.sfxBus), 240);
      }
      return;
    }

    if (event.type === 'order:brew-completed') {
      this.stopPourLoop();
      if (this.canPlaySfx()) {
        this.playTone(659.25, 0.18, 'triangle', 0.14, this.sfxBus);
        this.scheduleTimeout(() => this.playTone(880, 0.24, 'sine', 0.11, this.sfxBus), 75);
      }
      return;
    }

    if (event.type === 'cup:discarded') {
      this.stopPourLoop();
      if (this.canPlaySfx()) {
        if (!this.playPool('wood', 0.65, 0.85)) {
          this.playThud(130, 0.12, this.sfxBus);
        }
      }
      return;
    }

    if (event.type === 'order:expired') {
      this.stopPourLoop();
      if (this.canPlaySfx()) {
        this.playTone(220, 0.22, 'triangle', 0.11, this.sfxBus);
        this.scheduleTimeout(() => this.playTone(174.61, 0.32, 'sine', 0.1, this.sfxBus), 120);
      }
      return;
    }

    if (event.type === 'ui:click') {
      if (this.canPlayUi()) {
        if (!this.playPool('uiClick', 0.48, 1.0, this.uiBus)) {
          this.playTone(540, 0.055, 'triangle', 0.08, this.uiBus);
        }
      }
      return;
    }

    if (event.type === 'ui:open') {
      if (this.canPlayUi()) {
        if (!this.playPool('uiOpen', 0.45, 1.0, this.uiBus)) {
          this.playTone(440, 0.09, 'sine', 0.07, this.uiBus);
        }
      }
      return;
    }

    if (event.type === 'ui:close') {
      if (this.canPlayUi()) {
        if (!this.playPool('uiClose', 0.42, 1.0, this.uiBus)) {
          this.playTone(320, 0.09, 'sine', 0.065, this.uiBus);
        }
      }
      return;
    }

    if (this.ctx.state !== 'running') return;

    switch (event.type) {
      case 'order:step-completed':
        if (!this.canPlaySfx()) break;
        if (event.stationId === 'cup-dispenser') {
          if (!this.playPool('cup', 0.72, 1.0)) this.playThud(190, 0.09, this.sfxBus);
        } else if (event.stationId === 'jar-marshmallows') {
          if (!this.playPool('plop', 0.65, 1.05)) this.playPop(460, 0.09, this.sfxBus);
        } else if (event.stationId === 'jar-cinnamon') {
          this.playNoiseBurst(2600, 0.14, 0.09, this.sfxBus);
          this.playPool('wood', 0.25, 1.15);
        } else if (event.stationId === 'sleeve-basket') {
          this.playNoiseBurst(1250, 0.12, 0.075, this.sfxBus);
        } else if (event.stationId === 'jar-cider') {
          if (!this.playPool('plop', 0.55, 0.85)) this.playPop(340, 0.1, this.sfxBus);
        } else {
          if (!this.playPool('wood', 0.5, 1.0)) this.playPop(340, 0.1, this.sfxBus);
        }
        break;

      case 'order:brew-started':
        if (!this.canPlaySfx()) break;
        if (!this.playPool('metal', 0.55, 0.92)) this.playThud(150, 0.11, this.sfxBus);
        this.startPourLoop();
        break;

      case 'order:served':
        if (event.evaluation.band === 'Excellent') {
          this.triggerDuck(1200);
        }
        if (!this.canPlaySfx()) break;
        this.playBellBurst(event.evaluation.band === 'Excellent' ? 0.9 : 0.68);
        this.scheduleTimeout(() => this.playCoinPool(event.evaluation.tipBonus > 0 ? 0.72 : 0.5), 110);
        break;

      case 'heater:cranked':
        if (!this.canPlaySfx()) break;
        this.playRatchet();
        break;

      case 'upgrade:purchased':
        this.triggerDuck(1000);
        if (!this.canPlaySfx()) break;
        this.playCoinPool(0.75);
        this.playTone(523.25, 0.12, 'triangle', 0.14, this.sfxBus);
        this.scheduleTimeout(() => this.playTone(659.25, 0.15, 'triangle', 0.14, this.sfxBus), 85);
        this.scheduleTimeout(() => this.playTone(783.99, 0.28, 'triangle', 0.16, this.sfxBus), 170);
        break;

      case 'inventory:restocked':
        if (!this.canPlaySfx()) break;
        if (!this.playPool('wood', 0.55, 1.1)) this.playPop(540, 0.09, this.sfxBus);
        this.playCoinPool(0.42);
        break;

      case 'action:invalid':
        if (!this.canPlaySfx()) break;
        this.playTone(170, 0.12, 'sine', 0.11, this.sfxBus);
        break;

      case 'order:created':
        if (!this.canPlaySfx()) break;
        if (!this.playPool('bell', 0.28, 1.18)) {
          this.playTone(880, 0.14, 'sine', 0.075, this.sfxBus);
        }
        break;

      default:
        break;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopPourLoop();
    this.stopProceduralMusicTimer();
    if (this.duckReleaseTimer !== null) {
      window.clearTimeout(this.duckReleaseTimer);
      this.duckReleaseTimer = null;
    }
    for (const id of this.pendingTimeouts) {
      window.clearTimeout(id);
    }
    this.pendingTimeouts.clear();

    const stopSafe = (node: AudioBufferSourceNode | null) => {
      if (!node) return;
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    };
    stopSafe(this.musicSource);
    stopSafe(this.hearthSource);
    stopSafe(this.hearthFallbackSource);
    stopSafe(this.windSource);
    stopSafe(this.windFallbackSource);

    this.musicSource = null;
    this.hearthSource = null;
    this.hearthFallbackSource = null;
    this.windSource = null;
    this.windFallbackSource = null;

    if (typeof window !== 'undefined' && window.__warmthAudioProbe) {
      delete window.__warmthAudioProbe;
    }

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Mixing Graph & Gain Controls
  // ---------------------------------------------------------------------------

  private setupMixingGraph(): void {
    if (!this.ctx) return;

    this.masterGain = this.ctx.createGain();
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1.5;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.15;

    // Passive post-master analyser (NEVER connected to destination)
    this.probeAnalyser = this.ctx.createAnalyser();
    this.probeAnalyser.fftSize = 512;
    this.probeBuffer = new Float32Array(new ArrayBuffer(this.probeAnalyser.fftSize * 4));

    this.musicBus = this.ctx.createGain();
    this.musicDuckBus = this.ctx.createGain();
    this.musicDuckBus.gain.value = 1.0;
    this.sfxBus = this.ctx.createGain();
    this.ambienceBus = this.ctx.createGain();
    this.uiBus = this.ctx.createGain();

    this.musicBus.connect(this.musicDuckBus);
    this.musicDuckBus.connect(this.masterGain);
    this.sfxBus.connect(this.masterGain);
    this.ambienceBus.connect(this.masterGain);
    this.uiBus.connect(this.masterGain);

    this.masterGain.connect(this.limiter);
    this.limiter.connect(this.ctx.destination);
    this.limiter.connect(this.probeAnalyser);
  }

  private installProbe(): void {
    if (typeof window === 'undefined') return;
    window.__warmthAudioProbe = {
      getRms: () => this.getSignalRms(),
      isRunning: () => this.ctx?.state === 'running',
      isMuted: () => this.settings.muted,
      getBusGains: () => ({
        master: this.masterGain?.gain.value ?? 0,
        music: this.musicBus?.gain.value ?? 0,
        musicDuck: this.musicDuckBus?.gain.value ?? 1,
        sfx: this.sfxBus?.gain.value ?? 0,
        ambience: this.ambienceBus?.gain.value ?? 0,
        ui: this.uiBus?.gain.value ?? 0,
      }),
    };
  }

  private applyBusGains(immediate: boolean): void {
    if (!this.ctx || !this.masterGain || !this.musicBus || !this.sfxBus || !this.ambienceBus || !this.uiBus) {
      return;
    }
    const now = this.ctx.currentTime;
    const muted = this.settings.muted;

    const setParam = (param: AudioParam, value: number, tc: number) => {
      param.cancelScheduledValues(now);
      if (immediate || value === 0) {
        param.setValueAtTime(value, now);
      } else {
        param.setTargetAtTime(value, now, tc);
      }
    };

    // True silence at master when muted
    setParam(this.masterGain.gain, muted ? 0 : 1, 0.015);
    setParam(this.musicBus.gain, muted ? 0 : sliderToGain(this.settings.musicVolume) * 0.58, 0.04);
    setParam(this.sfxBus.gain, muted ? 0 : sliderToGain(this.settings.sfxVolume), 0.025);
    setParam(this.ambienceBus.gain, muted ? 0 : sliderToGain(this.settings.ambienceVolume) * 0.72, 0.06);
    setParam(this.uiBus.gain, muted ? 0 : sliderToGain(this.settings.uiVolume) * 0.85, 0.02);
  }

  private triggerDuck(holdMs: number): void {
    if (!this.ctx || !this.musicDuckBus) return;
    const now = this.ctx.currentTime;
    const targetEnd = performance.now() + holdMs;
    this.duckUntilMs = Math.max(this.duckUntilMs, targetEnd);

    // Dip MusicDuck only — never overwrite user's Music bus slider gain
    this.musicDuckBus.gain.cancelScheduledValues(now);
    this.musicDuckBus.gain.setTargetAtTime(DUCK_GAIN, now, DUCK_ATTACK_SEC / 3);

    if (this.duckReleaseTimer !== null) {
      window.clearTimeout(this.duckReleaseTimer);
    }
    const remaining = Math.max(50, this.duckUntilMs - performance.now());
    this.duckReleaseTimer = window.setTimeout(() => {
      this.duckReleaseTimer = null;
      if (!this.ctx || !this.musicDuckBus || this.disposed) return;
      const t = this.ctx.currentTime;
      this.musicDuckBus.gain.cancelScheduledValues(t);
      this.musicDuckBus.gain.setTargetAtTime(1.0, t, DUCK_RELEASE_SEC / 3);
    }, remaining);
  }

  private canPlaySfx(): boolean {
    return (
      !this.disposed &&
      !!this.ctx &&
      this.ctx.state === 'running' &&
      !this.settings.muted &&
      sliderToGain(this.settings.sfxVolume) > 0
    );
  }

  private canPlayUi(): boolean {
    return (
      !this.disposed &&
      !!this.ctx &&
      this.ctx.state === 'running' &&
      !this.settings.muted &&
      sliderToGain(this.settings.uiVolume) > 0
    );
  }

  // ---------------------------------------------------------------------------
  // Async CC0 Asset Loading
  // ---------------------------------------------------------------------------

  private async loadAllCdnAssets(): Promise<void> {
    const entries = Object.entries(AUDIO_FILES) as Array<[keyof typeof AUDIO_FILES, string[]]>;
    await Promise.all(
      entries.map(async ([key, paths]) => {
        const decoded: AudioBuffer[] = [];
        for (const rel of paths) {
          if (this.disposed || !this.ctx) return;
          try {
            const url = await resolveCdnAssetUrl(rel);
            const res = await fetch(url);
            if (!res.ok) continue;
            const arr = await res.arrayBuffer();
            if (this.disposed || !this.ctx) return;
            const buf = await this.ctx.decodeAudioData(arr);
            decoded.push(buf);
          } catch {
            // Gracefully skip and rely on procedural fallback for this cue
          }
        }
        if (decoded.length > 0 && !this.disposed) {
          this.buffers.set(key, decoded);
          if (key === 'music') this.crossfadeToMusicBuffer(decoded[0]);
          if (key === 'hearth') this.crossfadeToHearthBuffer(decoded[0]);
          if (key === 'wind') this.crossfadeToWindBuffer(decoded[0]);
        }
      }),
    );
  }

  // ---------------------------------------------------------------------------
  // Music: CC0 Loop + Warm Winter Rhodes/Music-Box Procedural Fallback
  // ---------------------------------------------------------------------------

  private crossfadeToMusicBuffer(buffer: AudioBuffer): void {
    if (!this.ctx || !this.musicBus || this.disposed || this.musicSource) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.75, this.ctx.currentTime + 1.2);

    src.connect(gain);
    gain.connect(this.musicBus);
    src.start();

    this.musicSource = src;

    // Fade out & stop procedural music fallback cleanly
    if (this.proceduralMusicGain) {
      const now = this.ctx.currentTime;
      this.proceduralMusicGain.gain.cancelScheduledValues(now);
      this.proceduralMusicGain.gain.setTargetAtTime(0, now, 0.35);
    }
    this.scheduleTimeout(() => {
      this.stopProceduralMusicTimer();
      this.proceduralMusicStarted = false;
    }, 1500);
  }

  private startProceduralMusicFallback(): void {
    if (!this.ctx || !this.musicBus || this.musicSource || this.proceduralMusicStarted) return;
    this.proceduralMusicStarted = true;

    const bus = this.ctx.createGain();
    bus.gain.value = 0.55;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    lp.Q.value = 0.5;
    bus.connect(lp);
    lp.connect(this.musicBus);
    this.proceduralMusicGain = bus;

    this.proceduralMusicStep = 0;
    this.scheduleProceduralMusicStep();
  }

  private scheduleProceduralMusicStep(): void {
    if (
      this.disposed ||
      !this.ctx ||
      !this.proceduralMusicGain ||
      this.musicSource ||
      this.suspendedByPause
    ) {
      return;
    }

    const beatMs = 789; // ~76 BPM cozy winter sway
    const step = this.proceduralMusicStep++;
    const chordIdx = Math.floor(step / 4) % CHORD_PROGRESSION.length;
    const beatInBar = step % 4;
    const chord = CHORD_PROGRESSION[chordIdx];

    if (this.ctx.state === 'running' && !this.settings.muted) {
      const now = this.ctx.currentTime;
      if (beatInBar === 0) {
        // Warm bass root
        this.playRhodesNote(chord.bass, 3.0, 0.22, now, 'sine');
        // Soft Rhodes chord swell
        chord.pad.forEach((f, idx) => {
          this.playRhodesNote(f, 2.9, 0.085, now + idx * 0.025, 'triangle');
        });
      }
      // Gentle music-box / celesta winter melody pluck
      const melFreq = chord.melody[beatInBar];
      if (melFreq && (beatInBar !== 3 || chordIdx % 2 === 0)) {
        this.playMusicBoxNote(melFreq, 1.35, 0.065, now + 0.04);
      }
    }

    this.proceduralMusicTimer = window.setTimeout(() => {
      this.proceduralMusicTimer = null;
      this.scheduleProceduralMusicStep();
    }, beatMs);
  }

  private playRhodesNote(
    freq: number,
    dur: number,
    peak: number,
    startAt: number,
    type: OscillatorType,
  ): void {
    if (!this.ctx || !this.proceduralMusicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(peak, startAt + 0.09);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
    osc.connect(g);
    g.connect(this.proceduralMusicGain);
    osc.start(startAt);
    osc.stop(startAt + dur + 0.05);
  }

  private playMusicBoxNote(freq: number, dur: number, peak: number, startAt: number): void {
    if (!this.ctx || !this.proceduralMusicGain) return;
    const osc = this.ctx.createOscillator();
    const over = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    over.type = 'sine';
    osc.frequency.setValueAtTime(freq, startAt);
    over.frequency.setValueAtTime(freq * 2, startAt);
    const overGain = this.ctx.createGain();
    overGain.gain.value = 0.25;
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(peak, startAt + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
    osc.connect(g);
    over.connect(overGain);
    overGain.connect(g);
    g.connect(this.proceduralMusicGain);
    osc.start(startAt);
    over.start(startAt);
    osc.stop(startAt + dur + 0.05);
    over.stop(startAt + dur + 0.05);
  }

  private stopProceduralMusicTimer(): void {
    if (this.proceduralMusicTimer !== null) {
      window.clearTimeout(this.proceduralMusicTimer);
      this.proceduralMusicTimer = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Adaptive Weather Ambience (Hearth + Winter Wind)
  // ---------------------------------------------------------------------------

  private createNoiseBuffer(seconds: number, brownian: boolean): AudioBuffer | null {
    if (!this.ctx) return null;
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (brownian) {
        last = (last + 0.025 * white) / 1.025;
        data[i] = last * 3.0;
      } else {
        data[i] = white * 0.45;
      }
    }
    return buf;
  }

  private startProceduralAmbienceFallback(): void {
    if (!this.ctx || !this.ambienceBus) return;

    // Warm hearth rumble fallback
    if (!this.hearthSource && !this.hearthFallbackSource) {
      const buf = this.createNoiseBuffer(3.0, true);
      if (buf) {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 340;
        const g = this.ctx.createGain();
        g.gain.value = 0.22;
        src.connect(lp);
        lp.connect(g);
        g.connect(this.ambienceBus);
        src.start();
        this.hearthFallbackSource = src;
        this.hearthGain = g;
      }
    }

    // Soft winter wind hush fallback
    if (!this.windSource && !this.windFallbackSource) {
      const buf = this.createNoiseBuffer(3.5, false);
      if (buf) {
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = this.isGustActive ? 540 : 280;
        bp.Q.value = 1.6;
        const g = this.ctx.createGain();
        g.gain.value = this.isGustActive ? 0.34 : 0.14;
        src.connect(bp);
        bp.connect(g);
        g.connect(this.ambienceBus);
        src.start();
        this.windFallbackSource = src;
        this.windFilter = bp;
        this.windGain = g;
      }
    }

    this.applyAmbienceMix();
  }

  private crossfadeToHearthBuffer(buffer: AudioBuffer): void {
    if (!this.ctx || !this.ambienceBus || this.disposed || this.hearthSource) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    src.connect(g);
    g.connect(this.ambienceBus);
    src.start();

    if (this.hearthFallbackSource) {
      try {
        this.hearthFallbackSource.stop();
        this.hearthFallbackSource.disconnect();
      } catch {
        // Ignore
      }
      this.hearthFallbackSource = null;
    }

    this.hearthSource = src;
    this.hearthGain = g;
    this.applyAmbienceMix();
  }

  private crossfadeToWindBuffer(buffer: AudioBuffer): void {
    if (!this.ctx || !this.ambienceBus || this.disposed || this.windSource) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = this.isGustActive ? 680 : 340;
    bp.Q.value = 0.85;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ambienceBus);
    src.start();

    if (this.windFallbackSource) {
      try {
        this.windFallbackSource.stop();
        this.windFallbackSource.disconnect();
      } catch {
        // Ignore
      }
      this.windFallbackSource = null;
    }

    this.windSource = src;
    this.windFilter = bp;
    this.windGain = g;
    this.applyAmbienceMix();
  }

  private applyAmbienceMix(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tc = 0.7;

    if (this.hearthGain) {
      // Gentle hearth dims slightly during loud blizzard gusts for cozy contrast
      const target = this.isGustActive ? 0.24 : 0.38;
      this.hearthGain.gain.setTargetAtTime(target, now, tc);
    }
    if (this.windGain) {
      const target = this.isGustActive ? 0.44 : 0.14;
      this.windGain.gain.setTargetAtTime(target, now, tc);
    }
    if (this.windFilter) {
      const freq = this.isGustActive ? (this.windSource ? 720 : 560) : this.windSource ? 330 : 280;
      this.windFilter.frequency.setTargetAtTime(freq, now, tc);
    }
  }

  // ---------------------------------------------------------------------------
  // Pour Loop
  // ---------------------------------------------------------------------------

  private startPourLoop(): void {
    if (!this.ctx || !this.sfxBus) return;
    this.stopPourLoop();

    const pool = this.buffers.get('pour');
    if (pool && pool.length > 0) {
      const src = this.ctx.createBufferSource();
      src.buffer = pool[0];
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, this.ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.32, this.ctx.currentTime + 0.12);
      src.connect(g);
      g.connect(this.sfxBus);
      src.start();
      this.pourSource = src;
      this.pourGain = g;
    } else {
      // Procedural warm liquid pour fallback
      const buf = this.createNoiseBuffer(1.2, false);
      if (!buf) return;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 920;
      bp.Q.value = 1.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, this.ctx.currentTime);
      g.gain.linearRampToValueAtTime(0.16, this.ctx.currentTime + 0.1);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.sfxBus);
      src.start();
      this.pourSource = src;
      this.pourGain = g;
    }
  }

  private stopPourLoop(): void {
    const src = this.pourSource;
    const g = this.pourGain;
    this.pourSource = null;
    this.pourGain = null;
    if (!src || !g || !this.ctx) return;

    const now = this.ctx.currentTime;
    try {
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0.0001, now, 0.04);
      src.stop(now + 0.18);
    } catch {
      // Ignore already stopped
    }
  }

  // ---------------------------------------------------------------------------
  // SFX Pools & Procedural Foley
  // ---------------------------------------------------------------------------

  private playPool(
    key: PoolKey,
    baseGain: number,
    baseRate = 1.0,
    bus: GainNode | null = this.sfxBus,
  ): boolean {
    if (!this.ctx || !bus || this.activeSfxVoices >= MAX_SFX_VOICES) return false;
    const pool = this.buffers.get(key);
    if (!pool || pool.length === 0) return false;

    const prev = this.lastTakeIndex.get(key) ?? -1;
    const idx = pickNoRepeatIndex(pool.length, prev);
    this.lastTakeIndex.set(key, idx);

    const { rate, gain } = sampleVariation(1.0, 1.5);
    const src = this.ctx.createBufferSource();
    src.buffer = pool[idx];
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, baseRate * rate));

    const g = this.ctx.createGain();
    g.gain.value = baseGain * gain;
    src.connect(g);
    g.connect(bus);

    this.activeSfxVoices++;
    src.onended = () => {
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
      try {
        src.disconnect();
        g.disconnect();
      } catch {
        // Ignore
      }
    };
    src.start();
    return true;
  }

  private playBellBurst(gainScale: number): void {
    if (!this.playPool('bell', 0.65 * gainScale, 1.0)) {
      this.playTone(987.77, 0.35, 'triangle', 0.14 * gainScale, this.sfxBus);
      this.scheduleTimeout(() => this.playTone(1318.5, 0.45, 'sine', 0.12 * gainScale, this.sfxBus), 70);
    }
  }

  private playCoinPool(gainScale: number): void {
    if (!this.playPool('coin', 0.62 * gainScale, 1.0)) {
      this.playTone(1567.98, 0.14, 'sine', 0.09 * gainScale, this.sfxBus);
      this.scheduleTimeout(() => this.playTone(2093.0, 0.18, 'sine', 0.08 * gainScale, this.sfxBus), 55);
    }
  }

  private playRatchet(): void {
    if (!this.playPool('metal', 0.48, 0.95)) {
      this.playThud(220, 0.06, this.sfxBus);
      this.scheduleTimeout(() => this.playThud(270, 0.06, this.sfxBus), 65);
      this.scheduleTimeout(() => this.playThud(320, 0.08, this.sfxBus), 130);
      return;
    }
    this.scheduleTimeout(() => this.playPool('wood', 0.42, 1.08), 65);
    this.scheduleTimeout(() => this.playPool('metal', 0.44, 1.12), 130);
  }

  private playTone(
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    bus: GainNode | null,
  ): void {
    if (!this.ctx || !bus || this.activeSfxVoices >= MAX_SFX_VOICES) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(bus);
    this.activeSfxVoices++;
    osc.onended = () => {
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    };
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playThud(freq: number, dur: number, bus: GainNode | null): void {
    if (!this.ctx || !bus || this.activeSfxVoices >= MAX_SFX_VOICES) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + dur);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(bus);
    this.activeSfxVoices++;
    osc.onended = () => {
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    };
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playPop(freq: number, dur: number, bus: GainNode | null): void {
    if (!this.ctx || !bus || this.activeSfxVoices >= MAX_SFX_VOICES) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.8, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.45, now + dur);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(bus);
    this.activeSfxVoices++;
    osc.onended = () => {
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    };
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  private playNoiseBurst(centerFreq: number, dur: number, vol: number, bus: GainNode | null): void {
    if (!this.ctx || !bus || this.activeSfxVoices >= MAX_SFX_VOICES) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = centerFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(bus);
    this.activeSfxVoices++;
    src.onended = () => {
      this.activeSfxVoices = Math.max(0, this.activeSfxVoices - 1);
    };
    src.start(now);
  }

  private scheduleTimeout(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.pendingTimeouts.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.pendingTimeouts.add(id);
  }
}
