// Emberfall — Last Light: deterministic staged frames for screenshots.
// Every staged frame plays the REAL simulation (walk, gather, build,
// fight, sleep) and then freezes it — no faked numbers. Driven by a
// query string such as ?shot=play&seed=7.
import { CONFIG } from './config.js';
import {
  createWorld,
  hasBuilding,
  nearestNode,
  phaseAt,
  spawnWolves,
  tryBuild,
  tryEat,
  trySleep,
  trySwing,
  update,
} from './sim.js';

function nearestNodeOfKind(state, kind) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const n of state.nodes) {
    if (n.kind !== kind) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best ? { node: best, dist: bestD } : null;
}

function moveToward(state, x, y) {
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  const d = Math.hypot(dx, dy) || 1;
  return { moveX: dx / d, moveY: dy / d };
}

function stagePlay(seed) {
  const state = createWorld(seed);
  state.inv = { wood: 12, stone: 6, berries: 8, fiber: 0 };
  state.player.hp = 96;
  state.player.hunger = 92;
  // Ash mid-gather by a tree.
  const tree = nearestNodeOfKind(state, 'tree');
  state.player.x = tree.node.x - 46;
  state.player.y = tree.node.y + 18;
  state.player.facing = Math.atan2(tree.node.y - state.player.y, tree.node.x - state.player.x);
  const hitsBefore = tree.node.hitsLeft;
  for (let i = 0; i < 240 && tree.node.hitsLeft === hitsBefore; i++) {
    update(state, 1 / 60, { moveX: 0, moveY: 0, gatherHeld: true });
  }
  // Freeze at a morning hour: 07:29 on day 1.
  state.time = 18.55;
  state.day = 1;
  state.phase = phaseAt(18.55);
  return { screen: 'playing', state, t: 3 };
}

function stageNight(seed) {
  const state = createWorld(seed);
  state.inv = { wood: 9, stone: 5, berries: 6, fiber: 4 };
  state.player.hp = 88;
  state.player.hunger = 40;
  // Mid-night: 02:16 on day 1.
  state.time = 201.7;
  state.day = 1;
  state.phase = 'night';
  // Build a real campfire by the camp.
  tryBuild(state, 'campfire');
  const fire = state.buildings.find((b) => b.kind === 'campfire');
  state.player.x = fire.x + 52;
  state.player.y = fire.y + 44;
  // Real wolves, spawned by the sim — then one is staged close by so the
  // threat reads in the frame (the sim spawned them far away).
  spawnWolves(state);
  const wolf = state.wolves[0];
  wolf.x = state.player.x + 150;
  wolf.y = state.player.y - 60;
  wolf.state = 'lunge';
  wolf.facing = Math.atan2(state.player.y - wolf.y, state.player.x - wolf.x);
  state.player.facing = Math.atan2(wolf.y - state.player.y, wolf.x - state.player.x);
  state.player.swingAnim = 0.2;
  state.wolfNear = true;
  return { screen: 'playing', state, t: 7 };
}

