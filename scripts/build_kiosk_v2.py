"""
Warmth-O-Matic v3 — Blender 5.3.1 Remodel, Clearances, Visual Depletion & Static Merging
Builds:
  - public/cdn-assets/textures/pbr/*.jpg   (unified hand-painted storybook PBR textures)
  - scripts/warmth_kiosk.blend
  - public/cdn-assets/models/kiosk_shell.glb
  - public/cdn-assets/models/copper_boiler.glb
  - public/cdn-assets/models/counter_props.glb

Coordinate convention:
  Blender: X right, Y into scene (away from camera), Z up (counter top = 0.0)
  Three.js (glTF exporter converts automatically): X = Blender X, Y = Blender Z, Z = -Blender Y
"""

import json
import math
import os
import numpy as np

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = r"c:\Users\Paul Longakit\Desktop\warmth-o-matic"
TEX_DIR = os.path.join(ROOT, "public", "cdn-assets", "textures", "pbr")
MODEL_DIR = os.path.join(ROOT, "public", "cdn-assets", "models")
BLEND_PATH = os.path.join(ROOT, "scripts", "warmth_kiosk.blend")
ARTIFACT_DIR = r"C:\Users\Paul Longakit\.gemini\antigravity\brain\8bb7fb54-8897-4195-92b7-38c7bb17e94b"
MANIFEST_PATH = os.path.join(ARTIFACT_DIR, "scratch", "kiosk_v3_manifest.json")

os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(MODEL_DIR, exist_ok=True)
os.makedirs(os.path.dirname(MANIFEST_PATH), exist_ok=True)


# ---------------------------------------------------------------------------
# 1. COHESIVE PAINTERLY PBR TEXTURE GENERATOR (NumPy + Blender Image Save)
# ---------------------------------------------------------------------------

def _hash2(ix, iy, seed=0):
    n = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)).astype(np.float32)) / 4294967295.0


def _tile_noise(w, h, scale_x, scale_y, seed=0):
    xs = np.linspace(0, scale_x, w, endpoint=False, dtype=np.float32)
    ys = np.linspace(0, scale_y, h, endpoint=False, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)
    ix = np.floor(gx).astype(np.int64)
    iy = np.floor(gy).astype(np.int64)
    fx = gx - ix
    fy = gy - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    ix0, ix1 = ix % scale_x, (ix + 1) % scale_x
    iy0, iy1 = iy % scale_y, (iy + 1) % scale_y
    v00, v10 = _hash2(ix0, iy0, seed), _hash2(ix1, iy0, seed)
    v01, v11 = _hash2(ix0, iy1, seed), _hash2(ix1, iy1, seed)
    return (v00 * (1 - ux) + v10 * ux) * (1 - uy) + (v01 * (1 - ux) + v11 * ux) * uy


def _fbm(w, h, bx, by, octaves=4, seed=1):
    acc = np.zeros((h, w), dtype=np.float32)
    amp, norm = 0.5, 0.0
    for o in range(octaves):
        acc += amp * _tile_noise(w, h, bx * (2 ** o), by * (2 ** o), seed + o * 17)
        norm += amp
        amp *= 0.5
    return acc / max(norm, 1e-6)


