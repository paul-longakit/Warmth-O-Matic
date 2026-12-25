# Credits & Audio Licenses

All external audio assets bundled with **Warmth-O-Matic** are verified **CC0 1.0 Universal (Public Domain)** works sourced from OpenGameArt.org. Total bundled audio size is **1.96 MB** (24 native Ogg Vorbis `.ogg` files, each verified with `OggS` magic headers).

## Bundled CC0 Audio Assets

| File | Title | Author | License | Source URL | Role |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `public/cdn-assets/audio/music_winter_loop.ogg` | Wintery Loop | Emma_MA | CC0 1.0 Universal | https://opengameart.org/content/wintery-loop | Cozy winter background music loop |
| `public/cdn-assets/audio/amb_hearth_loop.ogg` | Fireplace Sound Loop | PagDev | CC0 1.0 Universal | https://opengameart.org/content/fireplace-sound-loop | Warm kiosk hearth crackle ambience |
| `public/cdn-assets/audio/amb_wind_loop.ogg` | Wind Whoosh Loop | SketchMan3 | CC0 1.0 Universal | https://opengameart.org/content/wind-whoosh-loop | Adaptive winter wind & blizzard gust layer |
| `public/cdn-assets/audio/sfx_pour_loop.ogg` | 40 CC0 Water / Splash / Slime SFX (`loop_water_01.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/40-cc0-water-splash-slime-sfx | Brewing liquid pour loop |
| `public/cdn-assets/audio/sfx_bell_01.ogg` – `03.ogg` | 100 CC0 SFX (`bell_01`–`03.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/100-cc0-sfx | Brass service bell variation pool |
| `public/cdn-assets/audio/sfx_cup_01.ogg` – `03.ogg` | 100 CC0 SFX (`dishes_01`–`03.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/100-cc0-sfx | Ceramic mug & cup placement foley |
| `public/cdn-assets/audio/sfx_plop_01.ogg` – `02.ogg` | 100 CC0 SFX (`plop_01`–`02.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/100-cc0-sfx | Marshmallow drop & topping pop |
| `public/cdn-assets/audio/sfx_wood_01.ogg` – `03.ogg` | 100 CC0 SFX (`wooden_01`–`03.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/100-cc0-sfx | Wooden click, lever & tray taps |
| `public/cdn-assets/audio/sfx_metal_01.ogg` – `02.ogg` | 100 CC0 SFX (`metal_01`–`02.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/100-cc0-sfx | Heater crank ratchet & brass latch |
| `public/cdn-assets/audio/sfx_coin_01.ogg` – `03.ogg` | 80 CC0 RPG SFX (`item_coins_01`–`03.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/80-cc0-rpg-sfx | Coin payout & jar clink pool |
| `public/cdn-assets/audio/ui_click_01.ogg` – `02.ogg` | 100 CC0 SFX (`switch_01`–`02.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/100-cc0-sfx | UI button click feedback |
| `public/cdn-assets/audio/ui_open_01.ogg` | 100 CC0 SFX (`paper_01.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/100-cc0-sfx | Modal / parchment open sound |
| `public/cdn-assets/audio/ui_close_01.ogg` | 80 CC0 RPG SFX (`book_01.ogg`) | rubberduck | CC0 1.0 Universal | https://opengameart.org/content/80-cc0-rpg-sfx | Modal / ledger close sound |

## Procedural Web Audio Fallback

If any external audio file fails to fetch or decode (for example on browsers without native Ogg Vorbis decoding or while offline), `src/game/audio/SoundEngine.ts` seamlessly falls back to a built-in Web Audio API synthesizer providing:

- A warm 4-bar winter Rhodes / music-box chord progression (`Fmaj7 -> Dm9 -> Bbmaj7 -> C9sus4`) with gentle bell melody notes.
- Adaptive hearth warmth and gusting winter wind noise layers.
- Tactile synthesized foley for every brewing step, bell chime, coin payout, crank ratchet, and UI interaction.

No external attribution is legally required for CC0 1.0 Universal works, though we gladly credit each creator above.
