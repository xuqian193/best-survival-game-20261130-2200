// Keyboard and mouse state. The game loop reads this each frame and
// consumes the edge-triggered "pressed" set, so a key press fires once.
export function createInput() {
  return {
    keys: new Set(),
    pressed: new Set(),
    mouseX: 0,
    mouseY: 0,
    mouseDown: false,
    clicked: false,
    clickX: 0,
    clickY: 0,
  };
}

export function attachInput(input, canvas) {
  const down = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (!input.keys.has(e.key)) input.pressed.add(e.key);
    input.keys.add(e.key);
  };
  const up = (e) => input.keys.delete(e.key);
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.pressed.clear();
  });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouseX = ((e.clientX - r.left) / r.width) * canvas.width;
    input.mouseY = ((e.clientY - r.top) / r.height) * canvas.height;
  });
  canvas.addEventListener('mousedown', (e) => {
    input.mouseDown = true;
    const r = canvas.getBoundingClientRect();
    input.clickX = ((e.clientX - r.left) / r.width) * canvas.width;
    input.clickY = ((e.clientY - r.top) / r.height) * canvas.height;
    input.clicked = true;
  });
  window.addEventListener('mouseup', () => {
    input.mouseDown = false;
  });
}

export function endFrame(input) {
  input.pressed.clear();
  input.clicked = false;
}

export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.keys.has('a') || input.keys.has('A') || input.keys.has('ArrowLeft')) x -= 1;
  if (input.keys.has('d') || input.keys.has('D') || input.keys.has('ArrowRight')) x += 1;
  if (input.keys.has('w') || input.keys.has('W') || input.keys.has('ArrowUp')) y -= 1;
  if (input.keys.has('s') || input.keys.has('S') || input.keys.has('ArrowDown')) y += 1;
  return { x, y };
}

export function wasPressed(input, ...keys) {
  return keys.some((k) => input.pressed.has(k));
}
