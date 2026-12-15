#!/usr/bin/env python3
"""
OpenGame Tidebreaker-style chroma-key & edge-decontamination processor.
Converts flat-magenta (#FF00FF) generated sprites into crisp, trimmed transparent WebP sprites
with zero magenta halo, and compresses the 16:9 workbench backdrop to WebP.
"""
import os
from collections import deque
from PIL import Image

RAW_DIR = "/home/elkim/.t3/projects/water-wizard-simulator/assets/raw"
OUT_DIR = "/home/elkim/.t3/projects/water-wizard-simulator/assets/sprites"
os.makedirs(OUT_DIR, exist_ok=True)


def is_bg_pixel(r, g, b, bg_r, bg_g, bg_b, tol=68):
    # Check both similarity to sampled corner background AND magenta chroma signature
    dr = r - bg_r
    dg = g - bg_g
    db = b - bg_b
    dist = (dr * dr + dg * dg + db * db) ** 0.5
    if dist < tol:
        return True
    # Strong magenta dominance: high R and B, significantly lower G
    if r > 150 and b > 140 and (min(r, b) - g) > 58:
        return True
    return False


def key_sprite(in_path, out_path, max_dim=460):
    img = Image.open(in_path).convert("RGBA")
    w, h = img.size
    px = img.load()

    # Sample corner average for adaptive background color
    corners = [px[2, 2], px[w - 3, 2], px[2, h - 3], px[w - 3, h - 3]]
    bg_r = sum(c[0] for c in corners) / 4
    bg_g = sum(c[1] for c in corners) / 4
    bg_b = sum(c[2] for c in corners) / 4

    # Flood-fill from all 4 edges so interior object highlights are NEVER punched out!
    visited = bytearray(w * h)
    bg_mask = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx]:
                visited[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx]:
                visited[idx] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        r, g, b, a = px[x, y]
        if is_bg_pixel(r, g, b, bg_r, bg_g, bg_b, tol=78):
            bg_mask[y * w + x] = 1
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    nidx = ny * w + nx
                    if not visited[nidx]:
                        visited[nidx] = 1
                        q.append((nx, ny))

    # Apply alpha & magenta spill decontamination on edge pixels
    for y in range(h):
        for x in range(w):
            idx = y * w + x
            r, g, b, a = px[x, y]
            if bg_mask[idx]:
                px[x, y] = (0, 0, 0, 0)
            else:
                # Check if bordering a bg pixel for soft anti-aliased edge + de-fringe
                near_bg = 0
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h and bg_mask[ny * w + nx]:
                        near_bg += 1
                magenta_spill = min(r, b) - g
                if near_bg > 0 or magenta_spill > 24:
                    # Clamp R and B down toward G to kill any pink/magenta fringe!
                    if magenta_spill > 14:
                        cap = int(g + max(0, (magenta_spill - 14) * 0.25))
                        r = min(r, cap)
                        b = min(b, cap)
                    if near_bg >= 2 and magenta_spill > 30:
                        a = int(a * 0.35)
                    elif near_bg >= 1 and magenta_spill > 18:
                        a = int(a * 0.72)
                    px[x, y] = (r, g, b, a)

    # Trim transparent margins
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)

    # Resize cleanly keeping aspect ratio
    img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    img.save(out_path, "WEBP", quality=92, method=6)
    print(f"[KEYED] {os.path.basename(out_path)} -> {img.size[0]}x{img.size[1]} ({os.path.getsize(out_path)} B)")


def main():
    bg_in = os.path.join(RAW_DIR, "bench_bg.png")
    if os.path.exists(bg_in):
        bg = Image.open(bg_in).convert("RGB")
        bg.thumbnail((1920, 1080), Image.Resampling.LANCZOS)
        out_bg = os.path.join(OUT_DIR, "bench_bg.webp")
        bg.save(out_bg, "WEBP", quality=90, method=6)
        print(f"[BG]    bench_bg.webp -> {bg.size[0]}x{bg.size[1]} ({os.path.getsize(out_bg)} B)")

    for fname in sorted(os.listdir(RAW_DIR)):
        if not fname.endswith(".png") or fname == "bench_bg.png":
            continue
        stem = os.path.splitext(fname)[0]
        key_sprite(
            os.path.join(RAW_DIR, fname),
            os.path.join(OUT_DIR, f"{stem}.webp"),
            max_dim=480,
        )


if __name__ == "__main__":
    main()
