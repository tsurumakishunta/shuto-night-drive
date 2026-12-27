# ORBIT IGNITION

**[ブラウザで走る](https://tsurumakishunta.github.io/shuto-night-drive/)** · [English](#english)

雨上がりの東京。街灯が映り込む高架を走り、ビルの間を抜けて、湾岸の吊り橋へ。トンネルの先で、また都心の夜景に戻ります。

![濡れた路面に街灯が反射する高架と東京タワー](images/drive-preview.jpg)

## 走行体験

- 首都高をイメージした、全長4,608 mの架空の環状線です。実際の道路や出口の配置とは異なります。
- 初速は100 km/hです。**AUTO** では、次の目標速度を **100〜170 km/h** の範囲でランダムに選び、巡航する時間も毎回変えます。速度の変化は1秒あたり最大4 km/hで、加減速の始めと終わりはさらに緩やかです。
- 速度を一定にすると、1周は100 km/hで約2分46秒、170 km/hで約1分38秒です。周回の境目でも速度と車線位置を保ちます。
- 視点は運転席の高さ。自分の車体もほかの車も映りません。音声はありません。

![ビル街と立体交差、東京湾大橋への進入と通過](images/drive-views.jpg)

## 操作

| 操作 | 方法 |
| --- | --- |
| 左右の位置を変える | 左右にドラッグ、← / → または A / D |
| 自動加減速のオン・オフ | 画面下の AUTO ボタン |
| 手動で巡航速度を指定する | 上下にドラッグ、↑ / ↓、W / S または画面下のスライダー |
| 一時停止・再開 | 再生ボタンまたは Space |
| 案内を隠す・戻す | 目のボタンまたは H。隠したあと画面をタップしても戻ります |
| 全画面の切り替え | 全画面ボタンまたは F。対応ブラウザのみ |

速度を指定すると手動に切り替わり、設定した速度まで滑らかに加減速して巡航します。AUTO を押すと自動加減速を再開します。左右の操舵だけなら AUTO は続きます。カーブには自動で沿います。

操作を止めると約4秒で案内が消え、マウス移動やタップで再表示します。端末で「視差効果を減らす」などを設定している場合は一時停止状態で開きます。

## 動作環境とローカル実行

WebGL 2 とハードウェアアクセラレーションが使えるブラウザが必要です。描画の滑らかさは端末のGPUと画面解像度によって変わります。

[走行デモ](https://tsurumakishunta.github.io/shuto-night-drive/)を開くか、このリポジトリをダウンロードして展開し、`docs/index.html` をブラウザで開いてください。インストールやビルドは不要です。走行の自動テストはリポジトリ直下で Node.js 20 以降の `node --test` を実行します。

## 実装

HTML、CSS、JavaScript、WebGL 2 で描画しています。外部ライブラリは使っていません。道路、橋、トンネル、建物を立体で組み立て、路面に映す景色を別に描いて合成します。建物には、この作品用にAIで生成した外壁素材2枚から12種類の外壁を切り出して使っています。

## 利用条件

コード・画像ともに、このリポジトリでは利用や再配布のための追加ライセンスを付与していません。

---

## English

**[Start the drive](https://tsurumakishunta.github.io/shuto-night-drive/)**

Tokyo after the rain. Follow the reflections of streetlights along the elevated expressway, between the towers and over a suspension bridge by the bay. The tunnel takes you back to the city lights.

![Streetlights reflected on the wet expressway near Tokyo Tower](images/drive-preview.jpg)

### The drive

- The 4,608 m circuit is a fictional route inspired by Tokyo’s Shuto Expressway. Road layouts and exits differ from the real network.
- The drive starts at 100 km/h with **AUTO** on. It picks a random target speed between **100 and 170 km/h** and varies how long it cruises there. Speed changes by at most 4 km/h per second, easing in and out of each change.
- At a constant speed, a lap takes about 2 minutes 46 seconds at 100 km/h or 1 minute 38 seconds at 170 km/h. Speed and lane position carry over into the next lap.
- The camera sits at driver eye level. There is no visible vehicle body, other traffic or audio.

![City blocks, elevated crossings and both approaches to the bay bridge](images/drive-views.jpg)

### Controls

| Action | Input |
| --- | --- |
| Steer across lanes | Drag horizontally, use ← / → or A / D |
| Toggle automatic speed changes | AUTO button next to the slider |
| Set cruising speed manually | Drag vertically, use ↑ / ↓ or W / S, or move the slider at the bottom |
| Pause or resume | Playback button or Space |
| Hide or restore controls | Eye button or H. Tap the scene to restore hidden controls |
| Toggle fullscreen | Fullscreen button or F in supported browsers |

Setting a speed switches to manual mode. The drive eases into that speed and holds it. Press AUTO to resume automatic speed changes. Steering alone keeps AUTO active. The camera follows bends automatically.

Controls fade after about four seconds of inactivity. Move the pointer or tap to see them again. The drive opens paused if your device requests reduced motion.

### Requirements and local setup

Use a browser with WebGL 2 and hardware acceleration enabled. Frame rate depends on your GPU and display resolution.

[Open the demo](https://tsurumakishunta.github.io/shuto-night-drive/) or download and extract this repository, then open `docs/index.html` in a browser. No installation or build is needed. To run the driving tests, use `node --test` at the repository root with Node.js 20 or later.

### Implementation

The scene uses HTML, CSS, JavaScript and WebGL 2 without external libraries. Roads, bridges, tunnels and buildings are 3D geometry. A separate rendering pass supplies the wet road reflections. Twelve building facades come from two AI-generated texture sheets created for this project.

### Usage terms

No additional license to use or redistribute the code or images is granted in this repository.
