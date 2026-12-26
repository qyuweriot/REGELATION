# 復氷の録音素材

ローカルの sound-library から使用。いずれも CC0。

- Kenney / impact-sounds / Audio の footstep_snow_000〜002.ogg、impactGlass_light_000.ogg
- Versilian Studios / VCSL (c1ea7bc) / Chordophones / Composite Chordophones / Concert Harp の KSHarp_*_mf1.wav
- 曲（music_shore / music_lake / music_night）は tools/music.py で作曲・演奏・ミックスしたもの。音は次の録音から：
  - VCSL：Upright Piano, Knight（Sustains）、Concert Harp、Vibraphone（Soft Mallets）
  - VSCO-2-CE（Versilian Studios）：Cello / Viola / Violin Section の susvib

ハープは冒頭の無音を除いた先頭2秒に Hann 窓を掛け、FFT で主ピークを測定した。

|ファイルの音名|実測 Hz|
|---|---:|
|G3|195.0|
|D4|291.4|
|A4|437.2|
|E5|656.2|
|B5|982.8|

全素材をモノラル 44.1 kHz に変換。ピーク比 −30 dB の直前約1 ms までを切り、ピークを 0.73 に調整し、ffmpeg で AAC 128 kbps に変換。拡張子以外は元のファイル名を保持。
