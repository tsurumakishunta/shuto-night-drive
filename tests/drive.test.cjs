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
  const slider = element('#cruise');
  const classes = new Set();
  element('#screen').classList = {
    toggle(name, on) {
      if (on) classes.add(name);
      else classes.delete(name);
    },
    remove: (name) => classes.delete(name),
    contains: (name) => classes.has(name),
  };
  const html = read('index.html');
  const range = html.match(/<input\b[^>]*id="cruise"[^>]*>/)[0];
  for (const attr of ['min', 'max', 'value']) {
    slider[attr] = range.match(new RegExp(attr + '="(\\d+)"'))[1];
  }
  assert.deepEqual([slider.min, slider.max, slider.value], ['100', '170', '100']);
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
      const speed = Number(element('#kmh').textContent);
      assert.ok(speed >= 100 && speed <= 170);
      return camera;
    },
    fire,
    slider,
    classes,
    kmh: () => Number(element('#kmh').textContent),
    document,
    pause: element('#play').onclick,
  };
}

function checkDistance(camera, seconds, kmh = 100, start = 0) {
  const d = (start + (seconds * kmh) / 3.6) % 4608;
  assert.ok(Math.abs(camera.s - d) < 1e-6, `expected ${d} m, got ${camera.s} m`);
}

test('start at 100 km/h and hold the slider speed through two laps', async () => {
  const { frame, slider, kmh } = await simulate();
  frame(0);
  assert.equal(kmh(), 100);
  checkDistance(frame(300), 0.3);
  slider.value = '170';
  slider.oninput();
  frame(1300);
  assert.ok(kmh() > 100 && kmh() < 170);
  let prev = frame(5300),
    laps = 0;
  const start = prev.s;
  for (let i = 1; i <= 12600; i++) {
    const cam = frame(5300 + (i * 1000) / 60);
    assert.equal(kmh(), 170);
    checkDistance(cam, i / 60, 170, start);
    if (cam.s < prev.s) laps++;
    assert.ok(Math.hypot(...cam.eye.map((v, j) => v - prev.eye[j])) < 1);
    prev = cam;
  }
  assert.equal(laps, 2);
  slider.value = '133';
  slider.oninput();
  const mid = frame(217300);
  assert.equal(kmh(), 133);
  checkDistance(frame(219300), 2, 133, mid.s);
});

test('the speed readout stays visible until the target is reached', async () => {
  const { frame, slider, classes, kmh } = await simulate();
  frame(0);
  slider.value = '170';
  slider.oninput();
  for (let ms = 100; ms <= 5000; ms += 100) {
    frame(ms);
    assert.ok(!classes.has('cruising'));
  }
  assert.equal(kmh(), 170);
  frame(9000);
  assert.ok(classes.has('cruising'));
});

test('drag up and down to both speed limits without losing steering', async () => {
  const { frame, fire, slider, kmh } = await simulate();
  const initial = frame(0);
  function drag(x, y, toX, toY) {
    const pointer = { isPrimary: true, pointerId: 1, button: 0, clientX: x, clientY: y };
    fire('pointerdown', pointer);
    fire('pointermove', { ...pointer, clientX: toX, clientY: toY });
    fire('pointerup', { ...pointer, clientX: toX, clientY: toY });
  }
  drag(300, 700, 300, 10);
  assert.equal(slider.value, '170');
  assert.equal(frame(5000).x, initial.x);
  assert.equal(kmh(), 170);
  drag(300, 250, 900, 250);
  assert.ok(frame(7000).x > initial.x);
  assert.equal(slider.value, '170');
  drag(300, 10, 300, 700);
  assert.equal(slider.value, '100');
  frame(10000);
  assert.equal(kmh(), 100);
});

test('both sets of speed keys respect the limits and hold the selected speed', async () => {
  const { frame, fire, slider, kmh } = await simulate();
  let ms = 0;
  frame(ms);
  for (const [key, expected] of [
    ['w', 170],
    ['ArrowDown', 100],
    ['ArrowUp', 170],
    ['s', 100],
  ]) {
    fire('keydown', { key });
    for (let i = 0; i < 120; i++) frame((ms += 50));
    fire('keyup', { key });
    assert.equal(Number(slider.value), expected);
    const start = frame((ms += 1000)).s;
    assert.equal(kmh(), expected);
    checkDistance(frame((ms += 1000)), 1, expected, start);
  }
  fire('keydown', { key: 'ArrowUp' });
  fire('keyup', { key: 'ArrowUp' });
  frame(ms + 500);
  assert.equal(kmh(), 101);
});

test('resuming from pause or a hidden tab never jumps forward', async () => {
  const { frame, pause, fire, document, slider, kmh } = await simulate();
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
  slider.value = '150';
  slider.oninput();
  const before = frame(17000);
  pause();
  frame(19000);
  pause();
  assert.equal(frame(20000).s, before.s);
  checkDistance(frame(21000), 1, 150, before.s);
  assert.equal(kmh(), 150);
});
