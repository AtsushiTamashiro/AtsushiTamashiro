"""高さの場を解く: 地面 Hg / 橋 Hd / 京葉道路 Hm。5 m 間隔の格子で、高さは線路付近 (標高 16 m) を 0 とする。"""
import math
import numpy as np
from scipy.interpolate import LinearNDInterpolator
from scipy.ndimage import gaussian_filter, distance_transform_edt
from scipy.spatial import cKDTree
from shapely import contains_xy
from shapely.geometry import LineString, Point
from shapely.ops import linemerge, substring, unary_union

DATUM, S = 16.0, 5
RAIL_UP, MOTO_UP, ROAD_UP = 6.1, 5.8, 5.4     # 橋の路面と、下の線路・高速・道路との高さの差 (m)

class Field:
    def __init__(s, A, x0, z0): s.A, s.x0, s.z0 = A, x0, z0
    def __call__(s, x, z):
        fx, fz = np.clip((np.asarray(x) - s.x0) / S, 0, s.A.shape[1] - 1.001), np.clip((np.asarray(z) - s.z0) / S, 0, s.A.shape[0] - 1.001); i, j = fx.astype(int), fz.astype(int); u, v = fx - i, fz - j
        a, b, c, d = s.A[j, i], s.A[j, i + 1], s.A[j + 1, i], s.A[j + 1, i + 1]
        return np.where(u > v, a + u * (b - a) + v * (d - b), a + v * (c - a) + u * (d - c))
def samples(l, step=4):
    n = max(2, int(math.ceil(l.length / step)) + 1); t = np.linspace(0, l.length, n); return t, np.array([l.interpolate(k).coords[0] for k in t])

def base(pts, box, motoU, motoL):
    """pts: (x, z, h)。高速道路とその法面を除いた地面と、高速道路の路面を返す"""
    X0, X1, Z0, Z1 = box; gx, gz = np.meshgrid(np.arange(X0, X1 + 1, S), np.arange(Z0, Z1 + 1, S)); tree = cKDTree(pts[:, :2])
    raw = LinearNDInterpolator(pts[:, :2], pts[:, 2])
    cut = motoU.buffer(9); keep = ~contains_xy(cut, pts[:, 0], pts[:, 1])
    g = LinearNDInterpolator(pts[keep, :2], pts[keep, 2])(gx, gz); d = tree.query(np.c_[gx.ravel(), gz.ravel()])[0].reshape(gx.shape)
    known = ~np.isnan(g) & ((d < 28) | contains_xy(motoU.buffer(40), gx, gz) & (d < 45)); idx = distance_transform_edt(~known, return_distances=False, return_indices=True)
    near = g[idx[0], idx[1]]; soft = gaussian_filter(near, 14); f = np.clip(distance_transform_edt(known == 0) / 30, 0, 1); g = np.where(known, g, near * (1 - f) + soft * f)
    Hg = gaussian_filter(g, .7)
    P, V = [], []
    for l in motoL:
        t, p = samples(l, 5); h = raw(p[:, 0], p[:, 1]); far = tree.query(p)[0] > 25; h[far] = np.nan
        ok = ~np.isnan(h); h = np.interp(t, t[ok], h[ok]) if ok.sum() > 1 else Field(Hg, X0, Z0)(p[:, 0], p[:, 1])
        k = 9; q = np.pad(h, k // 2, 'edge'); h = np.median(np.lib.stride_tricks.sliding_window_view(q, k), axis=1); h = np.convolve(np.pad(h, 4, 'edge'), np.ones(9) / 9, 'valid')
        P.append(p); V.append(h)
    P, V = np.vstack(P), np.hstack(V); dd, ii = cKDTree(P).query(np.c_[gx.ravel(), gz.ravel()], k=8); w = 1 / (dd + 2) ** 3; Hm = ((V[ii] * w).sum(1) / w.sum(1)).reshape(gx.shape)
    return Field(Hg - DATUM, X0, Z0), Field(Hm - DATUM, X0, Z0), d < 28

def grade(Hg, lines):
    """崖沿いで道が急になりすぎないよう、道に沿ってならした高さを路面のまわりの格子に移す"""
    H, (nz, nx) = Hg, Hg.A.shape; gx, gz = np.meshgrid(Hg.x0 + np.arange(nx) * S, Hg.z0 + np.arange(nz) * S)
    for sweep in range(3):
        P, V, W = [], [], []
        for l, half in lines:
            t, p = samples(l, 3); h = H(p[:, 0], p[:, 1]); k = min(15, (len(t) - 1) // 2 * 2 + 1)
            if k >= 3: w = np.hanning(k + 2)[1:-1]; h = np.convolve(np.pad(h, k // 2, 'edge'), w / w.sum(), 'valid')
            P.append(p); V.append(h); W.append(np.full(len(t), half))
        P, V, W = np.vstack(P), np.hstack(V), np.hstack(W); dd, ii = cKDTree(P).query(np.c_[gx.ravel(), gz.ravel()], k=6); w = 1 / (dd + 1) ** 3; h = ((V[ii] * w).sum(1) / w.sum(1)).reshape(nz, nx)
        near, half = dd[:, 0].reshape(nz, nx), W[ii[:, 0]].reshape(nz, nx); m = np.clip(1 - (near - half - 3.5) / 7, 0, 1); H = Field(H.A * (1 - m) + h * m, Hg.x0, Hg.z0)
    return H

def hull(t, b):
    """障害物 b の上に張った糸 (上側凸包)"""
    o = []
    for p in zip(t, b):
        while len(o) > 1 and (o[-1][1] - o[-2][1]) * (p[0] - o[-1][0]) <= (p[1] - o[-1][1]) * (o[-1][0] - o[-2][0]): o.pop()
        o.append(p)
    return np.interp(t, *zip(*o))
def decks(chains, need, end, Hg, shape, box):
    """chains: 橋の中心線。need(x, z, line) -> 越えるべき高さ。縦断を決め、格子 Hd に広げる"""
    P, V, info = [], [], []
    for l in chains:
        t, p = samples(l, 4); g = Hg(p[:, 0], p[:, 1]); e = end(l); b = np.maximum(need(p, l), e(p[:, 0], p[:, 1])); b[0], b[-1] = e(*p[0]), e(*p[-1]); h = hull(t, b)
        k = min(7, len(t) // 2 * 2 - 1)
        if k >= 3:
            q = np.convolve(np.pad(h, k // 2, 'reflect', reflect_type='odd'), np.hanning(k + 2)[1:-1] / np.hanning(k + 2)[1:-1].sum(), 'valid'); q[0], q[-1] = h[0], h[-1]; h = q
        P.append(p); V.append(h); info.append((l, t, p, h, g))
    P2, V2 = np.vstack(P), np.hstack(V); X0, X1, Z0, Z1 = box; gx, gz = np.meshgrid(np.arange(X0, X1 + 1, S), np.arange(Z0, Z1 + 1, S)); dd, ii = cKDTree(P2).query(np.c_[gx.ravel(), gz.ravel()], k=6); w = 1 / (dd + .8) ** 4
    return Field(((V2[ii] * w).sum(1) / w.sum(1)).reshape(shape), X0, Z0), info
