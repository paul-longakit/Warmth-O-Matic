import { describe, expect, it } from 'vitest';
import { GameStore } from '../src/game/core/GameStore';
import { SaveRepository, type StorageBackend } from '../src/persistence/SaveRepository';
import { SAVE_KEY } from '../src/persistence/SaveSchema';

function advance(store: GameStore, totalMs: number, stepMs = 50): void {
  let left = totalMs;
  while (left > 0) {
    const dt = Math.min(stepMs, left);
    store.tick(dt);
    left -= dt;
  }
}

class MemoryBackend implements StorageBackend {
  public data = new Map<string, string>();
  public shouldRejectLoad = false;
  public writes = 0;

  async getItem(key: string): Promise<string | null> {
    if (this.shouldRejectLoad) {
      throw new Error('Cloud storage network error');
    }
    return this.data.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.writes += 1;
    this.data.set(key, value);
  }
}

describe('integration: full day loop & write-guarded persistence', () => {
  it('completes a full Day 1 quota and transitions cleanly to Day Summary and Day 2', () => {
    const store = new GameStore(null, () => 0.25);
    store.dispatch({ type: 'START_GAME' });

    let safety = 0;
    while (store.getState().phase === 'playing' && safety < 40) {
      safety += 1;
      // Wait for customer arrival
      advance(store, 2400);
      if (store.getState().needsRestock) {
        store.dispatch({ type: 'RESTOCK_ALL_LOW' });
        advance(store, 1800);
      }
      const order = store.getState().activeOrder;
      if (!order) break;

      // Ensure cup is placed (if auto-feeder didn't)
      if (!order.drink.hasCup) {
        store.dispatch({ type: 'PLACE_CUP' });
      }
      if (order.recipeId === 'spiced-cider') {
        store.dispatch({ type: 'ADD_CIDER_BASE' });
      }
      store.dispatch({ type: 'START_BREW' });
      advance(store, 3000);
      if (order.recipeId === 'deluxe-cocoa') {
        store.dispatch({ type: 'ADD_MARSHMALLOWS' });
        store.dispatch({ type: 'ADD_CINNAMON' });
      } else if (order.recipeId === 'spiced-cider') {
        store.dispatch({ type: 'ADD_CINNAMON' });
      }
      store.dispatch({ type: 'SERVE_ORDER' });
      // Verify patience stopped after serve
      const servedOrder = store.getState().activeOrder;
      expect(servedOrder?.status).toBe('served');
      // Wait for customer departure & reaction
      advance(store, 3200);
      // Keep stock topped up mid-day
      store.dispatch({ type: 'RESTOCK_ALL_LOW' });
    }

    const s = store.getState();
    expect(s.phase).toBe('day-summary');
    expect(s.daySummary).not.toBeNull();
    expect(s.daySummary!.travelersServed).toBe(s.travelersTarget);
    expect(s.daySummary!.totalEarnings).toBeGreaterThan(0);

    // Purchase upgrade & start Day 2
    store.dispatch({ type: 'PURCHASE_UPGRADE', upgradeId: 'fairy-lights' });
    store.dispatch({ type: 'START_NEXT_DAY' });
    expect(store.getState().day).toBe(2);
    expect(store.getState().phase).toBe('playing');
  });

  it('persists and reloads state cleanly when storage succeeds', async () => {
    const backend = new MemoryBackend();
    const repo = new SaveRepository(backend);
    const store = new GameStore();
    repo.bindStateProvider(() => store.getState());

    expect(await repo.load()).toBeNull();
    expect(repo.isWritable()).toBe(true);

    store.dispatch({ type: 'PURCHASE_UPGRADE', upgradeId: 'tall-cup-stack' });
    repo.markDirty();
    repo.flushDirtySave();
    await repo.waitForPendingWrites();

    expect(backend.writes).toBe(1);
    expect(backend.data.has(SAVE_KEY)).toBe(true);

    // Reload into fresh store
    const repo2 = new SaveRepository(backend);
    const loaded = await repo2.load();
    expect(loaded).not.toBeNull();
    expect(loaded!.profile.purchasedUpgradeIds).toContain('tall-cup-stack');
  });

  it('keeps canWrite=false for entire session if cloud load rejects or JSON is corrupt', async () => {
    const backend = new MemoryBackend();
    backend.shouldRejectLoad = true;
    const repo = new SaveRepository(backend);
    const store = new GameStore();
    repo.bindStateProvider(() => store.getState());

    const loaded = await repo.load();
    expect(loaded).toBeNull();
    expect(repo.isWritable()).toBe(false);

    repo.markDirty();
    repo.flushDirtySave(true);
    await repo.waitForPendingWrites();
    expect(backend.writes).toBe(0);

    // Also test corrupt JSON
    const backend2 = new MemoryBackend();
    backend2.data.set(SAVE_KEY, '{corrupt json!!!');
    const repo2 = new SaveRepository(backend2);
    repo2.bindStateProvider(() => store.getState());
    expect(await repo2.load()).toBeNull();
    expect(repo2.isWritable()).toBe(false);
    repo2.markDirty();
    repo2.flushDirtySave(true);
    await repo2.waitForPendingWrites();
    expect(backend2.writes).toBe(0);
  });
});
