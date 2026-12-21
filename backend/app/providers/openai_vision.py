# -*- coding: utf-8 -*-
"""OpenAI 兼容视觉模型 Provider（可选，填 .env 后自动启用）。"""
from __future__ import annotations

import base64
import json
import re

import httpx

from .. import config
from .base import ProviderWord, VisionProvider

ALLOWED_CATEGORIES = {
    "food", "drink", "animal", "nature", "home", "tech", "transport",
    "clothing", "weather", "place", "school", "body", "object",
}

PROMPT = """你是英语单词贴纸助手。请识别图片中清晰可见、适合英语学习的物体，返回 JSON：
{"words":[{"word":"apple","ipa":"/ˈæpl/","meaning":"苹果","pos":"n.","example":"An apple a day keeps the doctor away.","category":"food","confidence":0.95,"bbox":[0.1,0.2,0.3,0.4]}]}
要求：
1. 6-10 个最常见的英文单词，小写单数优先；不要重复；
2. bbox 为 [x, y, w, h]，相对图片宽高归一化到 0-1；
3. category 只能取 food, drink, animal, nature, home, tech, transport, clothing, weather, place, school, body, object；
4. ipa 用国际音标，meaning 用简体中文，example 用简单英文例句；
5. 只返回 JSON，不要 markdown 代码块。"""


def _parse_json(content: str) -> dict:
    text = content.strip()
    text = re.sub(r"^```(?:json)?\s*", "", text)
    text = re.sub(r"\s*```$", "", text)
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start >= 0 and end > start:
            return json.loads(text[start : end + 1])
        raise


class OpenAICompatibleProvider(VisionProvider):
    name = "openai-compatible"
    is_mock = False

    async def recognize(
        self,
        image_bytes: bytes,
        image_hash: str,
        dhash: str,
        width: int,
        height: int,
    ) -> tuple[list[ProviderWord], bool]:
        b64 = base64.b64encode(image_bytes).decode("ascii")
        payload = {
            "model": config.VISION_MODEL,
            "messages": [
                {"role": "system", "content": "You are a precise visual vocabulary extractor. Reply with JSON only."},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": PROMPT},
                        {"type": "image_url", "image_url": {"url": f"data:image/webp;base64,{b64}"}},
                    ],
                },
            ],
            "temperature": 0.2,
            "max_tokens": 1400,
        }
        headers = {
            "Authorization": f"Bearer {config.VISION_API_KEY}",
            "Content-Type": "application/json",
        }
        url = f"{config.VISION_BASE_URL}/chat/completions"
        timeout = httpx.Timeout(config.VISION_TIMEOUT, connect=min(4.0, config.VISION_TIMEOUT))
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code == 400:
                # 部分兼容服务不支持 response_format，去掉后重试一次
                payload.pop("response_format", None)
                resp = await client.post(url, headers=headers, json=payload)
            resp.raise_for_status()
            data = resp.json()
        content = data["choices"][0]["message"]["content"]
        parsed = _parse_json(content)
        items = parsed.get("words", []) if isinstance(parsed, dict) else parsed
        out: list[ProviderWord] = []
        seen: set[str] = set()
        for i, item in enumerate(items if isinstance(items, list) else []):
            if not isinstance(item, dict):
                continue
            word = re.sub(r"[^a-zA-Z\- ]", "", str(item.get("word", ""))).strip().lower()
            if not word or word in seen:
                continue
            seen.add(word)
            cat = str(item.get("category", "object")).lower()
            if cat not in ALLOWED_CATEGORIES:
                cat = "object"
            bbox_raw = item.get("bbox", [])
            if isinstance(bbox_raw, (list, tuple)) and len(bbox_raw) == 4:
                bbox = [min(1.0, max(0.0, float(v))) for v in bbox_raw]
            else:
                col = i % 3
                row = (i // 3) % 3
                bbox = [0.08 + col * 0.3, 0.1 + row * 0.28, 0.24, 0.22]
            try:
                conf = min(0.99, max(0.5, float(item.get("confidence", 0.9))))
            except (TypeError, ValueError):
                conf = 0.9
            out.append(
                ProviderWord(
                    word=word,
                    bbox=bbox,
                    confidence=conf,
                    ipa=str(item.get("ipa", "")),
                    meaning=str(item.get("meaning", "")),
                    pos=str(item.get("pos", "")),
                    example=str(item.get("example", "")),
                    category=cat,
                )
            )
            if len(out) >= 12:
                break
        return out, False
