// Emberfall — Last Light: the whole simulation. No DOM, no canvas, so
// Node tests can import it directly. The renderer only draws this state.
import { CONFIG, NODE_KINDS } from './config.js';
import { makeRandom, range } from './random.js';

const TAU = Math.PI * 2;

export function cycleLength() {
  return CONFIG.dayLength + CONFIG.nightLength;
}

export function phaseAt(timeInCycle) {
  if (timeInCycle < CONFIG.dawnLength) return 'dawn';
  if (timeInCycle < CONFIG.dayLength - CONFIG.duskLength) return 'day';
  if (timeInCycle < CONFIG.dayLength) return 'dusk';
  return 'night';
}

export function clockText(state) {
  const t = state.time % cycleLength();
  let mins;
  if (t < CONFIG.dayLength) mins = (t / CONFIG.dayLength) * 720;
  else mins = 720 + ((t - CONFIG.dayLength) / CONFIG.nightLength) * 720;
  const total = 360 + mins;
  const hh = Math.floor(total / 60) % 24;
  const mm = Math.floor(total % 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

export function hasBuilding(state, kind) {
  return state.buildings.some((b) => b.kind === kind);
}

export function nearestLitFire(state, x, y, radius) {
  for (const b of state.buildings) {
    if (b.kind !== 'campfire') continue;
    const dx = b.x - x;
    const dy = b.y - y;
    if (dx * dx + dy * dy <= radius * radius) return b;
  }
  return null;
}

export function playerGuardedByFire(state) {
  return !!nearestLitFire(state, state.player.x, state.player.y, CONFIG.fireWarmRadius);
}

export function objectiveText(state) {
  if (state.won || state.dead) return '';
  const inv = state.inv;
  const missing = (cost) => {
    const parts = [];
    for (const res of Object.keys(cost)) {
      const left = cost[res] - inv[res];
      if (left > 0) parts.push(left + ' more ' + res);
    }
    return parts;
  };
  if (!hasBuilding(state, 'campfire')) {
    const parts = missing(CONFIG.buildCosts.campfire);
    if (parts.length === 0) return 'Stockpile ready — press B to build your campfire!';
    return 'Gather ' + parts.join(' and ') + ' for a campfire';
  }
  if (!hasBuilding(state, 'shelter')) {
    const parts = missing(CONFIG.buildCosts.shelter);
    if (parts.length === 0) return 'Stockpile ready — press B to build your shelter!';
    return 'Gather ' + parts.join(' and ') + ' for a shelter';
  }
  if (state.day < CONFIG.winDay) {
    if (state.phase === 'night' || state.phase === 'dusk') {
      return 'Night is dangerous — stay near your fire until dawn';
    }
    return 'Survive until dawn of Day ' + CONFIG.winDay + ' — keep fed and warm';
  }
  return 'Rescue comes at dawn — hold on!';
}

export function createWorld(seed) {
  const rng = makeRandom(seed);
  const state = {
    seed,
    rng,
    time: 0,
    day: 1,
    phase: 'dawn',
    player: {
      x: CONFIG.campX,
      y: CONFIG.campY + 60,
      hp: CONFIG.maxHealth,
      hunger: CONFIG.maxHunger,
      facing: -Math.PI / 2,
      swingCooldown: 0,
      swingAnim: 0,
      walkTime: 0,
      moving: false,
    },
    inv: { wood: 0, stone: 0, berries: 0, fiber: 0 },
    nodes: [],
    buildings: [],
    wolves: [],
    particles: [],
    floaters: [],
    stats: { gathered: 0, drivenOff: 0, buildings: 0, berriesEaten: 0, byRes: { wood: 0, stone: 0, berries: 0, fiber: 0 } },
    banner: null,
    toast: null,
    gatherProgress: 0,
    gatherTargetId: null,
    buildMenuOpen: false,
    won: false,
    dead: false,
    events: [],
    shake: 0,
    wolfNear: false,
    spawnNight: 0,
    nightCount: 0,
  };
  scatterNodes(state, rng);
  setBanner(state, 'Day 1 — gather wood and stone before dark', 5);
  return state;
}

function scatterNodes(state, rng) {
  let id = 1;
  for (const kind of NODE_KINDS) {
    const count = CONFIG.nodeCounts[kind];
    let placed = 0;
    let tries = 0;
    while (placed < count && tries < 800) {
      tries++;
      const x = range(rng, 70, CONFIG.worldWidth - 70);
      const y = range(rng, 70, CONFIG.worldHeight - 70);
      const dcx = x - CONFIG.campX;
      const dcy = y - CONFIG.campY;
      if (dcx * dcx + dcy * dcy < CONFIG.campClearRadius * CONFIG.campClearRadius) continue;
      let ok = true;
      for (const n of state.nodes) {
        const dx = n.x - x;
        const dy = n.y - y;
        if (dx * dx + dy * dy < CONFIG.nodeMinGap * CONFIG.nodeMinGap) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const spec = CONFIG.nodeYield[kind];
      state.nodes.push({ id: id++, kind, x, y, hitsLeft: spec.hits, maxHits: spec.hits, wobble: rng() * TAU });
      placed++;
    }
  }
}

export function setBanner(state, text, seconds) {
  state.banner = { text, until: state.time + seconds };
}

export function setToast(state, text) {
  state.toast = { text, until: state.time + 2.5 };
}

export function addFloater(state, x, y, text, color) {
  state.floaters.push({ x, y, text, color: color || '#ffe9a8', life: 1.4, maxLife: 1.4 });
}

export function addParticles(state, x, y, count, color, speed, life) {
  for (let i = 0; i < count; i++) {
    const a = state.rng() * TAU;
    const s = range(state.rng, speed * 0.3, speed);
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 20,
      life: range(state.rng, life * 0.5, life),
      maxLife: life,
      size: range(state.rng, 2, 4.5),
      color,
      kind: 'burst',
    });
  }
}

export function nearestNode(state, maxDist) {
  const p = state.player;
  let best = null;
  let bestD = maxDist;
  for (const n of state.nodes) {
    const dx = n.x - p.x;
    const dy = n.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best ? { node: best, dist: bestD } : null;
}

function applyGatherHit(state, node) {
  const spec = CONFIG.nodeYield[node.kind];
  state.inv[spec.res] += spec.amount;
  state.stats.gathered += spec.amount;
  state.stats.byRes[spec.res] += spec.amount;
  addFloater(state, node.x, node.y - 24, '+' + spec.amount + ' ' + CONFIG.nodeLabels[node.kind], '#ffe9a8');
  addParticles(state, node.x, node.y, 8, node.kind === 'tree' ? '#7ec850' : '#d8d8d8', 70, 0.6);
  state.events.push('chop');
  node.hitsLeft -= 1;
  if (node.hitsLeft <= 0) {
    state.nodes = state.nodes.filter((n) => n.id !== node.id);
    addParticles(state, node.x, node.y, 14, '#c9a86a', 90, 0.8);
    if (state.gatherTargetId === node.id) {
      state.gatherTargetId = null;
      state.gatherProgress = 0;
    }
  }
}

export function tryGatherStep(state, dt, held) {
  if (!held) {
    state.gatherProgress = 0;
    state.gatherTargetId = null;
    return;
  }
  const found = nearestNode(state, CONFIG.gatherRange);
  if (!found) {
    state.gatherProgress = 0;
    state.gatherTargetId = null;
    return;
  }
  if (state.gatherTargetId !== found.node.id) {
    state.gatherTargetId = found.node.id;
    state.gatherProgress = 0;
  }
  state.gatherProgress += dt / CONFIG.gatherTime;
  if (state.gatherProgress >= 1) {
    state.gatherProgress = 0;
    applyGatherHit(state, found.node);
  }
}

export function trySwing(state) {
  const p = state.player;
  if (state.won || state.dead) return false;
  if (p.swingCooldown > 0) return false;
  p.swingCooldown = CONFIG.axeCooldown;
  p.swingAnim = 0.28;
  state.events.push('swing');
  let hitSomething = false;
  // Wolves in reach and inside the wide arc.
  for (const w of [...state.wolves]) {
    const dx = w.x - p.x;
    const dy = w.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > CONFIG.axeReach + 14) continue;
    let ang = Math.atan2(dy, dx) - p.facing;
    while (ang > Math.PI) ang -= TAU;
    while (ang < -Math.PI) ang += TAU;
    if (Math.abs(ang) > CONFIG.axeArc / 2 + 0.25) continue;
    hitSomething = true;
    w.hp -= CONFIG.axeDamage;
    w.x += (dx / (d || 1)) * 26;
    w.y += (dy / (d || 1)) * 26;
    addParticles(state, w.x, w.y, 10, '#ff5a4e', 120, 0.5);
    state.shake = Math.max(state.shake, CONFIG.shakeOnHit);
    state.events.push('hit');
    if (w.hp <= 0) {
      state.wolves = state.wolves.filter((o) => o !== w);
      state.stats.drivenOff += 1;
      addFloater(state, w.x, w.y - 20, 'Wolf driven off!', '#ffb3a0');
    } else {
      w.state = 'flee';
      w.stateTime = CONFIG.wolfFleeTime;
    }
  }
  // An axe swing also harvests a nearby node.
  if (!hitSomething) {
    const found = nearestNode(state, CONFIG.axeReach);
    if (found) {
      applyGatherHit(state, found.node);
      hitSomething = true;
    }
  }
  return true;
}

export function tryEat(state) {
  if (state.won || state.dead) return false;
  if (state.inv.berries <= 0) {
    setToast(state, 'No berries — gather from a berry bush (pink dots)');
    return false;
  }
  state.inv.berries -= 1;
  state.player.hunger = Math.min(CONFIG.maxHunger, state.player.hunger + CONFIG.berryHunger);
  state.player.hp = Math.min(CONFIG.maxHealth, state.player.hp + CONFIG.berryHealth);
  state.stats.berriesEaten += 1;
  state.events.push('eat');
  addFloater(state, state.player.x, state.player.y - 30, '+26 food  +6 health', '#ff9ecf');
  return true;
}

export function tryBuild(state, kind) {
  if (state.won || state.dead) return false;
  const cost = CONFIG.buildCosts[kind];
  if (!cost) return false;
  if ((kind === 'campfire' || kind === 'shelter') && hasBuilding(state, kind)) {
    setToast(state, 'You already have a ' + CONFIG.buildNames[kind]);
    return false;
  }
  for (const res of Object.keys(cost)) {
    if (state.inv[res] < cost[res]) {
      setToast(state, 'Need ' + cost[res] + ' ' + res + ' — you have ' + state.inv[res]);
      return false;
    }
  }
  const p = state.player;
  const dcx = p.x - CONFIG.campX;
  const dcy = p.y - CONFIG.campY;
  if (Math.hypot(dcx, dcy) > CONFIG.buildRadius) {
    setToast(state, 'Too far from camp — build near the clearing');
    return false;
  }
  for (const res of Object.keys(cost)) state.inv[res] -= cost[res];
  const bx = Math.max(40, Math.min(CONFIG.worldWidth - 40, p.x + Math.cos(p.facing) * 34));
  const by = Math.max(40, Math.min(CONFIG.worldHeight - 40, p.y + Math.sin(p.facing) * 34));
  state.buildings.push({ kind, x: bx, y: by, lit: kind === 'campfire' });
  state.stats.buildings += 1;
  state.events.push('build');
  addParticles(state, bx, by, 16, '#ffd27a', 100, 0.7);
  setBanner(state, CONFIG.buildNames[kind] + ' built!', 2.5);
  state.buildMenuOpen = false;
  return true;
}

export function trySleep(state) {
  if (state.won || state.dead) return false;
  if (!hasBuilding(state, 'shelter')) {
    setToast(state, 'No shelter yet — build one first (press B)');
    return false;
  }
  const s = state.buildings.find((b) => b.kind === 'shelter');
  const p = state.player;
  if (Math.hypot(s.x - p.x, s.y - p.y) > CONFIG.sleepRange) {
    setToast(state, 'Stand by your shelter to sleep');
    return false;
  }
  if (state.phase !== 'night' && state.phase !== 'dusk') {
    setToast(state, 'Too bright to sleep — wait for night');
    return false;
  }
  state.player.hp = Math.min(CONFIG.maxHealth, state.player.hp + CONFIG.sleepHeal);
  state.events.push('sleep');
  // Skip to the next dawn.
  state.time = state.day * cycleLength();
  state.wolves = [];
  state.phase = 'dawn';
  state.day += 1;
  onNewDay(state);
  return true;
}

function onNewDay(state) {
  // Wolves melt away with the dawn.
  state.wolves = [];
  if (state.day >= CONFIG.winDay && hasBuilding(state, 'campfire') && hasBuilding(state, 'shelter')) {
    state.won = true;
    state.events.push('win');
    setBanner(state, 'Rescue at dawn!', 6);
    return;
  }
  setBanner(state, 'Dawn of Day ' + state.day + (state.day >= CONFIG.winDay ? ' — build a campfire and a shelter!' : ' — the island wakes'), 5);
}

export function spawnWolves(state) {
  const count = CONFIG.wolvesNightOne + (state.day - 1);
  state.nightCount = count;
  const p = state.player;
  for (let i = 0; i < count; i++) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 40; tries++) {
      const a = state.rng() * TAU;
      const d = range(state.rng, 480, 680);
      x = Math.max(40, Math.min(CONFIG.worldWidth - 40, p.x + Math.cos(a) * d));
      y = Math.max(40, Math.min(CONFIG.worldHeight - 40, p.y + Math.sin(a) * d));
      if (Math.hypot(x - p.x, y - p.y) > 420) break;
    }
    state.wolves.push({
      x,
      y,
      hp: CONFIG.wolfHealth,
      state: 'stalk',
      stateTime: 0,
      biteCooldown: 0,
      spikeCooldown: 0,
      facing: Math.atan2(p.y - y, p.x - x),
      walkTime: state.rng() * 10,
    });
  }
  state.events.push('growl');
  setBanner(state, 'Night falls — the wolves are coming', 4);
}

