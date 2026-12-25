export type ResourceId =
  | 'cups'
  | 'cocoa'
  | 'milk'
  | 'cider'
  | 'marshmallows'
  | 'cinnamon'
  | 'fuel';

export type RecipeId = 'rich-cocoa' | 'deluxe-cocoa' | 'spiced-cider';

export type CustomerArchetypeId = 'regular-commuter' | 'busy-commuter' | 'sweet-tooth';

export type UpgradeId =
  | 'copper-boiler-coil'
  | 'tall-cup-stack'
  | 'pantry-jars'
  | 'brass-radiator'
  | 'knit-sleeve-basket'
  | 'fairy-lights'
  | 'auto-cup-feeder';

export type PreparationStepType =
  | 'place-cup'
  | 'add-ingredient'
  | 'brew'
  | 'add-topping'
  | 'add-finish'
  | 'add-sleeve'
  | 'serve';

export type StationId =
  | 'cup-dispenser'
  | 'brew-lever'
  | 'jar-marshmallows'
  | 'jar-cinnamon'
  | 'jar-cider'
  | 'sleeve-basket'
  | 'serve-tray'
  | 'heater-crank'
  | 'coin-jar'
  | 'recipe-board';

export type CustomerLifecycle =
  | 'approaching'
  | 'waiting'
  | 'preparing'
  | 'served'
  | 'reacting'
  | 'departing'
  | 'expired'
  | 'disappointed';

export type QualityBand = 'Excellent' | 'Good' | 'Okay' | 'Poor';

export type TempLabel = 'Cold' | 'Warm' | 'Hot' | 'Overheated';

export type PatienceLabel = 'Patient' | 'Waiting' | 'Getting Cold' | 'Impatient';

export interface ResourceAmount {
  resourceId: ResourceId;
  amount: number;
}

export interface RecipeStepDefinition {
  id: string;
  type: PreparationStepType;
  label: string;
  required: boolean;
  /** Only unlocked when the player owns this upgrade */
  requiresUpgradeId?: UpgradeId;
  consumes?: ResourceAmount[];
  stationId: StationId;
  hotkey?: string;
}

export interface RecipeDefinition {
  id: RecipeId;
  name: string;
  shortName: string;
  description: string;
  basePrice: number;
  brewDurationMs: number;
  targetTemperatureC: number;
  unlockDay: number;
  liquidColor: string;
  ingredients: ResourceAmount[];
  steps: RecipeStepDefinition[];
}

export interface CustomerArchetype {
  id: CustomerArchetypeId;
  name: string;
  texturePath: string;
  basePatienceMs: number;
  recipeWeights: Record<RecipeId, number>;
  speedTipBonus: number;
  sweetTipBonus: number;
  greetingLines: Record<RecipeId, string[]>;
  happyLines: string[];
  okayLines: string[];
  expiredLines: string[];
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  category: 'brewing' | 'storage' | 'heating' | 'service' | 'attraction' | 'automation';
  cost: number;
  effectSummary: string;
  visualNote: string;
  prerequisiteIds: UpgradeId[];
}

export interface WeatherDefinition {
  id: 'blizzard-gusts';
  name: string;
  outdoorTempC: number;
  baseHeaterDrainPerSec: number;
  gustIntervalMs: number;
  gustDurationMs: number;
  gustDrainMultiplier: number;
  cozyZoneThresholdPct: number;
  cozyZoneTipBonus: number;
}

export interface InventoryEntry {
  amount: number;
  capacity: number;
}

export interface DrinkInProgress {
  hasCup: boolean;
  baseAdded: boolean;
  baseType: 'cocoa' | 'cider' | null;
  isBrewing: boolean;
  brewProgress: number; // 0..1
  brewDurationMs: number;
  brewCompleted: boolean;
  temperatureC: number;
  marshmallowCount: number;
  hasCinnamon: boolean;
  hasSleeve: boolean;
}

export interface ActiveOrder {
  id: string;
  customerId: string;
  archetypeId: CustomerArchetypeId;
  recipeId: RecipeId;
  greeting: string;
  steps: RecipeStepDefinition[];
  completedStepIds: string[];
  startedAtMs: number;
  elapsedMs: number;
  patienceMaxMs: number;
  patienceRemainingMs: number;
  status: 'active' | 'ready' | 'served' | 'expired';
  drink: DrinkInProgress;
}

export interface ActiveCustomer {
  id: string;
  archetypeId: CustomerArchetypeId;
  state: CustomerLifecycle;
  stateTimerMs: number;
  positionProgress: number; // 0 = offscreen, 1 = at window
  lastLine: string | null;
  reactionMood: 'happy' | 'okay' | 'sad' | null;
}

export interface QualityForecast {
  temperatureLabel: TempLabel;
  temperatureScore: number; // 0..1
  recipeMatch: 'Correct' | 'Incomplete' | 'Incorrect';
  presentation: 'Basic' | 'Finished' | 'Deluxe';
}

export interface QualityEvaluation {
  orderId: string;
  recipeName: string;
  band: QualityBand;
  basePrice: number;
  qualityBonus: number;
  tipBonus: number;
  totalPayout: number;
  comfortXp: number;
  servedTempC: number;
  temperatureLabel: TempLabel;
  usedSleeve: boolean;
  cozyZoneBonus: boolean;
  speedBonus: boolean;
}

export interface DaySummary {
  day: number;
  weatherName: string;
  travelersTarget: number;
  travelersServed: number;
  travelersExpired: number;
  drinksEarnings: number;
  tipsEarnings: number;
  totalEarnings: number;
  restockSpent: number;
  comfortXpGained: number;
  dayDurationSec: number;
  excellentCount: number;
  goodCount: number;
  okayCount: number;
  poorCount: number;
  leaderboardSubmitted?: boolean;
  leaderboardRank?: number | null;
  leaderboardStatus?: 'idle' | 'submitting' | 'accepted' | 'skipped' | 'error';
  leaderboardMessage?: string | null;
}

