'use strict';
// 右手座標。距離は m、速度は m/s で計算する。
const Drive = (() => {
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => mul(a, 1 / Math.max(1e-8, Math.hypot(...a)));
  const up = [0, 1, 0],
    length = 4608;
  const wrap = (s) => ((s % length) + length) % length;
  // 半周先の接線を正反対にし、積分した道路の位置と向きの両方を閉じる。
  const keys = [
    [0, 0],
    [224, 0.52],
    [512, -0.18],
    [820, 0.76],
    [1120, 1.66],
    [1270, 1.45],
    [1536, 2.36],
    [1776, Math.PI],
    [2304, Math.PI],
  ];
  function heading(s) {
    const k = Math.floor(s / 2304);
    s -= k * 2304;
    let i = 1;
    while (keys[i][0] < s) i++;
    const [a, b] = keys[i - 1],
      [c, d] = keys[i];
    const u = (s - a) / (c - a);
    return k * Math.PI + b + (d - b) * u * u * (3 - 2 * u);
  }
  const tangent = (s) => [Math.sin(heading(s)), 0, -Math.cos(heading(s))];
  function elevation(s) {
    const a = (s * 2 * Math.PI) / length;
    return 18 + 4.4 * Math.sin(3 * a + 0.45) + 2.5 * Math.sin(6 * a - 1.1) + 8 * Math.cos(a - 2.67);
  }
  const centers = [[0, 0, 0]];
  for (let i = 0; i < length; i++) centers.push(add(centers[i], tangent(i + 0.5)));
  function path(d) {
    const s = wrap(d),
      i = Math.floor(s),
      f = tangent(s);
    const curvature = (heading(s + 3) - heading(s - 3)) / 6;
    const p = add(centers[i], mul(sub(centers[i + 1], centers[i]), s - i));
    p[1] = elevation(s);
    return { p, f, r: [-f[2], -curvature * 6.2, f[0]], curvature };
  }
  function point(t, x, y, z = 0) {
    return [t.p[0] + x * t.r[0] + z * t.f[0], t.p[1] + x * t.r[1] + y, t.p[2] + x * t.r[2] + z * t.f[2]];
  }
  function camera(s, x, speed, lateral, accel = 0) {
    s = wrap(s);
    const road = path(s),
      ahead = path(s + 10 + speed * 0.16);
    const phase = s * ((2 * Math.PI) / length);
    const bump = 0.003 * Math.sin(phase * 1122) + 0.0016 * Math.cos(phase * 3447);
    const eye = point(road, x, 1.285 + bump);
    const focus = point(ahead, x + lateral * 0.36, 1.285);
    let front = unit(sub(focus, eye));
    front = unit(add(front, mul(up, -0.031 + accel * 0.0012)));
    const roll = road.r[1] * 0.7 + road.curvature * speed * speed * 0.0027 - lateral * 0.006;
    const right = unit(add(unit(cross(front, up)), mul(up, roll)));
    return { eye, front, right, top: cross(right, front), s, x, bank: road.r[1] };
  }
  const tunnelStart = 2688,
    tunnelEnd = 3072,
    hood = 12;
  const tunnel = (s) => s >= tunnelStart && s < tunnelEnd;
  const sodium = (s) => s < 736 || (s >= 1120 && s < 1568) || (s >= 3296 && s < 3860);
  return {
    add,
    sub,
    mul,
    dot,
    cross,
    unit,
    up,
    length,
    wrap,
    path,
    point,
    camera,
    tunnelStart,
    tunnelEnd,
    hood,
    tunnel,
    sodium,
  };
})();

