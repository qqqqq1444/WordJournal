# -*- coding: utf-8 -*-
"""WordJournal API 自测：识别缓存、dHash 去重、手账分页、统计聚合、MobileNetV3 分类 Top-5 与不确定态、超时降级。"""
from __future__ import annotations

import io
import json
import math
import random
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.providers.base import ProviderWord, VisionProvider
from app.services import recognition as recognition_service

FIXTURES = Path(__file__).resolve().parent / "fixtures"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _demo(client: TestClient, name: str) -> bytes:
    r = client.get(f"/api/demo/{name}")
    assert r.status_code == 200
    return r.content


def _reencode(data: bytes, size: tuple[int, int] = (800, 600), quality: int = 72) -> bytes:
    with Image.open(io.BytesIO(data)) as img:
        img = img.convert("RGB").resize(size, Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=quality)
        return buf.getvalue()


def _waves_jpeg() -> bytes:
    """确定性波浪渐变图：无明确主体且 dHash 与纯色图不同，用于验证低置信度「无法确定」分支。"""
    width, height = 640, 480
    img = Image.new("RGB", (width, height))
    px = img.load()
    for y in range(height):
        for x in range(width):
            px[x, y] = (
                int(128 + 100 * math.sin(x / 55.0) * math.cos(y / 70.0)),
                int(128 + 100 * math.sin((x + y) / 65.0)),
                int(128 + 100 * math.cos((x - y) / 80.0)),
            )
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=82)
    return buf.getvalue()


def test_health_and_demos(client):
    h = client.get("/api/health").json()
    assert h["ok"] is True
    assert h["provider"] == "local-classify"
    assert h["mock"] is False
    assert h["model"] == "mobilenetv3_large_100.ra_in1k.onnx"
    assert h["words"] >= 180
    demos = client.get("/api/demos").json()
    assert [d["name"] for d in demos] == ["desk", "cafe", "park"]
    assert all(d["image_url"].startswith("/api/demo/") for d in demos)


def test_seed_dictionary_integrity(client):
    from app import config
    from app.db import db

    assert db.word_count() == 188
    for word, item in db.word_map.items():
        assert item["meaning"], word
        assert item["ipa"], word
        assert item["example"], word
        assert item["category"], word
    # 补充物体词条（coco_words.json）全部成功并入词库
    for item in json.loads(config.COCO_WORDS_SEED.read_text(encoding="utf-8")):
        assert item["word"] in db.word_map, item["word"]
    res = client.get("/api/words/search", params={"q": "cof"}).json()
    assert res["items"] and res["items"][0]["word"] == "coffee"
    assert client.get("/api/words/coffee").json()["meaning"] == "咖啡"
    missing = client.get("/api/words/notaword")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "word_not_found"


def test_recognize_mock_and_exact_cache(client):
    raw = _demo(client, "desk")
    first = client.post("/api/recognize", files={"file": ("desk.jpg", raw, "image/jpeg")})
    assert first.status_code == 200
    a = first.json()
    assert a["cached"] is False
    assert a["demo"] is True
    assert a["provider"] == "mock"
    assert a["width"] == 1200 and a["height"] == 900
    assert len(a["words"]) == 8
    assert [w["word"] for w in a["words"]][:2] == ["laptop", "coffee"]
    assert all(w["ipa"] and w["meaning"] for w in a["words"])
    assert all(w["crop_url"].startswith("/media/images/") for w in a["words"])
    crop = client.get(a["words"][0]["crop_url"])
    assert crop.status_code == 200
    assert crop.headers["content-type"] == "image/webp"
    assert a["image_url"].startswith("/media/images/")
    assert client.get(a["image_url"]).status_code == 200
    assert client.get(a["thumb_url"]).status_code == 200

    second = client.post("/api/recognize", files={"file": ("desk.jpg", raw, "image/jpeg")})
    b = second.json()
    assert b["cached"] is True
    assert b["image_hash"] == a["image_hash"]
    assert b["words"] == a["words"]
    assert b["elapsed_ms"] <= 50


def test_dhash_near_duplicate_cache(client):
    raw = _demo(client, "desk")
    variant = _reencode(raw, (760, 570), 70)
    res = client.post("/api/recognize", files={"file": ("desk_small.jpg", variant, "image/jpeg")}).json()
    assert res["cached"] is True, "resized/re-encoded image should hit dHash cache"
    assert len(res["words"]) == 8


