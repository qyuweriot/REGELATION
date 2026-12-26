# 動画の作り方

作業場所を `VID_WORK` に入れて使う。playwright-core と Blender は `GAME_TOOLS`（`tools/env.sh`）から読む。どれもゲーム本体（src/）には手を入れず、読み込みのときに差し込んで撮る。

| やること | 道具 |
|---|---|
| 各面のプレイを撮る | `node play.mjs 01:DLLURRRRU …`（面:手順）→ `$VID_WORK/play/` |
| 章扉 | `node cards.mjs`、`FPS=60 RES=1920x1080 node shot.mjs card_shots.mjs card_0,…,card_6` |
| 面ごとの動画と通し版 | `python3 cut.py plan` → `node sfx.mjs …` → `python3 cut.py make <出力先>` |
| カメラを動かして撮る | `cams.sh <面> <カメラ.json>`（Blender。1台ずつ）→ `node shot.mjs <場面.mjs> <名前>` |
| PV | `pv_shots.mjs`（場面）、`pv_text.mjs`（文字）、`pv_music.py`（曲）、`pv_cut.py cue` → `sfx.mjs` → `pv_cut.py make` |

- 音は `sfx.mjs` が本物の `src/audio/audio.js` を時計どおりに鳴らして書き出す。録音ではないので、毎回同じになる。
- `shot.mjs` は `STILL=0,1.2 N=6 RES=1280x720` で静止画だけ試せる。構図はこれで決めてから本番を撮る。
- `cams.sh` の本番は 2560x1440 で1カメラ約3〜5分。撮影と同時に動かすと倍近くかかる。
- PV のカメラは `cams/<面>.json`、各面の解き方は `sols.txt`。板を描くときは `cams.sh 14 tools/video/cams/14.json 2560x1440 28` のように渡す。
- Blender と Chrome の撮影は1本ずつ。重ねるとメモリが足りなくなり、どれも進まなくなる（16GB の Mac で確認）。
- カメラを動かすときは、途中の向きにも板を用意する。足りないと画面の端に、板の外の灰色が出る（14_f はそのための広めの1枚）。
