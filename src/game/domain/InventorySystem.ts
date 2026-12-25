import { BALANCE, RESOURCE_META, RESOURCE_ORDER } from '../content/balance';
import type { GameState, InventoryEntry, ResourceAmount, ResourceId } from '../types';

export function getUpgradeCapacityBonus(state: GameState, resourceId: ResourceId): number {
  let bonus = 0;
  if (resourceId === 'cups' && state.profile.purchasedUpgradeIds.includes('tall-cup-stack')) {
    bonus += 15;
  }
  if (
    resourceId !== 'cups' &&
    resourceId !== 'fuel' &&
    state.profile.purchasedUpgradeIds.includes('pantry-jars')
  ) {
    bonus += 15;
  }
  return bonus;
}

export function canConsume(
  inventory: Record<ResourceId, InventoryEntry>,
  requirements: ResourceAmount[] | undefined,
): boolean {
  if (!requirements || requirements.length === 0) return true;
  const needed = new Map<ResourceId, number>();
  for (const req of requirements) {
    needed.set(req.resourceId, (needed.get(req.resourceId) ?? 0) + req.amount);
  }
  for (const [id, amt] of needed.entries()) {
    const entry = inventory[id];
    if (!entry || entry.amount < amt) return false;
  }
  return true;
}

/**
 * Atomically consumes all required resources, or consumes none and returns false.
 */
export function consumeResources(
  inventory: Record<ResourceId, InventoryEntry>,
  requirements: ResourceAmount[] | undefined,
): { ok: boolean; lowStock: ResourceId[] } {
  if (!canConsume(inventory, requirements)) {
    return { ok: false, lowStock: [] };
  }
  if (!requirements || requirements.length === 0) {
    return { ok: true, lowStock: [] };
  }
  const lowStock: ResourceId[] = [];
  for (const req of requirements) {
    const entry = inventory[req.resourceId];
    entry.amount = Math.max(0, entry.amount - req.amount);
    if (entry.amount <= entry.capacity * BALANCE.lowStockThresholdRatio) {
      lowStock.push(req.resourceId);
    }
  }
  return { ok: true, lowStock };
}

export function getRestockQuote(
  inventory: Record<ResourceId, InventoryEntry>,
  resourceId: ResourceId,
  requestedAmount?: number,
): { added: number; cost: number; isFull: boolean } {
  const entry = inventory[resourceId];
  const meta = RESOURCE_META[resourceId];
  const room = Math.max(0, Math.floor(entry.capacity - entry.amount));
  if (room <= 0) {
    return { added: 0, cost: 0, isFull: true };
  }
  const added = Math.min(room, requestedAmount ?? meta.restockBundle);
  const cost = Math.max(1, Math.round(added * meta.unitCost));
  return { added, cost, isFull: false };
}

export function restockResource(
  state: GameState,
  resourceId: ResourceId,
  requestedAmount?: number,
): { ok: boolean; added: number; cost: number; reason?: string } {
  const quote = getRestockQuote(state.inventory, resourceId, requestedAmount);
  if (quote.isFull || quote.added <= 0) {
    return { ok: false, added: 0, cost: 0, reason: `${RESOURCE_META[resourceId].label} is already full.` };
  }
  if (state.profile.coins < quote.cost) {
    return { ok: false, added: 0, cost: quote.cost, reason: 'Not enough coins to restock.' };
  }
  state.profile.coins -= quote.cost;
  state.inventory[resourceId].amount = Math.min(
    state.inventory[resourceId].capacity,
    state.inventory[resourceId].amount + quote.added,
  );
  state.dayStats.restockSpent += quote.cost;
  return { ok: true, added: quote.added, cost: quote.cost };
}

export function isLowStock(entry: InventoryEntry): boolean {
  return entry.amount <= entry.capacity * BALANCE.lowStockThresholdRatio;
}

export function getLowStockResources(inventory: Record<ResourceId, InventoryEntry>): ResourceId[] {
  return RESOURCE_ORDER.filter((id) => isLowStock(inventory[id]));
}
