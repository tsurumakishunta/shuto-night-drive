'use strict';
// 素材1枚分の実幅、1階の高さ（m）、夜間の明るさ。壁材ごとに窓と構造の寸法を揃える。
const wallStyles = [
  [20, 3.94, 1.17], // カーテンウォール
  [18, 3.6, 0.9], // 石張りの帯窓
  [17, 4, 0.69], // アルミ縦ルーバー
  [17, 3.5, 1.05], // プレキャストコンクリート
  [16, 3.86, 1.32], // ブロンズガラス
  [18, 3.34, 0.85], // タイル
  [16, 3.1, 1.02], // ガラス手すりの集合住宅
  [11, 3.18, 0.74], // 外階段
  [14, 3.13, 0.76], // ホテル
  [15, 3.02, 0.72], // 自走式駐車場
  [13, 3.17, 1.03], // レンガの集合住宅
  [11, 3.4, 0.86], // 室外機のある裏手
];

function driveCity({ face, beam, glow, end, atlas, tower, bay, viaducts }) {
  const { add, sub, mul, up, length, path, point, tunnel } = Drive;
  const random = rng(5642);
  const grey = [0.31, 0.37, 0.43],
    steel = [0.147, 0.169, 0.198],
    stone = [0.27, 0.268, 0.263],
    charcoal = [0.063, 0.077, 0.104];
  const beacon = [2, 0.039, 0.014],
    warm = [1.43, 1.02, 0.61],
    white = [1, 1, 1];

  function building(x, z, w, d, h, angle, type, row, side, seed) {
    const rand = rng(seed),
      c = Math.cos(angle),
      s = Math.sin(angle);
    const pos = (a, y, b) => [x + a * c - b * s, y, z + a * s + b * c];
    const close = row === 0,
      near = row <= 1;
    const glass = type === 0 || type === 4,
      flat = type === 6 || type === 10;
    const tall = h >= 57;
    const tint = rand(),
      daylight = 0.76 + rand() * 0.45;
    const tone = mul([0.93 + 0.16 * tint, 0.99, 1.05 + 0.18 * (1 - tint)], daylight);
    const trim = rand() < 0.46 ? steel : stone;
    const balcony = flat && close;
    // 垂直方向は階数、横方向は外周の実長で UV を決め、角でも素材を連続させる。
    function plan(cx, cz, W, D, curve = 0, steps = 1) {
      const shape = [];
      for (let i = 0; i < 4; i++) {
        const a = cx + (i === 0 || i === 3 ? -1 : 1) * (W * 0.5 - curve);
        const b = cz + (i < 2 ? -1 : 1) * (D * 0.5 - curve);
        if (curve === 0) {
          shape.push([a, b]);
          continue;
        }
        for (let n = 0; n <= steps; n++) {
          const theta = Math.PI * (1 + (i + n / steps) / 2);
          shape.push([a + curve * Math.cos(theta), b + curve * Math.sin(theta)]);
        }
      }
      return shape;
    }
    const lift = (shape, y) => shape.map(([a, b]) => pos(a, y, b));
    function volume(shape, bottom, top, wall, color, roof = true) {
      const feet = lift(shape, bottom),
        head = lift(shape, top);
      let u = rand();
      const offset = Math.floor(rand() * 16) / 16;
      for (let j = 0; j < shape.length; j++) {
        const next = (j + 1) % shape.length;
        const a = feet[j],
          b = feet[next],
          p = head[j],
          q = head[next];
        const dx = b[0] - a[0],
          dz = b[2] - a[2],
          len = Math.hypot(dx, dz);
        let material = wall;
        // 朝日を受けない側面には設備、階段、無窓の耐震壁が回り込む。
        if (wall === type && shape.length === 4 && near && !glass && !tall) {
          if (j === 0 && seed % 3 !== 0) material = seed % 2 === 0 ? 7 : 11;
          if (j === 2 && seed % 4 === 1 && !flat) material = seed % 3 === 1 ? 11 : 7;
          if (j === (side === 1 ? 1 : 3) && seed % 3 === 0) material = -1;
        }
        const shade = 0.76 + (0.24 * (0.55 * dx - 0.82 * dz)) / len;
        if (material < 0) {
          face(a, b, q, p, mul(wall === type ? stone : color, shade), 8, [0, top - bottom, len, 0], material);
        } else {
          const [width, floor, k] = wallStyles[material];
          const across = len / width;
          const stories = Math.max(1, Math.round((top - bottom) / floor));
          face(
            a,
            b,
            q,
            p,
            mul(color, k * shade),
            3,
            [u, offset + stories / 16, u + across, offset],
            material
          );
          u += across;
        }
      }
      if (roof) {
        if (shape.length === 4) face(...head, steel);
        else
          for (let j = 1; j < shape.length - 1; j += 2)
            face(head[0], head[j], head[j + 1], head[Math.min(j + 2, shape.length - 1)], steel);
      }
      return head;
    }
    function box(a, b, W, D, low, high, col, wall = -1) {
      return volume(plan(a, b, W, D), low, high, wall, col);
    }
    // 基壇と高層部を別に建てる。塔の角を落としたり、上階だけ後退させたりする。
    const podium = tall && (near || seed % 3 === 0);
    const foot = podium ? 7 + (seed % 3) * 3.4 : 0;
    const W = w * (podium ? 0.73 + 0.18 * rand() : 1),
      D = d * (podium ? 0.73 + 0.17 * rand() : 1);
    const cx = (w - W) * (rand() - 0.5),
      cz = (d - D) * (rand() - 0.5);
    const round = glass && seed % 3 !== 1 && row < 3;
    const chamfer = !round && (glass || type === 2 || tall) && seed % 4 === 1;
    const radius = Math.min(W, D) * (round ? 0.19 + rand() * 0.24 : chamfer ? 0.13 : 0);
    const shape = plan(cx, cz, W, D, radius, round && near ? 4 : 1);
    if (podium) {
      box(0, 0, w, d, 0, foot, tone, seed % 2 === 1 ? 4 : 1);
      box(0, 0, w + 0.3, d + 0.3, foot - 0.6, foot + 0.08, trim);
    }
    const shoulder = tall && seed % 3 === 2;
    const ledge = shoulder ? h * (0.58 + rand() * 0.23) : h;
    const roof = volume(shape, foot, ledge, type, tone);
    const topShape = shoulder
      ? plan(cx + W * 0.08, cz - D * 0.075, W * 0.78, D * 0.79, radius * 0.74, round && near ? 3 : 1)
      : shape;
    const highest = shoulder ? volume(topShape, ledge, h, type, tone) : roof;
    if (near) {
      volume(topShape, h, h + 0.55, -2, trim);
      if (tall || seed % 3 === 0) {
        const mechHeight = 2.3 + rand() * 4.6;
        box(cx, cz, W * 0.57, D * 0.55, h, h + mechHeight, steel, -2);
        if (seed % 3 === 1)
          box(cx + 0.14 * W, cz - 0.08 * D, W * 0.24, D * 0.27, h + mechHeight, h + mechHeight + 2.1, stone);
      }
      if (!tall && seed % 3 !== 1) {
        for (let j = -1; j <= 1; j++) {
          const a = cx + W * j * 0.21,
            b = cz + D * 0.35;
          box(a, b, 1.92, 1.28, h, h + 1.42, stone, -2);
          beam(pos(a, h + 1.45, b), pos(a, h + 1.68, b), 0.54, charcoal, 0, 8);
        }
      }
    }
    if (close && (balcony || type === 9 || type === 1)) {
      const floors = Math.round((ledge - foot) / wallStyles[type][1]);
      const thickness = balcony ? 1.04 : 0.36;
      // 面前に出る床板と手すり。下端も描いて見上げたときに奥行きが出るようにする。
      for (let f = 1; f <= floors; f++) {
        const y = foot + ((ledge - foot) * f) / floors;
        const front = (z, height, offset) => pos(cx - side * (W / 2 + offset), y + height, cz + z * D * 0.5);
        const a = front(-1, 0, thickness),
          b = front(1, 0, thickness);
        face(front(-1, 0, 0), front(1, 0, 0), b, a, charcoal);
        face(a, b, front(1, 0.17, thickness), front(-1, 0.17, thickness), stone);
        if (balcony && f !== floors) {
          face(
            front(-1, 0.17, thickness),
            front(1, 0.17, thickness),
            front(1, 0.91, thickness),
            front(-1, 0.91, thickness),
            [0.123, 0.151, 0.17]
          );
          beam(front(-1, 0.96, thickness), front(1, 0.96, thickness), 0.035, stone);
        }
      }
    }
    if (close && shape.length === 4 && (type === 3 || type === 5 || type === 8 || balcony)) {
      const count = Math.max(2, Math.round(D / (flat ? 5.35 : 6.2)));
      for (let i = 0; i <= count; i++) {
        const offset = D * (i / count - 0.5);
        const a = cx - side * (W / 2 + 0.05);
        box(a, cz + offset, balcony ? 1.48 : 0.53, 0.31, foot, ledge, trim);
      }
    }
    if (near && shape.length === 4 && (type === 1 || type === 3 || type === 5 || type === 11)) {
      // 外付けシャフトと縦樋。
      box(cx + W * 0.29, cz + D * 0.49, Math.min(3, W * 0.21), 1.31, 0, ledge + 1.72, trim, -2);
      for (const z of [-0.45, -0.42]) {
        const v = (y) => pos(cx - side * (W / 2 + 0.11), y, cz + D * z);
        beam(v(0), v(ledge + 0.68), 0.098, stone);
      }
    }
    if (tall && seed % 3 !== 0) {
      const glowColor = seed % 5 === 1 ? warm : [0.72, 0.91, 1.14];
      for (let j = 0; j < highest.length; j++) {
        const a = add(highest[j], [0, 0.69, 0]),
          b = add(highest[(j + 1) % highest.length], [0, 0.69, 0]);
        if (near || seed % 4 === 0) beam(a, b, 0.09, glowColor, 6);
        if (j % Math.max(1, highest.length / 2) === 0) {
          const q = add(a, [0, 0.86, 0]);
          beam(a, q, 0.108, steel);
          glow(q, 2.64, beacon);
        }
      }
    }
    if ((h > 73 && seed % 4 === 0) || (near && seed % 6 === 1)) {
      const height = 7 + rand() * (tall ? 19 : 6);
      const p = pos(cx, h, cz),
        q = add(p, mul(up, height));
      beam(p, q, 0.194, steel);
      glow(q, 2.79, beacon);
      if (near) {
        for (const v of [-1, 1]) {
          beam(add(p, [2 * v, 0, 0]), add(q, [0, -3, 0]), 0.093, steel);
          for (let j = 6; j < height - 1; j += 2.2)
            beam(add(p, [0, j, 0]), add(p, [1.13 * v, j, 0]), 0.052, grey);
        }
      }
    }
    if (near && !tall && !flat && !glass && (seed % 4 === 0 || type === 9)) {
      const board = atlas['ad' + ((seed >>> 6) % 8)];
      const length = Math.min(W * 0.87, 16),
        high = length * 0.28;
      const at = (a, b, z = 0) => pos(cx + a, h + b, cz + D * 0.484 + z);
      const left = -length / 2,
        right = length / 2;
      for (const v of [left * 0.89, 0, right * 0.89]) {
        beam(at(v, 0), at(v, high + 0.68), 0.094, steel);
        beam(at(v, 0, -1.52), at(v, high + 0.46), 0.089, steel);
      }
      face(at(left, 0.52), at(right, 0.52), at(right, high + 0.7), at(left, high + 0.7), steel);
      face(
        at(left, 0.58, 0.11),
        at(right, 0.58, 0.11),
        at(right, high + 0.62, 0.11),
        at(left, high + 0.62, 0.11),
        white,
        4,
        board
      );
    }
    if (close && !tall && !flat && (seed % 5 === 0 || type === 8)) {
      const u = cx - side * (W * 0.5 + 0.6),
        height = Math.min(10, ledge - 2);
      const at = (a, y) => pos(a, y, cz + D * 0.41);
      box(u, cz + D * 0.41, 1.56, 0.4, ledge - height, ledge, steel);
      const front = (dx, y) => pos(u + dx, y, cz + D * 0.41 + 0.23);
      face(
        front(-0.7, ledge - height + 0.1),
        front(0.7, ledge - height + 0.1),
        front(0.7, ledge - 0.1),
        front(-0.7, ledge - 0.1),
        [1.24, 1.21, 1.16],
        4,
        atlas['blade' + (type === 8 ? 0 : 1 + (seed % 5))]
      );
      for (const off of [1, height - 1])
        beam(at(u, ledge - off), at(cx - side * (W * 0.5 - 0.1), ledge - off), 0.15, steel);
    }
    end([x, h / 2, z], Math.hypot(h / 2, w * 0.6, d * 0.6) + 18, near ? 1150 : 1580);
  }
  const lots = [];
  const streets = [];
  for (let s = 0; s < length; s += 5) streets.push(path(s).p);
  const coast = path(2020);
  function place(p, w, d, h, angle, type, row, side) {
    const [x, , z] = p,
      rad = Math.hypot(w, d) * 0.5;
    if (Math.hypot(x - tower[0], z - tower[2]) < rad + 48) return;
    if (z < 37 && z > tower[2] && Math.abs(x - (z * tower[0]) / tower[2]) < rad + 21) h = Math.min(h, 14);
    if (Math.abs(x) < 75 && z > -209 && z < 0) h = Math.min(h, 46);
    for (const [a, , b] of streets) if ((a - x) ** 2 + (b - z) ** 2 < (rad + 8.8) ** 2) return;
    for (const v of viaducts) {
      for (const {
        p: [a, , b],
      } of v.frames)
        if ((a - x) ** 2 + (b - z) ** 2 < (rad + v.width + 3.5) ** 2) return;
    }
    for (const [a, b, r] of lots) if ((x - a) ** 2 + (z - b) ** 2 < ((r + rad) * 0.839) ** 2) return;
    lots.push([x, z, rad]);
    const seed = (x * 2892 + z * 53921) >>> 0;
    building(x, z, w, d, h, angle, type, row, side, seed);
  }
  function use(s, row, previous) {
    // 業務街、住宅街、港、繁華街で街区の幅・高さと用途を変える。
    const homes = (s > 246 && s < 623) || (s > 4010 && s < 4400);
    const wharf = s > 1410 && s < 2690;
    const offices = s > 635 && s < 1410;
    const area = homes
      ? [6, 6, 10, 3, 5, 8, 1, 10]
      : wharf
        ? [9, 1, 5, 6, 0, 3, 11]
        : offices
          ? [0, 0, 2, 1, 4, 3, 8, 5]
          : s >= 3070 && s < 4010
            ? [8, 5, 4, 1, 2, 11, 3, 5, 6]
            : [4, 1, 3, 10, 6, 0, 5, 8, 2, 11];
    const styles = row === 2 ? [0, 1, 2, 3, 4, 6, 8] : area;
    let type = styles[Math.floor(random() * styles.length)];
    if (type === previous) type = styles[(styles.lastIndexOf(type) + 1) % styles.length];
    const tower = type === 0 || type === 4 || type === 2;
    const big = type === 9 || tower || type === 6;
    const w = (big ? 19 : 11) + random() * (big ? 14 : 10) + row * 4;
    const d = (big ? 22 : 10) + random() * (big ? 17 : 12) + row * 5;
    const max = tower ? (offices ? 112 : 69) : type === 9 ? 17 : homes ? 27 : 37;
    const base = type === 9 ? 9 : tower ? 26 : 12;
    const h = base + random() ** 1.64 * max + row * (tower ? 21 : 9);
    return { w, d, h, type };
  }
  for (let row = 0; row < 3; row++)
    for (const side of [-1, 1]) {
      let prev;
      for (let s = 3 + random() * 15; s < length; ) {
        const { w, d, h, type } = use(s, row, prev);
        const t = path(s);
        const off = w * 0.5 + [13, 52, 107][row] + random() * (12 + row * 13);
        // 近景は通りに沿わせつつ街区ごとに基準軸を揃える。
        const rot = Math.atan2(t.r[2], t.r[0]);
        const axis = (Math.round((rot * 4) / Math.PI) * Math.PI) / 4;
        if (!bay(s) && !tunnel(s) && !(s < 275 && side < 0 && row === 0 && s > 76)) {
          place(point(t, side * off, 0), w, d, h, lerp(rot, axis, row === 0 ? 0.53 : 0.96), type, row, side);
          prev = type;
        }
        s += d + 3 + random() * 13;
      }
    }
  // 遠景は通りの方向をそろえ、海上と運河側にまとまった空間を残す。
  for (let i = 0; i < 2350; i++) {
    const x = (random() - 0.5) * 3210 + 468,
      z = (random() - 0.5) * 3070;
    if (Math.abs(z - coast.p[2]) < 425 && Math.abs(x - coast.p[0]) < 350) continue;
    if (z > 175 && z < 357 && x > 1002) continue;
    const w = 21 + random() * 39,
      d = 21 + random() * 32;
    const hub = (Math.sin(x * 0.013) + Math.cos(z * 0.018) + 2) * 0.25;
    const height = 14 + random() ** 1.72 * (45 + 152 * hub);
    const type = [0, 1, 2, 3, 4, 5, 6, 8][Math.floor(random() * 8)];
    place([x, 0, z], w, d, height, Math.round(Math.sin(x * 0.006) * 2) * 0.16, type, 3, 1);
  }
}
