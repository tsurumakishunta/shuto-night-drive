'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => readFileSync(path.join(__dirname, '../docs', file), 'utf8');

// 描画の代わりにカメラ位置を記録し、実際の入力処理とフレーム更新を検査する。
async function simulate() {
  const handlers = {};
  const elements = new Map();
  const events = {
    addEventListener(name, fn) {
      (handlers[name] ??= []).push(fn);
    },
  };
  function element(name) {
    if (!elements.has(name))
      elements.set(name, {
        ...events,
        classList: { toggle() {}, remove() {}, contains: () => false },
        setAttribute() {},
        setPointerCapture() {},
        getBoundingClientRect: () => ({ width: 1280, height: 720 }),
      });
    return elements.get(name);
  }

  let render, camera;
  const document = { ...events, querySelector: element, hidden: false };
  const context = vm.createContext({
    document,
    window: events,
    devicePixelRatio: 1,
    performance: { now: () => 0 },
    matchMedia: () => ({ matches: false }),
    ResizeObserver: class {
      observe() {}
    },
    requestAnimationFrame(fn) {
      render = fn;
    },
    cancelAnimationFrame() {
      render = undefined;
    },
    loadDriveFacades: () => [],
    driveRenderer: () => ({
      resize() {},
      draw(view) {
        camera = view;
      },
    }),
  });
  for (const file of ['drive.js', 'main.js']) vm.runInContext(read(file), context, { filename: file });
  await new Promise((resolve) => setImmediate(resolve));
  function fire(type, props) {
    for (const listener of handlers[type]) listener({ target: {}, preventDefault() {}, ...props });
  }
  return {
    frame(ms) {
      render?.(ms);
      assert.equal(element('#kmh').textContent, '170');
      return camera;
    },
    fire,
    document,
    pause: element('#play').onclick,
  };
}

function checkDistance(camera, seconds) {
  const d = ((seconds * 170) / 3.6) % 4608;
  assert.ok(Math.abs(camera.s - d) < 1e-6, `expected ${d} m, got ${camera.s} m`);
}

test('170 km/h fixed through two laps and a change in frame rate', async () => {
  const { frame } = await simulate();
  let prev = frame(0),
    laps = 0;
  for (let i = 1; i <= 12600; i++) {
    const cam = frame((i * 1000) / 60);
    checkDistance(cam, i / 60);
    if (cam.s < prev.s) laps++;
    assert.ok(Math.hypot(...cam.eye.map((v, j) => v - prev.eye[j])) < 1);
    prev = cam;
  }
  assert.equal(laps, 2);
  checkDistance(frame(210300), 210.3);
});

test('vertical input leaves speed unchanged and horizontal steering still works', async () => {
  const { frame, fire } = await simulate();
  const initial = frame(0);
  let ms = 0;
  for (const key of ['ArrowDown', 's', 'ArrowUp', 'w']) {
    fire('keydown', { key });
    for (let i = 1; i <= 6; i++) {
      ms += 40;
      checkDistance(frame(ms), ms / 1000);
    }
    fire('keyup', { key });
  }
  const pointer = { isPrimary: true, pointerId: 1, button: 0, clientX: 300, clientY: 100 };
  fire('pointerdown', pointer);
  fire('pointermove', { ...pointer, clientY: 700 });
  fire('pointerup', { ...pointer, clientY: 700 });
  const vertical = frame(1200);
  checkDistance(vertical, 1.2);
  assert.equal(vertical.x, initial.x);
  fire('keydown', { key: 'ArrowRight' });
  const right = frame(1400);
  checkDistance(right, 1.4);
  assert.ok(right.x > initial.x);
});

test('resuming from pause or a hidden tab never jumps forward', async () => {
  const { frame, pause, fire, document } = await simulate();
  frame(0);
  checkDistance(frame(100), 0.1);
  pause();
  checkDistance(frame(2000), 0.1);
  pause();
  checkDistance(frame(3000), 0.1);
  checkDistance(frame(3100), 0.2);
  document.hidden = true;
  fire('visibilitychange');
  document.hidden = false;
  fire('visibilitychange');
  checkDistance(frame(12500), 0.2);
  checkDistance(frame(12600), 0.3);
});
