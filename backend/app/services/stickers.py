# -*- coding: utf-8 -*-
"""U²-Netp 主体抠图贴纸生成（ONNX，CPU）。

- 显着性分割权重：nfa04/u2netp-onnx 的 u2netp.onnx（Apache-2.0，约 4.57MB）
  输入 `input.1` [1,3,320,320]（RGB /255 → ImageNet mean/std），输出 7 个侧输出，
  取第一个融合输出 d0 做 min-max 归一化并放大到原图尺寸。
- 主体抠图：取 d0 > 0.5 的连通区域外包框 + 5% 外扩裁剪，alpha 平滑过渡，贴白色描边（高斯扩散 + 低阈值截断），
  输出透明底 RGBA WebP（最长边 512）。
- 回退：纯色 / 低对比度 / 主体太小或几乎铺满整图时，找不到明显主体 → 整图圆角贴纸（白边 + 透明圆角）。
- 文件按图片 SHA-256 命名写入 WJ_DATA_DIR/stickers/{sha}.webp，URL 为 /media/stickers/{sha}.webp，
  哈希不可变，可享 immutable 长缓存。
"""
from __future__ import annotations

import io
import os
import threading
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .. import config
from .images import _encode_webp

U2_SIZE = 320
STICKER_MAX = 512
STICKER_QUALITY = 88
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)

_session = None
_session_lock = threading.Lock()


def _ensure_session():
    global _session
    if _session is not None:
        return _session
    with _session_lock:
        if _session is None:
            import onnxruntime as ort  # 延迟导入

            if not config.U2NET_MODEL_PATH.exists():
                raise FileNotFoundError(f"U²-Netp 权重不存在：{config.U2NET_MODEL_PATH}")
            options = ort.SessionOptions()
            options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            _session = ort.InferenceSession(
                str(config.U2NET_MODEL_PATH), sess_options=options, providers=["CPUExecutionProvider"]
            )
        return _session


def _rounded_mask(size: tuple[int, int], radius: int) -> Image.Image:
    """超采样绘制圆角矩形蒙版（抗锯齿）。"""
    width, height = size
    scale = 4
    big = Image.new("L", (width * scale, height * scale), 0)
    ImageDraw.Draw(big).rounded_rectangle(
        (0, 0, width * scale - 1, height * scale - 1), radius=max(1, radius * scale), fill=255
    )
    return big.resize((width, height), Image.Resampling.LANCZOS)


def _whole_sticker(img: Image.Image) -> Image.Image:
    """整图圆角贴纸：白边 + 透明圆角 + 轻投影留给前端 CSS。"""
    width, height = img.size
    scale = min(1.0, STICKER_MAX / max(width, height))
    tw, th = max(24, round(width * scale)), max(24, round(height * scale))
    photo = img.resize((tw, th), Image.Resampling.LANCZOS)
    border = max(5, round(min(tw, th) * 0.035))
    radius = max(10, round(min(tw, th) * 0.10))
    cw, ch = tw + border * 2, th + border * 2
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    white = Image.new("RGBA", (cw, ch), (255, 255, 255, 255))
    canvas.paste(white, (0, 0), _rounded_mask((cw, ch), radius + border))
    canvas.paste(photo.convert("RGBA"), (border, border), _rounded_mask((tw, th), radius))
    return canvas


def _predict_mask(img: Image.Image) -> np.ndarray:
    session = _ensure_session()
    input_name = session.get_inputs()[0].name
    small = img.resize((U2_SIZE, U2_SIZE), Image.Resampling.BILINEAR)
    arr = (np.asarray(small, dtype=np.float32) / 255.0 - MEAN) / STD
    batch = arr.transpose(2, 0, 1)[None].astype(np.float32)
    outputs = session.run(None, {input_name: batch})
    return np.asarray(outputs[0][0, 0], dtype=np.float32)  # d0 融合输出


