# -*- coding: utf-8 -*-
"""识别、示例场景相关接口。"""
from __future__ import annotations

import json

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from .. import config
from ..schemas import DemoOut, RecognizeOut
from ..services.images import ImageError
from ..services.recognition import recognize_bytes

router = APIRouter(prefix="/api", tags=["recognize"])


@router.post("/recognize", response_model=RecognizeOut)
async def recognize(file: UploadFile = File(...)):
    data = await file.read(config.MAX_UPLOAD_BYTES + 1)
    try:
        return await recognize_bytes(data)
    except ImageError as exc:
        raise HTTPException(status_code=400, detail={"code": exc.code, "message": exc.message})


def _demo_config() -> dict:
    if not config.DEMO_SCENES.exists():
        return {"demos": []}
    return json.loads(config.DEMO_SCENES.read_text(encoding="utf-8"))


@router.get("/demos", response_model=list[DemoOut])
async def list_demos():
    cfg = _demo_config()
    out = []
    for d in cfg.get("demos", []):
        name = d["name"]
        if (config.DEMO_DIR / d.get("file", f"{name}.jpg")).exists():
            out.append(
                DemoOut(
                    name=name,
                    title=d.get("title", name),
                    subtitle=d.get("subtitle", ""),
                    image_url=f"/api/demo/{name}",
                )
            )
    return out


@router.get("/demo/{name}")
async def get_demo(name: str):
    cfg = _demo_config()
    for d in cfg.get("demos", []):
        if d["name"] == name:
            path = config.DEMO_DIR / d.get("file", f"{name}.jpg")
            if path.exists():
                return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})
    raise HTTPException(status_code=404, detail={"code": "demo_not_found", "message": "示例图片不存在"})
