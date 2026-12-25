import { BALANCE, INITIAL_INVENTORY } from '../content/balance';
import { CUSTOMER_ARCHETYPES } from '../content/customers';
import { RECIPES } from '../content/recipes';
import { WEATHER_BLIZZARD_GUSTS } from '../content/weather';
import { tickBrewing, tickDrinkCooling } from '../domain/BrewingSystem';
import { beginNextDay, buildDaySummary, computeTravelerTarget } from '../domain/DaySystem';
import { crankHeater, tickHeating } from '../domain/HeatingSystem';
import {
  getLowStockResources,
  restockResource,
} from '../domain/InventorySystem';
import {
  createNextOrder,
  discardCup,
  getFulfillableRecipes,
  performStationAction,
  pickRandom,
  serveActiveOrder,
} from '../domain/OrderSystem';
import { awardComfortXp, purchaseUpgrade } from '../domain/ProgressionSystem';
import {
  deriveActiveModal,
  isSimulationPausedByStack,
  popScreen,
  pushScreen,
  replaceTopScreen,
  topScreen,
} from './ScreenStack';
import type {
  DomainEvent,
  GameCommand,
  GameState,
  PlayerSettings,
  PersistentProfile,
  ResourceId,
} from '../types';

export interface HydratedSaveData {
  profile: PersistentProfile;
  currentDay: number;
  bestDay: number;
  settings: PlayerSettings;
}

export function createInitialProfile(): PersistentProfile {
  return {
    coins: BALANCE.startingCoins,
    comfortXp: 0,
    level: 1,
    unlockedRecipeIds: ['rich-cocoa', 'deluxe-cocoa', 'spiced-cider'],
    purchasedUpgradeIds: [],
    lifetimeTravelersServed: 0,
    lifetimeDrinksServed: 0,
    bestDayEarnings: 0,
  };
}

export function createDefaultSettings(): PlayerSettings {
  return {
    musicVolume: 0.45,
    sfxVolume: 0.7,
    ambienceVolume: 0.55,
    uiVolume: 0.7,
    muted: false,
    uiScale: 1,
    reducedMotion: false,
    shakeStrength: 0.75,
    reduceFlashing: false,
  };
}

export function createInitialState(hydrated?: HydratedSaveData | null): GameState {
  const profile = hydrated ? { ...hydrated.profile } : createInitialProfile();
  const settings = hydrated ? { ...hydrated.settings } : createDefaultSettings();
  const day = hydrated ? Math.max(1, hydrated.currentDay) : 1;
  const bestDay = hydrated ? Math.max(day, hydrated.bestDay) : day;

  const inventory: GameState['inventory'] = {
    cups: { ...INITIAL_INVENTORY.cups },
    cocoa: { ...INITIAL_INVENTORY.cocoa },
    milk: { ...INITIAL_INVENTORY.milk },
    cider: { ...INITIAL_INVENTORY.cider },
    marshmallows: { ...INITIAL_INVENTORY.marshmallows },
    cinnamon: { ...INITIAL_INVENTORY.cinnamon },
    fuel: { ...INITIAL_INVENTORY.fuel },
  };

  if (profile.purchasedUpgradeIds.includes('tall-cup-stack')) {
    inventory.cups.capacity += 15;
    inventory.cups.amount = Math.min(inventory.cups.capacity, inventory.cups.amount + 5);
  }
  if (profile.purchasedUpgradeIds.includes('pantry-jars')) {
    for (const id of ['cocoa', 'milk', 'cider', 'marshmallows', 'cinnamon'] as ResourceId[]) {
      inventory[id].capacity += 15;
    }
  }

  return {
    phase: 'title',
    clockMs: 0,
    dayElapsedMs: 0,
    day,
    bestDay,
    travelersTarget: computeTravelerTarget(day),
    travelersServedToday: 0,
    travelersExpiredToday: 0,
    nextCustomerDelayMs: 650,
    orderCounter: 0,
    needsRestock: false,
    profile,
    settings,
    inventory,
    boilerTempC: BALANCE.initialBoilerTempC,
    streetHeaterPct: BALANCE.initialStreetHeaterPct,
    outdoorTempC: WEATHER_BLIZZARD_GUSTS.outdoorTempC,
    isGustActive: false,
    gustTimerMs: 0,
    weatherId: 'blizzard-gusts',
    activeCustomer: null,
    activeOrder: null,
    lastEvaluation: null,
    servedOrderIds: [],
    dayStats: {
      drinksEarnings: 0,
      tipsEarnings: 0,
      restockSpent: 0,
      comfortXpGained: 0,
      excellentCount: 0,
      goodCount: 0,
      okayCount: 0,
      poorCount: 0,
    },
    daySummary: null,
    notice: null,
    activeModal: 'none',
    screenStack: ['title'],
    eventSeq: 0,
    isPaused: false,
    isMobile: false,
  };
}

