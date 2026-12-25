import { createDefaultSettings, createInitialProfile } from '../game/core/GameStore';
import type { RecipeId, UpgradeId } from '../game/types';
import {
  SAVE_SCHEMA_VERSION,
  VALID_RECIPES,
  VALID_UPGRADES,
  type GameSaveV1,
} from './SaveSchema';

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function migrateAndValidateSave(raw: unknown): GameSaveV1 | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== SAVE_SCHEMA_VERSION) {
    // Future migrations would branch here; unknown versions fail closed so we don't clobber cloud data.
    return null;
  }

  const defProfile = createInitialProfile();
  const defSettings = createDefaultSettings();

  const rawProfile = (obj.profile && typeof obj.profile === 'object' ? obj.profile : {}) as Record<string, unknown>;
  const rawCampaign = (obj.campaign && typeof obj.campaign === 'object' ? obj.campaign : {}) as Record<string, unknown>;
  const rawSettings = (obj.settings && typeof obj.settings === 'object' ? obj.settings : {}) as Record<string, unknown>;

  const unlockedRecipeIds = Array.isArray(rawProfile.unlockedRecipeIds)
    ? (rawProfile.unlockedRecipeIds.filter((r): r is RecipeId => typeof r === 'string' && VALID_RECIPES.has(r)))
    : defProfile.unlockedRecipeIds;

  const purchasedUpgradeIds = Array.isArray(rawProfile.purchasedUpgradeIds)
    ? Array.from(
        new Set(
          rawProfile.purchasedUpgradeIds.filter(
            (u): u is UpgradeId => typeof u === 'string' && VALID_UPGRADES.has(u),
          ),
        ),
      )
    : [];

  const currentDay = Math.floor(clampNumber(rawCampaign.currentDay, 1, 9999, 1));
  const bestDay = Math.max(currentDay, Math.floor(clampNumber(rawCampaign.bestDay, 1, 9999, currentDay)));

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: clampNumber(obj.savedAt, 0, Date.now() + 86_400_000, Date.now()),
    profile: {
      coins: Math.floor(clampNumber(rawProfile.coins, 0, 99_999_999, defProfile.coins)),
      comfortXp: Math.floor(clampNumber(rawProfile.comfortXp, 0, 99_999_999, 0)),
      level: Math.floor(clampNumber(rawProfile.level, 1, 999, 1)),
      unlockedRecipeIds: unlockedRecipeIds.length > 0 ? unlockedRecipeIds : defProfile.unlockedRecipeIds,
      purchasedUpgradeIds,
      lifetimeTravelersServed: Math.floor(clampNumber(rawProfile.lifetimeTravelersServed, 0, 99_999_999, 0)),
      lifetimeDrinksServed: Math.floor(clampNumber(rawProfile.lifetimeDrinksServed, 0, 99_999_999, 0)),
      bestDayEarnings: Math.floor(clampNumber(rawProfile.bestDayEarnings, 0, 99_999_999, 0)),
    },
    campaign: {
      currentDay,
      bestDay,
    },
    settings: {
      musicVolume: clampNumber(rawSettings.musicVolume, 0, 1, defSettings.musicVolume),
      sfxVolume: clampNumber(rawSettings.sfxVolume, 0, 1, defSettings.sfxVolume),
      ambienceVolume: clampNumber(rawSettings.ambienceVolume, 0, 1, defSettings.ambienceVolume),
      uiVolume: clampNumber(rawSettings.uiVolume, 0, 1, defSettings.uiVolume),
      muted: typeof rawSettings.muted === 'boolean' ? rawSettings.muted : defSettings.muted,
      uiScale: clampNumber(rawSettings.uiScale, 0.85, 1.25, defSettings.uiScale),
      reducedMotion:
        typeof rawSettings.reducedMotion === 'boolean'
          ? rawSettings.reducedMotion
          : defSettings.reducedMotion,
      shakeStrength: clampNumber(rawSettings.shakeStrength, 0, 1, defSettings.shakeStrength),
      reduceFlashing:
        typeof rawSettings.reduceFlashing === 'boolean'
          ? rawSettings.reduceFlashing
          : defSettings.reduceFlashing,
    },
  };
}
