# WARMTH-O-MATIC — TECHNICAL ARCHITECTURE (RUN.world)

**Version:** 1.0 | **Runtime:** RUN.world HTML5 game | **Starter:** `2d-pixi`  
**Stack:** TypeScript, PixiJS v8, React, Tailwind CSS, RUN.world Game SDK  
**Style:** Modular client-side game, deterministic domain layer, platform adapters.

## 1. Architecture Overview

Warmth-O-Matic should be built as a 2D HTML5 RUN.world game. Use the official `2d-pixi` starter rather than Godot, Unity, or a native executable. PixiJS renders the illustrated world and animated hands; React renders text-heavy HUD and menus; TypeScript owns game rules and state; the RUN.world SDK is isolated behind adapters for platform services.

Principles:
1. Core gameplay rules do not depend on PixiJS or React.
2. PixiJS and React render state; they do not own economy/inventory truth.
3. RUN.world SDK calls stay behind platform adapters.
4. Core gameplay remains playable if optional platform services fail.
5. Recipes, customers, upgrades, weather, and balance are data-driven.
6. Persistent progression is separate from transient in-day state.
7. Timers use elapsed time, never frame counts.

```mermaid
flowchart TD
  HOST[RUN.world Host] --> BOOT[Game Bootstrap]
  BOOT --> SDK[RUN SDK Adapter]
  BOOT --> CORE[Game / Domain Layer]
  CORE <--> PIXI[PixiJS Scene]
  CORE <--> REACT[React HUD]
  CORE --> CONTENT[Content Data]
  CORE --> SAVE[Save Repository]
  SAVE --> RUNSTORE[RUN Storage Adapter]
  SAVE --> LOCAL[Local Fallback]
  SDK --> ANALYTICS[Analytics Adapter]
```

## 2. Project Initialization

Use the RUN.world `2d-pixi` template (PixiJS v8 + React + Tailwind). Typical setup:

```bash
rundot login
rundot init --template 2d-pixi warmth-o-matic
cd warmth-o-matic
npm install
npm run dev
```

Use the starter's actual structure and preserve required entry points/configuration. Verify all SDK calls against the installed SDK types and current docs. The SDK setup helper can be used to copy current docs and coding-agent guidance into the project:

```bash
npx rundot-sdk-setup
```

Build/deploy workflow:

```bash
npm run build
rundot deploy
```

Replace the starter thumbnail with the game's own 512x512 JPG before deployment. Use relative asset paths because hosted games can be served from a subdirectory. Test the private hosted build, not only the local dev server.

## 3. Technology Responsibilities

| Technology | Owns | Does not own |
|---|---|---|
| TypeScript | Domain rules, state, validation | Display layout |
| PixiJS v8 | Scene, sprites, animations, particles, hit areas | Economy/save rules |
| React | Clipboard, HUD, shop, settings, summaries | Per-frame world rendering |
| Tailwind | React UI styling | Pixi scene |
| RUN.world SDK | Platform storage, analytics, optional platform features | Core offline game rules |
| Vite (starter tooling) | Dev server and build | Gameplay |
| rundot CLI | Registration and deployment | Runtime game state |

Avoid adding a physics engine, backend server, database, or global state library until a real requirement appears.

## 4. Suggested Folder Structure

Adapt to the actual starter; do not delete required template files.

```text
src/
  app/
    bootstrap/
    lifecycle/
    config/
  game/
    core/                 # Game, GameState, GameClock, typed events
    domain/
      orders/
      recipes/
      customers/
      inventory/
      brewing/
      heating/
      quality/
      economy/
      progression/
      weather/
    systems/              # OrderSystem, CustomerSystem, etc.
    scenes/
      KioskScene.ts
      sceneLayers/
    entities/             # CustomerView, HandView, InteractableView
    input/
    animation/
    audio/
    content/              # recipes, customers, upgrades, weather, balance
  ui/
    components/
    panels/
    hooks/
    state/
  platform/
    RunPlatform.ts
    RunStorageAdapter.ts
    RunAnalyticsAdapter.ts
    PlatformCapabilities.ts
  persistence/
    SaveRepository.ts
    SaveSchema.ts
    SaveMigration.ts
    LocalSaveAdapter.ts
  shared/
    types/
    constants/
    utils/
  main.tsx
public/
  assets/
    backgrounds/
    customers/
    hands/
    props/
    ui/
    audio/
    fonts/
tests/
  unit/
  integration/
```

## 5. State Ownership

`GameState` is the single authoritative in-memory state. PixiJS and React subscribe to state changes and render them. Neither may directly change coins, inventory, order completion, or satisfaction.

