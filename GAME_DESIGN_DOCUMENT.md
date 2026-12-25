# WARMTH-O-MATIC — GAME DESIGN DOCUMENT

**Version:** 1.0 | **Platform:** RUN.world | **Project type:** RUN/rundot HTML5 game  
**Genre:** Cozy first-person-style kiosk management, light time management, incremental progression  
**Recommended foundation:** RUN.world `2d-pixi` starter (PixiJS v8 + React + Tailwind), TypeScript, RUN.world Game SDK.

## 1. High Concept

Operate a tiny hot-drink kiosk on a snowy town street. Travelers arrive from the blizzard with individual drink requests. The player personally places cups, brews drinks, adds ingredients and toppings, finishes each order, and serves customers. Between orders, the player manages ingredients, cups, fuel, boiler temperature, street heating, daily goals, earnings, and upgrades.

**Pitch:** Keep a little winter kiosk running, prepare the right drink for every traveler, and turn a snowy street corner into the warmest stop in town.

The game is not a full restaurant simulator and not an ordinary vending-machine game. It is a tactile, first-person-style service game with light management and incremental growth.

## 2. Design Pillars

1. **Tactile service:** Short, physical-feeling preparation interactions.
2. **Cozy pressure:** Weather and patience create gentle urgency, not punishing stress.
3. **Meaningful management:** Ingredients, cups, fuel, heat, and brewing capacity matter.
4. **Human warmth:** Customers have preferences, personalities, reactions, and occasional return visits.
5. **Visible progression:** Upgrades change kiosk capability and appearance.
6. **Readable at a glance:** Current order and next action are always clear.

## 3. Product Goals / Non-Goals

### Goals
- Teach the first order without a long tutorial.
- Give each drink a distinct but learnable preparation flow.
- Make service rewarding through animation, audio, customer reactions, coins, and tips.
- Make weather affect demand and operations.
- Support short casual sessions and longer upgrade sessions.
- Keep desktop and mobile interfaces readable.

### Non-goals for initial release
- Farming, complex supply chains, staff scheduling, open-world exploration, multiplayer, punishing timers, or complex branching narrative.
- Constant equipment breakdowns or a large number of currencies.

## 4. Player Experience and Session Structure

The game is organized into in-game days. Each day has a weather condition, traveler target, daily special, customer pool, and end-of-day summary.

Emotional rhythm:
1. Traveler arrives.
2. Player reads the order.
3. Player prepares the drink.
4. Customer reacts and pays.
5. Player checks stock or heating.
6. Player upgrades the kiosk.
7. New weather, customers, and specials create variation.

The exact real-time length of a day is a tuning decision for playtesting.

## 5. Core Gameplay Loop

1. Customer approaches the service window.
2. Customer requests a drink and optional customization.
3. Order clipboard displays required preparation steps.
4. Player places a cup.
5. Player brews the base drink.
6. Player adds required ingredients and requested toppings.
7. Player completes finishing steps such as cinnamon or a sleeve.
8. Player serves the drink.
9. Game evaluates accuracy, temperature, presentation, and timing.
10. Customer reacts and pays; tip and Comfort XP may be awarded.
11. Ingredients and cup are consumed.
12. Player restocks, manages heat, or upgrades.
13. Next traveler arrives.

**Loop rule:** Most active playtime should be spent serving customers. Restocking and machine management should be brief decisions, not chores after every order.

## 6. Presentation and Camera

### View
Fixed first-person workstation view. The service window frames the snowy street. The player's knitted/gloved hands appear in the foreground and animate while interacting with objects.

### Scene layers
- Background street, buildings, snow, lamps, distant pedestrians.
- Window frame, ledge, frost and condensation.
- Customer sprites, expressions, dialogue and patience state.
- Counter objects: cups, ingredients, brewing equipment, tray, earnings jar.
- Foreground hands and held objects.
- HUD: day/weather, order clipboard, stock, current task, objectives.

### Visual direction
Interior: amber, copper, cream, caramel, dark walnut.  
Exterior: icy blue, muted slate, snow white, cool gray.  
Use a painterly illustrated 2D style, crisp silhouettes, warm light pools, steam, snow accumulation, window frost, and restrained parallax. Avoid excessive glow, tiny text, and too many HUD panels.

## 7. Player Interactions

Interaction types:
- Pick/place cups, scoops, sleeves, toppings.
- Operate brew lever, dispenser, heater crank.
- Add ingredients.
- Serve customer.
- Restock, inspect recipe, buy upgrades.

Every action needs immediate animation, sound, checklist update, resource deduction where applicable, and clear invalid-action feedback.

Suggested desktop defaults:
| Action | Input |
|---|---|
| Interact / pick up | E |
| Add ingredient / use tool | F |
| Secondary interaction | R |
| Serve customer | Space |
| Upgrades | Tab |
| Crank heater | Q |
| Cancel / close | Esc |

Inputs must be remappable. Touch devices need large contextual tap targets and must not depend on keyboard prompts.

## 8. Customer System

Customers are data-driven archetypes with an identity, patience, preferences, requested recipe, optional customization, dialogue, reward modifier, and optional return-visit state.

