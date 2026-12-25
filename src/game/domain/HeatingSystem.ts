import { BALANCE } from '../content/balance';
import { WEATHER_BLIZZARD_GUSTS } from '../content/weather';
import type { GameState } from '../types';

export function hasBrassRadiator(state: GameState): boolean {
  return state.profile.purchasedUpgradeIds.includes('brass-radiator');
}

export function getPatienceMultiplier(state: GameState): number {
  return state.profile.purchasedUpgradeIds.includes('fairy-lights') ? 1.15 : 1.0;
}

export function getBrewSpeedMultiplier(state: GameState): number {
  return state.profile.purchasedUpgradeIds.includes('copper-boiler-coil') ? 1.33 : 1.0;
}

export function hasSleeveBasket(state: GameState): boolean {
  return state.profile.purchasedUpgradeIds.includes('knit-sleeve-basket');
}

export function hasAutoCupFeeder(state: GameState): boolean {
  return state.profile.purchasedUpgradeIds.includes('auto-cup-feeder');
}

export function isInCozyZone(streetHeaterPct: number): boolean {
  return streetHeaterPct >= WEATHER_BLIZZARD_GUSTS.cozyZoneThresholdPct;
}

export function crankHeater(state: GameState): { ok: boolean; newOutputPct: number; reason?: string } {
  const fuel = state.inventory.fuel;
  if (fuel.amount < 2) {
    return {
      ok: false,
      newOutputPct: state.streetHeaterPct,
      reason: 'Heater fuel is empty! Restock Fuel first.',
    };
  }
  const efficiency = hasBrassRadiator(state) ? 0.7 : 1.0;
  const fuelCost = Math.max(1, Math.round(3.5 * efficiency));
  fuel.amount = Math.max(0, fuel.amount - fuelCost);
  const boost = BALANCE.heaterCrankBoostPct + (hasBrassRadiator(state) ? 6 : 0);
  state.streetHeaterPct = Math.min(100, state.streetHeaterPct + boost);
  return { ok: true, newOutputPct: state.streetHeaterPct };
}

export function tickHeating(state: GameState, deltaMs: number): { gustChanged: boolean } {
  const dtSec = deltaMs / 1000;
  const weather = WEATHER_BLIZZARD_GUSTS;

  // Periodic blizzard gusts
  const prevGust = state.isGustActive;
  state.gustTimerMs += deltaMs;
  const cycleMs = weather.gustIntervalMs + weather.gustDurationMs;
  const pos = state.gustTimerMs % cycleMs;
  state.isGustActive = pos >= weather.gustIntervalMs;
  const gustChanged = state.isGustActive !== prevGust;

  // Exterior street heater cools down steadily, faster during gusts
  const drainMult = state.isGustActive ? weather.gustDrainMultiplier : 1.0;
  const fuelEfficiency = hasBrassRadiator(state) ? 0.7 : 1.0;
  const activeFuelUse = state.streetHeaterPct > 5 ? 0.42 * fuelEfficiency * dtSec : 0;

  if (state.inventory.fuel.amount > 0) {
    state.inventory.fuel.amount = Math.max(0, state.inventory.fuel.amount - activeFuelUse);
  }

  const noFuelPenalty = state.inventory.fuel.amount <= 0.1 ? 1.85 : 1.0;
  const heaterDrain = weather.baseHeaterDrainPerSec * drainMult * noFuelPenalty * dtSec;
  state.streetHeaterPct = Math.max(0, state.streetHeaterPct - heaterDrain);

  // Boiler temperature stays cozy while fuel > 0; cools softly when out of fuel
  if (state.inventory.fuel.amount > 0.1) {
    const target = state.profile.purchasedUpgradeIds.includes('copper-boiler-coil') ? 94 : BALANCE.initialBoilerTempC;
    const diff = target - state.boilerTempC;
    state.boilerTempC = Math.max(
      BALANCE.minBoilerTempC,
      Math.min(BALANCE.maxBoilerTempC, state.boilerTempC + Math.sign(diff) * Math.min(Math.abs(diff), 1.8 * dtSec)),
    );
  } else {
    state.boilerTempC = Math.max(BALANCE.minBoilerTempC, state.boilerTempC - 1.15 * dtSec);
  }

  return { gustChanged };
}
