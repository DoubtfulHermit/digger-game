"""Generate registered game atlases from the adjacent four painted poses per species.
Coordinates and the actual timing/plant curves are authored in logical (1x) pixels.
Run with system numpy/scipy/Pillow and OpenCV, with optional species args to rebake.
"""

import json
import math
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from landmarks import groups, pts
from PIL import Image
from refinements import bird_wing, hare_flight, swim_stroke, tuck_snail
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import distance_transform_edt

cv2.setNumThreads(1)
root = Path(__file__).resolve().parents[1]
repo = Path(os.environ.get("DIGGER_WORKTREE", root.parents[1]))
dest = repo / "src/yard/assets"
meta = json.loads((root / "key-poses.json").read_text())
saved = (
    json.loads((dest / "motion-frames.json").read_text())
    if (dest / "motion-frames.json").exists()
    else {}
)


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def rgba(path):
    a = np.array(Image.open(path).convert("RGBA"))
    a[:, :, :3] = np.rint(a[:, :, :3] * (a[:, :, 3:] / 255))
    return a


def output(a):
    a = a.copy()
    a[:, :, :3] = (
        np.minimum(255, a[:, :, :3].astype(float) * 255 / np.maximum(a[:, :, 3:], 1))
        .round()
        .astype("uint8")
    )
    return Image.fromarray(a)


def over(bg, fg):
    return np.minimum(255.0, fg + (1.0 - fg[:, :, 3:] / 255) * bg).round().astype("uint8")


def mask(a, m):
    return np.rint(a * (m[:, :, None] / 255)).astype("uint8")


def pathmask(shape, curves):
    # First vertex, followed by cubic controls and end points.
    p = pts(curves)
    out = [p[0]]
    assert (len(p) - 1) % 3 == 0, curves
    for k in range(1, len(p), 3):
        u = np.linspace(0, 1, 16)[:, None]
        a, b, c, d = p[k - 1 : k + 3]
        out.extend((1 - u) ** 3 * a + 3 * u * (1 - u) ** 2 * b + 3 * (1 - u) * u**2 * c + u**3 * d)
    m = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(
        m, [np.rint(np.array(out) * 2 * 16).astype("int32")], 255, lineType=cv2.LINE_AA, shift=4
    )
    return m


def grid(shape):
    h, w = shape[:2]
    y, x = np.mgrid[:h, :w].astype("float32")
    return np.dstack((x, y))


def mapping(shape, src, dst):
    h, w = shape[:2]
    if np.max(abs(src - dst)) < 0.001:
        return grid(shape)
    xx = np.arange(-2, w / 2 + 5, 3.0)
    yy = np.arange(-2, h / 2 + 5, 3.0)
    xy = np.stack(np.meshgrid(xx, yy), axis=-1)
    diff = (
        RBFInterpolator(dst, src - dst, smoothing=0.22)(xy.reshape(-1, 2))
        .reshape(xy.shape)
        .astype("float32")
    )
    g = grid(shape)
    lookup = (g * 0.5 + 2) / 3
    return g + cv2.remap(diff, lookup, None, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) * 2


def remap(a, m):
    return cv2.remap(a, m, None, cv2.INTER_LINEAR)


def warp(a, src, dst):
    return remap(a, mapping(a.shape, src, dst))


# Dense flow only resolves residual differences after anatomical registration. The active
# drawing keeps its own alpha edge and opaque color, including newly revealed limbs.
def gray(a):
    return cv2.cvtColor(
        (a[:, :, :3] + (1 - a[:, :, 3:] / 255) * [235, 231, 211]).astype("uint8"),
        cv2.COLOR_RGB2GRAY,
    )


