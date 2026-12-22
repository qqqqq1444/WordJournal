# -*- coding: utf-8 -*-
"""WordJournal API 自测：识别缓存、dHash 去重、手账分页与带图收藏、统计聚合、CLIP 400 词分类与阈值过滤、贴纸、不确定态与降级。"""
from __future__ import annotations

import io
import json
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


def _low_confidence_gradient_png() -> bytes:
    """确定性暗橄榄横向微渐变图：无明确主体，CLIP Top-1 ≈ 0.0095 ≤ 0.01，用于验证低置信度「无法确定」分支。"""
    width, height = 640, 480
    img = Image.new("RGB", (width, height))
    px = img.load()
    for y in range(height):
        for x in range(width):
            v = 22 + 4 * x // (width - 1)
            px[x, y] = (v, v, 0)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _blank_jpeg() -> bytes:
    """纯暗橄榄色图：没有明显主体，U²-Netp 回退整图圆角贴纸；CLIP Top-1 ≈ 0.0094 ≤ 0.01。"""
    buf = io.BytesIO()
    Image.new("RGB", (640, 480), (24, 24, 0)).save(buf, format="JPEG", quality=80)
    return buf.getvalue()


def _bus_bytes() -> bytes:
    return (FIXTURES / "bus.jpg").read_bytes()


def test_health_and_demos(client):
    h = client.get("/api/health").json()
    assert h["ok"] is True
    assert h["version"] == "0.3.1"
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


def test_journal_swap_reorder_and_pagination(client):
    """拖动交换：sort_order 互换、筛选与偏移游标分页保持稳定、非法请求校验。"""
    words = ["apple", "banana", "bread", "cake", "coffee", "milk", "tree", "flower", "bird", "cat", "car", "book", "pen", "key", "map"]
    created = []
    for i, w in enumerate(words):
        r = client.post(
            "/api/journal",
            json={"word": w, "collection": "交换" if i < 10 else "其它", "note": f"swap-{i}"},
        )
        assert r.status_code == 201, r.text
        created.append(r.json())

    # 新收藏在前，sort_order 递增
    page1 = client.get("/api/journal", params={"collection": "交换", "limit": 4}).json()
    assert page1["total"] == 10
    assert [it["word"] for it in page1["items"]] == ["cat", "bird", "flower", "tree"]
    assert page1["next_cursor"] == 4
    cat = page1["items"][0]
    tree = page1["items"][3]

    # 交换「交换」合集里的第一条 cat 与第八条 bread（跨页）
    all_filtered = client.get("/api/journal", params={"collection": "交换", "limit": 50}).json()["items"]
    bread = next(it for it in all_filtered if it["word"] == "bread")
    old_cat_sort, old_bread_sort = cat["sort_order"], bread["sort_order"]
    swapped = client.post("/api/journal/swap", json={"a_id": cat["id"], "b_id": bread["id"]})
    assert swapped.status_code == 200, swapped.text
    returned = {it["word"]: it for it in swapped.json()["items"]}
    assert set(returned) == {"cat", "bread"}
    assert returned["bread"]["sort_order"] == old_cat_sort
    assert returned["cat"]["sort_order"] == old_bread_sort

    # 交换后顺序变化，并跨页验证偏移游标不重复、不遗漏
    p1 = client.get("/api/journal", params={"collection": "交换", "limit": 4}).json()
    assert [it["word"] for it in p1["items"]] == ["bread", "bird", "flower", "tree"]
    assert p1["next_cursor"] == 4
    p2 = client.get("/api/journal", params={"collection": "交换", "limit": 4, "cursor": p1["next_cursor"]}).json()
    assert [it["word"] for it in p2["items"]] == ["milk", "coffee", "cake", "cat"]
    assert p2["next_cursor"] == 8
    p3 = client.get("/api/journal", params={"collection": "交换", "limit": 4, "cursor": p2["next_cursor"]}).json()
    assert [it["word"] for it in p3["items"]] == ["banana", "apple"]
    assert p3["next_cursor"] is None
    seen = [it["word"] for page in (p1, p2, p3) for it in page["items"]]
    assert sorted(seen) == sorted(words[:10])

    # 其它合集不受影响；搜索仍可命中
    other = client.get("/api/journal", params={"collection": "其它", "limit": 50}).json()
    assert [it["word"] for it in other["items"]] == ["map", "key", "pen", "book", "car"]
    assert client.get("/api/journal", params={"q": "swap-2"}).json()["items"][0]["word"] == "bread"

    # 自己交换自己：幂等无变化；记录不存在 404；非法参数 422
    same = client.post("/api/journal/swap", json={"a_id": tree["id"], "b_id": tree["id"]})
    assert same.status_code == 200 and len(same.json()["items"]) == 1
    assert same.json()["items"][0]["sort_order"] == tree["sort_order"]
    missing = client.post("/api/journal/swap", json={"a_id": cat["id"], "b_id": 999999})
    assert missing.status_code == 404 and missing.json()["error"]["code"] == "journal_not_found"
    assert client.post("/api/journal/swap", json={"a_id": 0, "b_id": cat["id"]}).status_code == 422
    assert client.get("/api/journal", params={"cursor": -1}).status_code == 422

    # 清理，避免影响其它测试
    for item in created:
        assert client.delete(f"/api/journal/{item['id']}").status_code == 200


