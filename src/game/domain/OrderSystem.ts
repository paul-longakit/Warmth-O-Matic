import { CUSTOMER_ARCHETYPES, CUSTOMER_LIST } from '../content/customers';
import { RECIPES, RECIPE_LIST } from '../content/recipes';
import type {
  ActiveOrder,
  CustomerArchetypeId,
  GameState,
  PatienceLabel,
  RecipeId,
  RecipeStepDefinition,
  StationId,
} from '../types';
import { computeBrewDurationMs } from './BrewingSystem';
import { getPatienceMultiplier, hasAutoCupFeeder, hasSleeveBasket } from './HeatingSystem';
import { canConsume, consumeResources } from './InventorySystem';
import { evaluateServedDrink } from './QualitySystem';

export function getPatienceLabel(patienceRatio: number): PatienceLabel {
  if (patienceRatio >= 0.65) return 'Patient';
  if (patienceRatio >= 0.35) return 'Waiting';
  if (patienceRatio >= 0.16) return 'Getting Cold';
  return 'Impatient';
}

export function canFulfillRecipe(state: GameState, recipeId: RecipeId): boolean {
  const recipe = RECIPES[recipeId];
  return canConsume(state.inventory, recipe.ingredients);
}

export function getFulfillableRecipes(state: GameState): RecipeId[] {
  return state.profile.unlockedRecipeIds.filter(
    (id) => RECIPES[id] && canFulfillRecipe(state, id),
  );
}

export function getActiveStepsForOrder(state: GameState, recipeId: RecipeId): RecipeStepDefinition[] {
  const recipe = RECIPES[recipeId];
  return recipe.steps.filter((s) => {
    if (!s.requiresUpgradeId) return true;
    return state.profile.purchasedUpgradeIds.includes(s.requiresUpgradeId);
  });
}

export function getNextStep(order: ActiveOrder | null): RecipeStepDefinition | null {
  if (!order || order.status === 'served' || order.status === 'expired') return null;
  const nextRequired = order.steps.find(
    (s) => s.required && !order.completedStepIds.includes(s.id),
  );
  // Offer optional sleeve right before Serve if unlocked and not yet added
  if (nextRequired?.type === 'serve') {
    const optionalSleeve = order.steps.find(
      (s) => !s.required && !order.completedStepIds.includes(s.id),
    );
    if (optionalSleeve) return nextRequired; // Serve is required; sleeve stays highlighted subtly in HUD
  }
  return nextRequired ?? null;
}

export function pickRandom<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

export function createNextOrder(
  state: GameState,
  customerId: string,
  rng: () => number = Math.random,
): ActiveOrder | null {
  const fulfillable = getFulfillableRecipes(state);
  if (fulfillable.length === 0) {
    state.needsRestock = true;
    return null;
  }
  state.needsRestock = false;

  // Pick archetype (Day 1 order #1 always Regular Commuter for welcoming onboarding)
  let archetypeId: CustomerArchetypeId;
  let recipeId: RecipeId;
  if (state.day === 1 && state.orderCounter === 0 && fulfillable.includes('rich-cocoa')) {
    archetypeId = 'regular-commuter';
    recipeId = 'rich-cocoa';
  } else {
    const arch = pickRandom(CUSTOMER_LIST, rng);
    archetypeId = arch.id;
    const weighted: Array<{ id: RecipeId; w: number }> = fulfillable.map((id) => ({
      id,
      w: arch.recipeWeights[id] ?? 10,
    }));
    const totalW = weighted.reduce((acc, item) => acc + item.w, 0);
    let roll = rng() * totalW;
    recipeId = weighted[0].id;
    for (const item of weighted) {
      roll -= item.w;
      if (roll <= 0) {
        recipeId = item.id;
        break;
      }
    }
  }

  state.orderCounter += 1;
  const orderId = `d${state.day}_o${state.orderCounter}`;
  const archetype = CUSTOMER_ARCHETYPES[archetypeId];
  const greeting = pickRandom(archetype.greetingLines[recipeId], rng);
  const steps = getActiveStepsForOrder(state, recipeId);
  const patienceMaxMs = Math.round(archetype.basePatienceMs * getPatienceMultiplier(state));

  const order: ActiveOrder = {
    id: orderId,
    customerId,
    archetypeId,
    recipeId,
    greeting,
    steps,
    completedStepIds: [],
    startedAtMs: state.clockMs,
    elapsedMs: 0,
    patienceMaxMs,
    patienceRemainingMs: patienceMaxMs,
    status: 'active',
    drink: {
      hasCup: false,
      baseAdded: false,
      baseType: null,
      isBrewing: false,
      brewProgress: 0,
      brewDurationMs: RECIPES[recipeId].brewDurationMs,
      brewCompleted: false,
      temperatureC: 24,
      marshmallowCount: 0,
      hasCinnamon: false,
      hasSleeve: false,
    },
  };

  // Auto Cup Feeder upgrade automatically places a cup if stock allows
  if (hasAutoCupFeeder(state) && canConsume(state.inventory, [{ resourceId: 'cups', amount: 1 }])) {
    const cupStep = order.steps.find((s) => s.type === 'place-cup');
    if (cupStep) {
      consumeResources(state.inventory, cupStep.consumes);
      order.completedStepIds.push(cupStep.id);
      order.drink.hasCup = true;
    }
  }

  return order;
}

