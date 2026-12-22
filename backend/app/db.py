# -*- coding: utf-8 -*-
"""SQLite 数据层：词库、识别缓存、手账、事件统计。"""
from __future__ import annotations

import json
from datetime import datetime, timedelta
from typing import Any, Optional

import aiosqlite

from . import config
from .services.hashing import hamming_hex

SCHEMA = """
CREATE TABLE IF NOT EXISTS words (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    word TEXT NOT NULL UNIQUE COLLATE NOCASE,
    ipa TEXT NOT NULL DEFAULT '',
    meaning TEXT NOT NULL DEFAULT '',
    pos TEXT NOT NULL DEFAULT '',
    example TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'object'
);

CREATE VIRTUAL TABLE IF NOT EXISTS words_fts USING fts5(
    word, meaning, content='words', content_rowid='id', tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS words_ai AFTER INSERT ON words BEGIN
    INSERT INTO words_fts(rowid, word, meaning) VALUES (new.id, new.word, new.meaning);
END;
CREATE TRIGGER IF NOT EXISTS words_ad AFTER DELETE ON words BEGIN
    INSERT INTO words_fts(words_fts, rowid, word, meaning) VALUES('delete', old.id, old.word, old.meaning);
END;
CREATE TRIGGER IF NOT EXISTS words_au AFTER UPDATE ON words BEGIN
    INSERT INTO words_fts(words_fts, rowid, word, meaning) VALUES('delete', old.id, old.word, old.meaning);
    INSERT INTO words_fts(rowid, word, meaning) VALUES (new.id, new.word, new.meaning);
END;

CREATE TABLE IF NOT EXISTS recognitions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image_hash TEXT NOT NULL UNIQUE,
    dhash TEXT NOT NULL,
    image_url TEXT NOT NULL,
    thumb_url TEXT NOT NULL,
    provider TEXT NOT NULL,
    demo INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    result_json TEXT NOT NULL,
    hit_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    last_hit_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_recognitions_dhash ON recognitions(dhash);
CREATE INDEX IF NOT EXISTS idx_recognitions_id ON recognitions(id DESC);

CREATE TABLE IF NOT EXISTS journal (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    word TEXT NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    collection TEXT NOT NULL DEFAULT '默认',
    color TEXT NOT NULL DEFAULT 'butter',
    rotation REAL NOT NULL DEFAULT 0,
    pos_x REAL NOT NULL DEFAULT 0,
    pos_y REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_journal_created ON journal(id DESC);
CREATE INDEX IF NOT EXISTS idx_journal_word ON journal(word);
CREATE INDEX IF NOT EXISTS idx_journal_collection ON journal(collection);

CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    meta TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_kind_time ON events(kind, created_at);
"""


# 旧版 MobileNetV3 ImageNet-1k 分类器曾按需 upsert 的冷门类名；升级到 400 常用词后清理。
# 若旧手账仍引用其中某个词（如历史收藏的 "reflex camera"），则保留该词条以免破坏旧记录。
LEGACY_IMAGENET_WORDS = (
    "reflex camera",
    "harmonica",
    "marimba",
    "wig",
    "menu",
    "web site",
    "palace",
    "mosque",
    "dam",
    "bell cote",
    "wooden spoon",
    "pajama",
    "window screen",
    "mousetrap",
    "alp",
)


def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