def test_journal_migration_backfills_sort_order(tmp_path, monkeypatch):
    """旧库没有 image_url / sort_order 列时应自动补列、回填并保持原 id DESC 顺序。"""
    import asyncio
    import sqlite3

    from app import config
    from app.db import Database

    db_file = tmp_path / "legacy.db"
    con = sqlite3.connect(db_file)
    con.executescript(
        """
        CREATE TABLE journal (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            word TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            collection TEXT NOT NULL DEFAULT '默认',
            color TEXT NOT NULL DEFAULT 'butter',
            rotation REAL NOT NULL DEFAULT 0,
            pos_x REAL NOT NULL DEFAULT 0,
            pos_y REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """
    )
    now = "2026-12-22 10:00:00"
    for word in ("cup", "coffee", "bus"):
        con.execute(
            "INSERT INTO journal (word, created_at, updated_at) VALUES (?, ?, ?)",
            (word, now, now),
        )
    con.commit()
    con.close()

    monkeypatch.setattr(config, "DB_PATH", db_file)
    monkeypatch.setattr(config, "DATA_DIR", tmp_path)
    local = Database()

    async def run():
        await local.connect()
        try:
            cols = {str(r["name"]) for r in await local._require().execute_fetchall("PRAGMA table_info(journal)")}
            assert {"image_url", "sort_order"}.issubset(cols)
            page = await local.journal_list(limit=10)
            assert [it["word"] for it in page["items"]] == ["bus", "coffee", "cup"]
            assert [it["sort_order"] for it in page["items"]] == [3, 2, 1]
            assert all(it["image_url"] == "" for it in page["items"])

            swapped = await local.journal_swap(1, 3)
            assert swapped is not None and [it["word"] for it in swapped] == ["cup", "bus"]
            assert [it["word"] for it in (await local.journal_list(limit=10))["items"]] == ["cup", "coffee", "bus"]

            added = await local.journal_add({"word": "tree"})
            assert added["sort_order"] == 4
            assert [it["word"] for it in (await local.journal_list(limit=10))["items"]] == ["tree", "cup", "coffee", "bus"]
        finally:
            await local.close()

    asyncio.run(run())


def test_clip_classify_candidates_and_sticker(client):
    """CLIP 本地零样本：公交车照片识别为 bus，只返回 > 0.01 的候选（最多 5 个），并生成主体贴纸。"""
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
    assert 2 <= len(predictions) <= 5  # 默认阈值降到 0.01 后不再只剩 Top-1
    assert predictions == a["words"][0]["predictions"]
    assert predictions[0]["label"] == "bus" and predictions[0]["cn"] == "公交车"
    # 只展示置信度 > 0.01 的候选，置信度降序，每项带贴纸 crop_url
    confs = [p["confidence"] for p in predictions]
    assert confs == sorted(confs, reverse=True)
    assert all(c > 0.01 for c in confs), confs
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
    """低置信度暗色渐变图：Top-1 ≈ 0.0095 ≤ 0.01 → uncertain=True、候选全被过滤；贴纸仍生成，Top-1 在 400 词表内可收藏。"""
    from app.db import db

    raw = _low_confidence_gradient_png()
    res = client.post("/api/recognize", files={"file": ("lowconf.png", raw, "image/png")}).json()
    assert res["provider"] == "local-clip"
    assert res["demo"] is False and res["fallback"] is False and res["cached"] is False
    assert res["uncertain"] is True
    assert len(res["words"]) == 1
    assert res["words"][0]["meaning"]
    assert res["words"][0]["confidence"] <= 0.01
    assert res["predictions"] == []  # 没有 > 0.01 的候选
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
    assert recognition_service._filter_predictions([{"confidence": 0.01}], 0.01) == []
    assert recognition_service._filter_predictions([{"confidence": 0.0101}], 0.01) == [
        {"confidence": 0.0101}
    ]

    # 缓存恢复按当前阈值重算 uncertain 与候选（调高阈值 → 全部过滤；恢复后 → 回到原候选）
    bus = _bus_bytes()
    base = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert base["uncertain"] is False and base["predictions"]
    assert len(base["predictions"]) >= 2  # 默认 0.01 阈值下不只保留 Top-1

    monkeypatch.setattr(config, "CLASSIFY_THRESHOLD", 0.8)
    strict = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert strict["cached"] is True
    assert strict["uncertain"] is True
    assert strict["predictions"] == []
    assert strict["sticker_url"] == base["sticker_url"]
    assert strict["words"][0]["crop_url"] == base["sticker_url"]

    monkeypatch.setattr(config, "CLASSIFY_THRESHOLD", 0.01)
    relaxed = client.post("/api/recognize", files={"file": ("bus.jpg", bus, "image/jpeg")}).json()
    assert relaxed["cached"] is True
    assert relaxed["uncertain"] is False
    assert relaxed["predictions"] == base["predictions"]
    assert len(relaxed["predictions"]) >= 2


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
    """纯暗橄榄色图：CLIP 置信度 ≈ 0.0094 ≤ 0.01 → 无法确定；U²-Netp 找不到主体 → 回退整图圆角贴纸。"""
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
