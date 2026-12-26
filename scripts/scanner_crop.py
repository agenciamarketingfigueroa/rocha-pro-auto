"""Prepare only reviewed crops. Read jobs from stdin. Never contact a remote service."""
import base64
import hashlib
import io
import json
import sys
from pathlib import Path
from PIL import Image, ImageOps

jobs = json.load(sys.stdin)
out = []
for job in jobs:
    raw = Path(job["path"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != job["sha256"]:
        raise ValueError("A foto de origem mudou. Confira novamente a associação.")
    with Image.open(io.BytesIO(raw)) as source:
        photo = ImageOps.exif_transpose(source).convert("RGB")
    x, y, right, bottom = job["box"]
    if not (0 <= x < right <= 1 and 0 <= y < bottom <= 1):
        raise ValueError("Recorte inválido.")
    w, h = photo.size
    photo = photo.crop((round(x*w), round(y*h), round(right*w), round(bottom*h)))
    photo.thumbnail((640, 640), Image.Resampling.LANCZOS)
    if job.get("out"):
        photo.save(job["out"], "JPEG", quality=87, optimize=True)
    def sample(n):
        canvas = Image.new("RGB", (n, n), photo.getpixel((0, 0)))
        image = ImageOps.contain(photo, (n, n), Image.Resampling.BILINEAR)
        canvas.paste(image, ((n-image.width)//2, (n-image.height)//2))
        return base64.b64encode(canvas.convert("RGBA").tobytes()).decode("ascii")
    out.append([sample(job["size"]), sample(224) if job.get("neural") else None])
json.dump(out, sys.stdout)
