# -*- coding: utf-8 -*-
"""识别编排：精确哈希 → 感知哈希 → 示例图 / 本地 CLIP 分类 Provider → 候选与贴纸 → 缓存落库。

识别链路：
1. SHA-256 精确缓存（无需解码，最快）；
2. Pillow 压缩 + dHash 近似去重（阈值 DHASH_MAX_DISTANCE，最近 200 条）；
3. 内置示例图按 SHA/dHash 匹配 mock_provider 返回 8 个演示词（demo=True）；
4. 其他图片走 active_provider()（auto：远程优先，其次本地 CLIP ViT-B/32 零样本分类，400 常用词）；
5. _enrich 词条：分类结果取词表元数据（中文释义 / 音标 / 例句 / 分类），不写库；
6. 分类结果只保留置信度 > CLASSIFY_THRESHOLD 的最多 5 个候选；Top-1 ≤ 阈值标记 uncertain，
   前端显示「无法确定」；同时用 U²-Netp 抠出主体贴纸（找不到主体回退整图圆角贴纸）；
7. save_processed 保存原图/缩略图；检测/示例路径按 bbox 裁剪贴纸；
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
from ..providers.clip_classify import ClipClassifyProvider
from ..providers.mock import MockProvider
from ..providers.openai_vision import OpenAICompatibleProvider
from .hashing import sha256_bytes
from .images import ImageError, process_image, save_crops, save_processed
from .stickers import make_sticker, sticker_path

mock_provider = MockProvider()
_real_provider: VisionProvider | None = OpenAICompatibleProvider() if config.vision_configured() else None
_local_provider: VisionProvider | None = (
    ClipClassifyProvider()
    if (
        config.CLIP_MODEL_PATH.exists()
        and config.CLIP_EMBEDDINGS_PATH.exists()
        and config.CLIP_VOCAB_PATH.exists()
    )
    else None
)
MAX_PREDICTIONS = 5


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
            "model": config.CLIP_MODEL_PATH.name,
            "vision_configured": config.vision_configured(),
        }
    if isinstance(p, ClipClassifyProvider):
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
    return bool(getattr(item, "classification", False) or getattr(item, "predictions", None))


def _enrich(items: list[ProviderWord]) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in items:
        word = item.word.strip().lower()
        if not word or word in seen:
            continue
        seen.add(word)
        classification = _is_classification(item)
        base = db.get_word(word) or {}
        meaning = item.meaning or str(base.get("meaning", ""))
        if not meaning and not classification:
            continue
        predictions = [dict(p) for p in (getattr(item, "predictions", None) or [])]
        out.append(
            {
                "word": word,
                "ipa": item.ipa or str(base.get("ipa", "")),
                "meaning": meaning,
                "pos": item.pos or str(base.get("pos", "")),
                "example": item.example or str(base.get("example", "")),
                "category": item.category if item.category != "object" else str(base.get("category", "object")),
                "confidence": round(float(item.confidence), 4),
                "bbox": [round(float(v), 4) for v in item.bbox],
                "predictions": predictions,
                "classification": classification,
            }
        )
    return out


def _filter_predictions(predictions: list[dict[str, Any]], threshold: float) -> list[dict[str, Any]]:
    """只保留置信度 > 阈值 的候选（降序，最多 5 个）。"""
    kept = [
        dict(p)
        for p in predictions
        if isinstance(p, dict) and float(p.get("confidence", 0.0)) > threshold
    ]
    kept.sort(key=lambda p: float(p.get("confidence", 0.0)), reverse=True)
    return kept[:MAX_PREDICTIONS]


def _attach_sticker(words: list[dict[str, Any]], sticker_url: str) -> None:
    """把贴纸 URL 写入主词条 crop_url 与每个候选的 crop_url（保证只含 > 阈值的候选）。"""
    threshold = float(config.CLASSIFY_THRESHOLD)
    for w in words:
        if not w.get("classification"):
            continue
        kept = _filter_predictions(w.get("predictions") or [], threshold)
        for p in kept:
            p["crop_url"] = sticker_url
        w["predictions"] = kept
        w["crop_url"] = sticker_url


def _summarize(words: list[dict[str, Any]], threshold: float) -> tuple[str, list[dict[str, Any]], bool, str]:
    """从词条列表汇总 label / predictions / uncertain / sticker_url。"""
    if not words:
        return "", [], False, ""
    top = words[0]
    label = str(top.get("word", ""))
    predictions = top.get("predictions", []) or []
    classification = bool(top.get("classification"))
    if not classification:
        return label, predictions, False, ""
    sticker_url = str(top.get("crop_url", ""))
    kept = _filter_predictions(predictions, threshold)
    for p in kept:
        if not p.get("crop_url"):
            p["crop_url"] = sticker_url
    top["predictions"] = kept
    top_conf = float(top.get("confidence", 0.0))
    uncertain = top_conf <= threshold or not kept
    return label, kept, uncertain, sticker_url


def _row_to_response(
    row: dict[str, Any], *, cached: bool, fallback: bool, demo: bool | None, elapsed_ms: int
) -> dict[str, Any]:
    words = json.loads(row["result_json"])
    threshold = float(config.CLASSIFY_THRESHOLD)
    # 缓存恢复时按当前阈值重算候选与不确定态；分类结果同时恢复贴纸地址。
    for w in words:
        if not w.get("classification") and not w.get("predictions"):
            continue
        if w.get("classification") or row["provider"] == ClipClassifyProvider.name:
            w["classification"] = True
            if not w.get("crop_url"):
                path = sticker_path(str(row["image_hash"]))
                if path.exists():
                    w["crop_url"] = f"/media/stickers/{path.name}"
    label, predictions, uncertain, sticker_url = _summarize(words, threshold)
    return {
        "image_hash": row["image_hash"],
        "image_url": row["image_url"],
        "thumb_url": row["thumb_url"],
        "sticker_url": sticker_url,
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
            "sticker_url": "",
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

    is_classify = any(w.get("classification") for w in words)
    sticker_url = ""
    if is_classify and words:
        # U²-Netp 主体抠图贴纸（无主体时回退整图圆角贴纸），失败不阻断识别
        try:
            sticker_url = await run_in_threadpool(make_sticker, proc.webp, proc.sha256)
        except Exception as exc:  # noqa: BLE001
            sticker_url = ""
            await db.log_event("sticker_error", {"error": str(exc)[:240]})
        _attach_sticker(words, sticker_url)

    # 分类结果均来自 400 常用词表，无需 upsert；远程识别的新词按需写入词库以便收藏/词卡显示中文
    if not is_classify:
        for w in words:
            if w["word"] not in db.word_map:
                await db.upsert_word(
                    w["word"], w["ipa"], w["meaning"], w["pos"], w["example"], w["category"]
                )
        # 检测/示例路径按 bbox 裁剪贴纸（会在 words 上原地写入 crop_url）
        await run_in_threadpool(save_crops, proc, words)

    label, predictions, uncertain, sticker_url = _summarize(words, float(config.CLASSIFY_THRESHOLD))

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
        "sticker_url": sticker_url,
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