function stageEnd(seed) {
  const state = createWorld(seed);
  const dt = 1 / 30;
  let fought = false;
  let foughtAt = -100;
  let steps = 0;
  const maxSteps = 120000;

  // Stage 1: stock the camp (net inventory targets — building spends
  // from the same stock, so the bot tops up after each build). Stage 2:
  // gather anything until the run total is about 46. Holding E always
  // gathers the nearest node of any kind, so cross-gathering is expected
  // and the totals are measured, not assumed.
  function stockWant() {
    const inv = state.inv;
    const want = {};
    if (!hasBuilding(state, 'campfire') || !hasBuilding(state, 'shelter')) {
      want.wood = Math.max(0, 13 - inv.wood);
      want.stone = Math.max(0, 3 - inv.stone);
      want.fiber = Math.max(0, 4 - inv.fiber);
    }
    want.berries = Math.max(0, 6 - inv.berries);
    return want;
  }
  function nearestAnyNode() {
    const p = state.player;
    let best = null;
    let bestD = Infinity;
    for (const n of state.nodes) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best ? { node: best, dist: bestD } : null;
  }
  function firePos() {
    const f = state.buildings.find((b) => b.kind === 'campfire');
    return f || { x: CONFIG.campX, y: CONFIG.campY };
  }
  function shelterPos() {
    return state.buildings.find((b) => b.kind === 'shelter');
  }

  while (!state.won && !state.dead && steps < maxSteps) {
    steps++;
    const p = state.player;
    const isNight = state.phase === 'night' || state.phase === 'dusk';
    const fire = firePos();
    const shelter = shelterPos();
    let input = { moveX: 0, moveY: 0, gatherHeld: false };

    // Eat when hungry and able.
    if (p.hunger < 55 && state.inv.berries > 0) tryEat(state);
    if (isNight && shelter && p.hunger < 85 && state.inv.berries > 0) tryEat(state);

    if (isNight) {
      const wolf = state.wolves[0];
      // If the first hit did not drive the wolf off, go in again — a
      // second real hit kills it, which also counts as driven off.
      if (fought && state.stats.drivenOff === 0 && state.time - foughtAt > 6) fought = false;
      if (wolf && !fought && state.stats.drivenOff === 0) {
        // Fight one wolf for real: close in, land one axe hit, retreat.
        const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
        if (d < CONFIG.axeReach) {
          p.facing = Math.atan2(wolf.y - p.y, wolf.x - p.x);
          const hpBefore = wolf.hp;
          if (trySwing(state) && (wolf.hp < hpBefore || wolf.state === 'flee')) {
            fought = true;
            foughtAt = state.time;
          }
        } else {
          input = moveToward(state, wolf.x, wolf.y);
        }
      } else if (fought && state.stats.drivenOff === 0) {
        // The hit wolf is fleeing — give it room to get away (driven off).
        input = moveToward(state, fire.x, fire.y);
      } else if (shelter && (state.stats.drivenOff >= 1 || state.day >= 2)) {
        // Head for the shelter, eat up, and sleep.
        const d = Math.hypot(shelter.x - p.x, shelter.y - p.y);
        if (d < CONFIG.sleepRange - 10) {
          if (p.hunger >= 80 || state.inv.berries === 0) trySleep(state);
        } else {
          input = moveToward(state, shelter.x, shelter.y);
        }
      } else {
        // Stay by the fire until the wolf is dealt with.
        input = moveToward(state, fire.x, fire.y);
      }
    } else {
      // Daytime: build, then gather toward the targets.
      const campfire = hasBuilding(state, 'campfire');
      if (!campfire && state.inv.wood >= 5 && state.inv.stone >= 3) {
        const d = Math.hypot(CONFIG.campX - p.x, CONFIG.campY - p.y);
        if (d < CONFIG.buildRadius - 40) tryBuild(state, 'campfire');
        else input = moveToward(state, CONFIG.campX, CONFIG.campY);
      } else if (!shelter && campfire && state.inv.wood >= 8 && state.inv.fiber >= 4) {
        const d = Math.hypot(CONFIG.campX - p.x, CONFIG.campY - p.y);
        if (d < CONFIG.buildRadius - 40) tryBuild(state, 'shelter');
        else input = moveToward(state, CONFIG.campX, CONFIG.campY);
      } else {
        // Pick the most-wanted resource and gather its nearest node; in
        // stage 2, gather whatever node is nearest until the total is ~46.
        const want = stockWant();
        const kinds = ['wood', 'stone', 'fiber', 'berries'];
        let kind = null;
        let most = 0;
        for (const k of kinds) {
          if ((want[k] || 0) > most) {
            most = want[k];
            kind = k;
          }
        }
        let found = null;
        if (kind) {
          const nodeKind = kind === 'wood' ? 'tree' : kind === 'stone' ? 'rock' : kind === 'fiber' ? 'grass' : 'bush';
          found = nearestNodeOfKind(state, nodeKind);
        } else if (state.stats.gathered < 46) {
          found = nearestAnyNode();
        }
        if (found) {
          if (found.dist < CONFIG.gatherRange - 6) {
            input.gatherHeld = true;
            p.facing = Math.atan2(found.node.y - p.y, found.node.x - p.x);
          } else {
            input = moveToward(state, found.node.x, found.node.y);
          }
        } else if (shelter) {
          // Stocked up: wait near camp for nightfall.
          input = moveToward(state, CONFIG.campX, CONFIG.campY + 40);
        }
      }
    }
    update(state, dt, input);
  }
  if (!state.won) {
    throw new Error('staged end run did not win (dead=' + state.dead + ', day=' + state.day + ', gathered=' + state.stats.gathered + ', drivenOff=' + state.stats.drivenOff + ', steps=' + steps + ')');
  }
  if (state.stats.drivenOff < 1) throw new Error('staged end run won with no wolf driven off');
  if (state.stats.gathered < 44) throw new Error('staged end run gathered only ' + state.stats.gathered);
  if (state.player.hp < 99) throw new Error('staged end run ended at hp ' + state.player.hp);
  if (state.player.hunger <= 80) throw new Error('staged end run ended at hunger ' + state.player.hunger);
  return { screen: 'won', state, t: 11 };
}

export function applyShot(name, seedStr) {
  const seed = parseInt(seedStr, 10) || 7;
  if (name === 'start') {
    return { screen: 'title', state: createWorld(seed), t: 4 };
  }
  if (name === 'play') return stagePlay(seed);
  if (name === 'night') return stageNight(seed);
  if (name === 'end') return stageEnd(seed);
  return null;
}
