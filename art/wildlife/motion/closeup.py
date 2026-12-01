import json
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

root = Path(__file__).resolve().parents[1]
repo = Path(os.environ.get("DIGGER_WORKTREE", root.parents[1])) / "src/yard/assets"
# The study magnifies the passenger and the actual dorsal seat seen in the cove.
# Frame the shoreline behind the shell, keeping the visible saddle at its notebook baseline.
back = (
    Image.open(repo / "cove.webp")
    .crop((260, 46, 1240, 635))
    .resize((768, 512), Image.Resampling.LANCZOS)
)
back = ImageEnhance.Color(back).enhance(0.83).filter(ImageFilter.GaussianBlur(1.05)).convert("RGBA")
card = Image.new("RGBA", (768, 512))
card.alpha_composite(back)
k = json.loads((root / "key-poses.json").read_text())["humpback"]["keys"][0]
tail = Image.open(root / k["base"])
scale = 8.7
x, y = k["saddle"]
origin = (x * 2 - 0.45 * 768 * 2 / scale, y * 2 - 0.528 * 512 * 2 / scale)
crop = (origin[0], origin[1], origin[0] + 768 * 2 / scale, origin[1] + 512 * 2 / scale)
tail = tail.transform((768, 512), Image.Transform.EXTENT, crop, Image.Resampling.BICUBIC)
# Reintroduce the native painting's paper grain at the magnification of the
# page. Sample the cove sky, which shares the same watercolor paper.
paper = Image.open(repo / "cove.webp").crop((565, 10, 821, 180)).convert("L").resize((256, 170))
grain = np.asarray(paper, dtype=float) - np.asarray(
    paper.filter(ImageFilter.GaussianBlur(2)), dtype=float
)
texture = np.tile(grain, (4, 4))[:512, :768]
a = np.array(tail.filter(ImageFilter.UnsharpMask(radius=2, percent=90, threshold=3)))
a[:, :, :3] = np.clip(a[:, :, :3] + texture[:, :, None] * 0.82, 0, 255).astype("uint8")
card.alpha_composite(Image.fromarray(a))
card.convert("RGB").save(repo / "tail-closeup.webp", quality=89, method=6)
