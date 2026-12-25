export const ICON_NAMES = [
  'cup',
  'cocoa',
  'deluxe',
  'cider',
  'marshmallows',
  'cinnamon',
  'milk',
  'fuel',
  'sleeve',
  'heater',
  'coin',
  'crate',
  'shop',
] as const;

export type GameIconName = (typeof ICON_NAMES)[number];

export function getIconCdnPath(name: GameIconName): string {
  return `icons/${name}.webp`;
}
