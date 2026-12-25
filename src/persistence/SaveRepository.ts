import type { GameState } from '../game/types';
import { migrateAndValidateSave } from './SaveMigration';
import { SAVE_KEY, SAVE_SCHEMA_VERSION, type GameSaveV1 } from './SaveSchema';

export interface StorageBackend {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export class LocalStorageBackend implements StorageBackend {
  async getItem(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(key); // @rundot-ignore-storage — standalone localhost dev fallback only (never used when isRunHost() is true)
    } catch {
      return null;
    }
  }
  async setItem(key: string, value: string): Promise<void> {
    try {
      window.localStorage.setItem(key, value); // @rundot-ignore-storage — standalone localhost dev fallback only (never used when isRunHost() is true)
    } catch {
      // Ignore quota/private-mode errors in standalone dev
    }
  }
}

export function serializeGameSave(state: GameState): GameSaveV1 {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: Date.now(),
    profile: {
      ...state.profile,
      unlockedRecipeIds: [...state.profile.unlockedRecipeIds],
      purchasedUpgradeIds: [...state.profile.purchasedUpgradeIds],
    },
    campaign: {
      currentDay: state.day,
      bestDay: state.bestDay,
    },
    settings: {
      ...state.settings,
    },
  };
}

/**
 * Write-guarded save repository:
 * - If load() resolves null -> new player, canWrite = true.
 * - If load() rejects or fails JSON/schema validation -> play on defaults and keep canWrite = false
 *   for the entire session so defaults NEVER overwrite a valid cloud save.
 * - Lifecycle callbacks call flushDirtySave() fire-and-forget without awaiting.
 */
export class SaveRepository {
  private backend: StorageBackend;
  private canWrite = true;
  private hasLoaded = false;
  private changeCount = 0;
  private savedCount = 0;
  private inFlight: Promise<void> | null = null;
  private latestSnapshot: (() => GameState) | null = null;

  constructor(backend: StorageBackend) {
    this.backend = backend;
  }

  public isWritable(): boolean {
    return this.canWrite;
  }

  public getChangeCounts(): { changeCount: number; savedCount: number } {
    return { changeCount: this.changeCount, savedCount: this.savedCount };
  }

  public bindStateProvider(provider: () => GameState): void {
    this.latestSnapshot = provider;
  }

  public markDirty(): void {
    this.changeCount += 1;
  }

  public async load(): Promise<GameSaveV1 | null> {
    this.hasLoaded = true;
    let raw: string | null = null;
    try {
      raw = await this.backend.getItem(SAVE_KEY);
    } catch {
      // Load rejected: protect cloud save from being overwritten by defaults!
      this.canWrite = false;
      return null;
    }

    if (raw === null || raw === undefined) {
      // New player — safe to write future saves.
      this.canWrite = true;
      return null;
    }

    try {
      const parsed: unknown = JSON.parse(raw);
      const validated = migrateAndValidateSave(parsed);
      if (!validated) {
        this.canWrite = false;
        return null;
      }
      this.canWrite = true;
      return validated;
    } catch {
      // Corrupt/unparseable JSON — protect existing cloud entry.
      this.canWrite = false;
      return null;
    }
  }

  /**
   * Fire-and-forget snapshot flush safe to call from RUN.world lifecycle hooks.
   */
  public flushDirtySave(force = false): void {
    if (!this.hasLoaded || !this.canWrite || !this.latestSnapshot) return;
    if (!force && this.savedCount >= this.changeCount) return;

    const targetCount = this.changeCount;
    const payload = JSON.stringify(serializeGameSave(this.latestSnapshot()));

    const runWrite = () =>
      this.backend
        .setItem(SAVE_KEY, payload)
        .then(() => {
          this.savedCount = Math.max(this.savedCount, targetCount);
        })
        .catch(() => {
          // Leave savedCount < changeCount so next save point retries.
        });

    if (this.inFlight) {
      this.inFlight = this.inFlight.then(runWrite);
    } else {
      this.inFlight = runWrite().finally(() => {
        this.inFlight = null;
      });
    }
  }

  public async waitForPendingWrites(): Promise<void> {
    if (this.inFlight) {
      await this.inFlight;
    }
  }
}
