# -*- coding: utf-8 -*-
"""统计与词库查询接口。"""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..db import db
from ..schemas import StatsOut
from ..services.recognition import provider_info

router = APIRouter(prefix="/api", tags=["stats"])


@router.get("/stats", response_model=StatsOut)
async def get_stats():
    data = await db.stats()
    data.update(provider_info())
    return StatsOut(**data)


@router.get("/words/search")
async def search_words(q: str = Query(default="", max_length=64), limit: int = Query(default=8, ge=1, le=30)):
    return {"items": await db.search_words(q, limit)}


@router.get("/words/{word}")
async def get_word(word: str):
    item = db.get_word(word)
    if item is None:
        raise HTTPException(status_code=404, detail={"code": "word_not_found", "message": "词库里没有这个单词"})
    return item
