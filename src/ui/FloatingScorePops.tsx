import React, { useEffect, useState } from 'react';
import { feedbackSystem, type FloatingPop } from '../game/feel/FeedbackSystem';

const POP_LIFETIME_MS = 1350;
const MAX_VISIBLE_POPS = 10;

export const FloatingScorePops: React.FC = React.memo(() => {
  const [pops, setPops] = useState<FloatingPop[]>([]);

  useEffect(() => {
    const timers = new Set<number>();

    const unsub = feedbackSystem.subscribePops((pop) => {
      setPops((prev) => {
        const next = [...prev, pop];
        return next.length > MAX_VISIBLE_POPS ? next.slice(next.length - MAX_VISIBLE_POPS) : next;
      });

      const tid = window.setTimeout(() => {
        timers.delete(tid);
        setPops((prev) => prev.filter((item) => item.id !== pop.id));
      }, POP_LIFETIME_MS);
      timers.add(tid);
    });

    return () => {
      unsub();
      for (const tid of timers) {
        window.clearTimeout(tid);
      }
      timers.clear();
    };
  }, []);

  if (pops.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-25 overflow-hidden" aria-hidden="true">
      {pops.map((pop) => {
        const tone =
          pop.kind === 'combo'
            ? 'border-[#ffd464] bg-[#5b2a0f]/95 text-[#fff0bd] text-sm sm:text-base px-3.5 py-1'
            : pop.kind === 'reward'
              ? 'border-[#e6b148] bg-[#fff4d1]/95 text-[#4e2708] text-xs sm:text-sm px-2.5 py-0.5'
              : pop.kind === 'warn'
                ? 'border-[#d05c3c] bg-[#fce0d6]/95 text-[#75200e] text-xs px-2.5 py-0.5'
                : 'border-[#c48d4e] bg-[#fdf2da]/95 text-[#4b2b14] text-xs px-2.5 py-0.5';

        return (
          <div
            key={pop.id}
            style={{ left: `${pop.xPct}%`, top: `${pop.yPct}%` }}
            className={`animate-score-pop absolute flex flex-col items-center whitespace-nowrap rounded-full border-2 font-display font-bold shadow-lg ${tone}`}
          >
            <span className="leading-tight tracking-tight">{pop.text}</span>
            {pop.subtext && (
              <span className="font-sans text-[10px] font-extrabold leading-none opacity-90">
                {pop.subtext}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
});
FloatingScorePops.displayName = 'FloatingScorePops';
