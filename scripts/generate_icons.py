import math
import os
from PIL import Image, ImageDraw

os.makedirs("public/icons", exist_ok=True)

def render_icon(size: int, filename: str) -> None:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (3, 6, 13, 255))
    draw = ImageDraw.Draw(img, "RGBA")

    # Subtle radial background glow
    cx, cy = s // 2, s // 2
    max_r = int(s * 0.46)
    for r in range(max_r, 0, -max(1, s // 80)):
        t = 1 - r / max_r
        alpha = int(52 * (t ** 1.8))
        draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(18, 92, 168, alpha))

    # Outer orbital ring
    ring_r = int(s * 0.34)
    ring_w = max(2, int(s * 0.028))
    draw.ellipse(
        (cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r),
        outline=(34, 211, 238, 175),
        width=ring_w,
    )

    # Vertical meridian ellipse
    mr_x = int(s * 0.145)
    draw.ellipse(
        (cx - mr_x, cy - ring_r, cx + mr_x, cy + ring_r),
        outline=(45, 126, 255, 145),
        width=max(2, int(s * 0.02)),
    )

    # Tilted orbital ellipse drawn on separate layer and rotated
    orbit = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    od = ImageDraw.Draw(orbit, "RGBA")
    or_x = int(s * 0.39)
    or_y = int(s * 0.15)
    od.ellipse(
        (cx - or_x, cy - or_y, cx + or_x, cy + or_y),
        outline=(34, 211, 238, 225),
        width=max(2, int(s * 0.022)),
    )
    orbit = orbit.rotate(24, resample=Image.Resampling.BICUBIC)
    img.alpha_composite(orbit)

    # Inner core reticle
    core_r = int(s * 0.095)
    draw.ellipse(
        (cx - core_r, cy - core_r, cx + core_r, cy + core_r),
        fill=(3, 6, 13, 255),
        outline=(34, 211, 238, 255),
        width=max(2, int(s * 0.028)),
    )
    dot_r = int(s * 0.036)
    draw.ellipse((cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r), fill=(34, 211, 238, 255))

    # Satellite node dot along tilted orbit
    ang = math.radians(-24)
    sx = cx + int(or_x * 0.88 * math.cos(ang))
    sy = cy + int(or_x * 0.88 * math.sin(ang))
    sat_r = int(s * 0.044)
    draw.ellipse((sx - sat_r, sy - sat_r, sx + sat_r, sy + sat_r), fill=(103, 232, 249, 255))

    out = img.resize((size, size), Image.Resampling.LANCZOS)
    out.save(filename, "PNG", optimize=True)
    print(f"Generated {filename} ({size}x{size})")

render_icon(192, "public/icons/icon-192.png")
render_icon(512, "public/icons/icon-512.png")
render_icon(180, "public/icons/apple-touch-icon.png")
