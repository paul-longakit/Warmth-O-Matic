import type { WeatherDefinition } from '../types';

export const WEATHER_BLIZZARD_GUSTS: WeatherDefinition = {
  id: 'blizzard-gusts',
  name: 'Blizzard Gusts',
  outdoorTempC: -13,
  baseHeaterDrainPerSec: 1.05,
  gustIntervalMs: 22000,
  gustDurationMs: 7000,
  gustDrainMultiplier: 1.8,
  cozyZoneThresholdPct: 60,
  cozyZoneTipBonus: 2,
};
