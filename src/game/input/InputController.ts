import type { GameCommand, ScreenId } from '../types';

export interface HotkeyBindings {
  onCommand: (cmd: GameCommand) => void;
  getTopScreen: () => ScreenId;
  onUnlockAudio: () => void;
}

export function attachKeyboardControls(bindings: HotkeyBindings): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.repeat) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    bindings.onUnlockAudio();
    const key = e.key.toLowerCase();
    const top = bindings.getTopScreen();

    if (key === 'escape') {
      if (top === 'playing') {
        e.preventDefault();
        bindings.onCommand({ type: 'PUSH_SCREEN', screen: 'pause' });
      } else if (top === 'title' || top === 'day-summary') {
        // Root screens do not pop further
      } else {
        e.preventDefault();
        bindings.onCommand({ type: 'POP_SCREEN' });
      }
      return;
    }

    // Only capture gameplay shortcuts when 'playing' is the active top screen
    if (top !== 'playing') {
      return;
    }

    if (key === 'tab') {
      e.preventDefault();
      bindings.onCommand({ type: 'PUSH_SCREEN', screen: 'upgrades' });
      return;
    }

    if (key === 'p') {
      bindings.onCommand({ type: 'PUSH_SCREEN', screen: 'pause' });
      return;
    }

    switch (key) {
      case 'e':
        bindings.onCommand({ type: 'PLACE_CUP' });
        break;
      case 'r':
        bindings.onCommand({ type: 'START_BREW' });
        break;
      case 'f':
        bindings.onCommand({ type: 'ADD_MARSHMALLOWS' });
        break;
      case 'c':
        bindings.onCommand({ type: 'ADD_CIDER_BASE' });
        break;
      case 'g':
        bindings.onCommand({ type: 'ADD_CINNAMON' });
        break;
      case 's':
        bindings.onCommand({ type: 'ADD_SLEEVE' });
        break;
      case ' ':
        e.preventDefault();
        bindings.onCommand({ type: 'SERVE_ORDER' });
        break;
      case 'q':
        bindings.onCommand({ type: 'CRANK_HEATER' });
        break;
      case 'b':
        bindings.onCommand({ type: 'PUSH_SCREEN', screen: 'restock' });
        break;
      default:
        break;
    }
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