### Persistent profile state
- Coins, Comfort XP, level.
- Unlocked recipe IDs.
- Purchased upgrade IDs.
- Kiosk customization.
- Lifetime statistics.
- Settings.

### Day state
- Day number, weather, daily special.
- Traveler objective progress.
- Day earnings, day customer count, summary.

### Active order state
- Customer ID/archetype.
- Recipe ID and requested customizations.
- Completed preparation step IDs.
- Current step index.
- Start timestamp and patience remaining.
- Temporary drink and quality forecast.
- Status.

### Runtime-only state
- Scene and animation state.
- Active interaction target.
- UI visibility.
- Audio state.
- Pause/focus state.

Never serialize Pixi display objects, textures, DOM nodes, callbacks, or animation instances.

## 6. Core Types

```ts
type ResourceId =
  | "cups" | "cocoa" | "milk" | "cider" | "tea"
  | "ginger" | "marshmallows" | "cinnamon" | "fuel";

type PreparationStepType =
  | "place-cup" | "select-base" | "brew"
  | "add-ingredient" | "add-topping" | "add-finish"
  | "add-sleeve" | "serve";

interface RecipeIngredient {
  resourceId: ResourceId;
  amount: number;
}

interface RecipeStepDefinition {
  id: string;
  type: PreparationStepType;
  label: string;
  required: boolean;
  consumes?: RecipeIngredient[];
  interactionId: string;
}

interface RecipeDefinition {
  id: string;
  name: string;
  basePrice: number;
  ingredients: RecipeIngredient[];
  steps: RecipeStepDefinition[];
  brewDurationMs: number;
  targetTemperatureC: number;
  unlockDay: number;
}

interface ActiveOrder {
  id: string;
  customerId: string;
  recipeId: string;
  requestedCustomizations: string[];
  completedStepIds: string[];
  currentStepIndex: number;
  startedAt: number;
  patienceRemainingMs: number;
  status: "active" | "ready" | "served" | "expired" | "cancelled";
}
```

Keep content definitions separate from mutable runtime instances.

## 7. Core Systems

### OrderSystem
Creates valid orders, tracks steps, validates actions, handles expiry/cancel, prevents duplicate serving/rewards. Must never generate orders using locked content or unavailable required stock.

### CustomerSystem
Controls customer arrival, state transitions, patience, dialogue, reactions, and departure.

`Approaching -> Waiting -> Preparing -> Served -> Reacting -> Departing`  
Failure: `Waiting/Preparing -> Expired -> Disappointed -> Departing`

### InteractionSystem
Maps keyboard, pointer, controller, and touch to common game actions. Validates whether the action is legal in the current state, then dispatches a domain command.

### BrewingSystem
Validates recipe base, starts/completes brewing, tracks brew progress and temperature, and creates prepared-drink state. Uses elapsed time.

### InventorySystem
Reads stock, atomically consumes multi-resource requirements, restocks, enforces capacity/non-negative stock, emits low-stock events.

### HeatingSystem
Tracks boiler temperature, street heater output, fuel use, and weather modifiers. Keep units distinct: boiler °C, street heater %, outdoor °C.

### QualitySystem
Calculates provisional forecast and final evaluation. Final rating is calculated only after serving.

### EconomySystem
Calculates base payment, quality bonus and tip; processes purchases; prevents negative currency. Reward application must be idempotent by order ID.

### DaySystem
Starts/ends days, selects weather/special, tracks objective, creates summary, and transitions after any active order resolves.

### ProgressionSystem
Validates prerequisites, purchases upgrades, unlocks content, and applies configuration modifiers.

## 8. Commands and Events

UI and Pixi input must dispatch validated commands instead of mutating state directly.

Commands:
- `START_DAY`
- `SPAWN_CUSTOMER`
- `ACCEPT_ORDER`
- `PLACE_CUP`
- `START_BREW`
- `COMPLETE_BREW`
- `ADD_INGREDIENT`
- `ADD_TOPPING`
- `ADD_SLEEVE`
- `SERVE_ORDER`
- `EXPIRE_ORDER`
- `RESTOCK_RESOURCE`
- `SET_HEATER_OUTPUT`
- `PURCHASE_UPGRADE`
- `END_DAY`
- `LOAD_SAVE`

Typed domain events:
- `order:created`
- `order:step-completed`
- `order:served`
- `order:expired`
- `inventory:changed`
- `inventory:low`
- `brew:started`
- `brew:completed`
- `customer:reaction`
- `economy:rewarded`
- `upgrade:purchased`
- `day:completed`

