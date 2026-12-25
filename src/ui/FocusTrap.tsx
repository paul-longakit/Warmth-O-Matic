import React, { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter((el) => {
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (el.closest('[inert]')) return false;
    if (el.closest('[aria-hidden="true"]')) return false;
    // Skip invisible elements
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (el.offsetParent === null && style.position !== 'fixed') return false;
    return true;
  });
}

function adjustRangeInput(input: HTMLInputElement, deltaSign: -1 | 1): void {
  const step = Number(input.step || 0.05);
  const min = Number(input.min || 0);
  const max = Number(input.max || 1);
  const cur = Number(input.value);
  const next = Math.max(min, Math.min(max, Math.round((cur + deltaSign * step) * 1000) / 1000));
  if (next === cur) return;
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(input, String(next));
  } else {
    input.value = String(next);
  }
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

export interface FocusTrapProps {
  active?: boolean;
  onBack?: () => void;
  initialFocusSelector?: string;
  restoreFocus?: boolean;
  className?: string;
  role?: string;
  ariaLabel?: string;
  ariaModal?: boolean;
  children: React.ReactNode;
}

export const FocusTrap: React.FC<FocusTrapProps> = ({
  active = true,
  onBack,
  initialFocusSelector,
  restoreFocus = true,
  className,
  role,
  ariaLabel,
  ariaModal,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Auto-focus preferred or first focusable control on open
    const focusInitial = () => {
      if (!container.isConnected) return;
      const preferred =
        (initialFocusSelector ? container.querySelector<HTMLElement>(initialFocusSelector) : null) ??
        container.querySelector<HTMLElement>('[data-autofocus="true"]');
      const focusables = getFocusableElements(container);
      const target = preferred && focusables.includes(preferred) ? preferred : focusables[0];
      if (target) {
        target.focus({ preventScroll: true });
      }
    };

    const rafId = window.requestAnimationFrame(focusInitial);

    const moveFocus = (delta: 1 | -1) => {
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) return;
      const current = document.activeElement as HTMLElement | null;
      const idx = current ? focusables.indexOf(current) : -1;
      const nextIdx =
        idx === -1
          ? delta === 1
            ? 0
            : focusables.length - 1
          : (idx + delta + focusables.length) % focusables.length;
      focusables[nextIdx].focus({ preventScroll: false });
      focusables[nextIdx].scrollIntoView?.({ block: 'nearest' });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!container.isConnected) return;
      if (container.closest('[inert]')) return;

      if (e.key === 'Tab') {
        const focusables = getFocusableElements(container);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const current = document.activeElement as HTMLElement | null;
        if (!current || !container.contains(current)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
          return;
        }
        if (e.shiftKey && current === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && current === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }

      const activeEl = document.activeElement as HTMLElement | null;
      const isRange = activeEl instanceof HTMLInputElement && activeEl.type === 'range';

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        moveFocus(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        moveFocus(-1);
      } else if (e.key === 'ArrowRight' && !isRange) {
        e.preventDefault();
        moveFocus(1);
      } else if (e.key === 'ArrowLeft' && !isRange) {
        e.preventDefault();
        moveFocus(-1);
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (!container.isConnected || container.closest('[inert]')) return;
      const target = e.target as Node | null;
      if (target && !container.contains(target)) {
        const focusables = getFocusableElements(container);
        if (focusables.length > 0) {
          focusables[0].focus({ preventScroll: true });
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('focusin', handleFocusIn, true);

    // Gamepad navigation polling with debouncing (D-pad / Left Stick / A confirm / B back)
    let gpRaf = 0;
    let lastDir: 'none' | 'up' | 'down' | 'left' | 'right' = 'none';
    let lastDirAt = 0;
    let dirHeldSince = 0;
    let prevConfirm = false;
    let prevBack = false;
    const DEADZONE = 0.55;
    const INITIAL_REPEAT_MS = 380;
    const REPEAT_MS = 165;

    const pollGamepad = (now: number) => {
      gpRaf = window.requestAnimationFrame(pollGamepad);
      if (!container.isConnected || container.closest('[inert]')) return;
      const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected);
      if (!pad) {
        lastDir = 'none';
        prevConfirm = false;
        prevBack = false;
        return;
      }

      const axX = pad.axes[0] ?? 0;
      const axY = pad.axes[1] ?? 0;
      const up = Boolean(pad.buttons[12]?.pressed) || axY < -DEADZONE;
      const down = Boolean(pad.buttons[13]?.pressed) || axY > DEADZONE;
      const left = Boolean(pad.buttons[14]?.pressed) || axX < -DEADZONE;
      const right = Boolean(pad.buttons[15]?.pressed) || axX > DEADZONE;
      const confirm = Boolean(pad.buttons[0]?.pressed);
      const back = Boolean(pad.buttons[1]?.pressed);

      let dir: 'none' | 'up' | 'down' | 'left' | 'right' = 'none';
      if (up) dir = 'up';
      else if (down) dir = 'down';
      else if (left) dir = 'left';
      else if (right) dir = 'right';

      if (dir !== 'none') {
        const shouldFire =
          dir !== lastDir ||
          (now - dirHeldSince >= INITIAL_REPEAT_MS && now - lastDirAt >= REPEAT_MS);
        if (dir !== lastDir) {
          dirHeldSince = now;
        }
        if (shouldFire) {
          lastDirAt = now;
          const activeEl = document.activeElement as HTMLElement | null;
          if ((dir === 'left' || dir === 'right') && activeEl instanceof HTMLInputElement && activeEl.type === 'range') {
            adjustRangeInput(activeEl, dir === 'right' ? 1 : -1);
          } else if (dir === 'up' || dir === 'left') {
            moveFocus(-1);
          } else {
            moveFocus(1);
          }
        }
      }
      lastDir = dir;

      if (confirm && !prevConfirm) {
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && container.contains(activeEl)) {
          activeEl.click();
        } else {
          focusInitial();
        }
      }
      prevConfirm = confirm;

      if (back && !prevBack) {
        onBackRef.current?.();
      }
      prevBack = back;
    };

    gpRaf = window.requestAnimationFrame(pollGamepad);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.cancelAnimationFrame(gpRaf);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      if (restoreFocus && previousFocus && previousFocus.isConnected) {
        window.requestAnimationFrame(() => {
          if (
            previousFocus.isConnected &&
            !previousFocus.closest('[inert]') &&
            !(previousFocus as HTMLButtonElement).disabled
          ) {
            const current = document.activeElement;
            if (!current || current === document.body || current === document.documentElement) {
              previousFocus.focus({ preventScroll: true });
            }
          }
        });
      }
    };
  }, [active, initialFocusSelector, restoreFocus]);

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      aria-modal={ariaModal}
      className={className}
    >
      {children}
    </div>
  );
};
