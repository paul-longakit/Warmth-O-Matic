import React, { useEffect, useState } from 'react';
import {
  Candy,
  Coins,
  Coffee,
  CupSoda,
  Flame,
  Fuel,
  Milk,
  Package,
  Sparkles,
  Store,
  Wine,
} from 'lucide-react';
import { resolveCdnAssetUrl } from '../sdk/rundot';
import type { RecipeId, ResourceId } from '../game/types';
import { getIconCdnPath, type GameIconName } from './iconManifest';

export type { GameIconName };

const iconUrlCache = new Map<GameIconName, string>();

export function hydrateIconCache(urls: Partial<Record<GameIconName, string>>): void {
  for (const [name, url] of Object.entries(urls) as Array<[GameIconName, string | undefined]>) {
    if (url) {
      iconUrlCache.set(name, url);
    }
  }
}

export function clearIconCache(): void {
  iconUrlCache.clear();
}

export function resourceToIcon(id: ResourceId): GameIconName {
  switch (id) {
    case 'cups':
      return 'cup';
    case 'cocoa':
      return 'cocoa';
    case 'milk':
      return 'milk';
    case 'cider':
      return 'cider';
    case 'marshmallows':
      return 'marshmallows';
    case 'cinnamon':
      return 'cinnamon';
    case 'fuel':
      return 'fuel';
  }
}

export function recipeToIcon(id: RecipeId): GameIconName {
  switch (id) {
    case 'rich-cocoa':
      return 'cocoa';
    case 'deluxe-cocoa':
      return 'deluxe';
    case 'spiced-cider':
      return 'cider';
  }
}

function FallbackIcon({ name, className }: { name: GameIconName; className: string }) {
  switch (name) {
    case 'cup':
      return <CupSoda className={className} aria-hidden="true" />;
    case 'cocoa':
    case 'deluxe':
      return <Coffee className={className} aria-hidden="true" />;
    case 'cider':
      return <Wine className={className} aria-hidden="true" />;
    case 'marshmallows':
      return <Candy className={className} aria-hidden="true" />;
    case 'cinnamon':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'milk':
      return <Milk className={className} aria-hidden="true" />;
    case 'fuel':
      return <Fuel className={className} aria-hidden="true" />;
    case 'sleeve':
    case 'heater':
      return <Flame className={className} aria-hidden="true" />;
    case 'coin':
      return <Coins className={className} aria-hidden="true" />;
    case 'crate':
      return <Package className={className} aria-hidden="true" />;
    case 'shop':
      return <Store className={className} aria-hidden="true" />;
  }
}

