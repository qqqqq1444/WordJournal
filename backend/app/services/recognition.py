# -*- coding: utf-8 -*-
"""识别编排：精确哈希 → 感知哈希 → 示例图 / 本地分类 Provider → Top-5 结果 → 缓存落库。

识别链路：
1. SHA-256 精确缓存（无需解码，最快）；
2. Pillow 压缩 + dHash 近似去重（阈值 DHASH_MAX_DISTANCE，最近 200 条）；
3. 内置示例图按 SHA/dHash 匹配 mock_provider 返回 8 个演示词（demo=True）；
4. 其他图片走 active_provider()（auto：远程优先，其次本地 MobileNetV3 分类）；
5. _enrich 词条；分类结果不裁剪、不写 bbox，直接返回 Top-5 与置信度；
6. 置信度太低（top1 < CLASSIFY_THRESHOLD）标记 uncertain，前端显示「无法确定」，不硬猜；
7. save_processed 保存原图/缩略图；分类不再按 bbox 裁剪贴纸；
8. insert_recognition 写识别缓存；模型缺失/异常返回 fallback=True, words=[] 不落缓存。
"""
from __future__ import annotations

import json
import time
from typing import Any

from starlette.concurrency import run_in_threadpool

from .. import config
from ..db import db
from ..providers.base import ProviderWord, VisionProvider
from ..providers.local_classify import LocalClassifyProvider
from ..providers.mock import MockProvider
from ..providers.openai_vision import OpenAICompatibleProvider
from .hashing import sha256_bytes
from .images import ImageError, process_image, save_crops, save_processed

mock_provider = MockProvider()
_real_provider: VisionProvider | None = OpenAICompatibleProvider() if config.vision_configured() else None
_local_provider: VisionProvider | None = (
    LocalClassifyProvider() if config.CLASSIFY_MODEL_PATH.exists() else None
)


def active_provider() -> VisionProvider | None:
    if config.PROVIDER == "mock":
        return mock_provider
    if config.PROVIDER == "remote":
        return _real_provider
    if config.PROVIDER == "local":
        return _local_provider
    return _real_provider or _local_provider


def provider_info() -> dict[str, Any]:
    p = active_provider()
    if p is None:
        return {
            "provider": "unavailable",
            "mock": False,
            "model": config.CLASSIFY_MODEL_PATH.name,
            "vision_configured": config.vision_configured(),
        }
    if isinstance(p, LocalClassifyProvider):
        model = p.model_name
    elif isinstance(p, OpenAICompatibleProvider):
        model = config.VISION_MODEL
    else:
        model = ""
    return {
        "provider": p.name,
        "mock": p.is_mock,
        "model": model,
        "vision_configured": config.vision_configured(),
    }


def _is_classification(item: ProviderWord) -> bool:
    return bool(getattr(item, "predictions", None))


