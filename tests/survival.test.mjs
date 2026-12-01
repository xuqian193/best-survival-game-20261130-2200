// Emberfall — Last Light: unit tests for the simulation.
// Run with: node --test tests/survival.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../game/src/config.js';
import {
  createWorld,
  clockText,
  endStats,
  hasBuilding,
  objectiveText,
  phaseAt,
  spawnWolves,
  tryBuild,
  tryEat,
  trySleep,
  trySwing,
  update,
} from '../game/src/sim.js';

function step(state, seconds, input) {
  const inp = input || { moveX: 0, moveY: 0, gatherHeld: false };
  const n = Math.ceil(seconds * 60);
  for (let i = 0; i < n; i++) update(state, 1 / 60, inp);
}

function nodeOf(state, kind) {
  return state.nodes.find((n) => n.kind === kind);
}

function putPlayerNextTo(state, x, y, dist) {
  state.player.x = x - (dist || 40);
  state.player.y = y + 10;
  state.player.facing = Math.atan2(y - state.player.y, x - state.player.x);
}

function give(state, inv) {
  Object.assign(state.inv, inv);
}

function buildBoth(state) {
  give(state, { wood: 20, stone: 10, berries: 5, fiber: 10 });
  assert.equal(tryBuild(state, 'campfire'), true);
  assert.equal(tryBuild(state, 'shelter'), true);
}

// --- Movement ---

test('movement: WASD input moves the player', () => {
  const s = createWorld(7);
  const x0 = s.player.x;
  step(s, 1, { moveX: 1, moveY: 0, gatherHeld: false });
  assert.ok(s.player.x > x0 + 100, 'player should move right, got ' + s.player.x);
});

test('movement: no input means no movement', () => {
  const s = createWorld(7);
  const x0 = s.player.x;
  const y0 = s.player.y;
  step(s, 1);
  assert.equal(s.player.x, x0);
  assert.equal(s.player.y, y0);
});

test('movement: the player stays inside the world', () => {
  const s = createWorld(7);
  s.player.x = 30;
  s.player.y = 30;
  step(s, 2, { moveX: -1, moveY: -1, gatherHeld: false });
  assert.ok(s.player.x >= 24 && s.player.y >= 24);
  assert.ok(s.player.x <= CONFIG.worldWidth - 24 && s.player.y <= CONFIG.worldHeight - 24);
});

// --- Gathering ---

test('gathering: holding E by a tree adds 2 wood per hit', () => {
  const s = createWorld(7);
  const tree = nodeOf(s, 'tree');
  putPlayerNextTo(s, tree.x, tree.y);
  step(s, 0.7, { moveX: 0, moveY: 0, gatherHeld: true });
  assert.equal(s.inv.wood, 2);
  assert.equal(s.stats.gathered, 2);
});

test('gathering: a berry bush gives 3 berries a hit and is gone after 2 hits', () => {
  const s = createWorld(7);
  const bush = nodeOf(s, 'bush');
  putPlayerNextTo(s, bush.x, bush.y);
  step(s, 1.4, { moveX: 0, moveY: 0, gatherHeld: true });
  assert.equal(s.inv.berries, 6);
  assert.equal(s.nodes.some((n) => n.id === bush.id), false);
});

test('gathering: out of range, nothing is gathered', () => {
  const s = createWorld(7);
  const tree = nodeOf(s, 'tree');
  s.player.x = tree.x - 400;
  s.player.y = tree.y;
  step(s, 2, { moveX: 0, moveY: 0, gatherHeld: true });
  assert.equal(s.inv.wood, 0);
  assert.equal(s.stats.gathered, 0);
});

// --- Eating ---

test('eating: a berry restores 26 hunger and 6 health', () => {
  const s = createWorld(7);
  give(s, { berries: 2 });
  s.player.hunger = 50;
  s.player.hp = 80;
  assert.equal(tryEat(s), true);
  assert.equal(s.player.hunger, 76);
  assert.equal(s.player.hp, 86);
  assert.equal(s.inv.berries, 1);
  assert.equal(s.stats.berriesEaten, 1);
});

