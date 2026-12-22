"""
The keep's moor: one stretch of land from the keep to the far mountains, worn by water, and the pictures laid over it.
Needs numpy, scipy and Pillow:  py scripts/make-moor.py

Writes to public/hero/:
  moor-height.dat   heights on a GRID x GRID net, little-endian uint16, 0..65535 standing for LOW..LOW+RANGE
  moor-colour.jpg   snow and rock, with the light that never changes baked in: hollows shut in, hills shading hills
  moor-normal.jpg   the ground's normals, in world space
  moor-low.png      heights round the keep for the spindrift (hero-extra GROUND)
and stands the pines, cottages and lanterns of hero-places.json on it again.

The net and both pictures share one warp (WARP in hero.ts, keep the two alike): fine near the keep, coarse far off.
"""
import json, math, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "hero"
PLACES = ROOT / "src/components/world/stations/hero-places.json"
FLOOR, LOW, RANGE, GRID = -1.6, -6.0, 26.0, 257
X0, X1, Z0, Z1 = -68.0, 68.0, -72.0, 22.0
F32 = np.float32


def axis(c, s, a, b):
    """x = c + s sinh(k (t - t0)), t 0..1 across a..b."""
    lo = math.asinh((a - c) / s)
    k = math.asinh((b - c) / s) - lo
    return dict(c=c, s=s, k=k, t0=-lo / k)


AX, AZ = axis(1.0, 5.0, X0, X1), axis(3.0, 5.0, Z0, Z1)
at = lambda w, t: w["c"] + w["s"] * np.sinh(w["k"] * (t - w["t0"]))
to = lambda w, v: w["t0"] + np.arcsinh((v - w["c"]) / w["s"]) / w["k"]
smooth = lambda x: (lambda t: t * t * (3 - 2 * t))(np.clip(x, 0, 1))


def rnd(i, j, s):
    """Two values 0..1 for every whole-numbered cell."""
    h = (i.astype(np.int64) * 374761393 + j.astype(np.int64) * 668265263 + s * 974711) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    h ^= h >> 16
    return (h & 0xFFFF).astype(F32) / 65535, (h >> 16).astype(F32) / 65535


def noise(x, z, s):
    """Gradient noise, about -0.7..0.7."""
    i, j = np.floor(x), np.floor(z)
    fx, fz = (x - i).astype(F32), (z - j).astype(F32)
    u, v = fx**3 * (fx * (fx * 6 - 15) + 10), fz**3 * (fz * (fz * 6 - 15) + 10)

    def g(a, b):
        t = rnd(i + a, j + b, s)[0] * 2 * np.pi
        return np.cos(t) * (fx - a) + np.sin(t) * (fz - b)

    return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v


def fbm(x, z, octaves, s, gain=0.5):
    out, a = 0, 1.0
    for o in range(octaves):
        out = out + a * noise(x * 2**o + o * 17.3, z * 2**o - o * 9.1, s + o)
        a *= gain
    return out


def gullies(x, z, dx, dz, s):
    """Furrows running along (dx, dz)'s perpendicular, i.e. down the slope: value and its derivatives."""
    i, j = np.floor(x), np.floor(z)
    fx, fz = (x - i).astype(F32), (z - j).astype(F32)
    v = gx = gz = w = 0
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            r0, r1 = rnd(i + a, j + b, s)
            px, pz = fx - a - r0 * 0.7 - 0.15, fz - b - r1 * 0.7 - 0.15
            k = np.exp(-2.6 * (px * px + pz * pz))
            m = (px * dx + pz * dz) * 2 * np.pi
            sn = np.sin(m)
            v, w, gx, gz = v + np.cos(m) * k, w + k, gx - sn * dx * k, gz - sn * dz * k
    return v / w, gx / w, gz / w


