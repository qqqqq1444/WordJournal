# -*- coding: utf-8 -*-
"""本地 CLIP ViT-B/32 零样本分类器（ONNX，CPU）。

- 视觉编码器：Xenova/clip-vit-base-patch32 的 onnx/vision_model_q4.onnx（MIT，约 63.6MB）
  → backend/models/clip_vision_q4.onnx
- 文本侧：400 个常用词的预计算文本向量（backend/models/clip_text_embeddings.npy，400×512，
  离线由 tools/build_clip_embeddings.py 以模板 `a photo of a {word}.` 生成并 L2 归一化）
  + 词表顺序（backend/models/clip_vocab.json）。运行时不需要分词器与文本模型。
- 推理：图像最短边 224（BICUBIC）→ 中心裁 224 → /255 → CLIP mean/std → NCHW；
  图像向量与文本矩阵做余弦相似度 ×100 后 softmax（400 类），取置信度最高 5 个候选。
- 预处理参考同模型仓库 preprocessor_config.json（CLIPFeatureExtractor）。

零样本闭集分类：只回答“整张图最像词表里的哪个词”，不定位物体位置；Top-5 候选在
services/recognition.py 中按 WJ_CLASSIFY_THRESHOLD（默认 0.01）过滤、Top-1 不高于阈值由上层
标记 uncertain，前端显示「无法确定」，不硬猜。主体抠图贴纸由 services/stickers.py 负责。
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
CLIP_MEAN = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
CLIP_STD = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
TOP_K = 5
DEFAULT_SCALE = 100.0


class ClipClassifyProvider(VisionProvider):
    """CLIP 零样本图像分类 Provider。返回 Top-1 作为主词条，随条携带未过滤 Top-5 预测。"""

    name = "local-clip"
    is_mock = False
    model_name = "clip-vision-q4.onnx"

    def __init__(
        self,
        model_path: str | Path | None = None,
        embeddings_path: str | Path | None = None,
        vocab_path: str | Path | None = None,
    ) -> None:
        self.model_path = Path(model_path or config.CLIP_MODEL_PATH)
        self.embeddings_path = Path(embeddings_path or config.CLIP_EMBEDDINGS_PATH)
        self.vocab_path = Path(vocab_path or config.CLIP_VOCAB_PATH)
        self._session = None
        self._input_name = ""
        self._lock = threading.Lock()
        self._text_loaded = False
        self._words: list[str] = []
        self._text_embeddings: np.ndarray | None = None
        self._scale = DEFAULT_SCALE

    @property
    def available(self) -> bool:
        return (
            self.model_path.exists()
            and self.embeddings_path.exists()
            and self.vocab_path.exists()
        )

    def _ensure_session(self):
        if self._session is not None:
            return self._session
        with self._lock:
            if self._session is not None:
                return self._session
            import onnxruntime as ort  # 延迟导入：缺依赖时只让识别接口报错

            if not self.model_path.exists():
                raise FileNotFoundError(f"本地 CLIP 视觉模型不存在：{self.model_path}")
            options = ort.SessionOptions()
            options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            session = ort.InferenceSession(
                str(self.model_path), sess_options=options, providers=["CPUExecutionProvider"]
            )
            self._input_name = session.get_inputs()[0].name
            self._session = session
            return session

    def _ensure_text(self) -> None:
        if self._text_loaded:
            return
        with self._lock:
            if self._text_loaded:
                return
            if not self.embeddings_path.exists():
                raise FileNotFoundError(f"CLIP 文本向量不存在：{self.embeddings_path}")
            if not self.vocab_path.exists():
                raise FileNotFoundError(f"CLIP 词表不存在：{self.vocab_path}")
            meta = json.loads(self.vocab_path.read_text(encoding="utf-8"))
            words = [str(w).strip().lower() for w in meta.get("words", [])]
            embeddings = np.load(self.embeddings_path)
            if embeddings.ndim != 2 or embeddings.shape[0] != len(words) or not words:
                raise ValueError("CLIP 文本向量与词表数量不一致")
            embeddings = np.ascontiguousarray(embeddings, dtype=np.float32)
            norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
            self._text_embeddings = embeddings / np.maximum(norms, 1e-12)
            self._words = words
            self._scale = float(meta.get("scale", DEFAULT_SCALE))
            self._text_loaded = True

    @staticmethod
    def _softmax(logits: np.ndarray) -> np.ndarray:
        x = logits - logits.max()
        e = np.exp(x)
        return e / e.sum()

    def _preprocess(self, img: Image.Image) -> np.ndarray:
        """按 CLIPFeatureExtractor：RGB → 最短边 224（BICUBIC）→ 中心裁 224 → /255 → 归一化。"""
        img = img.convert("RGB")
        width, height = img.size
        scale = INPUT_SIZE / min(width, height)
        new_w = max(INPUT_SIZE, round(width * scale))
        new_h = max(INPUT_SIZE, round(height * scale))
        img = img.resize((new_w, new_h), Image.Resampling.BICUBIC)
        left = (new_w - INPUT_SIZE) // 2
        top = (new_h - INPUT_SIZE) // 2
        img = img.crop((left, top, left + INPUT_SIZE, top + INPUT_SIZE))
        arr = np.asarray(img, dtype=np.float32) / 255.0
        arr = (arr - CLIP_MEAN) / CLIP_STD
        return arr.transpose(2, 0, 1)[None].astype(np.float32)

    def _predictions(self, image_embedding: np.ndarray) -> list[dict[str, Any]]:
        from ..db import db  # 延迟导入，读取本地词库中文释义

        self._ensure_text()
        assert self._text_embeddings is not None
        norm = float(np.linalg.norm(image_embedding))
        emb = image_embedding.astype(np.float32) / max(norm, 1e-12)
        logits = self._scale * (self._text_embeddings @ emb)
        probs = self._softmax(logits.astype(np.float32))
        top = np.argsort(probs)[::-1][:TOP_K]
        predictions: list[dict[str, Any]] = []
        for raw_index in top:
            index = int(raw_index)
            label = self._words[index]
            base = db.get_word(label) or {}
            predictions.append(
                {
                    "id": index,
                    "label": label,
                    "cn": str(base.get("meaning", "")),
                    "confidence": round(float(probs[index]), 4),
                }
            )
        return predictions

    def _infer(self, image_bytes: bytes) -> list[dict[str, Any]]:
        session = self._ensure_session()
        with Image.open(io.BytesIO(image_bytes)) as source:
            blob = self._preprocess(source)
        logits = session.run(None, {self._input_name: blob})[0]
        embeddings = np.asarray(logits, dtype=np.float32)
        return self._predictions(embeddings[0])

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
        item = ProviderWord(
            word=str(top["label"]),
            confidence=float(top["confidence"]),
            bbox=[0.0, 0.0, 1.0, 1.0],
            meaning=str(top["cn"]),
            classification=True,
            predictions=predictions,
        )
        return [item], False
