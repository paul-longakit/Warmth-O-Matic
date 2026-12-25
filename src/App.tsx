import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  preloadAllAssets,
  type PreloadedAssetBundle,
} from './game/assets/AssetPreloader';
import { SoundEngine } from './game/audio/SoundEngine';
import { GameStore } from './game/core/GameStore';
import { topScreen } from './game/core/ScreenStack';
import { attachKeyboardControls } from './game/input/InputController';
import { KioskScene } from './game/scene/KioskScene';
import type { GameCommand, ScreenId } from './game/types';
import {
  LocalStorageBackend,
  SaveRepository,
  type StorageBackend,
} from './persistence/SaveRepository';
import {
  cloudGetItem,
  cloudSetItem,
  initPlatform,
  reportPreloaderProgress,
  submitLeaderboardScore,
  subscribeLifecycles,
} from './sdk/rundot';
import { BottomHudBar } from './ui/BottomHudBar';
import { FloatingScorePops } from './ui/FloatingScorePops';
import { LoadingScreen } from './ui/LoadingScreen';
import {
  DaySummaryModal,
  RecipeBookModal,
  RestockModal,
  SettingsModal,
  UpgradeShopModal,
} from './ui/Modals';
import { OrderClipboard } from './ui/OrderClipboard';
import { clearIconCache, TornParchmentCard } from './ui/PaperSvg';
import {
  ConfirmQuitDialog,
  CreditsModal,
  MorningBriefingScreen,
  PauseMenuScreen,
  TitleScreen,
} from './ui/Screens';
import { TopLeftPlaque } from './ui/TopLeftPlaque';

// Module singletons so React StrictMode re-renders stay deterministic and leak-free
const gameStore = new GameStore();
const soundEngine = new SoundEngine();

function createBackend(isRunHost: boolean): StorageBackend {
  if (isRunHost) {
    return {
      getItem: (key) => cloudGetItem(key),
      setItem: (key, value) => cloudSetItem(key, value),
    };
  }
  return new LocalStorageBackend();
}

