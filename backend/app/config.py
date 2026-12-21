# -*- coding: utf-8 -*-
"""WordJournal 后端配置。"""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_env_file(path: Path) -> None:
    """极简 .env 读取（不覆盖已有环境变量），避免额外依赖。"""
    if not path.exists():
        return
    try:
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except OSError:
        pass


_load_env_file(ROOT / ".env")

DATA_DIR = Path(os.environ.get("WJ_DATA_DIR", str(ROOT / "data"))).resolve()
DB_PATH = Path(os.environ.get("WJ_DB_PATH", str(DATA_DIR / "wordjournal.db"))).resolve()
SEED_DIR = ROOT / "seed"
WORDS_SEED = SEED_DIR / "words.json"
COCO_WORDS_SEED = SEED_DIR / "coco_words.json"
DEMO_DIR = SEED_DIR / "demo"
DEMO_SCENES = SEED_DIR / "demo_scenes.json"
MODELS_DIR = ROOT / "models"
IMAGES_DIR = DATA_DIR / "images"
THUMBS_DIR = DATA_DIR / "thumbs"
FRONTEND_DIST = (ROOT.parent / "frontend" / "dist").resolve()

APP_NAME = "WordJournal"
VERSION = "0.1.0"

# 上传与图像
MAX_UPLOAD_BYTES = int(os.environ.get("WJ_MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))
MAX_IMAGE_EDGE = 1280
THUMB_EDGE = 420
WEBP_QUALITY = 85

# 去重（仅近似重复图；不同照片不复用旧结果）
DHASH_MAX_DISTANCE = int(os.environ.get("WJ_DHASH_MAX_DISTANCE", "2"))
PHASH_RECENT_LIMIT = int(os.environ.get("WJ_PHASH_RECENT_LIMIT", "200"))

# 视觉 Provider：auto（远程优先，其次本地 MobileNetV3 分类）/ local / remote / mock
PROVIDER = os.environ.get("WJ_PROVIDER", "auto").strip().lower()
VISION_BASE_URL = os.environ.get("VISION_BASE_URL", "").rstrip("/")
VISION_API_KEY = os.environ.get("VISION_API_KEY", "")
VISION_MODEL = os.environ.get("VISION_MODEL", "")
VISION_TIMEOUT = float(os.environ.get("VISION_TIMEOUT", "8"))

# 本地图像分类（MobileNetV3 ImageNet-1k ONNX，CPU）
CLASSIFY_MODEL_PATH = Path(
    os.environ.get("WJ_CLASSIFY_MODEL", str(MODELS_DIR / "mobilenetv3_large_100.ra_in1k.onnx"))
).resolve()
CLASSIFY_LABELS_PATH = Path(
    os.environ.get("WJ_CLASSIFY_LABELS", str(MODELS_DIR / "imagenet_labels.json"))
).resolve()
CLASSIFY_PREPROC_PATH = Path(
    os.environ.get("WJ_CLASSIFY_PREPROC", str(MODELS_DIR / "mobilenetv3_preprocessor.json"))
).resolve()
# Top-1 置信度低于此阈值视为“不确定”，前端显示「无法确定」
CLASSIFY_THRESHOLD = float(os.environ.get("WJ_CLASSIFY_THRESHOLD", "0.5"))

CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8010",
    "http://127.0.0.1:8010",
]


def vision_configured() -> bool:
    return bool(VISION_BASE_URL and VISION_API_KEY and VISION_MODEL)