def _cutout_sticker(img: Image.Image) -> Image.Image | None:
    """主体抠图；找不到明显主体时返回 None 交给整图圆角贴纸。"""
    width, height = img.size
    raw = _predict_mask(img)
    raw_min, raw_max = float(raw.min()), float(raw.max())
    raw_range = raw_max - raw_min
    if raw_range < 0.25:  # 纯色 / 低对比度画面：没有可分的主体
        return None
    norm = (raw - raw_min) / raw_range
    fg = norm > 0.5
    coverage = float(fg.mean())
    if coverage < 0.02 or coverage > 0.94:
        return None
    ys, xs = np.where(fg)
    if xs.size == 0 or ys.size == 0:
        return None
    bx0, bx1 = float(xs.min()) / U2_SIZE, float(xs.max() + 1) / U2_SIZE
    by0, by1 = float(ys.min()) / U2_SIZE, float(ys.max() + 1) / U2_SIZE
    if (bx1 - bx0) * (by1 - by0) < 0.015:
        return None

    # 1) 平滑 alpha 并放大到原图尺寸
    mask = np.clip((norm - 0.08) / 0.72, 0.0, 1.0)
    mask_img = Image.fromarray((mask * 255).astype(np.uint8)).resize((width, height), Image.Resampling.BICUBIC)
    mask_img = mask_img.filter(ImageFilter.GaussianBlur(0.8))

    # 2) 按主体外包框外扩 5% 裁剪
    margin_x = max(0.025, 0.05 * (bx1 - bx0))
    margin_y = max(0.025, 0.05 * (by1 - by0))
    left = max(0, int((bx0 - margin_x) * width))
    top = max(0, int((by0 - margin_y) * height))
    right = min(width, int((bx1 + margin_x) * width))
    bottom = min(height, int((by1 + margin_y) * height))
    if right - left < 8 or bottom - top < 8:
        return None
    rgb = img.crop((left, top, right, bottom))
    alpha = mask_img.crop((left, top, right, bottom))
    cut = rgb.convert("RGBA")
    cut.putalpha(alpha)
    cw, ch = cut.size

    # 3) 白边：对 alpha 做高斯扩散 + 低阈值截断，得到贴合主体的圆润白边
    border = max(5, round(max(cw, ch) * 0.030))
    pad = border + 4
    base = Image.new("RGBA", (cw + pad * 2, ch + pad * 2), (0, 0, 0, 0))
    alpha_pad = Image.new("L", base.size, 0)
    alpha_pad.paste(alpha, (pad, pad))
    blur = np.asarray(alpha_pad.filter(ImageFilter.GaussianBlur(border * 1.0)), dtype=np.float32) / 255.0
    halo = np.clip((blur - 0.08) / 0.18, 0.0, 1.0)
    white = Image.new("RGBA", base.size, (255, 255, 255, 0))
    white.putalpha(Image.fromarray((halo * 255).astype(np.uint8)))
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    layer.paste(cut, (pad, pad), alpha)
    base.alpha_composite(white)
    base.alpha_composite(layer)

    # 4) 控制最长边
    base.thumbnail((STICKER_MAX, STICKER_MAX), Image.Resampling.LANCZOS)
    return base


def build_sticker(img: Image.Image) -> Image.Image:
    """生成 RGBA 贴纸；U²-Netp 推理失败 / 无主体时回退整图圆角贴纸。"""
    img = img.convert("RGB")
    if min(img.size) >= 16:
        try:
            sticker = _cutout_sticker(img)
            if sticker is not None:
                return sticker
        except Exception:  # noqa: BLE001 - 分割失败不应阻断识别，整图贴纸兜底
            pass
    return _whole_sticker(img)


def sticker_path(image_hash: str) -> Path:
    return config.STICKERS_DIR / f"{image_hash}.webp"


def make_sticker(image_bytes: bytes, image_hash: str) -> str:
    """生成并保存贴纸（幂等），返回 /media/stickers/{sha}.webp。"""
    config.STICKERS_DIR.mkdir(parents=True, exist_ok=True)
    target = sticker_path(image_hash)
    if target.exists() and target.stat().st_size > 0:
        return f"/media/stickers/{target.name}"
    with Image.open(io.BytesIO(image_bytes)) as source:
        sticker = build_sticker(source)
    data = _encode_webp(sticker, STICKER_QUALITY)
    tmp = target.with_name(f"{target.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_bytes(data)
    os.replace(tmp, target)
    return f"/media/stickers/{target.name}"
