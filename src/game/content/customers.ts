import type { CustomerArchetype, CustomerArchetypeId } from '../types';

export const CUSTOMER_ARCHETYPES: Record<CustomerArchetypeId, CustomerArchetype> = {
  'regular-commuter': {
    id: 'regular-commuter',
    name: 'Regular Commuter',
    texturePath: './cdn-assets/textures/customer_regular.webp',
    basePatienceMs: 60000,
    recipeWeights: {
      'rich-cocoa': 45,
      'deluxe-cocoa': 25,
      'spiced-cider': 30,
    },
    speedTipBonus: 1,
    sweetTipBonus: 0,
    greetingLines: {
      'rich-cocoa': [
        'One classic Rich Cocoa, please! It is brisk out here.',
        'My usual Rich Cocoa to thaw my mittens!',
      ],
      'deluxe-cocoa': [
        'Treat day! A Deluxe Cocoa with double marshmallows, please.',
        'Could I get a Deluxe Cocoa? The wind really bites today.',
      ],
      'spiced-cider': [
        'Spiced Apple Cider sounds heavenly right now!',
        'Something orchard-warm—one Spiced Cider, please!',
      ],
    },
    happyLines: [
      'Oh, that warms right down to my toes! Thank you!',
      'Best winter stop in town. See you tomorrow!',
    ],
    okayLines: [
      'Still nice and comforting. Thanks!',
      'That will help against the blizzard.',
    ],
    expiredLines: [
      'Oops, I missed my bus! Next time, friend.',
      'I have to run out of the cold—catch you later!',
    ],
  },
  'busy-commuter': {
    id: 'busy-commuter',
    name: 'Busy Commuter',
    texturePath: './cdn-assets/textures/customer_busy.webp',
    basePatienceMs: 46000,
    recipeWeights: {
      'rich-cocoa': 50,
      'deluxe-cocoa': 15,
      'spiced-cider': 35,
    },
    speedTipBonus: 3,
    sweetTipBonus: 0,
    greetingLines: {
      'rich-cocoa': [
        'Quick Rich Cocoa if you can—train arrives soon!',
        'Need a fast Rich Cocoa for the platform!',
      ],
      'deluxe-cocoa': [
        'Running late, but I really need a Deluxe Cocoa!',
        'Make it snappy with a Deluxe Cocoa, please!',
      ],
      'spiced-cider': [
        'One hot Spiced Cider to go—thank you!',
        'Swift Spiced Apple Cider, please! Hands are numb.',
      ],
    },
    happyLines: [
      'Right on time and piping hot! Keep the change!',
      'Record speed and cozy too. You saved my morning!',
    ],
    okayLines: [
      'Got it just in time. Appreciate it!',
      'Thanks for keeping things moving!',
    ],
    expiredLines: [
      'Shoot, the tram bell rang! Sorry!',
      'No time left—I will swing back later!',
    ],
  },
  'sweet-tooth': {
    id: 'sweet-tooth',
    name: 'Sweet Tooth',
    texturePath: './cdn-assets/textures/customer_sweet.webp',
    basePatienceMs: 66000,
    recipeWeights: {
      'rich-cocoa': 15,
      'deluxe-cocoa': 65,
      'spiced-cider': 20,
    },
    speedTipBonus: 1,
    sweetTipBonus: 3,
    greetingLines: {
      'rich-cocoa': [
        'Ooh, could I grab a cozy Rich Cocoa?',
        'Something chocolatey! One Rich Cocoa, please!',
      ],
      'deluxe-cocoa': [
        'Double marshmallows, please! My hands are freezing!',
        'Heap those marshmallows high—Deluxe Cocoa time!',
      ],
      'spiced-cider': [
        'Ooh, sweet cinnamon smells amazing! Spiced Cider please!',
        'One Spiced Apple Cider with extra cozy vibes!',
      ],
    },
    happyLines: [
      'So sweet and toasty! You are the best!',
      'Look at those marshmallows! Five stars!',
    ],
    okayLines: [
      'Yummy enough to beat the frost!',
      'Nice and sweet, thank you!',
    ],
    expiredLines: [
      'Oh no, my toes are turning into icicles! Bye!',
      'Too chilly to stay—maybe tomorrow!',
    ],
  },
};

export const CUSTOMER_LIST: CustomerArchetype[] = Object.values(CUSTOMER_ARCHETYPES);