def _enrich(items: list[ProviderWord]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in items:
        word = item.word.strip().lower()
        if not word or word in seen:
            continue
        seen.add(word)
        base = db.get_word(word) or {}
        meaning = item.meaning or str(base.get("meaning", ""))
        # 分类结果（ImageNet 标签）不在 188 词 seed 词库中，但 meaning 已填中文，应保留而不丢弃。
        if not meaning and not _is_classification(item):
            continue
        predictions = getattr(item, "predictions", None) or []
        out.append(
            {
                "word": word,
                "ipa": item.ipa or str(base.get("ipa", "")),
                "meaning": meaning,
                "pos": item.pos or str(base.get("pos", "")),
                "example": item.example or str(base.get("example", "")),
                "category": item.category if item.category != "object" else str(base.get("category", "object")),
                "confidence": round(float(item.confidence), 3),
                "bbox": [round(float(v), 4) for v in item.bbox],
                "predictions": predictions,
            }
        )
    return out


def _row_to_response(
    row: dict[str, Any], *, cached: bool, fallback: bool, demo: bool | None, elapsed_ms: int
) -> dict[str, Any]:
    words = json.loads(row["result_json"])
    # 从缓存恢复时，Top-1 取首个词条，Top-5 取首个词条的 predictions。
    label = ""
    predictions: list[dict[str, Any]] = []
    uncertain = False
    if words:
        label = words[0]["word"]
        predictions = words[0].get("predictions", [])
        if predictions:
            top_conf = float(predictions[0].get("confidence", 0.0))
            uncertain = top_conf < float(config.CLASSIFY_THRESHOLD)
    return {
        "image_hash": row["image_hash"],
        "image_url": row["image_url"],
        "thumb_url": row["thumb_url"],
        "width": int(row["width"]),
        "height": int(row["height"]),
        "words": words,
        "label": label,
        "predictions": predictions,
        "uncertain": uncertain,
        "cached": cached,
        "fallback": fallback,
        "provider": row["provider"],
        "demo": bool(row["demo"]) if demo is None else demo,
        "elapsed_ms": elapsed_ms,
    }


async def recognize_bytes(data: bytes) -> dict[str, Any]:
    started = time.perf_counter()
    await db.log_event("scan")

    # 1) 精确哈希：无需解码图片，最快路径
    image_hash = sha256_bytes(data)
    row = await db.find_exact(image_hash)
    if row is not None:
        await db.touch_recognition(int(row["id"]))
        await db.log_event("cache_hit", {"type": "sha256"})
        return _row_to_response(
            row, cached=True, fallback=False, demo=None, elapsed_ms=int((time.perf_counter() - started) * 1000)
        )

    # 2) 解码压缩 + 感知哈希（Pillow 处理放线程池，避免阻塞事件循环）
    proc = await run_in_threadpool(process_image, data)
    similar = await db.find_similar(proc.dhash, config.DHASH_MAX_DISTANCE, config.PHASH_RECENT_LIMIT)
    if similar is not None:
        await db.touch_recognition(int(similar["id"]))
        await db.log_event("cache_hit", {"type": "dhash", "hash": similar["image_hash"]})
        return _row_to_response(
            similar, cached=True, fallback=False, demo=None,
            elapsed_ms=int((time.perf_counter() - started) * 1000),
        )

    # 3) 内置示例图走演示词条；其他图片一律走真实识别，不再伪造固定词
    demo_scene = mock_provider.match_demo(proc.sha256, proc.dhash)
    fallback = False
    demo = False
    if demo_scene is not None:
        provider_name = mock_provider.name
        items = mock_provider.scene_words(demo_scene, proc.sha256)
        demo = True
    else:
        provider = active_provider()
        provider_name = provider.name if provider is not None else "unavailable"
        if provider is None:
            fallback = True
            items = []
            await db.log_event("provider_error", {"error": "no provider available"})
        else:
            try:
                items, demo = await provider.recognize(
                    proc.webp, proc.sha256, proc.dhash, proc.width, proc.height
                )
            except Exception as exc:  # noqa: BLE001 - 失败要返回可读状态，不能回退固定词
                fallback = True
                items, demo = [], False
                await db.log_event(
                    "provider_error", {"error": str(exc)[:240], "provider": provider.name}
                )

    words = _enrich(items)

    # 分类结果：Top-1 与 Top-5 / 不确定态；不裁剪贴纸；ImageNet 标签按需写入词库以便收藏/词卡显示中文
    is_classify = any(_is_classification(it) for it in items)
    label = ""
    predictions: list[dict[str, Any]] = []
    uncertain = False
    if words:
        label = words[0]["word"]
        predictions = words[0].get("predictions", [])
        if predictions:
            top_conf = float(predictions[0].get("confidence", 0.0))
            uncertain = top_conf < float(config.CLASSIFY_THRESHOLD)

    await run_in_threadpool(save_processed, proc)
    image_url = f"/media/images/{proc.sha256}.webp"
    thumb_url = f"/media/thumbs/{proc.sha256}.webp"

    if fallback:
        # 模型缺失/推理失败：不落识别缓存，修好后同一张图可以重试
        await db.log_event("recognize", {"provider": provider_name, "fallback": True, "words": 0})
        return {
            "image_hash": proc.sha256,
            "image_url": image_url,
            "thumb_url": thumb_url,
            "width": proc.width,
            "height": proc.height,
            "words": [],
            "label": "",
            "predictions": [],
            "uncertain": False,
            "cached": False,
            "fallback": True,
            "provider": provider_name,
            "demo": False,
            "elapsed_ms": int((time.perf_counter() - started) * 1000),
        }

    # 分类标签（ImageNet-1k）写入词库，使手账/词卡能显示中文释义并支持收藏；
    # ImageNet 标签无音标/例句，对应字段为空；检测路径保持原有 upsert。
    for w in words:
        if w["word"] not in db.word_map:
            await db.upsert_word(
                w["word"], w["ipa"], w["meaning"], w["pos"], w["example"], w["category"]
            )

    # 分类不再按 bbox 裁剪贴纸（无有效 bbox）；检测路径保持 save_crops（会在 words 上原地写入 crop_url）。
    if not is_classify:
        await run_in_threadpool(save_crops, proc, words)

    await db.insert_recognition(
        image_hash=proc.sha256,
        dhash=proc.dhash,
        image_url=image_url,
        thumb_url=thumb_url,
        provider=provider_name,
        demo=demo,
        width=proc.width,
        height=proc.height,
        words=words,
    )
    await db.log_event("recognize", {"provider": provider_name, "fallback": fallback, "words": len(words)})
    return {
        "image_hash": proc.sha256,
        "image_url": image_url,
        "thumb_url": thumb_url,
        "width": proc.width,
        "height": proc.height,
        "words": words,
        "label": label,
        "predictions": predictions,
        "uncertain": uncertain,
        "cached": False,
        "fallback": fallback,
        "provider": provider_name,
        "demo": demo,
        "elapsed_ms": int((time.perf_counter() - started) * 1000),
    }


__all__ = ["recognize_bytes", "provider_info", "active_provider", "mock_provider", "ImageError"]
