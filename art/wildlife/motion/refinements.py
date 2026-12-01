# Specialized rigs for drawings that can pass in front of one another.
import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d


def swim_stroke(a, b, t):
    h, w = a.shape[:2]
    y, x = np.mgrid[:h, :w].astype("float32")

    def profile(im):
        mask = im[:, :, 3] > 115
        xx = np.flatnonzero(mask.any(axis=0))
        top = mask[:, xx].argmax(axis=0)
        btm = h - 1 - mask[::-1, xx].argmax(axis=0)
        u = np.linspace(0, 1, w)
        v = (xx - xx[0]) / (xx[-1] - xx[0])
        top = gaussian_filter1d(np.interp(u, v, top), 3)
        btm = gaussian_filter1d(np.interp(u, v, btm), 3)
        midpoint = (top + btm) / 2
        thickness = np.maximum(10, btm - top)
        trunk = np.clip((u - 0.24) / 0.16, 0, 1)
        return (
            xx[0],
            xx[-1],
            midpoint * (1 - trunk) + gaussian_filter1d(midpoint, 24) * trunk,
            thickness * (1 - trunk) + gaussian_filter1d(thickness, 32) * trunk,
        )

    p = profile(a)
    q = profile(b)
    m = [(1 - t) * u + t * v for u, v in zip(p, q)]
    u = np.clip((x[0] - m[0]) / (m[1] - m[0]), 0, 1) * (w - 1)
    xx = np.arange(w)
    src, r = (a, p) if t <= 0.5 else (b, q)
    # The fluke narrows as it pitches through an edge-on view. The mapping is
    # monotone within each body cross section, including the overlapped downstroke.
    mid = np.interp(u, xx, m[2])
    depth = np.interp(u, xx, m[3])
    tip = np.clip(1 - u / (w * 0.34), 0, 1)
    depth *= 1 - 0.37 * np.sin(t * np.pi) ** 2 * tip
    mx = r[0] + (x - m[0]) * (r[1] - r[0]) / (m[1] - m[0])
    my = np.interp(u, xx, r[2]) + (y - mid) * (np.interp(u, xx, r[3]) / depth)
    return cv2.remap(src, mx.astype("float32"), my.astype("float32"), cv2.INTER_LINEAR)


def hare_flight(b, i, j, t):
    from author import warp

    source = i if t < 0.50 else j
    u = t if source == i else 1 - t
    p = b.pts[source]
    other = b.pts[j if source == i else i]
    delta = other - p
    if source == 2:
        # Airborne back feet stay parallel. Fold the long leg at the hock and draw both
        # toes towards the belly, without trying to flip the long foot in the paint.
        delta = np.clip(delta, -21, 21)
        delta[22:26] = [[7, 7], [20, 5], [29, -10], [28, -11]]
    else:
        delta = np.clip(delta, -20, 20)
        delta[22:26] = [[-8, 2], [-16, 4], [-12, 0], [-13, -1]]
    return warp(b.img[source], p, p + delta * u * 0.84)


