# 幕張本郷ドライブ

地図データから起こした幕張本郷駅周辺 (南北 約 1.8 km、海側の幕張西まで) を、現代の街並みの中、アイボリーのスズキ ソリオで走る三人称視点のドライブシミュレーター (テスト版)。

- 公開先: `docs/drive/` (GitHub Pages)。手元では `docs/drive` で `python3 -m http.server` を実行して開く。
- 描画は three.js 0.180 (CDN)。車・ビル・路面・看板などの素材はすべてコードで生成しており、外部の画像や 3D モデルは使っていない。

| ファイル | 役割 |
| --- | --- |
| `js/common.js` | 共有ユニフォーム、霧と街灯のシェーダー |
| `js/textures.js` / `facade.js` / `signs.js` | 路面・外壁の質感、窓と室内、看板 |
| `js/sky.js` | 昼・夕・夜のプリセットと空 |
| `data/hongo.json` | 道路・建物・線路・信号などの地図と高さの場 (x = 東, z = 南, 原点は駅、高さ 0 = 標高 16 m) |
| `js/town.js` | 地図から道路、建物、線路、並木、信号、電柱を組み立てる。当たり判定もここ |
| `js/car.js` / `traffic.js` | 車体の生成 (ソリオ (2025 年 1 月改良後の標準車) の実寸をもとに形を起こした非公式の再現。周囲は架空の 5 車種)、道路網を周回する車 |
| `data/start.json` | 任意。出発地を変えるときに置く (`{ "name", "label", "at": [x, z, 向き], "bld": [x, z], "floors": 階数, "col": [r, g, b] }`)。なければ駅前から始まる。リポジトリには入れない |
| `js/post.js` | AO、モーションブラー、ブルーム、現像 |
| `js/main.js` | 運転の物理、カメラ、入力、計器 |

酔いを抑えるため、カメラは視野角・距離・見下ろす角度を速さで変えず、振動やモーションブラーも使わない。向きだけをゆっくり追従させ、回っている間は画面の端を暗くする。視点「真上」は北を上に固定してまったく回らない (`main.js` の `camera`)。

光の雰囲気は `sky.js` の `TIMES` で変えられる。

## 地図データ

道路・建物の輪郭・線路・信号・横断歩道・公園の位置は Overture Maps (リリース 2026-12-16.0) による。**建物の高さと外観は推定**で、店名の看板、街灯、並木、電柱の位置も創作。

**地形は国土交通省 PLATEAU (千葉市 2024 年度) の地形モデル**による 5 m 間隔の実測標高。建物モデルは幕張本郷に提供がないため使っていない。習志野市側は地形データの範囲外なので、近くの標高からなだらかに延ばしている。

高さは 3 枚の場に分けて持つ: `g` 地面、`d` 橋、`m` 京葉道路の地上部。橋の縦断は、線路 (+6.1 m)・道路 (+5.4 m) を越える最小の高さから推定したもので、設計値ではない。

作り直すとき (要 `pyarrow`、`shapely`、`scipy`):

1. `tools/fetch_overture.py` で building / segment / infrastructure / land_use を取得する
2. `python3 tools/fetch_dem.py <取得先フォルダ>/dem.npy` で標高を取得する
3. `python3 tools/build_map.py <取得先フォルダ> data/hongo.json`

出典: © OpenStreetMap contributors、Overture Maps Foundation、Microsoft Global ML Building Footprints、東アジア建物データ (doi:10.5281/zenodo.8174931、CC BY 4.0)、[国土交通省 PLATEAU 千葉市](https://www.geospatial.jp/ckan/dataset/plateau-12100-chiba-shi-2024) (CC BY 4.0、加工)。`data/hongo.json` は [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) に従う。