test('eating: with no berries, eating does nothing', () => {
  const s = createWorld(7);
  s.player.hunger = 50;
  assert.equal(tryEat(s), false);
  assert.equal(s.player.hunger, 50);
});

// --- Starvation ---

test('starvation: at zero hunger, health drains', () => {
  const s = createWorld(7);
  s.player.hunger = 0;
  s.player.hp = 100;
  step(s, 2);
  assert.ok(s.player.hp < 96, 'hp should fall from starvation, got ' + s.player.hp);
});

// --- Building ---

test('building: a campfire deducts the exact cost and appears in the world', () => {
  const s = createWorld(7);
  give(s, { wood: 6, stone: 4 });
  assert.equal(tryBuild(s, 'campfire'), true);
  assert.equal(s.inv.wood, 1);
  assert.equal(s.inv.stone, 1);
  assert.equal(hasBuilding(s, 'campfire'), true);
  assert.equal(s.stats.buildings, 1);
});

test('building: a shelter deducts 8 wood and 4 fiber', () => {
  const s = createWorld(7);
  give(s, { wood: 10, fiber: 6 });
  assert.equal(tryBuild(s, 'shelter'), true);
  assert.equal(s.inv.wood, 2);
  assert.equal(s.inv.fiber, 2);
  assert.equal(hasBuilding(s, 'shelter'), true);
});

test('building: without the resources, building fails and spends nothing', () => {
  const s = createWorld(7);
  give(s, { wood: 4, stone: 3 });
  assert.equal(tryBuild(s, 'campfire'), false);
  assert.equal(s.inv.wood, 4);
  assert.equal(s.inv.stone, 3);
  assert.equal(hasBuilding(s, 'campfire'), false);
});

test('building: too far from camp, building fails', () => {
  const s = createWorld(7);
  give(s, { wood: 10, stone: 10 });
  s.player.x = 200;
  s.player.y = 200;
  assert.equal(tryBuild(s, 'campfire'), false);
  assert.equal(s.inv.wood, 10);
});

// --- Wolves ---

test('wolves: a bite damages health by 9', () => {
  const s = createWorld(7);
  s.time = 140; // dusk: wolves are out, but no cold yet
  spawnWolves(s);
  const w = s.wolves[0];
  w.x = s.player.x + 30;
  w.y = s.player.y;
  step(s, 1);
  assert.equal(s.player.hp, 91);
});

test('wolves: two axe hits kill a wolf', () => {
  const s = createWorld(7);
  spawnWolves(s);
  const w = s.wolves[0];
  putPlayerNextTo(s, w.x, w.y, 50);
  assert.equal(trySwing(s), true);
  assert.equal(w.hp, 26);
  s.player.swingCooldown = 0;
  assert.equal(trySwing(s), true);
  assert.equal(s.wolves.includes(w), false);
  assert.equal(s.stats.drivenOff, 1);
});

test('wolves: two spawn at dusk on night one', () => {
  const s = createWorld(7);
  step(s, 140);
  assert.equal(s.phase, 'dusk');
  assert.equal(s.wolves.length, 2);
});

test('wolves: a player guarded by fire cannot be bitten', () => {
  const s = createWorld(7);
  buildBoth(s);
  const fire = s.buildings.find((b) => b.kind === 'campfire');
  s.player.x = fire.x + 30;
  s.player.y = fire.y + 30;
  s.time = 160; // night
  spawnWolves(s);
  const w = s.wolves[0];
  w.x = s.player.x + 30;
  w.y = s.player.y;
  step(s, 3);
  assert.equal(s.player.hp, 100);
});

// --- Clock ---

test('clock: time advances through dawn, day, dusk and night', () => {
  const s = createWorld(7);
  buildBoth(s);
  const fire = s.buildings.find((b) => b.kind === 'campfire');
  s.player.x = fire.x + 30;
  s.player.y = fire.y + 30;
  assert.equal(s.phase, 'dawn');
  assert.equal(clockText(s), '06:00');
  step(s, 60);
  assert.equal(s.phase, 'day');
  step(s, 80);
  assert.equal(s.phase, 'dusk');
  step(s, 15);
  assert.equal(s.phase, 'night');
  assert.match(clockText(s), /^\d\d:\d\d$/);
});

