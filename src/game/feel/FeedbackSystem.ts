import type { FeedbackTier, PlayerSettings } from '../types';

export type FloatingPopKind = 'reward' | 'combo' | 'info' | 'warn';

export interface FloatingPop {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
  subtext?: string;
  kind: FloatingPopKind;
  createdAtMs: number;
}

export interface ShakeOffset {
  x: number;
  y: number;
  roll: number;
  zoom: number;
}

export interface ScaleVec3 {
  x: number;
  y: number;
  z: number;
}

export interface FeedbackOptions {
  /** Override default trauma amount for the tier */
  trauma?: number;
  /** Override hit-stop duration in ms (0 disables) */
  hitStopMs?: number;
  /** Simulation time scale during hit-stop (default 0.15) */
  slowFactor?: number;
  /** Optional object key to apply squash-and-stretch pop */
  popKey?: string;
  /** Override pop intensity (default scales with tier) */
  popIntensity?: number;
  /** Optional floating score pop payload */
  floatingPop?: Omit<FloatingPop, 'id' | 'createdAtMs'>;
  /** Override zoom impulse magnitude */
  zoomImpulse?: number;
  /** Request particle burst channel */
  particles?: boolean;
  /** Explicit timestamp for deterministic testing */
  nowMs?: number;
}

interface PopAnim {
  startMs: number;
  durationMs: number;
  intensity: number;
}

export type FeedbackSettingsSlice = Pick<
  PlayerSettings,
  'shakeStrength' | 'reducedMotion' | 'reduceFlashing'
>;

export type PopListener = (pop: FloatingPop) => void;
export type BurstListener = (tier: FeedbackTier, opts: FeedbackOptions) => void;

const TIER_PRESETS: Record<
  FeedbackTier,
  { trauma: number; hitStopMs: number; slowFactor: number; popIntensity: number; zoomImpulse: number; particles: boolean }
> = {
  small: { trauma: 0.12, hitStopMs: 0, slowFactor: 1.0, popIntensity: 0.12, zoomImpulse: 0.0, particles: false },
  medium: { trauma: 0.28, hitStopMs: 0, slowFactor: 0.25, popIntensity: 0.22, zoomImpulse: 0.03, particles: true },
  large: { trauma: 0.55, hitStopMs: 70, slowFactor: 0.15, popIntensity: 0.32, zoomImpulse: 0.08, particles: true },
};

const REST_SHAKE: ShakeOffset = { x: 0, y: 0, roll: 0, zoom: 0 };
const REST_SCALE: ScaleVec3 = { x: 1, y: 1, z: 1 };

export class FeedbackSystem {
  private nowFn: () => number;
  private settings: FeedbackSettingsSlice = {
    shakeStrength: 0.85,
    reducedMotion: false,
    reduceFlashing: false,
  };

  // Unscaled trauma camera shake state
  private trauma = 0;
  private traumaDecayPerSec = 1.65;
  private shakePhase = 0;
  private lastShakeSampleMs: number | null = null;
  private maxOffsetX = 0.095;
  private maxOffsetY = 0.068;
  private maxRoll = 0.022;

  // Unscaled zoom pulse state
  private zoomPulse = 0;
  private zoomDecayPerSec = 2.8;

  // Single-owner overlapping-safe hit-stop state
  private hitStopUntilMs = 0;
  private activeTimeScale = 1.0;
  private previousTimeScale = 1.0;

  // Squash-and-stretch spring states keyed by node/prop name
  private pops = new Map<string, PopAnim>();

  // Floating pop & burst pub/sub
  private nextPopId = 1;
  private popListeners = new Set<PopListener>();
  private burstListeners = new Set<BurstListener>();