def _voronoi_dimples(w, h, cells_x, cells_y, seed=42):
    rng = np.random.default_rng(seed)
    pts_x = rng.random((cells_y, cells_x), dtype=np.float32)
    pts_y = rng.random((cells_y, cells_x), dtype=np.float32)
    xs = np.linspace(0, cells_x, w, endpoint=False, dtype=np.float32)
    ys = np.linspace(0, cells_y, h, endpoint=False, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)
    ix, iy = np.floor(gx).astype(np.int64), np.floor(gy).astype(np.int64)
    d1 = np.full((h, w), 10.0, dtype=np.float32)
    d2 = np.full((h, w), 10.0, dtype=np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            nx, ny = (ix + dx) % cells_x, (iy + dy) % cells_y
            px, py = (ix + dx) + pts_x[ny, nx], (iy + dy) + pts_y[ny, nx]
            dist = np.sqrt((gx - px) ** 2 + (gy - py) ** 2)
            mask = dist < d1
            d2 = np.where(mask, d1, np.minimum(d2, dist))
            d1 = np.where(mask, dist, d1)
    return d1, np.clip(d2 - d1, 0.0, 1.0)


def _height_to_normal(height, strength=3.0):
    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    nx, ny, nz = -gx, gy, np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.clip(np.stack([(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5], axis=-1), 0.0, 1.0)


def _save_image_rgb(rgb, filename, is_srgb=True, fmt='JPEG', quality=90):
    h, w, _ = rgb.shape
    flipped = np.flipud(np.clip(rgb, 0.0, 1.0))
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = flipped
    path = os.path.join(TEX_DIR, filename)
    img = bpy.data.images.new(name=filename, width=w, height=h, alpha=False)
    img.colorspace_settings.name = 'sRGB' if is_srgb else 'Non-Color'
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = fmt
    if fmt == 'JPEG':
        bpy.context.scene.render.image_settings.quality = quality
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(path, check_existing=False)
    loaded.colorspace_settings.name = 'sRGB' if is_srgb else 'Non-Color'
    loaded.name = filename
    loaded.pack()
    return loaded


def _save_gray(gray, filename, is_srgb=False, quality=88):
    return _save_image_rgb(np.stack([gray, gray, gray], axis=-1), filename, is_srgb=is_srgb, fmt='JPEG', quality=quality)


def _hex(h):
    h = h.lstrip('#')
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32) / 255.0


def _load_or_gen_textures():
    """Reuse generated PBR suite if present & fresh, otherwise regenerate cleanly."""
    print("[textures] Generating painterly storybook PBR suite...")
    tex = {}
    S = 512
    yy, xx = np.meshgrid(np.linspace(0, 1, S, dtype=np.float32), np.linspace(0, 1, S, dtype=np.float32), indexing='ij')

    # 1. Honey-cedar wood planks
    plank_n = 5
    plank_id = np.floor(yy * plank_n).astype(np.int32)
    plank_v = (yy * plank_n) - plank_id
    seam_mask = np.clip(np.minimum(plank_v, 1.0 - plank_v) / 0.045, 0.0, 1.0)
    plank_tint = np.array([0.92, 1.04, 0.87, 1.06, 0.96], dtype=np.float32)[plank_id % plank_n]
    grain = _fbm(S, S, 4, 28, octaves=4, seed=11)
    fine = _fbm(S, S, 8, 96, octaves=2, seed=23)
    wave = np.sin((yy * 46.0 + grain * 4.5 + plank_id * 1.7) * math.pi) * 0.5 + 0.5
    knot = np.zeros((S, S), dtype=np.float32)
    for (kx, ky, kr) in [(0.24, 0.11, 0.06), (0.72, 0.50, 0.055), (0.44, 0.88, 0.05)]:
        dk = np.sqrt(((xx - kx) * 0.85) ** 2 + ((yy - ky) * 2.6) ** 2)
        knot = np.maximum(knot, np.exp(-(dk / kr) ** 2) * (0.6 + 0.4 * np.cos(dk * 120.0)))
    wood_val = np.clip(0.55 + (wave - 0.5) * 0.24 + (fine - 0.5) * 0.16 - knot * 0.26, 0.0, 1.0) * plank_tint
    c_dark, c_mid, c_hi = _hex('#4e2b14'), _hex('#8a552f'), _hex('#b57744')
    cedar = np.where(
        wood_val[..., None] < 0.55,
        c_dark + (c_mid - c_dark) * (wood_val[..., None] / 0.55),
        c_mid + (c_hi - c_mid) * ((wood_val[..., None] - 0.55) / 0.45),
    )
    bevel_hi = np.clip(1.0 - np.abs(plank_v - 0.07) / 0.04, 0.0, 1.0) * 0.09
    cedar = (cedar * (0.38 + 0.62 * seam_mask[..., None]) + bevel_hi[..., None]) * 0.94
    tex['cedar_alb'] = _save_image_rgb(cedar, 'honey_cedar_albedo.jpg', True, quality=88)
    tex['cedar_rgh'] = _save_gray(np.clip(0.58 + (1.0 - wood_val) * 0.22 + (1.0 - seam_mask) * 0.25, 0.35, 0.95), 'honey_cedar_rough.jpg', False)
    tex['cedar_nrm'] = _save_image_rgb(_height_to_normal(seam_mask * 0.72 + wave * 0.14 + fine * 0.08 - knot * 0.12, 4.0), 'honey_cedar_normal.jpg', False)

    # 2. Dark walnut
    g2 = _fbm(S, S, 3, 24, octaves=4, seed=31)
    w2 = np.sin((yy * 32.0 + g2 * 5.0) * math.pi) * 0.5 + 0.5
    walnut = _hex('#26140b') + (_hex('#58331f') - _hex('#26140b')) * (0.28 + 0.72 * w2[..., None])
    tex['walnut_alb'] = _save_image_rgb(walnut, 'dark_walnut_albedo.jpg', True)
    tex['walnut_rgh'] = _save_gray(np.clip(0.48 + (1.0 - w2) * 0.24, 0.32, 0.85), 'dark_walnut_rough.jpg', False)

    # 3. Aged hammered copper
    d1, edge = _voronoi_dimples(S, S, 18, 18, seed=77)
    dimple = np.clip(1.0 - d1 * 1.45, 0.0, 1.0)
    ridge = np.clip(1.0 - edge * 7.5, 0.0, 1.0)
    patina = _fbm(S, S, 8, 8, octaves=4, seed=55)
    cu_base, cu_dark, cu_hi = _hex('#c9723c'), _hex('#7d3b1b'), _hex('#ef9d62')
    cu_mix = np.clip(0.55 + (ridge - 0.5) * 0.42 - (dimple * 0.25) + (patina - 0.5) * 0.28, 0.0, 1.0)
    copper = np.where(
        cu_mix[..., None] < 0.5,
        cu_dark + (cu_base - cu_dark) * (cu_mix[..., None] / 0.5),
        cu_base + (cu_hi - cu_base) * ((cu_mix[..., None] - 0.5) / 0.5),
    )
    crev = np.clip((1.0 - ridge) * np.maximum(0.0, patina - 0.55) * 1.6, 0.0, 0.22)
    copper = copper * (1.0 - crev[..., None]) + _hex('#5f4b32') * crev[..., None]
    tex['copper_alb'] = _save_image_rgb(copper, 'hammered_copper_albedo.jpg', True)
    tex['copper_rgh'] = _save_gray(np.clip(0.24 + (1.0 - ridge) * 0.16 + patina * 0.14 + dimple * 0.08, 0.18, 0.62), 'hammered_copper_rough.jpg', False)
    tex['copper_nrm'] = _save_image_rgb(_height_to_normal(0.65 - dimple * 0.22 + ridge * 0.18 + patina * 0.06, 2.8), 'hammered_copper_normal.jpg', False)

    # 4. Antique cast brass
    br_streak = _fbm(S, S, 4, 48, octaves=3, seed=91)
    br_pat = _fbm(S, S, 10, 10, octaves=3, seed=97)
    brass = _hex('#8f6422') + (_hex('#e8be63') - _hex('#8f6422')) * np.clip(0.48 + (br_streak - 0.5) * 0.38 + (br_pat - 0.5) * 0.26, 0.0, 1.0)[..., None]
    tex['brass_alb'] = _save_image_rgb(brass, 'antique_brass_albedo.jpg', True)
    tex['brass_rgh'] = _save_gray(np.clip(0.26 + (1.0 - br_streak) * 0.22 + br_pat * 0.12, 0.20, 0.58), 'antique_brass_rough.jpg', False)

    # 5. Cast iron
    iron_n = _fbm(S, S, 24, 24, octaves=4, seed=113)
    tex['iron_alb'] = _save_image_rgb(_hex('#26201c') + (_hex('#51463e') - _hex('#26201c')) * iron_n[..., None], 'cast_iron_albedo.jpg', True)
    tex['iron_rgh'] = _save_gray(np.clip(0.55 + iron_n * 0.25, 0.42, 0.85), 'cast_iron_rough.jpg', False)

    # 6. Brushed steel & perforated grate
    st_brush = _fbm(S, S, 4, 64, octaves=2, seed=131)
    steel = _hex('#8c9298') + (_hex('#d5dade') - _hex('#8c9298')) * (0.38 + 0.62 * st_brush[..., None])
    tex['steel_alb'] = _save_image_rgb(steel, 'brushed_steel_albedo.jpg', True)
    tex['steel_rgh'] = _save_gray(np.clip(0.28 + (1.0 - st_brush) * 0.24, 0.22, 0.58), 'brushed_steel_rough.jpg', False)
    gx, gy = (xx * 18.0) % 1.0 - 0.5, (yy * 10.0) % 1.0 - 0.5
    in_margin = (xx > 0.05) & (xx < 0.95) & (yy > 0.08) & (yy < 0.92)
    dist_hole = np.sqrt(gx * gx + gy * gy)
    hole = ((dist_hole < 0.27) & in_margin).astype(np.float32)
    hole_rim = ((dist_hole >= 0.27) & (dist_hole < 0.34) & in_margin).astype(np.float32)
    tex['grate_alb'] = _save_image_rgb(steel * (1.0 - hole[..., None] * 0.86) + hole_rim[..., None] * 0.08, 'steel_grate_albedo.jpg', True)
    tex['grate_rgh'] = _save_gray(np.clip(0.30 + hole * 0.58 + (1.0 - st_brush) * 0.16, 0.22, 0.92), 'steel_grate_rough.jpg', False)

    # 7. Nordic knit & paper cup
    KS = 512
    ky, kx = np.meshgrid(np.linspace(0, 1, KS, dtype=np.float32), np.linspace(0, 1, KS, dtype=np.float32), indexing='ij')
    sx, sy = (kx * 32.0) % 1.0 - 0.5, (ky * 20.0) % 1.0 - 0.5
    v_stitch = np.clip(1.0 - np.abs(np.abs(sx) * 1.4 - (sy + 0.22)) * 4.2, 0.0, 1.0)
    knit_shade = 0.78 + 0.28 * v_stitch
    band = ((ky > 0.14) & (ky < 0.20)) | ((ky > 0.80) & (ky < 0.86))
    dx, dy = np.abs(((kx * 8.0) % 1.0) - 0.5), np.abs((ky - 0.5) * 3.2)
    cream_mask = (band | (((dx + dy) < 0.42) & ((dx + dy) > 0.22)) | ((dx + dy) < 0.11) | ((np.abs(dx - dy) < 0.05) & ((dx + dy) < 0.56) & (np.abs(ky - 0.5) < 0.18))).astype(np.float32)
    tex['knit_alb'] = _save_image_rgb((_hex('#ad3a29') * (1.0 - cream_mask[..., None]) + _hex('#f4e6cb') * cream_mask[..., None]) * knit_shade[..., None], 'nordic_knit_albedo.jpg', True)
    tex['knit_rgh'] = _save_gray(np.clip(0.86 - v_stitch * 0.14, 0.68, 0.96), 'nordic_knit_rough.jpg', False)

    cup_base, cup_red, cup_pine = _hex('#f1e4cb'), _hex('#a83b2a'), _hex('#3d5a46')
    c_band = ((ky > 0.34) & (ky < 0.64)).astype(np.float32)
    c_stripe = (((ky > 0.30) & (ky < 0.34)) | ((ky > 0.64) & (ky < 0.68))).astype(np.float32)
    chev = np.abs(((kx * 10.0) % 1.0) - 0.5) + np.abs((ky - 0.49) * 3.5)
    c_diam = ((chev < 0.42) & (chev > 0.18) & (c_band > 0.5)).astype(np.float32)
    cup_alb = cup_base[None, None, :] * np.ones((KS, KS, 3), dtype=np.float32)
    cup_alb = cup_alb * (1.0 - c_band[..., None]) + cup_red * c_band[..., None]
    cup_alb = cup_alb * (1.0 - c_diam[..., None]) + cup_base * c_diam[..., None]
    cup_alb = cup_alb * (1.0 - c_stripe[..., None]) + cup_pine * c_stripe[..., None]
    tex['cup_alb'] = _save_image_rgb(cup_alb, 'cup_nordic_albedo.jpg', True)

    # 8. Frosted snowy side window
    frost_n = _fbm(S, S, 6, 6, octaves=4, seed=211)
    edge_frost = np.clip(1.0 - np.minimum(np.minimum(xx, 1.0 - xx), np.minimum(yy, 1.0 - yy)) / 0.24, 0.0, 1.0)
    snow_bank = np.clip((yy - 0.72 + (frost_n - 0.5) * 0.14) / 0.16, 0.0, 1.0)
    twilight = _hex('#4a6a8a') + (_hex('#8eb2cf') - _hex('#4a6a8a')) * np.clip(1.0 - yy * 0.7, 0.0, 1.0)[..., None]
    twilight += _hex('#d5e6f4') * (np.exp(-(((xx - 0.5) / 0.34) ** 2 + ((yy - 0.45) / 0.38) ** 2)) * 0.22)[..., None]
    win_alb = twilight * (1.0 - edge_frost[..., None] * 0.65) + _hex('#e8f2f9') * (edge_frost[..., None] * 0.65 * (0.65 + 0.35 * frost_n[..., None]))
    win_alb = win_alb * (1.0 - snow_bank[..., None] * 0.85) + _hex('#f2f7fc') * (snow_bank[..., None] * 0.85)
    tex['frost_alb'] = _save_image_rgb(win_alb, 'frost_window_albedo.jpg', True)

    # 9. Cork & Wicker
    cn = _fbm(256, 256, 18, 18, octaves=4, seed=303)
    tex['cork_alb'] = _save_image_rgb(_hex('#8e6036') + (_hex('#ca9967') - _hex('#8e6036')) * np.clip(cn * 1.25 - 0.1, 0.0, 1.0)[..., None], 'cork_albedo.jpg', True)
    wy, wx = np.meshgrid(np.linspace(0, 1, 256, dtype=np.float32), np.linspace(0, 1, 256, dtype=np.float32), indexing='ij')
    strand = np.where(((np.floor(wx * 12.0) + np.floor(wy * 8.0)) % 2.0) > 0.5, np.sin(((wx * 12.0) % 1.0) * math.pi), np.sin(((wy * 8.0) % 1.0) * math.pi))
    tex['wicker_alb'] = _save_image_rgb(_hex('#6a401f') + (_hex('#c48f50') - _hex('#6a401f')) * np.clip(0.25 + 0.75 * strand, 0.0, 1.0)[..., None], 'wicker_albedo.jpg', True)

    # 10. Baked typography cards
    tex['sign_alb'] = _bake_sign_texture()
    tex['boiler_dial_alb'] = _bake_dial_texture('TEMP', False, 'boiler_dial_albedo.jpg')
    tex['heater_dial_alb'] = _bake_dial_texture('EXTERIOR HEATER', True, 'heater_dial_albedo.jpg')
    tex['recipe_board_alb'] = _bake_board_texture(
        'RECIPES', ['Rich Cocoa: Cocoa+Milk', 'Deluxe: + 2x Mallows', 'Spiced Cider: + Spice', 'Cozy: Knit Sleeve'],
        dark=False, filename='recipe_board_albedo.jpg',
    )
    tex['special_board_alb'] = _bake_board_texture(
        "TODAY'S SPECIAL", ['* Double Mallows', '  for frozen folks!', '', 'Weather:', 'Blizzard Gusts'],
        dark=True, filename='special_board_albedo.jpg',
    )
    tex['lbl_mallows'] = _bake_label_texture('MALLOWS', 'TOPPING', '#7c3c1e', 'label_mallows_albedo.jpg')
    tex['lbl_cinnamon'] = _bake_label_texture('CINNAMON', 'SPICE', '#7b3112', 'label_cinnamon_albedo.jpg')
    tex['lbl_cider'] = _bake_label_texture('CIDER', 'APPLE BASE', '#a35612', 'label_cider_albedo.jpg')
    tex['lbl_coins'] = _bake_label_texture('COINS', 'TIPS & UPGRADES', '#8c6010', 'label_coins_albedo.jpg')
    tex['lbl_lever'] = _bake_label_texture('HOT COCOA', 'PULL BREW', '#a83b2a', 'label_lever_albedo.jpg')
    return tex


def _get_font(bold=True):
    for p in (
        r"C:\Windows\Fonts\georgiab.ttf" if bold else r"C:\Windows\Fonts\georgia.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
    ):
        if os.path.exists(p):
            return bpy.data.fonts.load(p, check_existing=True)
    return None


def _render_card_scene(w, h, out_name, build_fn):
    tmp_scene = bpy.data.scenes.new(name=f"_card_{out_name}")
    prev_scene = bpy.context.window.scene if bpy.context.window else bpy.context.scene
    tmp_scene.render.engine = 'BLENDER_WORKBENCH'
    tmp_scene.display.shading.light = 'FLAT'
    tmp_scene.display.shading.color_type = 'MATERIAL'
    tmp_scene.view_settings.view_transform = 'Standard'
    tmp_scene.view_settings.look = 'None'
    tmp_scene.render.resolution_x = w
    tmp_scene.render.resolution_y = h
    tmp_scene.render.resolution_percentage = 100
    tmp_scene.render.image_settings.file_format = 'JPEG'
    tmp_scene.render.image_settings.quality = 92
    out_path = os.path.join(TEX_DIR, out_name)
    tmp_scene.render.filepath = out_path

    aspect = w / float(h)
    cam_data = bpy.data.cameras.new(f"_cam_{out_name}")
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 2.0 * aspect
    cam_obj = bpy.data.objects.new(f"_cam_{out_name}", cam_data)
    cam_obj.location = (0, 0, 5.0)
    tmp_scene.collection.objects.link(cam_obj)
    tmp_scene.camera = cam_obj

    created_objs, created_mats = [], []

    def flat_mat(name, rgba):
        m = bpy.data.materials.new(name)
        m.diffuse_color = (rgba[0], rgba[1], rgba[2], 1.0)
        created_mats.append(m)
        return m

    def add_rect(cx, cy, rw, rh, z, mat):
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
        for v in bm.verts:
            v.co.x, v.co.y, v.co.z = cx + v.co.x * rw, cy + v.co.y * rh, z
        me = bpy.data.meshes.new(f"_r_{len(created_objs)}")
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(me.name, me); o.data.materials.append(mat)
        tmp_scene.collection.objects.link(o); created_objs.append(o)
        return o

    def add_disc(cx, cy, rx, ry, z, mat, segs=48):
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, radius=1.0, segments=segs)
        for v in bm.verts:
            v.co.x, v.co.y, v.co.z = cx + v.co.x * rx, cy + v.co.y * ry, z
        me = bpy.data.meshes.new(f"_d_{len(created_objs)}")
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(me.name, me); o.data.materials.append(mat)
        tmp_scene.collection.objects.link(o); created_objs.append(o)
        return o

    def add_arc(cx, cy, r_in, r_out, a0, a1, z, mat, segs=24):
        bm = bmesh.new()
        vi, vo = [], []
        for i in range(segs + 1):
            a = a0 + (a1 - a0) * (i / segs)
            vi.append(bm.verts.new((cx + math.cos(a) * r_in, cy + math.sin(a) * r_in, z)))
            vo.append(bm.verts.new((cx + math.cos(a) * r_out, cy + math.sin(a) * r_out, z)))
        for i in range(segs):
            bm.faces.new((vi[i], vo[i], vo[i + 1], vi[i + 1]))
        me = bpy.data.meshes.new(f"_a_{len(created_objs)}")
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(me.name, me); o.data.materials.append(mat)
        tmp_scene.collection.objects.link(o); created_objs.append(o)
        return o

    def add_text(txt, cx, cy, size, z, mat, align_x='CENTER', bold=True):
        cu = bpy.data.curves.new(f"_t_{len(created_objs)}", type='FONT')
        cu.body, cu.size, cu.align_x, cu.align_y = txt, size, align_x, 'CENTER'
        f = _get_font(bold)
        if f: cu.font = f
        o = bpy.data.objects.new(cu.name, cu); o.location = (cx, cy, z); o.data.materials.append(mat)
        tmp_scene.collection.objects.link(o); created_objs.append(o)
        return o

    build_fn(aspect, flat_mat, add_rect, add_disc, add_arc, add_text)
    if bpy.context.window: bpy.context.window.scene = tmp_scene
    bpy.ops.render.render(write_still=True, scene=tmp_scene.name)
    if bpy.context.window: bpy.context.window.scene = prev_scene

    for o in created_objs:
        d = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if isinstance(d, bpy.types.Mesh): bpy.data.meshes.remove(d)
        elif isinstance(d, bpy.types.Curve): bpy.data.curves.remove(d)
    bpy.data.objects.remove(cam_obj, do_unlink=True); bpy.data.cameras.remove(cam_data)
    for m in created_mats: bpy.data.materials.remove(m)
    bpy.data.scenes.remove(tmp_scene)

    img = bpy.data.images.load(out_path, check_existing=False)
    img.colorspace_settings.name = 'sRGB'
    img.name = out_name
    img.pack()
    return img


def _bake_sign_texture():
    def build(aspect, fm, rect, disc, arc, text):
        bg, bg2 = fm('bg', _hex('#2c150a')), fm('bg2', _hex('#3d1f10'))
        border, border_hi = fm('bd', _hex('#d6a348')), fm('bh', _hex('#ffe08c'))
        shadow, cream = fm('sh', _hex('#140702')), fm('cr', _hex('#ffe59e'))
        rect(0, 0, aspect * 2.1, 2.1, 0.0, bg)
        rect(0, 0.10, aspect * 1.92, 1.56, 0.01, bg2)
        rect(0, 0, aspect * 1.96, 1.84, 0.005, border)
        rect(0, 0, aspect * 1.88, 1.68, 0.012, bg)
        rect(0, 0.02, aspect * 1.82, 1.56, 0.015, bg2)
        for rx in (-aspect * 0.90, aspect * 0.90):
            for ry in (-0.76, 0.76):
                disc(rx, ry, 0.075, 0.075, 0.025, border_hi, 16)
        text('WARMTH-O-MATIC', 0.0, -0.05, 0.96, 0.03, shadow, 'CENTER', True)
        text('WARMTH-O-MATIC', 0.0, 0.02, 0.96, 0.04, cream, 'CENTER', True)
    return _render_card_scene(1024, 224, 'sign_marquee_albedo.jpg', build)


