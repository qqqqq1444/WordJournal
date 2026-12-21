# -*- coding: utf-8 -*-
"""图片校验、压缩与缩略图生成（Pillow，全部在本地完成）。"""
from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Any

from PIL import Image, ImageOps, UnidentifiedImageError

from .. import config
from .hashing import dhash_image, sha256_bytes


class ImageError(ValueError):
    """用户可读的图片错误。"""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class ProcessedImage:
    sha256: str
    dhash: str
    width: int
    height: int
    webp: bytes
    thumb_webp: bytes


def _flatten(img: Image.Image) -> Image.Image:
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (253, 248, 242))
        bg.paste(rgba, mask=rgba.split()[-1])
        return bg
    return img.convert("RGB")


def _encode_webp(img: Image.Image, quality: int) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=4)
    return buf.getvalue()


def process_image(data: bytes) -> ProcessedImage:
    """校验并压缩上传图片；不落盘，由调用方在未命中缓存时保存。"""
    if not data:
        raise ImageError("empty_file", "没有收到图片内容")
    if len(data) > config.MAX_UPLOAD_BYTES:
        limit_mb = config.MAX_UPLOAD_BYTES // (1024 * 1024)
        raise ImageError("too_large", f"图片太大了，请控制在 {limit_mb}MB 以内")

    sha = sha256_bytes(data)
    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()
        with Image.open(io.BytesIO(data)) as img:
            img = ImageOps.exif_transpose(img)
            img = _flatten(img)
            width, height = img.size
            if width < 24 or height < 24:
                raise ImageError("too_small", "图片太小啦，换一张清晰一点的吧")
            dhash = dhash_image(img)
            full = img.copy()
            full.thumbnail((config.MAX_IMAGE_EDGE, config.MAX_IMAGE_EDGE), Image.Resampling.LANCZOS)
            thumb = img.copy()
            thumb.thumbnail((config.THUMB_EDGE, config.THUMB_EDGE), Image.Resampling.LANCZOS)
            return ProcessedImage(
                sha256=sha,
                dhash=dhash,
                width=width,
                height=height,
                webp=_encode_webp(full, config.WEBP_QUALITY),
                thumb_webp=_encode_webp(thumb, 80),
            )
    except ImageError:
        raise
    except (UnidentifiedImageError, OSError, ValueError):
        raise ImageError("invalid_image", "这个文件不是有效的图片（支持 JPG / PNG / WebP）")


def save_processed(proc: ProcessedImage) -> None:
    """按哈希命名保存压缩图与缩略图，文件名不可变，便于长缓存。"""
    config.IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    config.THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    image_path = config.IMAGES_DIR / f"{proc.sha256}.webp"
    thumb_path = config.THUMBS_DIR / f"{proc.sha256}.webp"
    if not image_path.exists():
        image_path.write_bytes(proc.webp)
    if not thumb_path.exists():
        thumb_path.write_bytes(proc.thumb_webp)


def save_crops(proc: ProcessedImage, words: list[dict[str, Any]]) -> None:
    """按检测 bbox 裁剪贴纸图，写入 /media/images/{sha}_c{i}.webp。"""
    if not words:
        return
    config.IMAGES_DIR.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(proc.webp)) as source:
        img = source.convert("RGB")
    width, height = img.size
    for index, item in enumerate(words):
        bbox = item.get("bbox")
        if not isinstance(bbox, (list, tuple)) or len(bbox) != 4:
            continue
        try:
            x, y, box_w, box_h = (float(v) for v in bbox)
        except (TypeError, ValueError):
            continue
        if box_w <= 0 or box_h <= 0:
            continue
        pad_x, pad_y = box_w * 0.08, box_h * 0.08
        left = max(0, int((x - pad_x) * width))
        top = max(0, int((y - pad_y) * height))
        right = min(width, int((x + box_w + pad_x) * width))
        bottom = min(height, int((y + box_h + pad_y) * height))
        if right - left < 4 or bottom - top < 4:
            continue
        crop = img.crop((left, top, right, bottom))
        if min(crop.size) < 96:
            ratio = 96 / max(1, min(crop.size))
            crop = crop.resize(
                (max(96, int(crop.width * ratio)), max(96, int(crop.height * ratio))),
                Image.Resampling.LANCZOS,
            )
        crop.thumbnail((512, 512), Image.Resampling.LANCZOS)
        name = f"{proc.sha256}_c{index}.webp"
        (config.IMAGES_DIR / name).write_bytes(_encode_webp(crop, 82))
        item["crop_url"] = f"/media/images/{name}"