  constructor(nowFn?: () => number) {
    this.nowFn = nowFn ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  public updateSettings(partial: Partial<FeedbackSettingsSlice>): void {
    if (typeof partial.shakeStrength === 'number' && Number.isFinite(partial.shakeStrength)) {
      this.settings.shakeStrength = Math.max(0, Math.min(1, partial.shakeStrength));
    }
    if (typeof partial.reducedMotion === 'boolean') {
      this.settings.reducedMotion = partial.reducedMotion;
    }
    if (typeof partial.reduceFlashing === 'boolean') {
      this.settings.reduceFlashing = partial.reduceFlashing;
    }
  }

  public getSettings(): FeedbackSettingsSlice {
    return { ...this.settings };
  }

  public feedback(tier: FeedbackTier, opts: FeedbackOptions = {}): void {
    const preset = TIER_PRESETS[tier];
    const now = opts.nowMs ?? this.nowFn();

    const traumaAmt = opts.trauma ?? preset.trauma;
    if (traumaAmt > 0) {
      this.addTrauma(traumaAmt, now);
    }

    const hitStopMs = opts.hitStopMs ?? preset.hitStopMs;
    const slowFactor = opts.slowFactor ?? preset.slowFactor;
    if (hitStopMs > 0 && !this.settings.reducedMotion) {
      this.triggerHitStop(hitStopMs, slowFactor, now);
    }

    const zoomAmt = opts.zoomImpulse ?? preset.zoomImpulse;
    if (zoomAmt > 0 && !this.settings.reducedMotion) {
      this.zoomPulse = Math.min(0.22, Math.max(this.zoomPulse, zoomAmt));
    }

    if (opts.popKey) {
      this.popObject(opts.popKey, opts.popIntensity ?? preset.popIntensity, now);
    }

    if (opts.floatingPop) {
      this.emitPop(opts.floatingPop, now);
    }

    if (opts.particles ?? preset.particles) {
      for (const listener of this.burstListeners) {
        listener(tier, opts);
      }
    }
  }

  public addTrauma(amount: number, nowMs?: number): void {
    const now = nowMs ?? this.nowFn();
    if (this.trauma <= 0) {
      this.lastShakeSampleMs = now;
    }
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  public getTrauma(): number {
    return this.trauma;
  }

  /**
   * Advances trauma/zoom using real unscaled time so shake decays cleanly even during hit-stop.
   * Returns exact (0, 0, 0, 0) when settled, when reducedMotion is enabled, or when shakeStrength is 0.
   */
  public sampleShake(nowMs?: number): ShakeOffset {
    const now = nowMs ?? this.nowFn();

    if (this.trauma <= 0 && this.zoomPulse <= 0) {
      this.lastShakeSampleMs = now;
      return { ...REST_SHAKE };
    }

    const prev = this.lastShakeSampleMs ?? now;
    const dtSec = Math.min(Math.max((now - prev) / 1000, 0), 0.1);
    this.lastShakeSampleMs = now;

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - this.traumaDecayPerSec * dtSec);
      this.shakePhase += dtSec * 36;
    }
    if (this.zoomPulse > 0) {
      this.zoomPulse = Math.max(0, this.zoomPulse - this.zoomDecayPerSec * dtSec);
    }

    if (this.trauma <= 0 && this.zoomPulse <= 0) {
      this.trauma = 0;
      this.zoomPulse = 0;
      return { ...REST_SHAKE };
    }

    if (this.settings.reducedMotion) {
      return { ...REST_SHAKE };
    }

    const strength = this.settings.shakeStrength;
    const shake = this.trauma * this.trauma * strength;
    const x =
      shake > 0
        ? this.maxOffsetX * shake * (Math.sin(this.shakePhase * 1.73) * 0.65 + Math.sin(this.shakePhase * 3.11) * 0.35)
        : 0;
    const y =
      shake > 0
        ? this.maxOffsetY * shake * (Math.sin(this.shakePhase * 2.31) * 0.65 + Math.sin(this.shakePhase * 4.07) * 0.35)
        : 0;
    const roll =
      shake > 0
        ? this.maxRoll * shake * Math.sin(this.shakePhase * 1.29)
        : 0;

    return {
      x,
      y,
      roll,
      zoom: this.zoomPulse * Math.max(0.25, strength),
    };
  }

