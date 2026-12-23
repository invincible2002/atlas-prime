import json
import math
import random
from PIL import Image, ImageDraw, ImageFilter

W, H = 2048, 1024
print("Loading GeoJSON...")
with open("/tmp/atlas_countries_50m.json", "r") as f:
    geo = json.load(f)

def lonlat_to_xy(lon, lat):
    x = (lon + 180.0) / 360.0 * W
    y = (90.0 - lat) / 180.0 * H
    return (x, y)

def smoothstep(edge0, edge1, x):
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)

def lerp(a, b, t):
    return a + (b - a) * t

def lerp_rgb(c1, c2, t):
    return (
        int(lerp(c1[0], c2[0], t)),
        int(lerp(c1[1], c2[1], t)),
        int(lerp(c1[2], c2[2], t)),
    )

# 1. Crisp land mask & country borders (including proper Antarctica handling)
mask = Image.new("L", (W, H), 0)
borders = Image.new("L", (W, H), 0)
draw_mask = ImageDraw.Draw(mask)
draw_borders = ImageDraw.Draw(borders)

def draw_ring(ring, fill_draw, border_draw, is_hole=False):
    if len(ring) < 3:
        return
    # Check if ring is Antarctica-like spanning full longitude near south pole
    lats = [p[1] for p in ring]
    has_wrap = any(abs(ring[i][0] - ring[i - 1][0]) > 180 for i in range(1, len(ring)))
    pts = [lonlat_to_xy(p[0], p[1]) for p in ring]

    if min(lats) < -78 and has_wrap and not is_hole:
        # Close Antarctica cleanly along bottom edge of equirectangular projection
        ordered = sorted(pts, key=lambda p: p[0])
        poly = [(0, H)] + ordered + [(W, H)]
        fill_draw.polygon(poly, fill=255)
        border_draw.line(ordered, fill=190, width=1)
        return

    if not has_wrap:
        fill_draw.polygon(pts, fill=0 if is_hole else 255)
        if not is_hole:
            border_draw.line(pts + [pts[0]], fill=185, width=1)
    elif not is_hole:
        # Draw both wrapped copies shifted cleanly for Russia/Fiji/Alaska
        shifted_pos = [lonlat_to_xy(p[0] + (360 if p[0] < 0 else 0), p[1]) for p in ring]
        shifted_neg = [lonlat_to_xy(p[0] - (360 if p[0] > 0 else 0), p[1]) for p in ring]
        fill_draw.polygon(shifted_pos, fill=255)
        fill_draw.polygon(shifted_neg, fill=255)
        border_draw.line(shifted_pos, fill=185, width=1)
        border_draw.line(shifted_neg, fill=185, width=1)

for feat in geo["features"]:
    geom = feat.get("geometry")
    if not geom:
        continue
    gtype = geom["type"]
    coords = geom["coordinates"]
    if gtype == "Polygon":
        draw_ring(coords[0], draw_mask, draw_borders, False)
        for hole in coords[1:]:
            draw_ring(hole, draw_mask, draw_borders, True)
    elif gtype == "MultiPolygon":
        for poly in coords:
            draw_ring(poly[0], draw_mask, draw_borders, False)
            for hole in poly[1:]:
                draw_ring(hole, draw_mask, draw_borders, True)

shelf_wide = mask.filter(ImageFilter.GaussianBlur(radius=16))
shelf_tight = mask.filter(ImageFilter.GaussianBlur(radius=3.5))
coast_edge = mask.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(radius=0.7))

def make_noise(nw, nh, seed=42):
    rng = random.Random(seed)
    img = Image.new("L", (nw, nh))
    px = img.load()
    for y in range(nh):
        for x in range(nw):
            px[x, y] = int(rng.random() * 255)
    return img.resize((W, H), Image.Resampling.BICUBIC)

def make_fbm(seed_base=10, weights=(0.48, 0.26, 0.16, 0.10)):
    layers = [
        make_noise(14, 7, seed_base + 1),
        make_noise(28, 14, seed_base + 2),
        make_noise(56, 28, seed_base + 3),
        make_noise(112, 56, seed_base + 4),
    ]
    out = Image.new("L", (W, H), 0)
    out_px = out.load()
    l_px = [l.load() for l in layers]
    for y in range(H):
        for x in range(W):
            val = sum(l_px[i][x, y] * weights[i] for i in range(4))
            out_px[x, y] = max(0, min(255, int(val)))
    return out

