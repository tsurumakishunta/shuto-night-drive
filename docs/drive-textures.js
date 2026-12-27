'use strict';
// 各素材の窓枠・腰壁に合わせた取り出し位置。左端、右端、各階の境界（px）。
// 一棟ごとの寸法と用途は drive-city.js の wallStyles と同じ順に揃える。
async function loadDriveFacades() {
  return Promise.all(
    driveFacadeSources.map(async (src) => {
      const im = new Image();
      im.src = src;
      await im.decode();
      return im;
    })
  );
}
function facadeMaps(images) {
  const cuts = [
    [17, 471, [34, 128, 219, 311, 405, 499]],
    [536, 1000, [17, 115, 211, 307, 402, 498]],
    [1031, 1498, [19, 118, 221, 322, 424]],
    [7, 509, [522, 619, 724, 827, 932]],
    [544, 986, [527, 631, 735, 841, 944]],
    [1038, 1533, [522, 624, 729, 829, 931]],
    [4, 510, [4, 94, 190, 286, 382, 479]],
    [516, 1014, [6, 155, 312, 469]],
    [1050, 1517, [4, 112, 224, 338, 450]],
    [4, 501, [531, 638, 746, 858, 971]],
    [518, 1018, [522, 649, 782, 912]],
    [1029, 1534, [526, 682, 843, 1004]],
  ];
  // 窓の列は連続させ、フロアの並びを変える。階段、配管は上下をつなぐ。
  const random = rng(1181);
  return cuts.map(([x0, x1, y], id) => {
    const wall = layer(512, 1536, true);
    wall.imageSmoothingQuality = 'high';
    let floor = 0;
    for (let i = 0; i < 16; i++) {
      if (id === 7 || id === 11) floor = i % (y.length - 1);
      else floor = (floor + 1 + Math.floor(random() * (y.length - 2))) % (y.length - 1);
      wall.drawImage(
        images[id < 6 ? 0 : 1],
        x0,
        y[floor],
        x1 - x0,
        y[floor + 1] - y[floor],
        0,
        i * 96,
        512,
        96
      );
    }
    return wall.canvas;
  });
}
function driveTextures(images) {
  const random = rng(21948);
  const facades = facadeMaps(images);
  const g = layer(2048, 2048, true),
    atlas = {};
  const font = '"Yu Gothic","Meiryo","Hiragino Kaku Gothic ProN",sans-serif';
  function tile(id, x, y, w, h, paint) {
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(0, 0, w, h);
    g.clip();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    paint(w, h);
    g.restore();
    atlas[id] = [(x + 2) / 2048, (y + h - 2) / 2048, (x + w - 2) / 2048, (y + 2) / 2048];
  }
  function label(str, x, y, size, w, color = 'white') {
    g.fillStyle = color;
    g.font = 'bold ' + size + 'px ' + font;
    g.fillText(str, x, y, w);
  }
  function arrow(x, y, size, angle = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(size, size);
    fillPath(
      g,
      [
        -0.16, 0.66, 0.16, 0.66, 0.16, -0.11, 0.56, 0.22, 0.56, -0.16, 0, -0.67, -0.56, -0.16, -0.56, 0.22,
        -0.16, -0.11,
      ],
      '#fff'
    );
    g.restore();
  }
  const names = [
    ['芝公園　銀座', 'Shibakoen    Ginza', 'C1'],
    ['汐留', 'Shiodome', '11'],
    ['台場　有明', 'Daiba    Ariake', '11'],
    ['湾岸線', 'Bayshore Route', 'B'],
    ['銀座　京橋', 'Ginza    Kyobashi', 'C1'],
    ['羽田空港', 'Haneda Airport', '1'],
    ['霞が関　渋谷', 'Kasumigaseki   Shibuya', 'C1'],
    ['浜崎橋', 'Hamazakibashi', 'JCT'],
  ];
  names.forEach(([jp, en, route], i) =>
    tile('sign' + i, (i % 2) * 1024, Math.floor(i / 2) * 340, 1024, 340, (w, h) => {
      g.fillStyle = gradient(g, 0, 0, 0, h, [
        [0, '#046c50'],
        [0.63, '#06805b'],
        [1, '#006046'],
      ]);
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ecfff5';
      g.lineWidth = 8;
      g.strokeRect(12, 12, w - 24, h - 24);
      g.lineWidth = 10;
      g.beginPath();
      g.arc(129, 116, 83, 0, Math.PI * 2);
      g.stroke();
      label(route, 129, 118, route === 'JCT' ? 62 : 89, 141);
      label(jp, 610, 91, 112, 724);
      label(en, 610, 185, 54, 715);
      if (i % 2 === 0) {
        arrow(278, 266, 77);
        arrow(755, 266, 77);
      } else {
        label(i === 7 ? '分岐　800 m' : '出口　600 m', 475, 271, 66, 650);
        arrow(878, 260, 76, 0.76);
      }
    })
  );
  const boards = [
    ['東 都 電 機', '#103eaf'],
    ['BAY FM', '#ac1849'],
    ['明 光 銀 行', '#006254'],
    ['星空ホテル', '#233668'],
    ['首都リース', '#a31e2b'],
    ['TOKYO 24', '#1f2440'],
    ['月 島 商 事', '#0e629e'],
    ['日本橋堂', '#b83b23'],
  ];
  boards.forEach(([txt, col], i) =>
    tile('ad' + i, (i % 4) * 512, 1360 + Math.floor(i / 4) * 144, 512, 144, (w, h) => {
      g.fillStyle = col;
      g.fillRect(0, 0, w, h);
      if (i === 0 || i === 4) {
        for (let j = 0; j < 3; j++)
          fillPath(g, [24 + j * 22, 107, 41 + j * 22, 107, 63 + j * 22, 35, 46 + j * 22, 35], '#fff');
        label(txt, 304, 74, 76, 360);
      } else if (i === 2 || i === 6) {
        g.fillStyle = '#cfcec2';
        g.fillRect(5, 5, w - 10, h - 10);
        g.strokeStyle = col;
        g.lineWidth = 10;
        for (let r = 0; r < 2; r++) {
          g.beginPath();
          g.arc(59 + r * 24, 72, 26, 0, Math.PI * 2);
          g.stroke();
        }
        label(txt, 307, 75, 72, 342, col);
      } else if (i === 3 || i === 7) {
        g.strokeStyle = '#f3d4a0';
        g.lineWidth = 3;
        g.strokeRect(9, 9, w - 18, h - 18);
        label(txt, 256, 58, 66, 408, '#ffecc6');
        label(
          i === 3 ? 'H O S H I Z O R A   H O T E L' : 'N I H O N B A S H I D O',
          256,
          113,
          21,
          343,
          '#f0cf9f'
        );
      } else {
        label(txt, 245, 74, 91, 414);
        g.fillStyle = '#ffab56';
        g.fillRect(462, 37, 10, 70);
      }
    })
  );
  for (let j = 0; j < 2; j++)
    tile('turn' + j, j * 256, 1650, 256, 192, () => {
      g.fillStyle = '#fff9e9';
      g.fillRect(0, 0, 256, 192);
      if (j) {
        g.translate(256, 0);
        g.scale(-1, 1);
      }
      fillPath(g, [14, 4, 129, 4, 242, 96, 129, 188, 14, 188, 126, 96], '#d42b21');
    });
  tile('route', 516, 1650, 204, 192, () => {
    g.fillStyle = '#007452';
    g.fillRect(0, 0, 204, 192);
    g.strokeStyle = 'white';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(102, 94, 80, 0, Math.PI * 2);
    g.stroke();
    label('C1', 103, 96, 88, 139);
  });
  tile('emergency', 724, 1650, 316, 192, () => {
    g.fillStyle = '#078552';
    g.fillRect(0, 0, 316, 192);
    label('非常口', 158, 72, 78, 280);
    label('←  EXIT  →', 158, 147, 44, 290);
  });
  tile('message', 1044, 1650, 1004, 192, (w, h) => {
    g.fillStyle = '#0b1019';
    g.fillRect(0, 0, w, h);
    label('カーブ注意　車間確保', w / 2, h / 2, 96, 941, '#ff9435');
    g.fillStyle = '#11162088';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 1, h);
  });
  // 道路の向こう側から読める縦型の袖看板。
  [
    ['ホテル東都', '#143453'],
    ['銀座会館', '#8b1f20'],
    ['新橋クリニック', '#126984'],
    ['青葉証券', '#19524f'],
    ['東洋不動産', '#202959'],
    ['月島商事', '#952e16'],
  ].forEach(([name, bg], i) =>
    tile('blade' + i, i * 100, 1852, 96, 196, () => {
      g.fillStyle = bg;
      g.fillRect(0, 0, 96, 196);
      g.strokeStyle = '#fff9d1';
      g.lineWidth = 2;
      g.strokeRect(7, 7, 82, 182);
      [...name].forEach((ch, n) =>
        label(ch, 48, 12 + ((n + 0.5) * 174) / name.length, 160 / name.length, 68)
      );
    })
  );
  tile('bayName', 612, 1852, 902, 194, (w, h) => {
    g.fillStyle = '#1b3136';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#949586';
    g.lineWidth = 6;
    g.strokeRect(7, 7, w - 14, h - 14);
    label('東 京 湾 大 橋', w / 2, 71, 92, 741, '#ffe8be');
    label('T O K Y O   B A Y   B R I D G E', w / 2, 152, 40, 750, '#decfb6');
  });
  const noise = new Uint8Array(512 * 512 * 4);
  for (let i = 0; i < noise.length; i++) noise[i] = random() * 256;
  return { atlas, signs: g.canvas, facades, noise };
}
