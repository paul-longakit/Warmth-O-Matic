/**
 * Pure audio mixer helpers (no DOM/Web Audio dependencies) for deterministic unit testing.
 */

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Squared slider-to-linear-gain mapping.
 * Spreads perceived loudness change evenly across slider travel and guarantees true silence at 0.
 */
export function sliderToGain(slider01: number): number {
  const c = clamp01(slider01);
  return c <= 0 ? 0 : c * c;
}

/**
 * Converts decibels (dB) to linear amplitude gain.
 */
export function dbToGain(db: number): number {
  if (!Number.isFinite(db)) return 0;
  return Math.pow(10, db / 20);
}

/**
 * Converts semitone offset to playbackRate multiplier.
 */
export function semitonesToRate(semitones: number): number {
  if (!Number.isFinite(semitones)) return 1;
  return Math.pow(2, semitones / 12);
}

/**
 * Selects a random index from `0..poolLength-1`, avoiding repeating `lastIndex` when poolLength > 1.
 */
export function pickNoRepeatIndex(poolLength: number, lastIndex: number, rng: () => number = Math.random): number {
  if (poolLength <= 1) return 0;
  let idx = Math.floor(rng() * poolLength);
  if (idx >= poolLength) idx = poolLength - 1;
  if (idx < 0) idx = 0;
  if (idx === lastIndex) {
    idx = (idx + 1 + Math.floor(rng() * (poolLength - 1))) % poolLength;
  }
  return idx;
}

/**
 * Computes randomized pitch playbackRate (±maxSemitones) and linear gain multiplier (±maxDb).
 */
export function sampleVariation(
  maxSemitones = 1,
  maxDb = 1.5,
  rng: () => number = Math.random,
): { rate: number; gain: number } {
  const semi = (rng() * 2 - 1) * maxSemitones;
  const db = (rng() * 2 - 1) * maxDb;
  return {
    rate: semitonesToRate(semi),
    gain: dbToGain(db),
  };
}
