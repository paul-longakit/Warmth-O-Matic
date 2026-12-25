import type { GameState, ScreenId } from '../types';

const PAUSING_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>([
  'title',
  'morning-briefing',
  'pause',
  'settings',
  'credits',
  'confirm-quit',
  'day-summary',
]);

export function topScreen(stack: readonly ScreenId[]): ScreenId {
  return stack.length > 0 ? stack[stack.length - 1] : 'title';
}

export function pushScreen(stack: readonly ScreenId[], screen: ScreenId): ScreenId[] {
  if (stack.length > 0 && stack[stack.length - 1] === screen) {
    return [...stack];
  }
  return [...stack, screen];
}

export function popScreen(stack: readonly ScreenId[]): ScreenId[] {
  if (stack.length <= 1) {
    return stack.length === 1 ? [stack[0]] : ['title'];
  }
  return stack.slice(0, stack.length - 1);
}

export function replaceTopScreen(stack: readonly ScreenId[], screen: ScreenId): ScreenId[] {
  if (stack.length === 0) return [screen];
  return [...stack.slice(0, stack.length - 1), screen];
}

export function isSimulationPausedByStack(stack: readonly ScreenId[]): boolean {
  const top = topScreen(stack);
  return PAUSING_SCREENS.has(top);
}

export function deriveActiveModal(stack: readonly ScreenId[]): GameState['activeModal'] {
  const top = topScreen(stack);
  if (top === 'restock' || top === 'upgrades' || top === 'recipes' || top === 'settings') {
    return top;
  }
  return 'none';
}