function makeDrive(frame, facades) {
  const surface = $('#roadView'),
    slider = $('#cruise'),
    kmh = $('#kmh'),
    section = $('#district');
  const minKmh = Number(slider.min),
    maxKmh = Number(slider.max);
  let target = minKmh,
    speed = target / 3.6,
    accel = 0;
  slider.value = kmh.textContent = String(target);
  const controls = new Set();
  let renderer = driveRenderer(surface, facades);
  function onLost(e) {
    e.preventDefault();
    renderer = null;
    $('#loading').hidden = false;
    $('#loading').textContent = '夜景の描画を復旧しています';
  }
  function onRestored() {
    renderer = driveRenderer(surface, facades);
    renderer.resize(frame.width, frame.height, frame.pixel);
    $('#loading').hidden = true;
    repaint();
  }
  surface.addEventListener('webglcontextlost', onLost);
  surface.addEventListener('webglcontextrestored', onRestored);
  let s = 0,
    lateral = 0,
    x = -1.48,
    aim = x,
    drag,
    idle = 0;
  surface.hidden = false;
  function show() {
    idle = 0;
    viewport.classList.remove('cruising');
  }
  const events = ['pointermove', 'pointerdown', 'keydown', 'focusin'];
  events.forEach((e) => window.addEventListener(e, show, { passive: true }));
  function setTarget(value) {
    target = clamp(value, minKmh, maxKmh);
    const rounded = String(Math.round(target));
    if (slider.value !== rounded) slider.value = rounded;
  }
  slider.oninput = () => {
    setTarget(Number(slider.value));
    show();
  };
  const held = (a, b) => controls.has(a) || controls.has(b);
  const pedal = () => +held('arrowup', 'w') - held('arrowdown', 's');
  function step(dt) {
    // 設定した巡航速度まで徐々に加減速し、実際の速度で走行距離を積分する。
    const before = speed;
    speed += clamp(target / 3.6 - speed, -7.7 * dt, 4.2 * dt);
    accel = lerp(accel, (speed - before) / dt, 1 - Math.exp(-dt * 4));
    s = Drive.wrap(s + (before + speed) * 0.5 * dt);
    const turn = +held('arrowright', 'd') - held('arrowleft', 'a');
    if (turn) aim = clamp(aim + turn * dt * 2.65, -2.67, 2.67);
    // 自動でカーブを追従しながら、運転者の操舵分だけ道路の法線方向へ進む。
    const steer = clamp((aim - x) * 20 - lateral * 8.7, -4.8, 4.8);
    lateral = clamp(lateral + steer * dt, -3.1, 3.1);
    x = clamp(x + lateral * dt, -2.75, 2.75);
  }
  function draw(t, dt) {
    if (!renderer) return;
    const changingSpeed = Math.abs(speed * 3.6 - target) > 0.01;
    idle = changingSpeed || drag || controls.size ? 0 : idle + dt;
    viewport.classList.toggle('cruising', idle > 3.8 && !paused);
    const input = pedal();
    if (input) setTarget(target + dt * (input > 0 ? 15 : -27));
    while (dt > 0) {
      const part = Math.min(dt, 1 / 120);
      step(part);
      dt -= part;
    }
    const district =
      s < 736
        ? '都心環状線'
        : s < 1536
          ? '汐留高架'
          : s < Drive.tunnelStart - Drive.hood
            ? '東京湾岸'
            : s < Drive.tunnelEnd + Drive.hood
              ? '湾岸トンネル'
              : s < 3800
                ? '銀座方面'
                : '芝公園方面';
    if (section.textContent !== district) section.textContent = district;
    const current = String(Math.round(speed * 3.6));
    if (kmh.textContent !== current) kmh.textContent = current;
    renderer.draw(Drive.camera(s, x, speed, lateral, accel));
  }
  return {
    draw,
    resize() {
      renderer?.resize(frame.width, frame.height, frame.pixel);
    },
    down(p) {
      drag = { x: p.x, y: p.y, aim, target };
      show();
    },
    drag(p) {
      if (!drag) return;
      aim = clamp(drag.aim + ((p.x - drag.x) * 8) / Math.min(frame.width, frame.height * 1.55), -2.67, 2.67);
      const dy = (drag.y - p.y) / frame.height;
      setTarget(Math.round(drag.target + dy * 2 * (maxKmh - minKmh)));
    },
    up() {
      drag = null;
    },
    key(k, on) {
      if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 's', 'a', 'd'].includes(k)) return;
      const before = pedal();
      if (on) controls.add(k);
      else controls.delete(k);
      if (before !== pedal()) setTarget(Math.round(target) + (on ? pedal() : 0));
      return true;
    },
    clearKeys() {
      controls.clear();
      setTarget(Math.round(target));
    },
    dispose() {
      events.forEach((e) => window.removeEventListener(e, show));
      slider.oninput = null;
      surface.hidden = true;
      show();
      surface.removeEventListener('webglcontextlost', onLost);
      surface.removeEventListener('webglcontextrestored', onRestored);
      renderer?.dispose();
    },
  };
}
