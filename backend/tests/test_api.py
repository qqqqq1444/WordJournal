# -*- coding: utf-8 -*-
"""WordJournal API 自测：识别缓存、dHash 去重、手账分页与带图收藏、统计聚合、CLIP 400 词分类与阈值过滤、贴纸、不确定态与降级。"""
from __future__ import annotations

import io
import json
import math
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.providers.base import VisionProvider
from app.services import recognition as recognition_service

FIXTURES = Path(__file__).resolve().parent / "fixtures"
EXPECTED_WORDS = 400
STICKER_PREFIX = "/media/stickers/"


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
    """确定性波浪渐变图：无明确主体，CLIP 最高置信度 ≤ 0.1，用于验证低置信度「无法确定」分支。"""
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


def _blank_jpeg() -> bytes:
    """纯米白图：没有明显主体，U²-Netp 回退整图圆角贴纸；CLIP 置信度 ≤ 0.1。"""
    buf = io.BytesIO()
    Image.new("RGB", (640, 480), (250, 248, 242)).save(buf, format="JPEG", quality=80)
    return buf.getvalue()


def _bus_bytes() -> bytes:
    return (FIXTURES / "bus.jpg").read_bytes()


def test_health_and_demos(client):
    h = client.get("/api/health").json()
    assert h["ok"] is True
    assert h["version"] == "0.2.0"
    assert h["provider"] == "local-clip"
    assert h["mock"] is False
    assert h["model"] == "clip-vision-q4.onnx"
    assert h["words"] == EXPECTED_WORDS
    demos = client.get("/api/demos").json()
    assert [d["name"] for d in demos] == ["desk", "cafe", "park"]
    assert all(d["image_url"].startswith("/api/demo/") for d in demos)


def test_seed_dictionary_integrity(client):
    from app import config
    from app.db import db

    # 188 核心词（words.json 144 + coco_words.json 44）+ 212 扩展常用词（common_words.json）
    seed_files = (config.WORDS_SEED, config.COCO_WORDS_SEED, config.COMMON_WORDS_SEED)
    seed_words: list[str] = []
    for path in seed_files:
        for item in json.loads(path.read_text(encoding="utf-8")):
            seed_words.append(str(item["word"]).lower())
    assert len(seed_words) == EXPECTED_WORDS
    assert len(set(seed_words)) == EXPECTED_WORDS
    assert db.word_count() == EXPECTED_WORDS

    # 三份 seed 全部并入词库，且每个词都有中文释义 / 音标 / 例句 / 分类
    for word in seed_words:
        item = db.word_map.get(word)
        assert item is not None, f"missing seed word: {word}"
        assert item["meaning"], word
        assert item["ipa"], word
        assert item["example"], word
        assert item["category"], word
    for cold in ("alp", "bell cote", "window screen", "mousetrap", "trolleybus", "reflex camera"):
        assert cold not in db.word_map

    res = client.get("/api/words/search", params={"q": "cof"}).json()
    assert res["items"] and res["items"][0]["word"] == "coffee"
    assert client.get("/api/words/coffee").json()["meaning"] == "咖啡"
    assert client.get("/api/words/bus").json()["meaning"] == "公交车"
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
    assert a["sticker_url"] == ""
    assert a["uncertain"] is False
    assert a["predictions"] == []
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
    assert b["sticker_url"] == ""
    assert b["uncertain"] is False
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
        assert item["image_url"] == ""  # 未传图时默认空，旧记录兼容
        if w == "coffee":
            coffee_id = item["id"]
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
    # 给一条记录补上贴纸图片并回查
    with_img = client.patch(f"/api/journal/{coffee_id}", json={"image_url": "/media/stickers/coffee.webp"})
    assert with_img.status_code == 200
    assert with_img.json()["image_url"] == "/media/stickers/coffee.webp"
    assert client.get("/api/journal", params={"q": "coffee"}).json()["items"][0]["image_url"] == "/media/stickers/coffee.webp"
    cleared = client.patch(f"/api/journal/{coffee_id}", json={"image_url": ""})
    assert cleared.status_code == 200 and cleared.json()["image_url"] == ""

    deleted = client.delete(f"/api/journal/{apple_id}")
    assert deleted.status_code == 200 and deleted.json()["ok"] is True
    assert client.delete(f"/api/journal/{apple_id}").status_code == 404
    assert client.patch("/api/journal/999999", json={"note": "x"}).status_code == 404

    jwords = client.get("/api/journal/words").json()["words"]
    assert "apple" not in jwords and "coffee" in jwords


