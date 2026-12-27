'use strict';
const $ = (selector) => document.querySelector(selector);
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const lerp = (a, b, s) => a + (b - a) * s;
const ease = (s) => ((s = clamp(s)), s * s * (3 - 2 * s));
function rng(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function layer(w, h, opaque = false) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c.getContext('2d', { alpha: !opaque });
}
function gradient(ctx, x, y, a, b, colors) {
  const grad = ctx.createLinearGradient(x, y, a, b);
  for (const [at, color] of colors) grad.addColorStop(at, color);
  return grad;
}
function fillPath(g, points, color) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  g.closePath();
  g.fill();
}
const viewport = $('#screen');
const canvas = $('#roadView');
const frame = { width: 0, height: 0, pixel: 1 };
let scene, pointer, startPoint, animation, last;
let nextFrame = 0;
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
let dirty = true;

function repaint() {
  dirty = true;
}

function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  frame.width = width;
  frame.height = height;
  frame.pixel = Math.min(devicePixelRatio, 2, Math.sqrt(2600000 / (width * height)));
  scene?.resize();
  repaint();
}

function tick(now) {
  animation = requestAnimationFrame(tick);
  if (!scene || (!dirty && (paused || now < nextFrame - 0.5))) return;
  const dt = paused || last === undefined ? 0 : Math.max(0, (now - last) / 1000);
  nextFrame = Math.max(now, nextFrame + 1000 / 60);
  last = now;
  dirty = false;
  scene.draw(now / 1000, dt);
}

function restartClock() {
  // タブが非表示だった時間や一時停止中の時間を移動距離に含めない。
  cancelAnimationFrame(animation);
  last = undefined;
  nextFrame = performance.now();
  repaint();
  if (!document.hidden) animation = requestAnimationFrame(tick);
}

function updatePlay() {
  const verb = paused ? '再生' : '一時停止';
  $('#play').setAttribute('aria-label', verb);
  $('#play').title = verb + '（Space）';
  $('#playPath').setAttribute('d', paused ? 'M7 4L20 12L7 20Z' : 'M8 5V19M16 5V19');
}
function togglePause() {
  release();
  paused = !paused;
  updatePlay();
  restartClock();
}
function hideUI() {
  $('.chrome').inert = viewport.classList.toggle('clean');
}

function release() {
  if (pointer !== undefined) scene?.up();
  pointer = undefined;
  scene?.clearKeys();
}

canvas.addEventListener('pointerdown', (e) => {
  if (!scene || pointer !== undefined || e.button !== 0 || !e.isPrimary) return;
  if (paused) togglePause();
  pointer = e.pointerId;
  canvas.setPointerCapture(pointer);
  startPoint = { x: e.clientX, y: e.clientY };
  scene.down(startPoint);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === pointer) scene.drag({ x: e.clientX, y: e.clientY });
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== pointer) return;
  const tap = Math.hypot(e.clientX - startPoint.x, e.clientY - startPoint.y) < 7;
  if (tap && viewport.classList.contains('clean')) hideUI();
  else scene.drag({ x: e.clientX, y: e.clientY });
  release();
});
canvas.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId === pointer) release();
});
window.addEventListener('blur', release);
document.addEventListener('visibilitychange', () => {
  release();
  restartClock();
});
$('#full').hidden = !document.fullscreenEnabled;
$('#full').onclick = () => {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen();
  else
    viewport.requestFullscreen().catch(() => {
      $('#full').hidden = true;
    });
};
document.addEventListener('fullscreenchange', () => {
  const name = document.fullscreenElement ? '全画面を終了' : '全画面';
  $('#full').title = name + '（F）';
  $('#full').setAttribute('aria-label', name);
});
$('#hide').onclick = hideUI;
$('#play').onclick = togglePause;
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target.tagName === 'INPUT' && e.key.startsWith('Arrow')) return;
  const key = e.key.toLowerCase();
  if (key === 'h' || (key === 'escape' && viewport.classList.contains('clean'))) hideUI();
  else if (key === 'f') $('#full').click();
  else if (key === ' ' && e.target.tagName !== 'BUTTON') {
    e.preventDefault();
    togglePause();
  } else if (scene?.key(key, true)) e.preventDefault();
});
window.addEventListener('keyup', (e) => scene?.key(e.key.toLowerCase(), false));

async function start() {
  try {
    updatePlay();
    scene = makeDrive(frame, await loadDriveFacades());
    resize();
    new ResizeObserver(resize).observe(canvas);
    restartClock();
    $('#loading').hidden = true;
  } catch (error) {
    $('#loading').textContent =
      '夜景を描画できません。WebGL 2 とグラフィック アクセラレーションを確認してください。';
    console.error(error);
  }
}
start();
