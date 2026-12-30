#!/usr/bin/env python3
"""Generate the wood veneer textures used by the chessboard squares.

The board uses one continuous sheet of wood for each square colour: every
square shows its own 1/8 slice of the 1024 px texture. This script builds two
seamless horizontal-grain veneers (light honey oak and dark red-brown
mahogany) with layered periodic value noise.

Requires numpy and Pillow:  pip install numpy pillow
Run:  python3 scripts/make-board-textures.py
Out:  src/assets/board/wood-light.png, src/assets/board/wood-dark.png
"""
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 1024
OUT = Path(__file__).resolve().parent.parent / "src" / "assets" / "board"


def periodic_noise(cells_x: int, cells_y: int, seed: int) -> np.ndarray:
    """Smooth value noise on a SIZE x SIZE periodic grid with the given cells."""
    rng = np.random.default_rng(seed)
    grid = rng.random((cells_y, cells_x), dtype=np.float32)
    ys = np.arange(SIZE, dtype=np.float32) * (cells_y / SIZE)
    xs = np.arange(SIZE, dtype=np.float32) * (cells_x / SIZE)
    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    fy = ys - y0
    fx = xs - x0
    fy = fy * fy * (3.0 - 2.0 * fy)
    fx = fx * fx * (3.0 - 2.0 * fx)
    y1 = (y0 + 1) % cells_y
    x1 = (x0 + 1) % cells_x
    y0 %= cells_y
    x0 %= cells_x
    rows = []
    for r in range(SIZE):
        a = grid[y0[r], x0] * (1.0 - fx) + grid[y0[r], x1] * fx
        b = grid[y1[r], x0] * (1.0 - fx) + grid[y1[r], x1] * fx
        rows.append(a * (1.0 - fy[r]) + b * fy[r])
    return np.stack(rows)


def sample_wrap(field: np.ndarray, xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
    """Bilinear sample of a periodic field at arbitrary coordinates."""
    h, w = field.shape
    x0 = np.floor(xs).astype(np.int32)
    y0 = np.floor(ys).astype(np.int32)
    fx = (xs - x0).astype(np.float32)
    fy = (ys - y0).astype(np.float32)
    fx = fx * fx * (3.0 - 2.0 * fx)
    fy = fy * fy * (3.0 - 2.0 * fy)
    x1 = (x0 + 1) % w
    y1 = (y0 + 1) % h
    x0 %= w
    y0 %= h
    top = field[y0, x0] * (1.0 - fx) + field[y0, x1] * fx
    bottom = field[y1, x0] * (1.0 - fx) + field[y1, x1] * fx
    return top * (1.0 - fy) + bottom * fy


def wood(base_rgb: tuple[int, int, int], seed: int, contrast: float) -> np.ndarray:
    yy, xx = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32)
    seed_base = seed * 100
    # Slow warps bend the straight grain lines into organic waves.
    slow = sample_wrap(periodic_noise(3, 2, seed_base + 1), xx, yy)
    mid = sample_wrap(periodic_noise(9, 7, seed_base + 2), xx, yy)
    warped_y = yy + (slow - 0.5) * 18.0 + (mid - 0.5) * 5.5
    warped_x = xx + (mid - 0.5) * 10.0

    # Grain sheets: stretched horizontally (few cells in x, many in y).
    coarse = sample_wrap(periodic_noise(3, 30, seed_base + 3), warped_x, warped_y)
    medium = sample_wrap(periodic_noise(5, 82, seed_base + 4), warped_x, warped_y)
    fine = sample_wrap(periodic_noise(9, 210, seed_base + 5), warped_x, warped_y)
    pores = sample_wrap(periodic_noise(14, 480, seed_base + 6), warped_x, warped_y)

    tone = 0.18 * coarse + 0.26 * medium + 0.32 * fine + 0.24 * pores
    tone = (tone - tone.mean()) / (tone.std() + 1e-6)  # centre and scale
    brightness = 1.0 + np.clip(tone, -2.6, 2.6) * contrast

    # Wood darkens slightly warmer in the grain valleys.
    base = np.array(base_rgb, dtype=np.float32) / 255.0
    rgb = base[None, None, :] * brightness[..., None]
    # A small warm shift keeps the streaks from looking grey.
    warm = (brightness - 1.0)[..., None] * np.array([0.06, 0.015, -0.03], dtype=np.float32)
    rgb = np.clip(rgb + warm, 0.0, 1.0)
    return (rgb * 255.0 + 0.5).astype(np.uint8)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    # Light honey-tan oak and rich red-brown mahogany (sRGB averages).
    light = wood((201, 155, 96), seed=11, contrast=0.050)
    dark = wood((142, 66, 40), seed=23, contrast=0.075)
    Image.fromarray(light, "RGB").save(OUT / "wood-light.png", optimize=True)
    Image.fromarray(dark, "RGB").save(OUT / "wood-dark.png", optimize=True)
    print("Wrote", OUT / "wood-light.png", "and", OUT / "wood-dark.png")


if __name__ == "__main__":
    main()
