# -*- coding: utf-8 -*-
"""WordJournal FastAPI 入口。"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import config
from .db import db
from .routers import journal, recognize, stats
from .schemas import HealthOut
from .services.recognition import mock_provider, provider_info


@asynccontextmanager
async def lifespan(app: FastAPI):
    await db.connect()
    await mock_provider.init()
    yield
    await db.close()


app = FastAPI(title="WordJournal API", version=config.VERSION, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=600)


@app.middleware("http")
async def media_cache_headers(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path.startswith("/media/") or (path.startswith("/assets/") and "." in path.rsplit("/", 1)[-1]):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif path in ("/", "/index.html"):
        response.headers["Cache-Control"] = "no-cache"
    return response


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    detail = exc.detail
    if isinstance(detail, dict) and "code" in detail:
        err = detail
    else:
        err = {"code": f"http_{exc.status_code}", "message": str(detail or "请求失败")}
    return JSONResponse(status_code=exc.status_code, content={"error": err})


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"error": {"code": "validation_error", "message": "请求参数有误，请检查后重试"}},
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"error": {"code": "internal_error", "message": "服务开小差了，请稍后重试"}},
    )


@app.get("/api/health", response_model=HealthOut)
async def health():
    info = provider_info()
    return HealthOut(
        ok=True,
        app=config.APP_NAME,
        version=config.VERSION,
        provider=info["provider"],
        mock=info["mock"],
        model=info["model"],
        vision_configured=info["vision_configured"],
        tts="browser",
        words=db.word_count(),
    )


app.include_router(recognize.router)
app.include_router(journal.router)
app.include_router(stats.router)

# 本地图片/贴纸静态目录（哈希文件名，长缓存）
config.IMAGES_DIR.mkdir(parents=True, exist_ok=True)
config.THUMBS_DIR.mkdir(parents=True, exist_ok=True)
config.STICKERS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/media/images", StaticFiles(directory=str(config.IMAGES_DIR)), name="images")
app.mount("/media/thumbs", StaticFiles(directory=str(config.THUMBS_DIR)), name="thumbs")
app.mount("/media/stickers", StaticFiles(directory=str(config.STICKERS_DIR)), name="stickers")

# 生产模式：由 FastAPI 直接托管前端构建产物
if (config.FRONTEND_DIST / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(config.FRONTEND_DIST), html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=8010, reload=False)