type StateListener = () => void;
type EventListener = (event: DomainEvent) => void;

export class GameStore {
  private state: GameState;
  private stateListeners = new Set<StateListener>();
  private eventListeners = new Set<EventListener>();
  private noticeCounter = 0;
  private rng: () => number;
  private uiSnapshotVersion = 0;
  private snapshotCache: { version: number; state: GameState } | null = null;
  private lastUiNotifyClockMs = -999;
  private lastUiQuantizedKey = '';

  constructor(hydrated?: HydratedSaveData | null, rng: () => number = Math.random) {
    this.state = createInitialState(hydrated);
    this.rng = rng;
  }

  public getState(): GameState {
    return this.state;
  }

  /**
   * Returns a shallow-cloned snapshot when notified, safe for React useSyncExternalStore.
   */
  public getSnapshot = (): GameState => {
    if (!this.snapshotCache || this.snapshotCache.version !== this.uiSnapshotVersion) {
      this.snapshotCache = {
        version: this.uiSnapshotVersion,
        state: {
          ...this.state,
          profile: { ...this.state.profile },
          settings: { ...this.state.settings },
          inventory: {
            cups: { ...this.state.inventory.cups },
            cocoa: { ...this.state.inventory.cocoa },
            milk: { ...this.state.inventory.milk },
            cider: { ...this.state.inventory.cider },
            marshmallows: { ...this.state.inventory.marshmallows },
            cinnamon: { ...this.state.inventory.cinnamon },
            fuel: { ...this.state.inventory.fuel },
          },
          activeCustomer: this.state.activeCustomer ? { ...this.state.activeCustomer } : null,
          activeOrder: this.state.activeOrder
            ? {
                ...this.state.activeOrder,
                completedStepIds: [...this.state.activeOrder.completedStepIds],
                drink: { ...this.state.activeOrder.drink },
              }
            : null,
          daySummary: this.state.daySummary ? { ...this.state.daySummary } : null,
          notice: this.state.notice ? { ...this.state.notice } : null,
          screenStack: [...this.state.screenStack],
        },
      };
    }
    return this.snapshotCache.state;
  };

  public subscribe = (listener: StateListener): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  public subscribeEvents = (listener: EventListener): (() => void) => {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  };

  public hydrate(data: HydratedSaveData): void {
    const keepMobile = this.state.isMobile;
    const keepPhase = this.state.phase;
    this.state = createInitialState(data);
    this.state.isMobile = keepMobile;
    this.state.phase = keepPhase;
    this.notify(true);
  }

  private emit(event: DomainEvent): void {
    this.state.eventSeq += 1;
    for (const listener of this.eventListeners) {
      listener(event);
    }
  }

  private computeUiQuantizedKey(): string {
    const s = this.state;
    const o = s.activeOrder;
    const brewStep = o ? Math.floor(o.drink.brewProgress * 20) : -1;
    const patStep = o ? Math.floor(o.patienceRemainingMs / 500) : -1;
    const tempStep = o ? Math.round(o.drink.temperatureC) : -1;
    const clockMin = Math.floor(s.dayElapsedMs / 60000);
    return `${s.phase}|${s.day}|${Math.round(s.streetHeaterPct)}|${Math.round(s.boilerTempC)}|${s.isGustActive ? 1 : 0}|${s.inventory.fuel.amount.toFixed(0)}|${o?.id ?? ''}|${o?.status ?? ''}|${brewStep}|${patStep}|${tempStep}|${clockMin}|${s.activeCustomer?.state ?? ''}`;
  }