export type ScreenId =
  | 'title'
  | 'morning-briefing'
  | 'playing'
  | 'pause'
  | 'restock'
  | 'upgrades'
  | 'recipes'
  | 'settings'
  | 'credits'
  | 'day-summary'
  | 'confirm-quit';

export type FeedbackTier = 'small' | 'medium' | 'large';

export interface PlayerSettings {
  musicVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  uiVolume: number;
  muted: boolean;
  uiScale: number;
  reducedMotion: boolean;
  shakeStrength: number; // 0..1
  reduceFlashing: boolean;
}

export interface PersistentProfile {
  coins: number;
  comfortXp: number;
  level: number;
  unlockedRecipeIds: RecipeId[];
  purchasedUpgradeIds: UpgradeId[];
  lifetimeTravelersServed: number;
  lifetimeDrinksServed: number;
  bestDayEarnings: number;
}

export interface FeedbackNotice {
  id: number;
  kind: 'info' | 'warning' | 'error' | 'reward';
  message: string;
  expiresAtMs: number;
}

export interface GameState {
  phase: 'title' | 'playing' | 'day-summary' | 'paused';
  clockMs: number;
  dayElapsedMs: number;
  day: number;
  bestDay: number;
  travelersTarget: number;
  travelersServedToday: number;
  travelersExpiredToday: number;
  nextCustomerDelayMs: number;
  orderCounter: number;
  needsRestock: boolean;
  profile: PersistentProfile;
  settings: PlayerSettings;
  inventory: Record<ResourceId, InventoryEntry>;
  boilerTempC: number;
  streetHeaterPct: number;
  outdoorTempC: number;
  isGustActive: boolean;
  gustTimerMs: number;
  weatherId: 'blizzard-gusts';
  activeCustomer: ActiveCustomer | null;
  activeOrder: ActiveOrder | null;
  lastEvaluation: QualityEvaluation | null;
  servedOrderIds: string[];
  dayStats: {
    drinksEarnings: number;
    tipsEarnings: number;
    restockSpent: number;
    comfortXpGained: number;
    excellentCount: number;
    goodCount: number;
    okayCount: number;
    poorCount: number;
  };
  daySummary: DaySummary | null;
  notice: FeedbackNotice | null;
  activeModal: 'none' | 'restock' | 'upgrades' | 'recipes' | 'settings';
  screenStack: ScreenId[];
  /** Monotonic counters for VFX/audio events */
  eventSeq: number;
  isPaused: boolean;
  isMobile: boolean;
}

export type DomainEvent =
  | { type: 'order:created'; orderId: string; recipeId: RecipeId; customerId: string }
  | { type: 'order:step-completed'; orderId: string; stepId: string; stationId: StationId }
  | { type: 'order:brew-started'; orderId: string }
  | { type: 'order:brew-completed'; orderId: string }
  | { type: 'order:served'; evaluation: QualityEvaluation }
  | { type: 'order:expired'; orderId: string }
  | { type: 'cup:discarded' }
  | { type: 'heater:cranked'; outputPct: number }
  | { type: 'inventory:restocked'; resourceId: ResourceId; added: number; cost: number }
  | { type: 'inventory:low'; resourceId: ResourceId }
  | { type: 'upgrade:purchased'; upgradeId: UpgradeId }
  | { type: 'day:started'; day: number }
  | { type: 'day:completed'; summary: DaySummary }
  | { type: 'gust:changed'; active: boolean }
  | { type: 'action:invalid'; message: string }
  | { type: 'save:dirty' }
  | { type: 'settings:changed' }
  | { type: 'ui:click' }
  | { type: 'ui:open'; screen: ScreenId }
  | { type: 'ui:close'; screen: ScreenId };

export type GameCommand =
  | { type: 'START_GAME' }
  | { type: 'BEGIN_SHIFT' }
  | { type: 'QUIT_TO_TITLE' }
  | { type: 'PUSH_SCREEN'; screen: ScreenId }
  | { type: 'POP_SCREEN' }
  | { type: 'REPLACE_SCREEN'; screen: ScreenId }
  | { type: 'SET_PAUSED'; paused: boolean }
  | { type: 'SET_MODAL'; modal: GameState['activeModal'] }
  | { type: 'INTERACT_STATION'; stationId: StationId }
  | { type: 'PLACE_CUP' }
  | { type: 'ADD_CIDER_BASE' }
  | { type: 'START_BREW' }
  | { type: 'ADD_MARSHMALLOWS' }
  | { type: 'ADD_CINNAMON' }
  | { type: 'ADD_SLEEVE' }
  | { type: 'SERVE_ORDER' }
  | { type: 'DISCARD_CUP' }
  | { type: 'CRANK_HEATER' }
  | { type: 'RESTOCK_RESOURCE'; resourceId: ResourceId; amount?: number }
  | { type: 'RESTOCK_ALL_LOW' }
  | { type: 'PURCHASE_UPGRADE'; upgradeId: UpgradeId }
  | { type: 'START_NEXT_DAY'; showBriefing?: boolean }
  | { type: 'UPDATE_SETTINGS'; partial: Partial<PlayerSettings> }
  | { type: 'SET_MOBILE'; isMobile: boolean }
  | { type: 'UPDATE_LEADERBOARD_STATUS'; status: DaySummary['leaderboardStatus']; rank?: number | null; message?: string | null };