def bird_wing(b, t):
    from author import Pair, mask, over, pathmask

    if not hasattr(b, "bird_rig"):
        up, down = b.img[2:]
        body_up = "10,82 12,78 20,75 27,68 36,59 42,48 52,41 60,31 73,26 82,34 89,35 90,41 83,46 80,62 69,69 59,75 57,84 45,84 37,75 24,77 16,83 10,82"
        body_down = "1,67 4,57 20,57 31,44 41,32 51,36 59,31 68,25 78,28 85,37 89,44 81,54 76,60 70,69 64,74 55,75 52,79 46,77 45,72 41,67 31,62 26,61 16,61 10,68 1,67"
        wing_up = "58,47 54,54 42,55 37,61 24,65 8,45 6,33 4,24 10,14 19,11 24,9 33,19 40,25 41,25 43,22 45,23 51,24 55,30 57,35 53,38 54,45 58,47"
        wing_down = "58,46 61,46 58,58 54,63 50,73 43,85 33,89 22,91 12,86 15,71 16,65 22,60 28,56 35,54 38,50 44,48 50,45 53,44 58,46"
        bodies = [mask(im, pathmask(im.shape, s)) for im, s in [(up, body_up), (down, body_down)]]
        wings = [mask(im, pathmask(im.shape, s)) for im, s in [(up, wing_up), (down, wing_down)]]
        selection = [0, 1, 2, 3, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
        b.bird_rig = (Pair(*bodies, b.pts[2][selection], b.pts[3][selection]), wings)
    body, wings = b.bird_rig
    bg = body.at(t)
    k = int(t > 0.51)
    p = np.array([[56, 47], [56, 47]])[k]
    v = np.array([[-38, -28], [-30, 36]])[k]
    ang = np.arctan2(v[1], v[0])
    a0 = np.arctan2(-28.0, -38.0)
    a1 = np.arctan2(36.0, -30.0) - 2 * np.pi
    a = a0 + (a1 - a0) * t
    cs, sn = np.cos(ang), np.sin(ang)
    c, s = np.cos(a), np.sin(a)
    f = np.sin(t * np.pi)
    A = (
        np.array([[c, -s], [s, c]])
        @ np.diag([1 - 0.18 * f, 1 - 0.48 * f])
        @ np.array([[cs, sn], [-sn, cs]])
    )
    frame = cv2.warpAffine(
        wings[k],
        np.column_stack([A, p * 2 - A @ (p * 2)]),
        (bg.shape[1], bg.shape[0]),
        flags=cv2.INTER_LINEAR,
    )
    return over(bg, frame)


def tuck_snail(b, t):
    # t=0 fully tucked; t=1 peeking out. The foot and feelers physically pass
    # behind the opaque painted lip instead of morphing into shell texture.
    from author import grid, mask, over, pathmask

    tucked, peek = b.img[1], b.img[2]
    _h, _w = peek.shape[:2]
    if not hasattr(b, "snail_rig"):
        curve = "15,140 17,138 21,127 31,127 60,131 97,126 116,113 132,97 141,89 154,96 163,95 178,76 197,76 202,101 188,122 172,140 124,145 63,143 15,140"
        fm = pathmask(peek.shape, curve)
        foot = mask(peek, fm)
        shell = peek.copy()
        shell[fm > 120] = 0
        b.snail_rig = shell, foot
    shell, foot = b.snail_rig
    # The body recedes under the lip, then feelers fold toward the aperture.
    g = grid(peek.shape)
    xx = g[:, :, 0] / 2
    yy = g[:, :, 1] / 2
    scale = 0.74 + 0.26 * t
    px = 108 + (xx - 108 + 20 * (1 - t)) / scale
    py = 135 + (yy - 135 + 1.6 * (1 - t)) / (0.61 + 0.39 * t)
    f = cv2.remap(foot, (px * 2).astype("float32"), (py * 2).astype("float32"), cv2.INTER_LINEAR)
    # Reveal the original lower lip toward the inside as the foot retracts.
    boundary = np.interp(
        yy, [0, 80, 92, 98, 109, 117, 127, 144], [166, 164, 159, 153, 132, 122, 82, 21]
    )
    fade = np.clip((xx - boundary + 4) / 4, 0, 1)
    f = np.rint(f * fade[:, :, None]).astype("uint8")
    # Along the top of the shell the drawings are nearly identical. Keep the
    # original footprint stable throughout the short hidden interval.
    base = tucked.copy()
    if t > 0.5:
        al = np.clip((t - 0.5) * 2, 0, 1)
        stable = (shell[:, :, 3] > 245) & (base[:, :, 3] > 245)
        base[stable] = np.rint(base[stable] * (1 - al) + shell[stable] * al).astype("uint8")
    return over(base, f)
