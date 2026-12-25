import { describe, expect, it } from 'vitest';
import { BALANCE, INITIAL_INVENTORY, RESOURCE_META } from '../src/game/content/balance';
import { CUSTOMER_LIST } from '../src/game/content/customers';
import { RECIPE_LIST } from '../src/game/content/recipes';
import { UPGRADES, UPGRADE_LIST } from '../src/game/content/upgrades';
import { WEATHER_BLIZZARD_GUSTS } from '../src/game/content/weather';

describe('content validation', () => {
  it('ensures every recipe step consumption matches declared recipe ingredients', () => {
    for (const recipe of RECIPE_LIST) {
      const declared = new Map<string, number>();
      for (const ing of recipe.ingredients) {
        declared.set(ing.resourceId, (declared.get(ing.resourceId) ?? 0) + ing.amount);
      }

      const consumed = new Map<string, number>();
      for (const step of recipe.steps) {
        if (!step.required) continue;
        for (const c of step.consumes ?? []) {
          consumed.set(c.resourceId, (consumed.get(c.resourceId) ?? 0) + c.amount);
        }
      }

      expect(Object.fromEntries(consumed)).toEqual(Object.fromEntries(declared));
      expect(recipe.basePrice).toBeGreaterThan(0);
      expect(recipe.brewDurationMs).toBeGreaterThan(0);
    }
  });

  it('ensures every upgrade prerequisite exists', () => {
    for (const up of UPGRADE_LIST) {
      expect(up.cost).toBeGreaterThan(0);
      for (const prereq of up.prerequisiteIds) {
        expect(UPGRADES[prereq]).toBeDefined();
      }
    }
  });

  it('ensures customer archetypes reference all vertical slice recipes', () => {
    for (const c of CUSTOMER_LIST) {
      expect(c.basePatienceMs).toBeGreaterThanOrEqual(40_000);
      for (const r of RECIPE_LIST) {
        expect(c.recipeWeights[r.id]).toBeGreaterThan(0);
      }
    }
  });

  it('ensures initial inventory stays within capacity and weather bounds are sane', () => {
    for (const [id, entry] of Object.entries(INITIAL_INVENTORY)) {
      expect(entry.amount).toBeGreaterThanOrEqual(0);
      expect(entry.amount).toBeLessThanOrEqual(entry.capacity);
      expect(RESOURCE_META[id as keyof typeof RESOURCE_META]).toBeDefined();
    }
    expect(BALANCE.startingCoins).toBeGreaterThan(0);
    expect(WEATHER_BLIZZARD_GUSTS.gustDurationMs).toBeGreaterThan(0);
    expect(WEATHER_BLIZZARD_GUSTS.cozyZoneThresholdPct).toBe(60);
  });
});
