import type { SafeArea } from '@series-inc/rundot-game-sdk';

export interface PlatformContext {
  isRunHost: boolean;
  isMobile: boolean;
  safeArea: SafeArea;
}

export interface LifecycleHandlers {
  onPause?: () => void;
  onResume?: () => void;
  onSleep?: () => void;
  onAwake?: () => void;
  onQuit?: () => void;
  onBackButton?: () => boolean; // return true if handled internally
  onSafeAreaChanged?: (safeArea: SafeArea) => void;
  onDeviceChanged?: () => void;
}

export interface LeaderboardSubmitRequest {
  score: number;
  duration: number;
  metadata?: Record<string, unknown>;
}

export interface LeaderboardSubmitResponse {
  accepted: boolean;
  rank: number | null;
  reason?: string;
  skippedOffline?: boolean;
  cooldownRemainingSec?: number;
}

type RundotApiType = typeof import('@series-inc/rundot-game-sdk/api').default;

const DEFAULT_SAFE_AREA: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
const LEADERBOARD_COOLDOWN_MS = 60_000;

let sdkApi: RundotApiType | null = null;
let initialized = false;
let detectedRunHost = false;
let lastLeaderboardSubmitMs = -LEADERBOARD_COOLDOWN_MS;

function detectNativeHost(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return (
      window.parent !== window ||
      'ReactNativeWebView' in window ||
      params.has('rundot')
    );
  } catch {
    return true;
  }
}

function detectMobileFallback(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const narrow = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) <= 600;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (isTouch && narrow);
}

export function isRunHost(): boolean {
  return detectedRunHost;
}

export function isMobileDevice(): boolean {
  try {
    if (sdkApi?.system && typeof sdkApi.system.isMobile === 'function') {
      return sdkApi.system.isMobile();
    }
  } catch {
    // Fallback below
  }
  return detectMobileFallback();
}

export function getSafeArea(): SafeArea {
  try {
    if (sdkApi?.system && typeof sdkApi.system.getSafeArea === 'function') {
      const area = sdkApi.system.getSafeArea();
      if (area && typeof area.top === 'number') {
        return {
          top: Math.max(0, area.top),
          right: Math.max(0, area.right),
          bottom: Math.max(0, area.bottom),
          left: Math.max(0, area.left),
        };
      }
    }
  } catch {
    // Fallback below
  }
  return { ...DEFAULT_SAFE_AREA };
}

export async function initPlatform(): Promise<PlatformContext> {
  if (initialized) {
    return {
      isRunHost: detectedRunHost,
      isMobile: isMobileDevice(),
      safeArea: getSafeArea(),
    };
  }
  initialized = true;
  detectedRunHost = detectNativeHost();

  if (detectedRunHost) {
    try {
      const mod = await import('@series-inc/rundot-game-sdk/api');
      sdkApi = mod.default;
      if (sdkApi && typeof sdkApi.initializeAsync === 'function') {
        await sdkApi.initializeAsync();
      }
    } catch {
      sdkApi = null;
      detectedRunHost = false;
    }
  }

  return {
    isRunHost: detectedRunHost,
    isMobile: isMobileDevice(),
    safeArea: getSafeArea(),
  };
}