Keep event definitions explicit and typed; do not create an unrestricted global event bus.

## 9. Rendering

### PixiJS owns
- Background/parallax, street, snow, lamps.
- Window, kiosk and counter artwork.
- Customer sprites and expressions.
- Hands and held-object animations.
- Interactable hit areas.
- Steam, snow, sparkles and reward effects.

### React owns
- Order clipboard.
- Day/weather panel.
- Stock summary.
- Recipe panel.
- Quality forecast/result.
- Upgrade and restock panels.
- Settings, pause and day summary.

Do not create React components for individual snowflakes or high-frequency world animation. Do not use PixiJS for text-heavy menus when React is more appropriate.

### Layer order
1. Distant buildings/sky.
2. Street and weather.
3. Street props/lights.
4. Customer and pet.
5. Window frame.
6. Counter and workstation.
7. Hands and held objects.
8. Steam/reward feedback.
9. React HUD overlay.

Use a fixed logical design resolution and scale to viewport while preserving the central customer/workstation composition. React HUD must adapt independently and respect RUN.world host safe areas. Do not assume desktop 16:9 only.

## 10. Time and Update Loop

- Pixi ticker drives rendering and animation.
- Game clock supplies elapsed delta time.
- Patience, brew duration, and temperature changes use elapsed milliseconds, not frame counts.
- Clamp unusually large delta after tab suspension.
- Pause/suspend safely on host lifecycle or focus changes.
- Do not let timers continue while intentionally paused.

Domain systems should accept `deltaMs` or timestamps and should not read browser globals directly.

## 11. Persistence

Define a `SaveRepository` interface with:
- `RunStorageAdapter`: RUN.world persistence using the installed SDK's documented storage API.
- `LocalSaveAdapter`: local-development fallback/recovery.

Example save schema:

```ts
interface GameSaveV1 {
  schemaVersion: 1;
  savedAt: number;
  profile: {
    coins: number;
    comfortXp: number;
    level: number;
    unlockedRecipeIds: string[];
    purchasedUpgradeIds: string[];
    lifetimeTravelersServed: number;
    lifetimeDrinksServed: number;
  };
  campaign: {
    currentDay: number;
    bestDay: number;
  };
  settings: {
    musicVolume: number;
    sfxVolume: number;
    uiScale: number;
    reducedMotion: boolean;
  };
}
```

Save after purchases, meaningful progression changes, and day completion. Do not write every frame or every patience tick. Validate loaded data, clamp invalid values, and add migrations when schema changes. If platform storage is unavailable, core play continues with a local fallback and clear sync behavior.

Do not save transient animation or display objects. Either serialize active orders deliberately or save only at safe checkpoints and restart an interrupted order without duplicate rewards.

## 12. RUN.world SDK Integration

Access the SDK only through platform adapters. Verify exact method names and behavior against the installed SDK version and its TypeScript declarations/current docs.

### MVP platform priorities
1. SDK/host initialization and capability detection.
2. Persistent save storage.
3. Analytics for core funnel and retention signals.
4. Graceful fallback if optional platform services fail.

### Later optional integrations
- Leaderboards for optional daily challenges.
- Rewarded ads only as optional bonuses, never required for progression.
- Purchases only for appropriate cosmetic/convenience content.
- Share links for a daily result or kiosk snapshot if useful.

Rules:
- Never invent SDK method names.
- Keep SDK calls out of domain systems.
- Do not block first playable frame on optional services.
- Core progression must not depend on ads, purchases, multiplayer, or sign-in.
- Follow current RUN.world policies for purchases, ads, privacy, and age restrictions.

## 13. Input Architecture

Use a common action layer:

```ts
type GameAction =
  | { type: "INTERACT"; targetId: string }
  | { type: "PLACE_CUP" }
  | { type: "START_BREW" }
  | { type: "ADD_INGREDIENT"; resourceId: ResourceId }
  | { type: "ADD_SLEEVE" }
  | { type: "SERVE_ORDER" }
  | { type: "OPEN_UPGRADES" }
  | { type: "OPEN_RESTOCK" }
  | { type: "CRANK_HEATER" };
```

Keyboard, pointer, controller, and touch all translate into the same actions. Domain validation decides whether the action is valid. Use forgiving hit areas, contextual prompts, visible invalid-action feedback, and a clear cancel path.

## 14. Content and Balance Data

Keep typed data in separate files:
- `recipes.ts`
- `customers.ts`
- `upgrades.ts`
- `weather.ts`
- `dailySpecials.ts`
- `balance.ts`

