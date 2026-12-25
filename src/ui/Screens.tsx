import React from 'react';
import {
  BookOpen,
  CloudSnow,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Settings,
  Sun,
  ThermometerSnowflake,
  Users,
  X,
} from 'lucide-react';
import { AUDIO_CREDITS } from '../game/audio/audioCredits';
import { WEATHER_BLIZZARD_GUSTS } from '../game/content/weather';
import type { GameCommand, GameState } from '../game/types';
import { FocusTrap } from './FocusTrap';
import { TornParchmentCard } from './PaperSvg';

interface ScreenProps {
  state: GameState;
  onCommand: (cmd: GameCommand) => void;
  isTop: boolean;
}

export const TitleScreen: React.FC<ScreenProps> = ({ onCommand, isTop }) => (
  <div
    inert={!isTop}
    aria-hidden={!isTop}
    className={`absolute inset-0 z-30 flex flex-col items-center justify-end px-4 pb-5 pt-3 sm:pb-7 ${
      isTop ? 'pointer-events-auto' : 'pointer-events-none'
    }`}
  >
    {/* Subtle corner vignette — live 3D kiosk & mushroom travelers completely open */}
    <div
      className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center_40%,transparent_46%,rgba(16,8,4,0.38)_100%)]"
      aria-hidden="true"
    />

    <FocusTrap
      active={isTop}
      ariaLabel="Warmth-O-Matic main menu"
      className="relative flex h-full w-full flex-col items-center justify-end"
    >
      {/* Tiny corner paper tabs for Settings & Credits */}
      <div className="absolute right-1 top-1 flex items-center gap-1.5 sm:right-2 sm:top-2">
        <button
          type="button"
          onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'settings' })}
          aria-label="Settings"
          title="Settings"
          className="cozy-btn paper-drop flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#734822] bg-[#faf0d7] text-[#3f1c0b]"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'credits' })}
          aria-label="Credits"
          title="Credits"
          className="cozy-btn paper-drop flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#734822] bg-[#faf0d7] text-[#3f1c0b]"
        >
          <ScrollText className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Minimal Torn-Paper Crest + Single Big Instant-Play CTA */}
      <div className="ui-scale-center flex flex-col items-center gap-2.5 text-center">
        <TornParchmentCard pin="tape" className="px-7 py-2.5 sm:px-10 sm:py-3">
          <h1 className="font-display text-2xl font-bold leading-none tracking-tight text-[#3d1b0a] sm:text-4xl">
            Warmth-O-Matic
          </h1>
        </TornParchmentCard>

        <button
          type="button"
          data-autofocus="true"
          onClick={() => onCommand({ type: 'BEGIN_SHIFT' })}
          className="cozy-btn cozy-cta flex items-center justify-center gap-2 rounded-2xl px-9 py-3 font-display text-lg font-bold shadow-xl sm:text-xl"
        >
          <Play className="h-5 w-5 fill-current" aria-hidden="true" />
          Open Kiosk
        </button>
      </div>
    </FocusTrap>
  </div>
);

export const MorningBriefingScreen: React.FC<ScreenProps> = ({ state, onCommand, isTop }) => {
  const weather = WEATHER_BLIZZARD_GUSTS;
  const canGoBack = state.screenStack.length > 1;

  return (
    <div
      inert={!isTop}
      aria-hidden={!isTop}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#140a05]/58 p-4"
    >
      <FocusTrap
        active={isTop}
        role="dialog"
        ariaModal={true}
        ariaLabel={`Day ${state.day} Briefing`}
        onBack={canGoBack ? () => onCommand({ type: 'POP_SCREEN' }) : undefined}
        className="ui-scale-center w-full max-w-[380px]"
      >
        <TornParchmentCard pin="tack" className="p-5 text-center text-[#321b0f]">
          <div className="inline-flex items-center gap-1 rounded-full border border-[#8f5e24] bg-[#ffe4a1] px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#663609]">
            <Sun className="h-3 w-3" aria-hidden="true" />
            Day {state.day}
          </div>
          <h2 className="mt-1.5 font-display text-2xl font-bold text-[#3f1c0b]">
            {weather.name}
          </h2>
          <div className="mt-3 flex justify-center gap-3 text-xs font-extrabold">
            <span className="flex items-center gap-1 rounded-lg bg-[#d8eaf5] px-2.5 py-1 text-[#1d415c]">
              <ThermometerSnowflake className="h-3.5 w-3.5" aria-hidden="true" />
              {weather.outdoorTempC}°C
            </span>
            <span className="flex items-center gap-1 rounded-lg bg-[#efe0bf] px-2.5 py-1 text-[#45240e]">
              <CloudSnow className="h-3.5 w-3.5" aria-hidden="true" />
              Gusty
            </span>
            <span className="flex items-center gap-1 rounded-lg bg-[#efe0bf] px-2.5 py-1 text-[#45240e]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {state.travelersTarget}
            </span>
          </div>
          <button
            type="button"
            data-autofocus="true"
            onClick={() => onCommand({ type: 'BEGIN_SHIFT' })}
            className="cozy-btn cozy-cta mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 font-display text-lg font-bold"
          >
            <Play className="h-4.5 w-4.5 fill-current" aria-hidden="true" />
            Open Shutter
          </button>
        </TornParchmentCard>
      </FocusTrap>
    </div>
  );
};

