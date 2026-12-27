import math
import os
from PIL import Image, ImageDraw

os.makedirs("public/icons", exist_ok=True)

def render_icon(size: int, filename: str) -> None:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (3, 6, 13, 255))

    # Subtle radial sapphire glow composited cleanly over dark-space background
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow, "RGBA")
    cx, cy = s // 2, s // 2
    max_r = int(s * 0.45)
    for r in range(max_r, 0, -max(2, s // 60)):
        t = 1.0 - r / max_r
        alpha = int(12 * (t ** 1.5))
        gd.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(24, 118, 210, alpha))
    img = Image.alpha_composite(img, glow)

    rings = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(rings, "RGBA")

    # Outer orbital ring
    ring_r = int(s * 0.34)
    ring_w = max(2, int(s * 0.028))
    draw.ellipse(
        (cx - ring_r, cy - ring_r, cx + ring_r, cy + ring_r),
        outline=(34, 211, 238, 195),
        width=ring_w,
    )

    # Vertical meridian ellipse
    mr_x = int(s * 0.145)
    draw.ellipse(
        (cx - mr_x, cy - ring_r, cx + mr_x, cy + ring_r),
        outline=(59, 130, 246, 165),
        width=max(2, int(s * 0.02)),
    )
    img = Image.alpha_composite(img, rings)

    # Tilted orbital ellipse drawn on separate layer and rotated
    orbit = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    od = ImageDraw.Draw(orbit, "RGBA")
    or_x = int(s * 0.39)
    or_y = int(s * 0.15)
    od.ellipse(
        (cx - or_x, cy - or_y, cx + or_x, cy + or_y),
        outline=(34, 211, 238, 235),
        width=max(2, int(s * 0.024)),
    )
    orbit = orbit.rotate(24, resample=Image.Resampling.BICUBIC)
    img = Image.alpha_composite(img, orbit)

    # Inner core reticle + satellite dot
    core = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    cd = ImageDraw.Draw(core, "RGBA")
    core_r = int(s * 0.095)
    cd.ellipse(
        (cx - core_r, cy - core_r, cx + core_r, cy + core_r),
        fill=(3, 6, 13, 255),
        outline=(34, 211, 238, 255),
        width=max(2, int(s * 0.028)),
    )
    dot_r = int(s * 0.036)
    cd.ellipse((cx - dot_r, cy - dot_r, cx + dot_r, cy + dot_r), fill=(34, 211, 238, 255))

    ang = math.radians(-24)
    sx = cx + int(or_x * 0.88 * math.cos(ang))
    sy = cy + int(or_x * 0.88 * math.sin(ang))
    sat_r = int(s * 0.044)
    cd.ellipse((sx - sat_r, sy - sat_r, sx + sat_r, sy + sat_r), fill=(165, 243, 252, 255))
    img = Image.alpha_composite(img, core)

    out = img.resize((size, size), Image.Resampling.LANCZOS).convert("RGB")
    out.save(filename, "PNG", optimize=True)
    print(f"Generated {filename} ({size}x{size})")

render_icon(192, "public/icons/icon-192.png")
render_icon(512, "public/icons/icon-512.png")
render_icon(180, "public/icons/apple-touch-icon.png")
