// Emberfall — Last Light: game loop, screen state machine, buttons and
// the per-frame update and draw. The simulation lives in sim.js, the
// drawing in render.js, the staged screenshots in shots.js.
import { CONFIG } from './config.js';
import {
  createWorld,
  endStats,
  tryBuild,
  tryEat,
  trySleep,
  trySwing,
  update,
} from './sim.js';
import {
  createRenderer,
  drawEnd,
  drawHUD,
  drawHelp,
  drawPaused,
  drawTitle,
  drawWorld,
  endButtons,
  helpButtons,
  titleButtons,
} from './render.js';
import { attachInput, createInput, endFrame, moveVector, wasPressed } from './input.js';
import { createAudio, ensureAudio, playSound, setMuted, updateFireAudio } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const renderer = createRenderer(canvas);
const input = createInput();
attachInput(input, canvas);
const audio = createAudio();

let state = createWorld(7);
let screen = 'title';
let shotMode = null;
let lastTime = performance.now();
let elapsed = 0;
let hoverId = null;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
if (shotName) {
  shotMode = applyShot(shotName, params.get('seed') || '7');
}

function buttonAt(buttons, x, y) {
  for (const b of buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
  }
  return null;
}

function hoverButtonId() {
  if (screen === 'title') return buttonAt(titleButtons(), input.mouseX, input.mouseY);
  if (screen === 'help') return buttonAt(helpButtons(), input.mouseX, input.mouseY);
  if (screen === 'won' || screen === 'dead') return buttonAt(endButtons(), input.mouseX, input.mouseY);
  return null;
}

function restart(seed) {
  state = createWorld(seed === undefined ? Math.floor(Math.random() * 1e9) : seed);
  screen = 'playing';
  statusLine.textContent = 'Playing — survive until dawn of Day 4.';
}

