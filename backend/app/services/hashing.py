# -*- coding: utf-8 -*-
"""图片哈希：SHA-256 精确去重 + 64 位 dHash 感知去重。"""
from __future__ import annotations

import hashlib

import numpy as np
from PIL import Image, ImageOps


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def dhash_image(image: Image.Image, hash_size: int = 8) -> str:
    """差异感知哈希（64 bit）：缩放为 9x8 灰度，比较相邻像素。"""
    img = ImageOps.exif_transpose(image).convert("L")
    img = img.resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    arr = np.asarray(img, dtype=np.int16)
    bits = (arr[:, 1:] > arr[:, :-1]).flatten()
    value = 0
    for bit in bits:
        value = (value << 1) | int(bool(bit))
    return f"{value:016x}"


def hamming_hex(a: str, b: str) -> int:
    try:
        return (int(a, 16) ^ int(b, 16)).bit_count()
    except (ValueError, TypeError):
        return 64


def dhash_bytes(data: bytes) -> str:
    import io

    with Image.open(io.BytesIO(data)) as img:
        return dhash_image(img)
