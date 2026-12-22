# -*- coding: utf-8 -*-
"""视觉识别 Provider 抽象。"""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class ProviderWord:
    word: str
    bbox: list[float] = field(default_factory=lambda: [0.1, 0.1, 0.2, 0.2])
    confidence: float = 0.9
    ipa: str = ""
    meaning: str = ""
    pos: str = ""
    example: str = ""
    category: str = "object"
    predictions: list[dict[str, Any]] = field(default_factory=list)
    # 分类 Provider（如 CLIP 零样本）置 True：整图只有一个主词条，predictions 为候选类别
    classification: bool = False


class VisionProvider(ABC):
    name = "base"
    is_mock = False

    @abstractmethod
    async def recognize(
        self,
        image_bytes: bytes,
        image_hash: str,
        dhash: str,
        width: int,
        height: int,
    ) -> tuple[list[ProviderWord], bool]:
        """返回 (词条列表, 是否为示例场景)。失败时抛出异常，由上层降级。"""
        raise NotImplementedError