  /**
   * Single-owner overlapping-safe hit-stop using one real-time deadline.
   * Multiple overlapping triggers extend the deadline and keep the slowest factor,
   * never prematurely restoring speed or locking the game.
   */
  public triggerHitStop(durationMs: number, slowFactor = 0.15, nowMs?: number): void {
    if (durationMs <= 0) return;
    const now = nowMs ?? this.nowFn();
    const clampedSlow = Math.max(0, Math.min(1, slowFactor));
    if (this.hitStopUntilMs <= now) {
      this.previousTimeScale = this.activeTimeScale;
    }
    this.hitStopUntilMs = Math.max(this.hitStopUntilMs, now + durationMs);
    this.activeTimeScale = Math.min(this.activeTimeScale, clampedSlow);
  }

  /**
   * Returns current simulation time scale (always 1.0 when no hit-stop is active).
   */
  public getTimeScale(nowMs?: number): number {
    const now = nowMs ?? this.nowFn();
    if (this.hitStopUntilMs > 0 && now >= this.hitStopUntilMs) {
      this.hitStopUntilMs = 0;
      this.activeTimeScale = this.previousTimeScale;
      this.previousTimeScale = 1.0;
    }
    return this.activeTimeScale;
  }

  public isHitStopActive(nowMs?: number): boolean {
    const now = nowMs ?? this.nowFn();
    return this.getTimeScale(now) < 1.0 || this.hitStopUntilMs > now;
  }

  /**
   * Triggers a squash-and-stretch pop animation on a named visual object.
   */
  public popObject(key: string, intensity = 0.22, nowMs?: number, durationMs = 240): void {
    const now = nowMs ?? this.nowFn();
    this.pops.set(key, {
      startMs: now,
      durationMs: Math.max(80, durationMs),
      intensity: Math.max(0.02, Math.min(0.55, intensity)),
    });
  }

  /**
   * Samples squash-and-stretch scale for a named visual object.
   * Returns exact rest scale { x: 1, y: 1, z: 1 } when settled or when reducedMotion is enabled.
   */
  public sampleScale(key: string, nowMs?: number): ScaleVec3 {
    const anim = this.pops.get(key);
    if (!anim) return { ...REST_SCALE };

    const now = nowMs ?? this.nowFn();
    const elapsed = now - anim.startMs;
    if (elapsed >= anim.durationMs || elapsed < 0) {
      this.pops.delete(key);
      return { ...REST_SCALE };
    }

    if (this.settings.reducedMotion) {
      return { ...REST_SCALE };
    }

    const t = elapsed / anim.durationMs;
    // Damped overshoot spring: starts squashed wide (1+k, 1-k), overshoots tall, settles to exact (1,1,1)
    const decay = (1 - t) * (1 - t);
    const wave = Math.cos(t * Math.PI * 2.5) * decay;
    const k = anim.intensity * wave;
    return {
      x: 1 + k,
      y: 1 - k * 0.9,
      z: 1 + k,
    };
  }

  /**
   * Emits a floating score/feedback pop to all UI subscribers.
   */
  public emitPop(pop: Omit<FloatingPop, 'id' | 'createdAtMs'>, nowMs?: number): FloatingPop {
    const entry: FloatingPop = {
      id: this.nextPopId++,
      xPct: pop.xPct,
      yPct: pop.yPct,
      text: pop.text,
      subtext: pop.subtext,
      kind: pop.kind,
      createdAtMs: nowMs ?? this.nowFn(),
    };
    for (const listener of this.popListeners) {
      listener(entry);
    }
    return entry;
  }

  public subscribePops(cb: PopListener): () => void {
    this.popListeners.add(cb);
    return () => {
      this.popListeners.delete(cb);
    };
  }

  public subscribeBursts(cb: BurstListener): () => void {
    this.burstListeners.add(cb);
    return () => {
      this.burstListeners.delete(cb);
    };
  }

  /**
   * Resets all transient shake, hit-stop, zoom, and pop animations back to exact rest values.
   */
  public reset(): void {
    this.trauma = 0;
    this.shakePhase = 0;
    this.lastShakeSampleMs = null;
    this.zoomPulse = 0;
    this.hitStopUntilMs = 0;
    this.activeTimeScale = 1.0;
    this.previousTimeScale = 1.0;
    this.pops.clear();
  }
}

/** Shared singleton wired between KioskScene and FloatingScorePops. */
export const feedbackSystem = new FeedbackSystem();
