'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (file) => readFileSync(path.join(__dirname, '../docs', file), 'utf8');

// 描画の代わりにカメラ位置を記録し、実際の入力処理とフレーム更新を検査する。
async function simulate(seed = 101) {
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
        setAttribute(key, value) {
          this[key] = value;
        },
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
  vm.runInContext(
    `let seed=${seed};Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);`,
    context
  );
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
    auto: element('#autoCruise'),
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

test('speed varies over two laps, with continuous distance, gentle changes and no control flicker', async () => {
  const { frame, slider, kmh, classes, auto } = await simulate();
  let prev = frame(0),
    laps = 0,
    maximum = 0,
    previousSpeed = 100,
    fast,
    slowed = false;
  assert.equal(auto['aria-pressed'], 'true');
  assert.equal(kmh(), 100);
  for (let i = 1; i <= 18000; i++) {
    const cam = frame((i * 1000) / 60);
    if (cam.s < prev.s) laps++;
    const speed = (cam.s - prev.s + (cam.s < prev.s ? 4608 : 0)) * 60 * 3.6;
    assert.ok(speed >= 99.99999 && speed <= 170.00001);
    assert.ok(Math.abs(speed - previousSpeed) * 60 <= 4.001);
    assert.ok(Math.abs(speed - kmh()) < 0.54);
    assert.equal(slider.value, String(kmh()));
    if (speed > 144) fast = true;
    if (fast && speed < 130) slowed = true;
    if (i > 245) assert.ok(classes.has('cruising'));
    maximum = Math.max(maximum, speed);
    previousSpeed = speed;
    prev = cam;
  }
  assert.ok(laps >= 2 && maximum > 150 && slowed);
});

test('different trips have different speed profiles independent of the frame rate', async () => {
  const a = await simulate(8),
    b = await simulate(8),
    c = await simulate(94);
  a.frame(0);
  b.frame(0);
  c.frame(0);
  for (let i = 1; i < 600; i++) a.frame((i * 1000) / 30);
  const end = a.frame(20000);
  assert.ok(Math.abs(end.s - b.frame(20000).s) < 0.001);
  assert.ok(Math.abs(end.s - c.frame(20000).s) > 1);
});

test('manual speed changes are smooth, hold through a loop and AUTO resumes from that speed', async () => {
  const { frame, slider, auto, kmh, classes } = await simulate();
  frame(0);
  slider.value = '170';
  slider.oninput();
  assert.equal(auto['aria-pressed'], 'false');
  for (let ms = 100; ms <= 18000; ms += 100) {
    frame(ms);
    assert.ok(!classes.has('cruising'));
  }
  const top = frame(40000);
  assert.equal(kmh(), 170);
  checkDistance(frame(140000), 100, 170, top.s);
  slider.value = '100';
  slider.oninput();
  frame(141000);
  assert.ok(kmh() >= 166);
  frame(170000);
  assert.equal(kmh(), 100);
  auto.onclick();
  assert.equal(auto['aria-pressed'], 'true');
  frame(180000);
  assert.ok(kmh() > 110);
  auto.onclick();
  assert.equal(auto['aria-pressed'], 'false');
  const chosen = Number(slider.value);
  frame(200000);
  assert.equal(kmh(), chosen);
});

test('steering preserves AUTO while deliberate vertical drags take control', async () => {
  const { frame, fire, slider, auto, kmh } = await simulate();
  const initial = frame(0);
  function drag(x, y, toX, toY) {
    const pointer = { isPrimary: true, pointerId: 1, button: 0, clientX: x, clientY: y };
    fire('pointerdown', pointer);
    fire('pointermove', { ...pointer, clientX: toX, clientY: toY });
    fire('pointerup', { ...pointer, clientX: toX, clientY: toY });
  }
  drag(300, 250, 900, 278);
  assert.ok(frame(3000).x > initial.x);
  assert.equal(auto['aria-pressed'], 'true');
  drag(300, 700, 300, 10);
  assert.equal(slider.value, '170');
  assert.equal(auto['aria-pressed'], 'false');
  frame(30000);
  assert.equal(kmh(), 170);
  drag(300, 10, 300, 700);
  assert.equal(slider.value, '100');
  frame(60000);
  assert.equal(kmh(), 100);
});

test('both sets of speed keys respect the limits and disengage AUTO', async () => {
  const { frame, fire, slider, auto, kmh } = await simulate();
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
    assert.equal(auto['aria-pressed'], 'false');
    assert.equal(Number(slider.value), expected);
    frame((ms += 24000));
    assert.equal(kmh(), expected);
  }
});

test('pause and hidden tabs do not reset the random cruise', async () => {
  const { frame, pause, fire, document, kmh, auto } = await simulate();
  frame(0);
  const before = frame(10000),
    speed = kmh();
  pause();
  frame(17000);
  pause();
  assert.equal(frame(18000).s, before.s);
  document.hidden = true;
  fire('visibilitychange');
  document.hidden = false;
  fire('visibilitychange');
  assert.equal(frame(31000).s, before.s);
  assert.equal(kmh(), speed);
  assert.equal(auto['aria-pressed'], 'true');
  const reference = await simulate();
  reference.frame(0);
  assert.ok(Math.abs(frame(32000).s - reference.frame(11000).s) < 1e-6);
});