function updateWolves(state, dt) {
  const p = state.player;
  const fire = nearestLitFire(state, p.x, p.y, CONFIG.fireWarmRadius);
  let near = false;
  for (const w of [...state.wolves]) {
    w.biteCooldown = Math.max(0, w.biteCooldown - dt);
    w.spikeCooldown = Math.max(0, w.spikeCooldown - dt);
    w.walkTime += dt;
    const dx = p.x - w.x;
    const dy = p.y - w.y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist < CONFIG.wolfWarnRange) near = true;
    if (w.state === 'flee') {
      w.x -= (dx / dist) * CONFIG.wolfFleeSpeed * dt;
      w.y -= (dy / dist) * CONFIG.wolfFleeSpeed * dt;
      w.stateTime -= dt;
      if (w.stateTime <= 0) {
        if (dist > CONFIG.wolfDespawnRange) {
          state.wolves = state.wolves.filter((o) => o !== w);
          state.stats.drivenOff += 1;
          addFloater(state, w.x, w.y - 20, 'Wolf driven off!', '#ffb3a0');
        } else {
          w.state = 'stalk';
        }
      }
      continue;
    }
    // Wolves will not come within 200 px of a lit campfire.
    const fireNear = nearestLitFire(state, w.x, w.y, CONFIG.fireSafeRadius);
    let mx = dx / dist;
    let my = dy / dist;
    if (fireNear) {
      const fx = w.x - fireNear.x;
      const fy = w.y - fireNear.y;
      const fd = Math.hypot(fx, fy) || 1;
      mx = fx / fd;
      my = fy / fd;
      w.state = 'stalk';
    } else if (dist < CONFIG.wolfLungeRange) {
      w.state = 'lunge';
    } else {
      w.state = 'stalk';
    }
    const speed = w.state === 'lunge' ? CONFIG.wolfLungeSpeed : CONFIG.wolfStalkSpeed;
    w.x += mx * speed * dt;
    w.y += my * speed * dt;
    w.x = Math.max(30, Math.min(CONFIG.worldWidth - 30, w.x));
    w.y = Math.max(30, Math.min(CONFIG.worldHeight - 30, w.y));
    w.facing = Math.atan2(my, mx);
    // Bite — never while the player is guarded by fire.
    if (!fire && dist <= CONFIG.wolfBiteRange && w.biteCooldown <= 0 && !state.won && !state.dead) {
      w.biteCooldown = CONFIG.wolfBiteCooldown;
      p.hp -= CONFIG.wolfBite;
      state.shake = Math.max(state.shake, CONFIG.shakeOnBite);
      state.events.push('bite');
      addFloater(state, p.x, p.y - 30, '-' + CONFIG.wolfBite + ' HP', '#ff6b5e');
      addParticles(state, p.x, p.y, 8, '#ff6b5e', 110, 0.5);
    }
    // Spikes hurt wolves that blunder into them.
    for (const b of state.buildings) {
      if (b.kind !== 'spikes') continue;
      if (Math.hypot(b.x - w.x, b.y - w.y) < CONFIG.spikeRadius && w.spikeCooldown <= 0) {
        w.spikeCooldown = 1.0;
        w.hp -= CONFIG.spikeDamage;
        addParticles(state, w.x, w.y, 10, '#c9a86a', 120, 0.5);
        state.events.push('hit');
        if (w.hp <= 0) {
          state.wolves = state.wolves.filter((o) => o !== w);
          state.stats.drivenOff += 1;
        } else {
          w.state = 'flee';
          w.stateTime = CONFIG.wolfFleeTime;
        }
      }
    }
  }
  state.wolfNear = near;
}