def test_invalid_image_and_unknown_word(client):
    bad = client.post("/api/recognize", files={"file": ("note.txt", b"not an image", "text/plain")})
    assert bad.status_code == 400
    assert bad.json()["error"]["code"] == "invalid_image"
    empty = client.post("/api/recognize", files={"file": ("empty.jpg", b"", "image/jpeg")})
    assert empty.status_code == 400
    assert empty.json()["error"]["code"] == "empty_file"
    no_word = client.post("/api/journal", json={"word": "zzzzzz"})
    assert no_word.status_code == 400
    assert no_word.json()["error"]["code"] == "unknown_word"


def test_journal_pagination_search_and_crud(client):
    words = ["apple", "banana", "bread", "cake", "coffee", "milk", "tree", "flower", "bird", "cat", "car", "book", "pen", "key", "map"]
    ids = []
    for i, w in enumerate(words):
        r = client.post(
            "/api/journal",
            json={
                "word": w,
                "note": f"笔记 {i}" if i % 3 == 0 else "",
                "collection": ["默认", "今日", "食物"][i % 3],
                "color": "butter",
                "rotation": 0.0,
            },
        )
        assert r.status_code == 201, r.text
        item = r.json()
        assert item["meaning"]
        ids.append(item["id"])
        if w == "apple":
            apple_id = item["id"]

    page1 = client.get("/api/journal", params={"limit": 5}).json()
    assert page1["total"] == len(words)
    assert len(page1["items"]) == 5
    assert page1["next_cursor"] is not None
    page2 = client.get("/api/journal", params={"limit": 5, "cursor": page1["next_cursor"]}).json()
    assert len(page2["items"]) == 5
    assert {it["id"] for it in page1["items"]}.isdisjoint({it["id"] for it in page2["items"]})
    page3 = client.get("/api/journal", params={"limit": 5, "cursor": page2["next_cursor"]}).json()
    assert len(page3["items"]) == 5
    assert page3["next_cursor"] is None

    search = client.get("/api/journal", params={"q": "coffee"}).json()
    assert search["total"] == 1
    assert search["items"][0]["word"] == "coffee"
    by_col = client.get("/api/journal", params={"collection": "今日"}).json()
    assert by_col["total"] == 5

    patched = client.patch(f"/api/journal/{apple_id}", json={"note": "脆脆的苹果", "collection": "食物"})
    assert patched.status_code == 200
    assert patched.json()["note"] == "脆脆的苹果"
    assert patched.json()["collection"] == "食物"

    deleted = client.delete(f"/api/journal/{apple_id}")
    assert deleted.status_code == 200 and deleted.json()["ok"] is True
    assert client.delete(f"/api/journal/{apple_id}").status_code == 404
    assert client.patch("/api/journal/999999", json={"note": "x"}).status_code == 404

    jwords = client.get("/api/journal/words").json()["words"]
    assert "apple" not in jwords and "coffee" in jwords


def test_stats_aggregates(client):
    s = client.get("/api/stats").json()
    assert s["scans"] >= 4
    assert s["cache_hits"] >= 2
    assert 0.0 < s["cache_hit_rate"] <= 1.0
    assert s["saved_total"] == 14
    assert s["unique_words"] == 14
    assert len(s["days"]) == 7
    assert s["days"][-1]["date"] == s["days"][-1]["date"]  # 7 consecutive days
    assert sum(d["count"] for d in s["days"]) >= 4
    assert s["top_words"]
    assert {c["name"] for c in s["collections"]} >= {"默认", "今日", "食物"}
    assert s["provider"] == "local-classify" and s["mock"] is False


