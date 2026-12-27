'use strict';
// 交差する高架も一周する経路で定義。節点は [東, 標高, 南] (m) で、最後の点から最初の点へ補間する。
function driveViaducts() {
  const routes = [
    [
      5.25,
      [
        [86, 31, -255],
        [-185, 24, -262],
        [-264, 22, -479],
        [-123, 23, -651],
        [150, 26, -712],
        [308, 26, -571],
        [275, 27, -365],
      ],
    ],
    [
      4.65,
      [
        [205, 31, -784],
        [111, 27, -997],
        [332, 22, -1132],
        [545, 28, -1061],
        [552, 33, -868],
        [412, 31, -688],
      ],
    ],
    [
      5.4,
      [
        [883, 32, 187],
        [1135, 25, 195],
        [1225, 22, 480],
        [1153, 24, 803],
        [885, 27, 1023],
        [659, 35, 799],
        [571, 35, 498],
        [673, 31, 304],
      ],
    ],
    [
      4.8,
      [
        [295, 26.5, 827],
        [271, 23, 1041],
        [28, 21, 1121],
        [-176, 17, 918],
        [-73, 21, 746],
        [34, 22, 662],
        [214, 24, 669],
      ],
    ],
    [
      4.4,
      [
        [-20, 31, 516],
        [-199, 30, 637],
        [-354, 28, 537],
        [-327, 28, 345],
        [-103, 29, 293],
        [97, 31, 441],
        [207, 34, 654],
        [181, 34, 819],
        [66, 33, 828],
        [40, 33, 635],
      ],
    ],
  ];
  return routes.map(([width, knots]) => {
    const frames = [];
    const p = (i) => knots[(i + knots.length) % knots.length];
    for (let i = 0; i < knots.length; i++) {
      const a = p(i - 1),
        b = p(i),
        c = p(i + 1),
        d = p(i + 2);
      const steps = Math.ceil(Math.hypot(...Drive.sub(c, b)) / 7.5);
      for (let j = 0; j < steps; j++) {
        const u = j / steps;
        const v = b.map(
          (v, k) =>
            v +
            0.5 *
              u *
              (c[k] - a[k] + u * (2 * a[k] - 5 * v + 4 * c[k] - d[k] + u * (3 * (v - c[k]) + d[k] - a[k])))
        );
        frames.push({ p: v });
      }
    }
    frames.forEach((t, j) => {
      const delta = Drive.sub(
        frames[(j + 1) % frames.length].p,
        frames[(j - 1 + frames.length) % frames.length].p
      );
      t.f = Drive.unit(delta);
      t.r = Drive.unit(Drive.cross(t.f, Drive.up));
    });
    return { width, frames };
  });
}

