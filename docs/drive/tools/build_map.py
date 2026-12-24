"""Overture Maps の幕張本郷周辺データから、ゲーム用の地図 data/hongo.json を作る。
使い方: python3 build_map.py <ov_*.json と dem.npy のあるフォルダ> <出力先>
座標: x = 東 (m), z = 南 (m)。原点は幕張本郷駅。"""
import base64, json, math, random, sys, zlib, collections, heapq
import numpy as np
import terrain as T
from pathlib import Path
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box, shape
from shapely.ops import unary_union, linemerge, substring
from shapely.strtree import STRtree
from shapely import clip_by_rect

SRC = Path(sys.argv[1]); OUT = Path(sys.argv[2])
LA, LO = 35.6727, 140.0423
KX, KY = 111320 * math.cos(math.radians(LA)), 110950
X0, X1, Z0, Z1 = -950, 1060, -760, 1300            # 描画する範囲
LIM = (-760, 905, -690, 1080)                      # 走れる範囲 (x0, x1, z0, z1)
R = random.Random(1964)
ALL = box(X0, Z0, X1, Z1)
load = lambda t: json.load(open(SRC / f'ov_{t}.json'))['features']
q = lambda c: [((p[0] - LO) * KX, -(p[1] - LA) * KY) for p in c]
def geom(f):
    g = shape(f['geometry'])
    if g.geom_type == 'Point': return Point(q([g.coords[0]])[0])
    if g.geom_type == 'LineString': return LineString(q(g.coords))
    if g.geom_type == 'Polygon': return Polygon(q(g.exterior.coords), [q(h.coords) for h in g.interiors]).buffer(0)
    if g.geom_type == 'MultiPolygon': return unary_union([Polygon(q(p.exterior.coords)).buffer(0) for p in g.geoms])
    return None
def parts(g, kind='Polygon', mn=0):
    if g.is_empty: return []
    out = []
    for p in getattr(g, 'geoms', [g]):
        if hasattr(p, 'geoms'): out += parts(p, kind, mn)
        elif p.geom_type in (kind, 'LinearRing' if kind == 'LineString' else kind) and (p.area if kind == 'Polygon' else p.length) > mn: out.append(p)
    return out

# ---------- 道路 ----------
MAIN = ('tertiary', 'trunk', 'primary', 'secondary')
HALF = {'motorway': 4.4, 'trunk': 3.9, 'primary': 3.9, 'secondary': 3.9, 'tertiary': 3.75, 'unclassified': 2.9, 'residential': 2.45, 'service': 1.9}
roads, rails, motor = [], [], []
for f in load('segment'):
    p, l = f['properties'], geom(f)
    if l is None or l.is_empty: continue
    if p['subtype'] == 'rail': rails.append(l); continue
    c = p['class']
    if c not in HALF or p['subtype'] != 'road': continue
    flags = [v for r in p.get('road_flags') or [] for v in r['values']]
    ow = any(a.get('access_type') == 'denied' and (a.get('when') or {}).get('heading') == 'backward' for a in p.get('access_restrictions') or [])
    rev = any(a.get('access_type') == 'denied' and (a.get('when') or {}).get('heading') == 'forward' for a in p.get('access_restrictions') or [])
    if rev: l = LineString(list(l.coords)[::-1]); ow = True
    cut = [r['between'] or [0, 1] for r in p.get('road_flags') or [] if 'is_tunnel' in r['values']]
    con = [(k['connector_id'], (1 - k['at']) if rev else k['at']) for k in p['connectors']]
    half = 2.9 if c == 'motorway' and 'is_link' in flags else HALF[c]
    e = dict(c=c, l=l, h=half, ow=ow, con=sorted(con, key=lambda t: t[1]), bridge=[((1 - b[1], 1 - b[0]) if rev else tuple(b)) for v in p.get('road_flags') or [] if 'is_bridge' in v['values'] for b in [v['between'] or [0, 1]]], name=(p.get('names') or {}).get('primary'), tunnel=cut)
    (motor if c == 'motorway' else roads).append(e)
railU = unary_union([l.buffer(3.0) for l in rails]).buffer(9).buffer(-9).intersection(ALL)
near = ALL.buffer(60)
roads = [r for r in roads if r['l'].intersects(near) and not (r['c'] == 'service' and (r['bridge'] or r['l'].intersects(railU)))]   # 車両基地の構内道路は省く
motor = [r for r in motor if r['l'].intersects(near)]

# ---------- 高さ ----------
def split(l, iv):
    """l を、区間 iv (割合) の内側と外側に分ける"""
    L = l.length; iv = sorted((max(0, a) * L, min(1, b) * L) for a, b in iv); m = []
    for a, b in iv:
        if m and a <= m[-1][1] + 3: m[-1][1] = max(m[-1][1], b)
        else: m.append([a, b])
    out, t = [], 0
    for a, b in m: out.append((t, a)); t = b
    return [substring(l, a, b) for a, b in m if b - a > 1], [substring(l, a, b) for a, b in out + [(t, L)] if b - a > .3]
