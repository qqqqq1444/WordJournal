# -*- coding: utf-8 -*-
"""本地 MobileNetV3 ImageNet-1k 分类器（ONNX，CPU）。

模型：onnx-community/mobilenetv3_large_100.ra_in1k（timm 导出，ImageNet-1k 1000 类，约 21.9MB）
- 权重：backend/models/mobilenetv3_large_100.ra_in1k.onnx
- 标签：backend/models/imagenet_labels.json（与权重 id2label 顺序严格一致）
- 预处理：backend/models/mobilenetv3_preprocessor.json（shortest_edge 256 -> center crop 224 ->
  BICUBIC -> /255 -> ImageNet mean/std 归一化）

不做微调，直接用 ImageNet 预训练权重做“图片里是什么”的 Top-5 分类。
置信度低于阈值时由上层标记 uncertain，前端显示「无法确定」，不硬猜。
"""
from __future__ import annotations

import io
import json
import threading
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from starlette.concurrency import run_in_threadpool

from .. import config
from .base import ProviderWord, VisionProvider
INPUT_SIZE = 224
SHORTEST_EDGE = 256
IMAGENET_MEAN = [0.485, 0.456, 0.406]
IMAGENET_STD = [0.229, 0.224, 0.225]


def _load_json(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as f:
        return json.load(f)


class LocalClassifyProvider(VisionProvider):
    """MobileNetV3 ONNX 图像分类 Provider。返回 Top-1 作为主词条，随条携带 Top-5 预测。"""

    name = "local-classify"
    is_mock = False

    def __init__(
        self,
        model_path: str | Path | None = None,
        labels_path: str | Path | None = None,
        preproc_path: str | Path | None = None,
        threshold: float | None = None,
    ) -> None:
        self.model_path = Path(model_path or config.CLASSIFY_MODEL_PATH)
        self.labels_path = Path(labels_path or config.CLASSIFY_LABELS_PATH)
        self.preproc_path = Path(preproc_path or config.CLASSIFY_PREPROC_PATH)
        self.threshold = float(config.CLASSIFY_THRESHOLD if threshold is None else threshold)
        self._session = None
        self._input_name = ""
        self._lock = threading.Lock()
        self._id2label: dict[str, str] = {}
        self._cn: dict[str, str] = {}
        self._label_en: list[str] = []

    @property
    def available(self) -> bool:
        return self.model_path.exists() and self.labels_path.exists()

    @property
    def model_name(self) -> str:
        return self.model_path.name

    def _ensure_session(self):
        if self._session is not None:
            return self._session
        with self._lock:
            if self._session is not None:
                return self._session
            import onnxruntime as ort  # 延迟导入：缺依赖时只让识别接口报错

            if not self.model_path.exists():
                raise FileNotFoundError(f"本地分类模型不存在：{self.model_path}")
            options = ort.SessionOptions()
            options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            session = ort.InferenceSession(
                str(self.model_path), sess_options=options, providers=["CPUExecutionProvider"]
            )
            self._input_name = session.get_inputs()[0].name
            self._session = session
            return session

    def _load_labels(self) -> None:
        if self._id2label:
            return
        data = _load_json(self.labels_path)
        self._id2label = data["id2label"]
        self._cn = data.get("cn", {})
        self._label_en = data.get("label_en") or [self._id2label[str(i)].split(",")[0].strip() for i in range(len(self._id2label))]

    def _labels(self, index: int) -> tuple[str, str]:
        """返回 (英文类名, 中文释义)，索引与权重 id2label 严格对应。"""
        self._load_labels()
        key = str(index)
        full = self._id2label.get(key, "")
        label_en = self._label_en[index] if index < len(self._label_en) else (full.split(",")[0].strip() if full else str(index))
        cn = self._cn.get(key, "")
        return label_en, cn

    @staticmethod
    def _softmax(logits: np.ndarray) -> np.ndarray:
        x = logits - logits.max()
        e = np.exp(x)
        return e / e.sum()

    def _preprocess(self, img: Image.Image) -> np.ndarray:
        """严格按 preprocessor_config.json：RGB -> shortest_edge 256 BICUBIC ->
        center crop 224 -> /255 -> 归一化 -> NCHW float32。"""
        img = img.convert("RGB")
        width, height = img.size
        scale = SHORTEST_EDGE / min(width, height)
        new_w = max(1, round(width * scale))
        new_h = max(1, round(height * scale))
        img = img.resize((new_w, new_h), Image.Resampling.BICUBIC)
        left = (new_w - INPUT_SIZE) // 2
        top = (new_h - INPUT_SIZE) // 2
        img = img.crop((left, top, left + INPUT_SIZE, top + INPUT_SIZE))
        arr = np.asarray(img, dtype=np.float32) / 255.0
        mean = np.array(IMAGENET_MEAN, dtype=np.float32)
        std = np.array(IMAGENET_STD, dtype=np.float32)
        arr = (arr - mean) / std
        return arr.transpose(2, 0, 1)[None].astype(np.float32)

    def _infer(self, image_bytes: bytes) -> list[dict[str, Any]]:
        session = self._ensure_session()
        with Image.open(io.BytesIO(image_bytes)) as source:
            blob = self._preprocess(source)
        logits = session.run(None, {self._input_name: blob})[0]
        probs = self._softmax(np.asarray(logits[0], dtype=np.float32))
        top5 = np.argsort(probs)[::-1][:5]
        predictions: list[dict[str, Any]] = []
        for index in top5:
            index = int(index)
            label_en, cn = self._labels(index)
            predictions.append(
                {
                    "id": index,
                    "label": label_en,
                    "cn": cn,
                    "confidence": round(float(probs[index]), 4),
                }
            )
        return predictions

    async def recognize(
        self,
        image_bytes: bytes,
        image_hash: str,
        dhash: str,
        width: int,
        height: int,
    ) -> tuple[list[ProviderWord], bool]:
        predictions = await run_in_threadpool(self._infer, image_bytes)
        if not predictions:
            return [], False
        top = predictions[0]
        label_en, cn = top["label"], top["cn"]
        word = label_en
        # 分类结果不依赖 bbox，用整图作为位置；前端按 predictions 渲染，不裁剪、不 hover 定位。
        item = ProviderWord(
            word=word,
            confidence=float(top["confidence"]),
            bbox=[0.0, 0.0, 1.0, 1.0],
            meaning=cn,
            pos="n.",
            example="",
            category="object",
        )
        item.predictions = predictions  # type: ignore[attr-defined]
        return [item], False