export function subscribeLifecycles(handlers: LifecycleHandlers): () => void {
  const cleanups: Array<() => void> = [];

  if (sdkApi?.lifecycles) {
    const lc = sdkApi.lifecycles;
    try {
      if (handlers.onPause) {
        const sub = lc.onPause(() => {
          handlers.onPause?.();
        });
        cleanups.push(() => sub.unsubscribe());
      }
      if (handlers.onResume) {
        const sub = lc.onResume(() => {
          handlers.onResume?.();
        });
        cleanups.push(() => sub.unsubscribe());
      }
      if (handlers.onSleep) {
        const sub = lc.onSleep(() => {
          handlers.onSleep?.();
        });
        cleanups.push(() => sub.unsubscribe());
      }
      if (handlers.onAwake) {
        const sub = lc.onAwake(() => {
          handlers.onAwake?.();
        });
        cleanups.push(() => sub.unsubscribe());
      }
      if (handlers.onQuit) {
        const sub = lc.onQuit(() => {
          handlers.onQuit?.();
        });
        cleanups.push(() => sub.unsubscribe());
      }
      if (handlers.onBackButton) {
        const sub = lc.onBackButton(() => {
          const handled = handlers.onBackButton?.() ?? false;
          if (!handled && sdkApi && typeof sdkApi.requestPopOrQuit === 'function') {
            try {
              sdkApi.requestPopOrQuit();
            } catch {
              // Ignore
            }
          }
        });
        cleanups.push(() => sub.unsubscribe());
      }
      if (handlers.onSafeAreaChanged) {
        const sub = lc.onSafeAreaChanged((area) => {
          handlers.onSafeAreaChanged?.({
            top: Math.max(0, area.top),
            right: Math.max(0, area.right),
            bottom: Math.max(0, area.bottom),
            left: Math.max(0, area.left),
          });
        });
        cleanups.push(() => sub.unsubscribe());
      }
      if (handlers.onDeviceChanged) {
        const sub = lc.onDeviceChanged(() => {
          handlers.onDeviceChanged?.();
        });
        cleanups.push(() => sub.unsubscribe());
      }
    } catch {
      // Fall back to DOM visibility handler below
    }
  }

  // Always attach browser tab visibilitychange fallback
  if (typeof document !== 'undefined') {
    const onVisibility = () => {
      if (document.hidden) {
        handlers.onPause?.();
      } else {
        handlers.onResume?.();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  return () => {
    for (const fn of cleanups) {
      try {
        fn();
      } catch {
        // Ignore teardown errors
      }
    }
  };
}

export async function resolveCdnAssetUrl(relativePath: string): Promise<string> {
  const cleanPath = relativePath.replace(/^(?:\.\/|\/)+/, '');
  if (detectedRunHost && sdkApi?.cdn && typeof sdkApi.cdn.resolveAssetUrl === 'function') {
    try {
      return await sdkApi.cdn.resolveAssetUrl(cleanPath);
    } catch {
      // Fall back to relative cdn-assets path below
    }
  }
  return `./cdn-assets/${cleanPath}`;
}

export async function cloudGetItem(key: string): Promise<string | null> {
  if (!sdkApi?.appStorage) {
    throw new Error('RUN.world appStorage unavailable');
  }
  return await sdkApi.appStorage.getItem(key as Parameters<typeof sdkApi.appStorage.getItem>[0]);
}

export async function cloudSetItem(key: string, value: string): Promise<void> {
  if (!sdkApi?.appStorage) {
    throw new Error('RUN.world appStorage unavailable');
  }
  await sdkApi.appStorage.setItem(key as Parameters<typeof sdkApi.appStorage.setItem>[0], value);
}

export async function submitLeaderboardScore(
  request: LeaderboardSubmitRequest,
): Promise<LeaderboardSubmitResponse> {
  if (!detectedRunHost || !sdkApi?.leaderboard) {
    return {
      accepted: false,
      rank: null,
      skippedOffline: true,
      reason: 'Play on RUN.world to rank on the global leaderboard.',
    };
  }

  const now = Date.now();
  const elapsed = now - lastLeaderboardSubmitMs;
  if (elapsed < LEADERBOARD_COOLDOWN_MS) {
    const remaining = Math.ceil((LEADERBOARD_COOLDOWN_MS - elapsed) / 1000);
    return {
      accepted: false,
      rank: null,
      cooldownRemainingSec: remaining,
      reason: `Cooldown active (${remaining}s).`,
    };
  }

  try {
    const res = await sdkApi.leaderboard.submitScore({
      score: Math.max(0, Math.round(request.score)),
      duration: Math.max(1, Math.round(request.duration)),
      metadata: request.metadata,
    });
    lastLeaderboardSubmitMs = Date.now();
    if (res.accepted) {
      return {
        accepted: true,
        rank: typeof res.rank === 'number' ? res.rank : null,
      };
    }
    return {
      accepted: false,
      rank: null,
      reason: res.reason ?? res.failureReason ?? 'Score not accepted.',
    };
  } catch {
    return {
      accepted: false,
      rank: null,
      reason: 'Could not reach leaderboard right now.',
    };
  }
}
