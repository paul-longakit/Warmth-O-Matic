import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { RESOURCE_META } from '../game/content/balance';
import { isInCozyZone } from '../game/domain/HeatingSystem';
import { getLowStockResources, isLowStock } from '../game/domain/InventorySystem';
import type { GameCommand, GameState, ResourceId } from '../game/types';
import { GameIcon, resourceToIcon, WaxSealBadge } from './PaperSvg';

interface Props {
  state: GameState;
  onCommand: (cmd: GameCommand) => void;
}

const TRACKED_RESOURCES: ResourceId[] = [
  'cups',
  'cocoa',
  'milk',
  'cider',
  'marshmallows',
  'cinnamon',
  'fuel',
];

export const BottomHudBar: React.FC<Props> = React.memo(({ state, onCommand }) => {
  const lowList = getLowStockResources(state.inventory);
  const cozy = isInCozyZone(state.streetHeaterPct);
  const heaterPct = Math.round(state.streetHeaterPct);

  return (
    <div className="compact-bottom-bar pointer-events-auto flex w-full items-end justify-between gap-2">
      {/* Left: HIDDEN when stock is healthy! Only low-stock alert chips (<= 25%) */}
      <div className="ui-scale-bl flex flex-wrap items-center gap-1">
        {TRACKED_RESOURCES.filter((id) => isLowStock(state.inventory[id])).map((id) => {
          const entry = state.inventory[id];
          const meta = RESOURCE_META[id];
          const val = meta.isPercent ? `${Math.round(entry.amount)}%` : `${Math.floor(entry.amount)}`;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'restock' })}
              aria-label={`Low ${meta.label}: ${val}. Restock`}
              title={`Low ${meta.label}: ${val}`}
              className="cozy-btn paper-drop flex items-center gap-1 rounded-full border-2 border-[#b84622] bg-[#fce0d1] px-2 py-1 text-[10px] font-extrabold text-[#75200c]"
            >
              <AlertTriangle className="h-3 w-3 shrink-0 text-[#b84622]" aria-hidden="true" />
              <GameIcon name={resourceToIcon(id)} className="h-3.5 w-3.5" />
              <span>{val}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Just 3 ultra-clean paper/wax controls */}
      <div className="ui-scale-br flex shrink-0 items-center gap-2">
        {/* 1. Heater flame pill */}
        <button
          type="button"
          onClick={() => onCommand({ type: 'CRANK_HEATER' })}
          aria-label={`Crank heater, ${heaterPct} percent`}
          title={cozy ? `Cozy Zone (${heaterPct}%)` : `Cold! Crank heater (${heaterPct}%)`}
          className={`cozy-btn paper-drop flex items-center gap-1 rounded-full border-2 px-2.5 py-1 text-xs font-extrabold ${
            cozy
              ? 'border-[#b36a19] bg-[#fff0c4] text-[#4e2609]'
              : 'animate-gentle-pulse border-[#4b789c] bg-[#dceef8] text-[#1c405c]'
          }`}
        >
          <GameIcon name="heater" className="h-4.5 w-4.5" />
          <span>{heaterPct}%</span>
        </button>

        {/* 2. Icon-only Restock crate & Upgrades shop buttons (tap 3D Wall Recipe Board for Recipes!) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'restock' })}
            aria-label={`Restock${lowList.length > 0 ? `, ${lowList.length} low` : ''}`}
            title="Restock"
            className={`cozy-btn paper-drop relative flex h-9 w-9 items-center justify-center rounded-xl border-2 ${
              lowList.length > 0
                ? 'border-[#b84622] bg-[#fbe0d1]'
                : 'border-[#7a4d26] bg-[#faf0d7]'
            }`}
          >
            <GameIcon name="crate" className="h-5 w-5" />
            {lowList.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-[#59160a] bg-[#d14a28] px-1 text-[9px] font-black text-white">
                {lowList.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'upgrades' })}
            aria-label="Upgrades"
            title="Upgrades"
            className="cozy-btn paper-drop flex h-9 w-9 items-center justify-center rounded-xl border-2 border-[#a8701d] bg-[#fff1c9]"
          >
            <GameIcon name="shop" className="h-5 w-5" />
          </button>
        </div>

        {/* 3. Wax-Seal Coin Tag with non-overlapping Lv.N badge */}
        <div
          className="flex items-center gap-1"
          aria-label={`${state.profile.coins} coins, Level ${state.profile.level}`}
        >
          <WaxSealBadge tone="amber" className="h-10 w-10">
            <span className="flex flex-col items-center leading-none text-[#fff8e3]">
              <GameIcon name="coin" className="h-3.5 w-3.5" />
              <span className="mt-0.5 text-[10px] font-black drop-shadow-xs">
                {state.profile.coins}
              </span>
            </span>
          </WaxSealBadge>
          <span className="paper-drop rounded-full border border-[#734822] bg-[#faf0d7] px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none text-[#47250e]">
            Lv.{state.profile.level}
          </span>
        </div>
      </div>
    </div>
  );
});
BottomHudBar.displayName = 'BottomHudBar';