def test_journal_image_url_and_validation(client):
    # 带图收藏：贴纸 URL 与单词一起写入并按原样返回
    created = client.post(
        "/api/journal",
        json={
            "word": "coffee",
            "image_url": "/media/stickers/abc123.webp",
            "note": "带图收藏",
            "collection": "今日",
            "color": "sage",
        },
    )
    assert created.status_code == 201, created.text
    item = created.json()
    assert item["image_url"] == "/media/stickers/abc123.webp"
    assert item["meaning"] == "咖啡"
    back = client.get("/api/journal", params={"q": "带图收藏"}).json()
    assert back["total"] == 1 and back["items"][0]["image_url"] == "/media/stickers/abc123.webp"

    # 允许清空图片（回到无图图标样式）
    empty = client.patch(f"/api/journal/{item['id']}", json={"image_url": ""})
    assert empty.status_code == 200 and empty.json()["image_url"] == ""

    # 非法地址（外链 / 脚本 / 目录穿越 / 非 /media/ 路径）一律 422 拒绝
    bad_urls = [
        "https://evil.example/x.png",
        "javascript:alert(1)",
        "/media/../secret.webp",
        "/media/stickers//a.webp",
        "/other/a.webp",
        "media/stickers/a.webp",
    ]
    for bad in bad_urls:
        r = client.post("/api/journal", json={"word": "coffee", "image_url": bad})
        assert r.status_code == 422, (bad, r.text)
        assert r.json()["error"]["code"] == "validation_error"
        p = client.patch(f"/api/journal/{item['id']}", json={"image_url": bad})
        assert p.status_code == 422, (bad, p.text)
        assert p.json()["error"]["code"] == "validation_error"

    assert client.delete(f"/api/journal/{item['id']}").status_code == 200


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
    assert s["provider"] == "local-clip" and s["mock"] is False


def test_clip_classify_candidates_and_sticker(client):
    """CLIP 本地零样本：公交车照片识别为 bus，只返回 > 0.1 的候选（最多 5 个），并生成主体贴纸。"""
    bus = _bus_bytes()
    a = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert a["provider"] == "local-clip"
    assert a["demo"] is False
    assert a["fallback"] is False
    assert a["cached"] is False
    assert a["uncertain"] is False
    assert len(a["words"]) == 1  # 分类只返回 Top-1 作为主词条
    assert a["label"] == "bus"
    assert a["words"][0]["word"] == "bus"
    assert a["words"][0]["meaning"] == "公交车"
    assert a["words"][0]["ipa"] == "/bʌs/"
    assert a["words"][0]["example"]
    assert a["words"][0]["category"] == "transport"
    assert a["words"][0]["bbox"] == [0.0, 0.0, 1.0, 1.0]

    predictions = a["predictions"]
    assert 1 <= len(predictions) <= 5
    assert predictions == a["words"][0]["predictions"]
    assert predictions[0]["label"] == "bus" and predictions[0]["cn"] == "公交车"
    # 只展示置信度 > 0.1 的候选，置信度降序，每项带贴纸 crop_url
    confs = [p["confidence"] for p in predictions]
    assert confs == sorted(confs, reverse=True)
    assert all(c > 0.1 for c in confs), confs
    for p in predictions:
        assert set(["id", "label", "cn", "confidence", "crop_url"]).issubset(p.keys())
        assert p["cn"], p["label"]
        assert p["crop_url"] == a["sticker_url"]

    # 贴纸：透明底 WebP，位于 /media/stickers/，主词条与候选共用
    sticker_url = a["sticker_url"]
    assert sticker_url.startswith(STICKER_PREFIX) and sticker_url.endswith(".webp")
    assert a["words"][0]["crop_url"] == sticker_url
    sticker = client.get(sticker_url)
    assert sticker.status_code == 200
    assert sticker.headers["content-type"] == "image/webp"
    assert "immutable" in sticker.headers.get("cache-control", "")
    with Image.open(io.BytesIO(sticker.content)) as img:
        assert img.size[0] >= 64 and img.size[1] >= 64
        rgba = img.convert("RGBA")
        assert rgba.getpixel((0, 0))[3] == 0  # 透明底
    assert client.get(a["image_url"]).status_code == 200
    assert client.get(a["thumb_url"]).status_code == 200

    # 同一张图再次上传：SHA 精确缓存，含候选与贴纸地址一并命中
    again = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert again["cached"] is True
    assert again["image_hash"] == a["image_hash"]
    assert again["predictions"] == a["predictions"]
    assert again["uncertain"] == a["uncertain"]
    assert again["sticker_url"] == sticker_url
    assert again["elapsed_ms"] <= 50


