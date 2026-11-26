#!/usr/bin/env python3
"""Genera los iconos de «Mi carga»: rayo blanco sobre verde azulado (sin texto, con margen maskable)."""
from PIL import Image, ImageDraw, ImageFilter
import os

S = 2048
img = Image.new("RGB", (S, S))
px = img.load()
top, bot = (20, 184, 148), (6, 95, 120)
for y in range(S):
    t = y / (S - 1)
    c = tuple(round(top[i] + (bot[i] - top[i]) * t) for i in range(3))
    for x in range(S):
        px[x, y] = c
cx, cy = S / 2, S / 2
# Rayo dentro de la zona segura maskable (≈ 55 % central)
bolt = [(0.10, -0.50), (-0.30, 0.06), (-0.02, 0.06), (-0.12, 0.50), (0.30, -0.10), (0.02, -0.10), (0.20, -0.50)]
k = 1150
pts = [(cx + x * k, cy + y * k) for x, y in bolt]
layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(layer).polygon(pts, fill=(255, 255, 255, 255))
layer = layer.filter(ImageFilter.GaussianBlur(3))
shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
shadow.paste((0, 40, 50, 110), mask=layer.split()[3])
shadow = shadow.filter(ImageFilter.GaussianBlur(30)).transform((S, S), Image.AFFINE, (1, 0, 0, 0, 1, -20))
out = Image.alpha_composite(Image.alpha_composite(img.convert("RGBA"), shadow), layer).convert("RGB")
dest = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
for name, size in (("icon-512.png", 512), ("icon-192.png", 192), ("apple-touch-icon.png", 180)):
    out.resize((size, size), Image.LANCZOS).save(os.path.join(dest, name), optimize=True)
print("ok")
