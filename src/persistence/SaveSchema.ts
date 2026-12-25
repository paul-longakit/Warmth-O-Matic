import type { PersistentProfile, PlayerSettings, RecipeId, UpgradeId } from '../game/types';

export const SAVE_KEY = 'warmth_save_v1';
export const SAVE_SCHEMA_VERSION = 1 as const;

export interface GameSaveV1 {
  schemaVersion: 1;
  savedAt: number;
  profile: PersistentProfile;
  campaign: {
    currentDay: number;
    bestDay: number;
  };
  settings: PlayerSettings;
}

export const VALID_RECIPES: ReadonlySet<string> = new Set<RecipeId>([
  'rich-cocoa',
  'deluxe-cocoa',
  'spiced-cider',
]);

export const VALID_UPGRADES: ReadonlySet<string> = new Set<UpgradeId>([
  'copper-boiler-coil',
  'tall-cup-stack',
  'pantry-jars',
  'brass-radiator',
  'knit-sleeve-basket',
  'fairy-lights',
  'auto-cup-feeder',
]);