class Pair:
    def __init__(self, a, b, pa, pb):
        self.a, self.b, self.pa, self.pb = a, b, pa, pb
        anchors = np.array(
            [
                [-32, -32],
                [a.shape[1] / 2 + 32, -32],
                [-32, a.shape[0] / 2 + 32],
                [a.shape[1] / 2 + 32, a.shape[0] / 2 + 32],
            ]
        )
        self.pa = np.concatenate([pa, anchors])
        self.pb = np.concatenate([pb, anchors])
        self.pm = (self.pa + self.pb) * 0.5
        ma = mapping(a.shape, self.pa, self.pm)
        mb = mapping(b.shape, self.pb, self.pm)
        aa = gray(remap(a, ma))
        bb = gray(remap(b, mb))
        dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        dis.setFinestScale(0)
        self.f = dis.calc(aa, bb, None)
        self.r = dis.calc(bb, aa, None)
        for v in [self.f, self.r]:
            v[:] = np.clip(v, -14, 14)
        self.ma, self.mb = ma, mb

    def at(self, t):
        if t <= 0:
            return self.a
        if t >= 1:
            return self.b
        target = self.pa * (1 - t) + self.pb * t

        def sample(a, points, flow, u):
            coords = mapping(a.shape, points, target)
            mid = mapping(a.shape, self.pm, target)
            v = cv2.remap(flow, mid, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            return remap(a, coords - v * u)

        if t < 0.41:
            return sample(self.a, self.pa, self.f, t)
        if t > 0.59:
            return sample(self.b, self.pb, self.r, 1 - t)
        a = sample(self.a, self.pa, self.f, t)
        b = sample(self.b, self.pb, self.r, 1 - t)
        # Only dissolve matched interior pigment. The silhouette is a single drawing.
        primary = a if t < 0.5 else b
        both = (
            (a[:, :, 3] > 235)
            & (b[:, :, 3] > 235)
            & (np.amax(abs(a[:, :, :3].astype("int16") - b[:, :, :3]), axis=2) < 74)
        )
        shade = (t - 0.41) / 0.18
        return np.where(
            both[:, :, None], np.rint(a * (1 - shade) + b * shade).astype("uint8"), primary
        )


# Drawn gait rigs. Each painted leg is skinned at its own hip, elbow/hock and paw.
# The intact torso overlaps proximal joints. Far legs render first.
legs = {
    "bear": {
        "body": "0,0 70,0 140,0 210,0 210,38 206,66 201,93 177,91 165,84 149,88 127,97 105,111 73,109 45,109 29,99 19,89 8,72 6,36 0,0",
        "legs": [
            (
                "54,72 63,64 77,72 81,91 81,103 72,116 74,127 85,128 87,137 82,142 70,143 61,143 52,141 51,128 49,113 48,101 44,83 47,76 54,72",
                65,
                89,
                68,
                124,
                69,
                137,
            ),
            (
                "128,69 143,59 151,70 149,86 148,99 141,118 144,127 155,127 159,139 152,141 143,143 132,143 123,140 119,125 115,115 114,101 115,85 119,76 128,69",
                138,
                81,
                135,
                118,
                140,
                137,
            ),
            (
                "20,84 24,72 39,59 48,56 58,57 67,68 64,85 64,102 52,115 43,129 50,131 53,138 49,142 37,143 25,143 16,139 13,125 22,111 21,96 19,93 18,88 20,84",
                42,
                74,
                35,
                111,
                33,
                138,
            ),
            (
                "88,87 91,69 100,53 111,48 120,46 128,54 126,71 126,89 122,107 112,128 121,128 125,136 122,142 110,143 98,143 90,140 87,129 88,119 86,109 84,103 86,96 88,87",
                109,
                65,
                108,
                105,
                106,
                138,
            ),
        ],
    },
    "fox": {
        "body": "0,0 57,0 114,0 170,0 170,41 170,86 161,120 144,112 135,83 129,83 121,101 113,103 105,103 85,101 79,94 68,98 55,102 51,125 30,131 12,136 3,126 0,121 0,90 0,40 0,0",
        "legs": [
            (
                "70,87 75,85 85,87 84,94 82,105 76,108 75,114 75,119 77,122 79,124 84,124 85,128 83,131 79,131 75,131 72,128 66,114 63,110 67,104 70,99 69,92 70,87",
                78,
                92,
                70,
                113,
                78,
                128,
            ),
            (
                "112,87 117,83 122,81 122,87 120,100 116,111 116,117 116,121 118,124 120,125 125,125 124,129 122,131 119,131 114,131 112,128 110,120 109,112 109,107 108,99 109,94 112,87",
                118,
                90,
                114,
                112,
                117,
                129,
            ),
            (
                "60,84 64,78 72,76 75,80 82,89 74,103 66,109 62,113 58,118 59,125 64,124 66,128 63,131 59,132 53,131 52,128 51,121 53,112 54,109 59,103 58,92 60,84",
                69,
                86,
                56,
                112,
                58,
                129,
            ),
            (
                "102,93 103,87 109,80 114,83 119,84 120,89 117,95 112,102 108,109 107,118 107,120 107,124 109,125 113,125 114,129 111,131 108,132 103,131 101,129 99,122 99,114 99,108 99,103 99,98 102,93",
                111,
                89,
                104,
                111,
                106,
                129,
            ),
        ],
    },
    "tortoise": {
        "body": "0,0 55,0 109,0 160,0 160,22 160,46 160,64 139,61 122,57 112,68 99,79 88,80 77,81 53,82 37,81 22,76 14,74 10,69 8,64 3,53 0,26 0,0",
        "legs": [
            (
                "42,67 47,64 54,65 58,70 58,76 56,82 56,86 59,86 63,89 62,92 56,95 44,95 39,92 36,86 38,77 38,73 38,70 40,68 42,67",
                49,
                72,
                48,
                84,
                51,
                92,
            ),
            (
                "110,60 117,57 122,59 126,66 129,74 128,84 128,87 133,89 132,92 130,94 124,95 114,94 108,92 105,87 108,77 108,69 107,64 108,62 110,60",
                119,
                65,
                117,
                82,
                120,
                92,
            ),
            (
                "18,65 25,63 33,64 36,70 38,76 31,84 32,89 36,89 36,94 33,97 26,98 17,97 11,95 9,88 13,78 15,73 16,71 17,69 18,65",
                27,
                72,
                23,
                84,
                23,
                95,
            ),
            (
                "85,69 87,64 93,57 99,59 107,60 108,66 105,76 104,83 101,86 102,89 107,89 108,94 104,97 99,98 87,97 82,95 80,91 81,84 82,79 82,74 83,72 85,69",
                97,
                65,
                92,
                82,
                93,
                95,
            ),
        ],
    },
}
# Gait endpoints: alternating leg swings while all other paws remain in world space.
swing = [(0.44, 0.77), (0.64, 0.99), (0.03, 0.34), (0.21, 0.56)]


class Gait:
    def __init__(self, id, a):
        cfg = legs[id]
        self.body = mask(a, pathmask(a.shape, cfg["body"]))
        self.a = a
        self.layers = []
        for curve, x, y, kx, ky, fx, fy in cfg["legs"]:
            m = pathmask(a.shape, curve)
            self.layers.append((mask(a, m), np.array([[x, y], [kx, ky], [fx, fy]]), m))

    def at(self, id, t, D):
        if t <= 0 or t >= 1:
            return self.a
        p = smooth(t)
        unit = {"bear": 1, "fox": 0.58, "tortoise": 0.30}[id]
        bob = unit * 1.65 * (np.cos(p * 4 * np.pi) - 1) * np.sin(np.pi * t)
        # Slight nose counter-nod, with the torso weight borne by the grounded pair.
        _h, w = self.a.shape[:2]
        g = grid(self.a.shape)
        gy = g.copy()
        gy[:, :, 1] -= bob * 2 * (0.68 + 0.46 * g[:, :, 0] / w)
        body = remap(self.body, gy)
        result = np.zeros_like(body)
        for i, (layer, v, _) in enumerate(self.layers):
            lo, hi = swing[i]
            f = np.clip((t - lo) / (hi - lo), 0, 1)
            dx = D * (smooth(f) - p)
            lift = -unit * (12 if i < 2 else 16) * np.sin(f * np.pi) ** 1.35
            hip, knee, foot = v
            z = np.clip((g[:, :, 1] / 2 - hip[1]) / (foot[1] - hip[1]), 0, 1)
            # Offset the knee sideways during the swing; leave the metacarpus/paw rigid.
            z = np.minimum(1, z * 1.20)
            z = smooth(z)
            knee_bend = (1.8 if i % 2 == 0 else -3.4) * unit * np.sin(z * np.pi) * np.sin(f * np.pi)
            mx = g.copy()
            mx[:, :, 0] -= 2 * (dx * z + knee_bend)
            mx[:, :, 1] -= 2 * (bob * (1 - z) + lift * z)
            # Flex the wrist/stifle as weight comes off each foot, then open it for
            # the next plant. The planted paw remains level for the whole support phase.
            roll = (0.36 * np.sin(2 * np.pi * f) + 0.21 * np.sin(np.pi * f)) * (
                0.58 if i % 2 == 0 else 1
            )
            if id == "tortoise":
                roll *= 0.6
            ankle = foot - np.array([4.3 * unit, 4.0 * unit])
            px = mx[:, :, 0] / 2 - ankle[0]
            py = mx[:, :, 1] / 2 - ankle[1]
            angle = roll * smooth((mx[:, :, 1] / 2 - knee[1]) / (foot[1] - knee[1]))
            cs, sn = np.cos(angle), np.sin(angle)
            mx[:, :, 0] = 2 * (ankle[0] + px * cs + py * sn)
            mx[:, :, 1] = 2 * (ankle[1] - px * sn + py * cs)
            result = over(result, remap(layer, mx))
            if i == 1:
                result = over(result, body)
        return result


# The humpback's broad near flipper crosses the belly, then turns edge-on and
# extends past the chin. Separating it avoids dragging throat pleats into the fin.
fin_curves = [
    "139,195 144,184 171,166 194,156 210,149 226,148 237,138 242,132 248,132 253,133 260,135 258,143 255,151 249,162 237,174 222,183 200,196 169,205 147,203 139,202 138,199 139,195",
    "236,119 239,114 246,112 252,114 260,115 264,124 276,126 293,131 307,122 319,118 335,112 349,99 357,103 364,107 361,121 350,132 331,152 303,165 275,168 252,171 230,158 229,141 228,131 230,124 236,119",
    "130,185 133,175 155,159 179,147 199,136 213,137 223,128 230,120 241,119 247,124 253,130 250,142 243,153 228,178 200,191 171,197 151,200 130,195 130,185",
    "172,178 175,168 193,149 207,133 220,119 229,121 239,111 245,100 253,95 261,97 277,98 278,115 270,130 260,150 242,170 219,178 204,186 178,190 172,181 172,180 172,179 172,178",
]
# Concealed ventral contour between the peduncle and chin.
belly_curves = [
    "0,0 123,0 246,0 370,0 370,55 368,91 357,108 335,151 292,181 242,191 206,197 166,194 129,187 85,180 48,148 27,124 12,109 4,103 0,97 0,65 0,30 0,0",
    "0,0 124,0 247,0 370,0 370,18 365,32 350,44 336,101 310,141 265,168 238,187 200,198 160,198 101,194 73,174 48,137 31,119 10,98 0,90 0,60 0,30 0,0",
    "0,0 123,0 246,0 370,0 370,39 364,72 353,91 327,140 285,167 229,180 185,191 147,183 118,167 82,148 57,109 39,79 15,59 3,43 0,38 0,25 0,12 0,0",
    "0,0 123,0 246,0 370,0 370,12 365,32 360,45 346,86 311,122 272,141 235,159 205,163 170,156 138,150 108,136 79,158 64,172 44,184 35,184 19,181 6,159 0,150 0,100 0,40 0,0",
]
fin_pivots = np.array([[248, 142], [246, 127], [238, 135], [258, 111.0]])
fin_tips = np.array([[144, 197], [354, 111], [138, 189], [178, 178.0]])


def separate(a, idx):
    fm = pathmask(a.shape, fin_curves[idx])
    fin = mask(a, fm)
    bm = pathmask(a.shape, belly_curves[idx])
    al = a[:, :, 3]
    # Preserve all original contours outside the fin. Repaint only the occluded belly.
    wipe = cv2.dilate(fm, np.ones((7, 7), np.uint8))
    erase = (wipe > 0) & (al > 0)
    body = a.copy()
    body[erase] = 0
    inside = (bm > 0) & (wipe > 0)
    src = output(a)
    rgb = np.asarray(src)[:, :, :3].copy()
    # Extend neighboring pigments into the newly exposed area. An edge-aware fill
    # continues the blue-gray flank into the shoulder as the near flipper rises.
    fill = (wipe > 0) | (al < 150)
    donor = distance_transform_edt(fill, return_indices=True, return_distances=False)
    pigment = cv2.GaussianBlur(rgb[tuple(donor)], (0, 0), 5)
    body[inside, :3] = np.rint(pigment[inside] * (bm[inside, None] / 255))
    body[inside, 3] = bm[inside]
    xs = np.arange(a.shape[1])[None, :] / 2
    body[(xs > 118) & (bm < 10)] = 0
    return body, fin


def transformed_fin(img, pivot, target, angle, length, thick):
    c, s = np.cos(angle), np.sin(angle)
    v = fin_tips[target[2]] - pivot
    ang = np.arctan2(v[1], v[0])
    cs, sn = np.cos(ang), np.sin(ang)
    A = np.array([[c, -s], [s, c]]) @ np.diag([length, thick]) @ np.array([[cs, sn], [-sn, cs]])
    xy = np.array(target[:2])
    trans = xy * 2 - A @ (pivot * 2)
    return cv2.warpAffine(
        img, np.column_stack([A, trans]), (img.shape[1], img.shape[0]), flags=cv2.INTER_LINEAR
    )


class Whale:
    def __init__(self, assets, marks):
        self.assets = assets
        self.marks = marks
        self.bodies, self.fins = zip(*(separate(a, i) for i, a in enumerate(assets)))
        self.cache = {}
        # One painting reveals the flank hidden in the other. Continue the painted
        # pleats across the disocclusion with precisely that registered donor area.
        for i, j in [(0, 1), (1, 0)]:
            pins = [
                0,
                5,
                7,
                10,
                14,
                16,
                17,
                18,
                19,
                20,
                21,
                22,
                23,
                24,
                25,
                26,
                27,
                28,
                29,
                30,
                31,
                32,
                33,
                34,
                35,
            ]
            coord = mapping(assets[i].shape, marks[j][pins], marks[i][pins])
            donor = remap(assets[j], coord)
            donor_fin = remap(pathmask(assets[j].shape, fin_curves[j]), coord)
            hole = cv2.dilate(pathmask(assets[i].shape, fin_curves[i]), np.ones((7, 7), np.uint8))
            valid = (donor[:, :, 3] > 244) & (donor_fin < 10) & (self.bodies[i][:, :, 3] > 235)
            opacity = cv2.GaussianBlur((valid * 255).astype("uint8"), (0, 0), 2) / 255 * hole / 255
            tone = self.bodies[i]
            tone[:, :, :3] = np.rint(
                tone[:, :, :3] * (1 - opacity[:, :, None]) + donor[:, :, :3] * opacity[:, :, None]
            ).astype("uint8")

    def at(self, i, j, t):
        if i == j or t <= 0:
            return self.assets[i]
        if t >= 1:
            return self.assets[j]
        key = i, j
        if j == 3:
            return swim_stroke(self.assets[i], self.assets[j], t)
        if key not in self.cache:
            self.cache[key] = Pair(self.bodies[i], self.bodies[j], self.marks[i], self.marks[j])
        body = self.cache[key].at(t)
        v1 = fin_tips[i] - fin_pivots[i]
        v2 = fin_tips[j] - fin_pivots[j]
        a1 = np.arctan2(v1[1], v1[0])
        a2 = np.arctan2(v2[1], v2[0])
        angle = a1 + (a2 - a1) * t
        pivot = fin_pivots[i] * (1 - t) + fin_pivots[j] * t
        facing = np.sin(t * np.pi)
        strength = abs(a2 - a1) / np.pi
        length = ((1 - t) * np.linalg.norm(v1) + t * np.linalg.norm(v2)) * (
            1 - 0.64 * facing * strength
        )
        if j == 1:
            clearance = (200 - pivot[1] - 11 * abs(np.cos(angle))) / max(0.001, np.sin(angle))
            length = min(length, clearance)
        idx = i if t < 0.53 else j
        fin = transformed_fin(
            self.fins[idx],
            fin_pivots[idx],
            (*pivot, idx),
            angle,
            length / np.linalg.norm(fin_tips[idx] - fin_pivots[idx]),
            1 - 0.12 * strength * facing,
        )
        return over(body, fin)


# Articulated resting poses. Shoulder/ribcage expansion, rotating ears, independent
# feelers and a watchful head turn have pinned foot contacts throughout.
idle_motion = {
    "bear": [
        (4, 0, -3.3),
        (3, 0, -2.1),
        (5, 0.1, -2),
        (6, 0.8, -1.7),
        (7, 1, -1.3),
        (8, 1, -1.9),
        (9, 2.1, -2.9),
        (10, 2, -2.9),
        (11, 0.3, -1),
        (12, 0, -0.8),
    ],
    "fox": [
        (0, 1.8, -7.2),
        (1, 1, -5.7),
        (2, 0.4, -3.9),
        (3, 0, -1.9),
        (6, 0, -1.4),
        (7, 0, -1.6),
        (8, 0.7, -2.4),
        (9, -0.6, -3.5),
        (10, 2.4, -3.1),
        (11, 1.3, -2),
        (12, 2.2, -2.5),
        (13, 1.6, -2),
        (14, 1.1, -1.4),
        (26, 1, -4.8),
        (27, 0.6, -2.8),
    ],
    "tortoise": [
        (3, 0, -0.8),
        (9, 0, -0.6),
        (11, 2, -0.8),
        (12, 3.8, -1.8),
        (13, 4.2, -2),
        (14, 4.8, -2.4),
        (15, 4.8, -2.4),
        (16, 3.3, -1.6),
        (17, 1.7, -0.7),
    ],
    "hare": [
        (0, -9, 4),
        (1, -4, 2),
        (2, -1, 0.3),
        (3, 4, -1.6),
        (4, 2, -1.4),
        (5, 0.5, -1),
        (6, 0.7, -1.2),
        (7, 1.8, -1.8),
        (8, 1.2, -1.1),
        (9, 0.5, -1),
        (10, 0, -0.7),
        (14, 0, 0),
        (15, -0.4, -1.4),
        (16, -0.6, -1.2),
    ],
    "robin": [
        (0, 1.5, -2.4),
        (1, 1, -2.4),
        (2, 0.5, -2),
        (3, 0, -1.5),
        (4, 0, -0.7),
        (10, -2.6, -4.2),
        (11, -1.8, -1.5),
        (14, 0.8, -0.6),
        (15, 1, -1),
        (16, 1.6, -2),
        (17, 1.8, -2.6),
        (18, 1.8, -2.6),
    ],
    "snail": [
        (19, 1, -1),
        (20, 1, -1.5),
        (21, 1, -1.5),
        (22, 0.6, -2),
        (23, -3.2, -2.6),
        (24, -6.8, -2.8),
        (25, 0.8, -1),
        (26, 3.2, 0.7),
        (27, 5, 3.2),
    ],
    "humpback": [
        (0, 0.3, -3.8),
        (1, 0.1, -3.4),
        (2, 0, -2.9),
        (3, 0, -2),
        (4, 0, -3),
        (5, 0.2, -3.7),
        (6, 0.3, -3),
        (7, 0.5, -3.3),
        (8, 0.2, -2.4),
        (9, 0.2, -1.4),
        (10, 0, -1),
        (22, 0, -3.7),
        (21, 0, -3.9),
        (20, -0.3, -3.3),
        (19, -0.3, -2.2),
        (23, 0.5, -3.3),
        (24, 1, -2.8),
        (25, 1, -2),
        (26, 1, -1.4),
        (34, 0.6, -2.4),
        (35, 0.8, -1),
    ],
}


class Bake:
    def __init__(self, id):
        self.id = id
        self.keys = meta[id]["keys"]
        self.w, self.h = meta[id]["gameSize"]
        self.img = [rgba(root / k.get("base", k["file"])) for k in self.keys]
        self.pts = [p.copy() for p in groups[id]]
        # The independent painted poses have slightly different foot placements. Pin
        # all supporting toes to the resting drawing while the head and tail respond.
        for k in range(1, 4):
            pins = (
                [19, 21, 23] + ([] if k == 1 else [25])
                if id == "fox"
                else list(range(16, 24))
                if id == "bear" and k == 3
                else [20, 21, 23, 24, 27, 28, 30]
                if id == "tortoise" and k == 1
                else [19, 20]
                if id == "robin" and k == 1
                else []
            )
            if pins:
                src = self.pts[k]
                target = src.copy()
                target[pins] = self.pts[0][pins]
                if id == "fox":
                    for foot in pins:
                        target[foot - 1] += (target[foot] - src[foot]) * 0.56
                self.img[k] = warp(self.img[k], src, target)
                self.pts[k] = target
        self.arr = []
        self.anchors = []
        self.clips = {}
        self.pairs = {}
        self.cache = {}
        if id in legs:
            self.rig = Gait(id, self.img[0])
        if id == "humpback":
            self.whale = Whale(self.img, self.pts)
            self.snail = Image.open(root / meta["snail"]["keys"][0]["file"]).convert("RGBA")
            self.snail = self.snail.crop(
                self.snail.getchannel("A").point(lambda a: 255 if a > 44 else 0).getbbox()
            )
            self.snail = self.snail.resize(
                (35, round(self.snail.height * 35 / self.snail.width)), Image.Resampling.LANCZOS
            )

    def store(self, code, render, seat=None, blow=None):
        if code not in self.cache:
            a = output(render())
            if self.id == "humpback":
                if seat is None:
                    seat = np.array(self.keys[0]["saddle"])
                    blow = np.array(self.keys[0]["spout"])
                rider = self.snail
                x = round(seat[0] * 2 - rider.width * 0.435)
                y = round(seat[1] * 2 - rider.height + 3)
                a.alpha_composite(rider, (x, y))
                self.anchors.append(
                    [
                        round(v, 5)
                        for v in [
                            (x + 0.42 * rider.width) / (2 * self.w),
                            (y + 0.44 * rider.height) / (2 * self.h),
                            blow[0] / self.w,
                            blow[1] / self.h,
                        ]
                    ]
                )
            a = a.resize((self.w, self.h), Image.Resampling.LANCZOS)
            self.cache[code] = len(self.arr)
            self.arr.append(a)
        return self.cache[code]

    def pose(self, i):
        k = self.keys[i]
        return self.store(("pose", i), lambda: self.img[i], k.get("saddle"), k.get("spout"))

    def between(self, i, j, t):
        if t <= 0:
            return self.pose(i)
        if t >= 1:
            return self.pose(j)
        if i > j:
            return self.between(j, i, 1 - t)
        t = round(float(t), 4)
        key = (i, j)
        if self.id == "humpback":
            a, b = self.keys[i], self.keys[j]
            seat = np.array(a["saddle"]) * (1 - t) + np.array(b["saddle"]) * t
            blow = np.array(a["spout"]) * (1 - t) + np.array(b["spout"]) * t

            # Lock the saddle to the actual painted dorsal contour under its contact point.
            def render():
                im = self.whale.at(i, j, t)
                for name, p in [("saddle", seat), ("spout", blow)]:
                    offset = 0
                    for k, weight in [(i, 1 - t), (j, t)]:
                        x, y = self.keys[k][name]
                        edge = np.flatnonzero(self.img[k][:, round(x * 2), 3] > 140)[0] / 2
                        offset += (y - edge) * weight
                    edge = np.flatnonzero(im[:, round(p[0] * 2), 3] > 140)
                    if len(edge):
                        p[1] = edge[0] / 2 + offset
                return im

            return self.store(("m", i, j, t), render, seat, blow)
        if self.id == "hare" and 2 in key:
            return self.store(("m", i, j, t), lambda: hare_flight(self, i, j, t))
        if self.id == "robin" and key == (2, 3):
            return self.store(("m", i, j, t), lambda: bird_wing(self, t))
        if self.id == "snail" and key == (1, 2):
            return self.store(("m", i, j, t), lambda: tuck_snail(self, t))
        if key not in self.pairs:
            self.pairs[key] = Pair(self.img[i], self.img[j], self.pts[i], self.pts[j])
        return self.store(("m", i, j, t), lambda: self.pairs[key].at(t))

    def rest(self, t):
        if t == 0:
            return self.pose(0)
        p = self.pts[0].copy()
        ds = np.zeros_like(p)
        for n, x, y in idle_motion[self.id]:
            ds[n] = (x, y)
        dest = p + ds * t
        seat = blow = None
        if self.id == "humpback":
            sel = np.array([self.keys[0]["saddle"], self.keys[0]["spout"]])
            delta = RBFInterpolator(p, ds, smoothing=0.22)(sel) * t
            seat, blow = sel + delta
        return self.store(("rest", round(t, 4)), lambda: warp(self.img[0], p, dest), seat, blow)

    def gait(self, t, D):
        if t == 0 or t == 1:
            return self.pose(0)
        return self.store(("gait", round(t, 4)), lambda: self.rig.at(self.id, t, D))

    def clip(self, name, ms, seq, still=None, travel=None):
        self.clips[name] = {
            "ms": ms,
            "frames": seq,
            "still": seq[len(seq) // 2] if still is None else still,
        }
        if travel:
            self.clips[name]["travel"] = travel

    def seq(self, entries):
        # Each transition begins after the previous held drawing.
        frames = []
        i = entries[0]
        frames.append(self.pose(i))
        for j, n in entries[1:]:
            if i == j:
                frames.extend([self.pose(i)] * n)
            else:
                frames.extend(self.between(i, j, smooth(k / n)) for k in range(1, n + 1))
            i = j
        return frames

    def bake(self):
        id = self.id
        idle = (
            [self.rest(0)] * 5
            + [self.rest(smooth(i / 8)) for i in range(1, 9)]
            + [self.rest(1)] * 2
            + [self.rest(smooth(i / 8)) for i in range(7, -1, -1)]
            + [self.rest(0)] * 3
        )
        self.clip(
            "idle",
            {
                "bear": 3400,
                "fox": 2700,
                "hare": 2900,
                "tortoise": 3600,
                "robin": 2450,
                "snail": 3300,
                "humpback": 3050,
            }[id],
            idle,
            0,
        )
        if id == "bear":
            sniff = self.seq([0, (3, 8), (3, 2)]) + [
                self.between(0, 3, t)
                for t in [0.94, 0.87, 0.90, 0.98, 1, 1, 0.97, 0.85, 0.67, 0.44, 0.19, 0.04, 0]
            ]
            self.clip("greet", 1900, sniff, self.pose(3))
            seq = [self.gait(i / 22, 40) for i in range(23)]
            d = [round(40 / self.w * 100 * smooth(i / 22), 3) for i in range(23)]
            self.clip("walk", 1540, seq, seq[7], d)
        if id in ("fox", "tortoise"):
            D = 18 if id == "fox" else 14
            n = 14 if id == "fox" else 17
            walk = [self.gait(i / n, D) for i in range(n + 1)]
            if id == "fox":
                response = self.seq([0, (1, 4), (1, 2), (2, 7), (2, 2), (3, 5), (0, 5)])
            else:
                response = self.seq([0, (1, 7), (1, 4), (0, 7)])
            d = [round(D / self.w * 100 * smooth(i / n), 3) for i in range(n + 1)] + [
                round(D / self.w * 100, 3)
            ] * (len(response) - 1)
            self.clip(
                "greet",
                2450 if id == "fox" else 2650,
                walk + response[1:],
                self.pose(2 if id == "fox" else 1),
                d,
            )
        if id == "hare":
            seq = self.seq([0, (1, 5), (1, 1), (2, 4), (2, 2), (3, 4), (3, 1), (0, 7)])
            n = len(seq)
            # Rear feet extend through propulsion, the front paws touch down before recovering.
            progress = [np.clip((i - 6) / 10, 0, 1) for i in range(n)]
            d = [round(41 * t, 3) for t in progress]
            lift = [round(31 * np.sin(t * np.pi), 3) for t in progress]
            self.clip("greet", 1060, seq, self.pose(1), d)
            self.clips["greet"]["lift"] = lift
        if id == "robin":
            self.clip("idle", 3300, idle + self.seq([0, (1, 5), (1, 1), (0, 6)]), self.pose(0))
            self.clip("greet", 365, self.seq([2, (3, 4), (3, 1), (2, 5)])[:-1], self.pose(1))
        if id == "snail":
            self.clip(
                "greet",
                1960,
                self.seq([0, (2, 3), (1, 5), (1, 5), (2, 6), (2, 2), (3, 8), (3, 2), (0, 6)]),
                self.pose(2),
            )
        if id == "humpback":
            self.clip("greet", 1930, self.seq([0, (1, 12), (1, 4), (0, 13)]), self.pose(1))
            self.clip(
                "swim",
                1650,
                self.seq([0, (2, 7), (2, 2), (0, 7), (3, 9), (3, 1), (0, 8)])[:-1],
                self.pose(2),
            )
        cols = min(8, math.ceil(math.sqrt(len(self.arr) * self.h / self.w)) + 1)
        rows = math.ceil(len(self.arr) / cols)
        atlas = Image.new("RGBA", (cols * self.w, rows * self.h))
        for i, im in enumerate(self.arr):
            atlas.paste(im, (i % cols * self.w, i // cols * self.h))
        atlas.save(
            dest / (id + "-motion.webp"),
            quality=83 if id == "humpback" else 82,
            method=6,
            alpha_quality=94,
        )
        result = {
            "width": self.w,
            "height": self.h,
            "columns": cols,
            "rows": rows,
            "clips": self.clips,
        }
        if self.anchors:
            result["anchors"] = self.anchors
        saved[id] = result
        print(
            id, len(self.arr), atlas.size, (dest / (id + "-motion.webp")).stat().st_size, flush=True
        )


if __name__ == "__main__":
    for id in sys.argv[1:] or meta.keys():
        Bake(id).bake()
    import re

    manifest = json.dumps(saved, indent=2)
    manifest = re.sub(
        r"\[([\s.0-9,-]+)\]",
        lambda m: "[" + ", ".join(s.strip() for s in m.group(1).split(",")) + "]",
        manifest,
    )
    (dest / "motion-frames.json").write_text(manifest + "\n")