def _bake_dial_texture(title, cozy_arc, filename):
    def build(aspect, fm, rect, disc, arc, text):
        rim, face, ir = fm('rim', _hex('#82541e')), fm('face', _hex('#f1e0b8')), fm('ir', _hex('#cbb183'))
        ink, cool, warm, cozy, red = fm('ink', _hex('#2c160b')), fm('cool', _hex('#5d8db0')), fm('warm', _hex('#dca23b')), fm('cozy', _hex('#c94d1e')), fm('red', _hex('#9e2c1a'))
        rect(0, 0, 2.2, 2.2, 0.0, rim)
        disc(0, 0, 0.96, 0.96, 0.01, rim, 64)
        disc(0, 0, 0.89, 0.89, 0.02, face, 64)
        disc(0, 0, 0.78, 0.78, 0.022, ir, 48)
        disc(0, 0, 0.76, 0.76, 0.024, face, 48)
        a_start, a_end = math.radians(215), math.radians(-35)
        if cozy_arc:
            arc(0, 0, 0.54, 0.70, a_start, math.radians(125), 0.03, cool, 24)
            arc(0, 0, 0.54, 0.70, math.radians(125), math.radians(40), 0.03, warm, 24)
            arc(0, 0, 0.54, 0.70, math.radians(40), a_end, 0.03, cozy, 24)
        else:
            arc(0, 0, 0.56, 0.69, math.radians(215), math.radians(70), 0.03, warm, 24)
            arc(0, 0, 0.56, 0.69, math.radians(70), math.radians(-35), 0.03, red, 24)
        for i in range(11):
            a = a_start + (a_end - a_start) * (i / 10.0)
            r0, r1 = (0.52 if i % 2 == 0 else 0.61), 0.75
            o = rect(math.cos(a) * (r0 + r1) * 0.5, math.sin(a) * (r0 + r1) * 0.5, r1 - r0, 0.044 if i % 2 == 0 else 0.022, 0.04, ink)
            o.rotation_euler = (0, 0, a)
        text(title, 0, -0.34, 0.145 if len(title) > 8 else 0.22, 0.05, ink, 'CENTER', True)
        if cozy_arc:
            text('0', -0.45, -0.30, 0.15, 0.05, cool, 'CENTER', True)
            text('COZY', 0.36, -0.10, 0.14, 0.05, cozy, 'CENTER', True)
        else:
            text('92°C', 0, -0.56, 0.17, 0.05, red, 'CENTER', True)
    return _render_card_scene(512, 512, filename, build)


def _bake_board_texture(header, lines, dark, filename):
    def build(aspect, fm, rect, disc, arc, text):
        bg = fm('bg', _hex('#1e2826') if dark else _hex('#eddcb8'))
        border = fm('bd', _hex('#4b2e1b') if not dark else _hex('#593822'))
        hdr_c = fm('hdr', _hex('#f5d88f') if dark else _hex('#6a3214'))
        txt_c = fm('txt', _hex('#eef3ee') if dark else _hex('#2e1b0e'))
        rule_c = fm('rl', _hex('#c9a66b') if dark else _hex('#b89262'))
        rect(0, 0, aspect * 2.2, 2.2, 0.0, border)
        rect(0, 0, aspect * 1.90, 1.88, 0.01, bg)
        rect(0, 0.56, aspect * 1.56, 0.028, 0.02, rule_c)
        text(header, 0, 0.72, 0.165 if len(header) < 12 else 0.118, 0.03, hdr_c, 'CENTER', True)
        y = 0.36
        for line in lines:
            text(line, -aspect * 0.72, y, 0.082, 0.03, txt_c, 'LEFT', False)
            y -= 0.27
    return _render_card_scene(512, 640, filename, build)


def _bake_label_texture(line1, line2, accent_hex, filename):
    def build(aspect, fm, rect, disc, arc, text):
        bg, bd, ac, ink = fm('bg', _hex('#ecd8b0')), fm('bd', _hex('#5a3317')), fm('ac', _hex(accent_hex)), fm('ink', _hex('#2b170c'))
        rect(0, 0, aspect * 2.2, 2.2, 0.0, bd)
        rect(0, 0, aspect * 1.90, 1.82, 0.01, bg)
        rect(0, 0, aspect * 1.76, 1.62, 0.015, bd)
        rect(0, 0, aspect * 1.68, 1.50, 0.02, bg)
        text(line1, 0, 0.18, 0.54 if len(line1) <= 9 else 0.44, 0.04, ac, 'CENTER', True)
        text(line2, 0, -0.34, 0.27, 0.04, ink, 'CENTER', True)
    return _render_card_scene(512, 224, filename, build)


# ---------------------------------------------------------------------------
# 2. MATERIALS (Blender 5.3.1 Principled BSDF -> clean glTF PBR)
# ---------------------------------------------------------------------------

