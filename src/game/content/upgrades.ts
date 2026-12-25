import type { UpgradeDefinition, UpgradeId } from '../types';

export const UPGRADES: Record<UpgradeId, UpgradeDefinition> = {
  'copper-boiler-coil': {
    id: 'copper-boiler-coil',
    name: 'Copper Boiler Coil',
    category: 'brewing',
    cost: 35,
    effectSummary: 'Brews 25% faster with steadier heat.',
    visualNote: 'Adds a glowing copper heating coil ring to the boiler.',
    prerequisiteIds: [],
  },
  'tall-cup-stack': {
    id: 'tall-cup-stack',
    name: 'Tall Cup Rack',
    category: 'storage',
    cost: 30,
    effectSummary: '+15 Paper Cup storage capacity.',
    visualNote: 'Raises the wooden cup rack with a taller stack.',
    prerequisiteIds: [],
  },
  'pantry-jars': {
    id: 'pantry-jars',
    name: 'Deep Pantry Jars',
    category: 'storage',
    cost: 40,
    effectSummary: '+15 capacity for Cocoa, Milk, Cider, Marshmallows & Cinnamon.',
    visualNote: 'Expands the counter jars with brass rim bands.',
    prerequisiteIds: [],
  },
  'brass-radiator': {
    id: 'brass-radiator',
    name: 'Brass Street Radiator',
    category: 'heating',
    cost: 45,
    effectSummary: '30% slower fuel burn & +10% stronger street heater cranks.',
    visualNote: 'Brightens the brass radiator glow outside the window.',
    prerequisiteIds: [],
  },
  'knit-sleeve-basket': {
    id: 'knit-sleeve-basket',
    name: 'Knit Sleeve Basket',
    category: 'service',
    cost: 50,
    effectSummary: 'Unlocks optional Knit Sleeve on Deluxe Cocoa (+3 coins, +15 XP).',
    visualNote: 'Places a woven basket of cozy sleeves on the counter.',
    prerequisiteIds: [],
  },
  'fairy-lights': {
    id: 'fairy-lights',
    name: 'Warm Fairy Lights',
    category: 'attraction',
    cost: 60,
    effectSummary: '+15% customer patience in the blizzard.',
    visualNote: 'Strings glowing amber fairy bulbs across the service window.',
    prerequisiteIds: [],
  },
  'auto-cup-feeder': {
    id: 'auto-cup-feeder',
    name: 'Auto Cup Feeder',
    category: 'automation',
    cost: 85,
    effectSummary: 'Automatically places a Paper Cup when each traveler arrives.',
    visualNote: 'Adds a brass dispenser arm to the cup rack.',
    prerequisiteIds: ['tall-cup-stack'],
  },
};

export const UPGRADE_LIST: UpgradeDefinition[] = Object.values(UPGRADES);
