# -*- coding: utf-8 -*-
"""手账本 CRUD 与游标分页。"""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query

from ..db import db
from ..schemas import (
    JournalIn,
    JournalItemOut,
    JournalPageOut,
    JournalSwapIn,
    JournalSwapOut,
    JournalUpdate,
    JournalWordsOut,
)

router = APIRouter(prefix="/api/journal", tags=["journal"])


@router.get("", response_model=JournalPageOut)
async def list_journal(
    cursor: Optional[int] = Query(default=None, ge=0),
    limit: int = Query(default=12, ge=1, le=50),
    q: str = Query(default="", max_length=64),
    collection: str = Query(default="", max_length=32),
):
    page = await db.journal_list(cursor=cursor, limit=limit, q=q, collection=collection)
    return JournalPageOut(**page)


@router.get("/words", response_model=JournalWordsOut)
async def journal_words():
    return JournalWordsOut(words=await db.journal_words())


@router.post("", response_model=JournalItemOut, status_code=201)
async def add_journal(payload: JournalIn):
    if db.get_word(payload.word) is None and not await db.search_words(payload.word, 1):
        raise HTTPException(status_code=400, detail={"code": "unknown_word", "message": "词库里没有这个单词"})
    item = await db.journal_add(payload.model_dump())
    return JournalItemOut(**item)


@router.post("/swap", response_model=JournalSwapOut)
async def swap_journal(payload: JournalSwapIn):
    items = await db.journal_swap(payload.a_id, payload.b_id)
    if items is None:
        raise HTTPException(status_code=404, detail={"code": "journal_not_found", "message": "手账条目不存在"})
    return JournalSwapOut(items=[JournalItemOut(**item) for item in items])


@router.patch("/{item_id}", response_model=JournalItemOut)
async def update_journal(item_id: int, payload: JournalUpdate):
    item = await db.journal_update(item_id, payload.model_dump(exclude_none=True))
    if item is None:
        raise HTTPException(status_code=404, detail={"code": "journal_not_found", "message": "手账条目不存在"})
    return JournalItemOut(**item)


@router.delete("/{item_id}")
async def delete_journal(item_id: int):
    if not await db.journal_delete(item_id):
        raise HTTPException(status_code=404, detail={"code": "journal_not_found", "message": "手账条目不存在"})
    return {"ok": True, "id": item_id}
