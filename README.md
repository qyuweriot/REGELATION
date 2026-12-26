# 復氷 / REGELATION

氷を押して橋を架け、灯籠を火皿まで転がす、全34面の3Dパズル。

![題の画面](docs/title.jpg)
![遊んでいる画面](docs/play.jpg)

「復氷」は、押されてとけた氷が、力が抜けるとまた凍る現象のこと。このゲームでは、触れ合った氷が凍りついて一つになり、一緒に動く。

## 遊ぶ

- **ブラウザで**：https://qyuweriot.github.io/REGELATION/ （WebGL2 が要る。パソコン向け）
- **Mac のアプリで**：[Releases](https://github.com/qyuweriot/REGELATION/releases/latest) から `REGELATION-mac.zip` をダウンロードする（Apple シリコン）。初回の開き方もそこに書いてある

| 操作 | |
|---|---|
| 矢印キー／WASD | 灯籠を転がす（氷は押せる） |
| クリック | そのマスまで転がす |
| Z（長押しで続けて） | 戻す |
| R | 最初から |
| V | 高いところから見下ろす（もう一度で戻る） |
| G（押している間） | マス目を出す |
| H | ヒント（3段階。3つ目は出だしの手順） |
| Esc | メニュー |

氷・灯籠の動きの決まりは、面の中で短い文が出る。全面に解があることをソルバーで確かめてある。進み具合はブラウザ（アプリ）の中に残る。

## 手元で動かす

[Node.js](https://nodejs.org) を入れ、このフォルダで次を動かして http://127.0.0.1:8123/ を開く。

```sh
node tools/serve.js 8123
```

`復氷.app` は `tools/app/build.sh` で作る（Xcode のコマンドラインツールも要る）。`v1.0` のようなタグを push すると、GitHub が作って Releases に置く。

## 中身

| 場所 | |
|---|---|
| `src/engine` | 規則とソルバー |
| `src/game`、`src/ui` | 進行、操作、画面の文字 |
| `src/render` | 描画（WebGL2。ライブラリは使っていない） |
| `src/audio`、`public/audio` | 音 |
| `levels/*.json` | 面。直接書き換える |
| `plates/*` | 面ごとの背景。Blender で描いた絵 |
| `tools` | 面を探す・背景を描く・アプリや動画を作る道具 |

テストは `node --test test/`。

## 背景を描き直す

地形や見た目を変えた面は、背景を描き直す（1面4分ほど。氷の置き方と出発点だけなら要らない）。

```sh
GEORES=.025 tools/build_level.sh levels/01.json 01 --res 2560x1424 --spp 48 --top 1600x890
```

Blender と素材は大きいので、このリポジトリには入れていない。隣のフォルダ `../game-tools`（別の場所なら環境変数 `GAME_TOOLS`）に、次のものを置く。

| 置くもの | |
|---|---|
| `Blender.app` | Blender 5.3 |
| `venv/` | Python 3.13 の仮想環境（`tools/requirements.txt`） |
| `polyhaven/<素材名>/`、`polyhaven/hdri/` | [Poly Haven](https://polyhaven.com) の素材。使う名前は `tools/render/scene.py` と `rock_export.py` にある |
| `models/scans.npz` | 岩の形。`tools/render/rock_export.py` で書き出す |
| `models/spruce.blend` | トウヒ。`tools/render/spruce_spray.py`、`spruce_lib.py` の順に作る |
| `playwright/` | `playwright-core`（面えらびの小さい絵と動画を作るときだけ） |

## ライセンス

[MIT](LICENSE)。使った素材はどれも CC0 で、出典は [CREDITS.md](CREDITS.md)。
