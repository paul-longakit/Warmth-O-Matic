import { describe, expect, it } from 'vitest';
import {
  clamp01,
  dbToGain,
  pickNoRepeatIndex,
  sampleVariation,
  semitonesToRate,
  sliderToGain,
} from '../src/game/audio/audioMixer';
import { AUDIO_CREDITS } from '../src/game/audio/audioCredits';
import { createDefaultSettings } from '../src/game/core/GameStore';
import { migrateAndValidateSave } from '../src/persistence/SaveMigration';
import { SAVE_SCHEMA_VERSION } from '../src/persistence/SaveSchema';

describe('audioMixer pure helpers', () => {
  it('maps slider values via squared curve and guarantees true silence at 0', () => {
    expect(sliderToGain(0)).toBe(0);
    expect(sliderToGain(-0.4)).toBe(0);
    expect(sliderToGain(Number.NaN)).toBe(0);
    expect(sliderToGain(Number.POSITIVE_INFINITY)).toBe(0);

    expect(sliderToGain(0.25)).toBeCloseTo(0.0625, 6);
    expect(sliderToGain(0.5)).toBeCloseTo(0.25, 6);
    expect(sliderToGain(0.75)).toBeCloseTo(0.5625, 6);
    expect(sliderToGain(1)).toBe(1);
    expect(sliderToGain(1.8)).toBe(1);

    // Monotonicity check across slider travel
    let prev = sliderToGain(0);
    for (let i = 1; i <= 10; i++) {
      const next = sliderToGain(i / 10);
      expect(next).toBeGreaterThan(prev);
      prev = next;
    }
  });

  it('converts decibels to linear gain accurately via dbToGain', () => {
    expect(dbToGain(0)).toBeCloseTo(1, 6);
    expect(dbToGain(-6)).toBeCloseTo(0.501187, 5);
    expect(dbToGain(-9)).toBeCloseTo(0.354813, 5);
    expect(dbToGain(-20)).toBeCloseTo(0.1, 6);
    expect(dbToGain(6)).toBeCloseTo(1.995262, 4);
    expect(dbToGain(Number.NaN)).toBe(0);
    expect(dbToGain(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('supports semitone pitch ratios, non-repeating pool picks, and bounded variations', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(semitonesToRate(0)).toBe(1);
    expect(semitonesToRate(12)).toBeCloseTo(2, 6);
    expect(semitonesToRate(-12)).toBeCloseTo(0.5, 6);

    // No immediate repeat across 20 deterministic picks
    let seed = 0.13;
    const rng = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    let last = -1;
    for (let i = 0; i < 20; i++) {
      const idx = pickNoRepeatIndex(3, last, rng);
      expect(idx).toBeGreaterThanOrEqual(0);
      expect(idx).toBeLessThan(3);
      expect(idx).not.toBe(last);
      last = idx;
    }
    expect(pickNoRepeatIndex(1, 0, rng)).toBe(0);

    const lowVar = sampleVariation(1, 1.5, () => 0);
    const highVar = sampleVariation(1, 1.5, () => 1);
    expect(lowVar.rate).toBeCloseTo(semitonesToRate(-1), 6);
    expect(highVar.rate).toBeCloseTo(semitonesToRate(1), 6);
    expect(lowVar.gain).toBeCloseTo(dbToGain(-1.5), 6);
    expect(highVar.gain).toBeCloseTo(dbToGain(1.5), 6);
  });

  it('lists verified CC0 credits in AUDIO_CREDITS', () => {
    expect(AUDIO_CREDITS.length).toBeGreaterThan(0);
    for (const entry of AUDIO_CREDITS) {
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.author.length).toBeGreaterThan(0);
      expect(entry.license.toLowerCase()).toContain('cc0');
    }
  });
});

describe('Settings migration clamps for v2 fields', () => {
  it('backfills missing v2 settings fields from defaults for legacy saves', () => {
    const defaults = createDefaultSettings();
    const migrated = migrateAndValidateSave({
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: Date.now(),
      profile: { coins: 120 },
      campaign: { currentDay: 2, bestDay: 2 },
      settings: {
        musicVolume: 0.6,
        sfxVolume: 0.8,
        muted: false,
      },
    });

    expect(migrated).not.toBeNull();
    expect(migrated!.settings.musicVolume).toBe(0.6);
    expect(migrated!.settings.sfxVolume).toBe(0.8);
    expect(migrated!.settings.ambienceVolume).toBe(defaults.ambienceVolume);
    expect(migrated!.settings.uiVolume).toBe(defaults.uiVolume);
    expect(migrated!.settings.shakeStrength).toBe(defaults.shakeStrength);
    expect(migrated!.settings.reduceFlashing).toBe(defaults.reduceFlashing);
    expect(migrated!.settings.uiScale).toBe(defaults.uiScale);
    expect(migrated!.settings.reducedMotion).toBe(defaults.reducedMotion);
  });

  it('clamps out-of-range and invalid numeric settings cleanly', () => {
    const defaults = createDefaultSettings();
    const migrated = migrateAndValidateSave({
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: Date.now(),
      profile: {},
      campaign: { currentDay: 1, bestDay: 1 },
      settings: {
        musicVolume: -0.5,
        sfxVolume: 4.2,
        ambienceVolume: Number.NaN,
        uiVolume: 1.9,
        muted: 'yes',
        uiScale: 5.0,
        reducedMotion: 1,
        shakeStrength: -2,
        reduceFlashing: true,
      },
    });

    expect(migrated).not.toBeNull();
    expect(migrated!.settings.musicVolume).toBe(0);
    expect(migrated!.settings.sfxVolume).toBe(1);
    expect(migrated!.settings.ambienceVolume).toBe(defaults.ambienceVolume);
    expect(migrated!.settings.uiVolume).toBe(1);
    expect(migrated!.settings.muted).toBe(defaults.muted);
    expect(migrated!.settings.uiScale).toBe(1.25);
    expect(migrated!.settings.reducedMotion).toBe(defaults.reducedMotion);
    expect(migrated!.settings.shakeStrength).toBe(0);
    expect(migrated!.settings.reduceFlashing).toBe(true);

    const lowScale = migrateAndValidateSave({
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: Date.now(),
      profile: {},
      campaign: { currentDay: 1, bestDay: 1 },
      settings: { uiScale: 0.2, shakeStrength: 2.5 },
    });
    expect(lowScale!.settings.uiScale).toBe(0.85);
    expect(lowScale!.settings.shakeStrength).toBe(1);
  });
});
