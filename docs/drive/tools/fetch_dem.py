"""PLATEAU 千葉市 CityGML の地形モデル (dem) から、幕張本郷・幕張西の標高点だけを取り出す。
ZIP (約 905 MB) は丸ごと落とさず、必要な 2 区画だけを部分取得する。 使い方: python3 fetch_dem.py <保存先.npy>"""
import concurrent.futures as F, io, re, struct, sys, time, urllib.request, zipfile, zlib
import numpy as np

URL = 'https://assets.cms.plateau.reearth.io/assets/9b/ac12c5-31d6-4957-8630-51fb3327d4a6/12100_chiba-shi_city_2024_citygml_1_op.zip'
W, S, E, N = 140.0300, 35.6580, 140.0540, 35.6810
def get(a, b):
    for i in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(URL, headers={'Range': f'bytes={a}-{b - 1}'}), timeout=60).read()
        except Exception:
            if i == 3: raise
            time.sleep(1)
class Remote(io.RawIOBase):
    def __init__(s): s.p = 0; s.n = int(urllib.request.urlopen(urllib.request.Request(URL, headers={'Range': 'bytes=0-0'}), timeout=30).headers['Content-Range'].split('/')[1])
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def seek(s, o, w=0): s.p = {0: o, 1: s.p + o, 2: s.n + o}[w]; return s.p
    def readinto(s, b):
        e = min(s.n, s.p + len(b)); d = get(s.p, e) if e > s.p else b''; b[:len(d)] = d; s.p = e; return len(d)
POS = re.compile(rb'<gml:posList>([^<]*)</gml:posList>'); END = b'</gml:posList>'
def member(z, mesh):
    i = [i for i in z.infolist() if f'/dem/{mesh}_' in i.filename][0]
    n, m = struct.unpack('<HH', get(i.header_offset, i.header_offset + 30)[26:30]); o = i.header_offset + 30 + n + m; C = 6 << 20
    with F.ThreadPoolExecutor(8) as e: blocks = list(e.map(lambda a: get(a, min(a + C, o + i.compress_size)), range(o, o + i.compress_size, C)))
    D = zlib.decompressobj(-15); rest = b''; out = set()
    for c in blocks:
        d = rest + D.decompress(c); j = d.rfind(END); j = j + len(END) if j >= 0 else 0; s, rest = d[:j], d[j:]
        v = np.array(b' '.join(POS.findall(s)).split(), dtype=float).reshape(-1, 3)
        v = v[(v[:, 0] > S) & (v[:, 0] < N) & (v[:, 1] > W) & (v[:, 1] < E)]; out.update(map(tuple, np.unique(v, axis=0)))
    return np.array(sorted(out))
z = zipfile.ZipFile(io.BufferedReader(Remote(), 1 << 20))
a = np.vstack([member(z, m) for m in ('534030', '534040')]); np.save(sys.argv[1], a); print(a.shape, a.min(0), a.max(0))
