"""Generate responsive WebP derivatives for the storefront's bundled photography.

Usage: python3 scripts/optimize-images.py
Writes public/images/opt/<name>-<width>.webp and src/data/imageManifest.json, which
the <Picture> component reads to emit srcset and reserve each image's aspect ratio.
Seller-uploaded product images are served as-is.
"""
import glob, json, os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "public", "images")
OUT = os.path.join(SRC, "opt")
WIDTHS = [480, 960, 1600]
os.makedirs(OUT, exist_ok=True)
manifest = {}
for path in sorted(glob.glob(os.path.join(SRC, "*.jpg")) + glob.glob(os.path.join(SRC, "rotations", "*.jpg"))):
    rel = "/images/" + os.path.relpath(path, SRC).replace(os.sep, "/")
    stem = os.path.relpath(path, SRC).replace(os.sep, "-")[:-4]
    image = Image.open(path).convert("RGB")
    width, height = image.size
    widths = [w for w in WIDTHS if w < width] + [min(width, WIDTHS[-1])]
    widths = sorted(set(widths))
    for w in widths:
        target = os.path.join(OUT, f"{stem}-{w}.webp")
        if not os.path.exists(target):
            image.resize((w, round(height * w / width)), Image.LANCZOS).save(target, "WEBP", quality=74, method=6)
    manifest[rel] = {"w": width, "h": height, "stem": stem, "widths": widths}
with open(os.path.join(ROOT, "src", "data", "imageManifest.json"), "w") as handle:
    json.dump(manifest, handle, indent=1, sort_keys=True)
print(f"{len(manifest)} images optimised")
