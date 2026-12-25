import { BALANCE } from '../content/balance';
import { UPGRADES } from '../content/upgrades';
import type { GameState, UpgradeId } from '../types';

export function canPurchaseUpgrade(state: GameState, upgradeId: UpgradeId): { ok: boolean; reason?: string } {
  const def = UPGRADES[upgradeId];
  if (!def) return { ok: false, reason: 'Unknown upgrade.' };
  if (state.profile.purchasedUpgradeIds.includes(upgradeId)) {
    return { ok: false, reason: 'Already owned.' };
  }
  for (const prereq of def.prerequisiteIds) {
    if (!state.profile.purchasedUpgradeIds.includes(prereq)) {
      return { ok: false, reason: `Requires ${UPGRADES[prereq].name}.` };
    }
  }
  if (state.profile.coins < def.cost) {
    return { ok: false, reason: `Need ${def.cost} coins.` };
  }
  return { ok: true };
}

export function purchaseUpgrade(state: GameState, upgradeId: UpgradeId): { ok: boolean; reason?: string } {
  const check = canPurchaseUpgrade(state, upgradeId);
  if (!check.ok) return check;

  const def = UPGRADES[upgradeId];
  state.profile.coins -= def.cost;
  state.profile.purchasedUpgradeIds.push(upgradeId);

  // Storage upgrades increase capacity (not free stock per GDD §11)
  if (upgradeId === 'tall-cup-stack') {
    state.inventory.cups.capacity += 15;
  } else if (upgradeId === 'pantry-jars') {
    state.inventory.cocoa.capacity += 15;
    state.inventory.milk.capacity += 15;
    state.inventory.cider.capacity += 15;
    state.inventory.marshmallows.capacity += 15;
    state.inventory.cinnamon.capacity += 15;
  } else if (upgradeId === 'knit-sleeve-basket' && state.activeOrder?.recipeId === 'deluxe-cocoa') {
    // Dynamically surface optional Knit Sleeve step if an active Deluxe Cocoa order is in progress
    const hasStep = state.activeOrder.steps.some((s) => s.type === 'add-sleeve');
    if (!hasStep) {
      const serveIdx = state.activeOrder.steps.findIndex((s) => s.type === 'serve');
      const sleeveStep = {
        id: 'add-sleeve',
        type: 'add-sleeve' as const,
        label: 'Knit Sleeve (Bonus)',
        required: false,
        requiresUpgradeId: 'knit-sleeve-basket' as const,
        stationId: 'sleeve-basket' as const,
        hotkey: 'S',
      };
      if (serveIdx >= 0) {
        state.activeOrder.steps.splice(serveIdx, 0, sleeveStep);
      } else {
        state.activeOrder.steps.push(sleeveStep);
      }
    }
  }

  return { ok: true };
}

export function awardComfortXp(state: GameState, amount: number): { leveledUp: boolean } {
  if (amount <= 0) return { leveledUp: false };
  state.profile.comfortXp += amount;
  const newLevel = Math.floor(state.profile.comfortXp / BALANCE.xpPerLevel) + 1;
  const leveledUp = newLevel > state.profile.level;
  state.profile.level = Math.max(state.profile.level, newLevel);
  return { leveledUp };
}