function drainEvents() {
  for (const e of state.events) {
    if (e === 'chop' || e === 'pickup') playSound(audio, 'chop');
    else if (e === 'eat') playSound(audio, 'eat');
    else if (e === 'growl') playSound(audio, 'growl');
    else if (e === 'bite') playSound(audio, 'bite');
    else if (e === 'build') playSound(audio, 'build');
    else if (e === 'sleep') playSound(audio, 'sleep');
    else if (e === 'win') playSound(audio, 'win');
    else if (e === 'die') playSound(audio, 'die');
    else if (e === 'hit') playSound(audio, 'hit');
    else if (e === 'swing') playSound(audio, 'swing');
  }
  state.events.length = 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  elapsed += dt;
  hoverId = hoverButtonId();

  if (shotMode) {
    // A staged screenshot frame: frozen, no input, no time advance.
    drawShotFrame();
    endFrame(input);
    return;
  }

  if (screen === 'playing') {
    if (wasPressed(input, 'p', 'P')) {
      screen = 'paused';
    } else if (wasPressed(input, 'm', 'M')) {
      setMuted(audio, !audio.muted);
    } else if (wasPressed(input, 'b', 'B')) {
      state.buildMenuOpen = !state.buildMenuOpen;
    } else if (state.buildMenuOpen && wasPressed(input, '1')) {
      tryBuild(state, 'campfire');
    } else if (state.buildMenuOpen && wasPressed(input, '2')) {
      tryBuild(state, 'shelter');
    } else if (state.buildMenuOpen && wasPressed(input, '3')) {
      tryBuild(state, 'spikes');
    } else if (wasPressed(input, 'f', 'F')) {
      tryEat(state);
    } else if (wasPressed(input, 'z', 'Z')) {
      trySleep(state);
    }
    if (wasPressed(input, ' ') || input.clicked) {
      // Click far away walks toward it; click near Ash swings the axe.
      if (input.clicked) {
        const px = state.player.x;
        const py = state.player.y;
        // Convert screen click to world coordinates via the camera.
        const camX = Math.max(0, Math.min(CONFIG.worldWidth - CONFIG.viewWidth, px - CONFIG.viewWidth / 2));
        const camY = Math.max(0, Math.min(CONFIG.worldHeight - CONFIG.viewHeight, py - CONFIG.viewHeight / 2));
        const worldX = input.clickX + camX;
        const worldY = input.clickY + camY;
        const d = Math.hypot(worldX - px, worldY - py);
        if (d < 130) {
          trySwing(state);
        } else {
          state.clickTarget = { x: worldX, y: worldY };
        }
      } else {
        trySwing(state);
      }
    }
    // Click-to-walk target.
    let mx = 0;
    let my = 0;
    const mv = moveVector(input);
    if (mv.x !== 0 || mv.y !== 0) {
      mx = mv.x;
      my = mv.y;
      state.clickTarget = null;
    } else if (state.clickTarget) {
      const dx = state.clickTarget.x - state.player.x;
      const dy = state.clickTarget.y - state.player.y;
      const d = Math.hypot(dx, dy);
      if (d < 12) {
        state.clickTarget = null;
      } else {
        mx = dx / d;
        my = dy / d;
      }
    }
    update(state, dt, { moveX: mx, moveY: my, gatherHeld: input.keys.has('e') || input.keys.has('E') });
    updateFireAudio(audio, state, dt);
    drainEvents();
    if (state.won) {
      screen = 'won';
      statusLine.textContent = 'Rescued at dawn! Days survived: ' + endStats(state).daysSurvived + '.';
    } else if (state.dead) {
      screen = 'dead';
      statusLine.textContent = 'Ash did not survive. Press R to try again.';
    }
    drawWorld(renderer, state, elapsed);
    drawHUD(renderer, state, { muted: audio.muted });
  } else if (screen === 'paused') {
    if (wasPressed(input, 'p', 'P') || input.clicked) screen = 'playing';
    drawWorld(renderer, state, elapsed);
    drawHUD(renderer, state, { muted: audio.muted });
    drawPaused(renderer);
  } else if (screen === 'title') {
    update(state, dt, { moveX: 0, moveY: 0, gatherHeld: false });
    if (state.dead || state.won) state = createWorld(7); // keep the backdrop alive
    if (wasPressed(input, 'Enter') || wasPressed(input, ' ')) {
      ensureAudio(audio);
      screen = 'playing';
      statusLine.textContent = 'Playing — survive until dawn of Day 4.';
    } else if (input.clicked) {
      const hit = buttonAt(titleButtons(), input.clickX, input.clickY);
      if (hit === 'start') {
        ensureAudio(audio);
        screen = 'playing';
        statusLine.textContent = 'Playing — survive until dawn of Day 4.';
      } else if (hit === 'help') {
        screen = 'help';
      }
    }
    drawTitle(renderer, state, elapsed, hoverId);
  } else if (screen === 'help') {
    if (wasPressed(input, 'Escape') || input.clicked) {
      const hit = input.clicked ? buttonAt(helpButtons(), input.clickX, input.clickY) : null;
      if (hit === 'back' || wasPressed(input, 'Escape')) screen = 'title';
    }
    drawHelp(renderer, hoverId);
  } else if (screen === 'won' || screen === 'dead') {
    if (wasPressed(input, 'r', 'R')) {
      restart();
    } else if (input.clicked) {
      const hit = buttonAt(endButtons(), input.clickX, input.clickY);
      if (hit === 'again') restart();
    }
    drawEnd(renderer, state, hoverId);
  }
  endFrame(input);
}

function drawShotFrame() {
  if (!shotMode) return;
  if (shotMode.screen === 'title') {
    drawTitle(renderer, shotMode.state, shotMode.t, null);
  } else if (shotMode.screen === 'won') {
    drawEnd(renderer, shotMode.state, null);
  } else {
    drawWorld(renderer, shotMode.state, shotMode.t);
    drawHUD(renderer, shotMode.state, { muted: false });
  }
  window.__shotReady = true;
}

window.__emberfall = {
  state: () => state,
  screen: () => screen,
  restart,
};

requestAnimationFrame(frame);
