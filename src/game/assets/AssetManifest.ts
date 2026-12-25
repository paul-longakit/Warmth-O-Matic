import { getIconCdnPath, ICON_NAMES, type GameIconName } from '../../ui/iconManifest';
import type { CustomerArchetypeId } from '../types';

export type AssetKind = 'glb' | 'texture' | 'icon' | 'audio';

export interface AssetManifestEntry {
  id: string;
  path: string;
  kind: AssetKind;
  required: boolean;
  weight: number;
  customerArchetypeId?: CustomerArchetypeId;
  iconName?: GameIconName;
}

export type AudioPoolKey =
  | 'bell'
  | 'cup'
  | 'coin'
  | 'plop'
  | 'wood'
  | 'metal'
  | 'uiClick'
  | 'uiOpen'
  | 'uiClose';

export type AudioManifestKey = AudioPoolKey | 'music' | 'hearth' | 'wind' | 'pour';

/**
 * Single source of truth for all audio cues served from public/cdn-assets/audio/.
 * Shared between AssetPreloader and SoundEngine so paths never drift.
 */
export const AUDIO_FILES: Record<AudioManifestKey, readonly string[]> = {
  music: ['audio/music_winter_loop.ogg'],
  hearth: ['audio/amb_hearth_loop.ogg'],
  wind: ['audio/amb_wind_loop.ogg'],
  pour: ['audio/sfx_pour_loop.ogg'],
  bell: ['audio/sfx_bell_01.ogg', 'audio/sfx_bell_02.ogg', 'audio/sfx_bell_03.ogg'],
  cup: ['audio/sfx_cup_01.ogg', 'audio/sfx_cup_02.ogg', 'audio/sfx_cup_03.ogg'],
  coin: ['audio/sfx_coin_01.ogg', 'audio/sfx_coin_02.ogg', 'audio/sfx_coin_03.ogg'],
  plop: ['audio/sfx_plop_01.ogg', 'audio/sfx_plop_02.ogg'],
  wood: ['audio/sfx_wood_01.ogg', 'audio/sfx_wood_02.ogg', 'audio/sfx_wood_03.ogg'],
  metal: ['audio/sfx_metal_01.ogg', 'audio/sfx_metal_02.ogg'],
  uiClick: ['audio/ui_click_01.ogg', 'audio/ui_click_02.ogg'],
  uiOpen: ['audio/ui_open_01.ogg'],
  uiClose: ['audio/ui_close_01.ogg'],
};

const AUDIO_WEIGHT_BY_KEY: Record<AudioManifestKey, number> = {
  music: 69,
  hearth: 44,
  wind: 25,
  pour: 18,
  bell: 4,
  cup: 4,
  coin: 3,
  plop: 2,
  wood: 2,
  metal: 3,
  uiClick: 2,
  uiOpen: 3,
  uiClose: 4,
};

const MODEL_ENTRIES: AssetManifestEntry[] = [
  { id: 'model:shell', path: 'models/kiosk_shell.glb', kind: 'glb', required: true, weight: 52 },
  { id: 'model:boiler', path: 'models/copper_boiler.glb', kind: 'glb', required: true, weight: 50 },
  { id: 'model:props', path: 'models/counter_props.glb', kind: 'glb', required: true, weight: 125 },
];

const TEXTURE_ENTRIES: AssetManifestEntry[] = [
  { id: 'tex:backdrop', path: 'textures/street_backdrop.jpg', kind: 'texture', required: true, weight: 22 },
  { id: 'tex:midground', path: 'textures/street_midground.webp', kind: 'texture', required: true, weight: 6 },
  {
    id: 'tex:customer-regular',
    path: 'textures/customer_regular.webp',
    kind: 'texture',
    required: true,
    weight: 8,
    customerArchetypeId: 'regular-commuter',
  },
  {
    id: 'tex:customer-busy',
    path: 'textures/customer_busy.webp',
    kind: 'texture',
    required: true,
    weight: 10,
    customerArchetypeId: 'busy-commuter',
  },
  {
    id: 'tex:customer-sweet',
    path: 'textures/customer_sweet.webp',
    kind: 'texture',
    required: true,
    weight: 8,
    customerArchetypeId: 'sweet-tooth',
  },
];

const ICON_ENTRIES: AssetManifestEntry[] = ICON_NAMES.map((iconName) => ({
  id: `icon:${iconName}`,
  path: getIconCdnPath(iconName),
  kind: 'icon' as const,
  required: true,
  weight: 2,
  iconName,
}));

const AUDIO_ENTRIES: AssetManifestEntry[] = (
  Object.entries(AUDIO_FILES) as Array<[AudioManifestKey, readonly string[]]>
).flatMap(([key, paths]) =>
  paths.map((path, idx) => ({
    id: `audio:${key}:${idx}`,
    path,
    kind: 'audio' as const,
    required: false,
    weight: AUDIO_WEIGHT_BY_KEY[key],
  })),
);

export const ASSET_MANIFEST: readonly AssetManifestEntry[] = [
  ...MODEL_ENTRIES,
  ...TEXTURE_ENTRIES,
  ...ICON_ENTRIES,
  ...AUDIO_ENTRIES,
];

export const TOTAL_ASSET_WEIGHT = ASSET_MANIFEST.reduce((sum, entry) => sum + entry.weight, 0);
