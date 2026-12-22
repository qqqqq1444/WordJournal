# -*- coding: utf-8 -*-
"""API 数据结构。"""
from __future__ import annotations

from typing import Any, Optional

from pydantic import BaseModel, Field, field_validator


def _clean_media_url(value: str) -> str:
    """手账贴纸地址只允许空或本站 /media/ 下的相对路径。"""
    cleaned = (value or "").strip()
    if not cleaned:
        return ""
    if (
        len(cleaned) > 300
        or not cleaned.startswith("/media/")
        or ".." in cleaned
        or "\\" in cleaned
        or "//" in cleaned
    ):
        raise ValueError("image_url 仅支持本站 /media/ 下的图片地址")
    return cleaned


class WordOut(BaseModel):
    word: str
    ipa: str = ""
    meaning: str = ""
    pos: str = ""
    example: str = ""
    category: str = "object"
    confidence: float = 0.9
    bbox: list[float] = Field(default_factory=lambda: [0.1, 0.1, 0.2, 0.2])
    crop_url: str = ""
    predictions: list["Prediction"] = Field(default_factory=list)


class Prediction(BaseModel):
    id: int
    label: str
    cn: str = ""
    confidence: float = 0.0
    crop_url: str = ""


class RecognizeOut(BaseModel):
    image_hash: str
    image_url: str
    thumb_url: str
    sticker_url: str = ""
    width: int
    height: int
    words: list[WordOut]
    label: str = ""
    predictions: list[Prediction] = Field(default_factory=list)
    uncertain: bool = False
    cached: bool = False
    fallback: bool = False
    provider: str = "mock"
    demo: bool = False
    elapsed_ms: int = 0


class HealthOut(BaseModel):
    ok: bool
    app: str
    version: str
    provider: str
    mock: bool
    model: str
    vision_configured: bool
    tts: str
    words: int


class DemoOut(BaseModel):
    name: str
    title: str
    subtitle: str
    image_url: str


class JournalIn(BaseModel):
    word: str = Field(min_length=1, max_length=64)
    image_url: str = Field(default="", max_length=300)
    note: str = Field(default="", max_length=500)
    collection: str = Field(default="默认", max_length=32)
    color: str = Field(default="butter", max_length=16)
    rotation: float = 0.0
    pos_x: float = 0.0
    pos_y: float = 0.0

    @field_validator("image_url")
    @classmethod
    def _check_image_url(cls, value: str) -> str:
        return _clean_media_url(value)


class JournalUpdate(BaseModel):
    image_url: Optional[str] = Field(default=None, max_length=300)
    note: Optional[str] = Field(default=None, max_length=500)
    collection: Optional[str] = Field(default=None, max_length=32)
    color: Optional[str] = Field(default=None, max_length=16)
    rotation: Optional[float] = None
    pos_x: Optional[float] = None
    pos_y: Optional[float] = None

    @field_validator("image_url")
    @classmethod
    def _check_image_url(cls, value: Optional[str]) -> Optional[str]:
        return None if value is None else _clean_media_url(value)


class JournalItemOut(BaseModel):
    id: int
    word: str
    ipa: str = ""
    meaning: str = ""
    pos: str = ""
    example: str = ""
    category: str = "object"
    image_url: str = ""
    note: str = ""
    collection: str = "默认"
    color: str = "butter"
    rotation: float = 0.0
    pos_x: float = 0.0
    pos_y: float = 0.0
    sort_order: int = 0
    created_at: str
    updated_at: str


class JournalSwapIn(BaseModel):
    a_id: int = Field(ge=1)
    b_id: int = Field(ge=1)


class JournalSwapOut(BaseModel):
    items: list[JournalItemOut]


class JournalPageOut(BaseModel):
    items: list[JournalItemOut]
    next_cursor: Optional[int] = None
    total: int


class JournalWordsOut(BaseModel):
    words: list[str]


class DayActivity(BaseModel):
    date: str
    label: str
    count: int


class TopWord(BaseModel):
    word: str
    meaning: str = ""
    count: int


class CollectionCount(BaseModel):
    name: str
    count: int


class StatsOut(BaseModel):
    scans: int
    cache_hits: int
    cache_hit_rate: float
    saved_words: int
    saved_total: int
    unique_words: int
    saves_today: int
    recognitions: int
    days: list[DayActivity]
    top_words: list[TopWord]
    collections: list[CollectionCount]
    provider: str
    mock: bool
