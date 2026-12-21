# -*- coding: utf-8 -*-
"""Mock Provider：只服务内置示例场景图。

- 内置示例图按 SHA-256 / dHash 匹配，返回与画面呼应的 8 个词与 bbox；
- 其他图片不再返回固定演示词（真实识别交给本地 MobileNetV3 分类 / 远程 Provider）。
"""
from __future__ import annotations

import json
from pathlib import Path

from .. import config
from ..services.hashing import dhash_bytes, hamming_hex, sha256_bytes
from .base import ProviderWord, VisionProvider


class MockProvider(VisionProvider):
    name = "mock"
    is_mock = True

    def __init__(self) -> None:
        self.scenes: dict[str, dict] = {}
        self.demo_by_sha: dict[str, str] = {}
        self.demo_dhashes: dict[str, str] = {}

    async def init(self) -> None:
        if not config.DEMO_SCENES.exists():
            self.scenes = {"default": {"words": []}}
            return
        data = json.loads(config.DEMO_SCENES.read_text(encoding="utf-8"))
        self.scenes = data.get("scenes", {})
        for demo in data.get("demos", []):
            name = demo["name"]
            path = config.DEMO_DIR / demo.get("file", f"{name}.jpg")
            if not path.exists():
                continue
            raw = path.read_bytes()
            self.demo_by_sha[sha256_bytes(raw)] = name
            self.demo_dhashes[name] = dhash_bytes(raw)

    def match_demo(self, image_hash: str, dhash: str) -> str | None:
        """只匹配内置示例图：SHA 精确命中，或 dHash 极近（压缩/重编码后）。"""
        if image_hash in self.demo_by_sha:
            return self.demo_by_sha[image_hash]
        best_name = None
        best_dist = 4
        for name, h in self.demo_dhashes.items():
            dist = hamming_hex(dhash, h)
            if dist < best_dist:
                best_dist = dist
                best_name = name
        return best_name

    def scene_words(self, scene_name: str, image_hash: str) -> list[ProviderWord]:
        scene = self.scenes.get(scene_name) or {"words": []}
        out: list[ProviderWord] = []
        for i, item in enumerate(scene.get("words", [])):
            word = str(item["word"]).lower()
            bbox = [float(v) for v in item.get("bbox", [0.1, 0.1, 0.2, 0.2])]
            seed = int(image_hash[(i * 2) % 56 : (i * 2) % 56 + 2], 16) / 255.0
            conf = float(item.get("confidence", round(0.86 + seed * 0.12, 3)))
            out.append(ProviderWord(word=word, bbox=bbox, confidence=min(0.99, max(0.6, conf))))
        return out

    async def recognize(
        self,
        image_bytes: bytes,
        image_hash: str,
        dhash: str,
        width: int,
        height: int,
    ) -> tuple[list[ProviderWord], bool]:
        scene_name = self.match_demo(image_hash, dhash)
        if scene_name is None:
            # 显式 mock 模式也不伪造固定词：让前端展示「没有找到单词」
            return [], True
        return self.scene_words(scene_name, image_hash), True
