import React from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Flame,
  Heart,
  Sparkles,
  Star,
  Thermometer,
  Trash2,
  XCircle,
} from 'lucide-react';
import { CUSTOMER_ARCHETYPES } from '../game/content/customers';
import { RECIPES } from '../game/content/recipes';
import { getNextStep, getPatienceLabel } from '../game/domain/OrderSystem';
import { computeQualityForecast } from '../game/domain/QualitySystem';
import type { GameCommand, GameState, QualityBand, RecipeStepDefinition } from '../game/types';
import { GameIcon, KraftReceiptSlip, recipeToIcon, type GameIconName } from './PaperSvg';

interface Props {
  state: GameState;
  onCommand: (cmd: GameCommand) => void;
}

function stepMeta(step: RecipeStepDefinition): { icon: GameIconName; label: string } {
  switch (step.type) {
    case 'place-cup':
      return { icon: 'cup', label: 'Cup' };
    case 'add-ingredient':
      return { icon: 'cider', label: 'Cider' };
    case 'brew':
      return { icon: step.stationId === 'jar-cider' ? 'cider' : 'cocoa', label: 'Brew' };
    case 'add-topping':
      return { icon: 'marshmallows', label: 'Mallows' };
    case 'add-finish':
      return { icon: 'cinnamon', label: 'Spice' };
    case 'add-sleeve':
      return { icon: 'sleeve', label: 'Sleeve' };
    case 'serve':
      return { icon: 'deluxe', label: 'Serve' };
  }
}

function starCount(band: QualityBand): number {
  if (band === 'Excellent') return 3;
  if (band === 'Good') return 2;
  if (band === 'Okay') return 1;
  return 0;
}

function shortRecipeTitle(id: string): string {
  if (id === 'rich-cocoa') return 'Rich Cocoa';
  if (id === 'deluxe-cocoa') return 'Deluxe Cocoa';
  if (id === 'spiced-cider') return 'Spiced Cider';
  return id;
}

