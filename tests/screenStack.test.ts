import { describe, expect, it } from 'vitest';
import {
  deriveActiveModal,
  isSimulationPausedByStack,
  popScreen,
  pushScreen,
  replaceTopScreen,
  topScreen,
} from '../src/game/core/ScreenStack';
import { GameStore } from '../src/game/core/GameStore';
import type { DomainEvent, ScreenId } from '../src/game/types';

describe('ScreenStack pure helpers', () => {
  it('pushes screens without mutating input and deduplicates identical top screen', () => {
    const base: ScreenId[] = ['playing'];
    const s1 = pushScreen(base, 'pause');
    expect(s1).toEqual(['playing', 'pause']);
    expect(base).toEqual(['playing']);

    const s2 = pushScreen(s1, 'pause');
    expect(s2).toEqual(['playing', 'pause']);

    const s3 = pushScreen(s1, 'settings');
    expect(s3).toEqual(['playing', 'pause', 'settings']);
    expect(topScreen(s3)).toBe('settings');
  });

  it('pops top screen and never pops the root screen', () => {
    expect(popScreen(['playing', 'pause', 'settings'])).toEqual(['playing', 'pause']);
    expect(popScreen(['playing', 'pause'])).toEqual(['playing']);
    expect(popScreen(['playing'])).toEqual(['playing']);
    expect(popScreen(['title'])).toEqual(['title']);
    expect(popScreen([])).toEqual(['title']);
    expect(topScreen([])).toBe('title');
  });

  it('replaces top screen and handles empty stack', () => {
    expect(replaceTopScreen(['title'], 'morning-briefing')).toEqual(['morning-briefing']);
    expect(replaceTopScreen(['playing', 'restock'], 'upgrades')).toEqual(['playing', 'upgrades']);
    expect(replaceTopScreen([], 'morning-briefing')).toEqual(['morning-briefing']);
  });

  it('isolates pausing screens from non-pausing gameplay/workstation overlays', () => {
    const pausing: ScreenId[] = [
      'title',
      'morning-briefing',
      'pause',
      'settings',
      'credits',
      'confirm-quit',
      'day-summary',
    ];
    for (const screen of pausing) {
      expect(isSimulationPausedByStack(['playing', screen])).toBe(true);
    }

    const nonPausing: ScreenId[] = ['playing', 'restock', 'upgrades', 'recipes'];
    for (const screen of nonPausing) {
      expect(isSimulationPausedByStack(['playing', screen])).toBe(false);
    }
  });

  it('derives activeModal accurately from the top of the screen stack', () => {
    expect(deriveActiveModal(['playing'])).toBe('none');
    expect(deriveActiveModal(['playing', 'pause'])).toBe('none');
    expect(deriveActiveModal(['playing', 'credits'])).toBe('none');
    expect(deriveActiveModal(['playing', 'restock'])).toBe('restock');
    expect(deriveActiveModal(['playing', 'upgrades'])).toBe('upgrades');
    expect(deriveActiveModal(['playing', 'recipes'])).toBe('recipes');
    expect(deriveActiveModal(['playing', 'pause', 'settings'])).toBe('settings');
    expect(deriveActiveModal(['title', 'settings'])).toBe('settings');
  });
});