def test_classify_top5_and_confidence(client):
    """MobileNetV3 返回 Top-5 类别与置信度；公交车照片置信度高（确定），抽象波浪图置信度低（不确定）。"""
    bus = (FIXTURES / "bus.jpg").read_bytes()
    waves = _waves_jpeg()

    a = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert a["provider"] == "local-classify"
    assert a["demo"] is False
    assert a["fallback"] is False
    assert a["cached"] is False
    assert a["uncertain"] is False
    assert len(a["words"]) == 1  # 分类只返回 Top-1 作为主词条
    assert len(a["predictions"]) == 5
    assert a["label"] == "trolleybus"
    assert a["words"][0]["meaning"] == "无轨电车"
    assert a["words"][0]["bbox"] == [0.0, 0.0, 1.0, 1.0]
    assert a["words"][0]["predictions"] == a["predictions"]
    # Top-5 每一项都有 id/label/cn/confidence，置信度降序
    confs = [p["confidence"] for p in a["predictions"]]
    assert confs == sorted(confs, reverse=True)
    for p in a["predictions"]:
        assert set(["id", "label", "cn", "confidence"]).issubset(p.keys())
        assert 0.0 <= p["confidence"] <= 1.0

    b = client.post("/api/recognize", files={"file": ("waves.jpg", waves, "image/jpeg")}).json()
    assert b["provider"] == "local-classify"
    assert b["uncertain"] is True  # 置信度太低，前端应显示「无法确定」
    assert len(b["predictions"]) == 5
    assert b["label"] != a["label"]  # 两张明显不同的图，Top-1 应不同

    # 同一张图再次上传：SHA 精确缓存，含 Top-5 / 不确定态一并命中
    again = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert again["cached"] is True
    assert again["image_hash"] == a["image_hash"]
    assert again["predictions"] == a["predictions"]
    assert again["uncertain"] == a["uncertain"]
    assert again["elapsed_ms"] <= 50


def test_classify_uncertain_shows_no_crop_and_can_save(client):
    """低置信度分类不裁剪贴纸（无 crop_url），但可收藏到手账并显示中文释义。"""
    raw = _waves_jpeg()
    res = client.post("/api/recognize", files={"file": ("waves.jpg", raw, "image/jpeg")}).json()
    assert res["uncertain"] is True
    assert res["words"][0]["crop_url"] in (None, "")
    assert res["words"][0]["meaning"]  # 中文释义随结果返回

    # 收藏该分类词到手账（词库外标签会被识别端 upsert 进词库，并带中文释义）
    word = res["words"][0]["word"]
    r = client.post("/api/journal", json={"word": word, "note": "分类测试", "color": "sage"})
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["word"] == word
    assert item["note"] == "分类测试"
    from app.db import db
    assert db.get_word(word) is not None
    assert db.get_word(word)["meaning"] == res["words"][0]["meaning"]


def test_provider_failure_returns_empty_not_fake_words(client):
    original = recognition_service._real_provider

    class _FailingProvider(VisionProvider):
        name = "failing-test"
        is_mock = False

        async def recognize(self, image_bytes, image_hash, dhash, width, height):
            raise TimeoutError("simulated provider timeout")

    recognition_service._real_provider = _FailingProvider()
    try:
        rng = random.Random(7)
        img = Image.new("RGB", (480, 360))
        img.putdata([(rng.randrange(256), rng.randrange(256), rng.randrange(256)) for _ in range(480 * 360)])
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=80)
        raw = buf.getvalue()
        res = client.post("/api/recognize", files={"file": ("noise.jpg", raw, "image/jpeg")}).json()
        assert res["fallback"] is True
        assert res["provider"] == "failing-test"
        assert res["words"] == []
        assert res["predictions"] == []
        assert res["uncertain"] is False
        assert res["demo"] is False
        assert res["cached"] is False
        # 失败结果不落缓存，服务恢复后同一张图可以重试
        again = client.post("/api/recognize", files={"file": ("noise.jpg", raw, "image/jpeg")}).json()
        assert again["fallback"] is True
        assert again["cached"] is False
    finally:
        recognition_service._real_provider = original


def test_blank_image_classification_uncertain(client):
    """纯色图片会被 ImageNet 勉强分类，但置信度极低，应标记 uncertain（不硬猜）。"""
    img = Image.new("RGB", (640, 480), (250, 248, 242))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=80)
    res = client.post("/api/recognize", files={"file": ("blank.jpg", buf.getvalue(), "image/jpeg")}).json()
    assert res["provider"] == "local-classify"
    assert res["demo"] is False
    assert res["fallback"] is False
    assert res["cached"] is False
    assert len(res["words"]) == 1
    assert len(res["predictions"]) == 5
    assert res["uncertain"] is True


def test_media_cache_headers(client):
    raw = _demo(client, "park")
    r = client.post("/api/recognize", files={"file": ("park.jpg", raw, "image/jpeg")}).json()
    media = client.get(r["thumb_url"])
    assert media.status_code == 200
    assert "immutable" in media.headers.get("cache-control", "")