Initial archetypes:
| Archetype | Behavior | Purpose |
|---|---|---|
| Regular Commuter | Familiar order, moderate patience | Repeat orders |
| Busy Commuter | Lower patience, values speed | Gentle urgency |
| Sweet Tooth | Requests toppings | Ingredient variety |
| Winter Tourist | Curious about specials | Recipe discovery |
| Elderly Traveler | Patient, values hot drinks | Warmth/accuracy |
| Child Traveler | Likes sweet drinks | Charm and variety |

Customer state machine:

`Approaching -> Waiting -> Preparing -> Served -> Reacting -> Departing`

Failure path:

`Waiting/Preparing -> Expired -> Disappointed -> Departing`

Never silently remove an expired customer. Show a reaction and apply a modest consequence. Patience should be generous; the game should not feel like a stressful restaurant rush.

Returning customers are a post-prototype feature. They can unlock short dialogue, loyalty rewards, or recipe hints without requiring branching narrative complexity.

## 9. Drinks and Recipes

Recipes are data-driven. Each defines ingredients, ordered preparation steps, base price, brew duration, target temperature, and reward profile.

Initial recipes:
| Drink | Required ingredients | Example steps | Role |
|---|---|---|---|
| Rich Cocoa | Cup, cocoa, milk | Cup, brew, serve | Reliable starter |
| Deluxe Cocoa | Cup, cocoa, milk, 2 marshmallow portions, cinnamon | Cup, brew, double marshmallow, cinnamon, optional sleeve, serve | Premium |
| Spiced Apple Cider | Cup, cider base, cinnamon | Cup, add cider, brew, cinnamon, serve | Alternative base |
| Ginger Tea | Cup, tea, ginger | Cup, tea, hot water, ginger, serve | Warmth-focused |

Recipe data and order checklist must always agree. Required and optional steps must be distinct. Never require cinnamon in the checklist if the recipe does not include it.

Step types:
`PLACE_CUP`, `SELECT_BASE`, `BREW`, `ADD_INGREDIENT`, `ADD_TOPPING`, `ADD_FINISH`, `ADD_SLEEVE`, `SERVE`.

Order generation must use unlocked content and available stock. Never generate an order that cannot be completed.

## 10. Quality and Rewards

### Before serving: Quality Forecast
Show provisional indicators:
- Temperature: cold / warm / hot / overheated.
- Recipe match: correct / incomplete / incorrect.
- Presentation: basic / finished / customized.

Do not show the final rating before serving.

### After serving: Final evaluation
Evaluate:
1. Order accuracy.
2. Temperature.
3. Presentation.
4. Service timing.

Bands: Excellent, Good, Okay, Poor. Give partial base payment for imperfect but valid drinks unless a special challenge explicitly says otherwise.

Example reward model:

`payout = basePrice + qualityBonus + tipBonus`

Keep balance values configurable. Prevent duplicate rewards by order ID and served status.

## 11. Resources and Inventory

| Resource | Used for |
|---|---|
| Cups | Every drink |
| Cocoa blend | Cocoa recipes |
| Milk | Cocoa recipes |
| Cider base | Cider |
| Tea | Tea |
| Ginger | Ginger tea |
| Marshmallows | Toppings |
| Cinnamon | Spiced recipes / finish |
| Fuel | Boiler and street heating |

Inventory rules:
- Each recipe step consumes only its declared resources.
- Stock has amount and capacity.
- Restock shows cost before purchase.
- Low-stock warnings appear before zero.
- Multi-ingredient consumption is atomic: all requirements are consumed or none.
- Storage upgrades increase capacity, not free stock.
- No resource can become negative.

## 12. Heating and Weather

Keep three concepts separate:

**Boiler temperature (°C):** affects brewing speed and served temperature.  
**Street heater output (%):** affects customer comfort/possibly patience and consumes fuel.  
**Outdoor weather:** temperature, snow, wind and event modifiers.

Initial weather:
| Weather | Gameplay effect |
|---|---|
| Light Snow | Baseline |
| Blizzard Gusts | Higher warmth demand and heating load |
| Freezing Rain | Changes drink preference and ambience |
| Aurora Night | Special travelers or limited recipe opportunity |

Weather must change decisions, not merely the background. Avoid stacking too many penalties at once.

## 13. Economy and Progression

Currencies:
- **Coins:** stock and upgrades.
- **Comfort XP:** long-term progression.
- **Daily objective progress:** short-term target.

Upgrade categories:
| Category | Examples | Effects |
|---|---|---|
| Brewing | Improved Boiler, Faster Valve | Brew speed / stability |
| Storage | Larger Cup Rack, Pantry Shelves | Capacity |
| Heating | Insulation, Efficient Radiator | Fuel efficiency / comfort |
| Service | Better Tray, Clear Order Board | Service feedback / patience |
| Attraction | Fairy Lights, Awning, Bench | Visitors / comfort |
| Automation | Auto Cup Feeder, Ingredient Dispenser | Reduces repetitive steps |

Each upgrade needs a clear effect and, where possible, a visible environmental change. Avoid meaningless tiny percentage upgrades. Automation should reduce repetition without removing the tactile service identity.