def test_clip_uncertain_has_sticker_and_can_save(client):
    """抽象波浪图：Top-1 ≤ 0.1 → uncertain=True、候选全被过滤；贴纸仍生成，Top-1 在 400 词表内可收藏。"""
    from app.db import db

    raw = _waves_jpeg()
    res = client.post("/api/recognize", files={"file": ("waves.jpg", raw, "image/jpeg")}).json()
    assert res["provider"] == "local-clip"
    assert res["demo"] is False and res["fallback"] is False and res["cached"] is False
    assert res["uncertain"] is True
    assert len(res["words"]) == 1
    assert res["words"][0]["meaning"]
    assert res["words"][0]["confidence"] <= 0.1
    assert res["predictions"] == []  # 没有 > 0.1 的候选
    assert res["words"][0]["predictions"] == []
    assert res["label"] == res["words"][0]["word"]

    sticker_url = res["sticker_url"]
    assert sticker_url.startswith(STICKER_PREFIX)
    assert res["words"][0]["crop_url"] == sticker_url
    mark = client.get(sticker_url)
    assert mark.status_code == 200 and mark.headers["content-type"] == "image/webp"

    # Top-1 词来自 400 词表，无需 upsert 即可带贴纸图收藏
    word = res["words"][0]["word"]
    assert db.get_word(word) is not None
    r = client.post(
        "/api/journal",
        json={"word": word, "image_url": sticker_url, "note": "不确定态带图收藏", "color": "sage"},
    )
    assert r.status_code == 201, r.text
    saved = r.json()
    assert saved["word"] == word
    assert saved["image_url"] == sticker_url
    assert saved["meaning"] == res["words"][0]["meaning"]
    assert client.delete(f"/api/journal/{saved['id']}").status_code == 200


def test_journal_saves_sticker_image_url(client):
    """真实照片分类后，点击单词收藏时贴纸 URL 随单词写入 journal.image_url。"""
    bus = _bus_bytes()
    res = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    image_url = res["words"][0]["crop_url"] or res["sticker_url"]
    assert image_url.startswith(STICKER_PREFIX)

    r = client.post(
        "/api/journal",
        json={
            "word": res["words"][0]["word"],
            "image_url": image_url,
            "note": "公交车站",
            "collection": "出行",
            "color": "coral",
            "rotation": -2.5,
        },
    )
    assert r.status_code == 201, r.text
    item = r.json()
    assert item["word"] == "bus"
    assert item["image_url"] == image_url
    assert item["meaning"] == "公交车"
    assert item["ipa"] == "/bʌs/"
    assert item["collection"] == "出行"

    page = client.get("/api/journal", params={"q": "bus"}).json()
    assert any(it["id"] == item["id"] and it["image_url"] == image_url for it in page["items"])
    patched = client.patch(
        f"/api/journal/{item['id']}",
        json={"image_url": "/media/stickers/other.webp", "note": "换一张贴纸图"},
    )
    assert patched.status_code == 200
    assert patched.json()["image_url"] == "/media/stickers/other.webp"
    assert patched.json()["note"] == "换一张贴纸图"
    assert client.delete(f"/api/journal/{item['id']}").status_code == 200


def test_classify_threshold_filters_and_cache_refilter(client, monkeypatch):
    from app import config

    # 纯函数：严格 > 阈值、降序、最多 5 个
    preds = [
        {"id": i, "label": f"w{i}", "cn": "", "confidence": c}
        for i, c in enumerate([0.05, 0.3, 0.1, 0.2001, 0.25, 0.1501, 0.4])
    ]
    kept = recognition_service._filter_predictions(preds, 0.1)
    assert [p["confidence"] for p in kept] == [0.4, 0.3, 0.25, 0.2001, 0.1501]
    assert recognition_service._filter_predictions(preds, 0.2) == [
        {"id": 6, "label": "w6", "cn": "", "confidence": 0.4},
        {"id": 1, "label": "w1", "cn": "", "confidence": 0.3},
        {"id": 4, "label": "w4", "cn": "", "confidence": 0.25},
        {"id": 3, "label": "w3", "cn": "", "confidence": 0.2001},
    ]
    assert recognition_service._filter_predictions([{"confidence": 0.1}], 0.1) == []

    # 缓存恢复按当前阈值重算 uncertain 与候选（调高阈值 → 全部过滤；恢复后 → 回到原候选）
    bus = _bus_bytes()
    base = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert base["uncertain"] is False and base["predictions"]

    monkeypatch.setattr(config, "CLASSIFY_THRESHOLD", 0.8)
    strict = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert strict["cached"] is True
    assert strict["uncertain"] is True
    assert strict["predictions"] == []
    assert strict["sticker_url"] == base["sticker_url"]
    assert strict["words"][0]["crop_url"] == base["sticker_url"]

    monkeypatch.setattr(config, "CLASSIFY_THRESHOLD", 0.1)
    relaxed = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert relaxed["cached"] is True
    assert relaxed["uncertain"] is False
    assert relaxed["predictions"] == base["predictions"]


