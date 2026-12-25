export interface AudioCreditEntry {
  id: string;
  title: string;
  author: string;
  license: string;
  sourceUrl: string;
  role: string;
  file: string;
  isProceduralFallback?: boolean;
}

export const AUDIO_CREDITS: AudioCreditEntry[] = [
  {
    id: 'music-winter-loop',
    title: 'Wintery Loop',
    author: 'Emma_MA',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/wintery-loop',
    role: 'Cozy winter background music loop',
    file: 'public/cdn-assets/audio/music_winter_loop.ogg',
  },
  {
    id: 'amb-hearth-loop',
    title: 'Fireplace Sound Loop',
    author: 'PagDev',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/fireplace-sound-loop',
    role: 'Warm kiosk hearth ambience loop',
    file: 'public/cdn-assets/audio/amb_hearth_loop.ogg',
  },
  {
    id: 'amb-wind-loop',
    title: 'Wind Whoosh Loop',
    author: 'SketchMan3',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/wind-whoosh-loop',
    role: 'Adaptive winter wind & blizzard gust layer',
    file: 'public/cdn-assets/audio/amb_wind_loop.ogg',
  },
  {
    id: 'sfx-pour-loop',
    title: '40 CC0 Water / Splash / Slime SFX (loop_water_01.ogg)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/40-cc0-water-splash-slime-sfx',
    role: 'Hot cocoa / spiced cider brewing pour loop',
    file: 'public/cdn-assets/audio/sfx_pour_loop.ogg',
  },
  {
    id: 'sfx-bell-pool',
    title: '100 CC0 SFX (bell_01–03.ogg)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/100-cc0-sfx',
    role: 'Brass counter service bell & serve chime variation pool',
    file: 'public/cdn-assets/audio/sfx_bell_01..03.ogg',
  },
  {
    id: 'sfx-cup-pool',
    title: '100 CC0 SFX (dishes_01–03.ogg)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/100-cc0-sfx',
    role: 'Ceramic mug & cup placement foley pool',
    file: 'public/cdn-assets/audio/sfx_cup_01..03.ogg',
  },
  {
    id: 'sfx-plop-pool',
    title: '100 CC0 SFX (plop_01–02.ogg)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/100-cc0-sfx',
    role: 'Marshmallow drop & gentle topping pop pool',
    file: 'public/cdn-assets/audio/sfx_plop_01..02.ogg',
  },
  {
    id: 'sfx-wood-pool',
    title: '100 CC0 SFX (wooden_01–03.ogg)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/100-cc0-sfx',
    role: 'Wooden lever, tray & kiosk prop clicks',
    file: 'public/cdn-assets/audio/sfx_wood_01..03.ogg',
  },
  {
    id: 'sfx-metal-pool',
    title: '100 CC0 SFX (metal_01–02.ogg)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/100-cc0-sfx',
    role: 'Heater crank mechanical ratchet & brass latch',
    file: 'public/cdn-assets/audio/sfx_metal_01..02.ogg',
  },
  {
    id: 'sfx-coin-pool',
    title: '80 CC0 RPG SFX (item_coins_01–03.ogg)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/80-cc0-rpg-sfx',
    role: 'Coin payout & jar clink variation pool',
    file: 'public/cdn-assets/audio/sfx_coin_01..03.ogg',
  },
  {
    id: 'ui-sfx-pool',
    title: '100 CC0 SFX & 80 CC0 RPG SFX (switch_01–02, paper_01, book_01)',
    author: 'rubberduck',
    license: 'CC0 1.0 Universal (Public Domain)',
    sourceUrl: 'https://opengameart.org/content/100-cc0-sfx',
    role: 'UI click, parchment open & ledger close feedback',
    file: 'public/cdn-assets/audio/ui_click_01..02.ogg, ui_open_01.ogg, ui_close_01.ogg',
  },
  {
    id: 'procedural-fallback-engine',
    title: 'Warmth-O-Matic Web Audio Synthesizer',
    author: 'Warmth-O-Matic',
    license: 'Built-in (CC0)',
    sourceUrl: '',
    role: 'Warm winter Rhodes/music-box chord loop & procedural foley fallback when offline or decoding is unavailable',
    file: 'src/game/audio/SoundEngine.ts',
    isProceduralFallback: true,
  },
];