## 14. Daily Specials and Events

Examples:
- Double Marshmallows for Frozen Travelers.
- Cinnamon Night.
- Commuter Rush.
- Warm Hands Campaign.
- Aurora Special.

Events can include a regular returning, a brief wind gust, a delivery discount, or a dog waiting near the kiosk. Keep events occasional and charming.

## 15. UI / UX

**Top-left:** day, weather, time, outdoor temperature, traveler target.  
**Top-right:** current order, steps, input prompts, current step.  
**World/workstation:** ingredients, cups, boiler, heater, tray, earnings jar.  
**Bottom edge:** critical stock, restock, heater and upgrade hints.

Contextual panels:
- Recipe board opens when inspected.
- Quality forecast appears during preparation.
- Final result appears after serving.
- Low-stock warning appears when relevant.
- Upgrade shop opens on demand.

Hierarchy: customer/order first, current interaction second, critical resource warnings third, secondary stats last. Use icons plus labels; do not rely on color alone. Respect mobile safe areas and touch target sizes.

Customer waiting state should show patience (Patient / Waiting / Getting Cold / Impatient). After serving, transition to satisfaction/reward feedback. Do not show “Cozy” while the customer is simultaneously communicating that they are freezing unless those are explicitly separate metrics.

## 16. Audio

Ambient: soft winter wind, muffled town ambience, indoor room tone, occasional bell.  
Interactions: cup placement, scoop, brewing hiss, lever, marshmallows, sleeve, serving bell, coins.  
Feedback: soft step confirmation, warm excellent-service cue, subtle low-stock/fuel warning.  
Music: calm and loopable; weather variants can add layers rather than replace the whole track.

## 17. Accessibility and Devices

- Desktop keyboard/mouse first; touch support required for mobile/tablet.
- Remappable controls where feasible.
- Adjustable UI scale, reduced motion, reduced screen shake.
- Audio sliders and mute.
- Critical prompts remain visible long enough to read.
- No state communicated by color alone.
- Responsive layout preserves customer/order focal point.
- On narrow screens, collapse secondary stock/recipe panels; keep current order and interaction target prominent.

## 18. Content Scope

### Prototype vertical slice
- One kiosk scene.
- Blizzard Gusts weather.
- Three recipes: Rich Cocoa, Deluxe Cocoa, Spiced Cider.
- Three customer archetypes.
- One daily objective.
- Cups, ingredients, fuel, coins.
- Manual preparation interactions.
- Quality forecast and final result.
- Restock and 5–8 upgrades.
- Persistent progression.

### MVP
- Four recipes including Ginger Tea.
- Five or six customer archetypes.
- Three weather types.
- Daily specials and end-of-day summary.
- 12–18 upgrades.
- Lightweight returning travelers.
- Responsive touch UI.
- RUN.world persistence and analytics.

### Post-MVP
More locations, customer stories, seasons, weather, cosmetics, recipes, optional social features.

## 19. Prototype Balance Defaults

These are initial test values, not final balance:
| Variable | Initial value |
|---|---:|
| Starting coins | 100 |
| Cups | 14 / 30 |
| Cocoa blend | 18 / 25 |
| Milk | 20 / 30 |
| Fuel | 75% |
| Boiler temperature | 92°C |
| Daily traveler target | 15 |
| Patience | 45–70 seconds |
| Rich Cocoa price | 10 |
| Deluxe Cocoa price | 15 |
| Spiced Cider price | 12 |
| Ginger Tea price | 11 |

Store all tuning values in configuration data.

## 20. Acceptance Criteria

- New player understands first order without external instructions.
- Recipe checklist matches recipe definition exactly.
- Every completed step consumes intended resources exactly once.
- Invalid actions do not mutate state.
- Restock never exceeds capacity.
- Order generator never creates impossible orders.
- Patience stops after service.
- Final quality is calculated only after serving.
- Rewards are granted exactly once.
- Save survives reload for coins, upgrades, unlocked recipes, day progress, and settings.
- Active-order reload either restores a safe serialized order or restarts it without duplicate rewards.
- Game works at desktop and mobile aspect ratios in RUN.world.

## 21. Roadmap

**Phase 0 — Foundation:** RUN project, scene scaling, assets, input, save adapter, private deploy.  
**Phase 1 — Core loop:** customer, order clipboard, cup, brew, ingredients, serve, payment.  
**Phase 2 — Management:** inventory, restock, fuel, boiler, heater, patience, quality.  
**Phase 3 — Progression:** coins, Comfort XP, upgrades, recipe unlocks, day summary, saves.  
**Phase 4 — Content/polish:** customers, weather, specials, art, animation, audio, mobile.  
**Phase 5 — Release:** hosted tests, performance, metadata, acceptance checklist, public publish.

## 22. Open Design Decisions

Decide through prototype testing:
- Exact day length and end condition.
- Whether multiple customers queue.
- Temperature decay and brew timing.
- Heater interaction style.
- Mobile tap-to-interact versus virtual cursor.
- Whether drinks can be corrected before handoff.
- Final economy and upgrade costs.

Do not build complex versions before testing the simplest playable loop.
