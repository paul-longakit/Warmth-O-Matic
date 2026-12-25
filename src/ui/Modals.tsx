import React from 'react';
import {
  Check,
  Lock,
  MousePointerClick,
  Music,
  ScrollText,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { RESOURCE_META, RESOURCE_ORDER } from '../game/content/balance';
import { RECIPE_LIST } from '../game/content/recipes';
import { UPGRADE_LIST } from '../game/content/upgrades';
import { getLowStockResources, getRestockQuote } from '../game/domain/InventorySystem';
import { canPurchaseUpgrade } from '../game/domain/ProgressionSystem';
import type { GameCommand, GameState, RecipeId, UpgradeId } from '../game/types';
import { FocusTrap } from './FocusTrap';
import {
  GameIcon,
  recipeToIcon,
  resourceToIcon,
  TornParchmentCard,
  type GameIconName,
} from './PaperSvg';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  isTop: boolean;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({ title, subtitle, onClose, isTop, children }) => (
  <div
    inert={!isTop}
    aria-hidden={!isTop}
    className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#140a05]/58 p-3 sm:p-4"
    onClick={(e) => {
      if (e.target === e.currentTarget && isTop) onClose();
    }}
  >
    <FocusTrap
      active={isTop}
      role="dialog"
      ariaModal={true}
      ariaLabel={title}
      onBack={onClose}
      className="ui-scale-center w-full max-w-[560px]"
    >
      <div className="cozy-parchment cozy-stitched ui-scrollable max-h-[84vh] overflow-y-auto rounded-2xl p-4 text-[#321b0f] sm:p-5">
        <div className="flex items-center justify-between gap-2 border-b border-dashed border-[#a67c4e] pb-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display text-lg font-bold text-[#3f1c0b]">{title}</h2>
            {subtitle && <span className="text-xs font-extrabold text-[#7a4b26]">{subtitle}</span>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cozy-btn rounded-lg border border-[#9a6e44] bg-[#ecd5ad] p-1.5 text-[#45230f]"
            aria-label={`Close ${title}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-3">{children}</div>
      </div>
    </FocusTrap>
  </div>
);

interface ModalProps {
  state: GameState;
  onCommand: (c: GameCommand) => void;
  isTop?: boolean;
}

export const RestockModal: React.FC<ModalProps> = ({ state, onCommand, isTop = true }) => {
  const lowCount = getLowStockResources(state.inventory).length;
  return (
    <ModalShell
      title="Restock"
      subtitle={`${state.profile.coins} coins`}
      onClose={() => onCommand({ type: 'POP_SCREEN' })}
      isTop={isTop}
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {RESOURCE_ORDER.map((id) => {
          const entry = state.inventory[id];
          const meta = RESOURCE_META[id];
          const quote = getRestockQuote(state.inventory, id);
          const pct = Math.round((entry.amount / entry.capacity) * 100);
          return (
            <div
              key={id}
              className={`flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center ${
                pct <= 25 ? 'border-[#c4552e] bg-[#fae1d4]' : 'border-[#b58c61] bg-[#f9efd8]'
              }`}
            >
              <GameIcon name={resourceToIcon(id)} className="h-9 w-9" />
              <div className="text-xs font-extrabold leading-none text-[#3d1e0c]">
                {meta.isPercent
                  ? `${Math.round(entry.amount)}%`
                  : `${Math.floor(entry.amount)}/${entry.capacity}`}
              </div>
              <button
                type="button"
                disabled={quote.isFull || state.profile.coins < quote.cost}
                onClick={() => onCommand({ type: 'RESTOCK_RESOURCE', resourceId: id })}
                className="cozy-btn flex w-full items-center justify-center gap-1 rounded-lg bg-[#964a1f] px-2 py-1 text-[11px] font-extrabold text-[#fff4de]"
              >
                {quote.isFull ? (
                  'Full'
                ) : (
                  <>
                    +{quote.added}
                    {meta.unitLabel} · <GameIcon name="coin" className="h-3 w-3" /> {quote.cost}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
      {lowCount > 0 && (
        <button
          type="button"
          onClick={() => onCommand({ type: 'RESTOCK_ALL_LOW' })}
          className="cozy-btn cozy-cta mt-3 w-full rounded-xl py-2 text-xs font-extrabold"
        >
          Fill Low ({lowCount})
        </button>
      )}
    </ModalShell>
  );
};

function upgradeIcon(id: UpgradeId): GameIconName {
  switch (id) {
    case 'copper-boiler-coil':
      return 'cocoa';
    case 'tall-cup-stack':
    case 'auto-cup-feeder':
      return 'cup';
    case 'pantry-jars':
      return 'marshmallows';
    case 'brass-radiator':
    case 'fairy-lights':
      return 'heater';
    case 'knit-sleeve-basket':
      return 'sleeve';
  }
}

function upgradeStatBadge(id: UpgradeId): string {
  switch (id) {
    case 'copper-boiler-coil':
      return 'Faster Brew';
    case 'tall-cup-stack':
      return '+15 Cups';
    case 'pantry-jars':
      return '+15 Stock';
    case 'brass-radiator':
      return 'Slower Cool';
    case 'knit-sleeve-basket':
      return '+3 Tip Sleeve';
    case 'fairy-lights':
      return '+Patience';
    case 'auto-cup-feeder':
      return 'Auto Cup';
  }
}

export const UpgradeShopModal: React.FC<ModalProps> = ({ state, onCommand, isTop = true }) => (
  <ModalShell
    title="Upgrades"
    subtitle={`${state.profile.coins} coins · Lv.${state.profile.level}`}
    onClose={() => onCommand({ type: 'POP_SCREEN' })}
    isTop={isTop}
  >
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {UPGRADE_LIST.map((up) => {
        const owned = state.profile.purchasedUpgradeIds.includes(up.id);
        const check = canPurchaseUpgrade(state, up.id);
        return (
          <div
            key={up.id}
            className={`flex flex-col items-center justify-between gap-1.5 rounded-xl border p-2.5 text-center ${
              owned ? 'border-[#5a9461] bg-[#e5f0e2]' : 'border-[#b58c61] bg-[#f9efd8]'
            }`}
          >
            <GameIcon name={upgradeIcon(up.id)} className="h-9 w-9" />
            <div>
              <div className="font-display text-xs font-bold leading-tight text-[#3e1e0c]">
                {up.name}
              </div>
              <span className="mt-0.5 inline-block rounded-full bg-[#e6d0a6] px-2 py-0.5 text-[9.5px] font-extrabold text-[#5c3618]">
                {upgradeStatBadge(up.id)}
              </span>
            </div>

            {owned ? (
              <div className="flex w-full items-center justify-center gap-1 rounded-lg bg-[#386f40] py-1 text-[11px] font-extrabold text-white">
                <Check className="h-3.5 w-3.5" aria-hidden="true" /> Done
              </div>
            ) : (
              <button
                type="button"
                disabled={!check.ok}
                onClick={() => onCommand({ type: 'PURCHASE_UPGRADE', upgradeId: up.id })}
                className="cozy-btn flex w-full items-center justify-center gap-1 rounded-lg bg-[#a8521c] py-1 text-[11px] font-extrabold text-[#fff4de]"
              >
                {check.ok ? (
                  <>
                    <GameIcon name="coin" className="h-3 w-3" /> {up.cost}
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" aria-hidden="true" /> {up.cost}
                  </>
                )}
              </button>
            )}
          </div>
        );
      })}
    </div>
  </ModalShell>
);

function recipeEquation(id: RecipeId): GameIconName[] {
  switch (id) {
    case 'rich-cocoa':
      return ['cup', 'cocoa', 'milk'];
    case 'deluxe-cocoa':
      return ['cup', 'cocoa', 'marshmallows', 'cinnamon'];
    case 'spiced-cider':
      return ['cup', 'cider', 'cinnamon'];
  }
}

export const RecipeBookModal: React.FC<ModalProps> = ({ onCommand, isTop = true }) => (
  <ModalShell
    title="Recipes"
    onClose={() => onCommand({ type: 'POP_SCREEN' })}
    isTop={isTop}
  >
    <div className="flex flex-col gap-2">
      {RECIPE_LIST.map((r) => {
        const eq = recipeEquation(r.id);
        return (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#b58c61] bg-[#f9efd8] px-3 py-2.5"
          >
            <div className="flex items-center gap-2">
              <GameIcon name={recipeToIcon(r.id)} className="h-8 w-8" />
              <span className="font-display text-sm font-bold text-[#3f1e0c]">{r.name}</span>
            </div>

            <div className="flex items-center gap-1">
              {eq.map((icon, i) => (
                <React.Fragment key={`${r.id}-${icon}-${i}`}>
                  {i > 0 && <span className="text-xs font-extrabold text-[#8a5a32]">+</span>}
                  <GameIcon name={icon} className="h-6 w-6" />
                </React.Fragment>
              ))}
              <span className="ml-2 flex items-center gap-0.5 rounded-full bg-[#ffe4a6] px-2 py-0.5 text-xs font-extrabold text-[#6b3609]">
                <GameIcon name="coin" className="h-3.5 w-3.5" /> {r.basePrice}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  </ModalShell>
);

export const SettingsModal: React.FC<ModalProps> = ({ state, onCommand, isTop = true }) => {
  const s = state.settings;

  return (
    <ModalShell
      title="Settings"
      onClose={() => onCommand({ type: 'POP_SCREEN' })}
      isTop={isTop}
    >
      <div className="space-y-2.5 text-xs font-bold">
        {/* Mute All */}
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-[#b58c61] bg-[#f8edd5] p-3">
          <span className="flex items-center gap-2 text-[#3c1e0c]">
            {s.muted ? (
              <VolumeX className="h-4 w-4 text-[#a33d20]" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#8c4e18]" aria-hidden="true" />
            )}
            <span>Mute All Audio</span>
          </span>
          <input
            type="checkbox"
            checked={s.muted}
            onChange={(e) => onCommand({ type: 'UPDATE_SETTINGS', partial: { muted: e.target.checked } })}
            className="h-4 w-4 accent-[#9c5124]"
          />
        </label>

        {/* 4 Independent Multi-Bus Audio Sliders */}
        <div className="rounded-xl border border-[#b58c61] bg-[#f8edd5] p-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Music className="h-3.5 w-3.5 text-[#8c4e18]" aria-hidden="true" /> Music
                </span>
                <span>{Math.round(s.musicVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.musicVolume}
                onChange={(e) =>
                  onCommand({ type: 'UPDATE_SETTINGS', partial: { musicVolume: Number(e.target.value) } })
                }
                className="cozy-slider w-full"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-[#8c4e18]" aria-hidden="true" /> SFX
                </span>
                <span>{Math.round(s.sfxVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.sfxVolume}
                onChange={(e) =>
                  onCommand({ type: 'UPDATE_SETTINGS', partial: { sfxVolume: Number(e.target.value) } })
                }
                className="cozy-slider w-full"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Wind className="h-3.5 w-3.5 text-[#386182]" aria-hidden="true" /> Ambience
                </span>
                <span>{Math.round(s.ambienceVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.ambienceVolume}
                onChange={(e) =>
                  onCommand({ type: 'UPDATE_SETTINGS', partial: { ambienceVolume: Number(e.target.value) } })
                }
                className="cozy-slider w-full"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <MousePointerClick className="h-3.5 w-3.5 text-[#8c4e18]" aria-hidden="true" /> UI
                </span>
                <span>{Math.round(s.uiVolume * 100)}%</span>
              </span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.uiVolume}
                onChange={(e) =>
                  onCommand({ type: 'UPDATE_SETTINGS', partial: { uiVolume: Number(e.target.value) } })
                }
                className="cozy-slider w-full"
              />
            </label>
          </div>
        </div>

        {/* Display & Comfort */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="flex flex-col gap-1 rounded-xl border border-[#b58c61] bg-[#f8edd5] p-3">
            <span className="flex justify-between">
              <span>Shake Strength</span>
              <span>{Math.round(s.shakeStrength * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={s.shakeStrength}
              onChange={(e) =>
                onCommand({ type: 'UPDATE_SETTINGS', partial: { shakeStrength: Number(e.target.value) } })
              }
              className="cozy-slider w-full"
            />
          </label>

          <label className="flex flex-col gap-1 rounded-xl border border-[#b58c61] bg-[#f8edd5] p-3">
            <span className="flex justify-between">
              <span>UI Scale</span>
              <span>{Math.round(s.uiScale * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.9}
              max={1.15}
              step={0.05}
              value={s.uiScale}
              onChange={(e) =>
                onCommand({ type: 'UPDATE_SETTINGS', partial: { uiScale: Number(e.target.value) } })
              }
              className="cozy-slider w-full"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#b58c61] bg-[#f8edd5] p-2.5">
            <span>Reduce Flashing</span>
            <input
              type="checkbox"
              checked={s.reduceFlashing}
              onChange={(e) =>
                onCommand({ type: 'UPDATE_SETTINGS', partial: { reduceFlashing: e.target.checked } })
              }
              className="h-4 w-4 accent-[#9c5124]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#b58c61] bg-[#f8edd5] p-2.5">
            <span>Reduced Motion</span>
            <input
              type="checkbox"
              checked={s.reducedMotion}
              onChange={(e) =>
                onCommand({ type: 'UPDATE_SETTINGS', partial: { reducedMotion: e.target.checked } })
              }
              className="h-4 w-4 accent-[#9c5124]"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'credits' })}
          className="cozy-btn cozy-brass flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold"
        >
          <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
          Credits &amp; Licenses
        </button>
      </div>
    </ModalShell>
  );
};

export const DaySummaryModal: React.FC<ModalProps> = ({ state, onCommand, isTop = true }) => {
  const sum = state.daySummary;
  if (!sum) return null;

  return (
    <div
      inert={!isTop}
      aria-hidden={!isTop}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#140a05]/62 p-4"
    >
      <FocusTrap
        active={isTop}
        role="dialog"
        ariaModal={true}
        ariaLabel={`Day ${sum.day} Summary`}
        className="ui-scale-center w-full max-w-[380px]"
      >
        <TornParchmentCard pin="tack" className="p-5 text-center text-[#321b0f]">
          <div className="text-[10px] font-extrabold uppercase tracking-widest text-[#7c4d26]">
            Day {sum.day} Complete
          </div>
          <div className="mt-1 flex items-center justify-center gap-1.5 font-display text-3xl font-bold text-[#8c520a]">
            <GameIcon name="coin" className="h-6 w-6" />
            <span>{sum.totalEarnings}</span>
          </div>

          <div className="mt-3 flex items-center justify-center gap-3 text-xs font-extrabold text-[#47250e]">
            <span className="flex items-center gap-0.5">
              <Star className="h-3.5 w-3.5 fill-[#f0ad28] text-[#8c540a]" aria-hidden="true" />
              {sum.excellentCount}
            </span>
            <span>Good {sum.goodCount}</span>
            <span>+{sum.comfortXpGained} XP</span>
          </div>

          {sum.leaderboardStatus === 'accepted' && (
            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#e8dcc4] px-2.5 py-0.5 text-[10px] font-extrabold text-[#54341e]">
              <Trophy className="h-3 w-3 text-[#9c610e]" aria-hidden="true" />
              Rank #{sum.leaderboardRank ?? '—'}
            </div>
          )}

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onCommand({ type: 'PUSH_SCREEN', screen: 'upgrades' })}
              aria-label="Open Upgrades"
              title="Upgrades"
              className="cozy-btn flex h-11 w-12 items-center justify-center rounded-xl border-2 border-[#a8701d] bg-[#fff1c9]"
            >
              <GameIcon name="shop" className="h-6 w-6" />
            </button>
            <button
              type="button"
              data-autofocus="true"
              onClick={() => onCommand({ type: 'START_NEXT_DAY' })}
              className="cozy-btn cozy-cta flex-1 rounded-xl py-2.5 font-display text-base font-bold"
            >
              Day {sum.day + 1}
            </button>
          </div>
        </TornParchmentCard>
      </FocusTrap>
    </div>
  );
};
