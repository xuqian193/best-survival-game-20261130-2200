// Emberfall — Last Light: all canvas drawing. The simulation never
// touches the canvas; this file only reads sim state and draws it.
import { CONFIG } from './config.js';
import { makeRandom, range } from './random.js';
import { clockText, endStats, hasBuilding, objectiveText, playerGuardedByFire } from './sim.js';

const TAU = Math.PI * 2;

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const rng = makeRandom(1234);
  // Deterministic ground texture: grass blades, flowers, pebbles.
  const decor = [];
  for (let i = 0; i < 260; i++) {
    decor.push({
      x: range(rng, 0, CONFIG.worldWidth),
      y: range(rng, 0, CONFIG.worldHeight),
      kind: rng() < 0.6 ? 'blade' : rng() < 0.5 ? 'flower' : 'pebble',
      s: range(rng, 0.6, 1.4),
      c: rng(),
    });
  }
  const stars = [];
  for (let i = 0; i < 90; i++) {
    stars.push({ x: range(rng, 0, CONFIG.viewWidth), y: range(rng, 0, CONFIG.viewHeight), r: range(rng, 0.6, 1.8), tw: range(rng, 0, TAU) });
  }
  return { canvas, ctx, decor, stars };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha) {
  ctx.fillStyle = 'rgba(12, 18, 26, ' + (alpha || 0.62) + ')';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 233, 168, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, fill, label) {
  panel(ctx, x - 4, y - 4, w + 8, h + 8, 0.55);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = fill;
  if (frac > 0) {
    roundRect(ctx, x, y, Math.max(6, w * frac), h, 5);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 8, y + h / 2 + 0.5);
}

export function cameraFor(state) {
  const p = state.player;
  const x = Math.max(0, Math.min(CONFIG.worldWidth - CONFIG.viewWidth, p.x - CONFIG.viewWidth / 2));
  const y = Math.max(0, Math.min(CONFIG.worldHeight - CONFIG.viewHeight, p.y - CONFIG.viewHeight / 2));
  return { x, y };
}

function nightFactor(state) {
  if (state.phase === 'night') return 1;
  if (state.phase === 'dusk') return 0.55;
  if (state.phase === 'dawn') return 0.3;
  return 0;
}

function drawGround(r, state, cam) {
  const { ctx } = r;
  ctx.fillStyle = '#5d9b45';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  // Soft mottled patches.
  for (const d of r.decor) {
    const sx = d.x - cam.x;
    const sy = d.y - cam.y;
    if (sx < -20 || sx > CONFIG.viewWidth + 20 || sy < -20 || sy > CONFIG.viewHeight + 20) continue;
    if (d.kind === 'blade') {
      ctx.strokeStyle = d.c > 0.5 ? '#6fae52' : '#548c3d';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 2 * d.s, sy - 7 * d.s);
      ctx.stroke();
    } else if (d.kind === 'flower') {
      ctx.fillStyle = d.c > 0.5 ? '#ff9ecf' : '#ffe9a8';
      ctx.beginPath();
      ctx.arc(sx, sy, 2.4 * d.s, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = '#7a7a72';
      ctx.beginPath();
      ctx.arc(sx, sy, 2 * d.s, 0, TAU);
      ctx.fill();
    }
  }
  // The camp clearing: packed dirt where Ash made camp.
  const cx = CONFIG.campX - cam.x;
  const cy = CONFIG.campY - cam.y;
  const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, 190);
  g.addColorStop(0, 'rgba(190, 160, 110, 0.85)');
  g.addColorStop(0.7, 'rgba(170, 140, 95, 0.5)');
  g.addColorStop(1, 'rgba(170, 140, 95, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, 190, 0, TAU);
  ctx.fill();
}