Validate at startup or in tests:
- Recipe steps reference valid resources and interaction IDs.
- Recipe ingredients and step consumption agree.
- Upgrade prerequisites exist.
- Customer preferences reference valid tags.
- Weather modifiers use valid bounded values.
- Specials do not reference missing or locked content.

Do not scatter prices, patience, brew times, fuel consumption, and costs throughout code.

## 15. Performance

- Use sprite atlases for related kiosk/customer art.
- Reuse particle objects.
- Scale snow particle count to device capability.
- Avoid React re-render cascades from per-frame state.
- Keep high-frequency animation in PixiJS.
- Reuse textures and release unused assets.
- Profile on a lower-end mobile device early.
- A separate physics engine is unnecessary for the initial fixed-workstation scene.

## 16. Testing

### Unit tests
- Recipe step validation.
- Inventory consumption/restock/capacity.
- Order generation validity.
- Patience countdown.
- Brew duration/temperature.
- Quality and reward calculations.
- Upgrade prerequisites.
- Save validation/migrations.

### Integration tests
- Full order from arrival through reward.
- Missing stock prevents impossible orders.
- Expired order produces one failure outcome.
- Upgrade purchase applies effects.
- Reload restores progression.
- Platform storage unavailable still permits play.

### Manual tests
- Desktop mouse/keyboard.
- Mobile portrait and landscape.
- Browser tab hidden/restored.
- Private hosted RUN.world build.
- Multi-day session.
- Low-performance device with weather effects.

## 17. Error Handling

- Invalid action: contextual feedback, no state mutation.
- Missing asset: fallback texture and development warning.
- Save failure: attempt validated fallback; do not overwrite valid save with corrupt data.
- SDK unavailable: core game continues.
- Duplicate reward: reject based on order ID/status.
- Tab suspension: clamp delta and restore safe state.
- Missing content: exclude it from generation or use a known safe fallback.

## 18. Deployment

Typical flow:

```bash
rundot login
rundot init --template 2d-pixi warmth-o-matic
cd warmth-o-matic
npm install
npm run dev
npm run build
rundot deploy
```

Before deploy:
- Replace starter thumbnail with the game's 512x512 JPG.
- Verify production build.
- Use relative asset paths.
- Test the private hosted build.
- Publish publicly only after acceptance checks pass.

Follow current CLI help and official docs if commands or flags change.

## 19. Milestones

**M0 Foundation:** initialize starter, run locally, private deploy, scene scaling, input.  
**M1 One complete order:** customer, order, cup, brew, topping, serve, reward.  
**M2 Management:** inventory, restock, fuel, boiler, heater, patience, quality.  
**M3 Progression:** coins, Comfort XP, upgrades, day transitions, save adapter.  
**M4 Content/polish:** recipes, customers, weather, art, audio, mobile UI, analytics.  
**M5 Release:** device testing, save migration, hosted RUN.world testing, metadata, release.

## 20. Architecture Acceptance Criteria

- Domain rules are unit-testable without PixiJS or React.
- UI/rendering cannot directly mutate inventory or economy.
- One order completes through validated state transitions.
- Content and balance are data-driven.
- SDK is isolated behind adapters.
- Core play works if optional platform APIs fail.
- Save data is versioned and validated.
- Timers use delta time and are pause-safe.
- Desktop/mobile layouts preserve order interaction.
- Production build works in RUN.world hosted runtime.

## 21. Official References

- RUN.world getting started / `2d-pixi`: https://github.com/series-ai/venus-sdk-docs/blob/main/rundot-developer-platform/getting-started.md
- RUN.world CLI: https://github.com/series-ai/rundot-cli-releases
- RUN.world SDK package: https://www.npmjs.com/package/@series-inc/rundot-game-sdk
- RUN.world: https://run.world/

**Version note:** RUN.world SDK and CLI APIs can change. Use installed package types and current official docs before implementing storage, analytics, monetization, or lifecycle calls.

## Revision v1.1 — 2.5D Hybrid Renderer

For the Prototype Vertical Slice (M0–M3), the rendering layer shifts from PixiJS v8 (`2d-pixi`) to a **Real-Time 2.5D Hybrid** built with **Three.js (`WebGLRenderer`)**, combining stylized 3D kiosk/counter props (supporting Blender `.glb` assets with procedural PBR fallbacks), dynamic warm lighting, pooled snow/steam particles, and painterly 2D illustrated customer/street depth planes. The decoupled TypeScript domain core, React/Tailwind HUD, and RUN.world SDK adapter architecture remain unchanged.