class Database:
    def __init__(self) -> None:
        self.conn: Optional[aiosqlite.Connection] = None
        self.word_map: dict[str, dict[str, Any]] = {}

    # ------------------------------------------------------------------
    # 生命周期
    # ------------------------------------------------------------------
    async def connect(self) -> None:
        config.DATA_DIR.mkdir(parents=True, exist_ok=True)
        config.IMAGES_DIR.mkdir(parents=True, exist_ok=True)
        config.THUMBS_DIR.mkdir(parents=True, exist_ok=True)
        config.STICKERS_DIR.mkdir(parents=True, exist_ok=True)
        self.conn = await aiosqlite.connect(str(config.DB_PATH))
        self.conn.row_factory = aiosqlite.Row
        await self.conn.execute("PRAGMA journal_mode=WAL")
        await self.conn.execute("PRAGMA synchronous=NORMAL")
        await self.conn.execute("PRAGMA foreign_keys=ON")
        await self.conn.executescript(SCHEMA)
        await self.conn.commit()
        await self._migrate()
        await self._seed_words()
        await self._cleanup_legacy_words()
        await self._load_words()

    async def _migrate(self) -> None:
        """旧库迁移：为 journal 补 image_url / sort_order 列；清理旧 MobileNetV3 的失效识别缓存。"""
        conn = self._require()
        columns = {str(r["name"]) for r in await conn.execute_fetchall("PRAGMA table_info(journal)")}
        if "image_url" not in columns:
            await conn.execute("ALTER TABLE journal ADD COLUMN image_url TEXT NOT NULL DEFAULT ''")
        if "sort_order" not in columns:
            await conn.execute("ALTER TABLE journal ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0")
        # 旧记录按 id 回填，保持原先 id DESC（新的在前）的展示顺序；新记录取 MAX(sort_order)+1
        await conn.execute("UPDATE journal SET sort_order = id WHERE sort_order = 0")
        await conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_journal_sort ON journal(sort_order DESC, id DESC)"
        )
        # 旧版 ImageNet 分类缓存（无贴纸 / 旧标签语义）不再复用；示例场景缓存保留
        await conn.execute(
            "DELETE FROM recognitions WHERE demo = 0 AND provider = 'local-classify'"
        )
        await conn.commit()

    async def close(self) -> None:
        if self.conn is not None:
            await self.conn.close()
            self.conn = None

    def _require(self) -> aiosqlite.Connection:
        if self.conn is None:
            raise RuntimeError("database is not connected")
        return self.conn

    async def _seed_words(self) -> None:
        rows: list[tuple[str, str, str, str, str, str]] = []
        for path in (config.WORDS_SEED, config.COCO_WORDS_SEED, config.COMMON_WORDS_SEED):
            if not path.exists():
                continue
            seed = json.loads(path.read_text(encoding="utf-8"))
            for w in seed:
                if isinstance(w, dict) and w.get("word"):
                    rows.append(
                        (
                            str(w["word"]).strip().lower(),
                            str(w.get("ipa", "")),
                            str(w.get("meaning", "")),
                            str(w.get("pos", "")),
                            str(w.get("example", "")),
                            str(w.get("category", "object")),
                        )
                    )
        if not rows:
            return
        conn = self._require()
        await conn.executemany(
            """INSERT OR IGNORE INTO words (word, ipa, meaning, pos, example, category)
               VALUES (?, ?, ?, ?, ?, ?)""",
            rows,
        )
        await conn.execute("INSERT INTO words_fts(words_fts) VALUES('rebuild')")
        await conn.commit()

    async def _cleanup_legacy_words(self) -> None:
        """删除旧 ImageNet 冷词（未被手账引用、也不在 400 常用词表中的那些）。"""
        conn = self._require()
        marks = ",".join("?" for _ in LEGACY_IMAGENET_WORDS)
        await conn.execute(
            f"""DELETE FROM words WHERE word IN ({marks})
                AND word NOT IN (SELECT DISTINCT lower(word) FROM journal)""",
            LEGACY_IMAGENET_WORDS,
        )
        await conn.commit()

    async def _load_words(self) -> None:
        conn = self._require()
        rows = await conn.execute_fetchall("SELECT word, ipa, meaning, pos, example, category FROM words")
        self.word_map = {
            str(r["word"]).lower(): {
                "word": str(r["word"]).lower(),
                "ipa": r["ipa"],
                "meaning": r["meaning"],
                "pos": r["pos"],
                "example": r["example"],
                "category": r["category"],
            }
            for r in rows
        }

    # ------------------------------------------------------------------
    # 词库
    # ------------------------------------------------------------------
    def get_word(self, word: str) -> Optional[dict[str, Any]]:
        return self.word_map.get(word.strip().lower())

    def word_count(self) -> int:
        return len(self.word_map)

    async def upsert_word(
        self, word: str, ipa: str, meaning: str, pos: str, example: str, category: str
    ) -> None:
        """真实 Provider 返回词库外的新词时写入词库，保证手账可关联释义。"""
        key = word.strip().lower()
        if not key or key in self.word_map or not meaning:
            return
        conn = self._require()
        await conn.execute(
            """INSERT OR IGNORE INTO words (word, ipa, meaning, pos, example, category)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (key, ipa[:80], meaning[:200], pos[:24], example[:300], category[:24] or "object"),
        )
        await conn.commit()
        self.word_map[key] = {
            "word": key,
            "ipa": ipa[:80],
            "meaning": meaning[:200],
            "pos": pos[:24],
            "example": example[:300],
            "category": category[:24] or "object",
        }

    async def search_words(self, q: str, limit: int = 8) -> list[dict[str, Any]]:
        term = "".join(ch for ch in q.strip().lower() if ch.isalnum() or ch in "'-")
        if not term:
            return []
        conn = self._require()
        try:
            rows = await conn.execute_fetchall(
                """SELECT w.word, w.ipa, w.meaning, w.pos, w.example, w.category
                   FROM words_fts f JOIN words w ON w.id = f.rowid
                   WHERE words_fts MATCH ? ORDER BY rank LIMIT ?""",
                (f"{term}*", limit),
            )
        except Exception:
            rows = []
        if not rows:
            rows = await conn.execute_fetchall(
                """SELECT word, ipa, meaning, pos, example, category FROM words
                   WHERE word LIKE ? ORDER BY word LIMIT ?""",
                (f"{term}%", limit),
            )
        return [dict(r) for r in rows]

    # ------------------------------------------------------------------
    # 识别缓存与事件
    # ------------------------------------------------------------------
    async def log_event(self, kind: str, meta: Optional[dict[str, Any]] = None) -> None:
        conn = self._require()
        await conn.execute(
            "INSERT INTO events (kind, meta, created_at) VALUES (?, ?, ?)",
            (kind, json.dumps(meta or {}, ensure_ascii=False), _now()),
        )
        await conn.commit()

    async def find_exact(self, image_hash: str) -> Optional[dict[str, Any]]:
        conn = self._require()
        rows = await conn.execute_fetchall(
            "SELECT * FROM recognitions WHERE image_hash = ? LIMIT 1", (image_hash,)
        )
        return dict(rows[0]) if rows else None

    async def find_similar(
        self, dhash: str, max_distance: int, limit: int
    ) -> Optional[dict[str, Any]]:
        """只比对最近 N 条 dHash，避免全表扫描；命中返回最接近的一条。"""
        conn = self._require()
        rows = await conn.execute_fetchall(
            """SELECT id, image_hash, dhash, image_url, thumb_url, provider, demo,
                      width, height, result_json, hit_count, created_at, last_hit_at
               FROM recognitions ORDER BY id DESC LIMIT ?""",
            (limit,),
        )
        best = None
        best_dist = max_distance + 1
        for r in rows:
            dist = hamming_hex(dhash, r["dhash"])
            if dist < best_dist:
                best_dist = dist
                best = r
        return dict(best) if best is not None and best_dist <= max_distance else None

    async def touch_recognition(self, rec_id: int) -> None:
        conn = self._require()
        await conn.execute(
            "UPDATE recognitions SET hit_count = hit_count + 1, last_hit_at = ? WHERE id = ?",
            (_now(), rec_id),
        )
        await conn.commit()

    async def insert_recognition(
        self,
        *,
        image_hash: str,
        dhash: str,
        image_url: str,
        thumb_url: str,
        provider: str,
        demo: bool,
        width: int,
        height: int,
        words: list[dict[str, Any]],
    ) -> int:
        conn = self._require()
        cur = await conn.execute(
            """INSERT OR REPLACE INTO recognitions
               (image_hash, dhash, image_url, thumb_url, provider, demo, width, height,
                result_json, hit_count, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)""",
            (
                image_hash,
                dhash,
                image_url,
                thumb_url,
                provider,
                1 if demo else 0,
                width,
                height,
                json.dumps(words, ensure_ascii=False),
                _now(),
            ),
        )
        await conn.commit()
        return int(cur.lastrowid or 0)

    async def recognition_count(self) -> int:
        rows = await self._require().execute_fetchall("SELECT COUNT(*) AS c FROM recognitions")
        return int(rows[0]["c"]) if rows else 0

    # ------------------------------------------------------------------
    # 手账
    # ------------------------------------------------------------------
    _JOURNAL_SELECT = """
        SELECT j.id, j.word, COALESCE(w.ipa, '') AS ipa, COALESCE(w.meaning, '') AS meaning,
               COALESCE(w.pos, '') AS pos, COALESCE(w.example, '') AS example,
               COALESCE(w.category, 'object') AS category,
               j.image_url, j.note, j.collection, j.color, j.rotation, j.pos_x, j.pos_y, j.sort_order,
               j.created_at, j.updated_at
        FROM journal j LEFT JOIN words w ON w.word = j.word COLLATE NOCASE
    """

    async def journal_list(
        self,
        *,
        cursor: Optional[int] = None,
        limit: int = 12,
        q: str = "",
        collection: str = "",
    ) -> dict[str, Any]:
        conn = self._require()
        offset = max(0, int(cursor or 0))
        where = []
        params: list[Any] = []
        q = q.strip()
        if q:
            where.append("(j.word LIKE ? OR j.note LIKE ? OR j.collection LIKE ?)")
            like = f"%{q}%"
            params.extend([like, like, like])
        if collection.strip():
            where.append("j.collection = ?")
            params.append(collection.strip())
        clause = (" WHERE " + " AND ".join(where)) if where else ""
        total_rows = await conn.execute_fetchall(
            f"SELECT COUNT(*) AS c FROM journal j{clause}", params
        )
        total = int(total_rows[0]["c"]) if total_rows else 0
        rows = await conn.execute_fetchall(
            f"{self._JOURNAL_SELECT}{clause} ORDER BY j.sort_order DESC, j.id DESC LIMIT ? OFFSET ?",
            params + [limit + 1, offset],
        )
        items = [dict(r) for r in rows[:limit]]
        next_cursor = offset + limit if len(rows) > limit and items else None
        return {"items": items, "next_cursor": next_cursor, "total": total}

    async def journal_add(self, payload: dict[str, Any]) -> dict[str, Any]:
        conn = self._require()
        now = _now()
        word = str(payload["word"]).strip().lower()
        cur = await conn.execute(
            """INSERT INTO journal (word, image_url, note, collection, color, rotation, pos_x, pos_y,
                                    sort_order, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM journal), ?, ?)""",
            (
                word,
                str(payload.get("image_url", ""))[:300],
                str(payload.get("note", ""))[:500],
                (str(payload.get("collection", "默认")).strip() or "默认")[:32],
                str(payload.get("color", "butter"))[:16],
                float(payload.get("rotation", 0.0)),
                float(payload.get("pos_x", 0.0)),
                float(payload.get("pos_y", 0.0)),
                now,
                now,
            ),
        )
        await conn.commit()
        await self.log_event("save", {"word": word})
        rows = await conn.execute_fetchall(
            f"{self._JOURNAL_SELECT} WHERE j.id = ?", (cur.lastrowid,)
        )
        return dict(rows[0]) if rows else {}

    async def journal_update(self, item_id: int, fields: dict[str, Any]) -> Optional[dict[str, Any]]:
        conn = self._require()
        allowed = {"image_url", "note", "collection", "color", "rotation", "pos_x", "pos_y"}
        sets = []
        params: list[Any] = []
        for k, v in fields.items():
            if k not in allowed or v is None:
                continue
            if k == "image_url":
                v = str(v).strip()[:300]
            elif k == "note":
                v = str(v)[:500]
            elif k == "collection":
                v = (str(v).strip() or "默认")[:32]
            elif k == "color":
                v = str(v)[:16]
            else:
                v = float(v)
            sets.append(f"{k} = ?")
            params.append(v)
        if not sets:
            rows = await conn.execute_fetchall(f"{self._JOURNAL_SELECT} WHERE j.id = ?", (item_id,))
            return dict(rows[0]) if rows else None
        sets.append("updated_at = ?")
        params.append(_now())
        params.append(item_id)
        await conn.execute(f"UPDATE journal SET {', '.join(sets)} WHERE id = ?", params)
        await conn.commit()
        rows = await conn.execute_fetchall(f"{self._JOURNAL_SELECT} WHERE j.id = ?", (item_id,))
        return dict(rows[0]) if rows else None

    async def journal_swap(self, a_id: int, b_id: int) -> Optional[list[dict[str, Any]]]:
        """交换两条手账的展示位置（sort_order），单条 UPDATE 原子完成。"""
        conn = self._require()
        if a_id == b_id:
            item = await self.journal_get(a_id)
            return [item] if item else None
        rows = await conn.execute_fetchall(
            "SELECT id, sort_order FROM journal WHERE id IN (?, ?)", (a_id, b_id)
        )
        orders = {int(r["id"]): int(r["sort_order"]) for r in rows}
        if a_id not in orders or b_id not in orders:
            return None
        try:
            await conn.execute(
                """UPDATE journal
                   SET sort_order = CASE id WHEN ? THEN ? WHEN ? THEN ? END,
                       updated_at = ?
                   WHERE id IN (?, ?)""",
                (a_id, orders[b_id], b_id, orders[a_id], _now(), a_id, b_id),
            )
            await conn.commit()
        except Exception:
            await conn.rollback()
            raise
        swapped = await conn.execute_fetchall(
            f"{self._JOURNAL_SELECT} WHERE j.id IN (?, ?) ORDER BY j.sort_order DESC, j.id DESC",
            (a_id, b_id),
        )
        return [dict(r) for r in swapped]

    async def journal_delete(self, item_id: int) -> bool:
        conn = self._require()
        cur = await conn.execute("DELETE FROM journal WHERE id = ?", (item_id,))
        await conn.commit()
        if cur.rowcount:
            await self.log_event("delete", {"id": item_id})
            return True
        return False

    async def journal_get(self, item_id: int) -> Optional[dict[str, Any]]:
        rows = await self._require().execute_fetchall(
            f"{self._JOURNAL_SELECT} WHERE j.id = ?", (item_id,)
        )
        return dict(rows[0]) if rows else None

    async def journal_words(self) -> list[str]:
        rows = await self._require().execute_fetchall("SELECT DISTINCT word FROM journal ORDER BY word")
        return [str(r["word"]) for r in rows]

    # ------------------------------------------------------------------
    # 统计（全部聚合查询）
    # ------------------------------------------------------------------
    async def stats(self) -> dict[str, Any]:
        conn = self._require()

        async def scalar(sql: str, params: tuple = ()) -> int:
            rows = await conn.execute_fetchall(sql, params)
            return int(rows[0][0]) if rows and rows[0][0] is not None else 0

        scans = await scalar("SELECT COUNT(*) FROM events WHERE kind = 'scan'")
        cache_hits = await scalar("SELECT COUNT(*) FROM events WHERE kind = 'cache_hit'")
        saved_total = await scalar("SELECT COUNT(*) FROM journal")
        unique_words = await scalar("SELECT COUNT(DISTINCT word) FROM journal")
        recognitions = await scalar("SELECT COUNT(*) FROM recognitions")
        today = datetime.now().strftime("%Y-%m-%d")
        saves_today = await scalar(
            "SELECT COUNT(*) FROM events WHERE kind = 'save' AND created_at >= ?", (today + " 00:00:00",)
        )

        # 最近 7 天扫描量
        start_day = (datetime.now() - timedelta(days=6)).date()
        day_rows = await conn.execute_fetchall(
            """SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c
               FROM events WHERE kind = 'scan' AND created_at >= ?
               GROUP BY d""",
            (start_day.strftime("%Y-%m-%d") + " 00:00:00",),
        )
        counts = {str(r["d"]): int(r["c"]) for r in day_rows}
        weekday_cn = "一二三四五六日"
        days = []
        for i in range(7):
            day = start_day + timedelta(days=i)
            key = day.strftime("%Y-%m-%d")
            days.append({"date": key, "label": "周" + weekday_cn[day.weekday()], "count": counts.get(key, 0)})

        top_rows = await conn.execute_fetchall(
            """SELECT j.word AS word, COALESCE(w.meaning, '') AS meaning, COUNT(*) AS count
               FROM journal j LEFT JOIN words w ON w.word = j.word COLLATE NOCASE
               GROUP BY j.word ORDER BY count DESC, j.word ASC LIMIT 5"""
        )
        collections_rows = await conn.execute_fetchall(
            """SELECT collection AS name, COUNT(*) AS count FROM journal
               GROUP BY collection ORDER BY count DESC, collection ASC"""
        )

        return {
            "scans": scans,
            "cache_hits": cache_hits,
            "cache_hit_rate": round(cache_hits / scans, 4) if scans else 0.0,
            "saved_words": saved_total,
            "saved_total": saved_total,
            "unique_words": unique_words,
            "saves_today": saves_today,
            "recognitions": recognitions,
            "days": days,
            "top_words": [dict(r) for r in top_rows],
            "collections": [dict(r) for r in collections_rows],
        }


db = Database()