def stretch(r, iv, x0, x1, ramp):                     # 橋の前後の坂を ramp まで延ばす。ほかの道とつながる所で止める
    L = r['l'].length; a = max([t * L for _, t in r['con'] if t * L < x0 - 1 and share[_] > 1] + [0, x0 - ramp]); b = min([t * L for _, t in r['con'] if t * L > x1 + 1 and share[_] > 1] + [L, x1 + ramp]); iv.append((a / L, b / L))
share = collections.Counter(n for r in roads + motor for n, _ in r['con'])
for r in motor:
    iv = list(r['bridge']); L = r['l'].length
    for a, b in r['bridge']: stretch(r, iv, a * L, b * L, 25)
    r['deck'], r['draw'] = split(r['l'], iv)
motoG = unary_union([s.buffer(r['h'] + .8, cap_style='flat') for r in motor for s in r['draw']]).buffer(3).buffer(-3).intersection(ALL)
dem = np.load(SRC / 'dem.npy'); pts = np.c_[(dem[:, 1] - LO) * KX, -(dem[:, 0] - LA) * KY, dem[:, 2]]
Hg, Hm, known = T.base(pts, (X0, X1, Z0, Z1), unary_union([r['l'].buffer(r['h'] + .8) for r in motor]).buffer(3).buffer(-3), [s for r in motor for s in r['draw']])
print('DEM のある割合', round(float(known.mean()), 3))
for r in roads:
    l = r['l']; L = l.length; iv = list(r['bridge'])
    if r['tunnel']: r['deck'] = []; r['draw'] = split(l, r['tunnel'])[1]; continue
    for x in parts(l.intersection(motoG), 'LineString', 4):      # 掘割をまたぐ道に橋の印がなければ補う
        m = x.interpolate(.5, normalized=True)
        if Hg(m.x, m.y) - Hm(m.x, m.y) > 2.5: c = sorted(l.project(Point(p)) for p in (x.coords[0], x.coords[-1])); iv.append(((c[0] - 5) / L, (c[1] + 5) / L))
    x = l.intersection(railU)
    if x.length > 4 and r['bridge']: c = sorted(l.project(Point(p)) for k in getattr(x, 'geoms', [x]) for p in k.coords); stretch(r, iv, c[0], c[-1], 105)
    r['deck'], r['draw'] = split(l, iv) if iv else ([], [l])