export interface StepActionResult {
  ok: boolean;
  reason?: string;
  stepId?: string;
  brewStarted?: boolean;
  lowStock: string[];
}

export function performStationAction(state: GameState, stationId: StationId): StepActionResult {
  const order = state.activeOrder;
  if (!order || order.status === 'served' || order.status === 'expired') {
    return { ok: false, reason: 'Wait for the next traveler to arrive.', lowStock: [] };
  }
  if (order.drink.isBrewing) {
    return { ok: false, reason: 'Brewing in progress—just a moment!', lowStock: [] };
  }

  // Handle serve tray separately
  if (stationId === 'serve-tray') {
    return { ok: false, reason: 'Use Serve action', lowStock: [] };
  }

  // Optional knit sleeve step
  if (stationId === 'sleeve-basket') {
    if (!hasSleeveBasket(state)) {
      return { ok: false, reason: 'Unlock Knit Sleeve Basket in Upgrades!', lowStock: [] };
    }
    if (!order.drink.hasCup) {
      return { ok: false, reason: 'Place a paper cup first!', lowStock: [] };
    }
    if (order.drink.hasSleeve) {
      return { ok: false, reason: 'Knit sleeve already added!', lowStock: [] };
    }
    const sleeveStep = order.steps.find((s) => s.type === 'add-sleeve');
    if (sleeveStep) {
      order.drink.hasSleeve = true;
      if (!order.completedStepIds.includes(sleeveStep.id)) {
        order.completedStepIds.push(sleeveStep.id);
      }
      return { ok: true, stepId: sleeveStep.id, lowStock: [] };
    }
    return { ok: false, reason: 'This order does not use a knit sleeve.', lowStock: [] };
  }

  const matchingStep = order.steps.find((s) => s.stationId === stationId && s.type !== 'serve');
  if (!matchingStep) {
    const next = getNextStep(order);
    return {
      ok: false,
      reason: next ? `Next step: ${next.label}` : 'That ingredient is not needed for this drink.',
      lowStock: [],
    };
  }
  if (order.completedStepIds.includes(matchingStep.id)) {
    return { ok: false, reason: `${matchingStep.label} is already done!`, lowStock: [] };
  }

  // Enforce forgiving natural order: cup -> base (if cider) -> brew -> toppings/finish -> serve
  if (matchingStep.type !== 'place-cup' && !order.drink.hasCup) {
    return { ok: false, reason: 'Place a paper cup first!', lowStock: [] };
  }
  if (matchingStep.type === 'brew' && order.recipeId === 'spiced-cider' && !order.drink.baseAdded) {
    return { ok: false, reason: 'Pour Spiced Apple Cider base first!', lowStock: [] };
  }
  if (
    (matchingStep.type === 'add-topping' || matchingStep.type === 'add-finish') &&
    !order.drink.brewCompleted
  ) {
    return { ok: false, reason: 'Brew the drink hot first!', lowStock: [] };
  }

  // Atomic consumption check
  const consumed = consumeResources(state.inventory, matchingStep.consumes);
  if (!consumed.ok) {
    return { ok: false, reason: 'Out of stock! Open Restock to refill.', lowStock: [] };
  }

  // Apply drink mutation
  switch (matchingStep.type) {
    case 'place-cup':
      order.drink.hasCup = true;
      order.completedStepIds.push(matchingStep.id);
      break;
    case 'add-ingredient':
      order.drink.baseAdded = true;
      order.drink.baseType = 'cider';
      order.completedStepIds.push(matchingStep.id);
      break;
    case 'brew':
      order.drink.baseAdded = true;
      order.drink.baseType = order.recipeId === 'spiced-cider' ? 'cider' : 'cocoa';
      order.drink.isBrewing = true;
      order.drink.brewProgress = 0;
      order.drink.brewDurationMs = computeBrewDurationMs(state);
      return { ok: true, stepId: matchingStep.id, brewStarted: true, lowStock: consumed.lowStock };
    case 'add-topping':
      order.drink.marshmallowCount = 2;
      order.completedStepIds.push(matchingStep.id);
      break;
    case 'add-finish':
      order.drink.hasCinnamon = true;
      order.completedStepIds.push(matchingStep.id);
      break;
    default:
      break;
  }

  if (state.activeCustomer && state.activeCustomer.state === 'waiting') {
    state.activeCustomer.state = 'preparing';
  }
  updateOrderReadyStatus(order);
  return { ok: true, stepId: matchingStep.id, lowStock: consumed.lowStock };
}