test('clock: the day counter increments after a full cycle', () => {
  const s = createWorld(7);
  buildBoth(s);
  const fire = s.buildings.find((b) => b.kind === 'campfire');
  s.player.x = fire.x + 30;
  s.player.y = fire.y + 30;
  s.player.hunger = 100;
  step(s, 226);
  assert.equal(s.day, 2);
  assert.equal(s.phase, 'dawn');
});

// --- Cold ---

test('cold: at night away from fire, health drains', () => {
  const s = createWorld(7);
  s.time = 160; // night
  s.player.hp = 100;
  s.player.hunger = 100;
  step(s, 5);
  assert.ok(s.player.hp < 93, 'cold should drain health, got ' + s.player.hp);
});

test('cold: near a lit campfire at night, no cold damage', () => {
  const s = createWorld(7);
  buildBoth(s);
  const fire = s.buildings.find((b) => b.kind === 'campfire');
  s.player.x = fire.x + 30;
  s.player.y = fire.y + 30;
  s.time = 160; // night
  s.player.hp = 100;
  s.player.hunger = 100;
  step(s, 5);
  assert.equal(s.player.hp, 100);
});

// --- Sleeping ---

test('sleeping: in a shelter at night, sleep skips to dawn and heals 30', () => {
  const s = createWorld(7);
  buildBoth(s);
  const shelter = s.buildings.find((b) => b.kind === 'shelter');
  s.player.x = shelter.x + 20;
  s.player.y = shelter.y + 20;
  s.time = 170; // night of day 1
  s.phase = phaseAt(170);
  s.player.hp = 50;
  assert.equal(trySleep(s), true);
  assert.equal(s.day, 2);
  assert.equal(s.phase, 'dawn');
  assert.equal(s.player.hp, 80);
});

test('sleeping: with no shelter, sleep fails', () => {
  const s = createWorld(7);
  s.time = 170;
  assert.equal(trySleep(s), false);
  assert.equal(s.day, 1);
});

// --- Win and death ---

test('win: reaching dawn of day 4 with campfire and shelter wins', () => {
  const s = createWorld(7);
  buildBoth(s);
  const fire = s.buildings.find((b) => b.kind === 'campfire');
  s.player.x = fire.x + 30;
  s.player.y = fire.y + 30;
  s.time = 674; // just before dawn of day 4
  s.player.hp = 100;
  s.player.hunger = 100;
  step(s, 3);
  assert.equal(s.won, true);
  assert.equal(s.day, 4);
  const stats = endStats(s);
  assert.equal(stats.buildings, 2);
});

test('death: health reaching zero ends the run', () => {
  const s = createWorld(7);
  s.player.hp = 1;
  s.player.hunger = 0;
  step(s, 2);
  assert.equal(s.dead, true);
  assert.equal(s.player.hp, 0);
});

// --- Objective line ---

test('objective: with the campfire stockpile ready it says so, never "gather zero more"', () => {
  const s = createWorld(7);
  give(s, { wood: 5, stone: 3 });
  const text = objectiveText(s);
  assert.match(text, /ready/i);
  assert.doesNotMatch(text, /zero more/i);
  assert.doesNotMatch(text, /gather 0 more/i);
});

test('objective: no stockpile state ever says "gather zero more"', () => {
  for (let wood = 0; wood <= 6; wood++) {
    for (let stone = 0; stone <= 4; stone++) {
      for (let fiber = 0; fiber <= 5; fiber++) {
        const s = createWorld(7);
        give(s, { wood, stone, fiber });
        const text = objectiveText(s).toLowerCase();
        assert.doesNotMatch(text, /zero more/);
        assert.doesNotMatch(text, /gather 0 more/);
      }
    }
  }
});