steep = lambda F: sorted(((round(float(np.abs(np.diff(F(p[:, 0], p[:, 1]))[1:-1] / np.diff(t)[1:-1]).max() * 100), 1), [round(v) for v in p[len(p) // 2]]) for r in roads if r['c'] != 'service' for l in r['draw'] if l.length > 20 for t, p in [T.samples(l, 6)] if box(LIM[0], LIM[2], LIM[1], LIM[3]).contains(l)), reverse=True)[:5]
print('急な道 (前)', steep(Hg)); Hg = T.grade(Hg, [(l, r['h']) for r in roads if r['c'] != 'service' for l in r['draw'] if l.length > 3]); print('急な道 (後)', steep(Hg))
def merged_chains(rs): return parts(linemerge([l for r in rs for l in r['deck']]), 'LineString', .5) if any(r['deck'] for r in rs) else []
ch = merged_chains(roads); mch = merged_chains(motor); gl = [(s, r) for r in roads for s in r['draw']]
def need(p, l):
    b = np.full(len(p), -1e3); g = Hg(p[:, 0], p[:, 1]); q = [Point(x) for x in p]
    for i, x in enumerate(q):
        if railU.contains(x): b[i] = g[i] + T.RAIL_UP
        elif motoG.contains(x) and g[i] - Hm(x.x, x.y) > 1: b[i] = Hm(x.x, x.y) + T.MOTO_UP
    for s, r in gl:
        if r['c'] == 'service' or not s.intersects(l): continue
        for x in getattr(s.intersection(l), 'geoms', [s.intersection(l)]):
            x = x.centroid
            if min(x.distance(Point(l.coords[0])), x.distance(Point(l.coords[-1]))) > 9:
                for i, y in enumerate(q):
                    if y.distance(x) < r['h'] + 3: b[i] = max(b[i], g[i] + T.ROAD_UP)
    return b
Hd, prof = T.decks(ch + mch, need, lambda l: Hm if l in mch else Hg, Hg, known.shape, (X0, X1, Z0, Z1))
for l, t, p, h, g in prof: print('橋', [round(v) for v in (*p[0], *p[-1])], '長さ', round(t[-1]), '最高', round(max(h - g), 1), '勾配 %', round(float(np.abs(np.diff(h) / np.diff(t)).max() * 100), 1))
buf = lambda sel, w, key: unary_union([s.buffer(r['h'] + w, cap_style='flat') for r in sel for s in r[key]])
big = [r for r in roads if r['c'] in MAIN]
rdeck = buf(roads, 0, 'deck').buffer(1.6).buffer(-1.6).intersection(ALL); mdeck = buf(motor, .8, 'deck').buffer(3).buffer(-3).intersection(ALL)
dwalk = buf(big, 2.6, 'deck').buffer(1.6).buffer(-1.6).intersection(ALL).difference(rdeck)
rall = unary_union([rdeck, dwalk]); deckU = unary_union([rall, mdeck])
def zone(limit):                                    # 桁下の高さが limit 未満の橋の範囲
    o = []
    for l, t, p, h, g in prof:
        i = 0
        while i < len(t) - 1:
            if max(h[i] - g[i], h[i + 1] - g[i + 1]) >= limit: i += 1; continue
            j = i
            while j < len(t) - 1 and max(h[j] - g[j], h[j + 1] - g[j + 1]) < limit: j += 1
            o.append(substring(l, t[i], t[j]).buffer(13, cap_style='flat')); i = j
    return unary_union(o).intersection(deckU)
low, solid = zone(1.0), zone(3.0)
roadU = unary_union([s.buffer(r['h'], cap_style='flat' if r['c'] == 'service' else 'round') for r in roads for s in r['draw']]).buffer(.6).buffer(-.6).intersection(ALL).difference(low)
# 桁下の低い所では、並走する側道の上に橋の歩道と擁壁を張り出させない
dwalk = unary_union(parts(dwalk.difference(roadU.buffer(.4).intersection(zone(3.6))), mn=3)); rall = unary_union([rdeck, dwalk]); deckU = unary_union([rall, mdeck]); solid = unary_union(parts(solid.intersection(deckU).difference(roadU.buffer(.3)), mn=.5))
walkU = unary_union([s.buffer(r['h'] + 2.6) for r in big for s in r['draw']]).intersection(ALL).difference(unary_union([roadU, low, motoG, railU]))
motoG = motoG.difference(unary_union([roadU, low]))
surf = unary_union([roadU, walkU]); railG = railU.difference(unary_union([surf, motoG, low]))

# ---------- 土地 ----------
KIND = {'park': 1, 'grass': 1, 'playground': 1, 'farmland': 2, 'pitch': 3}
zones = collections.defaultdict(list)
for f in load('land_use'):
    k = KIND.get(f['properties']['class']); g = geom(f)
    if k and g is not None and g.geom_type in ('Polygon', 'MultiPolygon'): zones[k].append(g)
land = ALL.difference(unary_union([surf, railG, motoG, low]))
z3 = unary_union(zones[3]); z1 = unary_union(zones[1]).difference(z3); z2 = unary_union(zones[2]).difference(z3).difference(z1)
kinds = [(3, land.intersection(z3)), (1, land.intersection(z1)), (2, land.intersection(z2))]
kinds.append((0, land.difference(unary_union([k[1] for k in kinds])))); kinds.append((7, railG))

# ---------- 建物 ----------
bigL = unary_union([r['l'] for r in big]); aveL = unary_union([r['l'] for r in roads if r['name'] == '本郷並木通り'])
block = unary_union([surf, motoG, deckU]).buffer(.35)
schools = [(f['properties']['class'], geom(f)) for f in load('land_use') if f['properties']['class'] in ('school', 'kindergarten') and geom(f).geom_type == 'Polygon']
raw = []
for f in load('building'):
    g = geom(f)
    if g is None or not g.intersects(ALL): continue
    if g.geom_type == 'MultiPolygon': g = max(g.geoms, key=lambda p: p.area)
    raw.append((f['properties'], Polygon(g.exterior)))
raw.sort(key=lambda t: (t[0]['sources'][0]['dataset'] != 'OpenStreetMap', -t[1].area))   # OSM の輪郭を優先
B, kept, tree = [], [], None
grid = collections.defaultdict(list)
def cells(g):
    a, b, c, d = g.bounds
    return [(i, j) for i in range(int(a // 40), int(c // 40) + 1) for j in range(int(b // 40), int(d // 40) + 1)]
dropped = 0
for p, g in raw:
    a0 = g.area; inR = g.intersection(railU).area > .4 * a0
    if a0 < 18: dropped += 1; continue
    if not inR:
        g = g.difference(clip_by_rect(block, *g.buffer(1).bounds))
        near = {id(k): k for c in cells(g) for k in grid[c]} if not g.is_empty else {}
        for k in near.values():
            if g.intersects(k): g = g.difference(k.buffer(.25))
        ps = parts(g, mn=14)
        if not ps: dropped += 1; continue
        g = max(ps, key=lambda s: s.area)
        if g.area < .5 * a0: dropped += 1; continue
    elif g.intersects(rall):                          # 駅舎や車庫は橋にかからない部分だけ
        ps = parts(g.difference(rall.buffer(.4)), mn=20)
        if not ps: continue
        g = max(ps, key=lambda s: s.area)
    g = Polygon(g.exterior).simplify(.45)
    if not g.is_valid or g.area < 14: dropped += 1; continue
    for c in cells(g): grid[c].append(g)
    cx, cz = g.centroid.coords[0]; rnd = random.Random(zlib.crc32(p['id'].encode())); A = g.area
    ds, dm = math.hypot(cx, cz), g.distance(bigL); da = g.distance(aveL)
    mr = g.minimum_rotated_rectangle; fill = A / max(mr.area, 1)
    e = list(mr.exterior.coords); s1, s2 = math.dist(e[0], e[1]), math.dist(e[1], e[2]); thin = min(s1, s2)
    fl = p.get('num_floors'); cls = p.get('class'); base = 0; roof = 0
    sch = next((k for k, z in schools if z.contains(g.centroid)), None)
    if sch: fl = fl or (2 if sch == 'kindergarten' else (3 if A > 1300 else 4 if A > 500 else 1)); cls = 'apartments'
    if inR:
        base = -1
        if cls == 'train_station': st, fl, roof = 'S', 1, 0
        else: st, fl = 'C', 1
    elif cls in ('roof', 'parking', 'garage'): st, fl = 'C', 1
    elif cls == 'house' or (A < 135 and not fl and not (da < 16 or (ds < 230 and dm < 14)) and thin > 3.5):
        st = 'H'; fl = fl or (2 if rnd.random() < .93 else 3); roof = 1 if fill > .80 and thin > 4.5 and A < 220 else 0
    else:
        if not fl:
            if da < 18 and ds < 520: fl = rnd.choice([3, 4, 5, 5, 6, 7, 8] if A > 150 else [3, 4, 4, 5])
            elif ds < 260: fl = rnd.choice([3, 4, 5, 6] if A > 170 else [2, 3, 3, 4])
            elif dm < 16: fl = rnd.choice([2, 3, 3, 4] if A < 260 else [2, 3, 4, 5])
            elif A < 260: fl = rnd.choice([2, 2, 3])
            elif A < 900: fl = rnd.choice([3, 4, 5, 5])
            else: fl = rnd.choice([2, 3, 5])
            if thin < 5: fl = min(fl, 3)
        shop = dm < 14 or (ds < 240 and A > 90)
        st = ('s' if shop else 'a') if cls != 'apartments' else 'a'
    B.append(dict(r=[[round(x, 1), round(z, 1)] for x, z in list(g.exterior.coords)[:-1]], f=int(fl), s=st, b=base, g=roof, n=(p.get('names') or {}).get('primary') if cls == 'train_station' else None))
    kept.append(g)
print('buildings', len(B), 'dropped', dropped, collections.Counter(b['s'] for b in B))
btree = STRtree(kept)
def clear(pt, r):
    b = Point(pt).buffer(r); return not any(kept[i].intersects(b) for i in btree.query(b))

# ---------- グラフ ----------
G = collections.defaultdict(list); pos = {}; edges = []
for r in roads:
    if r['tunnel']: continue
    L = r['l'].length; c = r['con']
    for i, (n, t) in enumerate(c): pos[n] = r['l'].interpolate(t * L).coords[0]
    for (a, ta), (b, tb) in zip(c, c[1:]):
        if (tb - ta) * L < .05: continue
        s = substring(r['l'], ta * L, tb * L); k = len(edges); edges.append((a, b, s, r)); G[a].append((b, k, 1)); G[b].append((a, k, 0))
deg = {n: len({k for _, k, _ in v}) for n, v in G.items()}

# ---------- 信号 ----------
sig = [geom(f).coords[0] for f in load('infrastructure') if f['properties']['class'] == 'traffic_signals']
sig = [s for s in sig if X0 < s[0] < X1 and Z0 < s[1] < Z1]
cl = []
for s in sig:
    hit = [c for c in cl if any(math.dist(s, t) < 34 for t in c)]
    m = [s] + [t for c in hit for t in c]; cl = [c for c in cl if c not in hit] + [m]
signals, stops, cross = [], [], []
for i, c in enumerate(cl):
    C = (sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)); spread = max(math.dist(C, p) for p in c); Rc = spread + 12; ring = Point(C).buffer(Rc).exterior; axis = None
    if deckU.contains(Point(C)): continue
    for a, b, s, r in edges:
        if r['c'] == 'service' or not s.intersects(ring): continue
        for x in getattr(s.intersection(ring), 'geoms', [s.intersection(ring)]):
            if x.geom_type != 'Point': continue
            t = s.project(x); p0, p1 = s.interpolate(max(0, t - 2)).coords[0], s.interpolate(min(s.length, t + 2)).coords[0]; d = math.dist(p0, p1) or 1; u = ((p1[0] - p0[0]) / d, (p1[1] - p0[1]) / d)
            inward = u[0] * (C[0] - x.x) + u[1] * (C[1] - x.y) > 0
            if not inward:
                if r['ow']: continue
                u = (-u[0], -u[1])
            ang = math.degrees(math.atan2(u[1], u[0])) % 180
            if axis is None or (r['c'] in MAIN and not axis[1]): axis = (ang, r['c'] in MAIN)
            signals.append(dict(i=i, x=x.x, z=x.y, u=u, h=r['h'], ow=r['ow'], ang=ang, R=Rc, c=r['c']))
    for s in signals:
        if s['i'] == i: dd = abs(s['ang'] - axis[0]) % 180; s['p'] = 0 if min(dd, 180 - dd) < 45 else 1
from shapely.prepared import prep
prd = prep(unary_union([roadU, rdeck]).buffer(.4)); S = []
for s in signals:
    ux, uz = s['u']; lx, lz = uz, -ux                 # 進行方向の左
    for far in (2 * s['R'] - 3, 2 * s['R'] - 8, s['R'] + 6, s['R']):
        ok = False
        for o in [x * .5 for x in range(int(s['h'] * 2), 30)]:
            px, pz = s['x'] + ux * far + lx * o, s['z'] + uz * far + lz * o
            if not prd.contains(Point(px, pz)) and clear((px, pz), .3): ok = True; break
        if ok and o < s['h'] + 6: break
    S.append([round(v, 2) for v in (px, pz, ux, uz, s['x'], s['z'])] + [s['p'], s['i'] % 4, 1 if ok else 0, round(min(4.6, max(1.6, o - s['h'] * .3)), 1)])
    w = s['h']; a0, a1 = (-w + .3, w - .3) if s['ow'] else (.15, w - .3)
    mk = lambda o: [round(s['x'] + lx * o, 2), round(s['z'] + lz * o, 2)]
    stops.append(mk(a0) + mk(a1))
# 横断歩道
lines = [(r['l'], r) for r in roads if r['c'] != 'service']; ltree = STRtree([l for l, _ in lines])
for f in load('infrastructure'):
    if f['properties']['class'] != 'crossing': continue
    g = geom(f)
    if g is None: continue
    g = g.centroid; l, r = lines[ltree.nearest(g)]
    if l.distance(g) > 2 or not ALL.contains(g): continue
    t = l.project(g); a, b = l.interpolate(max(0, t - 1)).coords[0], l.interpolate(min(l.length, t + 1)).coords[0]; d = math.dist(a, b) or 1
    cross.append([round(g.x, 2), round(g.y, 2), round((b[0] - a[0]) / d, 3), round((b[1] - a[1]) / d, 3), r['h']])
crossU = unary_union([Point(c[0], c[1]).buffer(3.4) for c in cross] or [Point(9e4, 0)])

# ---------- 白線 ----------
marks = []
node = unary_union([Point(pos[n]).buffer(6.5) for n, d in deg.items() if d >= 3 and any(edges[k][3]['c'] in ('tertiary', 'trunk', 'unclassified') for _, k, _ in G[n]) and sum(edges[k][3]['c'] != 'service' for _, k, _ in G[n]) >= 3])
sigU = unary_union([Point(sum(p[0] for p in c) / len(c), sum(p[1] for p in c) / len(c)).buffer(max(math.dist(p, c[0]) for p in c) + 13) for c in cl])
lr = [(s, r) for r in roads for s in r['draw'] + r['deck']]; lt = STRtree([s for s, _ in lr])
def put(l, kind, w, f=0):
    for p in parts(l, 'LineString', 1.2): marks.append([kind, w, f, [[round(x, 2), round(z, 2)] for x, z in p.simplify(.05).coords]])
for r in roads:
    if r['c'] == 'service': continue
    for l, dk in [(l, 0) for l in r['draw']] + [(l, 1) for l in r['deck']]:
        if l.length < 3: continue
        others = [lr[i] for i in lt.query(l.buffer(12)) if lr[i][1] is not r and (lr[i][0] in r['deck'] or any(lr[i][0] is d for d in lr[i][1]['deck'])) == bool(dk) or lr[i][1] is not r and lr[i][0].distance(l) < .1]
        same = lambda o: o['c'] == r['c'] and o['ow'] == r['ow']
        cutE = unary_union([o.buffer(k['h'] - .05, cap_style='flat') for o, k in others if not (same(k) and (Point(o.coords[0]).distance(l) < .1 or Point(o.coords[-1]).distance(l) < .1) and l.length > 1 and abs(math.sin(math.atan2(o.coords[-1][1] - o.coords[0][1], o.coords[-1][0] - o.coords[0][0]) - math.atan2(l.coords[-1][1] - l.coords[0][1], l.coords[-1][0] - l.coords[0][0]))) < .4)] + [crossU])
        if r['c'] in MAIN:
            c = l.difference(unary_union([sigU, node, crossU]))
            put(c, 'd' if r['ow'] else 'y', .15, dk)
            for s in (-1, 1): put(l.offset_curve(s * (r['h'] - .35)).difference(cutE), 'w', .15, dk)
        else:
            for s in (-1, 1): put(l.offset_curve(s * (r['h'] - .45)).difference(cutE), 'w', .12, dk)
# 並木通りの上下線の間
# ---------- 止まれ ----------
tomare = []
for f in load('infrastructure'):
    if f['properties']['class'] != 'stop': continue
    g = geom(f); l, r = lines[ltree.nearest(g)]
    if l.distance(g) > 2: continue
    t = l.project(g); best = min(((math.dist(g.coords[0], pos[n]), n) for n, d in deg.items() if d >= 3 and math.dist(g.coords[0], pos[n]) > 1), default=None)
    if not best or best[0] > 25: continue
    n = pos[best[1]]; a, b = l.interpolate(max(0, t - 1)).coords[0], l.interpolate(min(l.length, t + 1)).coords[0]; d = math.dist(a, b) or 1; u = ((b[0] - a[0]) / d, (b[1] - a[1]) / d)
    if u[0] * (n[0] - g.x) + u[1] * (n[1] - g.y) < 0: u = (-u[0], -u[1])
    tomare.append([round(v, 2) for v in (g.x, g.y, *u)] + [r['h']])
    lx, lz = u[1], -u[0]; stops.append([round(v, 2) for v in (g.x + u[0] + lx * .1, g.y + u[1] + lz * .1, g.x + u[0] + lx * (r['h'] - .4), g.y + u[1] + lz * (r['h'] - .4))])

# ---------- 街灯・並木・電柱 ----------
lamps, trees, chains = [], [], []
rb = roadU.buffer(.25)
prb, ph, pm, prail = prep(unary_union([rb, rdeck.buffer(.25)])), prep(railU.difference(rall)), prep(unary_union([motoG, mdeck])), prep(railU)
free = lambda p: not prb.contains(Point(p)) and not ph.contains(Point(p)) and not pm.contains(Point(p)) and ALL.contains(Point(p))
def side(l, o, step, start):
    s = l.offset_curve(o)
    for g in parts(s, 'LineString', 2):
        t = start
        while t < g.length:
            a, b = g.interpolate(t).coords[0], g.interpolate(min(g.length, t + .5)).coords[0]; d = math.dist(a, b) or 1
            yield a, ((b[0] - a[0]) / d, (b[1] - a[1]) / d); t += step
used = []
def far(p, m): return all(math.dist(p, u) > m for u in used)
merged = lambda sel: parts(linemerge([r['l'] for r in roads if sel(r)]), 'LineString', 8)
for l in merged(lambda r: r['c'] in MAIN):
    for o in (-1, 1):
        for p, u in side(l, o * 4.45, 27, 9):
            if free(p) and far(p, 9) and clear(p, .4): lamps.append([round(p[0], 1), round(p[1], 1), round(-u[1] * -o, 3), round(u[0] * -o, 3)]); used.append(p)
        for p, u in side(l, o * 4.9, 9, 4):
            if free(p) and far(p, 3.6) and clear(p, 1.3) and not prail.contains(Point(p)) and not rall.contains(Point(p)) and R.random() < (.85 if Point(p).distance(aveL) < 9 else .30): trees.append([round(p[0], 1), round(p[1], 1), round(R.uniform(.72, 1.05), 2)]); used.append(p)
for l in merged(lambda r: r['c'] == 'service' and r['l'].distance(Point(-85, 35)) < 45):   # 駅前広場
    for p, u in side(l, -2.7, 20, 5):
        if free(p) and far(p, 11) and clear(p, .4): lamps.append([round(p[0], 1), round(p[1], 1), round(-u[1], 3), round(u[0], 3)]); used.append(p)
for l in merged(lambda r: r['c'] in ('residential', 'unclassified')):
    o = R.choice((-1, 1)); ch = []
    for p, u in side(l, o * 3.15, 29, 6):
        if free(p) and clear(p, .2) and not prail.contains(Point(p)) and not rall.contains(Point(p)) and far(p, 4): ch.append([round(p[0], 1), round(p[1], 1)]); used.append(p)
        else:
            if len(ch) > 1: chains.append(ch)
            ch = []
    if ch: chains.append(ch)
for z in parts(z1.intersection(land), mn=60):
    n = min(60, int(z.area / 75)); a, b, c, d = z.bounds; k = 0; zi = prep(z.buffer(-1.5))
    while n > 0 and k < 600:
        k += 1; p = (R.uniform(a, c), R.uniform(b, d))
        if zi.contains(Point(p)) and clear(p, 1.6) and far(p, 3.4): trees.append([round(p[0], 1), round(p[1], 1), round(R.uniform(.85, 1.35), 2)]); used.append(p); n -= 1
# ブロック塀: 宅地の道路際
walls = []; prn = prep(roadU.buffer(1.2))
for g in parts(kinds[-2][1], mn=80):
    ring = g.buffer(-.18)
    for h in parts(ring):
        l = LineString(h.exterior.coords); t = 0
        while t + 5 < l.length:
            w = R.uniform(4.5, 11); s = substring(l, t, min(l.length, t + w)); t += w + (R.uniform(2.5, 4) if R.random() < .5 else 0)
            m = s.interpolate(.5, normalized=True); i = btree.query_nearest(m)
            if len(i) and B[i[0]]['s'] == 'H' and kept[i[0]].distance(m) < 7 and kept[i[0]].distance(s) > .35 and prn.contains(m) and R.random() < .62:
                walls.append([[round(x, 1), round(z, 1)] for x, z in s.simplify(.1).coords] + [R.randrange(4)])

# ---------- 走行ルート ----------
L4 = box(LIM[0] + 15, LIM[2] + 15, LIM[1] - 15, LIM[3] - 15); W = {'tertiary': 1, 'trunk': 1.2, 'primary': 1.2, 'secondary': 1, 'unclassified': 1.7, 'residential': 4, 'service': 40}
inside = [L4.contains(e[2]) for e in edges]
def nxt(k, d):                                      # 辺 k を向き d で走り終えた後に進める辺
    a, b, s, r = edges[k]; n = b if d else a; o = []
    c = list(s.coords); h = (c[-1][0] - c[-2][0], c[-1][1] - c[-2][1]) if d else (c[0][0] - c[1][0], c[0][1] - c[1][1])
    for _, j, dd in G[n]:
        if j == k or not inside[j] or (edges[j][3]['ow'] and not dd): continue
        e = list(edges[j][2].coords); g = (e[1][0] - e[0][0], e[1][1] - e[0][1]) if dd else (e[-2][0] - e[-1][0], e[-2][1] - e[-1][1])
        dot = (h[0] * g[0] + h[1] * g[1]) / (math.hypot(*h) * math.hypot(*g) or 1)
        if dot > -.45: o.append((j, dd, dot))
    return o
def path(src, dst):
    H = [(0, src)]; D = {src: 0}; P = {}
    while H:
        d, u = heapq.heappop(H)
        if u == dst and d > 0: break
        if d > D.get(u, 9e9): continue
        for j, dd, dot in nxt(*u):
            v = (j, dd); w = d + edges[j][2].length * W[edges[j][3]['c']] + (1 - dot) * 9
            if w < D.get(v, 9e9): D[v] = w; P[v] = u; heapq.heappush(H, (w, v))
    else: return None
    o = [dst]
    while o[-1] != src: o.append(P[o[-1]])
    return o[::-1]
majors = [(k, d) for k, e in enumerate(edges) if inside[k] and e[3]['c'] in MAIN and e[2].length > 12 for d in ((1,) if e[3]['ow'] else (1, 0))]
routes = []; tries = 0
while len(routes) < 14 and tries < 900:
    tries += 1; w = R.sample(majors, 3); full = []
    for a, b in zip(w, w[1:] + w[:1]):
        s = path(a, b)
        if not s: break
        full += s[:-1]
    else:
        if len(set(full)) < len(full) * .9 or not 700 < sum(edges[k][2].length for k, _ in full) < 4600: continue
        if any(len(set(full) & o[1]) > .7 * len(full) for o in routes): continue
        pts = []; lane = len(routes) % 2; dk = lambda r, x, z: 1. if any(d.distance(Point(x, z)) < .6 for d in r['deck']) else 0.
        for k, d in full:
            a, b, s, r = edges[k]; c = list(s.coords); c = c if d else c[::-1]; cr = (1.7 if lane else -1.7) if r['ow'] else r['h'] * .48
            for (ax, az), (bx, bz) in zip(c, c[1:]):
                L = math.hypot(bx - ax, bz - az)
                if L < .3: continue
                ux, uz = (bx - ax) / L, (bz - az) / L; m = min(3.2, L * .4)
                for t in (m, L - m): pts.append((ax + ux * t + uz * cr, az + uz * t - ux * cr, dk(r, ax + ux * t, az + uz * t)))
        for _ in range(3):
            n = []
            for a, b in zip(pts, pts[1:] + pts[:1]): n += [tuple(p * .75 + q * .25 for p, q in zip(a, b)), tuple(p * .25 + q * .75 for p, q in zip(a, b))]
            pts = n
        l = LineString(pts + pts[:1]); n = int(l.length / 2.5); routes.append(([[round(p[0], 1), round(p[1], 1), 1 if p[2] > .5 else 0] for p in (l.interpolate(i * l.length / n).coords[0] for i in range(n))], set(full)))
print('routes', [len(r[0]) * 2.5 for r in routes], 'tries', tries)

# ---------- 書き出し ----------
rd = lambda c: [[round(x, 1), round(z, 1)] for x, z in list(c)[:-1]]
i16 = lambda F: base64.b64encode(np.round(F.A * 100).astype('<i2').tobytes()).decode()
poly = lambda g, mn=.8, t=.08: [[rd(p.exterior.coords)] + [rd(h.coords) for h in p.interiors if Polygon(h).area > .5] for p in parts(g.simplify(t), mn=mn)]
rl = lambda l: [[round(x, 1), round(z, 1)] for x, z in l.coords]
fence = [rl(l) for l in parts(linemerge(parts(railG.boundary.difference(unary_union([motoG.buffer(.5), low.buffer(.5)])), 'LineString', .5)).simplify(.15), 'LineString', .8)]
cutE = [rl(l) for l in parts(linemerge(parts(motoG.boundary.difference(unary_union([ALL.exterior.buffer(1), roadU.buffer(.2), mdeck.buffer(.6)])), 'LineString', .5)).simplify(.12), 'LineString', .8)]
gsurf = unary_union([roadU, walkU]).buffer(.7)
# 橋が地面の道へつながる端では、車道をふさぐ高欄を置かない
ends = unary_union([Point(q).buffer(14) for l, *_ in prof for q in (l.coords[0], l.coords[-1])]).intersection(low.buffer(2)).intersection(unary_union([s.buffer(r['h'] + .2) for r in roads for s in r['draw'] + r['deck']]).buffer(1.2).buffer(-1.4))
deckE = [rl(l) for l in parts(linemerge(parts(rall.boundary.difference(unary_union([gsurf.intersection(low.buffer(2)), ends, ALL.exterior.buffer(1)])), 'LineString', .3)).simplify(.1), 'LineString', .8)]
mdeckE = [rl(l) for l in parts(linemerge(parts(mdeck.boundary.difference(motoG.buffer(.7)), 'LineString', .3)).simplify(.1), 'LineString', .8)]
solidE = [rl(l) for l in parts(solid.boundary.simplify(.1), 'LineString', .8)]
# 橋脚: 線路・道路・高速の上は避ける
keep = prep(unary_union([l.buffer(2.1) for l in rails] + [roadU.buffer(.7), motoG.buffer(.5), solid.buffer(3)])); piers = []; pt = []
for l, t, p, h, g in prof:
    moto = any(l.distance(k) < .1 for k in mch) and l in mch; k = 9
    while k < l.length - 6:
        a, b = l.interpolate(k).coords[0], l.interpolate(k + 1).coords[0]; ux, uz = b[0] - a[0], b[1] - a[1]; hit = 0
        for o in ((-2.6, 2.6) if l.length > 25 else ()):
            for dt in (0, 2, -2, 4, -4, 6, -6):
                x, z = a[0] + ux * dt - uz * o, a[1] + uz * dt + ux * o
                if not keep.contains(Point(x, z)) and deckU.contains(Point(x, z).buffer(.6)) and all(math.dist((x, z), q) > 3.5 for q in pt): pt.append((x, z)); piers.append([round(x, 1), round(z, 1), round(ux, 3), round(uz, 3)]); break
        k += 17
tact = [rl(l) + [0] for l in parts(roadU.buffer(1.25).boundary.intersection(walkU.buffer(-.4)).simplify(.12), 'LineString', 4)] + [rl(l) + [1] for l in parts(rdeck.buffer(1.25).boundary.intersection(dwalk.buffer(-.4)).simplify(.12), 'LineString', 4)]
bars = []
for r in roads:
    x = r['l'].intersection(box(LIM[0], LIM[2], LIM[1], LIM[3]).exterior)
    for p in getattr(x, 'geoms', [x]):
        if p.geom_type == 'Point': bars.append([round(p.x, 1), round(p.y, 1), r['h'], 1 if min(abs(p.x - LIM[0]), abs(p.x - LIM[1])) < .1 else 0])
shed = unary_union([g for g, b in zip(kept, B) if b['s'] == 'C' and g.area > 1200])
trains = sorted(parts(linemerge([p for l in rails if l.length > 60 for p in parts(l.intersection(railU), 'LineString', 1)]), 'LineString', 500), key=lambda l: (round(l.intersection(shed).length), l.distance(Point(0, 0))))[:3]   # 車庫の屋根を通らない、駅に近い線路
# 公共施設 (行き先の候補と、建物の名札)
places = []
for f in load('land_use'):
    p = f['properties']; g = geom(f); n = (p.get('names') or {}).get('primary')
    if not n or p['class'] not in ('school', 'kindergarten') or g.geom_type != 'Polygon' or not box(LIM[0], LIM[2], LIM[1], LIM[3]).contains(g.centroid): continue
    i = [i for i, k in enumerate(kept) if g.contains(k.centroid)]
    if not i: continue
    i = max(i, key=lambda i: kept[i].area); n = n.split(' ')[-1].replace('千葉市立', '').replace('習志野市立', '')
    e = min((r['l'].interpolate(r['l'].project(kept[i].centroid)) for r in roads if r['c'] != 'service'), key=lambda q: q.distance(kept[i].centroid)); places.append([n, round(e.x, 1), round(e.y, 1), i])
places.sort(key=lambda p: math.hypot(p[1], p[2])); print('施設', [(p[0], p[1], p[2]) for p in places])
def rail_out(l): return [[round(x, 1), round(z, 1)] for x, z in l.simplify(.06).coords]
D = dict(lim=LIM, box=[X0, X1, Z0, Z1], road=poly(roadU), walk=poly(walkU, 2), land=[[k, poly(g, 3)] for k, g in kinds], motoG=poly(motoG), deck=poly(rdeck), dwalk=poly(dwalk, .5), mdeck=poly(mdeck), rail=poly(railU),
         hf=dict(s=T.S, nx=Hg.A.shape[1], nz=Hg.A.shape[0], g=i16(Hg), d=i16(Hd), m=i16(Hm)), places=places,
         fence=fence, cutE=cutE, deckE=deckE, mdeckE=mdeckE, solidE=solidE, piers=piers, rails=[rail_out(p) for l in rails for p in parts(l.intersection(ALL), 'LineString', 5)], moto=[[rail_out(p), r['h'], k] for r in motor for k, w in enumerate(('draw', 'deck')) for s in r[w] for p in parts(s.intersection(ALL), 'LineString', 5)],
         marks=marks, stops=stops, cross=cross, tomare=tomare, signals=S, lamps=lamps, tact=tact, bars=bars, trains=[rail_out(l) for l in trains], trees=trees, chains=chains, walls=walls, bld=B, routes=[r[0] for r in routes],
         lines=[[{'trunk': 2, 'tertiary': 2}.get(r['c'], 1), [[round(x), round(z)] for x, z in r['l'].simplify(1).coords]] for r in roads if r['c'] != 'service'])
OUT.write_text(json.dumps(D, separators=(',', ':'), ensure_ascii=False)); print({k: len(v) for k, v in D.items()}, OUT.stat().st_size // 1024, 'KB')