# ---- the shape of the land
HILLS = [  # x, z, reach, height, sharpness
    (-15, -11, 8.5, 5.2, 1.7), (-27, -20, 11, 7.5, 1.5), (18, -15, 9, 4.8, 1.7), (31, -23, 11, 7.0, 1.6),
    (-24, -47, 17, 15.5, 1.35), (-3, -62, 13, 9.0, 1.5), (15, -58, 15, 14.0, 1.35), (42, -46, 17, 14.5, 1.4),
    (-54, -44, 18, 15.0, 1.4), (60, -60, 16, 13.0, 1.5), (3, -27, 8, 1.6, 2.0), (-9.5, 7.5, 5, 1.0, 2.0),
]
ROAD = np.array([(0, 1.35), (.25, 2.1), (1.1, 2.6), (2.2, 2.35), (3.1, 1.5), (3.7, .3), (4.2, -1.1), (4.8, -2.5), (5.6, -3.7), (6.8, -4.7), (8.0, -4.3)])


def away(x, z):
    """0 on the level ground round the keep and the hamlet, 1 out on the land."""
    d = np.minimum(np.hypot(x, z), np.hypot((x - 6.8) * 0.9, z + 5.3) + 1.5)
    return smooth((d - 4.5) / 9)


def base(x, z):
    wx, wz = x + 3.2 * fbm(x * .07, z * .07, 3, 11), z + 3.2 * fbm(x * .07 + 7, z * .07, 3, 21)
    h = np.full(x.shape, -2.5, F32)
    for cx, cz, r, top, p in HILLS:
        h = h + top * np.exp(-(((wx - cx) ** 2 + (wz - cz) ** 2) / r**2 + .004) ** (p / 2))
    k = away(x, z)
    # the higher the land, the more it breaks into crests
    crest = 1 - 2 * np.abs(noise(wx * .075, wz * .075, 27)) * 1.6 + .5 * (1 - 3.2 * np.abs(noise(wx * .16, wz * .16, 28)))
    h = h + k * np.clip((h + 2) / 9, 0, 1.3) * 2.6 * (crest - .8)
    h = h + k * (1.1 * fbm(x * .11, z * .11, 2, 31) + 0.5)
    near = FLOOR - 0.045 * np.maximum(0, np.hypot(x, z) - 2.4) + 0.22 * noise(x * .3, z * .3, 41) * smooth((np.hypot(x, z) - 2.2) / 3)
    return near * (1 - k) + h * k


def land(x, z, h, sx, sz):
    """Height, and how deep in a furrow (-1..1, for the snow that gathers there), from the broad shape and its slope."""
    k = away(x, z)
    amp, f, cut = k * smooth(np.hypot(sx, sz) / .5) * (.55 + .5 * smooth(h / 7)), .13, 0
    gx, gz = 0, 0
    for o in range(7):
        tx, tz = sx + gx, sz + gz
        q = np.hypot(tx, tz) + 1e-4
        n = np.minimum(1, q * 2.2) / q
        v, dx, dz = gullies(x * f, z * f, tz * n, -tx * n, 51 + o)
        # sharp along the ribs, round in the furrows, as water leaves it
        half = np.sqrt(np.clip((1 - v) / 2, 0, 1))
        v = 1 - 2 * half
        h = h + v * amp
        cut = cut + v * .6**o
        bend = amp * f * 2 * np.pi / np.maximum(2 * half, .5)
        gx, gz = gx + dx * bend, gz + dz * bend
        amp, f = amp * .5, f * 1.9
    # broken rock wherever it is steep
    steep = k * smooth(np.hypot(sx + gx * .5, sz + gz * .5) - .25)
    rough = sum(.52**o * (1 - 4 * np.abs(noise(x * 1.1 * 2.1**o + 5 * o, z * 1.1 * 2.1**o, 65 + o))) for o in range(4))
    h = h + steep * .13 * rough
    cut = cut - steep * .35 * rough
    # the snow's own crust on the level: drifts drawn out by the wind, frozen ripples, grain
    u, w = x * .92 + z * .39, z * .92 - x * .39
    crust = .10 * fbm(u * .35, w * .9, 3, 71) + .035 * fbm(u * 1.8, w * 4.2, 4, 75, .6)
    return (h + crust * (1 - .75 * k)).astype(F32), cut / 2.2


pool = ThreadPoolExecutor(10)


def over(fn, xs, zs, *more):
    """fn over the net xs by zs (and pictures of that size), in strips."""
    cuts = np.array_split(np.arange(len(zs)), 24)
    parts = list(pool.map(lambda c: fn(*np.meshgrid(xs.astype(F32), zs[c].astype(F32)), *(m[c] for m in more)), cuts))
    return [np.concatenate(p) for p in zip(*parts)] if isinstance(parts[0], tuple) else np.concatenate(parts)


