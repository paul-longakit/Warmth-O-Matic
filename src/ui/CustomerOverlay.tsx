import React from 'react';
import { Clock, Flame, Heart, Sparkles, Star } from 'lucide-react';
import { CUSTOMER_ARCHETYPES } from '../game/content/customers';
import { getPatienceLabel } from '../game/domain/OrderSystem';
import type { GameState, QualityBand } from '../game/types';

interface Props {
  state: GameState;
}

function starCount(band: QualityBand): number {
  switch (band) {
    case 'Excellent':
      return 3;
    case 'Good':
      return 2;
    case 'Okay':
      return 1;
    default:
      return 0;
  }
}

export const CustomerOverlay: React.FC<Props> = ({ state }) => {
  const cust = state.activeCustomer;
  const order = state.activeOrder;
  if (!cust || !cust.lastLine) return null;

  const arch = CUSTOMER_ARCHETYPES[cust.archetypeId];
  const patienceRatio =
    order && order.patienceMaxMs > 0
      ? Math.max(0, Math.min(1, order.patienceRemainingMs / order.patienceMaxMs))
      : 1;
  const patienceLabel = getPatienceLabel(patienceRatio);
  const segments = 5;
  const litSegments = Math.max(0, Math.min(segments, Math.ceil(patienceRatio * segments)));

  const isServed = cust.state === 'reacting' || order?.status === 'served';
  const isExpired = cust.state === 'disappointed' || order?.status === 'expired';
  const ev = isServed ? state.lastEvaluation : null;
  const stars = ev ? starCount(ev.band) : 0;

  return (
    <div className="pointer-events-none flex flex-col items-end">
      <div className="cozy-parchment compact-customer-card relative w-[204px] rounded-2xl px-2.5 py-1.5 text-left shadow-xl sm:w-[248px] sm:px-3 sm:py-2">
        {/* Speech bubble pointer tail hinting toward customer in center window */}
        <span
          aria-hidden="true"
          className="absolute -left-2 top-4 h-3.5 w-3.5 rotate-45 border-b-2 border-l-2 border-[#6e4222] bg-[#f8ecd2]"
        />

        <div className="text-[9px] font-extrabold uppercase tracking-widest text-[#7a4b26]">
          {arch.name}
        </div>
        <p className="mt-0.5 font-display text-[12px] font-semibold leading-snug text-[#2f180b]">
          “{cust.lastLine}”
        </p>

        {/* Colorblind-safe comfort/patience meter: icon + text label + segmented hearts/pips */}
        {!isServed && !isExpired && order && (
          <div className="mt-1.5 flex items-center justify-between gap-1.5">
            <span className="flex items-center gap-1 text-[10px] font-extrabold text-[#4b2b16]">
              <Clock className="h-3 w-3 text-[#a65518]" aria-hidden="true" />
              {patienceLabel}
            </span>
            <div
              className="flex items-center gap-0.5"
              role="meter"
              aria-label={`Customer comfort: ${patienceLabel}`}
              aria-valuenow={litSegments}
              aria-valuemin={0}
              aria-valuemax={segments}
            >
              {Array.from({ length: segments }).map((_, i) => {
                const filled = i < litSegments;
                const fillClass =
                  patienceRatio >= 0.65
                    ? 'fill-[#3e8749] text-[#265c2e]'
                    : patienceRatio >= 0.35
                      ? 'fill-[#dfa032] text-[#7c510d]'
                      : 'fill-[#c8432b] text-[#701c0e]';
                return (
                  <Heart
                    key={i}
                    className={`h-3 w-3 transition-transform ${
                      filled ? fillClass : 'fill-[#d7c4a5] text-[#9b7e5f]'
                    }`}
                    aria-hidden="true"
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Celebratory star-stamp badge on serve */}
        {ev && (
          <div className="mt-1.5 rounded-xl border-2 border-[#c88d2c] bg-gradient-to-b from-[#fff6d6] to-[#f9e1a3] px-2 py-1.5 text-center shadow-inner">
            <div className="flex items-center justify-center gap-1 text-[11px] font-extrabold text-[#5a2f09]">
              <span className="flex items-center gap-0.5" aria-hidden="true">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Star
                    key={idx}
                    className={`h-3.5 w-3.5 ${
                      idx < stars
                        ? 'fill-[#f0ad28] text-[#8c540a]'
                        : 'fill-[#e6d5b3] text-[#a68c64]'
                    }`}
                  />
                ))}
              </span>
              <span className="font-display uppercase tracking-wide">{ev.band}!</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] font-extrabold text-[#47240c]">
              <span>+{ev.totalPayout} coins</span>
              {ev.tipBonus > 0 && (
                <span className="text-[#266331]">+{ev.tipBonus} tip</span>
              )}
              <span className="flex items-center gap-0.5 text-[#8f3818]">
                <Sparkles className="h-3 w-3" aria-hidden="true" />+{ev.comfortXp} XP
              </span>
              {ev.cozyZoneBonus && (
                <span className="flex items-center gap-0.5 text-[#a84316]">
                  <Flame className="h-3 w-3" aria-hidden="true" />Cozy
                </span>
              )}
            </div>
          </div>
        )}

        {isExpired && (
          <div className="mt-1.5 flex items-center justify-center gap-1 rounded-lg border border-[#b5553c] bg-[#f8dbd2] px-2 py-1 text-[10px] font-extrabold text-[#7d2210]">
            <Heart className="h-3 w-3" aria-hidden="true" /> Heading inside to warm up
          </div>
        )}
      </div>
    </div>
  );
};