def make_pbr_mat(name, base_color=None, metallic=0.0, roughness=0.5,
                 alb_img=None, rgh_img=None, nrm_img=None, nrm_strength=0.6,
                 emission_color=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (450, 0)
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); bsdf.location = (120, 0)
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Alpha'].default_value = alpha
    if base_color is not None:
        bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)
    if alb_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = alb_img; t.location = (-360, 260)
        nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    if rgh_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = rgh_img; t.location = (-360, -20)
        nt.links.new(t.outputs['Color'], bsdf.inputs['Roughness'])
    if nrm_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = nrm_img; t.location = (-560, -320)
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nrm_strength; nm.location = (-180, -320)
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if emission_color is not None and emission_strength > 0:
        bsdf.inputs['Emission Color'].default_value = (*emission_color, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def build_materials(tex):
    m = {}
    m['cedar'] = make_pbr_mat('MatHoneyCedar', metallic=0.0, roughness=0.68, alb_img=tex['cedar_alb'], rgh_img=tex['cedar_rgh'], nrm_img=tex['cedar_nrm'], nrm_strength=0.45)
    m['walnut'] = make_pbr_mat('MatDarkWalnut', metallic=0.02, roughness=0.58, alb_img=tex['walnut_alb'], rgh_img=tex['walnut_rgh'])
    m['copper'] = make_pbr_mat('MatHammeredCopper', metallic=0.86, roughness=0.34, alb_img=tex['copper_alb'], rgh_img=tex['copper_rgh'], nrm_img=tex['copper_nrm'], nrm_strength=0.30)
    m['brass'] = make_pbr_mat('MatAntiqueBrass', metallic=0.86, roughness=0.32, alb_img=tex['brass_alb'], rgh_img=tex['brass_rgh'])
    m['iron'] = make_pbr_mat('MatCastIron', metallic=0.62, roughness=0.64, alb_img=tex['iron_alb'], rgh_img=tex['iron_rgh'])
    m['steel'] = make_pbr_mat('MatBrushedSteel', metallic=0.82, roughness=0.34, alb_img=tex['steel_alb'], rgh_img=tex['steel_rgh'])
    m['grate'] = make_pbr_mat('MatSteelGrate', metallic=0.78, roughness=0.38, alb_img=tex['grate_alb'], rgh_img=tex['grate_rgh'])
    m['knit'] = make_pbr_mat('MatNordicKnit', metallic=0.0, roughness=0.92, alb_img=tex['knit_alb'], rgh_img=tex['knit_rgh'])
    m['cup'] = make_pbr_mat('MatCupNordic', metallic=0.0, roughness=0.82, alb_img=tex['cup_alb'])
    m['frost'] = make_pbr_mat('MatFrostWindow', metallic=0.0, roughness=0.42, alb_img=tex['frost_alb'], emission_color=(0.35, 0.50, 0.66), emission_strength=0.22)
    m['cork'] = make_pbr_mat('MatCork', metallic=0.0, roughness=0.88, alb_img=tex['cork_alb'])
    m['wicker'] = make_pbr_mat('MatWicker', metallic=0.0, roughness=0.84, alb_img=tex['wicker_alb'])
    m['glass'] = make_pbr_mat('MatApothecaryGlass', base_color=(0.88, 0.95, 0.98), metallic=0.04, roughness=0.12, alpha=0.24)
    m['glass'].surface_render_method = 'BLENDED'
    m['bulb'] = make_pbr_mat('MatFairyBulb', base_color=(1.0, 0.87, 0.55), metallic=0.0, roughness=0.2, emission_color=(1.0, 0.78, 0.34), emission_strength=2.8)
    m['cord'] = make_pbr_mat('MatFairyCord', base_color=(0.12, 0.08, 0.06), metallic=0.0, roughness=0.85)
    m['ceramic'] = make_pbr_mat('MatCeramicCream', base_color=(0.93, 0.86, 0.73), metallic=0.0, roughness=0.28)
    m['ceramic_rim'] = make_pbr_mat('MatCeramicRim', base_color=(0.56, 0.31, 0.17), metallic=0.0, roughness=0.35)
    m['cocoa'] = make_pbr_mat('MatHotCocoa', base_color=(0.24, 0.11, 0.06), metallic=0.0, roughness=0.18)
    m['cider'] = make_pbr_mat('MatSpicedCider', base_color=(0.76, 0.39, 0.10), metallic=0.0, roughness=0.16, emission_color=(0.62, 0.28, 0.05), emission_strength=0.18)
    m['mallow'] = make_pbr_mat('MatMarshmallow', base_color=(0.97, 0.93, 0.86), metallic=0.0, roughness=0.86)
    m['cinnamon'] = make_pbr_mat('MatCinnamon', base_color=(0.38, 0.15, 0.06), metallic=0.0, roughness=0.80)
    m['apple'] = make_pbr_mat('MatAppleSlice', base_color=(0.82, 0.46, 0.12), metallic=0.0, roughness=0.40)
    m['gold_coin'] = make_pbr_mat('MatGoldCoin', base_color=(0.95, 0.68, 0.16), metallic=0.88, roughness=0.22)
    m['valve_red'] = make_pbr_mat('MatValveRed', base_color=(0.68, 0.18, 0.12), metallic=0.18, roughness=0.42)
    m['needle_red'] = make_pbr_mat('MatNeedleRed', base_color=(0.68, 0.15, 0.10), metallic=0.2, roughness=0.4)
    m['pour'] = make_pbr_mat('MatPourStream', base_color=(0.30, 0.13, 0.06), metallic=0.0, roughness=0.12)
    m['twine'] = make_pbr_mat('MatTwine', base_color=(0.72, 0.58, 0.38), metallic=0.0, roughness=0.92)
    m['sign'] = make_pbr_mat('MatSignMarquee', metallic=0.04, roughness=0.72, alb_img=tex['sign_alb'])
    _bsdf = m['sign'].node_tree.nodes.get('Principled BSDF')
    _img_n = next((n for n in m['sign'].node_tree.nodes if n.type == 'TEX_IMAGE'), None)
    if _bsdf and _img_n:
        m['sign'].node_tree.links.new(_img_n.outputs['Color'], _bsdf.inputs['Emission Color'])
        _bsdf.inputs['Emission Strength'].default_value = 0.22
    m['boiler_dial'] = make_pbr_mat('MatBoilerDial', metallic=0.0, roughness=0.90, alb_img=tex['boiler_dial_alb'])
    m['heater_dial'] = make_pbr_mat('MatHeaterDial', metallic=0.0, roughness=0.90, alb_img=tex['heater_dial_alb'])
    m['recipe_board'] = make_pbr_mat('MatRecipeBoard', metallic=0.0, roughness=0.86, alb_img=tex['recipe_board_alb'])
    m['special_board'] = make_pbr_mat('MatSpecialBoard', metallic=0.0, roughness=0.88, alb_img=tex['special_board_alb'])
    m['lbl_mallows'] = make_pbr_mat('MatLblMallows', metallic=0.0, roughness=0.92, alb_img=tex['lbl_mallows'])
    m['lbl_cinnamon'] = make_pbr_mat('MatLblCinnamon', metallic=0.0, roughness=0.92, alb_img=tex['lbl_cinnamon'])
    m['lbl_cider'] = make_pbr_mat('MatLblCider', metallic=0.0, roughness=0.92, alb_img=tex['lbl_cider'])
    m['lbl_coins'] = make_pbr_mat('MatLblCoins', metallic=0.0, roughness=0.92, alb_img=tex['lbl_coins'])
    m['lbl_lever'] = make_pbr_mat('MatLblLever', metallic=0.0, roughness=0.90, alb_img=tex['lbl_lever'])
    m['tray_basin'] = make_pbr_mat('MatTrayBasin', base_color=(0.14, 0.14, 0.15), metallic=0.5, roughness=0.65)
    m['steam_sock'] = make_pbr_mat('MatBrassSocket', base_color=(0.56, 0.40, 0.16), metallic=0.85, roughness=0.4)
    return m


# ---------------------------------------------------------------------------
# 3. DIRECT BMESH HELPERS + STATIC MESH MERGER (Draw-call slasher!)
# ---------------------------------------------------------------------------

def make_empty(name, coll, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    o.location = loc
    coll.objects.link(o)
    if parent:
        o.parent = parent
    return o


def finish_mesh(name, bm, mat, coll, loc=(0, 0, 0), rot=(0, 0, 0), parent=None,
                smooth=True, box_uv_scale=0.5):
    uv_layer = bm.loops.layers.uv.verify()
    has_uv = False
    for f in bm.faces:
        for l in f.loops:
            if abs(l[uv_layer].uv.x) > 1e-5 or abs(l[uv_layer].uv.y) > 1e-5:
                has_uv = True; break
        if has_uv: break
    if not has_uv:
        for f in bm.faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for l in f.loops:
                co = l.vert.co
                if az >= ax and az >= ay: l[uv_layer].uv = (co.x * box_uv_scale + 0.5, co.y * box_uv_scale + 0.5)
                elif ax >= ay: l[uv_layer].uv = (co.y * box_uv_scale + 0.5, co.z * box_uv_scale + 0.5)
                else: l[uv_layer].uv = (co.x * box_uv_scale + 0.5, co.z * box_uv_scale + 0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if mat:
        me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    o.location = loc; o.rotation_euler = rot
    coll.objects.link(o)
    if parent: o.parent = parent
    return o


def add_box(name, size, mat, coll, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, bevel=0.0, segs=1, box_uv_scale=0.55):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, affect='EDGES', clamp_overlap=True)
    return finish_mesh(name, bm, mat, coll, loc, rot, parent, smooth=(bevel > 0 and segs >= 1), box_uv_scale=box_uv_scale)


def add_cyl(name, r1, r2, depth, mat, coll, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, segs=24, cap=True, smooth=True, cyl_uv=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    if cyl_uv:
        uv_layer = bm.loops.layers.uv.verify()
        for f in bm.faces:
            if abs(f.normal.z) > 0.7:
                rm = max(r1, r2, 0.001)
                for l in f.loops: l[uv_layer].uv = (l.vert.co.x / (2 * rm) + 0.5, l.vert.co.y / (2 * rm) + 0.5)
            else:
                for l in f.loops:
                    ang = math.atan2(l.vert.co.y, l.vert.co.x)
                    l[uv_layer].uv = ((ang + math.pi) / (2 * math.pi), (l.vert.co.z / max(depth, 0.001)) + 0.5)
    return finish_mesh(name, bm, mat, coll, loc, rot, parent, smooth=smooth)


def add_lathe(name, profile_rz, mat, coll, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, segs=28, close_caps=True, smooth=True):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings = []
    zs = [p[1] for p in profile_rz]
    zmin, zmax = min(zs), max(zs)
    dz = max(zmax - zmin, 0.001)
    for r, z in profile_rz:
        ring = [bm.verts.new((math.cos((s / segs) * 2.0 * math.pi) * r, math.sin((s / segs) * 2.0 * math.pi) * r, z)) for s in range(segs)]
        rings.append((ring, (z - zmin) / dz))
    for i in range(len(rings) - 1):
        r0, v0 = rings[i]; r1, v1 = rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.loops[0][uv_layer].uv = (s / segs, v0)
            f.loops[1][uv_layer].uv = ((s + 1) / segs, v0)
            f.loops[2][uv_layer].uv = ((s + 1) / segs, v1)
            f.loops[3][uv_layer].uv = (s / segs, v1)
    if close_caps and profile_rz[0][0] > 0.001:
        f_bot = bm.faces.new(list(reversed(rings[0][0])))
        for l in f_bot.loops: l[uv_layer].uv = (l.vert.co.x + 0.5, l.vert.co.y + 0.5)
    if close_caps and profile_rz[-1][0] > 0.001:
        f_top = bm.faces.new(rings[-1][0])
        for l in f_top.loops: l[uv_layer].uv = (l.vert.co.x + 0.5, l.vert.co.y + 0.5)
    return finish_mesh(name, bm, mat, coll, loc, rot, parent, smooth=smooth)


def add_tube(name, points, radii, mat, coll, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, segs=12, cap=True, smooth=True):
    if isinstance(radii, (int, float)): radii = [float(radii)] * len(points)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    rings, n, prev_up = [], len(points), Vector((0, 0, 1))
    for i, p in enumerate(points):
        pv = Vector(p)
        tan = (Vector(points[1]) - pv).normalized() if i == 0 else (pv - Vector(points[-2])).normalized() if i == n - 1 else (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
        if abs(tan.dot(prev_up)) > 0.96: prev_up = Vector((0, 1, 0)) if abs(tan.y) < 0.9 else Vector((1, 0, 0))
        side = tan.cross(prev_up).normalized()
        up = side.cross(tan).normalized()
        prev_up = up
        rings.append([bm.verts.new(pv + (side * math.cos((s / segs) * 2.0 * math.pi) + up * math.sin((s / segs) * 2.0 * math.pi)) * radii[i]) for s in range(segs)])
    for i in range(n - 1):
        v0, v1 = i / max(n - 1, 1), (i + 1) / max(n - 1, 1)
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
            f.loops[0][uv_layer].uv = (s / segs, v0)
            f.loops[1][uv_layer].uv = ((s + 1) / segs, v0)
            f.loops[2][uv_layer].uv = ((s + 1) / segs, v1)
            f.loops[3][uv_layer].uv = (s / segs, v1)
    if cap:
        bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    return finish_mesh(name, bm, mat, coll, loc, rot, parent, smooth=smooth)


def add_uv_plane(name, w, h, mat, coll, loc=(0, 0, 0), rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    v0, v1 = bm.verts.new((-w * 0.5, 0, -h * 0.5)), bm.verts.new((w * 0.5, 0, -h * 0.5))
    v2, v3 = bm.verts.new((w * 0.5, 0, h * 0.5)), bm.verts.new((-w * 0.5, 0, h * 0.5))
    f = bm.faces.new((v0, v1, v2, v3))
    f.loops[0][uv_layer].uv = (0, 0); f.loops[1][uv_layer].uv = (1, 0)
    f.loops[2][uv_layer].uv = (1, 1); f.loops[3][uv_layer].uv = (0, 1)
    return finish_mesh(name, bm, mat, coll, loc, rot, parent, smooth=False)


def add_curved_label(name, radius, arc_deg, height, mat, coll, loc=(0, 0, 0), parent=None, segs=10):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.verify()
    half_a = math.radians(arc_deg * 0.5)
    bot_v, top_v = [], []
    for i in range(segs + 1):
        a = -math.pi * 0.5 + (-half_a + (i / segs) * 2.0 * half_a)
        bot_v.append(bm.verts.new((math.cos(a) * radius, math.sin(a) * radius, -height * 0.5)))
        top_v.append(bm.verts.new((math.cos(a) * radius, math.sin(a) * radius, height * 0.5)))
    for i in range(segs):
        u0, u1 = i / segs, (i + 1) / segs
        f = bm.faces.new((bot_v[i], bot_v[i + 1], top_v[i + 1], top_v[i]))
        f.loops[0][uv_layer].uv = (u0, 0); f.loops[1][uv_layer].uv = (u1, 0)
        f.loops[2][uv_layer].uv = (u1, 1); f.loops[3][uv_layer].uv = (u0, 1)
    return finish_mesh(name, bm, mat, coll, loc, (0, 0, 0), parent, smooth=True)


def add_uv_sphere(name, r, mat, coll, loc=(0, 0, 0), scale=(1, 1, 1), parent=None, segs=12, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return finish_mesh(name, bm, mat, coll, loc, (0, 0, 0), parent, smooth=True)


def add_rivet_ring(name, radius, z_local, count, r_rivet, mat, coll, parent):
    bm = bmesh.new()
    for i in range(count):
        a = (i / count) * 2.0 * math.pi
        g = bmesh.ops.create_uvsphere(bm, u_segments=6, v_segments=4, radius=r_rivet)
        bmesh.ops.translate(bm, vec=(math.cos(a) * radius, math.sin(a) * radius, z_local), verts=g['verts'])
    return finish_mesh(name, bm, mat, coll, (0, 0, 0), (0, 0, 0), parent, smooth=True)


def merge_meshes_into(name, mesh_objs, parent, coll, multi_mat=False):
    """Merges a list of Blender mesh objects into ONE single mesh parented to `parent`."""
    if not mesh_objs:
        return None
    bpy.context.view_layer.update()
    parent_inv = parent.matrix_world.inverted() if parent else Matrix.Identity(4)
    bm_out = bmesh.new()
    uv_out = bm_out.loops.layers.uv.verify()
    mats = []
    mat_map = {}

    for o in mesh_objs:
        me = o.data
        rel_mat = parent_inv @ o.matrix_world
        # Map material slots
        slot_to_idx = {}
        for si, m_slot in enumerate(me.materials):
            if m_slot is None: continue
            if m_slot.name not in mat_map:
                mat_map[m_slot.name] = len(mats)
                mats.append(m_slot)
            slot_to_idx[si] = mat_map[m_slot.name]

        bm_tmp = bmesh.new()
        bm_tmp.from_mesh(me)
        uv_tmp = bm_tmp.loops.layers.uv.active
        bmesh.ops.transform(bm_tmp, matrix=rel_mat, verts=bm_tmp.verts)
        v_map = {}
        for v in bm_tmp.verts:
            v_map[v.index] = bm_out.verts.new(v.co)
        for f in bm_tmp.faces:
            try:
                nf = bm_out.faces.new([v_map[v.index] for v in f.verts])
            except ValueError:
                continue
            nf.smooth = f.smooth
            nf.material_index = slot_to_idx.get(f.material_index, 0) if multi_mat else 0
            if uv_tmp:
                for nl, ol in zip(nf.loops, f.loops):
                    nl[uv_out].uv = ol[uv_tmp].uv
        bm_tmp.free()

    bmesh.ops.recalc_face_normals(bm_out, faces=bm_out.faces)
    out_me = bpy.data.meshes.new(name)
    bm_out.to_mesh(out_me); bm_out.free()
    for mm in (mats if multi_mat else mats[:1]):
        out_me.materials.append(mm)
    merged = bpy.data.objects.new(name, out_me)
    coll.objects.link(merged)
    if parent:
        merged.parent = parent

    # Remove old unmerged objects & orphan meshes
    for o in mesh_objs:
        old_me = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if old_me.users == 0:
            bpy.data.meshes.remove(old_me)
    return merged


def merge_static_by_material(parent, coll, name_map, exclude_objs=None):
    """Merges direct/descendant static meshes under `parent` by material name using `name_map`."""
    exclude = set(exclude_objs or [])
    groups = {}

    def walk(obj):
        for ch in list(obj.children):
            if ch in exclude:
                continue
            if ch.type == 'MESH' and ch.data and len(ch.data.materials) == 1:
                mname = ch.data.materials[0].name
                if mname in name_map:
                    groups.setdefault(mname, []).append(ch)
                    continue
            walk(ch)

    walk(parent)
    created = []
    for mname, objs in groups.items():
        if len(objs) == 1:
            objs[0].name = name_map[mname]
            created.append(objs[0])
        elif len(objs) > 1:
            created.append(merge_meshes_into(name_map[mname], objs, parent, coll, multi_mat=False))
    return created


# ---------------------------------------------------------------------------
# 4. BUILD KIOSK SHELL (v3: Wide Apron + Clearances + Static Material Merging)
# ---------------------------------------------------------------------------

def build_kiosk_shell(m, coll):
    root = make_empty('KioskShell', coll, (0, 0, 0))

    # Wide serving counter & dark walnut front apron (x in [-5.4, +5.4] => runtime KioskScene deletes its box apron!)
    add_box('CounterTop', (10.8, 2.02, 0.16), m['cedar'], coll, (0, -0.10, -0.08), parent=root, bevel=0.025, segs=2, box_uv_scale=0.35)
    add_box('CounterLip', (10.84, 0.09, 0.14), m['walnut'], coll, (0, -1.11, -0.07), parent=root, bevel=0.022, segs=2, box_uv_scale=0.4)
    add_box('CounterApron', (10.8, 0.30, 2.35), m['walnut'], coll, (0, -0.96, -1.26), parent=root, bevel=0.015, segs=1, box_uv_scale=0.35)
    add_box('ApronRail', (10.8, 0.05, 0.09), m['cedar'], coll, (0, -1.12, -0.22), parent=root, bevel=0.01, segs=1)

    # Honey-cedar plank paneled wall piers (front face at Blender y = +0.66)
    add_box('WallLowerL', (3.10, 0.24, 0.40), m['cedar'], coll, (-3.43, 0.78, 0.20), parent=root, bevel=0.012, segs=1, box_uv_scale=0.42)
    add_box('WallLowerR', (3.10, 0.24, 0.40), m['cedar'], coll, (3.43, 0.78, 0.20), parent=root, bevel=0.012, segs=1, box_uv_scale=0.42)
    add_box('WallPierL', (0.72, 0.24, 2.62), m['cedar'], coll, (-2.24, 0.78, 1.31), parent=root, bevel=0.015, segs=1, box_uv_scale=0.45)
    add_box('WallPierR', (0.72, 0.24, 2.62), m['cedar'], coll, (2.24, 0.78, 1.31), parent=root, bevel=0.015, segs=1, box_uv_scale=0.45)
    add_box('WallOuterL', (1.50, 0.24, 2.62), m['cedar'], coll, (-4.58, 0.78, 1.31), parent=root, bevel=0.015, segs=1, box_uv_scale=0.45)
    add_box('WallOuterR', (1.50, 0.24, 2.62), m['cedar'], coll, (4.58, 0.78, 1.31), parent=root, bevel=0.015, segs=1, box_uv_scale=0.45)
    add_box('WallTop', (10.8, 0.26, 0.96), m['cedar'], coll, (0, 0.78, 2.70), parent=root, bevel=0.018, segs=1, box_uv_scale=0.38)
    add_box('SideWallL', (0.24, 2.25, 3.25), m['cedar'], coll, (-5.28, -0.10, 1.50), parent=root, box_uv_scale=0.35)
    add_box('SideWallR', (0.24, 2.25, 3.25), m['cedar'], coll, (5.28, -0.10, 1.50), parent=root, box_uv_scale=0.35)
    add_box('Ceiling', (10.8, 2.25, 0.22), m['walnut'], coll, (0, -0.10, 3.12), parent=root, box_uv_scale=0.3)

    # LEFT & RIGHT Multi-Pane Frosted Snowy Side Windows (keep Glass nodes separate for gust tinting!)
    keep_separate = []
    for side_name, sx in [('SideWindowLeft', -3.21), ('SideWindowRight', 3.21)]:
        glass = add_uv_plane(f'{side_name}_Glass', 1.22, 1.78, m['frost'], coll, (sx, 0.82, 1.29), parent=root)
        keep_separate.append(glass)
        add_box(f'{side_name}_FrameT', (1.42, 0.16, 0.11), m['walnut'], coll, (sx, 0.74, 2.21), parent=root, bevel=0.014, segs=2)
        add_box(f'{side_name}_FrameB', (1.48, 0.24, 0.11), m['walnut'], coll, (sx, 0.71, 0.37), parent=root, bevel=0.018, segs=2)
        add_box(f'{side_name}_FrameL', (0.10, 0.15, 1.82), m['walnut'], coll, (sx - 0.66, 0.74, 1.29), parent=root, bevel=0.012, segs=2)
        add_box(f'{side_name}_FrameR', (0.10, 0.15, 1.82), m['walnut'], coll, (sx + 0.66, 0.74, 1.29), parent=root, bevel=0.012, segs=2)
        add_box(f'{side_name}_MullV', (0.055, 0.07, 1.78), m['cedar'], coll, (sx, 0.77, 1.29), parent=root, bevel=0.008, segs=1)
        add_box(f'{side_name}_MullH1', (1.26, 0.07, 0.055), m['cedar'], coll, (sx, 0.77, 1.59), parent=root, bevel=0.008, segs=1)
        add_box(f'{side_name}_MullH2', (1.26, 0.07, 0.055), m['cedar'], coll, (sx, 0.77, 0.99), parent=root, bevel=0.008, segs=1)
        add_box(f'{side_name}_BrassTrim', (1.26, 0.03, 0.028), m['brass'], coll, (sx, 0.72, 0.44), parent=root, bevel=0.005, segs=1)

    # Central serving window sill & carved casing
    add_box('WindowSill', (4.16, 0.38, 0.14), m['cedar'], coll, (0, 0.72, 0.09), parent=root, bevel=0.025, segs=2, box_uv_scale=0.5)
    add_box('WindowSillBrass', (3.92, 0.035, 0.03), m['brass'], coll, (0, 0.525, 0.14), parent=root, bevel=0.006, segs=1)
    add_box('TrimLeft', (0.17, 0.18, 2.24), m['walnut'], coll, (-1.94, 0.65, 1.24), parent=root, bevel=0.022, segs=2)
    add_box('TrimRight', (0.17, 0.18, 2.24), m['walnut'], coll, (1.94, 0.65, 1.24), parent=root, bevel=0.022, segs=2)
    add_box('TrimTop', (4.12, 0.22, 0.17), m['walnut'], coll, (0, 0.64, 2.30), parent=root, bevel=0.022, segs=2)
    for rx in (-1.94, 1.94):
        add_box(f'TrimRosette_{"L" if rx < 0 else "R"}', (0.20, 0.20, 0.20), m['cedar'], coll, (rx, 0.62, 2.30), parent=root, bevel=0.015, segs=2)
        add_cyl(f'TrimStud_{"L" if rx < 0 else "R"}', 0.055, 0.045, 0.04, m['brass'], coll, (rx, 0.51, 2.30), (math.pi * 0.5, 0, 0), parent=root, segs=14)
        add_box(f'TrimInlay_{"L" if rx < 0 else "R"}', (0.028, 0.025, 2.02), m['brass'], coll, (rx, 0.542, 1.20), parent=root)

    # Ornate Arched Marquee Header — +8mm physical clearance between backing, rim & face!
    def make_arch_mesh(name, w, h_edge, h_mid, depth, mat, y_pos, z_base, segs=22):
        bm = bmesh.new()
        uv_layer = bm.loops.layers.uv.verify()
        f_bot, f_top, b_bot, b_top = [], [], [], []
        for i in range(segs + 1):
            t = i / segs
            x = (t - 0.5) * w
            arch = math.sin(t * math.pi)
            zb, zt = z_base + arch * 0.14, z_base + h_edge + arch * (h_mid - h_edge)
            f_bot.append(bm.verts.new((x, y_pos - depth * 0.5, zb)))
            f_top.append(bm.verts.new((x, y_pos - depth * 0.5, zt)))
            b_bot.append(bm.verts.new((x, y_pos + depth * 0.5, zb)))
            b_top.append(bm.verts.new((x, y_pos + depth * 0.5, zt)))
        for i in range(segs):
            u0, u1 = i / segs, (i + 1) / segs
            ff = bm.faces.new((f_bot[i], f_bot[i + 1], f_top[i + 1], f_top[i]))
            ff.loops[0][uv_layer].uv = (u0, 0); ff.loops[1][uv_layer].uv = (u1, 0)
            ff.loops[2][uv_layer].uv = (u1, 1); ff.loops[3][uv_layer].uv = (u0, 1)
            bm.faces.new((b_bot[i + 1], b_bot[i], b_top[i], b_top[i + 1]))
            bm.faces.new((f_top[i], f_top[i + 1], b_top[i + 1], b_top[i]))
            bm.faces.new((b_bot[i], b_bot[i + 1], f_bot[i + 1], f_bot[i]))
        bm.faces.new((b_bot[0], f_bot[0], f_top[0], b_top[0]))
        bm.faces.new((f_bot[-1], b_bot[-1], b_top[-1], f_top[-1]))
        return finish_mesh(name, bm, mat, coll, (0, 0, 0), (0, 0, 0), root, smooth=True)

    # Back front-face at y=0.530; BrassRim front-face at y=0.512; SignPlaqueFace front-face at y=0.474 (back at 0.504 -> +8mm clear of rim!)
    make_arch_mesh('SignPlaqueBack', 3.16, 0.44, 0.72, 0.12, m['walnut'], 0.59, 2.24, segs=22)
    make_arch_mesh('SignPlaqueBrassRim', 3.04, 0.39, 0.65, 0.06, m['brass'], 0.542, 2.265, segs=22)
    sign_face = make_arch_mesh('SignPlaqueFace', 2.88, 0.34, 0.57, 0.03, m['sign'], 0.489, 2.29, segs=22)
    keep_separate.append(sign_face)

    for side, sgn in [('MarqueeScrollL', -1.0), ('MarqueeScrollR', 1.0)]:
        pts, rads = [], []
        for i in range(18):
            t = i / 17.0
            pts.append((sgn * (1.56 + t * 0.58 + math.sin(t * math.pi * 2.0) * 0.07), 0.525, 2.46 - 0.14 * math.sin(t * math.pi) - t * 0.06))
            rads.append(0.036 * (1.0 - t * 0.45))
        add_tube(side, pts, rads, m['brass'], coll, parent=root, segs=8)
        curl = [(sgn * (2.14 + math.cos(i / 9.0 * math.pi * 1.55) * 0.075 * (1.0 - i / 12.0)), 0.525,
                 2.40 + math.sin(i / 9.0 * math.pi * 1.55) * 0.075 * (1.0 - i / 12.0)) for i in range(10)]
        add_tube(f'{side}_Curl', curl, 0.020, m['brass'], coll, parent=root, segs=6)

    # WallRecipeBoard & WallSpecialBoard — +10mm proud of piers (pier front=0.66 => board back=0.650, face +8mm proud of frame!)
    for bname, bx, face_mat in [('WallRecipeBoard', -2.28, m['recipe_board']), ('WallSpecialBoard', 2.28, m['special_board'])]:
        bd = make_empty(bname, coll, (bx, 0.6225, 1.44), parent=root)
        keep_separate.append(bd)
        parts_walnut = [add_box(f'{bname}_Frame', (0.50, 0.055, 0.72), m['walnut'], coll, (0, 0, 0), parent=bd, bevel=0.010, segs=1)]
        add_uv_plane(f'{bname}_Face', 0.43, 0.63, face_mat, coll, (0, -0.036, 0), parent=bd)
        tacks = []
        for cx in (-0.21, 0.21):
            for cz in (-0.31, 0.31):
                tacks.append(add_uv_sphere(f'{bname}_Tack_{cx:.1f}_{cz:.1f}', 0.014, m['brass'], coll, (cx, -0.039, cz), parent=bd, segs=6, rings=4))
        merge_meshes_into(f'{bname}_Tacks', tacks, bd, coll, multi_mat=False)

    # Draped FairyLights — merge cord, sockets & bulbs into 3 crisp child meshes inside FairyLights (3 draw calls instead of 19!)
    fairy = make_empty('FairyLights', coll, (0, 0.62, 2.20), parent=root)
    keep_separate.append(fairy)
    cord_pts = [(-1.78 + (i / 16.0) * 3.56, 0, -0.22 * (1.0 - (2.0 * (i / 16.0) - 1.0) ** 2)) for i in range(17)]
    add_tube('FairyCord', cord_pts, 0.011, m['cord'], coll, parent=fairy, segs=6)
    sockets, bulbs = [], []
    for i in range(9):
        t = i / 8.0
        x, sag = -1.66 + t * 3.32, -0.22 * (1.0 - (2.0 * t - 1.0) ** 2)
        sockets.append(add_cyl(f'FairySocket_{i}', 0.016, 0.020, 0.032, m['steam_sock'], coll, (x, 0, sag - 0.018), parent=fairy, segs=8))
        bulbs.append(add_uv_sphere(f'FairyBulb_{i}', 0.042, m['bulb'], coll, (x, 0, sag - 0.062), scale=(0.88, 0.88, 1.18), parent=fairy, segs=10, rings=7))
    merge_meshes_into('FairySockets', sockets, fairy, coll, multi_mat=False)
    merge_meshes_into('FairyBulbs', bulbs, fairy, coll, multi_mat=False)

    # Merge static non-animated kiosk shell parts by material!
    merge_static_by_material(root, coll, {
        'MatHoneyCedar': 'ShellCedarStatic',
        'MatDarkWalnut': 'ShellWalnutStatic',
        'MatAntiqueBrass': 'ShellBrassStatic',
        'MatFrostWindow': 'ShellFrostGlassStatic',
    }, exclude_objs=keep_separate)
    return root


# ---------------------------------------------------------------------------
# 5. BUILD COPPER BOILER (v3: Sight Liquid + Needle Clearance + Static Merging)
# ---------------------------------------------------------------------------

def build_copper_boiler(m, coll):
    bx, by = -1.52, 0.24
    root = make_empty('CopperBoiler', coll, (bx, by, 0.0))
    keep_separate = []

    stand_prof = [(0.39, 0.0), (0.39, 0.055), (0.355, 0.085), (0.335, 0.13), (0.30, 0.145)]
    add_lathe('BoilerStand', stand_prof, m['iron'], coll, parent=root, segs=24)
    for i in range(8):
        a = (i / 8.0) * 2.0 * math.pi
        add_cyl(f'StandBolt_{i}', 0.020, 0.020, 0.035, m['brass'], coll, (math.cos(a) * 0.365, math.sin(a) * 0.365, 0.065), parent=root, segs=6)

    add_lathe('BoilerBody', [(0.315, 0.13), (0.328, 0.18), (0.328, 0.82), (0.322, 0.90)], m['copper'], coll, parent=root, segs=30)
    dome_prof = [(max(math.cos((i / 10.0) * math.pi * 0.46) * 0.322, 0.085), 0.90 + math.sin((i / 10.0) * math.pi * 0.46) * 0.33) for i in range(11)]
    add_lathe('BoilerDome', dome_prof, m['copper'], coll, parent=root, segs=30, close_caps=False)

    add_lathe('BoilerBandLow', [(0.330, 0.20), (0.348, 0.22), (0.348, 0.265), (0.330, 0.285)], m['brass'], coll, parent=root, segs=28)
    add_rivet_ring('BoilerRivetsLow', 0.348, 0.242, 16, 0.015, m['copper'], coll, root)
    add_lathe('BoilerBandMid', [(0.330, 0.68), (0.348, 0.70), (0.348, 0.745), (0.330, 0.765)], m['brass'], coll, parent=root, segs=28)
    add_rivet_ring('BoilerRivetsMid', 0.348, 0.722, 16, 0.015, m['copper'], coll, root)
    add_lathe('BoilerBandTop', [(0.326, 0.875), (0.345, 0.895), (0.342, 0.935), (0.322, 0.95)], m['brass'], coll, parent=root, segs=28)
    add_rivet_ring('BoilerRivetsTop', 0.344, 0.915, 16, 0.014, m['copper'], coll, root)

    add_lathe('BoilerChimneyCollar', [(0.115, 1.21), (0.125, 1.24), (0.105, 1.27), (0.095, 1.29)], m['brass'], coll, parent=root, segs=20)
    add_cyl('BoilerChimney', 0.090, 0.082, 0.24, m['copper'], coll, (0, 0, 1.38), parent=root, segs=20)
    add_lathe('BoilerCap', [(0.155, 1.50), (0.135, 1.54), (0.065, 1.575), (0.018, 1.60)], m['brass'], coll, parent=root, segs=20)

    # Vertical Glass Sight Tube + BOTTOM-PIVOTED BoilerSightLiquid (scaleY 0.04..1.0 drains straight down!)
    sg_ang = math.radians(-140)
    sx, sy = math.cos(sg_ang) * 0.385, math.sin(sg_ang) * 0.385
    for sz, sname in [(0.34, 'SightElbowLow'), (0.78, 'SightElbowTop')]:
        ex, ey = math.cos(sg_ang) * 0.325, math.sin(sg_ang) * 0.325
        add_tube(sname, [(ex, ey, sz), (sx, sy, sz)], 0.026, m['brass'], coll, parent=root, segs=10)
        add_cyl(f'{sname}_Nut', 0.036, 0.036, 0.032, m['brass'], coll, (sx, sy, sz), parent=root, segs=6)
    sight_tube = add_cyl('BoilerSightTube', 0.028, 0.028, 0.42, m['glass'], coll, (sx, sy, 0.56), parent=root, segs=12)
    keep_separate.append(sight_tube)
    # Pivot cleanly at bottom interior (z=0.355), column extends 0 -> +0.405
    sight_liq = add_cyl('BoilerSightLiquid', 0.017, 0.017, 0.405, m['cider'], coll, (sx, sy, 0.355), parent=root, segs=10)
    for v in sight_liq.data.vertices:
        v.co.z += 0.2025
    keep_separate.append(sight_liq)

    # Pressure Relief Valve
    vx, vy, vz = -0.22, -0.06, 1.07
    add_cyl('BoilerReliefValve', 0.038, 0.032, 0.11, m['brass'], coll, (vx, vy, vz + 0.05), parent=root, segs=6)
    add_cyl('ReliefValveCap', 0.044, 0.026, 0.055, m['valve_red'], coll, (vx, vy, vz + 0.125), parent=root, segs=14)
    add_tube('ReliefVentPipe', [(vx, vy, vz + 0.07), (vx - 0.08, vy, vz + 0.08), (vx - 0.11, vy, vz + 0.01)], 0.012, m['copper'], coll, parent=root, segs=8)

    # Angled cast-brass dial housing — BoilerNeedle sits +14mm proud of BoilerDialFace!
    dial_grp = make_empty('BoilerDialHousing', coll, (0.0, -0.415, 0.52), parent=root)
    dial_grp.rotation_euler = (math.radians(-10), 0, 0)
    keep_separate.append(dial_grp)
    d_neck = add_cyl('BoilerDialNeck', 0.068, 0.068, 0.14, m['brass'], coll, (0, 0.065, 0), (math.pi * 0.5, 0, 0), parent=dial_grp, segs=16)
    d_rim = add_cyl('BoilerDialRim', 0.152, 0.140, 0.062, m['brass'], coll, (0, 0, 0), (math.pi * 0.5, 0, 0), parent=dial_grp, segs=28)
    merge_meshes_into('BoilerDialBrass', [d_neck, d_rim], dial_grp, coll, multi_mat=False)
    add_cyl('BoilerDialFace', 0.126, 0.126, 0.012, m['boiler_dial'], coll, (0, -0.028, 0), (math.pi * 0.5, 0, 0), parent=dial_grp, segs=28)
    bneedle = make_empty('BoilerNeedle', coll, (0, -0.048, 0), parent=dial_grp)
    bn_parts = [
        add_box('BoilerNeedleBar', (0.014, 0.008, 0.095), m['needle_red'], coll, (0, 0, 0.036), parent=bneedle),
        add_cyl('BoilerNeedleCap', 0.020, 0.018, 0.016, m['brass'], coll, (0, -0.004, 0), (math.pi * 0.5, 0, 0), parent=bneedle, segs=10),
    ]
    merge_meshes_into('BoilerNeedleMesh', bn_parts, bneedle, coll, multi_mat=True)

    # Curved brass gooseneck spigot + SpigotTip marker at exact outlet
    spigot = make_empty('BoilerSpigot', coll, (0, 0, 0), parent=root)
    add_cyl('SpigotFlange', 0.068, 0.056, 0.055, m['brass'], coll, (0.31, -0.09, 0.56), (0, math.pi * 0.5, math.radians(-20)), parent=spigot, segs=16)
    neck_pts = [(0.30 + (i / 16.0) * 0.58, -0.09 - (i / 16.0) * 0.25, 0.56 + math.sin((i / 16.0) * math.pi) * 0.24 - ((i / 16.0) ** 2) * 0.02) for i in range(17)]
    add_tube('SpigotGooseneck', neck_pts, 0.032, m['brass'], coll, parent=spigot, segs=14)
    add_lathe('SpigotNozzle', [(0.030, 0.0), (0.038, 0.018), (0.044, 0.042), (0.034, 0.062)], m['brass'], coll, (0.88, -0.34, 0.49), parent=spigot, segs=16)
    add_cyl('SpigotValveBody', 0.036, 0.036, 0.075, m['brass'], coll, (0.52, -0.19, 0.77), parent=spigot, segs=10)
    add_box('SpigotHandleA', (0.14, 0.022, 0.022), m['valve_red'], coll, (0.52, -0.19, 0.83), parent=spigot, bevel=0.006, segs=1)
    add_box('SpigotHandleB', (0.022, 0.14, 0.022), m['valve_red'], coll, (0.52, -0.19, 0.83), parent=spigot, bevel=0.006, segs=1)
    stip = make_empty('SpigotTip', coll, (0.88, -0.34, 0.49), parent=spigot)
    keep_separate.append(stip)

    # Upgradeable Helical Copper BoilerCoil (kept separate so upgrade toggles cleanly!)
    coil_pts = [(math.cos((i / 64.0) * 3.2 * 2.0 * math.pi - math.pi * 0.25) * 0.372,
                 math.sin((i / 64.0) * 3.2 * 2.0 * math.pi - math.pi * 0.25) * 0.372,
                 0.31 + (i / 64.0) * 0.32) for i in range(65)]
    coil = add_tube('BoilerCoil', coil_pts, 0.022, m['copper'], coll, parent=root, segs=8)
    keep_separate.append(coil)

    # Merge static boiler parts by material!
    merge_static_by_material(root, coll, {
        'MatHammeredCopper': 'BoilerCopperStatic',
        'MatAntiqueBrass': 'BoilerBrassStatic',
        'MatCastIron': 'BoilerIronStatic',
        'MatValveRed': 'BoilerValveRedStatic',
    }, exclude_objs=keep_separate)
    return root


# ---------------------------------------------------------------------------
# 6. BUILD COUNTER PROPS (v3: Individual Depletion Slots/Tiers + Merged Statics)
# ---------------------------------------------------------------------------

def build_counter_props(m, coll):
    root = make_empty('CounterProps', coll, (0, 0, 0))

    # --- A. Cup Rack (CupDispenser) w/ individual CupSlot_0..7 & TallCupSlot_0..3 ---
    rack = make_empty('CupDispenser', coll, (-2.74, 0.18, 0.0), parent=root)
    rack_cedar = [
        add_box('RackBase', (0.56, 0.40, 0.075), m['cedar'], coll, (0, 0, 0.0375), parent=rack, bevel=0.012, segs=1),
        add_box('RackBack', (0.54, 0.07, 1.24), m['cedar'], coll, (0, 0.16, 0.62), parent=rack, bevel=0.012, segs=1),
        add_box('RackSlat_L', (0.045, 0.28, 1.12), m['cedar'], coll, (-0.23, 0.03, 0.60), parent=rack, bevel=0.008, segs=1),
        add_box('RackSlat_R', (0.045, 0.28, 1.12), m['cedar'], coll, (0.23, 0.03, 0.60), parent=rack, bevel=0.008, segs=1),
    ]
    merge_meshes_into('CupRackCedarStatic', rack_cedar, rack, coll, multi_mat=False)
    rack_brass = []
    for bz in (0.28, 0.72):
        pts = [(math.cos(-math.pi * 0.85 + (i / 10.0) * math.pi * 0.70) * 0.24,
                math.sin(-math.pi * 0.85 + (i / 10.0) * math.pi * 0.70) * 0.22, bz) for i in range(11)]
        rack_brass.append(add_tube(f'RackStrap_{bz:.2f}', pts, 0.018, m['brass'], coll, parent=rack, segs=6))
    merge_meshes_into('CupRackBrassStatic', rack_brass, rack, coll, multi_mat=False)

    # Individual toggleable CupSlot_0..7 (single material per slot -> 8 draw calls instead of 16!)
    def _make_cup_slot(slot_name, r_bot, r_top, z, par):
        c_body = add_cyl(f'_{slot_name}_b', r_bot, r_top, 0.16, m['cup'], coll, (0, -0.02 if par == rack else 0.0, z + 0.08), parent=par, segs=18)
        c_rim = add_cyl(f'_{slot_name}_r', r_top + 0.006, r_top + 0.006, 0.020, m['cup'], coll, (0, -0.02 if par == rack else 0.0, z + 0.155), parent=par, segs=18)
        # Map rim UVs to cream top band of cup_nordic_albedo.jpg (v ~ 0.10)
        for poly in c_rim.data.polygons:
            for li in poly.loop_indices:
                c_rim.data.uv_layers.active.data[li].uv = (0.5, 0.10)
        return merge_meshes_into(slot_name, [c_body, c_rim], par, coll, multi_mat=False)

    for i in range(8):
        z = 0.08 + i * 0.095
        _make_cup_slot(f'CupSlot_{i}', 0.130 + i * 0.002, 0.164 + i * 0.002, z, rack)

    tall = make_empty('TallCupBonus', coll, (0, -0.02, 0.84), parent=rack)
    for i in range(4):
        _make_cup_slot(f'TallCupSlot_{i}', 0.145, 0.176, i * 0.095, tall)

    # AutoFeederArm merged into 1 single mesh!
    feeder = make_empty('AutoFeederArm', coll, (0.28, -0.02, 0.44), parent=rack)
    ring_pts = [(0.38 + math.cos(i / 12.0 * math.pi * 2) * 0.11, math.sin(i / 12.0 * math.pi * 2) * 0.11, 0.0) for i in range(13)]
    af_parts = [
        add_box('FeederPivot', (0.09, 0.09, 0.14), m['brass'], coll, (0, 0, 0), parent=feeder, bevel=0.01, segs=1),
        add_box('FeederBar', (0.34, 0.045, 0.042), m['brass'], coll, (0.17, 0, 0.01), parent=feeder, bevel=0.008, segs=1),
        add_tube('FeederRing', ring_pts, 0.016, m['brass'], coll, parent=feeder, segs=6),
    ]
    merge_meshes_into('AutoFeederArmMesh', af_parts, feeder, coll, multi_mat=False)

    # --- B. Faceted Glass Apothecary Jars w/ +6mm Label Clearance & Depletable Tiers ---
    def make_jar(name, loc, radius, height, lbl_mat, contents_fn):
        jr = make_empty(name, coll, loc, parent=root)
        prof = [
            (radius * 0.88, 0.0), (radius * 1.0, 0.03), (radius * 1.0, height * 0.78),
            (radius * 0.82, height * 0.88), (radius * 0.80, height * 0.96), (radius * 0.90, height * 1.0)
        ]
        g_body = add_lathe(f'_jg_{name}', prof, m['glass'], coll, parent=jr, segs=12, smooth=False)
        g_rim = add_cyl(f'_jr_{name}', radius * 0.91, radius * 0.91, 0.036, m['glass'], coll, (0, 0, height * 1.0), parent=jr, segs=12, smooth=False)
        merge_meshes_into(f'{name}_Glass', [g_body, g_rim], jr, coll, multi_mat=False)
        cork_prof = [
            (radius * 0.64, height * 0.90), (radius * 0.74, height * 1.02),
            (radius * 0.82, height * 1.07), (radius * 0.76, height * 1.15), (radius * 0.42, height * 1.18)
        ]
        add_lathe(f'{name}_Cork', cork_prof, m['cork'], coll, parent=jr, segs=16)
        # +6mm proud of outer glass radius!
        add_curved_label(f'{name}_Label', radius + 0.006, 74, height * 0.34, lbl_mat, coll, (0, 0, height * 0.40), parent=jr, segs=8)
        contents_fn(jr, radius, height)
        return jr

    # 1. JarMarshmallows: 4 bottom-to-top tiers MallowTier_0..3 (inset inside glass!)
    def fill_mallows(jr, r, h):
        rng = np.random.default_rng(10)
        for layer in range(4):
            bm = bmesh.new()
            cz = 0.055 + layer * 0.082
            for i in range(5):
                ang = (i / 5.0) * 2.0 * math.pi + layer * 0.6
                rr = (r - 0.08) * rng.uniform(0.65, 0.95)
                g = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.044, radius2=0.044, depth=0.068)
                bmesh.ops.rotate(bm, verts=g['verts'], matrix=Euler((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, 3.14))).to_matrix())
                bmesh.ops.translate(bm, vec=(math.cos(ang) * rr, math.sin(ang) * rr, cz), verts=g['verts'])
            finish_mesh(f'MallowTier_{layer}', bm, m['mallow'], coll, parent=jr, smooth=True)

    make_jar('JarMarshmallows', (-2.28, -0.44, 0.0), 0.21, 0.49, m['lbl_mallows'], fill_mallows)

    # 2. JarCinnamon: 3 distinct tiers CinnTier_0..2 (bundle groups inside jar!)
    def fill_cinnamon(jr, r, h):
        groups = [
            [(0.0, 0.0, 0.0), (0.045, 0.025, 0.08)],
            [(-0.048, 0.022, -0.06), (0.032, -0.046, 0.06)],
            [(-0.038, -0.042, 0.05), (0.052, -0.015, -0.05), (-0.01, 0.054, 0.04)],
        ]
        for ti, sticks in enumerate(groups):
            bm = bmesh.new()
            for (sx, sy, tilt) in sticks:
                g = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=7, radius1=0.023, radius2=0.024, depth=0.31)
                bmesh.ops.rotate(bm, verts=g['verts'], matrix=Euler((tilt, -tilt * 0.6, sx * 10)).to_matrix())
                bmesh.ops.translate(bm, vec=(sx, sy, 0.18), verts=g['verts'])
            finish_mesh(f'CinnTier_{ti}', bm, m['cinnamon'], coll, parent=jr, smooth=True)
        tw_pts = [(math.cos(i / 12.0 * math.pi * 2) * 0.088, math.sin(i / 12.0 * math.pi * 2) * 0.088, 0.18) for i in range(13)]
        add_tube('JarCinnamon_Twine', tw_pts, 0.008, m['twine'], coll, parent=jr, segs=5)

    make_jar('JarCinnamon', (-1.78, -0.46, 0.0), 0.17, 0.45, m['lbl_cinnamon'], fill_cinnamon)

    # 3. JarSpicedApple: 4 bottom-to-top apple slice tiers CiderTier_0..3!
    def fill_apple(jr, r, h):
        for ti in range(4):
            bm = bmesh.new()
            for sub in range(2):
                i = ti * 2 + sub
                cz = 0.048 + i * 0.038
                g = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=r - 0.055, radius2=r - 0.055, depth=0.024)
                bmesh.ops.rotate(bm, verts=g['verts'], matrix=Euler((0.16 * (1 if i % 2 == 0 else -1), 0.12 * math.sin(i), i * 0.7)).to_matrix())
                bmesh.ops.translate(bm, vec=(0.01 * math.cos(i), 0.01 * math.sin(i), cz), verts=g['verts'])
            finish_mesh(f'CiderTier_{ti}', bm, m['apple'], coll, parent=jr, smooth=True)

    make_jar('JarSpicedApple', (-1.30, -0.46, 0.0), 0.17, 0.45, m['lbl_cider'], fill_apple)

    # 4. CoinJar + floor-pivoted CoinStack (single merged mesh, origin at Blender z=0.035 => Three.js y=0.035!)
    cj = make_empty('CoinJar', coll, (2.58, -0.22, 0.0), parent=root)
    cj_prof = [(0.20, 0.0), (0.23, 0.03), (0.23, 0.46), (0.185, 0.52), (0.185, 0.57), (0.215, 0.60)]
    add_lathe('CoinJarGlass', cj_prof, m['glass'], coll, parent=cj, segs=12, smooth=False)
    add_cyl('CoinJarRim', 0.22, 0.22, 0.042, m['brass'], coll, (0, 0, 0.585), parent=cj, segs=14)
    # +6mm proud of CoinJar radius 0.23!
    add_curved_label('CoinJarLabel', 0.236, 74, 0.18, m['lbl_coins'], coll, (0, 0, 0.30), parent=cj, segs=8)
    cstack = make_empty('CoinStack', coll, (0, 0, 0.035), parent=cj)
    bm_coins = bmesh.new()
    for s_idx, (ox, oy, count) in enumerate([(0.0, 0.02, 7), (-0.072, -0.052, 5), (0.072, -0.048, 6), (0.01, -0.082, 4)]):
        for ci in range(count):
            g = bmesh.ops.create_cone(bm_coins, cap_ends=True, cap_tris=False, segments=10, radius1=0.055, radius2=0.055, depth=0.022)
            bmesh.ops.translate(bm_coins, vec=(ox + 0.008 * math.sin(ci * 2.1 + s_idx), oy + 0.008 * math.cos(ci * 1.7 + s_idx), 0.011 + ci * 0.026), verts=g['verts'])
    finish_mesh('CoinStackMesh', bm_coins, m['gold_coin'], coll, parent=cstack, smooth=True)

    # --- C. ServeTray (grate +8mm above basin; lips merged into 1 mesh!) ---
    tray = make_empty('ServeTray', coll, (0.0, -0.22, 0.0), parent=root)
    add_box('ServeTrayBasin', (1.16, 0.64, 0.032), m['tray_basin'], coll, (0, 0, 0.016), parent=tray)
    lips = [
        add_box('_tl_f', (1.26, 0.065, 0.054), m['steel'], coll, (0, -0.34, 0.027), parent=tray, bevel=0.012, segs=2),
        add_box('_tl_b', (1.26, 0.065, 0.054), m['steel'], coll, (0, 0.34, 0.027), parent=tray, bevel=0.012, segs=2),
        add_box('_tl_l', (0.065, 0.62, 0.054), m['steel'], coll, (-0.595, 0, 0.027), parent=tray, bevel=0.012, segs=2),
        add_box('_tl_r', (0.065, 0.62, 0.054), m['steel'], coll, (0.595, 0, 0.027), parent=tray, bevel=0.012, segs=2),
    ]
    merge_meshes_into('ServeTrayLip', lips, tray, coll, multi_mat=False)
    bm_g = bmesh.new()
    uv_g = bm_g.loops.layers.uv.verify()
    gf = bm_g.faces.new((bm_g.verts.new((-0.56, -0.31, 0.040)), bm_g.verts.new((0.56, -0.31, 0.040)),
                         bm_g.verts.new((0.56, 0.31, 0.040)), bm_g.verts.new((-0.56, 0.31, 0.040))))
    gf.loops[0][uv_g].uv = (0, 0); gf.loops[1][uv_g].uv = (1, 0)
    gf.loops[2][uv_g].uv = (1, 1); gf.loops[3][uv_g].uv = (0, 1)
    finish_mesh('ServeTrayGrate', bm_g, m['grate'], coll, (0, 0, 0), (0, 0, 0), tray, smooth=False)

    # --- D. Hero DrinkMug (base +4mm above grate at z=0.044; sleeve +5mm outside; liquid -8mm inside!) ---
    mug = make_empty('DrinkMug', coll, (0.0, -0.22, 0.044), parent=root)
    mug_prof = [(0.145, 0.0), (0.165, 0.025), (0.185, 0.14), (0.195, 0.31), (0.198, 0.39), (0.182, 0.405), (0.168, 0.385), (0.158, 0.09)]
    mb = add_lathe('_mb', mug_prof, m['ceramic'], coll, parent=mug, segs=26)
    h_pts = [(0.185 + math.cos(-math.pi * 0.48 + (i / 12.0) * math.pi * 0.96) * 0.135, 0.0,
              0.215 + math.sin(-math.pi * 0.48 + (i / 12.0) * math.pi * 0.96) * 0.125) for i in range(13)]
    mh = add_tube('_mh', h_pts, 0.028, m['ceramic'], coll, parent=mug, segs=10)
    merge_meshes_into('MugBody', [mb, mh], mug, coll, multi_mat=False)
    add_lathe('MugRim', [(0.172, 0.388), (0.198, 0.392), (0.202, 0.406), (0.178, 0.410)], m['ceramic_rim'], coll, parent=mug, segs=26)
    # Inset -8mm inside inner mug wall (0.168 -> 0.160)
    add_cyl('LiquidCocoa', 0.158, 0.160, 0.032, m['cocoa'], coll, (0, 0, 0.355), parent=mug, segs=22)
    add_cyl('LiquidCider', 0.158, 0.160, 0.032, m['cider'], coll, (0, 0, 0.355), parent=mug, segs=22)
    mlayer = make_empty('MarshmallowsLayer', coll, (0, 0, 0.375), parent=mug)
    bm_m = bmesh.new()
    for idx, (mx, my, mz) in enumerate([(-0.075, -0.04, 0.015), (0.068, -0.048, 0.022), (0.0, 0.065, 0.016),
                                        (-0.055, 0.055, 0.026), (0.072, 0.042, 0.022), (0.0, -0.01, 0.030), (-0.01, -0.078, 0.014)]):
        g = bmesh.ops.create_cone(bm_m, cap_ends=True, cap_tris=False, segments=8, radius1=0.041, radius2=0.041, depth=0.052)
        bmesh.ops.rotate(bm_m, verts=g['verts'], matrix=Euler((0.28 * math.sin(idx), 0.32 * math.cos(idx), idx * 0.9)).to_matrix())
        bmesh.ops.translate(bm_m, vec=(mx, my, mz), verts=g['verts'])
    finish_mesh('MarshmallowsPuffs', bm_m, m['mallow'], coll, parent=mlayer, smooth=True)
    add_cyl('CinnamonDust', 0.140, 0.118, 0.012, m['cinnamon'], coll, (0, 0, 0.398), parent=mug, segs=18)
    # KnitSleeve strictly >= +5mm outside MugBody!
    add_lathe('KnitSleeve', [(0.194, 0.09), (0.206, 0.115), (0.214, 0.21), (0.216, 0.295), (0.202, 0.315)],
              m['knit'], coll, parent=mug, segs=26, close_caps=False)

    # --- E. Tactile Choreography Props ---
    add_cyl('BrewPourStream', 0.018, 0.025, 0.46, m['pour'], coll, (-0.64, -0.10, 0.26), parent=root, segs=12)

    scoop = make_empty('MarshmallowScoop', coll, (0.24, -0.24, 0.59), parent=root)
    scoop.rotation_euler = (math.radians(-10), math.radians(-16), math.radians(14))
    scoop.scale = (1.22, 1.22, 1.22)
    bm_sc = bmesh.new()
    s_segs, r_in, r_out, slen = 10, 0.070, 0.086, 0.17
    f_in, f_out, b_in, b_out = [], [], [], []
    for i in range(s_segs + 1):
        a = -math.pi + (i / s_segs) * math.pi
        f_in.append(bm_sc.verts.new((-slen * 0.5, math.cos(a) * r_in, math.sin(a) * r_in)))
        f_out.append(bm_sc.verts.new((-slen * 0.5, math.cos(a) * r_out, math.sin(a) * r_out)))
        b_in.append(bm_sc.verts.new((slen * 0.5, math.cos(a) * r_in, math.sin(a) * r_in)))
        b_out.append(bm_sc.verts.new((slen * 0.5, math.cos(a) * r_out, math.sin(a) * r_out)))
    for i in range(s_segs):
        bm_sc.faces.new((f_out[i], f_out[i + 1], b_out[i + 1], b_out[i]))
        bm_sc.faces.new((b_in[i], b_in[i + 1], f_in[i + 1], f_in[i]))
        bm_sc.faces.new((b_out[i], b_out[i + 1], b_in[i + 1], b_in[i]))
    sc_parts = [
        finish_mesh('_sc_bowl', bm_sc, m['cedar'], coll, parent=scoop, smooth=True),
        add_cyl('_sc_h', 0.022, 0.030, 0.24, m['walnut'], coll, (0.20, 0, 0.015), (0, math.pi * 0.46, 0), parent=scoop, segs=12),
    ]
    bm_sm = bmesh.new()
    for i, (mx, my, mz) in enumerate([(-0.04, -0.02, -0.015), (0.03, 0.02, -0.01), (-0.01, 0.025, 0.015), (0.04, -0.02, 0.01)]):
        g = bmesh.ops.create_cone(bm_sm, cap_ends=True, cap_tris=False, segments=8, radius1=0.032, radius2=0.032, depth=0.042)
        bmesh.ops.rotate(bm_sm, verts=g['verts'], matrix=Euler((0.3 * i, 0.2, i)).to_matrix())
        bmesh.ops.translate(bm_sm, vec=(mx, my, mz), verts=g['verts'])
    sc_parts.append(finish_mesh('_sc_m', bm_sm, m['mallow'], coll, parent=scoop, smooth=True))
    merge_meshes_into('MarshmallowScoopMesh', sc_parts, scoop, coll, multi_mat=True)

    # --- F. BrewLeverStation (merged housing, LeverSignFace +6mm proud!) ---
    lstation = make_empty('BrewLeverStation', coll, (-0.92, -0.26, 0.0), parent=root)
    ls_static = [
        add_box('LeverHousing', (0.30, 0.36, 0.11), m['iron'], coll, (0, 0, 0.055), parent=lstation, bevel=0.022, segs=2),
        add_box('LeverSlotPlate', (0.075, 0.26, 0.018), m['brass'], coll, (0, 0, 0.112), parent=lstation, bevel=0.004, segs=1),
        add_box('LeverSignPost', (0.038, 0.030, 0.36), m['brass'], coll, (0, 0.14, 0.28), parent=lstation),
        add_box('LeverSignBack', (0.30, 0.032, 0.128), m['walnut'], coll, (0, 0.14, 0.51), parent=lstation, bevel=0.008, segs=1),
    ]
    for bx in (-0.11, 0.11):
        for by in (-0.13, 0.13):
            ls_static.append(add_cyl(f'_lb_{bx:.1f}_{by:.1f}', 0.016, 0.016, 0.025, m['brass'], coll, (bx, by, 0.112), parent=lstation, segs=6))
    merge_meshes_into('BrewLeverStationStatic', ls_static, lstation, coll, multi_mat=True)
    # +6mm proud of LeverSignBack front (0.124 -> 0.118)!
    add_uv_plane('LeverSignFace', 0.275, 0.106, m['lbl_lever'], coll, (0, 0.118, 0.51), parent=lstation)

    lever = make_empty('BrewLever', coll, (0, 0.0, 0.10), parent=lstation)
    lv_parts = [
        add_cyl('LeverArm', 0.024, 0.022, 0.36, m['brass'], coll, (0, -0.05, 0.18), (math.radians(-20), 0, 0), parent=lever, segs=12),
        add_cyl('LeverKnob', 0.048, 0.042, 0.14, m['walnut'], coll, (0, -0.115, 0.36), (0, math.pi * 0.5, 0), parent=lever, segs=14),
    ]
    merge_meshes_into('BrewLeverMesh', lv_parts, lever, coll, multi_mat=True)

    # --- G. HeaterUnit (merged static housing, HeaterNeedle +14mm proud of HeaterDial!) ---
    heater = make_empty('HeaterUnit', coll, (1.68, -0.04, 0.0), parent=root)
    h_static = [
        add_box('HeaterBase', (0.82, 0.62, 0.15), m['iron'], coll, (0, 0, 0.075), parent=heater, bevel=0.025, segs=2),
        add_cyl('HeaterGaugeBody', 0.285, 0.275, 0.23, m['brass'], coll, (-0.13, 0.04, 0.42), (math.pi * 0.5, 0, 0), parent=heater, segs=28),
        add_cyl('HeaterGaugeRim', 0.298, 0.292, 0.045, m['copper'], coll, (-0.13, -0.072, 0.42), (math.pi * 0.5, 0, 0), parent=heater, segs=28),
        add_box('CrankMount', (0.14, 0.30, 0.16), m['iron'], coll, (0.28, -0.05, 0.20), parent=heater, bevel=0.018, segs=2),
    ]
    for bx in (-0.34, 0.34):
        for by in (-0.24, 0.24):
            h_static.append(add_cyl(f'_hb_{bx:.1f}_{by:.1f}', 0.020, 0.020, 0.030, m['brass'], coll, (bx, by, 0.158), parent=heater, segs=6))
    merge_meshes_into('HeaterHousingStatic', h_static, heater, coll, multi_mat=True)
    add_cyl('HeaterDial', 0.242, 0.242, 0.015, m['heater_dial'], coll, (-0.13, -0.092, 0.42), (math.pi * 0.5, 0, 0), parent=heater, segs=32)

    hneedle = make_empty('HeaterNeedle', coll, (-0.13, -0.114, 0.42), parent=heater)
    hn_parts = [
        add_box('HeaterNeedleBar', (0.022, 0.010, 0.185), m['needle_red'], coll, (0, 0, 0.072), parent=hneedle),
        add_cyl('HeaterNeedleCap', 0.036, 0.032, 0.022, m['iron'], coll, (0, -0.005, 0), (math.pi * 0.5, 0, 0), parent=hneedle, segs=12),
    ]
    merge_meshes_into('HeaterNeedleMesh', hn_parts, hneedle, coll, multi_mat=True)

    crank = make_empty('HeaterCrank', coll, (0.28, -0.05, 0.22), parent=heater)
    cr_parts = [
        add_cyl('CrankArm', 0.030, 0.026, 0.38, m['brass'], coll, (0, -0.08, 0.18), (math.radians(-24), 0, 0), parent=crank, segs=12),
        add_lathe('CrankHandle', [(0.044, -0.10), (0.052, -0.05), (0.044, 0.0), (0.052, 0.05), (0.044, 0.10)],
                  m['walnut'], coll, (0, -0.16, 0.36), (0, math.pi * 0.5, 0), parent=crank, segs=14),
    ]
    merge_meshes_into('HeaterCrankMesh', cr_parts, crank, coll, multi_mat=True)

    # --- H. Woven SleeveBasket (merged basket + merged sleeves = 2 draw calls!) ---
    basket = make_empty('SleeveBasket', coll, (1.02, -0.44, 0.0), parent=root)
    b_parts = [
        add_box('_bb', (0.50, 0.36, 0.035), m['wicker'], coll, (0, 0, 0.018), parent=basket, bevel=0.008, segs=1),
        add_box('_bf', (0.50, 0.035, 0.21), m['wicker'], coll, (0, -0.17, 0.115), parent=basket, bevel=0.008, segs=1),
        add_box('_bk', (0.50, 0.035, 0.25), m['wicker'], coll, (0, 0.17, 0.135), parent=basket, bevel=0.008, segs=1),
        add_box('_bl', (0.035, 0.36, 0.22), m['wicker'], coll, (-0.24, 0, 0.12), parent=basket, bevel=0.008, segs=1),
        add_box('_br', (0.035, 0.36, 0.22), m['wicker'], coll, (0.24, 0, 0.12), parent=basket, bevel=0.008, segs=1),
        add_box('_bm', (0.52, 0.05, 0.03), m['cedar'], coll, (0, -0.17, 0.22), parent=basket, bevel=0.008, segs=1),
    ]
    merge_meshes_into('SleeveBasketBox', b_parts, basket, coll, multi_mat=True)
    sl_parts = [add_cyl(f'_fs_{i}', 0.072, 0.078, 0.23, m['knit'], coll, (sx, 0.0, 0.16), (0.08 * (i - 1), 0.1, 0), parent=basket, segs=16)
                for i, sx in enumerate((-0.12, 0.0, 0.12))]
    merge_meshes_into('FoldedSleeves', sl_parts, basket, coll, multi_mat=False)

    # Final pass: merge non-animated corks & tiny shared static meshes by material inside CounterProps!
    corks = [o for o in bpy.data.objects if o.name in ('JarMarshmallows_Cork', 'JarCinnamon_Cork', 'JarSpicedApple_Cork')]
    if len(corks) > 1:
        merge_meshes_into('JarsCorksStatic', corks, root, coll, multi_mat=False)

    return root


# ---------------------------------------------------------------------------
# 7. EXPORT, STATS, MANIFEST & RENDERS
# ---------------------------------------------------------------------------

def collect_hierarchy(root):
    objs = [root]
    for child in root.children:
        objs.extend(collect_hierarchy(child))
    return objs


def count_tris_and_meshes(objs):
    total_tris, mesh_count, prim_count = 0, 0, 0
    for o in objs:
        if o.type == 'MESH' and o.data:
            o.data.calc_loop_triangles()
            total_tris += len(o.data.loop_triangles)
            mesh_count += 1
            prim_count += max(1, len(o.data.materials))
    return total_tris, mesh_count, prim_count


def export_glb(root, filename):
    objs = collect_hierarchy(root)
    tris, meshes, prims = count_tris_and_meshes(objs)
    out_path = os.path.join(MODEL_DIR, filename)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = root

    window = bpy.context.window
    kwargs = dict(
        filepath=out_path,
        use_selection=True,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='JPEG',
        export_jpeg_quality=82,
    )
    if window:
        area = next((a for a in window.screen.areas if a.type == 'VIEW_3D'), None)
        region = next((r for r in area.regions if r.type == 'WINDOW'), None) if area else None
        if area:
            with bpy.context.temp_override(window=window, area=area, region=region, view_layer=bpy.context.view_layer, active_object=root, selected_objects=objs):
                bpy.ops.export_scene.gltf(**kwargs)
            return tris, meshes, prims, os.path.getsize(out_path)
    bpy.ops.export_scene.gltf(**kwargs)
    return tris, meshes, prims, os.path.getsize(out_path)


def to_three_pos(vec):
    return [round(float(vec.x), 3), round(float(vec.z), 3), round(float(-vec.y), 3)]


def setup_preview_lighting_and_render(scene, coll):
    world = bpy.data.worlds.new('WarmthWorld')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    if bg:
        bg.inputs['Color'].default_value = (0.14, 0.22, 0.34, 1.0)
        bg.inputs['Strength'].default_value = 0.85

    def add_light(name, ltype, energy, color, loc, rot=(0, 0, 0), size=1.0):
        ld = bpy.data.lights.new(name, ltype)
        ld.energy, ld.color = energy, color
        if ltype == 'AREA': ld.size = size
        lo = bpy.data.objects.new(name, ld); lo.location = loc; lo.rotation_euler = rot
        coll.objects.link(lo)

    add_light('KeyWarm', 'AREA', 210.0, (1.0, 0.78, 0.50), (-0.5, -2.5, 2.55), (math.radians(52), 0, math.radians(-10)), size=2.2)
    add_light('HeaterGlow', 'POINT', 45.0, (1.0, 0.62, 0.28), (1.75, -1.2, 1.25))
    add_light('SnowBack', 'SUN', 1.6, (0.64, 0.80, 1.0), (-1.5, 5.0, 4.0), (math.radians(-48), 0, math.radians(-15)))

    cam_d = bpy.data.cameras.new('GameCam')
    cam_d.sensor_fit, cam_d.sensor_height = 'VERTICAL', 24.0
    cam_d.lens = 12.0 / math.tan(math.radians(48.0 * 0.5))
    cam_o = bpy.data.objects.new('GameCam', cam_d)
    cam_o.location = (0.0, -5.15, 1.44)
    cam_o.rotation_euler = (Vector((0.0, 0.35, 0.80)) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
    coll.objects.link(cam_o); scene.camera = cam_o

    scene.render.engine = 'BLENDER_EEVEE'
    scene.view_settings.view_transform = 'AgX'
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.image_settings.file_format = 'PNG'
    main_png = os.path.join(ARTIFACT_DIR, 'blender_v3_main.png')
    scene.render.filepath = main_png
    bpy.ops.render.render(write_still=True)
    return main_png


def main():
    bpy.ops.wm.read_homefile(use_empty=True)
    scene = bpy.context.scene
    coll = bpy.data.collections.new('WarmthKiosk')
    scene.collection.children.link(coll)

    tex = _load_or_gen_textures()
    mats = build_materials(tex)

    shell_root = build_kiosk_shell(mats, coll)
    boiler_root = build_copper_boiler(mats, coll)
    props_root = build_counter_props(mats, coll)
    bpy.context.view_layer.update()

    st, sm, sp, sb = export_glb(shell_root, 'kiosk_shell.glb')
    bt, bm, bp, bb = export_glb(boiler_root, 'copper_boiler.glb')
    pt, pm, pp, pb = export_glb(props_root, 'counter_props.glb')

    main_png = setup_preview_lighting_and_render(scene, coll)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)

    key_nodes = [
        'KioskShell', 'ShellCedarStatic', 'ShellWalnutStatic', 'ShellBrassStatic',
        'SignPlaqueFace', 'WallRecipeBoard', 'WallSpecialBoard',
        'SideWindowLeft_Glass', 'SideWindowRight_Glass', 'FairyLights',
        'CopperBoiler', 'BoilerCopperStatic', 'BoilerBrassStatic', 'BoilerIronStatic',
        'BoilerDialFace', 'BoilerNeedle', 'BoilerCoil', 'BoilerSightTube', 'BoilerSightLiquid', 'SpigotTip',
        'CounterProps', 'CupDispenser', 'TallCupBonus', 'AutoFeederArm',
        'CupSlot_0', 'CupSlot_7', 'TallCupSlot_0', 'TallCupSlot_3',
        'JarMarshmallows', 'JarMarshmallows_Label', 'MallowTier_0', 'MallowTier_3',
        'JarCinnamon', 'JarCinnamon_Label', 'CinnTier_0', 'CinnTier_2',
        'JarSpicedApple', 'JarSpicedApple_Label', 'CiderTier_0', 'CiderTier_3',
        'CoinJar', 'CoinJarLabel', 'CoinStack',
        'ServeTray', 'ServeTrayGrate', 'DrinkMug', 'LiquidCocoa', 'LiquidCider',
        'MarshmallowsLayer', 'CinnamonDust', 'KnitSleeve',
        'BrewPourStream', 'MarshmallowScoop',
        'BrewLeverStation', 'BrewLever', 'LeverSignFace',
        'HeaterUnit', 'HeaterDial', 'HeaterNeedle', 'HeaterCrank',
        'SleeveBasket',
    ]
    manifest = {
        'stats': {
            'kiosk_shell.glb': {'tris': st, 'meshes': sm, 'prims': sp, 'bytes': sb},
            'copper_boiler.glb': {'tris': bt, 'meshes': bm, 'prims': bp, 'bytes': bb},
            'counter_props.glb': {'tris': pt, 'meshes': pm, 'prims': pp, 'bytes': pb},
            'total_tris': st + bt + pt,
            'total_meshes': sm + bm + pm,
            'total_prims': sp + bp + pp,
            'total_bytes': sb + bb + pb,
        },
        'render': main_png,
        'nodes': {n: to_three_pos(bpy.data.objects[n].matrix_world.translation) for n in key_nodes if n in bpy.data.objects},
    }
    with open(MANIFEST_PATH, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2)

    print("=== WARMTH-O-MATIC V3 BUILD SUMMARY ===")
    print(f"  kiosk_shell.glb:   {st:5d} tris | {sm:2d} meshes | {sp:2d} prims | {sb:,} bytes")
    print(f"  copper_boiler.glb: {bt:5d} tris | {bm:2d} meshes | {bp:2d} prims | {bb:,} bytes")
    print(f"  counter_props.glb: {pt:5d} tris | {pm:2d} meshes | {pp:2d} prims | {pb:,} bytes")
    print(f"  TOTAL:             {st+bt+pt:5d} tris | {sm+bm+pm:2d} meshes | {sp+bp+pp:2d} prims | {sb+bb+pb:,} bytes")
    print(f"  Manifest: {MANIFEST_PATH}")
    print(f"  Render:   {main_png}")


if __name__ == '__main__':
    main()