interface BootState {
  phase: 'loading' | 'error' | 'fading' | 'ready';
  progress: number;
  stageText: string;
  failedRequired: string[];
}

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<KioskScene | null>(null);
  const saveRepoRef = useRef<SaveRepository | null>(null);
  const pendingBundleRef = useRef<PreloadedAssetBundle | null>(null);
  const mountedRef = useRef(true);
  const [bootAttempt, setBootAttempt] = useState(0);
  const [boot, setBoot] = useState<BootState>({
    phase: 'loading',
    progress: 0.02,
    stageText: 'Connecting to kiosk…',
    failedRequired: [],
  });
  const [dayBanner, setDayBanner] = useState<{ key: number; day: number; tempC: number } | null>(null);

  const state = useSyncExternalStore(gameStore.subscribe, gameStore.getSnapshot);
  const currentTop = topScreen(state.screenStack);
  const isPlayingTop = currentTop === 'playing';
  const showHudLayer = state.screenStack.includes('playing');

  const dispatch = useCallback((cmd: GameCommand) => {
    soundEngine.unlock();
    if (cmd.type === 'START_BREW' || (cmd.type === 'INTERACT_STATION' && cmd.stationId === 'brew-lever')) {
      sceneRef.current?.triggerLeverAnim();
    }
    if (cmd.type === 'CRANK_HEATER' || (cmd.type === 'INTERACT_STATION' && cmd.stationId === 'heater-crank')) {
      sceneRef.current?.triggerCrankAnim();
    }
    gameStore.dispatch(cmd);
  }, []);

  const finalizeSceneMount = useCallback(async (bundle: PreloadedAssetBundle, isCancelled: () => boolean) => {
    const canvas = canvasRef.current;
    if (!canvas || isCancelled()) return;

    setBoot((prev) => ({
      ...prev,
      phase: 'loading',
      progress: 0.98,
      stageText: 'Warming the hearth lights…',
      failedRequired: [],
    }));
    void reportPreloaderProgress(0.98, 'Warming the hearth lights…');

    // Hydrate pre-downloaded audio bytes so first unlock plays real CC0 music & foley instantly
    soundEngine.setPreloadedAudio(bundle.audioBuffers);

    // Mount Three.js 2.5D scene synchronously with preloaded models & textures (zero pop-in)
    if (sceneRef.current) {
      sceneRef.current.dispose();
      sceneRef.current = null;
    }
    const kioskScene = new KioskScene({
      canvas,
      isMobile: gameStore.getState().isMobile,
      getState: () => gameStore.getState(),
      onTick: (dtMs) => gameStore.tick(dtMs),
      onInteractStation: (stationId) => {
        if (topScreen(gameStore.getState().screenStack) !== 'playing') return;
        soundEngine.unlock();
        gameStore.dispatch({ type: 'INTERACT_STATION', stationId });
      },
      preloadedAssets: bundle,
    });
    sceneRef.current = kioskScene;

    await kioskScene.warmUpGpu();
    if (isCancelled()) {
      kioskScene.dispose();
      if (sceneRef.current === kioskScene) sceneRef.current = null;
      return;
    }

    setBoot({
      phase: 'fading',
      progress: 1,
      stageText: 'Open for business!',
      failedRequired: [],
    });
    void reportPreloaderProgress(1, 'Open for business!');

    const fadeMs = gameStore.getState().settings.reducedMotion ? 0 : 320;
    window.setTimeout(() => {
      if (!mountedRef.current || isCancelled()) return;
      setBoot((prev) => (prev.phase === 'fading' ? { ...prev, phase: 'ready' } : prev));
    }, fadeMs);
  }, []);

  const handleRetryBoot = useCallback(() => {
    clearIconCache();
    pendingBundleRef.current?.disposeIcons();
    pendingBundleRef.current = null;
    setBoot({
      phase: 'loading',
      progress: 0.02,
      stageText: 'Retrying kiosk supplies…',
      failedRequired: [],
    });
    setBootAttempt((n) => n + 1);
  }, []);

  const handleContinueAnyway = useCallback(() => {
    const bundle = pendingBundleRef.current;
    if (!bundle) return;
    void finalizeSceneMount(bundle, () => !mountedRef.current);
  }, [finalizeSceneMount]);

  useEffect(() => {
    if (!dayBanner) return;
    const tid = window.setTimeout(() => setDayBanner(null), 1500);
    return () => window.clearTimeout(tid);
  }, [dayBanner]);

  // Wire domain events & keyboard controls once
  useEffect(() => {
    mountedRef.current = true;

    const unsubEvents = gameStore.subscribeEvents((ev) => {
      soundEngine.handleEvent(ev);
      if (ev.type === 'day:started') {
        const cur = gameStore.getState();
        setDayBanner({ key: Date.now(), day: ev.day, tempC: cur.outdoorTempC });
      }
      if (ev.type === 'settings:changed') {
        soundEngine.updateSettings(gameStore.getState().settings);
      }
      if (ev.type === 'save:dirty') {
        saveRepoRef.current?.markDirty();
        saveRepoRef.current?.flushDirtySave();
      }
      if (ev.type === 'day:completed') {
        gameStore.dispatch({ type: 'UPDATE_LEADERBOARD_STATUS', status: 'submitting' });
        void submitLeaderboardScore({
          score: ev.summary.totalEarnings,
          duration: ev.summary.dayDurationSec,
          metadata: {
            day: ev.summary.day,
            served: ev.summary.travelersServed,
            excellent: ev.summary.excellentCount,
          },
        }).then((res) => {
          if (res.accepted) {
            gameStore.dispatch({
              type: 'UPDATE_LEADERBOARD_STATUS',
              status: 'accepted',
              rank: res.rank,
            });
          } else if (res.skippedOffline) {
            gameStore.dispatch({
              type: 'UPDATE_LEADERBOARD_STATUS',
              status: 'skipped',
              message: res.reason ?? null,
            });
          } else {
            gameStore.dispatch({
              type: 'UPDATE_LEADERBOARD_STATUS',
              status: 'error',
              message: res.reason ?? null,
            });
          }
        });
      }
    });

    const unsubKeys = attachKeyboardControls({
      onCommand: (cmd) => dispatch(cmd),
      getTopScreen: () => topScreen(gameStore.getState().screenStack),
      onUnlockAudio: () => soundEngine.unlock(),
    });

    return () => {
      mountedRef.current = false;
      unsubEvents();
      unsubKeys();
      sceneRef.current?.dispose();
      sceneRef.current = null;
      pendingBundleRef.current?.disposeIcons();
      pendingBundleRef.current = null;
    };
  }, [dispatch]);

  // Deterministic Load-All-Assets-First boot sequence
  useEffect(() => {
    let cancelled = false;
    let unsubLifecycles: (() => void) | null = null;
    let activeBundle: PreloadedAssetBundle | null = null;

    const runBoot = async () => {
      // 1. Initialize RUN.world platform FIRST so CDN resolution & storage never race
      const ctx = await initPlatform();
      if (cancelled) return;
      gameStore.dispatch({ type: 'SET_MOBILE', isMobile: ctx.isMobile });

      const repo = new SaveRepository(createBackend(ctx.isRunHost));
      repo.bindStateProvider(() => gameStore.getState());
      saveRepoRef.current = repo;

      // 2. Load ALL assets + hydrate cloud save in parallel
      const [bundle, loadedSave] = await Promise.all([
        preloadAllAssets({
          isCancelled: () => cancelled,
          onProgress: (p) => {
            if (cancelled) return;
            setBoot((prev) => ({
              ...prev,
              phase: 'loading',
              progress: Math.max(prev.progress, p.progress),
              stageText: p.stageText,
            }));
          },
        }),
        repo.load(),
      ]);

      if (cancelled) {
        bundle.disposeIcons();
        return;
      }

      activeBundle = bundle;
      pendingBundleRef.current = bundle;

      if (loadedSave) {
        gameStore.hydrate({
          profile: loadedSave.profile,
          currentDay: loadedSave.campaign.currentDay,
          bestDay: loadedSave.campaign.bestDay,
          settings: loadedSave.settings,
        });
        soundEngine.updateSettings(loadedSave.settings);
      }

      // 3. Subscribe RUN.world lifecycles (pause, resume, sleep, back button, device resize)
      unsubLifecycles = subscribeLifecycles({
        onPause: () => {
          if (topScreen(gameStore.getState().screenStack) === 'playing') {
            gameStore.dispatch({ type: 'PUSH_SCREEN', screen: 'pause' });
          } else {
            gameStore.dispatch({ type: 'SET_PAUSED', paused: true });
          }
          soundEngine.setPaused(true);
          repo.flushDirtySave();
        },
        onResume: () => {
          if (topScreen(gameStore.getState().screenStack) === 'playing') {
            gameStore.dispatch({ type: 'SET_PAUSED', paused: false });
          }
          soundEngine.setPaused(false);
        },
        onSleep: () => {
          repo.flushDirtySave();
          soundEngine.setPaused(true);
        },
        onAwake: () => {
          soundEngine.setPaused(false);
        },
        onQuit: () => {
          repo.flushDirtySave();
        },
        onBackButton: () => {
          const stack = gameStore.getState().screenStack;
          const active = topScreen(stack);
          if (active === 'title') {
            return false;
          }
          if (active === 'playing') {
            gameStore.dispatch({ type: 'PUSH_SCREEN', screen: 'pause' });
            return true;
          }
          if (stack.length > 1) {
            gameStore.dispatch({ type: 'POP_SCREEN' });
            return true;
          }
          return false;
        },
        onSafeAreaChanged: () => {
          // CSS vars --rundot-safe-area-* update automatically on :root
        },
        onDeviceChanged: () => {
          sceneRef.current?.handleResize();
        },
      });

      // 4. Pause on error screen if any required 3D model / texture / icon failed after retries
      if (bundle.stats.failedRequired.length > 0) {
        setBoot({
          phase: 'error',
          progress: 1,
          stageText: 'Some kiosk supplies failed to load.',
          failedRequired: bundle.stats.failedRequired,
        });
        return;
      }

      // 5. Mount KioskScene + warm up shaders & initial shadow bake before revealing TitleScreen
      await finalizeSceneMount(bundle, () => cancelled);
    };

    void runBoot();

    return () => {
      cancelled = true;
      unsubLifecycles?.();
      if (activeBundle && pendingBundleRef.current === activeBundle) {
        activeBundle.disposeIcons();
        pendingBundleRef.current = null;
      }
    };
  }, [bootAttempt, finalizeSceneMount]);

  const rootStyle = {
    '--ui-scale': String(state.settings.uiScale),
  } as React.CSSProperties;

  const isBootReady = boot.phase === 'ready';
  const showLoadingOverlay = boot.phase !== 'ready';

  const renderOverlayScreen = (screen: ScreenId, idx: number) => {
    const isTop = isBootReady && idx === state.screenStack.length - 1;
    const key = `${screen}-${idx}`;
    switch (screen) {
      case 'title':
        return <TitleScreen key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'morning-briefing':
        return <MorningBriefingScreen key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'pause':
        return <PauseMenuScreen key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'confirm-quit':
        return <ConfirmQuitDialog key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'credits':
        return <CreditsModal key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'restock':
        return <RestockModal key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'upgrades':
        return <UpgradeShopModal key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'recipes':
        return <RecipeBookModal key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'settings':
        return <SettingsModal key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'day-summary':
        return <DaySummaryModal key={key} state={state} onCommand={dispatch} isTop={isTop} />;
      case 'playing':
        return null;
    }
  };

  return (
    <div
      style={rootStyle}
      data-reduced-motion={state.settings.reducedMotion ? 'true' : 'false'}
      data-reduce-flashing={state.settings.reduceFlashing ? 'true' : 'false'}
      className="relative h-full w-full overflow-hidden bg-[#1a110c]"
    >
      {/* Real-Time 2.5D Hybrid Three.js Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden={!isBootReady || !isPlayingTop}
        className={`absolute inset-0 h-full w-full ${
          isBootReady && isPlayingTop ? '' : 'pointer-events-none'
        }`}
      />

      {/* Projected Floating Score Pops (subscribed to FeedbackSystem) */}
      {isBootReady && showHudLayer && <FloatingScorePops />}

      {/* Non-blocking 1.4s Torn-Paper Day Banner on shift start */}
      {isBootReady && dayBanner && isPlayingTop && (
        <div
          key={dayBanner.key}
          role="status"
          aria-live="polite"
          className="animate-day-banner pointer-events-none fixed left-1/2 top-5 z-30"
        >
          <TornParchmentCard pin="tack" className="px-6 py-1.5 text-center">
            <span className="font-display text-sm font-bold tracking-wide text-[#3d1b0a] sm:text-base">
              DAY {dayBanner.day} · {dayBanner.tempC}°C
            </span>
          </TornParchmentCard>
        </div>
      )}

      {/* Active Gameplay HUD Overlay (inert + aria-hidden whenever any overlay sits above it) */}
      {isBootReady && showHudLayer && (
        <div
          inert={!isPlayingTop}
          aria-hidden={!isPlayingTop}
          className="safe-overlay pointer-events-none fixed inset-0 z-20 flex h-full flex-col justify-between overflow-hidden"
        >
          {/* Top Row: Left Weather Tag | Wide Open Kiosk Center | Right Perforated Order Slip */}
          <div className="flex items-start justify-between gap-2">
            <div className="ui-scale-tl">
              <TopLeftPlaque
                state={state}
                onToggleMute={() =>
                  dispatch({ type: 'UPDATE_SETTINGS', partial: { muted: !state.settings.muted } })
                }
                onOpenMenu={() => dispatch({ type: 'PUSH_SCREEN', screen: 'pause' })}
              />
            </div>

            <div className="ui-scale-tr">
              <OrderClipboard state={state} onCommand={dispatch} />
            </div>
          </div>

          {/* Floating Notice Toast */}
          {state.notice && isPlayingTop && (
            <div
              key={state.notice.id}
              role="status"
              aria-live="polite"
              className={`animate-float-up pointer-events-none fixed left-1/2 top-[22%] z-30 rounded-full border-2 px-3.5 py-1 text-xs font-extrabold shadow-md ${
                state.notice.kind === 'reward'
                  ? 'border-[#e6b148] bg-[#fff4cf] text-[#4e2708]'
                  : state.notice.kind === 'error'
                    ? 'border-[#c4563a] bg-[#fce3db] text-[#7a2310]'
                    : 'border-[#c48d4e] bg-[#fdf1d7] text-[#4f2d14]'
              }`}
            >
              {state.notice.message}
            </div>
          )}

          {/* Ultra-Clean Bottom Bar: Low-Stock Alerts (hidden when healthy) | Heater · Crate · Shop · Wax Coin */}
          <div className="w-full">
            <BottomHudBar state={state} onCommand={dispatch} />
          </div>
        </div>
      )}

      {/* Screen Stack Layer (mounted only once loading screen finishes/fades out) */}
      {boot.phase === 'fading' || boot.phase === 'ready'
        ? state.screenStack.map((screen, idx) => renderOverlayScreen(screen, idx))
        : null}

      {/* Cozy Storybook Loading Screen covering boot until all assets + GPU warm-up complete */}
      {showLoadingOverlay && (
        <LoadingScreen
          progress={boot.progress}
          stageText={boot.stageText}
          fadingOut={boot.phase === 'fading'}
          failedRequired={boot.phase === 'error' ? boot.failedRequired : []}
          reducedMotion={state.settings.reducedMotion}
          onRetry={handleRetryBoot}
          onContinueAnyway={handleContinueAnyway}
        />
      )}
    </div>
  );
};

export default App;
