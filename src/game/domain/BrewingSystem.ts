import { RECIPES } from '../content/recipes';
import type { GameState } from '../types';
import { getBrewSpeedMultiplier } from './HeatingSystem';

export function computeBrewDurationMs(state: GameState): number {
  if (!state.activeOrder) return 2200;
  const recipe = RECIPES[state.activeOrder.recipeId];
  const upgradeSpeed = getBrewSpeedMultiplier(state);
  // Cooler boiler slows brew slightly (floor 0.72x speed)
  const tempFactor = Math.max(0.72, Math.min(1.05, state.boilerTempC / 92));
  return Math.max(900, Math.round(recipe.brewDurationMs / (upgradeSpeed * tempFactor)));
}

export function tickBrewing(state: GameState, deltaMs: number): { completed: boolean; orderId?: string } {
  const order = state.activeOrder;
  if (!order || order.status !== 'active') return { completed: false };
  const drink = order.drink;
  if (!drink.isBrewing) return { completed: false };

  const dur = Math.max(500, drink.brewDurationMs);
  drink.brewProgress = Math.min(1, drink.brewProgress + deltaMs / dur);

  // Warm drink toward current boiler temperature
  const targetTemp = Math.max(70, Math.min(state.boilerTempC, 95));
  drink.temperatureC = drink.temperatureC + (targetTemp - drink.temperatureC) * Math.min(1, (deltaMs / dur) * 2.4);

  if (drink.brewProgress >= 1) {
    drink.isBrewing = false;
    drink.brewCompleted = true;
    drink.temperatureC = Math.round(state.boilerTempC * 10) / 10;
    const brewStep = order.steps.find((s) => s.type === 'brew');
    if (brewStep && !order.completedStepIds.includes(brewStep.id)) {
      order.completedStepIds.push(brewStep.id);
    }
    return { completed: true, orderId: order.id };
  }
  return { completed: false };
}

export function tickDrinkCooling(state: GameState, deltaMs: number): void {
  const order = state.activeOrder;
  if (!order || order.status !== 'active') return;
  const drink = order.drink;
  if (!drink.brewCompleted || drink.isBrewing) return;
  // Gentle cooling (~0.45°C/s) so drinks stay rewarding without panic
  const coolingRate = drink.hasSleeve ? 0.25 : 0.45;
  drink.temperatureC = Math.max(48, drink.temperatureC - coolingRate * (deltaMs / 1000));
}
