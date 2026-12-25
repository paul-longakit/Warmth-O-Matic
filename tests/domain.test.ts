import { describe, expect, it } from 'vitest';
import { createInitialState } from '../src/game/core/GameStore';
import { crankHeater, tickHeating } from '../src/game/domain/HeatingSystem';
import { canConsume, consumeResources, restockResource } from '../src/game/domain/InventorySystem';
import {
  createNextOrder,
  discardCup,
  performStationAction,
  serveActiveOrder,
} from '../src/game/domain/OrderSystem';
import { computeQualityForecast } from '../src/game/domain/QualitySystem';
import { purchaseUpgrade } from '../src/game/domain/ProgressionSystem';

describe('domain systems', () => {
  it('consumes multi-resource ingredients atomically or consumes none', () => {
    const state = createInitialState();
    state.inventory.cocoa.amount = 1;
    state.inventory.milk.amount = 0;

    expect(
      canConsume(state.inventory, [
        { resourceId: 'cocoa', amount: 1 },
        { resourceId: 'milk', amount: 1 },
      ]),
    ).toBe(false);

    const res = consumeResources(state.inventory, [
      { resourceId: 'cocoa', amount: 1 },
      { resourceId: 'milk', amount: 1 },
    ]);
    expect(res.ok).toBe(false);
    // Cocoa MUST remain untouched at 1
    expect(state.inventory.cocoa.amount).toBe(1);
    expect(state.inventory.milk.amount).toBe(0);
  });

  it('clamps restock to capacity and never exceeds coins', () => {
    const state = createInitialState();
    state.inventory.cups.amount = 28;
    state.inventory.cups.capacity = 30;
    const coinsBefore = state.profile.coins;

    const r1 = restockResource(state, 'cups', 10);
    expect(r1.ok).toBe(true);
    expect(r1.added).toBe(2);
    expect(state.inventory.cups.amount).toBe(30);
    expect(state.profile.coins).toBe(coinsBefore - r1.cost);

    const r2 = restockResource(state, 'cups', 10);
    expect(r2.ok).toBe(false);
  });

  it('prevents impossible orders when no recipe has stock', () => {
    const state = createInitialState();
    state.inventory.cups.amount = 0;
    const order = createNextOrder(state, 'cust_1');
    expect(order).toBeNull();
    expect(state.needsRestock).toBe(true);
  });

  it('separates boiler temp, street heater %, and fuel; handles cranking and gusts', () => {
    const state = createInitialState();
    state.streetHeaterPct = 40;
    const startFuel = state.inventory.fuel.amount;

    const crank = crankHeater(state);
    expect(crank.ok).toBe(true);
    expect(state.streetHeaterPct).toBe(62);
    expect(state.inventory.fuel.amount).toBeLessThan(startFuel);

    // Advance into gust phase
    const before = state.streetHeaterPct;
    tickHeating(state, 1000);
    expect(state.streetHeaterPct).toBeLessThan(before);
    expect(state.boilerTempC).toBeGreaterThanOrEqual(80);
  });

  it('rejects out-of-order taps without mutating state and supports Discard Cup', () => {
    const state = createInitialState();
    const order = createNextOrder(state, 'cust_1', () => 0.1)!;
    state.activeOrder = order;
    expect(order.recipeId).toBe('rich-cocoa');

    const bad = performStationAction(state, 'brew-lever');
    expect(bad.ok).toBe(false);
    expect(state.inventory.cocoa.amount).toBe(18);

    const cup = performStationAction(state, 'cup-dispenser');
    expect(cup.ok).toBe(true);
    expect(state.inventory.cups.amount).toBe(13);
    expect(computeQualityForecast(order)?.recipeMatch).toBe('Incomplete');

    expect(discardCup(state)).toBe(true);
    expect(order.drink.hasCup).toBe(false);
    expect(order.completedStepIds).toEqual([]);
  });

  it('prevents duplicate rewards by order ID', () => {
    const state = createInitialState();
    const order = createNextOrder(state, 'cust_1', () => 0.1)!;
    state.activeOrder = order;

    performStationAction(state, 'cup-dispenser');
    performStationAction(state, 'brew-lever');
    order.drink.isBrewing = false;
    order.drink.brewCompleted = true;
    order.drink.temperatureC = 90;
    order.completedStepIds.push('brew-cocoa');

    const first = serveActiveOrder(state);
    expect(first.ok).toBe(true);
    const coinsAfterFirst = state.profile.coins;

    const second = serveActiveOrder(state);
    expect(second.ok).toBe(false);
    expect(state.profile.coins).toBe(coinsAfterFirst);
  });

  it('enforces upgrade prerequisites and increases capacity without granting free stock', () => {
    const state = createInitialState();
    state.profile.coins = 200;

    // Auto Cup Feeder requires Tall Cup Rack
    expect(purchaseUpgrade(state, 'auto-cup-feeder').ok).toBe(false);

    const startCups = state.inventory.cups.amount;
    expect(purchaseUpgrade(state, 'tall-cup-stack').ok).toBe(true);
    expect(state.inventory.cups.capacity).toBe(45);
    expect(state.inventory.cups.amount).toBe(startCups);

    expect(purchaseUpgrade(state, 'auto-cup-feeder').ok).toBe(true);
  });
});