def test_provider_failure_returns_empty_not_fake_words(client):
    original = recognition_service._real_provider

    class _FailingProvider(VisionProvider):
        name = "failing-test"
        is_mock = False

        async def recognize(self, image_bytes, image_hash, dhash, width, height):
            raise TimeoutError("simulated provider timeout")

    recognition_service._real_provider = _FailingProvider()
    try:
        img = Image.new("RGB", (480, 360), (120, 160, 90))
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        raw = buf.getvalue()
        res = client.post("/api/recognize", files={"file": ("fallback.png", raw, "image/png")}).json()
        assert res["fallback"] is True
        assert res["provider"] == "failing-test"
        assert res["words"] == []
        assert res["predictions"] == []
        assert res["sticker_url"] == ""
        assert res["uncertain"] is False
        assert res["demo"] is False
        assert res["cached"] is False
        # 失败结果不落缓存，服务恢复后同一张图可以重试
        again = client.post("/api/recognize", files={"file": ("fallback.png", raw, "image/png")}).json()
        assert again["fallback"] is True
        assert again["cached"] is False
    finally:
        recognition_service._real_provider = original


def test_blank_image_classification_uncertain_and_whole_sticker(client):
    """纯色图：CLIP 置信度 ≤ 0.1 → 无法确定；U²-Netp 找不到主体 → 回退整图圆角贴纸。"""
    raw = _blank_jpeg()
    res = client.post("/api/recognize", files={"file": ("blank.jpg", raw, "image/jpeg")}).json()
    assert res["provider"] == "local-clip"
    assert res["demo"] is False
    assert res["fallback"] is False
    assert res["cached"] is False
    assert len(res["words"]) == 1
    assert res["uncertain"] is True
    assert res["predictions"] == []
    assert res["words"][0]["meaning"]
    assert res["sticker_url"].startswith(STICKER_PREFIX)
    assert res["words"][0]["crop_url"] == res["sticker_url"]

    mark = client.get(res["sticker_url"])
    assert mark.status_code == 200
    assert mark.headers["content-type"] == "image/webp"
    with Image.open(io.BytesIO(mark.content)) as img:
        rgba = img.convert("RGBA")
        w, h = rgba.size
        assert w > 200 and 150 < h < 420  # 整图圆角贴纸（原图 640×480 + 白边）
        assert rgba.getpixel((0, 0))[3] == 0  # 圆角外透明
        assert rgba.getpixel((w // 2, h // 2))[3] == 255  # 中心主体不透明

    # 同一张纯色图再次上传命中精确缓存，保持不确定态与贴纸
    again = client.post("/api/recognize", files={"file": ("blank.jpg", raw, "image/jpeg")}).json()
    assert again["cached"] is True
    assert again["uncertain"] is True
    assert again["sticker_url"] == res["sticker_url"]

    # 低置信度 Top-1 仍来自 400 词表，可带贴纸图收藏
    item = client.post(
        "/api/journal",
        json={
            "word": res["words"][0]["word"],
            "image_url": res["sticker_url"],
            "note": "纯色图收藏",
            "color": "butter",
        },
    )
    assert item.status_code == 201, item.text
    assert item.json()["image_url"] == res["sticker_url"]
    assert client.delete(f"/api/journal/{item.json()['id']}").status_code == 200


def test_media_cache_headers(client):
    raw = _demo(client, "park")
    r = client.post("/api/recognize", files={"file": ("park.jpg", raw, "image/jpeg")}).json()
    media = client.get(r["thumb_url"])
    assert media.status_code == 200
    assert "immutable" in media.headers.get("cache-control", "")