  private notify(immediate = true): void {
    if (immediate) {
      this.lastUiNotifyClockMs = this.state.clockMs;
      this.lastUiQuantizedKey = this.computeUiQuantizedKey();
      this.uiSnapshotVersion += 1;
      for (const listener of this.stateListeners) {
        listener();
      }
      return;
    }
    // Throttle high-frequency timer UI updates to ~10 Hz AND skip cloning when nothing HUD-visible changed
    if (this.state.clockMs - this.lastUiNotifyClockMs >= 100) {
      const key = this.computeUiQuantizedKey();
      if (key === this.lastUiQuantizedKey) {
        this.lastUiNotifyClockMs = this.state.clockMs;
        return;
      }
      this.lastUiQuantizedKey = key;
      this.lastUiNotifyClockMs = this.state.clockMs;
      this.uiSnapshotVersion += 1;
      for (const listener of this.stateListeners) {
        listener();
      }
    }
  }

  private setNotice(kind: 'info' | 'warning' | 'error' | 'reward', message: string): void {
    this.noticeCounter += 1;
    this.state.notice = {
      id: this.noticeCounter,
      kind,
      message,
      expiresAtMs: this.state.clockMs + BALANCE.noticeDurationMs,
    };
  }

  public dispatch(command: GameCommand): void {
    const s = this.state;

    switch (command.type) {
      case 'START_GAME': {
        if (s.phase === 'title') {
          s.phase = 'playing';
          s.isPaused = false;
          s.screenStack = ['playing'];
          s.activeModal = 'none';
          s.nextCustomerDelayMs = 400;
          this.emit({ type: 'day:started', day: s.day });
          this.notify(true);
        }
        return;
      }

      case 'BEGIN_SHIFT': {
        s.phase = 'playing';
        s.isPaused = false;
        s.screenStack = ['playing'];
        s.activeModal = 'none';
        s.nextCustomerDelayMs = 400;
        this.emit({ type: 'ui:click' });
        this.emit({ type: 'day:started', day: s.day });
        this.notify(true);
        return;
      }

      case 'QUIT_TO_TITLE': {
        const keep = createInitialState({
          profile: { ...s.profile },
          currentDay: s.day,
          bestDay: s.bestDay,
          settings: { ...s.settings },
        });
        keep.isMobile = s.isMobile;
        keep.phase = 'title';
        keep.screenStack = ['title'];
        keep.activeModal = 'none';
        keep.isPaused = false;
        this.state = keep;
        this.emit({ type: 'ui:close', screen: 'pause' });
        this.emit({ type: 'save:dirty' });
        this.notify(true);
        return;
      }

      case 'PUSH_SCREEN': {
        const prevTop = topScreen(s.screenStack);
        if (prevTop === command.screen) return;
        s.screenStack = pushScreen(s.screenStack, command.screen);
        s.activeModal = deriveActiveModal(s.screenStack);
        s.isPaused = isSimulationPausedByStack(s.screenStack);
        if (s.isPaused && s.phase === 'playing') {
          s.phase = 'paused';
        }
        this.emit({ type: 'ui:open', screen: command.screen });
        this.notify(true);
        return;
      }

      case 'POP_SCREEN': {
        const closing = topScreen(s.screenStack);
        if (s.screenStack.length <= 1) return;
        s.screenStack = popScreen(s.screenStack);
        const nextTop = topScreen(s.screenStack);
        s.activeModal = deriveActiveModal(s.screenStack);
        s.isPaused = isSimulationPausedByStack(s.screenStack);
        if (nextTop === 'playing' && s.phase === 'paused') {
          s.phase = 'playing';
        } else if (nextTop === 'day-summary') {
          s.phase = 'day-summary';
        } else if (nextTop === 'title') {
          s.phase = 'title';
        }
        this.emit({ type: 'ui:close', screen: closing });
        this.notify(true);
        return;
      }

      case 'REPLACE_SCREEN': {
        const closing = topScreen(s.screenStack);
        s.screenStack = replaceTopScreen(s.screenStack, command.screen);
        const nextTop = topScreen(s.screenStack);
        s.activeModal = deriveActiveModal(s.screenStack);
        s.isPaused = isSimulationPausedByStack(s.screenStack);
        if (nextTop === 'playing' && s.phase === 'paused') {
          s.phase = 'playing';
        } else if (nextTop === 'day-summary') {
          s.phase = 'day-summary';
        } else if (nextTop === 'title') {
          s.phase = 'title';
        }
        this.emit({ type: 'ui:close', screen: closing });
        this.emit({ type: 'ui:open', screen: command.screen });
        this.notify(true);
        return;
      }

      case 'SET_PAUSED': {
        s.isPaused = command.paused;
        if (command.paused && s.phase === 'playing') {
          s.phase = 'paused';
          if (topScreen(s.screenStack) === 'playing') {
            s.screenStack = pushScreen(s.screenStack, 'pause');
          }
        } else if (!command.paused && s.phase === 'paused') {
          s.phase = 'playing';
          if (topScreen(s.screenStack) === 'pause') {
            s.screenStack = popScreen(s.screenStack);
          }
        }
        this.notify(true);
        return;
      }

      case 'SET_MODAL': {
        const prev = s.activeModal;
        s.activeModal = command.modal;
        if (command.modal === 'none') {
          if (prev !== 'none' && topScreen(s.screenStack) === prev) {
            s.screenStack = popScreen(s.screenStack);
          }
          if (topScreen(s.screenStack) === 'playing' && s.phase === 'paused') {
            s.phase = 'playing';
          }
          s.isPaused = isSimulationPausedByStack(s.screenStack);
          if (prev !== 'none') this.emit({ type: 'ui:close', screen: prev });
        } else {
          if (prev !== 'none' && topScreen(s.screenStack) === prev) {
            s.screenStack = replaceTopScreen(s.screenStack, command.modal);
          } else {
            s.screenStack = pushScreen(s.screenStack, command.modal);
          }
          s.isPaused = isSimulationPausedByStack(s.screenStack);
          if (s.isPaused && s.phase === 'playing') {
            s.phase = 'paused';
          }
          this.emit({ type: 'ui:open', screen: command.modal });
        }
        this.notify(true);
        return;
      }

      case 'SET_MOBILE': {
        if (s.isMobile !== command.isMobile) {
          s.isMobile = command.isMobile;
          this.notify(true);
        }
        return;
      }

      case 'UPDATE_SETTINGS': {
        s.settings = { ...s.settings, ...command.partial };
        this.emit({ type: 'settings:changed' });
        this.emit({ type: 'save:dirty' });
        this.notify(true);
        return;
      }

      case 'INTERACT_STATION': {
        if (s.phase !== 'playing') return;
        if (command.stationId === 'heater-crank') {
          this.dispatch({ type: 'CRANK_HEATER' });
          return;
        }
        if (command.stationId === 'serve-tray') {
          this.dispatch({ type: 'SERVE_ORDER' });
          return;
        }
        if (command.stationId === 'coin-jar') {
          this.dispatch({ type: 'PUSH_SCREEN', screen: 'upgrades' });
          return;
        }
        if (command.stationId === 'recipe-board') {
          this.dispatch({ type: 'PUSH_SCREEN', screen: 'recipes' });
          return;
        }
        const res = performStationAction(s, command.stationId);
        if (!res.ok) {
          this.setNotice('warning', res.reason ?? 'Try the highlighted station.');
          this.emit({ type: 'action:invalid', message: res.reason ?? 'Invalid action' });
          this.notify(true);
          return;
        }
        if (res.brewStarted && s.activeOrder) {
          this.emit({ type: 'order:brew-started', orderId: s.activeOrder.id });
        } else if (res.stepId && s.activeOrder) {
          this.emit({
            type: 'order:step-completed',
            orderId: s.activeOrder.id,
            stepId: res.stepId,
            stationId: command.stationId,
          });
        }
        for (const lowId of res.lowStock) {
          this.emit({ type: 'inventory:low', resourceId: lowId as ResourceId });
        }
        this.notify(true);
        return;
      }

      case 'PLACE_CUP':
        this.dispatch({ type: 'INTERACT_STATION', stationId: 'cup-dispenser' });
        return;
      case 'ADD_CIDER_BASE':
        this.dispatch({ type: 'INTERACT_STATION', stationId: 'jar-cider' });
        return;
      case 'START_BREW':
        this.dispatch({ type: 'INTERACT_STATION', stationId: 'brew-lever' });
        return;
      case 'ADD_MARSHMALLOWS':
        this.dispatch({ type: 'INTERACT_STATION', stationId: 'jar-marshmallows' });
        return;
      case 'ADD_CINNAMON':
        this.dispatch({ type: 'INTERACT_STATION', stationId: 'jar-cinnamon' });
        return;
      case 'ADD_SLEEVE':
        this.dispatch({ type: 'INTERACT_STATION', stationId: 'sleeve-basket' });
        return;

      case 'DISCARD_CUP': {
        if (discardCup(s)) {
          this.setNotice('info', 'Cup discarded — fresh start!');
          this.emit({ type: 'cup:discarded' });
          this.notify(true);
        }
        return;
      }

      case 'SERVE_ORDER': {
        if (s.phase !== 'playing') return;
        const result = serveActiveOrder(s);
        if (!result.ok) {
          this.setNotice('warning', result.reason);
          this.emit({ type: 'action:invalid', message: result.reason });
          this.notify(true);
          return;
        }
        const ev = result.evaluation;
        const { leveledUp } = awardComfortXp(s, ev.comfortXp);
        if (s.activeCustomer) {
          const arch = CUSTOMER_ARCHETYPES[s.activeCustomer.archetypeId];
          s.activeCustomer.state = 'reacting';
          s.activeCustomer.stateTimerMs = BALANCE.customerReactionDurationMs;
          s.activeCustomer.reactionMood = ev.band === 'Excellent' || ev.band === 'Good' ? 'happy' : 'okay';
          s.activeCustomer.lastLine = pickRandom(
            s.activeCustomer.reactionMood === 'happy' ? arch.happyLines : arch.okayLines,
            this.rng,
          );
        }
        const msg = leveledUp
          ? `${ev.band}! +${ev.totalPayout} coins · Level ${s.profile.level}!`
          : `${ev.band}! +${ev.totalPayout} coins · +${ev.comfortXp} XP`;
        this.setNotice('reward', msg);
        this.emit({ type: 'order:served', evaluation: ev });
        this.emit({ type: 'save:dirty' });
        this.notify(true);
        return;
      }

      case 'CRANK_HEATER': {
        if (s.phase !== 'playing') return;
        const res = crankHeater(s);
        if (!res.ok) {
          this.setNotice('warning', res.reason ?? 'Cannot crank heater.');
          this.emit({ type: 'action:invalid', message: res.reason ?? 'Out of fuel' });
          this.notify(true);
          return;
        }
        this.emit({ type: 'heater:cranked', outputPct: res.newOutputPct });
        this.notify(true);
        return;
      }

      case 'RESTOCK_RESOURCE': {
        const res = restockResource(s, command.resourceId, command.amount);
        if (!res.ok) {
          this.setNotice('warning', res.reason ?? 'Cannot restock.');
          this.emit({ type: 'action:invalid', message: res.reason ?? 'Cannot restock' });
          this.notify(true);
          return;
        }
        this.setNotice('info', `Restocked +${res.added} (-${res.cost} coins)`);
        this.emit({
          type: 'inventory:restocked',
          resourceId: command.resourceId,
          added: res.added,
          cost: res.cost,
        });
        if (s.needsRestock && getFulfillableRecipes(s).length > 0) {
          s.needsRestock = false;
          s.nextCustomerDelayMs = 450;
        }
        this.emit({ type: 'save:dirty' });
        this.notify(true);
        return;
      }

      case 'RESTOCK_ALL_LOW': {
        const low = getLowStockResources(s.inventory);
        let bought = 0;
        for (const id of low) {
          const res = restockResource(s, id);
          if (res.ok) {
            bought += 1;
            this.emit({
              type: 'inventory:restocked',
              resourceId: id,
              added: res.added,
              cost: res.cost,
            });
          }
        }
        if (bought > 0) {
          this.setNotice('info', `Restocked ${bought} low supplies.`);
          if (s.needsRestock && getFulfillableRecipes(s).length > 0) {
            s.needsRestock = false;
            s.nextCustomerDelayMs = 450;
          }
          this.emit({ type: 'save:dirty' });
        } else {
          this.setNotice('warning', 'Nothing restocked — check coins or stock.');
        }
        this.notify(true);
        return;
      }

      case 'PURCHASE_UPGRADE': {
        const res = purchaseUpgrade(s, command.upgradeId);
        if (!res.ok) {
          this.setNotice('warning', res.reason ?? 'Cannot purchase upgrade.');
          this.emit({ type: 'action:invalid', message: res.reason ?? 'Cannot purchase' });
          this.notify(true);
          return;
        }
        this.setNotice('reward', 'Upgrade installed!');
        this.emit({ type: 'upgrade:purchased', upgradeId: command.upgradeId });
        this.emit({ type: 'save:dirty' });
        this.notify(true);
        return;
      }

      case 'START_NEXT_DAY': {
        beginNextDay(s);
        if (command.showBriefing) {
          s.phase = 'paused';
          s.isPaused = true;
          s.screenStack = ['morning-briefing'];
          s.activeModal = 'none';
          this.emit({ type: 'ui:open', screen: 'morning-briefing' });
        } else {
          s.phase = 'playing';
          s.isPaused = false;
          s.screenStack = ['playing'];
          s.activeModal = 'none';
          this.emit({ type: 'day:started', day: s.day });
        }
        this.emit({ type: 'save:dirty' });
        this.notify(true);
        return;
      }

      case 'UPDATE_LEADERBOARD_STATUS': {
        if (s.daySummary) {
          s.daySummary = {
            ...s.daySummary,
            leaderboardStatus: command.status,
            leaderboardSubmitted: command.status === 'accepted' ? true : s.daySummary.leaderboardSubmitted,
            leaderboardRank: command.rank !== undefined ? command.rank : s.daySummary.leaderboardRank,
            leaderboardMessage: command.message !== undefined ? command.message : s.daySummary.leaderboardMessage,
          };
          this.notify(true);
        }
        return;
      }
    }
  }

