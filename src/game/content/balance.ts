import type { ResourceId } from '../types';

export const BALANCE = {
  startingCoins: 100,
  dailyTravelerTargetBase: 10,
  dailyTravelerTargetStep: 1,
  dailyTravelerTargetCap: 15,
  initialBoilerTempC: 92,
  minBoilerTempC: 62,
  maxBoilerTempC: 96,
  initialStreetHeaterPct: 72,
  heaterCrankBoostPct: 22,
  customerSpawnDelayMs: 1400,
  customerReactionDurationMs: 2100,
  customerApproachSpeedPerSec: 1.5,
  customerDepartSpeedPerSec: 1.7,
  lowStockThresholdRatio: 0.25,
  noticeDurationMs: 2400,
  xpPerLevel: 180,
  sleeveBonusCoins: 3,
  sleeveBonusXp: 15,
  cozyZoneTipBonus: 2,
  qualityBonusByBand: {
    Excellent: 5,
    Good: 2,
    Okay: 0,
    Poor: 0,
  },
  baseXpByBand: {
    Excellent: 50,
    Good: 35,
    Okay: 20,
    Poor: 10,
  },
  maxDeltaMs: 100,
} as const;

export const INITIAL_INVENTORY: Record<ResourceId, { amount: number; capacity: number }> = {
  cups: { amount: 14, capacity: 30 },
  cocoa: { amount: 18, capacity: 25 },
  milk: { amount: 20, capacity: 30 },
  cider: { amount: 12, capacity: 20 },
  marshmallows: { amount: 18, capacity: 25 },
  cinnamon: { amount: 20, capacity: 28 },
  fuel: { amount: 75, capacity: 100 },
};

export interface ResourceMeta {
  id: ResourceId;
  label: string;
  shortLabel: string;
  unitCost: number;
  restockBundle: number;
  unitLabel: string;
  isPercent?: boolean;
}

export const RESOURCE_META: Record<ResourceId, ResourceMeta> = {
  cups: {
    id: 'cups',
    label: 'Paper Cups',
    shortLabel: 'Cups',
    unitCost: 1,
    restockBundle: 10,
    unitLabel: '',
  },
  cocoa: {
    id: 'cocoa',
    label: 'Cocoa Blend',
    shortLabel: 'Cocoa',
    unitCost: 2,
    restockBundle: 8,
    unitLabel: '',
  },
  milk: {
    id: 'milk',
    label: 'Warm Milk',
    shortLabel: 'Milk',
    unitCost: 1,
    restockBundle: 10,
    unitLabel: '',
  },
  cider: {
    id: 'cider',
    label: 'Apple Cider Base',
    shortLabel: 'Cider',
    unitCost: 2,
    restockBundle: 8,
    unitLabel: '',
  },
  marshmallows: {
    id: 'marshmallows',
    label: 'Marshmallows',
    shortLabel: 'Mallow',
    unitCost: 1,
    restockBundle: 10,
    unitLabel: '',
  },
  cinnamon: {
    id: 'cinnamon',
    label: 'Cinnamon',
    shortLabel: 'Cinn.',
    unitCost: 1,
    restockBundle: 8,
    unitLabel: '',
  },
  fuel: {
    id: 'fuel',
    label: 'Heater Fuel',
    shortLabel: 'Fuel',
    unitCost: 1,
    restockBundle: 25,
    unitLabel: '%',
    isPercent: true,
  },
};

export const RESOURCE_ORDER: ResourceId[] = [
  'cups',
  'cocoa',
  'milk',
  'cider',
  'marshmallows',
  'cinnamon',
  'fuel',
];