export function updateOrderReadyStatus(order: ActiveOrder): void {
  const requiredBeforeServe = order.steps.filter((s) => s.required && s.type !== 'serve');
  const done = requiredBeforeServe.every((s) => order.completedStepIds.includes(s.id));
  if (done && order.status === 'active') {
    order.status = 'ready';
  }
}

export function discardCup(state: GameState): boolean {
  const order = state.activeOrder;
  if (!order || order.status === 'served' || order.status === 'expired') return false;
  if (!order.drink.hasCup) return false;
  order.completedStepIds = [];
  order.status = 'active';
  order.drink = {
    hasCup: false,
    baseAdded: false,
    baseType: null,
    isBrewing: false,
    brewProgress: 0,
    brewDurationMs: RECIPES[order.recipeId].brewDurationMs,
    brewCompleted: false,
    temperatureC: 24,
    marshmallowCount: 0,
    hasCinnamon: false,
    hasSleeve: false,
  };
  return true;
}

export function serveActiveOrder(state: GameState) {
  const order = state.activeOrder;
  if (!order) return { ok: false as const, reason: 'No active traveler.' };
  if (order.status === 'served' || state.servedOrderIds.includes(order.id)) {
    return { ok: false as const, reason: 'Order already served.' };
  }
  if (order.status === 'expired') {
    return { ok: false as const, reason: 'Traveler already departed.' };
  }
  if (!order.drink.hasCup || !order.drink.brewCompleted) {
    return { ok: false as const, reason: 'Finish brewing the drink before serving!' };
  }

  const requiredBeforeServe = order.steps.filter((s) => s.required && s.type !== 'serve');
  const missing = requiredBeforeServe.find((s) => !order.completedStepIds.includes(s.id));
  if (missing) {
    return { ok: false as const, reason: `Complete "${missing.label}" before serving!` };
  }

  const evaluation = evaluateServedDrink(state, order);
  order.status = 'served';
  const serveStep = order.steps.find((s) => s.type === 'serve');
  if (serveStep && !order.completedStepIds.includes(serveStep.id)) {
    order.completedStepIds.push(serveStep.id);
  }
  state.servedOrderIds.push(order.id);
  state.lastEvaluation = evaluation;

  // Apply payout & stats exactly once
  state.profile.coins += evaluation.totalPayout;
  state.profile.lifetimeTravelersServed += 1;
  state.profile.lifetimeDrinksServed += 1;
  state.travelersServedToday += 1;

  state.dayStats.drinksEarnings += evaluation.basePrice + evaluation.qualityBonus;
  state.dayStats.tipsEarnings += evaluation.tipBonus;
  state.dayStats.comfortXpGained += evaluation.comfortXp;
  if (evaluation.band === 'Excellent') state.dayStats.excellentCount += 1;
  else if (evaluation.band === 'Good') state.dayStats.goodCount += 1;
  else if (evaluation.band === 'Okay') state.dayStats.okayCount += 1;
  else state.dayStats.poorCount += 1;

  return { ok: true as const, evaluation };
}

export function getRecipeSummaryList() {
  return RECIPE_LIST;
}