  public tick(rawDeltaMs: number): void {
    const s = this.state;
    const deltaMs = Math.max(0, Math.min(BALANCE.maxDeltaMs, rawDeltaMs));
    if (deltaMs <= 0) return;

    s.clockMs += deltaMs;

    // Expire transient toast notice even during summary
    if (s.notice && s.clockMs >= s.notice.expiresAtMs) {
      s.notice = null;
      this.notify(true);
    }

    // Freeze simulation timers when paused, on title, or showing day summary
    if (s.isPaused || s.phase !== 'playing') {
      return;
    }

    let dirtyImmediate = false;
    s.dayElapsedMs += deltaMs;

    // 1. Heating & weather gusts
    const heat = tickHeating(s, deltaMs);
    if (heat.gustChanged) {
      this.emit({ type: 'gust:changed', active: s.isGustActive });
      dirtyImmediate = true;
    }

    // 2. Brewing & gentle cooling
    const brew = tickBrewing(s, deltaMs);
    if (brew.completed && brew.orderId) {
      this.emit({ type: 'order:brew-completed', orderId: brew.orderId });
      dirtyImmediate = true;
    }
    tickDrinkCooling(s, deltaMs);

    // 3. Customer state machine
    if (!s.activeCustomer) {
      // Complete day if target met and no active customer
      if (s.travelersServedToday >= s.travelersTarget) {
        this.completeDay();
        return;
      }
      if (!s.needsRestock) {
        s.nextCustomerDelayMs -= deltaMs;
        if (s.nextCustomerDelayMs <= 0) {
          const id = `cust_${s.day}_${s.orderCounter + 1}`;
          const order = createNextOrder(s, id, this.rng);
          if (!order) {
            this.setNotice('warning', 'Low stock! Restock ingredients to welcome the next traveler.');
            this.notify(true);
            return;
          }
          s.activeOrder = order;
          s.activeCustomer = {
            id,
            archetypeId: order.archetypeId,
            state: 'approaching',
            stateTimerMs: 0,
            positionProgress: 0,
            lastLine: order.greeting,
            reactionMood: null,
          };
          this.emit({
            type: 'order:created',
            orderId: order.id,
            recipeId: order.recipeId,
            customerId: id,
          });
          dirtyImmediate = true;
        }
      }
    } else {
      const cust = s.activeCustomer;
      const dtSec = deltaMs / 1000;

      if (cust.state === 'approaching') {
        cust.positionProgress = Math.min(1, cust.positionProgress + BALANCE.customerApproachSpeedPerSec * dtSec);
        if (cust.positionProgress >= 1) {
          cust.state = 'waiting';
          dirtyImmediate = true;
        }
      } else if (cust.state === 'waiting' || cust.state === 'preparing') {
        if (s.activeOrder && (s.activeOrder.status === 'active' || s.activeOrder.status === 'ready')) {
          s.activeOrder.elapsedMs += deltaMs;
          // Slightly faster patience drain only if exterior heater is completely cold
          const coldFactor = s.streetHeaterPct < 20 ? 1.25 : 1.0;
          s.activeOrder.patienceRemainingMs = Math.max(
            0,
            s.activeOrder.patienceRemainingMs - deltaMs * coldFactor,
          );
          if (s.activeOrder.patienceRemainingMs <= 0) {
            const arch = CUSTOMER_ARCHETYPES[cust.archetypeId];
            s.activeOrder.status = 'expired';
            cust.state = 'disappointed';
            cust.stateTimerMs = 1900;
            cust.reactionMood = 'sad';
            cust.lastLine = pickRandom(arch.expiredLines, this.rng);
            s.travelersExpiredToday += 1;
            this.setNotice('error', `${RECIPES[s.activeOrder.recipeId].shortName} customer left to warm up.`);
            this.emit({ type: 'order:expired', orderId: s.activeOrder.id });
            dirtyImmediate = true;
          }
        }
      } else if (cust.state === 'reacting' || cust.state === 'disappointed') {
        cust.stateTimerMs -= deltaMs;
        if (cust.stateTimerMs <= 0) {
          cust.state = 'departing';
          dirtyImmediate = true;
        }
      } else if (cust.state === 'departing') {
        cust.positionProgress = Math.max(0, cust.positionProgress - BALANCE.customerDepartSpeedPerSec * dtSec);
        if (cust.positionProgress <= 0) {
          s.activeCustomer = null;
          s.activeOrder = null;
          s.nextCustomerDelayMs = BALANCE.customerSpawnDelayMs;
          if (s.travelersServedToday >= s.travelersTarget) {
            this.completeDay();
            return;
          }
          dirtyImmediate = true;
        }
      }
    }

    this.notify(dirtyImmediate);
  }

  private completeDay(): void {
    const s = this.state;
    const summary = buildDaySummary(s);
    s.profile.bestDayEarnings = Math.max(s.profile.bestDayEarnings, summary.totalEarnings);
    s.bestDay = Math.max(s.bestDay, s.day);
    s.daySummary = summary;
    s.phase = 'day-summary';
    s.screenStack = ['day-summary'];
    s.activeModal = 'none';
    this.emit({ type: 'day:completed', summary });
    this.emit({ type: 'save:dirty' });
    this.notify(true);
  }
}