function drawTree(ctx, n, t) {
  const sway = Math.sin(t * 0.9 + n.wobble) * 2;
  ctx.fillStyle = '#6b4a2b';
  ctx.fillRect(n.x - 4, n.y - 6, 8, 22);
  ctx.fillStyle = '#2f6b2a';
  ctx.beginPath();
  ctx.arc(n.x + sway, n.y - 26, 24, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#3a7d33';
  ctx.beginPath();
  ctx.arc(n.x - 12 + sway, n.y - 14, 16, 0, TAU);
  ctx.arc(n.x + 13 + sway, n.y - 15, 15, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#4c9a3f';
  ctx.beginPath();
  ctx.arc(n.x - 6 + sway, n.y - 34, 12, 0, TAU);
  ctx.fill();
  if (n.hitsLeft < n.maxHits) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(n.x - 8, n.y - 2);
    ctx.lineTo(n.x + 8, n.y + 8);
    ctx.stroke();
  }
}

function drawRock(ctx, n) {
  ctx.fillStyle = '#8d8d88';
  ctx.beginPath();
  ctx.moveTo(n.x - 20, n.y + 8);
  ctx.lineTo(n.x - 12, n.y - 14);
  ctx.lineTo(n.x + 8, n.y - 18);
  ctx.lineTo(n.x + 20, n.y + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a9a9a2';
  ctx.beginPath();
  ctx.moveTo(n.x - 12, n.y - 14);
  ctx.lineTo(n.x + 8, n.y - 18);
  ctx.lineTo(n.x + 14, n.y - 4);
  ctx.lineTo(n.x - 4, n.y - 2);
  ctx.closePath();
  ctx.fill();
}

function drawBush(ctx, n, t) {
  ctx.fillStyle = '#2c5e2a';
  ctx.beginPath();
  ctx.arc(n.x - 10, n.y, 13, 0, TAU);
  ctx.arc(n.x + 10, n.y, 13, 0, TAU);
  ctx.arc(n.x, n.y - 10, 14, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ff7fa8';
  const bob = Math.sin(t * 1.4 + n.wobble) * 1.2;
  for (const [ox, oy] of [[-10, -6], [8, -12], [12, 2], [-2, -14], [2, 4]]) {
    ctx.beginPath();
    ctx.arc(n.x + ox, n.y + oy + bob, 3.2, 0, TAU);
    ctx.fill();
  }
}

function drawGrass(ctx, n) {
  ctx.strokeStyle = '#7ec850';
  ctx.lineWidth = 2;
  for (const ox of [-8, -2, 4, 9]) {
    ctx.beginPath();
    ctx.moveTo(n.x + ox, n.y + 6);
    ctx.quadraticCurveTo(n.x + ox + 2, n.y - 8, n.x + ox + 5, n.y - 14);
    ctx.stroke();
  }
}

function drawNode(ctx, n, t) {
  if (n.kind === 'tree') drawTree(ctx, n, t);
  else if (n.kind === 'rock') drawRock(ctx, n);
  else if (n.kind === 'bush') drawBush(ctx, n, t);
  else drawGrass(ctx, n);
}

function drawCampfire(ctx, b, t) {
  // Stone ring.
  ctx.fillStyle = '#8d8d88';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * 20, b.y + Math.sin(a) * 14, 6, 0, TAU);
    ctx.fill();
  }
  // Logs.
  ctx.strokeStyle = '#6b4a2b';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(b.x - 12, b.y + 4);
  ctx.lineTo(b.x + 12, b.y - 4);
  ctx.moveTo(b.x - 12, b.y - 4);
  ctx.lineTo(b.x + 12, b.y + 4);
  ctx.stroke();
  // Flame.
  const fl = 1 + Math.sin(t * 9 + b.x) * 0.12 + Math.sin(t * 23) * 0.06;
  ctx.fillStyle = '#ff7a3c';
  ctx.beginPath();
  ctx.moveTo(b.x, b.y - 34 * fl);
  ctx.quadraticCurveTo(b.x + 12, b.y - 8, b.x + 7, b.y + 4);
  ctx.quadraticCurveTo(b.x, b.y + 9, b.x - 7, b.y + 4);
  ctx.quadraticCurveTo(b.x - 12, b.y - 8, b.x, b.y - 34 * fl);
  ctx.fill();
  ctx.fillStyle = '#ffd27a';
  ctx.beginPath();
  ctx.moveTo(b.x, b.y - 20 * fl);
  ctx.quadraticCurveTo(b.x + 7, b.y - 4, b.x + 4, b.y + 4);
  ctx.quadraticCurveTo(b.x, b.y + 7, b.x - 4, b.y + 4);
  ctx.quadraticCurveTo(b.x - 7, b.y - 4, b.x, b.y - 20 * fl);
  ctx.fill();
}

function drawShelter(ctx, b) {
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(b.x - 34, b.y - 12, 68, 26);
  ctx.fillStyle = '#8a6a3e';
  ctx.beginPath();
  ctx.moveTo(b.x - 42, b.y - 10);
  ctx.lineTo(b.x, b.y - 44);
  ctx.lineTo(b.x + 42, b.y - 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#5d9b45';
  ctx.beginPath();
  ctx.moveTo(b.x - 38, b.y - 12);
  ctx.lineTo(b.x, b.y - 40);
  ctx.lineTo(b.x + 38, b.y - 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2b1d12';
  ctx.fillRect(b.x - 8, b.y - 2, 16, 16);
  ctx.strokeStyle = '#4a3520';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(b.x - 34, b.y - 12);
  ctx.lineTo(b.x - 34, b.y + 14);
  ctx.moveTo(b.x + 34, b.y - 12);
  ctx.lineTo(b.x + 34, b.y + 14);
  ctx.stroke();
}

function drawSpikes(ctx, b) {
  ctx.fillStyle = '#c9a86a';
  for (const [ox, oy, h] of [[-14, 6, 26], [0, -6, 32], [14, 6, 26]]) {
    ctx.beginPath();
    ctx.moveTo(b.x + ox - 5, b.y + oy + 8);
    ctx.lineTo(b.x + ox, b.y + oy - h);
    ctx.lineTo(b.x + ox + 5, b.y + oy + 8);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBuilding(ctx, b, t) {
  if (b.kind === 'campfire') drawCampfire(ctx, b, t);
  else if (b.kind === 'shelter') drawShelter(ctx, b);
  else drawSpikes(ctx, b);
}

function drawPlayer(ctx, p, t, opts) {
  const bob = p.moving ? Math.sin(p.walkTime * 11) * 2.5 : Math.sin(t * 2) * 1;
  const x = p.x;
  const y = p.y + bob * 0.4;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x, p.y + 16, 14, 5, 0, 0, TAU);
  ctx.fill();
  // Cloak body (purple hood).
  ctx.fillStyle = '#7b5cc9';
  ctx.beginPath();
  ctx.moveTo(x, y - 26);
  ctx.quadraticCurveTo(x + 13, y - 20, x + 12, y + 2);
  ctx.lineTo(x + 12, y + 14);
  ctx.lineTo(x - 12, y + 14);
  ctx.lineTo(x - 12, y + 2);
  ctx.quadraticCurveTo(x - 13, y - 20, x, y - 26);
  ctx.fill();
  // Hood + face.
  ctx.fillStyle = '#6a4fb8';
  ctx.beginPath();
  ctx.arc(x, y - 20, 10, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#f2c9a0';
  ctx.beginPath();
  ctx.arc(x + Math.cos(p.facing) * 3, y - 19, 6.5, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#2b1d12';
  ctx.beginPath();
  ctx.arc(x + Math.cos(p.facing) * 5 - 2, y - 20, 1.2, 0, TAU);
  ctx.arc(x + Math.cos(p.facing) * 5 + 2.5, y - 20, 1.2, 0, TAU);
  ctx.fill();
  // Axe: held out, swings in an arc while swinging.
  const swing = p.swingAnim > 0 ? (1 - p.swingAnim / 0.28) * 2.2 - 0.6 : 0.5;
  const ax = p.facing + swing;
  const hx = x + Math.cos(ax) * 20;
  const hy = y - 4 + Math.sin(ax) * 20;
  ctx.strokeStyle = '#6b4a2b';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(p.facing) * 8, y + 2);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = '#c8ccd4';
  ctx.beginPath();
  ctx.arc(hx, hy, 7, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#9aa0ab';
  ctx.beginPath();
  ctx.arc(hx + 2, hy - 1, 4, 0, TAU);
  ctx.fill();
  if (opts && opts.gatherProgress > 0) {
    // Progress ring over the head while gathering.
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y - 38, 11, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y - 38, 11, -Math.PI / 2, -Math.PI / 2 + opts.gatherProgress * TAU);
    ctx.stroke();
  }
}

function drawWolf(ctx, w, t) {
  const bob = Math.sin(w.walkTime * 9) * 2;
  const x = w.x;
  const y = w.y + bob * 0.3;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x, w.y + 12, 18, 5, 0, 0, TAU);
  ctx.fill();
  // Pale rim so the wolf reads at night.
  ctx.strokeStyle = 'rgba(220, 228, 255, 0.75)';
  ctx.lineWidth = 2;
  // Tail.
  ctx.strokeStyle = '#8d99b5';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(w.facing) * 16, y);
  ctx.quadraticCurveTo(
    x - Math.cos(w.facing) * 28,
    y - 10 + bob,
    x - Math.cos(w.facing) * 24,
    y - 16 + bob,
  );
  ctx.stroke();
  // Body.
  ctx.fillStyle = '#7d8aa8';
  ctx.beginPath();
  ctx.ellipse(x, y, 20, 11, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(220, 228, 255, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(x, y, 20, 11, 0, 0, TAU);
  ctx.stroke();
  // Head.
  const hx = x + Math.cos(w.facing) * 20;
  const hy = y + Math.sin(w.facing) * 8 - 4;
  ctx.fillStyle = '#8d99b5';
  ctx.beginPath();
  ctx.arc(hx, hy, 9, 0, TAU);
  ctx.fill();
  // Ears.
  ctx.fillStyle = '#6d7a99';
  ctx.beginPath();
  ctx.moveTo(hx - 5, hy - 6);
  ctx.lineTo(hx - 7, hy - 14);
  ctx.lineTo(hx - 1, hy - 8);
  ctx.moveTo(hx + 5, hy - 6);
  ctx.lineTo(hx + 7, hy - 14);
  ctx.lineTo(hx + 1, hy - 8);
  ctx.fill();
  // Snout.
  ctx.fillStyle = '#aab4cc';
  ctx.beginPath();
  ctx.ellipse(hx + Math.cos(w.facing) * 7, hy + Math.sin(w.facing) * 3 + 2, 5, 3.5, w.facing, 0, TAU);
  ctx.fill();
  // Red eyes.
  const ex = hx + Math.cos(w.facing) * 3;
  const ey = hy - 2;
  ctx.fillStyle = '#ff2e1f';
  ctx.beginPath();
  ctx.arc(ex - 3, ey, 1.8, 0, TAU);
  ctx.arc(ex + 3, ey, 1.8, 0, TAU);
  ctx.fill();
  // Fleeing: show a little panic line.
  if (w.state === 'flee') {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', x, y - 22);
  }
  // Health bar when hurt.
  if (w.hp < CONFIG.wolfHealth) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(x - 16, y - 26, 32, 5);
    ctx.fillStyle = '#ff5a4e';
    ctx.fillRect(x - 15, y - 25, 30 * (w.hp / CONFIG.wolfHealth), 3);
  }
}

function drawEntities(ctx, state, t) {
  const drawables = [];
  for (const n of state.nodes) drawables.push({ y: n.y, fn: () => drawNode(ctx, n, t) });
  for (const b of state.buildings) drawables.push({ y: b.y, fn: () => drawBuilding(ctx, b, t) });
  for (const w of state.wolves) drawables.push({ y: w.y, fn: () => drawWolf(ctx, w, t) });
  drawables.push({
    y: state.player.y,
    fn: () => drawPlayer(ctx, state.player, t, { gatherProgress: state.gatherProgress }),
  });
  drawables.sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();
}

function drawParticles(ctx, state, cam) {
  for (const pt of state.particles) {
    const sx = pt.x - cam.x;
    const sy = pt.y - cam.y;
    if (sx < -10 || sx > CONFIG.viewWidth + 10 || sy < -10 || sy > CONFIG.viewHeight + 10) continue;
    const a = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = pt.kind === 'firefly' ? 0.4 + 0.6 * Math.abs(Math.sin(pt.life * 6)) : a;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(sx, sy, pt.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFloaters(ctx, state, cam) {
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px system-ui, sans-serif';
  for (const f of state.floaters) {
    const sx = f.x - cam.x;
    const sy = f.y - cam.y;
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life / 0.6));
    ctx.fillStyle = '#1a1a1a';
    ctx.fillText(f.text, sx + 1, sy + 1);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, sx, sy);
  }
  ctx.globalAlpha = 1;
}

export function drawWorld(r, state, t) {
  const { ctx } = r;
  const cam = cameraFor(state);
  const shx = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
  const shy = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
  ctx.save();
  ctx.translate(shx, shy);
  drawGround(r, state, cam);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawEntities(ctx, state, t);
  drawParticles(ctx, state, cam);
  drawFloaters(ctx, state, cam);
  ctx.restore();
  // Night darkness, then light, then the living things again on top.
  const nf = nightFactor(state);
  if (nf > 0) {
    ctx.fillStyle = 'rgba(7, 11, 34, ' + (0.62 * nf).toFixed(3) + ')';
    ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
    // Stars and moon.
    ctx.fillStyle = '#fff';
    for (const s of r.stars) {
      ctx.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + s.tw))) * nf;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = nf;
    ctx.fillStyle = '#f4f1de';
    ctx.beginPath();
    ctx.arc(CONFIG.viewWidth - 90, 66, 26, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(7, 11, 34, 0.35)';
    ctx.beginPath();
    ctx.arc(CONFIG.viewWidth - 80, 58, 22, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Warm halos around lit fires, and a small pool around Ash.
    ctx.globalCompositeOperation = 'lighter';
    for (const b of state.buildings) {
      if (b.kind !== 'campfire') continue;
      const bx = b.x - cam.x;
      const by = b.y - cam.y;
      const g = ctx.createRadialGradient(bx, by, 8, bx, by, 230);
      g.addColorStop(0, 'rgba(255, 170, 70, 0.5)');
      g.addColorStop(0.55, 'rgba(255, 140, 50, 0.18)');
      g.addColorStop(1, 'rgba(255, 140, 50, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, 230, 0, TAU);
      ctx.fill();
    }
    const px = state.player.x - cam.x;
    const py = state.player.y - cam.y;
    const pg = ctx.createRadialGradient(px, py, 4, px, py, 120);
    pg.addColorStop(0, 'rgba(255, 220, 150, 0.16)');
    pg.addColorStop(1, 'rgba(255, 220, 150, 0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, 120, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // Ash and the wolves stay readable above the dark.
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    for (const w of state.wolves) drawWolf(ctx, w, t);
    drawPlayer(ctx, state.player, t, { gatherProgress: state.gatherProgress });
    ctx.restore();
  }
  ctx.restore();
  return cam;
}

function dialIcon(ctx, x, y, r, state) {
  ctx.fillStyle = 'rgba(12, 18, 26, 0.62)';
  ctx.beginPath();
  ctx.arc(x, y, r + 4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 233, 168, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const frac = (state.time % (CONFIG.dayLength + CONFIG.nightLength)) / (CONFIG.dayLength + CONFIG.nightLength);
  const a = -Math.PI / 2 + frac * TAU;
  // Day arc (gold) and night arc (blue).
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + (CONFIG.dayLength / (CONFIG.dayLength + CONFIG.nightLength)) * TAU);
  ctx.stroke();
  ctx.strokeStyle = '#7d8fd4';
  ctx.beginPath();
  ctx.arc(x, y, r, -Math.PI / 2 + (CONFIG.dayLength / (CONFIG.dayLength + CONFIG.nightLength)) * TAU, Math.PI * 1.5);
  ctx.stroke();
  const mx = x + Math.cos(a) * r;
  const my = y + Math.sin(a) * r;
  ctx.fillStyle = state.phase === 'night' ? '#e8ecff' : '#ffd27a';
  ctx.beginPath();
  ctx.arc(mx, my, 5, 0, TAU);
  ctx.fill();
}

export function drawHUD(r, state, ui) {
  const { ctx } = r;
  const W = CONFIG.viewWidth;
  // Top-left: health and hunger.
  bar(ctx, 20, 18, 240, 16, state.player.hp / CONFIG.maxHealth, '#e5484d', 'HP ' + Math.ceil(state.player.hp) + ' / 100');
  bar(ctx, 20, 48, 240, 16, state.player.hunger / CONFIG.maxHunger, '#f5a524', 'Food ' + Math.ceil(state.player.hunger) + ' / 100');
  // Top-center: day, clock, dial.
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px system-ui, sans-serif';
  panel(ctx, W / 2 - 130, 12, 260, 40, 0.62);
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('Day ' + state.day + '  ·  ' + clockText(state), W / 2, 33);
  dialIcon(ctx, W / 2 + 152, 32, 15, state);
  // Objective line under the top bar.
  const obj = objectiveText(state);
  ctx.font = 'bold 15px system-ui, sans-serif';
  const ow = ctx.measureText(obj).width + 28;
  panel(ctx, W / 2 - ow / 2, 58, ow, 28, 0.55);
  ctx.fillStyle = '#fff';
  ctx.fillText(obj, W / 2, 73);
  // Inventory bar, bottom-left.
  const inv = state.inv;
  const items = [
    ['Wood', inv.wood, '#c9a86a'],
    ['Stone', inv.stone, '#a9a9a2'],
    ['Berries', inv.berries, '#ff7fa8'],
    ['Fiber', inv.fiber, '#7ec850'],
  ];
  let ix = 20;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (const [name, count, color] of items) {
    const label = name + ' ' + count;
    const w = ctx.measureText(label).width + 30;
    panel(ctx, ix, CONFIG.viewHeight - 44, w, 30, 0.6);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ix + 13, CONFIG.viewHeight - 29, 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, ix + 23, CONFIG.viewHeight - 28);
    ix += w + 8;
  }
  // Control hints, bottom-right.
  ctx.textAlign = 'right';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('WASD move · E gather · F eat berry · B build · Space axe · P pause · M mute', W - 18, CONFIG.viewHeight - 14);
  // Build menu.
  if (state.buildMenuOpen) drawBuildMenu(r, state);
  // Wolf warning.
  if (state.wolfNear && !state.won && !state.dead) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px system-ui, sans-serif';
    const warn = 'WOLF NEARBY — click / Space to swing your axe!';
    const ww = ctx.measureText(warn).width + 30;
    ctx.fillStyle = 'rgba(180, 20, 10, 0.85)';
    roundRect(ctx, W / 2 - ww / 2, 96, ww, 34, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(warn, W / 2, 114);
    // Reddened screen edges.
    const g = ctx.createRadialGradient(W / 2, CONFIG.viewHeight / 2, CONFIG.viewHeight * 0.42, W / 2, CONFIG.viewHeight / 2, CONFIG.viewHeight * 0.75);
    g.addColorStop(0, 'rgba(200, 30, 20, 0)');
    g.addColorStop(1, 'rgba(200, 30, 20, 0.4)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, CONFIG.viewHeight);
  }
  // Banner.
  if (state.banner) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 24px system-ui, sans-serif';
    const bw = ctx.measureText(state.banner.text).width + 44;
    panel(ctx, W / 2 - bw / 2, 150, bw, 44, 0.7);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(state.banner.text, W / 2, 173);
  }
  // Toast (small message under the banner).
  if (state.toast) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 15px system-ui, sans-serif';
    const tw = ctx.measureText(state.toast.text).width + 30;
    panel(ctx, W / 2 - tw / 2, 202, tw, 30, 0.65);
    ctx.fillStyle = '#fff';
    ctx.fillText(state.toast.text, W / 2, 217);
  }
  // Sleep prompt near a shelter at night.
  const shelter = state.buildings.find((b) => b.kind === 'shelter');
  if (shelter && (state.phase === 'night' || state.phase === 'dusk')) {
    const d = Math.hypot(shelter.x - state.player.x, shelter.y - state.player.y);
    if (d < CONFIG.sleepRange) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText('Press Z to sleep in your shelter until dawn', W / 2, CONFIG.viewHeight - 64);
    }
  }
  // Mute indicator.
  if (ui && ui.muted) {
    ctx.textAlign = 'right';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('Muted (M)', W - 18, 108);
  }
}

function drawBuildMenu(r, state) {
  const { ctx } = r;
  const W = CONFIG.viewWidth;
  const rows = [
    { key: '1', kind: 'campfire' },
    { key: '2', kind: 'shelter' },
    { key: '3', kind: 'spikes' },
  ];
  const mw = 380;
  const mh = 44 + rows.length * 44;
  const mx = W - mw - 20;
  const my = 120;
  panel(ctx, mx, my, mw, mh, 0.78);
  ctx.textAlign = 'left';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('Build — near camp (keys 1-3, B closes)', mx + 16, my + 26);
  rows.forEach((row, i) => {
    const y = my + 48 + i * 44;
    const cost = CONFIG.buildCosts[row.kind];
    const afford = Object.keys(cost).every((res) => state.inv[res] >= cost[res]);
    const owned = (row.kind !== 'spikes' && hasBuilding(state, row.kind));
    ctx.fillStyle = afford && !owned ? 'rgba(255, 233, 168, 0.14)' : 'rgba(0,0,0,0.25)';
    roundRect(ctx, mx + 10, y - 18, mw - 20, 36, 7);
    ctx.fill();
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = afford && !owned ? '#fff' : 'rgba(255,255,255,0.55)';
    const costText = Object.keys(cost).map((res) => cost[res] + ' ' + res).join(' + ');
    ctx.fillText('[' + row.key + ']  ' + CONFIG.buildNames[row.kind] + '  —  ' + costText + (owned ? '  (built)' : ''), mx + 20, y + 5);
  });
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText('Fire keeps you warm and keeps wolves away. Shelter lets you sleep.', mx + 16, my + mh - 12);
}

function drawButton(ctx, b, hover) {
  ctx.fillStyle = hover ? '#ffb46b' : '#ff9a3c';
  roundRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#241505';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

export function titleButtons() {
  return [
    { id: 'start', label: 'Begin — survive 3 nights', x: 110, y: 470, w: 320, h: 56 },
    { id: 'help', label: 'How to play', x: 110, y: 540, w: 320, h: 48 },
  ];
}

export function endButtons() {
  return [{ id: 'again', label: 'Play again (R)', x: CONFIG.viewWidth / 2 - 130, y: 540, w: 260, h: 52 }];
}

export function helpButtons() {
  return [{ id: 'back', label: 'Back to title', x: CONFIG.viewWidth / 2 - 110, y: 600, w: 220, h: 48 }];
}

export function drawTitle(r, state, t, hoverId) {
  const { ctx } = r;
  const W = CONFIG.viewWidth;
  drawWorld(r, state, t);
  ctx.fillStyle = 'rgba(8, 12, 24, 0.55)';
  ctx.fillRect(0, 0, W, CONFIG.viewHeight);
  // Ash standing clear of the buttons, at the right.
  ctx.save();
  ctx.translate(1010, 430);
  const fake = { ...state.player, x: 0, y: 0, moving: false, walkTime: 0, swingAnim: 0, facing: -Math.PI / 2 };
  ctx.scale(2.1, 2.1);
  drawPlayer(ctx, fake, t, { gatherProgress: 0 });
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'italic 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Ash, the forager', 1010, 540);
  // Title block, left side.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffb46b';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('E M B E R F A L L', 110, 150);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('Last Light', 104, 232);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('A lone forager. A cold island. Three nights until rescue.', 110, 282);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Gather by day. Keep the fire lit. Drive off the wolves.', 110, 316);
  ctx.fillText('Reach dawn of Day 4 with a campfire and a shelter —', 110, 342);
  ctx.fillText('and the rescue boat comes for you.', 110, 368);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText('WASD move · E gather · F eat · B build · Space / click axe · P pause · M mute', 110, 420);
  for (const b of titleButtons()) drawButton(ctx, b, hoverId === b.id);
  ctx.textAlign = 'center';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText('Original art, sounds and story — made for the make.fun survival bounty.', W / 2, CONFIG.viewHeight - 18);
}

export function drawHelp(r, hoverId) {
  const { ctx } = r;
  const W = CONFIG.viewWidth;
  const H = CONFIG.viewHeight;
  ctx.fillStyle = '#1d2b1e';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255, 233, 168, 0.08)';
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.arc((i * 173) % W, (i * 97) % H, 3, 0, TAU);
    ctx.fill();
  }
  panel(ctx, W / 2 - 330, 60, 660, 510, 0.85);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('How to survive', W / 2 - 300, 112);
  ctx.fillStyle = '#fff';
  ctx.font = '16px system-ui, sans-serif';
  const lines = [
    ['Move', 'WASD or arrow keys. Click a spot to walk toward it.'],
    ['Gather', 'Walk up to a tree, rock, bush or grass tuft and hold E.'],
    ['Fight', 'Click or press Space to swing your axe. Two hits kill a wolf.'],
    ['Eat', 'Press F to eat a berry: +26 food, +6 health.'],
    ['Build', 'Press B, then 1 campfire, 2 shelter, 3 spikes — near camp.'],
    ['Sleep', 'Stand by your shelter at night and press Z: heal +30, skip to dawn.'],
    ['Cold', 'At night you freeze away from fire. A lit campfire warms 240 px.'],
    ['Hunger', 'Food drains all day. At zero food, your health drains.'],
    ['Wolves', 'Two come the first night, one more each night after.'],
    ['Win', 'Reach dawn of Day 4 with a campfire AND a shelter built.'],
  ];
  let y = 152;
  for (const [head, body] of lines) {
    ctx.fillStyle = '#ffb46b';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(head, W / 2 - 300, y);
    ctx.fillStyle = '#fff';
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(body, W / 2 - 210, y);
    y += 34;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('P pauses. M mutes. R restarts after the end. Good luck, Ash.', W / 2 - 300, y + 8);
  for (const b of helpButtons()) drawButton(ctx, b, hoverId === b.id);
}

export function drawPaused(r) {
  const { ctx } = r;
  ctx.fillStyle = 'rgba(8, 12, 24, 0.6)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('PAUSED', CONFIG.viewWidth / 2, CONFIG.viewHeight / 2 - 10);
  ctx.fillStyle = '#fff';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Press P or click to carry on', CONFIG.viewWidth / 2, CONFIG.viewHeight / 2 + 34);
}

export function drawEnd(r, state, hoverId) {
  const { ctx } = r;
  const W = CONFIG.viewWidth;
  const H = CONFIG.viewHeight;
  const s = endStats(state);
  ctx.fillStyle = state.won ? 'rgba(10, 26, 18, 0.82)' : 'rgba(26, 10, 12, 0.82)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = state.won ? '#ffe9a8' : '#ff8a7a';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(state.won ? 'RESCUED AT DAWN' : 'THE ISLAND KEEPS YOU', W / 2, 150);
  ctx.fillStyle = '#fff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(
    state.won
      ? 'The boat found your fire on the morning of Day 4. Ash goes home.'
      : 'Ash fell on Day ' + state.day + '. The fire burned out, and the island went quiet.',
    W / 2,
    196,
  );
  panel(ctx, W / 2 - 260, 240, 520, 240, 0.75);
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffe9a8';
  const rows = [
    ['Days survived', String(s.daysSurvived)],
    ['Resources gathered', String(s.gathered)],
    ['Wolves driven off', String(s.drivenOff)],
    ['Buildings raised', String(s.buildings)],
    ['Berries eaten', String(s.berriesEaten)],
  ];
  let y = 282;
  for (const [label, value] of rows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.fillText(label, W / 2 - 230, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(value, W / 2 + 230, y);
    y += 36;
  }
  for (const b of endButtons()) drawButton(ctx, b, hoverId === b.id);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('Tip: eat before you sleep, and never let the fire go out.', W / 2, 628);
}