function updateAmbient(state, dt) {
  const rng = state.rng;
  // Falling leaves by day, fireflies and embers by night.
  const rate = state.phase === 'night' ? 0.5 : 0.25;
  if (rng() < rate) {
    const p = state.player;
    const x = p.x + range(rng, -500, 500);
    const y = p.y + range(rng, -320, 320);
    if (state.phase === 'night') {
      state.particles.push({
        x, y, vx: range(rng, -12, 12), vy: range(rng, -18, 6),
        life: range(rng, 1.5, 3), maxLife: 3, size: range(rng, 1.5, 3),
        color: rng() < 0.5 ? '#ffe9a8' : '#ffb46b', kind: 'firefly',
      });
    } else {
      state.particles.push({
        x, y, vx: range(rng, -25, -8), vy: range(rng, 12, 30),
        life: range(rng, 2, 4), maxLife: 4, size: range(rng, 2, 4),
        color: '#8fce5f', kind: 'leaf',
      });
    }
  }
  // Campfire embers.
  for (const b of state.buildings) {
    if (b.kind !== 'campfire') continue;
    if (rng() < 0.6) {
      state.particles.push({
        x: b.x + range(rng, -10, 10), y: b.y + range(rng, -6, 6),
        vx: range(rng, -8, 8), vy: range(rng, -55, -25),
        life: range(rng, 0.6, 1.4), maxLife: 1.4, size: range(rng, 1.5, 3.5),
        color: rng() < 0.6 ? '#ffb46b' : '#ff7a3c', kind: 'ember',
      });
    }
  }
}