describe('GameStore screen stack lifecycle', () => {
  it('handles Title -> Morning Briefing -> BEGIN_SHIFT -> Pause -> Settings -> Resume -> QUIT_TO_TITLE', () => {
    const store = new GameStore(null, () => 0.25);
    const events: DomainEvent[] = [];
    store.subscribeEvents((e) => events.push(e));

    expect(store.getState().screenStack).toEqual(['title']);
    expect(store.getState().phase).toBe('title');

    // Open morning briefing from title
    store.dispatch({ type: 'REPLACE_SCREEN', screen: 'morning-briefing' });
    expect(store.getState().screenStack).toEqual(['morning-briefing']);
    expect(store.getState().isPaused).toBe(true);

    // Begin shift
    store.dispatch({ type: 'BEGIN_SHIFT' });
    expect(store.getState().phase).toBe('playing');
    expect(store.getState().isPaused).toBe(false);
    expect(store.getState().screenStack).toEqual(['playing']);
    expect(events.some((e) => e.type === 'day:started')).toBe(true);

    // Advance simulation so elapsed time > 0
    store.tick(500);
    const elapsedBeforePause = store.getState().dayElapsedMs;
    expect(elapsedBeforePause).toBeGreaterThan(0);

    // Push pause -> settings -> credits, verify simulation stays frozen
    store.dispatch({ type: 'PUSH_SCREEN', screen: 'pause' });
    expect(store.getState().phase).toBe('paused');
    expect(store.getState().isPaused).toBe(true);
    expect(store.getState().screenStack).toEqual(['playing', 'pause']);

    store.dispatch({ type: 'PUSH_SCREEN', screen: 'settings' });
    expect(store.getState().screenStack).toEqual(['playing', 'pause', 'settings']);
    expect(store.getState().activeModal).toBe('settings');

    // Tick while paused must NOT advance dayElapsedMs
    store.tick(500);
    store.tick(500);
    expect(store.getState().dayElapsedMs).toBe(elapsedBeforePause);

    // Pop settings -> still paused on pause menu
    store.dispatch({ type: 'POP_SCREEN' });
    expect(store.getState().screenStack).toEqual(['playing', 'pause']);
    expect(store.getState().activeModal).toBe('none');
    expect(store.getState().isPaused).toBe(true);

    // Pop pause -> back to playing, simulation resumes
    store.dispatch({ type: 'POP_SCREEN' });
    expect(store.getState().screenStack).toEqual(['playing']);
    expect(store.getState().phase).toBe('playing');
    expect(store.getState().isPaused).toBe(false);

    store.tick(200);
    expect(store.getState().dayElapsedMs).toBeGreaterThan(elapsedBeforePause);

    // Never pops root screen
    store.dispatch({ type: 'POP_SCREEN' });
    expect(store.getState().screenStack).toEqual(['playing']);

    // Mutate coins/settings, then QUIT_TO_TITLE -> profile & settings survive cleanly
    store.dispatch({ type: 'UPDATE_SETTINGS', partial: { musicVolume: 0.25, shakeStrength: 0.4 } });
    store.dispatch({ type: 'PURCHASE_UPGRADE', upgradeId: 'tall-cup-stack' });
    const coinsAfterPurchase = store.getState().profile.coins;

    store.dispatch({ type: 'PUSH_SCREEN', screen: 'pause' });
    store.dispatch({ type: 'PUSH_SCREEN', screen: 'confirm-quit' });
    store.dispatch({ type: 'QUIT_TO_TITLE' });

    const afterQuit = store.getState();
    expect(afterQuit.phase).toBe('title');
    expect(afterQuit.screenStack).toEqual(['title']);
    expect(afterQuit.isPaused).toBe(false);
    expect(afterQuit.activeOrder).toBeNull();
    expect(afterQuit.activeCustomer).toBeNull();
    expect(afterQuit.profile.coins).toBe(coinsAfterPurchase);
    expect(afterQuit.profile.purchasedUpgradeIds).toContain('tall-cup-stack');
    expect(afterQuit.settings.musicVolume).toBe(0.25);
    expect(afterQuit.settings.shakeStrength).toBe(0.4);
  });

  it('opens morning-briefing on START_NEXT_DAY when showBriefing is true', () => {
    const store = new GameStore();
    store.dispatch({ type: 'START_NEXT_DAY', showBriefing: true });
    expect(store.getState().day).toBe(2);
    expect(store.getState().screenStack).toEqual(['morning-briefing']);
    expect(store.getState().isPaused).toBe(true);

    store.dispatch({ type: 'BEGIN_SHIFT' });
    expect(store.getState().phase).toBe('playing');
    expect(store.getState().isPaused).toBe(false);
    expect(store.getState().screenStack).toEqual(['playing']);
  });

  it('opens Recipes modal on INTERACT_STATION recipe-board and Upgrades on coin-jar while playing', () => {
    const store = new GameStore();
    // Ignored while on title screen
    store.dispatch({ type: 'INTERACT_STATION', stationId: 'recipe-board' });
    expect(store.getState().screenStack).toEqual(['title']);

    store.dispatch({ type: 'BEGIN_SHIFT' });
    store.dispatch({ type: 'INTERACT_STATION', stationId: 'recipe-board' });
    expect(store.getState().screenStack).toEqual(['playing', 'recipes']);
    expect(store.getState().activeModal).toBe('recipes');
    expect(store.getState().isPaused).toBe(false);

    store.dispatch({ type: 'POP_SCREEN' });
    expect(store.getState().screenStack).toEqual(['playing']);

    store.dispatch({ type: 'INTERACT_STATION', stationId: 'coin-jar' });
    expect(store.getState().screenStack).toEqual(['playing', 'upgrades']);
    expect(store.getState().activeModal).toBe('upgrades');
  });

  it('gates steady tick notifications via quantized UI snapshot keys (zero redundant React updates)', () => {
    const store = new GameStore(null, () => 0.25);
    // Keep next customer far enough away so we observe steady idle ticks
    store.getState().nextCustomerDelayMs = 60_000;
    store.dispatch({ type: 'BEGIN_SHIFT' });
    store.getState().nextCustomerDelayMs = 60_000;

    let notifyCount = 0;
    const unsub = store.subscribe(() => {
      notifyCount += 1;
    });

    // Run 12 steady 16ms ticks (~192ms): crosses the 100ms throttle window,
    // yet quantized HUD values stay unchanged so React receives 0 notifications and identical snapshot ref.
    const snapBefore = store.getSnapshot();
    for (let i = 0; i < 12; i++) {
      store.tick(16);
    }
    expect(notifyCount).toBe(0);
    expect(store.getSnapshot()).toBe(snapBefore);

    // Advance ~1s more so streetHeaterPct crosses an integer boundary -> notifies sparingly
    for (let i = 0; i < 60; i++) {
      store.tick(16);
    }
    expect(notifyCount).toBeGreaterThanOrEqual(1);
    expect(notifyCount).toBeLessThan(6);
    unsub();
  });
});