export const PauseMenuScreen: React.FC<ScreenProps> = ({ state, onCommand, isTop }) => (
  <div
    inert={!isTop}
    aria-hidden={!isTop}
    className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#140a05]/58 p-4"
  >
    <FocusTrap
      active={isTop}
      role="dialog"
      ariaModal={true}
      ariaLabel="Pause Menu"
      onBack={() => onCommand({ type: 'POP_SCREEN' })}
      className="ui-scale-center w-full max-w-[320px]"
    >
      <TornParchmentCard pin="tack" className="p-5 text-center text-[#321b0f]">
        <div className="inline-flex items-center gap-1 rounded-full border border-[#a17340] bg-[#ecd6af] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#663c18]">
          <Pause className="h-3 w-3" aria-hidden="true" />
          Paused
        </div>
        <h2 className="mt-1 font-display text-2xl font-bold text-[#3f1c0b]">
          Day {state.day}
        </h2>
        <p className="text-xs font-bold text-[#684326]">
          {state.travelersServedToday}/{state.travelersTarget} served · {state.profile.coins} coins
        </p>

        <div className="mt-3.5 flex flex-col gap-2">
          <button
            type="button"
            data-autofocus="true"
            onClick={() => onCommand({ type: 'POP_SCREEN' })}
            className="cozy-btn cozy-cta flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-extrabold"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            Resume
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'recipes' })}
              className="cozy-btn cozy-brass flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Recipes
            </button>

            <button
              type="button"
              onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'settings' })}
              className="cozy-btn cozy-brass flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Settings
            </button>
          </div>

          <button
            type="button"
            onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'confirm-quit' })}
            className="cozy-btn flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#b0583c] bg-[#f7d8ce] py-2 text-xs font-extrabold text-[#7d2410]"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Quit to Title
          </button>
        </div>
      </TornParchmentCard>
    </FocusTrap>
  </div>
);

export const ConfirmQuitDialog: React.FC<ScreenProps> = ({ state, onCommand, isTop }) => (
  <div
    inert={!isTop}
    aria-hidden={!isTop}
    className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#100703]/68 p-4"
  >
    <FocusTrap
      active={isTop}
      role="alertdialog"
      ariaModal={true}
      ariaLabel="Quit to Title confirmation"
      onBack={() => onCommand({ type: 'POP_SCREEN' })}
      className="ui-scale-center w-full max-w-[330px]"
    >
      <TornParchmentCard pin="tack" className="p-5 text-center text-[#321b0f]">
        <h2 className="font-display text-xl font-bold text-[#3f1c0b]">
          Close Kiosk?
        </h2>
        <p className="mt-1 text-xs font-bold text-[#5c3921]">
          {state.profile.coins} coins &amp; Day {state.day} upgrades stay saved.
        </p>
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            data-autofocus="true"
            onClick={() => onCommand({ type: 'POP_SCREEN' })}
            className="cozy-btn cozy-brass flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-extrabold"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onCommand({ type: 'QUIT_TO_TITLE' })}
            className="cozy-btn flex flex-1 items-center justify-center gap-1 rounded-xl border-2 border-[#6e1f0e] bg-gradient-to-b from-[#c75234] to-[#8f2e17] py-2 text-xs font-extrabold text-[#fff4ea]"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Quit
          </button>
        </div>
      </TornParchmentCard>
    </FocusTrap>
  </div>
);

export const CreditsModal: React.FC<ScreenProps> = ({ onCommand, isTop }) => (
  <div
    inert={!isTop}
    aria-hidden={!isTop}
    className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#140a05]/62 p-4"
    onClick={(e) => {
      if (e.target === e.currentTarget && isTop) {
        onCommand({ type: 'POP_SCREEN' });
      }
    }}
  >
    <FocusTrap
      active={isTop}
      role="dialog"
      ariaModal={true}
      ariaLabel="Credits and Audio Licenses"
      onBack={() => onCommand({ type: 'POP_SCREEN' })}
      className="ui-scale-center w-full max-w-[560px]"
    >
      <div className="cozy-parchment cozy-stitched ui-scrollable max-h-[84vh] overflow-y-auto rounded-2xl p-4 text-[#321b0f] sm:p-5">
        <div className="flex items-start justify-between gap-2 border-b border-dashed border-[#a67c4e] pb-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#3f1c0b]">
              Credits &amp; Licenses
            </h2>
          </div>
          <button
            type="button"
            data-autofocus="true"
            onClick={() => onCommand({ type: 'POP_SCREEN' })}
            className="cozy-btn rounded-lg border border-[#9a6e44] bg-[#ecd5ad] p-1.5 text-[#45230f]"
            aria-label="Close credits"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 space-y-2 text-xs">
          <div className="grid grid-cols-1 gap-1.5">
            {AUDIO_CREDITS.map((entry) => (
              <div
                key={entry.id}
                className="rounded-xl border border-[#b58c61] bg-[#fbf1da] px-3 py-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="font-display text-sm font-bold text-[#3e1c0b]">
                    {entry.title}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      entry.isProceduralFallback
                        ? 'bg-[#e6d5b8] text-[#5c3d22]'
                        : 'bg-[#d9ebd7] text-[#22542a]'
                    }`}
                  >
                    {entry.license}
                  </span>
                </div>
                <div className="text-[11px] font-bold text-[#5a371e]">
                  {entry.role} · {entry.author}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#b58c61] bg-[#f4e4c4] px-3 py-2 text-[11px] font-bold text-[#4a2b16]">
            Fraunces &amp; Nunito (OFL) · Lucide Icons (ISC) · Three.js r187 (MIT) · React 19
          </div>
        </div>
      </div>
    </FocusTrap>
  </div>
);
