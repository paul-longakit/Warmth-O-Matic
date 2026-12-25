import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { TornParchmentCard } from './PaperSvg';

export interface LoadingScreenProps {
  progress: number; // 0..1
  stageText: string;
  fadingOut?: boolean;
  failedRequired?: string[];
  reducedMotion?: boolean;
  onRetry?: () => void;
  onContinueAnyway?: () => void;
}

const SNOW_SPECKS: ReadonlyArray<{ left: string; delay: string; dur: string; size: number; opacity: number }> = [
  { left: '6%', delay: '0s', dur: '7.5s', size: 4, opacity: 0.48 },
  { left: '14%', delay: '-2.1s', dur: '9.2s', size: 3, opacity: 0.36 },
  { left: '23%', delay: '-4.4s', dur: '6.8s', size: 5, opacity: 0.52 },
  { left: '34%', delay: '-1.2s', dur: '8.4s', size: 3, opacity: 0.34 },
  { left: '46%', delay: '-3.6s', dur: '7.9s', size: 4, opacity: 0.44 },
  { left: '58%', delay: '-0.8s', dur: '9.6s', size: 3, opacity: 0.32 },
  { left: '67%', delay: '-5.2s', dur: '7.1s', size: 5, opacity: 0.5 },
  { left: '78%', delay: '-2.7s', dur: '8.8s', size: 4, opacity: 0.4 },
  { left: '88%', delay: '-1.6s', dur: '7.4s', size: 3, opacity: 0.38 },
  { left: '94%', delay: '-4.0s', dur: '9.0s', size: 4, opacity: 0.46 },
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  progress,
  stageText,
  fadingOut = false,
  failedRequired = [],
  reducedMotion = false,
  onRetry,
  onContinueAnyway,
}) => {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  const hasCriticalFailure = failedRequired.length > 0;

  return (
    <div
      role={hasCriticalFailure ? 'alertdialog' : 'status'}
      aria-live={hasCriticalFailure ? 'assertive' : 'polite'}
      aria-label="Loading Warmth-O-Matic"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden p-5 transition-opacity ${
        reducedMotion ? 'duration-0' : 'duration-300'
      } ${fadingOut ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
      style={{
        background:
          'radial-gradient(ellipse at 50% 44%, #4f2a15 0%, #2a170e 48%, #140c08 100%)',
      }}
    >
      {/* Ambient hearth glow halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[380px] w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,180,82,0.22)_0%,rgba(214,120,44,0.08)_45%,transparent_72%)]"
      />

      {/* Gentle winter snowfall specks */}
      {!reducedMotion && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {SNOW_SPECKS.map((s, idx) => (
            <span
              key={idx}
              className="animate-loader-snow absolute -top-3 rounded-full bg-[#e9f4ff]"
              style={{
                left: s.left,
                width: `${s.size}px`,
                height: `${s.size}px`,
                opacity: s.opacity,
                animationDelay: s.delay,
                animationDuration: s.dur,
              }}
            />
          ))}
        </div>
      )}

      {/* Torn-parchment crest card */}
      <div className="relative z-10 w-full max-w-[380px]">
        <TornParchmentCard pin="tack" className="px-6 py-6 text-center text-[#321b0f] sm:px-8 sm:py-7">
          {/* Steaming copper/cream mug emblem */}
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center" aria-hidden="true">
            <svg viewBox="0 0 64 64" className="h-16 w-16">
              {/* Steam wisps */}
              <path
                d="M24 19 C22 14, 27 11, 24 6"
                fill="none"
                stroke="#b07644"
                strokeWidth="2.6"
                strokeLinecap="round"
                className={reducedMotion ? '' : 'animate-loader-steam'}
              />
              <path
                d="M32 17 C30 12, 35 9, 32 4"
                fill="none"
                stroke="#c78a4e"
                strokeWidth="2.6"
                strokeLinecap="round"
                className={reducedMotion ? '' : 'animate-loader-steam-delay'}
              />
              <path
                d="M40 19 C38 14, 43 11, 40 6"
                fill="none"
                stroke="#b07644"
                strokeWidth="2.4"
                strokeLinecap="round"
                className={reducedMotion ? '' : 'animate-loader-steam'}
              />
              {/* Handle */}
              <path
                d="M46 28 H50 C55 28 55 44 49 44 H45"
                fill="none"
                stroke="#5c2f14"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              {/* Saucer shadow */}
              <ellipse cx="32" cy="54" rx="20" ry="4" fill="#c9ab7e" />
              {/* Mug body */}
              <path
                d="M16 25 H46 V43 C46 49 41 53 31 53 C21 53 16 49 16 43 Z"
                fill="#b8442a"
                stroke="#4a1d0c"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              {/* Nordic cream band */}
              <rect x="17.5" y="34" width="27" height="5" rx="1" fill="#f7e7c6" opacity="0.9" />
              {/* Hot cocoa rim */}
              <ellipse cx="31" cy="25" rx="15" ry="4.2" fill="#f6ead2" stroke="#4a1d0c" strokeWidth="2.4" />
              <ellipse cx="31" cy="25" rx="11.5" ry="2.6" fill="#5b2c14" />
              {/* Marshmallow puffs */}
              <circle cx="27" cy="24.6" r="2.1" fill="#fffaf0" />
              <circle cx="33" cy="24.2" r="2.2" fill="#fffaf0" />
              <circle cx="30" cy="25.5" r="1.8" fill="#fff4e0" />
            </svg>
          </div>

          <h1 className="font-display text-2xl font-bold leading-tight tracking-tight text-[#3d1b0a] sm:text-3xl">
            Warmth-O-Matic
          </h1>
          <p className="mt-1 text-xs font-bold text-[#6e4626]">
            Winter Cocoa &amp; Cider Kiosk
          </p>

          {!hasCriticalFailure ? (
            <div className="mt-5">
              {/* Brass-framed progress bar */}
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-label="Asset loading progress"
                className="relative h-4 w-full overflow-hidden rounded-full border-2 border-[#6e401b] bg-[#dfcaa2] shadow-[inset_0_2px_4px_rgba(40,18,6,0.28)]"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#b85a1c] via-[#de8e2d] to-[#f7d370] transition-all duration-200 ease-out"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-extrabold text-[#5a3519]">
                <span className="truncate">{stageText}</span>
                <span className="shrink-0 tabular-nums text-[#3d1b0a]">{pct}%</span>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-xl border border-[#c4563a] bg-[#fce3db] p-3 text-left text-xs text-[#691c0c]">
              <div className="flex items-center gap-1.5 font-extrabold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#b84622]" aria-hidden="true" />
                <span>Some kiosk supplies could not load</span>
              </div>
              <p className="mt-1 text-[11px] font-semibold text-[#7a2a16]">
                {failedRequired.length} required asset{failedRequired.length === 1 ? '' : 's'} failed (
                {failedRequired.slice(0, 2).join(', ')}
                {failedRequired.length > 2 ? ', …' : ''}).
              </p>
              <div className="mt-3 flex gap-2">
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="cozy-btn cozy-cta flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry Loading
                  </button>
                )}
                {onContinueAnyway && (
                  <button
                    type="button"
                    onClick={onContinueAnyway}
                    className="cozy-btn cozy-brass flex items-center justify-center rounded-xl px-3 py-2 text-xs font-extrabold"
                  >
                    Continue
                  </button>
                )}
              </div>
            </div>
          )}
        </TornParchmentCard>
      </div>
    </div>
  );
};