biome_noise = make_fbm(101)
detail_noise = make_fbm(202, (0.35, 0.30, 0.20, 0.15))

print("Rendering smooth seamless earth-day.png...")
day = Image.new("RGB", (W, H))
spec = Image.new("L", (W, H), 0)
bump = Image.new("L", (W, H), 0)

m_px = mask.load()
b_px = borders.load()
sw_px = shelf_wide.load()
st_px = shelf_tight.load()
ce_px = coast_edge.load()
bn_px = biome_noise.load()
dn_px = detail_noise.load()

d_px = day.load()
s_px = spec.load()
bu_px = bump.load()

# Cohesive scientific palette — zero hard horizontal steps!
OCEAN_DEEP = (3, 12, 29)
OCEAN_MID = (7, 29, 64)
OCEAN_SHELF = (14, 78, 128)
EQUATOR_FOREST = (18, 62, 62)
TEMPERATE = (24, 58, 76)
HIGHLAND_ARID = (54, 72, 82)
TUNDRA = (76, 108, 134)
POLAR_ICE = (158, 198, 232)

for y in range(H):
    lat = 90.0 - (y / H) * 180.0
    abs_lat = abs(lat)
    for x in range(W):
        is_land = m_px[x, y] > 127
        nv = bn_px[x, y] / 255.0
        dv = dn_px[x, y] / 255.0
        if not is_land:
            sw = sw_px[x, y] / 255.0
            st = st_px[x, y] / 255.0
            col = lerp_rgb(OCEAN_DEEP, OCEAN_MID, sw * 0.9 + nv * 0.18)
            col = lerp_rgb(col, OCEAN_SHELF, min(1.0, st * 0.92))
            # Subtle abyssal noise modulation
            r = max(0, min(255, int(col[0] + dv * 4)))
            g = max(0, min(255, int(col[1] + dv * 9)))
            b = max(0, min(255, int(col[2] + dv * 15)))
            d_px[x, y] = (r, g, b)
            s_px[x, y] = int(190 + st * 40)
            bu_px[x, y] = int(16 + sw * 14)
        else:
            # Smooth biome transitions using smoothstep + noise jitter (NO hard stripes)
            lat_jitter = abs_lat + (nv - 0.5) * 18.0
            col = EQUATOR_FOREST
            col = lerp_rgb(col, TEMPERATE, smoothstep(10.0, 38.0, lat_jitter))
            arid_weight = (
                smoothstep(12.0, 24.0, lat_jitter)
                * (1.0 - smoothstep(32.0, 46.0, lat_jitter))
                * smoothstep(0.38, 0.72, dv)
            )
            col = lerp_rgb(col, HIGHLAND_ARID, arid_weight * 0.85)
            col = lerp_rgb(col, TUNDRA, smoothstep(52.0, 68.0, lat_jitter))
            col = lerp_rgb(col, POLAR_ICE, smoothstep(64.0, 79.0, lat_jitter))

            # Subtle relief shading variation
            shade = 0.88 + dv * 0.24
            r = int(col[0] * shade)
            g = int(col[1] * shade)
            b = int(col[2] * shade)

            # Crisp political borders & luminous cyan coastlines
            br = b_px[x, y] / 255.0
            ce = ce_px[x, y] / 255.0
            if br > 0.12:
                r = int(lerp(r, 56, br * 0.45))
                g = int(lerp(g, 168, br * 0.45))
                b = int(lerp(b, 224, br * 0.45))
            if ce > 0.1:
                r = min(255, int(r + ce * 34))
                g = min(255, int(g + ce * 138))
                b = min(255, int(b + ce * 188))

            d_px[x, y] = (max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b)))
            s_px[x, y] = 18
            bu_px[x, y] = max(0, min(255, int(75 + nv * 95 + dv * 55)))

# Faint tactical graticule
draw_day = ImageDraw.Draw(day, "RGBA")
for lon in range(-180, 181, 30):
    gx = int((lon + 180) / 360 * W)
    draw_day.line([(gx, 0), (gx, H)], fill=(56, 189, 248, 18), width=1)
for lat in range(-60, 61, 30):
    gy = int((90 - lat) / 180 * H)
    draw_day.line([(0, gy), (W, gy)], fill=(56, 189, 248, 18), width=1)

day.save("public/textures/earth-day.png", optimize=True)
spec.save("public/textures/earth-spec.png", optimize=True)
bump.save("public/textures/earth-bump.png", optimize=True)
print("Updated earth-day.png, earth-spec.png, earth-bump.png!")