export const OrderClipboard: React.FC<Props> = React.memo(({ state, onCommand }) => {
  const order = state.activeOrder;
  const cust = state.activeCustomer;

  if (!order && !cust) {
    return (
      <div className="pointer-events-auto w-[176px] sm:w-[206px]">
        <KraftReceiptSlip className="compact-slip">
          <div className="flex items-center gap-2 py-1">
            <GameIcon name="cup" className="h-5 w-5 opacity-75" />
            <span className="font-display text-xs font-bold text-[#5a341b]">
              {state.needsRestock ? 'Restock!' : 'Next guest…'}
            </span>
          </div>
          {state.needsRestock && (
            <button
              type="button"
              onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'restock' })}
              className="cozy-btn cozy-cta mt-1 w-full rounded-lg px-2 py-1 text-[11px] font-extrabold"
            >
              Restock
            </button>
          )}
        </KraftReceiptSlip>
      </div>
    );
  }

  const recipe = order ? RECIPES[order.recipeId] : null;
  const nextStep = order ? getNextStep(order) : null;
  const isServed = cust?.state === 'reacting' || order?.status === 'served';
  const isExpired = cust?.state === 'disappointed' || order?.status === 'expired';
  const ev = isServed ? state.lastEvaluation : null;
  const stars = ev ? starCount(ev.band) : 0;

  const patienceRatio =
    order && order.patienceMaxMs > 0
      ? Math.max(0, Math.min(1, order.patienceRemainingMs / order.patienceMaxMs))
      : 1;
  const patienceLabel = getPatienceLabel(patienceRatio);
  const segments = 5;
  const litSegments = Math.max(0, Math.min(segments, Math.ceil(patienceRatio * segments)));

  const forecast =
    order && order.drink.hasCup && !isServed && !isExpired ? computeQualityForecast(order) : null;

  return (
    <div className="pointer-events-auto w-[184px] sm:w-[216px]">
      <KraftReceiptSlip className="compact-slip">
        {/* Header: Recipe Icon + Short Name + Redo button */}
        {recipe && order && (
          <div className="flex items-center justify-between gap-1.5 border-b border-dashed border-[#a37648] pb-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <GameIcon name={recipeToIcon(recipe.id)} className="h-6 w-6" />
              <span className="truncate font-display text-xs font-bold leading-tight text-[#3d1b0a] sm:text-[13px]">
                {shortRecipeTitle(recipe.id)}
              </span>
            </div>
            {order.drink.hasCup && !isServed && !isExpired && (
              <button
                type="button"
                onClick={() => onCommand({ type: 'DISCARD_CUP' })}
                aria-label="Redo cup"
                title="Redo cup"
                className="cozy-btn flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#9e5435] bg-[#f4d7c4] text-[#782610]"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Crisp 1–2 word Step Rows */}
        {order && !isServed && !isExpired && (
          <ul className="mt-1 flex flex-col gap-0.5">
            {order.steps.map((step) => {
              const done = order.completedStepIds.includes(step.id);
              const isNext = nextStep?.id === step.id;
              const isBrewing = step.type === 'brew' && order.drink.isBrewing;
              const brewPct = Math.round(order.drink.brewProgress * 100);
              const meta = stepMeta(step);

              return (
                <li key={step.id}>
                  <button
                    type="button"
                    disabled={done || isBrewing}
                    onClick={() => onCommand({ type: 'INTERACT_STATION', stationId: step.stationId })}
                    className={`cozy-btn compact-slip-step relative flex w-full items-center justify-between gap-1 overflow-hidden rounded-md px-1.5 py-0.5 text-left text-[11px] font-extrabold transition ${
                      done
                        ? 'text-[#396139] line-through opacity-75'
                        : isNext
                          ? 'border border-[#a85b16] bg-[#ffe08a] text-[#2d1405]'
                          : !step.required
                            ? 'text-[#873818]'
                            : 'text-[#422713]'
                    }`}
                  >
                    {isBrewing && (
                      <span
                        className="pointer-events-none absolute inset-y-0 left-0 bg-[#e09334]/45 transition-all duration-100"
                        style={{ width: `${brewPct}%` }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative flex min-w-0 items-center gap-1">
                      {done ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#2e733a]" aria-hidden="true" />
                      ) : (
                        <GameIcon name={meta.icon} className="h-3.5 w-3.5" />
                      )}
                      <span className="truncate">
                        {isBrewing ? `${brewPct}%` : meta.label}
                      </span>
                    </span>
                    {step.hotkey && !state.isMobile && !done && (
                      <kbd className="relative shrink-0 rounded border border-[#966d42] bg-[#fffaf0] px-1 text-[8.5px] font-extrabold text-[#47250e]">
                        {step.hotkey}
                      </kbd>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Perforated Seam */}
        <div className="my-1.5 border-t border-dashed border-[#996b3d]" aria-hidden="true" />

        {/* Mushroom-Folk Mood Tag / Quality Stamp / Serve Reaction */}
        {!isServed && !isExpired && order && (
          <div className="flex flex-col gap-1">
            {cust && (
              <div className="truncate font-display text-[10px] font-semibold italic text-[#5e381c]">
                {CUSTOMER_ARCHETYPES[cust.archetypeId].name}
              </div>
            )}
            {/* Colorblind-safe comfort meter: label + 5 heart pips */}
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[9.5px] font-extrabold text-[#57341a]">
                {patienceLabel}
              </span>
              <div
                className="flex items-center gap-0.5"
                role="meter"
                aria-label={`Comfort: ${patienceLabel}`}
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
                      className={`h-2.5 w-2.5 ${
                        filled ? fillClass : 'fill-[#d7c4a5] text-[#9b7e5f]'
                      }`}
                      aria-hidden="true"
                    />
                  );
                })}
              </div>
            </div>

            {/* Compact 3-icon Quality Stamp Strip (replaces separate QualityForecastCard!) */}
            {forecast && (
              <div
                className="flex items-center justify-between rounded-md bg-[#efe0bf] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#3c1e0c]"
                aria-live="polite"
              >
                <span className="flex items-center gap-0.5" title={`Temp: ${forecast.temperatureLabel}`}>
                  <Thermometer className="h-3 w-3 text-[#b5481c]" aria-hidden="true" />
                  {forecast.temperatureLabel}
                </span>
                <span className="flex items-center gap-0.5" title={`Recipe: ${forecast.recipeMatch}`}>
                  {forecast.recipeMatch === 'Correct' ? (
                    <CheckCircle2 className="h-3 w-3 text-[#2d6e38]" aria-hidden="true" />
                  ) : forecast.recipeMatch === 'Incorrect' ? (
                    <XCircle className="h-3 w-3 text-[#9e2e19]" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="h-3 w-3 text-[#995c0e]" aria-hidden="true" />
                  )}
                  <Sparkles className="h-3 w-3 text-[#8f4c1a]" aria-hidden="true" />
                  {forecast.presentation}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Celebratory Star-Stamp Reaction */}
        {ev && (
          <div className="rounded-lg border border-[#c88d2c] bg-[#fff5d4] px-2 py-1 text-center">
            <div className="flex items-center justify-center gap-0.5 text-[11px] font-extrabold text-[#5a2f09]">
              {Array.from({ length: 3 }).map((_, idx) => (
                <Star
                  key={idx}
                  className={`h-3 w-3 ${
                    idx < stars ? 'fill-[#f0ad28] text-[#8c540a]' : 'fill-[#e6d5b3] text-[#a68c64]'
                  }`}
                  aria-hidden="true"
                />
              ))}
              <span className="ml-0.5 font-display uppercase">{ev.band}!</span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-x-1.5 text-[10px] font-extrabold text-[#47240c]">
              <span>+{ev.totalPayout}</span>
              <span className="text-[#8f3818]">+{ev.comfortXp} XP</span>
              {ev.cozyZoneBonus && (
                <span className="flex items-center text-[#a84316]">
                  <Flame className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              )}
            </div>
          </div>
        )}

        {isExpired && (
          <div className="flex items-center justify-center gap-1 rounded-md bg-[#f7d9d0] px-1.5 py-1 text-[10px] font-extrabold text-[#7d2210]">
            <Heart className="h-3 w-3" aria-hidden="true" /> Left cold
          </div>
        )}
      </KraftReceiptSlip>
    </div>
  );
});
OrderClipboard.displayName = 'OrderClipboard';