export const GameIcon: React.FC<{
  name: GameIconName;
  alt?: string;
  className?: string;
}> = React.memo(({ name, alt = '', className = 'h-5 w-5' }) => {
  const cachedInitial = iconUrlCache.get(name) ?? null;
  const [failed, setFailed] = useState(false);
  const [src, setSrc] = useState<string | null>(cachedInitial);

  useEffect(() => {
    setFailed(false);
    const cached = iconUrlCache.get(name);
    if (cached) {
      setSrc(cached);
      return;
    }
    let cancelled = false;
    setSrc(null);
    void resolveCdnAssetUrl(getIconCdnPath(name))
      .then((url) => {
        if (!url) return;
        iconUrlCache.set(name, url);
        if (!cancelled) {
          setFailed(false);
          setSrc(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  if (failed || !src) {
    return <FallbackIcon name={name} className={className} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      aria-hidden={alt === ''}
      draggable={false}
      decoding="sync"
      onError={() => setFailed(true)}
      className={`${className} shrink-0 select-none object-contain`}
    />
  );
});
GameIcon.displayName = 'GameIcon';

/**
 * Hand-torn deckle-edge parchment card (pure static inline SVG — zero live feTurbulence filters).
 */
export const TornParchmentCard: React.FC<{
  pin?: 'tack' | 'tape' | 'none';
  tone?: 'cream' | 'alert' | 'kraft';
  className?: string;
  children: React.ReactNode;
}> = ({ pin = 'none', tone = 'cream', className = '', children }) => {
  const fill =
    tone === 'alert' ? '#fbe0d1' : tone === 'kraft' ? '#edd6ad' : '#faf0d7';
  const edge =
    tone === 'alert' ? '#b84b26' : tone === 'kraft' ? '#8c5d32' : '#7d522c';

  return (
    <div className={`paper-drop relative ${className}`}>
      <svg
        viewBox="0 0 240 120"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <path
          d="M5,4 L24,2 L48,5 L78,2 L112,4 L145,2 L180,5 L212,2 L236,5 L238,24 L235,52 L238,84 L235,114 L214,117 L182,114 L146,118 L112,114 L76,117 L44,114 L12,117 L4,113 L2,86 L5,56 L2,28 Z"
          fill={fill}
          stroke={edge}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {/* Faint static paper fiber strokes */}
        <line x1="18" y1="30" x2="222" y2="30" stroke="#9e7448" strokeOpacity="0.12" strokeWidth="1" />
        <line x1="18" y1="62" x2="222" y2="62" stroke="#9e7448" strokeOpacity="0.10" strokeWidth="1" />
        <line x1="18" y1="92" x2="222" y2="92" stroke="#9e7448" strokeOpacity="0.12" strokeWidth="1" />
      </svg>

      {pin === 'tack' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 left-1/2 z-10 h-3.5 w-3.5 -translate-x-1/2 rounded-full border border-[#4c2808] bg-[radial-gradient(circle_at_35%_35%,#fae193_0%,#c7892a_58%,#6e410d_100%)] shadow-sm"
        />
      )}

      {pin === 'tape' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 left-1/2 z-10 h-3.5 w-12 -translate-x-1/2 -rotate-2 rounded-[2px] border border-[#c4a875]/60 bg-[#f7ebd0]/85 shadow-xs"
        />
      )}

      <div className="relative z-[1]">{children}</div>
    </div>
  );
};

/**
 * Perforated serrated-bottom kraft-cream cafe order slip with antique brass hanging clip.
 */
export const KraftReceiptSlip: React.FC<{
  className?: string;
  children: React.ReactNode;
}> = ({ className = '', children }) => (
  <div className={`paper-drop relative flex flex-col ${className}`}>
    {/* Hanging brass clip */}
    <div className="pointer-events-none relative z-10 -mb-2 flex justify-center" aria-hidden="true">
      <div className="cozy-brass-clip flex h-4.5 w-14 items-center justify-center rounded-t-lg rounded-b-sm">
        <div className="h-1.5 w-6 rounded-full border border-[#5b340c] bg-[#3f2209]/65" />
      </div>
    </div>

    <div className="receipt-clip relative rounded-t-xl border-2 border-b-0 border-[#734822] bg-[#faf0d7] px-2.5 pb-4 pt-2.5 text-[#321b0f]">
      {/* Faint static ruled café lines */}
      <div className="receipt-ruled pointer-events-none absolute inset-x-2 top-8 bottom-4" aria-hidden="true" />
      <div className="relative z-[1]">{children}</div>
    </div>
  </div>
);

/**
 * Scalloped crimson/amber wax-seal medallion SVG (coins & star stamps).
 */
export const WaxSealBadge: React.FC<{
  tone?: 'crimson' | 'amber';
  className?: string;
  children: React.ReactNode;
}> = ({ tone = 'amber', className = '', children }) => {
  const outer = tone === 'crimson' ? '#a63420' : '#b86a18';
  const inner = tone === 'crimson' ? '#cc492e' : '#e0962b';
  const stroke = tone === 'crimson' ? '#59160a' : '#5e3208';

  return (
    <div className={`paper-drop relative inline-flex items-center justify-center ${className}`}>
      <svg
        viewBox="0 0 64 64"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <path
          d="M32,3 C36,3 38,7 42,8 C46,9 50,7 53,10 C56,13 55,17 56,21 C57,25 61,27 61,32 C61,36 57,38 56,42 C55,46 56,50 53,53 C50,56 46,55 42,56 C38,57 36,61 32,61 C28,61 26,57 22,56 C18,55 14,56 11,53 C8,50 9,46 8,42 C7,38 3,36 3,32 C3,27 7,25 8,21 C9,17 8,13 11,10 C14,7 18,9 22,8 C26,7 28,3 32,3 Z"
          fill={outer}
          stroke={stroke}
          strokeWidth="2"
        />
        <circle cx="32" cy="32" r="21" fill={inner} stroke={stroke} strokeWidth="1.2" strokeOpacity="0.65" />
        <circle cx="32" cy="32" r="17.5" fill="none" stroke="#fff3c7" strokeOpacity="0.45" strokeWidth="1" strokeDasharray="3 2" />
      </svg>
      <div className="relative z-[1] flex items-center justify-center">{children}</div>
    </div>
  );
};
