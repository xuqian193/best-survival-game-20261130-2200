// Emberfall — Last Light: every tuning number in one place.
// No DOM access here, so Node tests can import this file directly.
export const CONFIG = {
  // View and world
  viewWidth: 1280,
  viewHeight: 720,
  worldWidth: 2200,
  worldHeight: 1600,
  campX: 1100,
  campY: 800,
  campClearRadius: 210,

  // Time: a day is 150 s of daylight, a night 75 s. The clock starts at
  // dawn of day 1 (06:00). Dawn and dusk are the first/last 12 s of day.
  dayLength: 150,
  nightLength: 75,
  dawnLength: 12,
  duskLength: 12,
  winDay: 4,

  // Player
  playerSpeed: 245,
  playerRadius: 16,
  gatherRange: 78,
  gatherTime: 0.55,
  axeReach: 92,
  axeArc: 1.9,
  axeCooldown: 0.45,
  axeDamage: 26,

  // Health, hunger, cold
  maxHealth: 100,
  maxHunger: 100,
  hungerDrain: 0.32,
  starveDamage: 2.2,
  coldDamage: 1.6,
  fireWarmRadius: 240,
  fireSafeRadius: 200,
  berryHunger: 26,
  berryHealth: 6,
  sleepHeal: 30,

  // Nodes: counts, yields per hit, hits to deplete.
  nodeCounts: { tree: 26, rock: 14, bush: 12, grass: 16 },
  nodeMinGap: 90,
  nodeYield: { tree: { res: 'wood', amount: 2, hits: 3 }, rock: { res: 'stone', amount: 2, hits: 3 }, bush: { res: 'berries', amount: 3, hits: 2 }, grass: { res: 'fiber', amount: 2, hits: 1 } },
  nodeLabels: { tree: 'Wood', rock: 'Stone', bush: 'Berries', grass: 'Fiber' },

  // Building
  buildRadius: 400,
  buildCosts: {
    campfire: { wood: 5, stone: 3 },
    shelter: { wood: 8, fiber: 4 },
    spikes: { wood: 4, stone: 2 },
  },
  buildNames: { campfire: 'Campfire', shelter: 'Shelter', spikes: 'Wooden Spikes' },
  buildKeys: { campfire: '1', shelter: '2', spikes: '3' },
  spikeDamage: 18,
  spikeRadius: 42,
  sleepRange: 95,

  // Wolves
  wolfHealth: 52,
  wolfBite: 9,
  wolfBiteCooldown: 1.4,
  wolfStalkSpeed: 150,
  wolfLungeSpeed: 330,
  wolfLungeRange: 250,
  wolfBiteRange: 36,
  wolfFleeTime: 0.8,
  wolfFleeSpeed: 265,
  wolfDespawnRange: 420,
  wolfWarnRange: 430,
  wolvesNightOne: 2,

  // Feel
  shakeOnHit: 7,
  shakeOnBite: 9,
};

export const NODE_KINDS = ['tree', 'rock', 'bush', 'grass'];
export const BUILD_KINDS = ['campfire', 'shelter', 'spikes'];
export const RESOURCE_NAMES = ['wood', 'stone', 'berries', 'fiber'];
