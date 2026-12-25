import { BALANCE } from '../content/balance';
import { CUSTOMER_ARCHETYPES } from '../content/customers';
import { RECIPES } from '../content/recipes';
import type {
  ActiveOrder,
  GameState,
  QualityBand,
  QualityEvaluation,
  QualityForecast,
  TempLabel,
} from '../types';
import { isInCozyZone } from './HeatingSystem';

export function getTemperatureLabel(tempC: number): { label: TempLabel; score: number } {
  if (tempC >= 82) return { label: 'Hot', score: 1.0 };
  if (tempC >= 68) return { label: 'Warm', score: 0.75 };
  if (tempC >= 50) return { label: 'Cold', score: 0.45 };
  return { label: 'Cold', score: 0.35 };
}

export function getRequiredStepsExcludingServe(order: ActiveOrder) {
  return order.steps.filter((s) => s.required && s.type !== 'serve');
}

export function computeQualityForecast(order: ActiveOrder | null): QualityForecast | null {
  if (!order) return null;
  const drink = order.drink;
  const required = getRequiredStepsExcludingServe(order);
  const allRequiredDone = required.every((s) => order.completedStepIds.includes(s.id));

  const tempInfo = drink.brewCompleted
    ? getTemperatureLabel(drink.temperatureC)
    : drink.isBrewing
      ? { label: 'Warm' as TempLabel, score: 0.7 }
      : { label: 'Cold' as TempLabel, score: 0.4 };

  let presentation: QualityForecast['presentation'] = 'Basic';
  if (drink.hasSleeve) {
    presentation = 'Deluxe';
  } else if (drink.hasCinnamon || drink.marshmallowCount > 0) {
    presentation = 'Finished';
  }

  return {
    temperatureLabel: tempInfo.label,
    temperatureScore: tempInfo.score,
    recipeMatch: allRequiredDone ? 'Correct' : 'Incomplete',
    presentation,
  };
}

export function evaluateServedDrink(state: GameState, order: ActiveOrder): QualityEvaluation {
  const recipe = RECIPES[order.recipeId];
  const archetype = CUSTOMER_ARCHETYPES[order.archetypeId];
  const drink = order.drink;

  const required = getRequiredStepsExcludingServe(order);
  const completedCount = required.filter((s) => order.completedStepIds.includes(s.id)).length;
  const accuracy = required.length > 0 ? completedCount / required.length : 1;

  const tempInfo = getTemperatureLabel(drink.brewCompleted ? drink.temperatureC : 55);
  const patienceRatio = order.patienceMaxMs > 0 ? order.patienceRemainingMs / order.patienceMaxMs : 0;

  let score = accuracy * 0.65 + tempInfo.score * 0.25 + Math.min(1, patienceRatio * 1.4) * 0.1;
  if (accuracy < 1) {
    score = Math.min(score, 0.55);
  }

  let band: QualityBand = 'Poor';
  if (score >= 0.9) band = 'Excellent';
  else if (score >= 0.75) band = 'Good';
  else if (score >= 0.5) band = 'Okay';

  const basePrice =
    accuracy >= 1
      ? recipe.basePrice
      : Math.max(3, Math.round(recipe.basePrice * (0.4 + 0.4 * accuracy)));

  const qualityBonus = BALANCE.qualityBonusByBand[band];

  let tipBonus = 0;
  const speedBonus = patienceRatio >= 0.55 && accuracy >= 1;
  if (speedBonus) tipBonus += archetype.speedTipBonus;

  if (order.recipeId === 'deluxe-cocoa' && drink.marshmallowCount >= 2 && archetype.sweetTipBonus > 0) {
    tipBonus += archetype.sweetTipBonus;
  }

  const usedSleeve = drink.hasSleeve;
  if (usedSleeve) {
    tipBonus += BALANCE.sleeveBonusCoins;
  }

  const cozyZoneBonus = isInCozyZone(state.streetHeaterPct);
  if (cozyZoneBonus && accuracy >= 1) {
    tipBonus += BALANCE.cozyZoneTipBonus;
  }

  const comfortXp =
    BALANCE.baseXpByBand[band] +
    (usedSleeve ? BALANCE.sleeveBonusXp : 0) +
    (cozyZoneBonus ? 10 : 0);

  return {
    orderId: order.id,
    recipeName: recipe.name,
    band,
    basePrice,
    qualityBonus,
    tipBonus,
    totalPayout: basePrice + qualityBonus + tipBonus,
    comfortXp,
    servedTempC: Math.round(drink.temperatureC),
    temperatureLabel: tempInfo.label,
    usedSleeve,
    cozyZoneBonus,
    speedBonus,
  };
}