def ground(xs, zs, xc, zc, back):
    """The land over xs by zs. Its broad shape is worked out on the coarse net xc by zc; back() finds places on that net."""
    b = over(base, xc, zc)
    sz, sx = np.gradient(b, zc, xc)
    j, i = np.meshgrid(*back(xs, zs), indexing="ij")
    fit = lambda a: ndimage.map_coordinates(a, (j, i), order=3, mode="nearest").astype(F32)
    return over(land, xs, zs, *pool.map(fit, (b, sx, sz)))


def main(size):
    t = time.time()
    tick = lambda what: print(f"{time.time() - t:5.1f}s {what}", flush=True)
    # ---- on an even net: what light and shade need
    n = 0.11
    ex, ez = np.arange(X0, X1, n), np.arange(Z0, Z1, n)
    cx, cz = np.arange(X0, X1 + .3, .3), np.arange(Z0, Z1 + .3, .3)
    E, _ = ground(ex, ez, cx, cz, lambda a, b: ((b - Z0) / .3, (a - X0) / .3))
    tick("land")
    blur = {s: ndimage.gaussian_filter(E, s / n, truncate=3) for s in (.25, .7, 2., 5.)}
    # how shut in: how far a point lies under the land round it, near and far
    shut = sum(w * np.clip((blur[s] - E) / (s * .55), -.6, 1.4) for s, w in ((.25, .3), (.7, .35), (2., .35), (5., .3)))
    # shade: how far the sun (World.tsx sunAt) stands behind higher land
    sun = np.array([-9, 6.1, 2.5]); sun = sun / np.hypot(sun[0], sun[2])
    lit = np.ones_like(E)
    step = 0.16
    d = step
    while d < 30:
        dx, dz = sun[0] * d / n, sun[2] * d / n
        far = ndimage.shift(E, (-dz, -dx), order=1, mode="nearest")
        # shade softens with distance from what casts it
        lit = np.minimum(lit, np.clip(.5 + (E + sun[1] * .62 * d - far) / (.06 + d * .11), 0, 1))
        step *= 1.13
        d += step
    lit = ndimage.gaussian_filter(lit, .6)
    tick("light")

    # ---- on the warped net: the pictures
    tt = (np.arange(size) + .5) / size
    wx, wz = at(AX, tt), at(AZ, tt)
    ct = np.linspace(0, 1, 513)
    H, cut = ground(wx, wz, at(AX, ct), at(AZ, ct), lambda a, b: (to(AZ, b) * 512, to(AX, a) * 512))
    gz, gx = np.gradient(H, wz, wx)
    even = lambda a: ndimage.map_coordinates(a, np.meshgrid((wz - Z0) / n, (wx - X0) / n, indexing="ij"), order=1, mode="nearest")
    S, L = even(shut), even(lit)
    X, Z = np.meshgrid(wx.astype(F32), wz.astype(F32))
    tick("detail")
    fine = ndimage.gaussian_filter(H, 3) - H  # small hollows, at whatever size the texels are there
    fine = np.clip(fine / (np.sqrt(np.gradient(wx))[None] * np.sqrt(np.gradient(wz))[:, None] * 1.2), -1, 1)
    # beyond what a texel holds, the slope is softened, or the far hills would sparkle
    up = 1 / np.sqrt(1 + gx * gx + gz * gz)
    # snow: lies on the gentle and in the furrows, scoured off the steep and the ribs
    ragged = over(lambda x, z: fbm(x * .8, z * .8, 6, 91, .66), wx, wz)
    grain = over(lambda x, z: noise(x * 23, z * 23, 98), wx, wz) * np.exp(-np.hypot(X, Z - 3) / 9)
    far = away(X, Z)
    snow = smooth((up - .74 + ragged * .20 - cut * .16 + S * .10) / .16)
    snow = 1 - (1 - snow) * (.25 + .75 * far)
    dust = .5 + .5 * np.clip(ragged * 1.2 + grain * .8, -1, 1)
    snowy = np.array([.50, .535, .60]) * (.86 + .20 * dust[..., None])
    rock = np.array([.105, .114, .136]) * (.75 + .6 * dust[..., None])
    C = rock + (snowy - rock) * snow[..., None]
    # the road trodden through the snow
    from scipy.interpolate import splev, splprep
    from scipy.spatial import cKDTree
    tck, _ = splprep(ROAD.T, s=0)
    run = np.stack(splev(np.linspace(0, 1, 500), tck), -1)
    ii, jj = np.where((wx > -2) & (wx < 10))[0], np.where((wz > -7) & (wz < 4.5))[0]
    sx, sz = X[np.ix_(jj, ii)], Z[np.ix_(jj, ii)]
    far_off = cKDTree(run).query(np.stack([sx, sz], -1))[0] + .09 * fbm(sx * 3, sz * 3, 3, 95)
    tread = np.exp(-((far_off / .19) ** 4)) * (.30 + .35 * (fbm(sx * 7, sz * 7, 3, 97) + .5))
    C[np.ix_(jj, ii)] *= 1 - tread[..., None] * np.array([1.0, .96, .90])
    # the light baked in: cooler and darker where shut in or shaded, paler on the ribs
    ao = np.clip(1 - .62 * S - .30 * fine, .30, 1.22)
    shade = .50 + .50 * L
    C *= (ao * shade)[..., None] ** np.array([1.0, .97, .90])
    enc = np.where(C <= .0031308, C * 12.92, 1.055 * np.clip(C, 0, 1) ** (1 / 2.4) - .055)
    enc += (np.random.default_rng(1).random(enc.shape[:2])[..., None] - .5) / 255
    save = lambda a, name, q: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)[::-1]).save(OUT / name, quality=q, optimize=True, subsampling=2)
    save(enc, "moor-colour.jpg", 80)
    N = np.stack([-gx, np.ones_like(H), -gz], -1)
    N /= np.linalg.norm(N, axis=-1, keepdims=True)
    save(N * .5 + .5, "moor-normal.jpg", 82)
    tick("pictures")

    # ---- the net itself, softened to what its cells can hold
    gt = np.linspace(0, 1, GRID)
    soft = ndimage.gaussian_filter(H, size / GRID * .42)
    M = ndimage.map_coordinates(soft, np.meshgrid(gt * size - .5, gt * size - .5, indexing="ij"), order=1, mode="nearest")
    assert M.min() > LOW and M.max() < LOW + RANGE, (M.min(), M.max())
    ((M - LOW) / RANGE * 65535 + .5).astype("<u2").tofile(OUT / "moor-height.dat")
    stand = lambda x, z: float(ndimage.map_coordinates(M, [[to(AZ, z) * (GRID - 1)], [to(AX, x) * (GRID - 1)]], order=1)[0])

    g = np.linspace(-28, 28, 128, endpoint=False) + 28 / 128
    low = np.array([[stand(x, min(z, Z1)) for x in g] for z in g])
    # read by the spindrift with v along +z: rows upside down, as three.js loads them
    Image.fromarray((np.clip((low - (FLOOR - 4)) / 12, 0, 1) * 255 + .5).astype(np.uint8)[::-1]).save(OUT / "moor-low.png", optimize=True)

    P = json.loads(PLACES.read_text())
    steep = lambda x, z: math.hypot(stand(x + .4, z) - stand(x - .4, z), stand(x, z + .4) - stand(x, z - .4)) / .8
    P["pines"] = [[x, round(stand(x, z) - .05 * s, 2), z, s, r] for x, _, z, s, r in P["pines"] if steep(x, z) < .8 and stand(x, z) < 2.2]
    P["houses"] = [[x, round(min(stand(x + a, z + b) for a in (-.4, 0, .4) for b in (-.3, 0, .3)) + .03, 3), z, r] for x, _, z, r in P["houses"]]
    P["posts"] = [[x, round(stand(x, z), 3), z, r] for x, _, z, r in P["posts"]]
    PLACES.write_text(json.dumps(P, separators=(",", ":")))
    tick(f"heights {M.min():.1f}..{M.max():.1f}, {len(P['pines'])} pines")
    for name, w in (("x", AX), ("z", AZ)):
        print(name, {k: round(v, 6) for k, v in w.items()})


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 2048)
