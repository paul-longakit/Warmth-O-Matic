import React from 'react';
import { CloudSnow, Pause, Volume2, VolumeX, Wind } from 'lucide-react';
import type { GameState } from '../game/types';
import { TornParchmentCard } from './PaperSvg';

interface Props {
  state: GameState;
  onToggleMute: () => void;
  onOpenMenu: () => void;
}

const MiniAnalogClock: React.FC<{ progress: number }> = ({ progress }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const totalMinutes = 7 * 60 + clamped * 10 * 60;
  const hourAngle = ((totalMinutes / 60) % 12) * 30;
  const minuteAngle = (totalMinutes % 60) * 6;

  return (
    <svg
      viewBox="0 0 36 36"
      className="h-7 w-7 shrink-0 sm:h-8 sm:w-8"
      role="img"
      aria-label={`Shift clock ${Math.round(clamped * 100)}%`}
    >
      <circle cx="18" cy="18" r="16.5" fill="#d9a13c" stroke="#4d2b0a" strokeWidth="1.5" />
      <circle cx="18" cy="18" r="13.2" fill="#fff8e8" stroke="#855a2c" strokeWidth="1" />
      {[0, 90, 180, 270].map((deg) => {
        const rad = (deg * Math.PI) / 180;
        return (
          <line
            key={deg}
            x1={18 + Math.sin(rad) * 10}
            y1={18 - Math.cos(rad) * 10}
            x2={18 + Math.sin(rad) * 12.2}
            y2={18 - Math.cos(rad) * 12.2}
            stroke="#4d2b12"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        );
      })}
      <line
        x1="18"
        y1="18"
        x2={18 + Math.sin((hourAngle * Math.PI) / 180) * 7}
        y2={18 - Math.cos((hourAngle * Math.PI) / 180) * 7}
        stroke="#361c0c"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <line
        x1="18"
        y1="18"
        x2={18 + Math.sin((minuteAngle * Math.PI) / 180) * 10}
        y2={18 - Math.cos((minuteAngle * Math.PI) / 180) * 10}
        stroke="#8c3615"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
      <circle cx="18" cy="18" r="1.8" fill="#a86a1f" />
    </svg>
  );
};

export const TopLeftPlaque: React.FC<Props> = React.memo(
  ({ state, onToggleMute, onOpenMenu }) => {
    const ratio = state.travelersServedToday / Math.max(1, state.travelersTarget);
    const progressPct = Math.min(100, Math.round(ratio * 100));
    const clockProgress = Math.min(1, ratio + ((state.dayElapsedMs % 60000) / 60000) * 0.04);

    return (
      <div className="pointer-events-auto flex items-start gap-1.5">
        <TornParchmentCard pin="tack" className="px-2.5 py-2 sm:px-3 sm:py-2">
          <div className="flex items-center gap-2">
            <MiniAnalogClock progress={clockProgress} />

            <div className="flex flex-col gap-0.5 leading-none">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs font-bold text-[#3f1c0b] sm:text-sm">
                  D{state.day}
                </span>
                <span
                  className={`flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                    state.isGustActive
                      ? 'bg-[#f4c9b8] text-[#85260f]'
                      : 'bg-[#d8eaf5] text-[#1e435e]'
                  }`}
                >
                  {state.isGustActive ? (
                    <Wind className="h-2.5 w-2.5 animate-pulse" aria-hidden="true" />
                  ) : (
                    <CloudSnow className="h-2.5 w-2.5" aria-hidden="true" />
                  )}
                  {state.outdoorTempC}°C
                </span>
              </div>

              <div className="mt-0.5 flex items-center gap-1.5">
                <div
                  className="h-2 w-16 overflow-hidden rounded-full border border-[#855c32] bg-[#d4bc96] sm:w-20"
                  role="progressbar"
                  aria-valuenow={state.travelersServedToday}
                  aria-valuemin={0}
                  aria-valuemax={state.travelersTarget}
                  aria-label="Travelers served today"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#cc6d24] to-[#f2c14e] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <span className="text-[10px] font-extrabold text-[#3c2213]" aria-live="polite">
                  {state.travelersServedToday}/{state.travelersTarget}
                </span>
              </div>
            </div>
          </div>
        </TornParchmentCard>

        {/* Compact icon-only circular paper buttons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Pause"
            title="Pause"
            className="cozy-btn paper-drop flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#734822] bg-[#faf0d7] text-[#3f1c0b]"
          >
            <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={state.settings.muted ? 'Unmute audio' : 'Mute audio'}
            aria-pressed={state.settings.muted}
            title={state.settings.muted ? 'Unmute' : 'Mute'}
            className="cozy-btn paper-drop flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#734822] bg-[#faf0d7] text-[#3f1c0b]"
          >
            {state.settings.muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#a1351b]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#6b4214]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    );
  },
);
TopLeftPlaque.displayName = 'TopLeftPlaque';
