import React from 'react';
import { AlertCircle, CheckCircle2, Sparkles, Thermometer, XCircle } from 'lucide-react';
import { computeQualityForecast } from '../game/domain/QualitySystem';
import type { GameState } from '../game/types';

interface Props {
  state: GameState;
}

export const QualityForecastCard: React.FC<Props> = ({ state }) => {
  const order = state.activeOrder;
  if (!order || order.status === 'served' || order.status === 'expired' || !order.drink.hasCup) {
    return null;
  }

  const forecast = computeQualityForecast(order);
  if (!forecast) return null;

  return (
    <div
      className="pointer-events-none cozy-parchment cozy-rivets compact-hide-short w-[200px] rounded-xl px-2.5 py-1.5 text-[11px] text-[#321b0f] shadow-md"
      aria-live="polite"
    >
      <div className="text-[9px] font-extrabold uppercase tracking-widest text-[#7a4b26]">
        Quality Forecast
      </div>
      <div className="mt-1 flex flex-col gap-0.5 font-extrabold">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[#5a371e]">
            <Thermometer className="h-3 w-3 text-[#b5481c]" aria-hidden="true" />
            Temp
          </span>
          <span className="text-[#361b0c]">{forecast.temperatureLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[#5a371e]">
            {forecast.recipeMatch === 'Correct' ? (
              <CheckCircle2 className="h-3 w-3 text-[#2d6e38]" aria-hidden="true" />
            ) : forecast.recipeMatch === 'Incorrect' ? (
              <XCircle className="h-3 w-3 text-[#9e2e19]" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-3 w-3 text-[#995c0e]" aria-hidden="true" />
            )}
            Recipe
          </span>
          <span className="text-[#361b0c]">{forecast.recipeMatch}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[#5a371e]">
            <Sparkles className="h-3 w-3 text-[#8f4c1a]" aria-hidden="true" />
            Craft
          </span>
          <span className="text-[#361b0c]">{forecast.presentation}</span>
        </div>
      </div>
    </div>
  );
};