export function update(state, dt, input) {
  if (state.won || state.dead) return;
  if (dt <= 0) return;
  const prevPhase = state.phase;
  const prevDay = state.day;
  state.time += dt;
  const inCycle = state.time % cycleLength();
  state.day = Math.floor(state.time / cycleLength()) + 1;
  state.phase = phaseAt(inCycle);

  if (state.day !== prevDay) {
    onNewDay(state);
    if (state.won) return;
  }
  if (state.phase !== prevPhase) {
    if (state.phase === 'dusk' && state.spawnNight !== state.day) {
      state.spawnNight = state.day;
      spawnWolves(state);
    } else if (state.phase === 'night') {
      setBanner(state, 'Night — stay warm, stay fed', 3);
    } else if (state.phase === 'dawn') {
      setBanner(state, 'Dawn of Day ' + state.day, 3);
    }
  }

  // Movement.
  const p = state.player;
  let mx = (input && input.moveX) || 0;
  let my = (input && input.moveY) || 0;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  p.moving = len > 0.1;
  if (p.moving) {
    p.x = Math.max(24, Math.min(CONFIG.worldWidth - 24, p.x + mx * CONFIG.playerSpeed * dt));
    p.y = Math.max(24, Math.min(CONFIG.worldHeight - 24, p.y + my * CONFIG.playerSpeed * dt));
    p.facing = Math.atan2(my, mx);
    p.walkTime += dt;
  }
  p.swingCooldown = Math.max(0, p.swingCooldown - dt);
  p.swingAnim = Math.max(0, p.swingAnim - dt);
  state.shake = Math.max(0, state.shake - dt * 26);

  // Gathering (hold E near a node).
  tryGatherStep(state, dt, !!(input && input.gatherHeld));

  // Hunger always drains; starvation hurts.
  p.hunger = Math.max(0, p.hunger - CONFIG.hungerDrain * dt);
  if (p.hunger <= 0) {
    p.hp -= CONFIG.starveDamage * dt;
  }
  // Cold at night, away from a lit fire.
  if (state.phase === 'night' && !playerGuardedByFire(state)) {
    p.hp -= CONFIG.coldDamage * dt;
  }
  if (p.hp <= 0) {
    p.hp = 0;
    state.dead = true;
    state.events.push('die');
    return;
  }

  updateWolves(state, dt);
  updateAmbient(state, dt);

  // Particles and floating text.
  for (const pt of state.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
  }
  state.particles = state.particles.filter((pt) => pt.life > 0);
  for (const f of state.floaters) {
    f.y -= 34 * dt;
    f.life -= dt;
  }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  if (state.banner && state.time > state.banner.until) state.banner = null;
  if (state.toast && state.time > state.toast.until) state.toast = null;
}

export function endStats(state) {
  return {
    daysSurvived: Math.max(0, state.day - 1),
    gathered: state.stats.gathered,
    drivenOff: state.stats.drivenOff,
    buildings: state.stats.buildings,
    berriesEaten: state.stats.berriesEaten,
  };
}