// すべての道路構造物は、カメラと同じ中心線から一定の距離を取って配置する。
function driveWorld(atlas) {
  const { add, sub, unit, cross, mul, up, length, path, point } = Drive;
  const batches = [];
  const grey = [0.29, 0.33, 0.4],
    white = [0.87, 0.94, 1],
    steel = [0.15, 0.19, 0.27],
    dark = [0.054, 0.075, 0.12];
  const warm = [1.9, 1.14, 0.51],
    cold = [1.06, 1.47, 1.8],
    red = [1.9, 0.045, 0.035];
  const mesh = [[], [], []]; // 不透明、路面、発光
  const indices = [[], [], []],
    groupData = [[], [], []];
  const rect = [0, 0, 1, 1];
  let start = [0, 0, 0];
  function end(p, radius = 100, reach = 620) {
    for (let i = 0; i < 3; i++) {
      const count = indices[i].length - start[i];
      if (count) groupData[i].push({ first: start[i], count, p, radius, reach });
      start[i] = indices[i].length;
    }
  }
  // 頂点は位置、色、UV、材質、補助値の順。裏側からも見える高架は両面を描く。
  function face(a, b, c, d, col, kind = 0, uv = rect, aux = 0) {
    const pass = kind === 5 ? 2 : kind === 2 ? 1 : 0;
    const m = mesh[pass],
      idx = indices[pass],
      n = m.length / 10;
    function push(p, u, v) {
      m.push(p[0], p[1], p[2], col[0], col[1], col[2], u, v, kind, aux);
    }
    push(a, uv[0], uv[1]);
    push(b, uv[2], uv.length === 8 ? uv[3] : uv[1]);
    // 傾斜した面では上の2点も個別に指定し、隣の壁の目地と高さを合わせる。
    push(c, uv[4] ?? uv[2], uv[5] ?? uv[3]);
    push(d, uv[6] ?? uv[0], uv[7] ?? uv[3]);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  function beam(a, b, r, col, kind = 0, sides = 4) {
    const line = unit(sub(b, a)),
      v = mul(unit(cross(line, Math.abs(line[1]) > 0.95 ? [1, 0, 0] : up)), r);
    const u = cross(line, v);
    let c = v;
    for (let i = 1; i <= sides; i++) {
      const theta = (i * 2 * Math.PI) / sides;
      const d = add(mul(v, Math.cos(theta)), mul(u, Math.sin(theta)));
      face(
        add(a, c),
        add(b, c),
        add(b, d),
        add(a, d),
        kind ? col : mul(col, 1 - 0.18 * Math.sin(theta)),
        kind
      );
      c = d;
    }
  }
  function glow(p, r, c) {
    face(p, p, p, p, c, 5, [-1, -1, 1, 1], r);
  }
  function panel(t, x, h, z, w, height, col, kind = 0, uv = rect, aux = 0) {
    face(
      point(t, x - w / 2, h, z),
      point(t, x + w / 2, h, z),
      point(t, x + w / 2, h + height, z),
      point(t, x - w / 2, h + height, z),
      col,
      kind,
      uv,
      aux
    );
  }
  function sign(t, x, h, z, w, height, key, strength = 1) {
    panel(t, x, h, z, w, height, [strength, strength, strength], 4, atlas[key]);
  }
  function roadSign(s, index, message) {
    const t = path(s),
      width = 5.45;
    const at = (x, y, z = 0) => point(t, x, y, z);
    for (const side of [-width, width]) {
      beam(at(side, -0.05), at(side, 7.95), 0.175, grey, 0, 6);
      beam(at(side, 4.55), at(side * 0.73, 6.13), 0.073, grey);
      for (let y = 5.48; y < 8; y += 0.59) beam(at(side - 0.22, y), at(side + 0.22, y), 0.029, grey);
      beam(at(side, 7.58), at(side, 7.61), 0.11, red, 6);
      glow(at(side, 7.57, -0.18), 0.48, [1, 0.035, 0.015]);
    }
    for (const z of [0, 0.68])
      for (const y of [6.13, 7.14]) beam(at(-width, y, z), at(width, y, z), 0.096, grey);
    for (let j = -5; j <= 5; j++) {
      beam(at(j, 6.13), at(j + 0.42, 7.14), 0.039, steel);
      beam(at(j, 7.14), at(j + 0.42, 6.13), 0.039, grey);
      beam(at(j, 7.14), at(j, 7.14, 0.7), 0.046, grey);
    }
    if (message) {
      panel(t, 0, 5.59, -0.21, 8.6, 1.96, steel);
      sign(t, 0, 5.75, -0.27, 8.2, 1.58, 'message', 1.35);
    } else {
      for (const k of [-1, 1]) {
        panel(t, 2.49 * k, 5.34, -0.21, 4.89, 1.69, steel);
        sign(t, 2.49 * k, 5.38, -0.25, 4.8, 1.6, 'sign' + (index + (k === 1 ? 1 : 0)), 1.18);
        for (const j of [-1, 1]) {
          const x = 2.49 * k + j * 1.22;
          beam(at(x, 5.36, -0.16), at(x, 5.32, -0.74), 0.035, steel);
          panel(t, x, 5.255, -0.74, 0.68, 0.082, dark);
          panel(t, x, 5.33, -0.75, 0.54, 0.032, white, 6);
          glow(at(x, 5.4, -0.74), 0.32, [0.21, 0.43, 0.33]);
        }
      }
    }
  }
  const bay = (s) => s >= 1632 && s < 2528;
  const { tunnelStart, tunnelEnd, hood, tunnel, sodium } = Drive;
  const lampTint = (s) => (sodium(s) ? warm : cold);
  function light(s, side) {
    const t = path(s),
      at = (x, y, z = 0) => point(t, side * x, y, z);
    const col = lampTint(s);
    beam(at(4.65, 0.8), at(4.65, 7.58), 0.081, grey, 0, 6);
    beam(at(4.65, 7.58), at(4.43, 7.94), 0.074, grey);
    beam(at(4.43, 7.94), at(3.62, 8.14), 0.067, grey);
    beam(at(3.62, 8.14), at(2.72, 8.14), 0.067, grey);
    beam(at(3.27, 8.13), at(2.32, 8.13), 0.16, steel);
    face(
      at(3.19, 8.01, -0.145),
      at(2.37, 8.01, -0.145),
      at(2.37, 8.01, 0.145),
      at(3.19, 8.01, 0.145),
      mul(col, 2),
      6
    );
    glow(at(2.79, 7.94, -0.04), 4.4, col);
    glow(at(2.79, 7.96, -0.07), 0.94, [1.25, 1, 0.85]);
  }
  function strip(a, b, x, y, x2, y2, color, kind = 0, uv = rect, k = 0) {
    face(point(a, x, y), point(b, x, y), point(b, x2, y2), point(a, x2, y2), color, kind, uv, k);
  }
  for (let chunk = 0; chunk < length; chunk += 96) {
    for (let s = chunk; s < chunk + 96; s += 2) {
      const a = path(s),
        b = path(s + 2),
        under = tunnel(s);
      const code = under ? 2 : lampTint(s) === warm ? 1 : 0;
      face(
        point(a, -4.26, 0),
        point(a, 4.26, 0),
        point(b, 4.26, 0),
        point(b, -4.26, 0),
        white,
        2,
        [-4.26, s, 4.26, s + 2],
        code
      );
      if (s % 4 === 0) {
        const b4 = path(s + 4);
        if (!under) {
          strip(a, b4, -4.52, -1.78, 4.52, -1.78, dark);
          for (const side of [-1, 1]) {
            strip(a, b4, side * 4.22, 0.08, side * 4.52, 0.04, grey);
            strip(a, b4, side * 4.52, 0.04, side * 4.52, -1.78, steel);
          }
          // 本線をほかの区間から見たときも桁を支える。吊り橋の中央径間は吊り材で支持。
          if (s % 48 === 0 && (s < 1744 || s > 2336)) {
            beam(point(a, 0, -43), point(a, 0, -2.36), 1.55, grey, 10, 8);
            beam(point(a, -4.17, -2.27), point(a, 4.17, -2.27), 0.72, grey);
          }
        }
        for (const side of [-1, 1]) {
          const at = (x, y, z = 0) => point(a, x * side, y, z);
          const line = (x, y, x1, y1, c, k, uv, aux) =>
            strip(a, b4, x * side, y, x1 * side, y1, c, k, uv, aux);
          line(3.99, 0.02, 4.27, 0.02, grey, 1, [s, 0, s + 4, 0.1], code);
          line(4.23, -0.03, 4.23, 0.83, grey, 1, [s, 0, s + 4, 0.83], code);
          line(4.23, 0.83, 4.56, 0.86, grey, 1, [s, 0.82, s + 4, 0.86], code);
          line(4.21, 0.09, 4.21, 0.17, dark);
          line(4.214, 0.746, 4.214, 0.779, [0.5, 0.52, 0.56], 1, [s, 0.74, s + 4, 0.78], code);
          if (!under) {
            line(4.32, 0.92, 4.32, 1.065, steel, 1, [s, 0.92, s + 4, 1.06], code);
            line(4.315, 1.036, 4.315, 1.07, [0.69, 0.75, 0.82], 1, [s, 1, s + 4, 1.05], code);
            line(4.32, 1.07, 4.47, 1.07, grey);
            beam(at(4.37, 0.83), at(4.37, 1.08), 0.048, grey);
            if (
              (s >= 496 && s < 800 && side < 0) ||
              (s >= 1024 && s < 1376 && side > 0) ||
              (s >= 3552 && s < 3936 && side < 0)
            ) {
              line(4.72, 0.84, 4.72, 3.58, grey, 9, [s, 0, s + 4, 2.74]);
              beam(at(4.72, 0.84), at(4.72, 3.66), 0.094, steel);
              line(4.71, 3.58, 4.71, 3.67, grey);
            }
          } else {
            line(4.6, 0.83, 4.6, 5.1, grey, 7, [s, 0.83, s + 4, 5.1], 0);
            line(4.6, 5.1, 3.68, 6, grey, 7, [s, 5.1, s + 4, 6], 1);
            line(3.7, 6, 0, 6, dark, 7, [s, 0, s + 4, 3.7], 2);
            line(4.58, 1.6, 4.58, 1.79, [0.12, 0.53, 0.5]);
            line(4.58, 1.87, 4.58, 1.92, [0.22, 0.67, 0.65]);
            line(3.84, 5.63, 3.54, 5.71, steel);
            line(1.82, 5.78, 1.82, 6, steel);
            line(1.82, 5.78, 2.05, 5.78, dark);
            if (s % 16 === 0) beam(at(0, 5.9), at(3.42, 5.9), 0.09, steel);
            if (s % 96 === 32) {
              const exit = path(s + 4.5);
              beam(at(1.22, 5.35), point(exit, side * 1.22, 5.35), 0.45, grey, 0, 12);
              beam(at(1.22, 5.35, -0.12), at(1.22, 5.35, 0.02), 0.39, dark, 0, 12);
              beam(at(1.22, 5.35, -0.12), at(1.22, 5.35, 0.33), 0.15, steel, 0, 8);
              beam(at(1.22, 5.42), at(1.22, 6), 0.086, grey);
            }
            if (s % 8 === 0) {
              strip(a, path(s + 3.25), side * 3.85, 5.61, side * 3.55, 5.68, warm, 6);
              glow(at(3.7, 5.53, 1.4), 2.25, [1.47, 0.88, 0.39]);
            }
            if (side === -1 && s % 64 === 0) {
              sign(a, -4.11, 2, 0.65, 0.9, 0.54, 'emergency', 1.6);
              glow(at(4.03, 2.29, 0.54), 1, [0.04, 0.73, 0.45]);
              beam(at(4.45, 0.91), at(4.45, 1.68), 0.16, [0.73, 0.062, 0.02]);
            }
          }
          if (s % 12 === 0) {
            panel(a, side * 4.15, 0.59, 0, 0.145, 0.075, side < 0 ? white : warm, 6);
            glow(at(4.15, 0.63, -0.04), 0.45, side < 0 ? [0.4, 0.58, 0.92] : [1, 0.42, 0.035]);
          }
          if (!under && (s + 16) % 32 === 0) light(s, side);
          if (Math.abs(a.curvature) > 0.003 && side * a.curvature < 0 && s % 16 === 0 && !under) {
            const z = side < 0 ? 0 : 1;
            sign(a, side * 4.36, 1.14, 0, 0.96, 0.72, 'turn' + z, 1.21);
            beam(at(4.36, 0.88, 0.09), at(4.36, 1.87, 0.09), 0.044, grey);
          }
        }
        if (s % 192 === 0 && !under && !bay(s) && s !== tunnelEnd) {
          sign(a, -4.48, 1.84, 0, 0.76, 0.72, 'route', 1.06);
          beam(point(a, -4.48, 0.84, 0.1), point(a, -4.48, 2.54, 0.1), 0.045, grey);
        }
      }
    }
    end(path(chunk + 48).p, 75, 980);
  }
  for (const [s, n] of [
    [40, 0],
    [392, 0],
    [688, 2],
    [1050, 2],
    [1328, -1],
    [1586, 2],
    [1920, 2],
    [2336, 4],
    [2560, -1],
    [3150, 4],
    [3490, 6],
    [3856, 6],
    [4160, -1],
    [4420, 0],
  ]) {
    roadSign(s, n, n < 0);
    end(path(s).p, 12, 460);
  }
  // トンネルの外壁と底版。内装と同じ4m間隔の断面で道路の曲率、勾配に追従する。
  const shellWidth = 6.15,
    shellTop = 7.65,
    invert = -1.78;
  const concrete = [0.49, 0.5, 0.51],
    granite = [0.32, 0.35, 0.4];
  for (let s = tunnelStart; s < tunnelEnd; s += 4) {
    const a = path(s),
      b = path(s + 4);
    strip(a, b, -shellWidth, invert, shellWidth, invert, dark);
    for (const k of [-1, 1]) {
      const w = k * shellWidth;
      strip(a, b, w, invert, w, shellTop - 0.42, granite, 10, [s, 0, s + 4, shellTop - invert - 0.42]);
      strip(a, b, w, shellTop - 0.42, w - k * 0.42, shellTop, grey);
      strip(a, b, w - k * 0.42, shellTop, 0, shellTop, steel);
      // 内壁と縁石の間を閉じる。
      strip(a, b, 4.23 * k, 0.83, 4.6 * k, 0.83, steel);
    }
    if (s % 48 === 0) {
      beam(point(a, 0, -42), point(a, 0, -2.3), 2.05, grey, 10, 8);
      beam(point(a, -5.69, -2.48), point(a, 5.69, -2.48), 0.96, grey);
    }
    if ((s + 4 - tunnelStart) % 96 === 0) end(path(s - 44).p, 76, 980);
  }

  // 坑門の端面・内周・外周を同じ頂点から組む。内周の一番奥はタイル壁の断面と一致する。
  function portal(s, entering) {
    const dir = entering ? 1 : -1;
    const at = (d) => path(s + dir * (d - hood));
    const front = at(0);
    const ring = (d, w, h, outer, top) => ({
      frame: at(d),
      d,
      inside: [
        [4.23, 0.83],
        [w, 0.83],
        [w, h - 0.9],
        [w - 0.92, h],
        [0, h],
      ],
      outside: [
        [4.23, invert],
        [outer, invert],
        [outer, top - 0.42],
        [outer - 0.42, top],
        [0, top],
      ],
    });
    const sections = [
      ring(0, 5.62, 6.86, 8.25, 9.38),
      ring(0.6, 5.37, 6.61, 8.25, 9.38),
      ring(2, 5.37, 6.61, 8.25, 9.38),
      ring(4, 5.15, 6.4, 7.55, 8.67),
      ring(8, 4.83, 6.16, 6.8, 8.05),
      ring(hood, 4.6, 6, shellWidth, shellTop),
    ];
    for (const k of [-1, 1]) {
      const p = (r, xy) => point(r.frame, k * xy[0], xy[1]);
      const lip = sections[0];
      for (let j = 0; j < 4; j++) {
        const a = lip.inside[j],
          b = lip.inside[j + 1],
          c = lip.outside[j + 1],
          e = lip.outside[j];
        face(p(lip, a), p(lip, b), p(lip, c), p(lip, e), concrete, 10, [...a, ...b, ...c, ...e]);
      }
      for (let i = 1; i < sections.length; i++) {
        const a = sections[i - 1],
          b = sections[i];
        for (let j = 0; j < 4; j++) {
          const inner = a.inside,
            outer = a.outside;
          const axis = j === 3 || j === 0 ? 0 : 1;
          const surfaceUV = (u, v) => [
            a.d,
            u[j][axis],
            b.d,
            v[j][axis],
            b.d,
            v[j + 1][axis],
            a.d,
            u[j + 1][axis],
          ];
          // 入口から順に面取り、ひさし裏、タイルのある本坑へ。距離は照明にも使う。
          face(
            p(a, inner[j]),
            p(b, b.inside[j]),
            p(b, b.inside[j + 1]),
            p(a, inner[j + 1]),
            i === 1 ? [0.64, 0.67, 0.68] : j === 0 ? steel : concrete,
            11,
            surfaceUV(inner, b.inside),
            j
          );
          face(
            p(a, outer[j]),
            p(b, b.outside[j]),
            p(b, b.outside[j + 1]),
            p(a, outer[j + 1]),
            j === 3 ? grey : granite,
            10,
            surfaceUV(outer, b.outside)
          );
        }
      }
      // 入口の手前から擁壁が立ち上がる。上端、外側、手前の小口も面で閉じる。
      const wall = (d, offset, y) => point(at(d), k * (5.84 - d * 0.048 + offset), y);
      for (let d = -24; d < 0; d += 4) {
        const a = 1.42 + (d + 24) * 0.151,
          b = a + 0.604;
        for (const x of [0, 1.05]) {
          face(wall(d, x, invert), wall(d + 4, x, invert), wall(d + 4, x, b), wall(d, x, a), concrete, 10, [
            d,
            0,
            d + 4,
            0,
            d + 4,
            b - invert,
            d,
            a - invert,
          ]);
        }
        face(wall(d, 0, a), wall(d + 4, 0, b), wall(d + 4, 1.05, b), wall(d, 1.05, a), grey);
        face(
          wall(d, 0, 0.04),
          wall(d + 4, 0, 0.04),
          point(at(d + 4), k * 4.52, 0.04),
          point(at(d), k * 4.52, 0.04),
          steel
        );
        face(
          wall(d, 1.05, invert),
          wall(d + 4, 1.05, invert),
          point(at(d + 4), k * 4.52, invert),
          point(at(d), k * 4.52, invert),
          dark
        );
        beam(wall(d, 0, a + 0.08), wall(d + 4, 0, b + 0.08), 0.078, grey);
        if (d === -24)
          face(wall(d, 0, invert), wall(d, 1.05, invert), wall(d, 1.05, a), wall(d, 0, a), steel);
      }
      // ひさしの奥へ向けて照明器具を並べる。路面や車線から十分に離して斜面に取り付ける。
      for (const [d, outer, high] of [
        [2, 5.37, 6.61],
        [8, 4.83, 6.16],
      ]) {
        const light = (u, v, inset = 0) =>
          point(at(d + u), k * (outer - 0.53 - v - u * 0.065 + inset), high - 0.71 + v - u * 0.04 + inset);
        const corners = [
          [-0.86, -0.21],
          [0.86, -0.21],
          [0.86, 0.21],
          [-0.86, 0.21],
        ];
        const bezel = corners.map(([u, v]) => light(u, v, 0.04));
        const back = corners.map(([u, v]) => light(u, v, 0.31));
        face(...bezel, steel);
        for (let j = 0; j < 4; j++) {
          const n = (j + 1) % 4;
          face(bezel[j], bezel[n], back[n], back[j], dark);
        }
        face(
          light(-0.78, -0.12),
          light(0.78, -0.12),
          light(0.78, 0.12),
          light(-0.78, 0.12),
          d === 2 ? cold : warm,
          6
        );
        glow(light(0, 0, -0.1), 1.95, d === 2 ? [0.54, 0.69, 0.8] : [0.98, 0.65, 0.32]);
      }
      // 排水管、換気口、点検柵。上端と道路側の縁でコンクリートの厚さを見せる。
      const f = (x, y, z) => point(front, k * x, y, z * dir);
      for (const x of [7.27, 7.67]) {
        beam(f(x, 0.24, -0.12), f(x, 9.16, -0.12), 0.112, grey, 0, 8);
        for (let y = 1.18; y < 9; y += 1.9) beam(f(x, y, -0.08), f(x, y + 0.075, -0.08), 0.163, steel);
      }
      panel(front, k * 5.58, 7.28, -0.065 * dir, 2.52, 1.27, dark);
      for (let y = 7.38; y < 8.54; y += 0.17) beam(f(4.36, y, -0.14), f(6.8, y, -0.14), 0.058, grey);
      for (let x = 0; x <= 7.71; x += 1.54) beam(f(x, 9.38, 0.25), f(x, 10.3, 0.25), 0.038, grey);
      for (const y of [9.85, 10.3]) beam(f(0, y, 0.25), f(7.7, y, 0.25), 0.043, grey);
      beam(f(7.7, 10.31, 0.25), f(7.7, 10.53, 0.25), 0.098, red, 6);
      glow(f(7.7, 10.52, 0.25), 1.1, [1.4, 0.08, 0.025]);
    }
    if (entering) {
      // 電光板も正面から少し張り出す箱に収める。
      const boxFront = { ...front, p: point(front, 0, 0, -0.44) };
      strip(boxFront, front, -3.57, 7.14, 3.57, 7.14, dark);
      strip(boxFront, front, -3.57, 8.77, 3.57, 8.77, steel);
      for (const k of [-1, 1]) strip(boxFront, front, k * 3.57, 7.14, k * 3.57, 8.77, steel);
      panel(front, 0, 7.14, -0.44, 7.14, 1.63, steel);
      sign(front, 0, 7.26, -0.46, 6.89, 1.37, 'message', 1.28);
    }
    end(front.p, 46, 850);
  }
  portal(tunnelStart, true);
  portal(tunnelEnd, false);

  // 橋の前後は道路のまま幅を広げて側道と補剛桁につなぐ。
  const anchors = [1744, 2336],
    towers = [1856, 2224];
  const widthAt = (s) => 4.56 + 3.54 * ease(Math.min(s - 1648, 2432 - s) / 88);
  for (let s = 1648; s < 2432; s += 4) {
    const a = path(s),
      b = path(s + 4);
    const l = widthAt(s),
      r = widthAt(s + 4);
    for (const k of [-1, 1]) {
      const A = (x, y) => point(a, k * x, y),
        B = (x, y) => point(b, k * x, y);
      face(A(4.22, -0.1), A(l, -0.1), B(r, -0.1), B(4.22, -0.1), steel);
      face(A(l, -0.1), B(r, -0.1), B(r, -2.65), A(l, -2.65), grey);
      face(A(l, -0.1), B(r, -0.1), B(r, 0.22), A(l, 0.22), [0.38, 0.45, 0.55]);
      beam(A(l - 0.08, 0.12), A(l - 0.08, 1.27), 0.049, grey);
      for (const y of [0.63, 1.26]) beam(A(l - 0.08, y), B(r - 0.08, y), 0.042, grey);
      if (s % 16 === 0 && l > 5.32) {
        beam(A(l - 0.15, 0.17), A(l - 0.15, 0.86), 0.14, steel);
        beam(A(l - 0.15, 0.86), A(l - 0.15, 0.94), 0.13, cold, 6);
        glow(A(l - 0.15, 0.93), 1.41, [0.24, 0.53, 0.85]);
      }
      const light = mul([0.24, 0.61, 1.14], (l - 4.56) / 3.54);
      strip(a, b, 4.31 * k, 0.884, 4.31 * k, 0.922, light, 6);
    }
    if (s % 64 === 60 || s === 2428) end(path(s - 28).p, 56, 880);
  }

  // 入口・出口のコンクリート製アンカレイジ。鋼製定着部を主索の端に重ねる。
  for (const s of anchors) {
    const a = path(s),
      direction = s === anchors[0] ? 1 : -1;
    for (const k of [-1, 1]) {
      const at = (x, y, z) => point(a, x * k, y, z * direction);
      function block(x, w, b, h, z, d, c) {
        const corners = [at(x, b, z), at(x + w, b, z), at(x + w, b, z + d), at(x, b, z + d)];
        const roof = corners.map((p) => add(p, mul(up, h)));
        for (let j = 0; j < 4; j++) {
          const n = (j + 1) % 4;
          face(
            corners[j],
            corners[n],
            roof[n],
            roof[j],
            mul(c, j % 2 ? 0.69 : 0.98),
            10,
            [0, 0, j % 2 ? d : w, h],
            j === 3 && h > 4 ? 1 : 0
          );
        }
        face(...roof, c);
      }
      block(5.86, 8.7, -43, 44, -18, 24, [0.24, 0.276, 0.32]);
      block(6.1, 8.2, 0.86, 5.84, -15, 15, [0.465, 0.49, 0.49]);
      block(6, 8.4, 6.5, 0.52, -15.18, 15.34, steel);
      block(6.5, 4.7, 7, 1.28, -11, 7, [0.3, 0.33, 0.38]);
      // 点検用手すり、はしご、排水管と橋名板。
      for (let j = 0; j < 6; j++)
        beam(at(6.25 + 1.53 * j, 7, -15), at(6.25 + 1.53 * j, 8.06, -15), 0.049, grey);
      for (let y of [7.51, 8.04]) beam(at(6.25, y, -15), at(13.91, y, -15), 0.049, grey);
      for (const height of [1.23, 5.92]) block(6.03, 8.28, height, 0.105, -15.09, 15.18, grey);
      const front = direction === 1 ? -15.19 : 0.19;
      for (const x of [12.39, 12.98]) beam(at(x, 1.07, front), at(x, 7.88, front), 0.052, grey);
      for (let i = 0; i < 21; i++)
        beam(at(12.39, 1.14 + 0.32 * i, front), at(12.98, 1.14 + 0.32 * i, front), 0.037, grey);
      for (const x of [13.62, 13.93]) beam(at(x, 1.06, front), at(x, 6.49, front), 0.108, steel, 0, 6);
      if (direction === 1) {
        sign(a, k * 9.25, 3.07, -15.25, 5.36, 1.28, 'bayName', 1.13);
        for (const dx of [-1.81, 1.81]) {
          const x = 9.25 + dx;
          beam(at(x, 4.72, -15.02), at(x, 4.72, -15.73), 0.055, steel);
          beam(at(x - 0.29, 4.71, -15.73), at(x + 0.29, 4.71, -15.73), 0.093, grey);
          glow(at(x, 4.64, -15.73), 1, [0.62, 0.43, 0.24]);
        }
      } else {
        block(10.09, 1.68, 2.13, 1.62, 0, 0.15, dark);
        for (let j = 0; j < 10; j++)
          beam(at(10.09, 2.14 + j * 0.17, 0.166), at(11.77, 2.14 + j * 0.17, 0.166), 0.059, grey);
      }
      for (const z of [-14.5, -10, -5.5, -1]) block(5.95, 0.23, 0.96, 5.55, z, 0.35, grey);
      for (const z of [-13, -3]) {
        beam(at(5.88, 4.96, z), at(5.88, 4.99, z + 1.27), 0.075, white, 6);
        glow(at(5.83, 4.91, z + 0.65), 2.1, [0.55, 0.71, 0.83]);
      }
      beam(at(7.4, 3.16, -1.1), at(7.4, 4.01, 1.6), 0.65, grey, 0, 8);
      beam(at(7.4, 3.33, -0.5), at(7.4, 4.28, 2.44), 0.39, steel, 0, 8);
      beam(at(6.25, 7.01, -14.5), at(6.25, 7.52, -14.5), 0.08, grey);
      glow(at(6.25, 7.57, -14.5), 1.38, red);
      for (const off of [-18, 4]) {
        const t = path(s + off * direction);
        strip(t, path(s + off * direction + 0.32), 0, 0.004, k * 4.16, 0.004, dark);
      }
    }
    end(a.p, 56, 850);
  }
  // 主塔下端は桁を受け、上端のサドルで主索を折り返す。
  for (const s of towers) {
    const p = path(s);
    const at = (x, y, z = 0) => point(p, x, y, z);
    const paint = [0.55, 0.73, 0.88];
    beam(at(-9.5, -1.9), at(9.5, -1.9), 1.68, paint, 0, 6);
    for (const k of [-1, 1]) {
      beam(at(8.8 * k, -42), at(7.3 * k, 60), 1.53, paint, 0, 6);
      beam(at(7.58 * k, -5, -0.9), at(6.13 * k, 59, -0.9), 0.084, cold, 6);
      beam(at(9.64 * k, -5, -0.9), at(8.23 * k, 59, -0.9), 0.062, white, 6);
      for (const y of [21, 39, 57]) {
        beam(at(7.5 * k, y - 6.5), at(1.6 * k, y), 0.42, grey);
        beam(at(7.47 * k, y - 5.9, -0.48), at(2.4 * k, y, -0.48), 0.052, cold, 6);
      }
      for (let j = 0; j < 3; j++) {
        const light = at(k * (6.5 + j * 0.91), 60.4);
        glow(light, 2.05, red);
        glow(light, 0.45, red);
      }
    }
    for (const y of [21, 39, 57]) {
      beam(at(-7.8, y), at(7.8, y), 1.18, paint, 0, 6);
      beam(at(-7.8, y - 0.88, -0.7), at(7.8, y - 0.88, -0.7), 0.063, cold, 6);
    }
    end(at(0, 22), 66, 1100);
  }
  // 索は平面上で直線。アンカーと塔の実際の標高差を含めて、支点間のたわみを求める。
  const spans = [anchors[0], ...towers, anchors[1]];
  for (let j = 0; j < 3; j++) {
    const start = spans[j],
      stop = spans[j + 1];
    for (const k of [-1, 1]) {
      const a = point(path(start), 7.4 * k, j === 0 ? 3.5 : 57);
      const b = point(path(stop), 7.4 * k, j === 2 ? 3.5 : 57);
      const wire = (s) => {
        const t = (s - start) / (stop - start),
          p = add(a, mul(sub(b, a), t));
        p[1] -= 4 * t * (1 - t) * (j === 1 ? 46 : 4.8);
        return p;
      };
      for (let s = start; s < stop; s += 8) {
        const p = wire(s),
          q = wire(s + 8);
        beam(p, q, 0.228, [0.39, 0.57, 0.78], 0, 6);
        if (s > start) {
          const foot = [p[0], path(s).p[1] - 0.39, p[2]];
          beam(p, foot, 0.047, [0.6, 0.73, 0.86]);
          beam(foot, add(foot, mul(up, 0.68)), 0.16, grey);
          beam(add(p, mul(up, -0.38)), p, 0.29, steel);
          const col = s % 24 === 0 ? [1.15, 0.92, 0.71] : [0.54, 0.82, 1.4];
          beam(p, add(p, mul(up, 0.25)), 0.18, col, 6);
          glow(add(p, mul(up, 0.25)), 1.8, col);
        }
        if ((s - start) % 64 === 56 || s === stop - 8) end(path(s - 20).p, 90, 1100);
      }
    }
  }
  // 上下の道路と干渉しない位置に橋脚を置き、隣り合う断面同士を共有する。
  const viaducts = driveViaducts();
  const drivingLine = Array.from({ length: length / 4 }, (_, i) => path(i * 4));
  for (const road of viaducts) {
    const { frames, width } = road;
    const clear = (a, span) =>
      span.frames.every(
        (b) => a.p[1] < b.p[1] || (a.p[0] - b.p[0]) ** 2 + (a.p[2] - b.p[2]) ** 2 > (span.width + 5.6) ** 2
      );
    const support = (a) =>
      clear(a, { width: 5.8, frames: drivingLine }) &&
      viaducts.every((other) => other === road || clear(a, other));
    let gap = 2;
    for (let i = 0; i < frames.length; i++) {
      const a = frames[i],
        b = frames[(i + 1) % frames.length];
      const at = (x, y) => point(a, x, y);
      // 桁の底、縦桁、地覆、外側のパイプと、上から見下ろした時の舗装。
      strip(a, b, -width, -1.94, width, -1.94, [0.068, 0.088, 0.14]);
      strip(a, b, -width, 0, width, 0, steel);
      for (const k of [-1, 1]) {
        const x = width * k;
        strip(a, b, x, -1.96, x, 0.12, [0.142, 0.186, 0.246]);
        strip(a, b, x, 0.12, x, 1, grey);
        strip(a, b, x, 1, x - 0.32 * k, 1, steel);
        strip(a, b, x - 0.32 * k, 1, x - 0.32 * k, 0, grey);
        strip(a, b, x * 1.002, -1.91, x * 1.002, -1.78, [0.24, 0.28, 0.32]);
        strip(a, b, x * 1.002, -0.11, x * 1.002, 0.08, steel);
        strip(a, b, x, 1.14, x, 1.25, grey);
        beam(at(x, 1), at(x, 1.25), 0.055, grey);
        for (const r of [x * 0.34, x * 0.85]) {
          strip(a, b, r, -1.94, r, -2.25, steel);
          strip(a, b, r - 0.15, -2.25, r + 0.15, -2.25, [0.185, 0.22, 0.27]);
        }
        if (i % 5 === 0) {
          beam(at(x, 1), at(x, 6.8), 0.094, grey);
          beam(at(x, 6.8), at(x - 1.65 * k, 6.8), 0.088, grey);
          beam(at(x - 1.1 * k, 6.74), at(x - 1.65 * k, 6.74), 0.08, warm, 6);
          glow(at(x - 1.42 * k, 6.7), 2.6, [1, 0.64, 0.29]);
        }
      }
      if (i % 2 === 0) beam(at(-width, -1.94), at(width, -1.94), 0.15, steel);
      if (++gap >= 6 && support(a)) {
        gap = 0;
        beam(at(0, -43), at(0, -2.63), 1.9, grey, 10, 8);
        beam(at(-width + 0.48, -2.85), at(width - 0.48, -2.85), 0.91, grey);
        for (const k of [-1, 1]) beam(at(0, -5.2), at(k * (width - 1.3), -2.89), 0.84, grey);
      }
      if (i % 12 === 11 || i === frames.length - 1) end(frames[Math.max(i - 5, 0)].p, 96, 2300);
    }
  }

  // 橙色に照らされた電波塔。脚の開きと二つの展望台を独立した立体で組む。
  const tower = point(path(280), -201, -path(280).p[1]);
  function radioTower() {
    const hot = [2.2, 0.54, 0.061],
      amber = [1.61, 0.265, 0.018],
      cool = [1.65, 1.65, 1.37];
    const ring = (i, y, w) =>
      add(tower, mul([i % 4 === 0 || i % 4 === 3 ? -w : w, y, i % 4 < 2 ? -w : w], 0.84));
    let base = 0,
      radius = 31;
    for (const [h, r, n] of [
      [35, 20, 4],
      [72, 10.3, 5],
      [95, 7.3, 4],
      [147, 3.7, 8],
      [167, 2, 3],
      [211, 0.35, 11],
    ]) {
      for (let j = 0; j < n; j++) {
        const y = lerp(base, h, j / n),
          yy = lerp(base, h, (j + 1) / n);
        const a = lerp(radius, r, j / n),
          b = lerp(radius, r, (j + 1) / n);
        const col = h > 167 && j % 3 !== 2 ? cool : hot;
        for (let k = 0; k < 4; k++) {
          const A = ring(k, y, a),
            B = ring(k + 1, y, a),
            C = ring(k + 1, yy, b),
            D = ring(k, yy, b);
          beam(A, D, y > 150 ? 0.29 : 0.62, col, 6);
          beam(A, B, 0.22, amber, 6);
          if (y < 165) {
            beam(A, C, 0.28, amber, 6);
            beam(B, D, 0.22, hot, 6);
            beam(add(A, mul(sub(B, A), 0.5)), D, 0.19, hot, 6);
          }
          if (j === 0 && k % 2 === 0) glow(A, 5.8, red);
        }
        if (j % 2 === 0) glow(add(tower, [0, y * 0.84, 0]), a * 2 + 12, [0.41, 0.093, 0.005]);
      }
      base = h;
      radius = r;
    }
    for (const [h, r] of [
      [93, 13.9],
      [150, 6.1],
    ]) {
      for (const [y, z, c, k] of [
        [-3, 0, steel, 0],
        [0, 2.7, cool, 6],
        [2.7, 5, dark, 0],
        [5, 5.8, hot, 6],
      ]) {
        for (let i = 0; i < 4; i++)
          face(ring(i, h + y, r), ring(i + 1, h + y, r), ring(i + 1, h + z, r), ring(i, h + z, r), c, k);
      }
    }
    glow(add(tower, [0, 211 * 0.84, 0]), 5.6, red);
    end(add(tower, [0, 96, 0]), 128, 1780);
  }
  radioTower();

  driveCity({ face, beam, glow, end, atlas, tower, bay, viaducts });
  for (let i = 0; i < 3; i++) {
    batches.push({ v: new Float32Array(mesh[i]), i: new Uint32Array(indices[i]), groups: groupData[i] });
  }
  return batches;
}
