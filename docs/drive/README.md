# 幕張本郷ドライブ

地図データから起こした幕張本郷駅周辺 (約 1.3 km 四方) を、レトロなセダンで走る三人称視点のドライブシミュレーター (テスト版)。

- 公開先: `docs/drive/` (GitHub Pages)。手元では `docs/drive` で `python3 -m http.server` を実行して開く。
- 描画は three.js 0.180 (CDN)。車・ビル・路面・看板などの素材はすべてコードで生成しており、外部の画像や 3D モデルは使っていない。

| ファイル | 役割 |
| --- | --- |
| `js/common.js` | 共有ユニフォーム、霧と街灯のシェーダー |
| `js/textures.js` / `facade.js` / `signs.js` | 路面・外壁の質感、窓と室内、看板 |
| `js/sky.js` | 昼・夕・夜のプリセットと空 |
| `data/hongo.json` | 道路・建物・線路・信号などの地図 (x = 東, z = 南, 原点は駅) |
| `js/town.js` | 地図から道路、建物、線路、並木、信号、電柱を組み立てる。当たり判定もここ |
| `js/car.js` / `traffic.js` | 車体の生成、道路網を周回する車 |
| `js/post.js` | AO、モーションブラー、ブルーム、現像 |
| `js/main.js` | 運転の物理、カメラ、入力、計器 |

光の雰囲気は `sky.js` の `TIMES` で変えられる。

## 地図データ

道路・建物の輪郭・線路・信号・横断歩道・公園の位置は Overture Maps (リリース 2026-12-16.0) による。**建物の高さと外観は推定**で、店名の看板、街灯、並木、電柱の位置も創作。土地は平らとして扱う。国土交通省 PLATEAU の建物モデルは幕張本郷 (花見川区) に提供がないため、使っていない。

作り直すとき (要 `pyarrow` と `shapely`):

1. `tools/fetch_overture.py` で building / segment / infrastructure / land_use を取得する
2. `python3 tools/build_map.py <取得先フォルダ> data/hongo.json`

出典: © OpenStreetMap contributors、Overture Maps Foundation、Microsoft Global ML Building Footprints、東アジア建物データ (doi:10.5281/zenodo.8174931、CC BY 4.0)。`data/hongo.json` は [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) に従う。
