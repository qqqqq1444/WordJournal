# -*- coding: utf-8 -*-
"""离线生成 400 个常用词的 CLIP 文本向量（仅开发期运行，运行时不需要分词器与文本模型）。

模型：Xenova/clip-vit-base-patch32（由 openai/clip-vit-base-patch32 导出的 ONNX 权重，MIT）
- 固定 revision：6b7c523703ae26e39be4b03774966f8571c7f523
- 分词器：CLIP BPE（vocab.json + merges.txt，原仓库根目录）
- 文本编码器：onnx/text_model_quantized.onnx（仅本脚本离线使用，不进入仓库）
- 视觉编码器（运行时使用）：onnx/vision_model_q4.onnx → backend/models/clip_vision_q4.onnx

提示词模板：`a photo of a {word}.`（CLIP 零样本分类的标准句式）
输出：
- backend/models/clip_text_embeddings.npy：float32 [N, 512]，逐行 L2 归一化
- backend/models/clip_vocab.json：词表顺序 + 模型/模板/来源校验信息

用法：
    pip install -r backend/requirements.txt   # numpy + onnxruntime 已包含
    python tools/build_clip_embeddings.py --assets-dir <已下载上述 3 个文件的目录>
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "backend" / "models"
SEED_DIR = ROOT / "backend" / "seed"
SEED_FILES = ("words.json", "coco_words.json", "common_words.json")

REPO = "Xenova/clip-vit-base-patch32"
REVISION = "6b7c523703ae26e39be4b03774966f8571c7f523"
BASE_URL = f"https://hf-mirror.com/{REPO}/resolve/{REVISION}"
PROMPT_TEMPLATE = "a photo of a {}."
EMBED_DIM = 512
START_TOKEN = 49406
END_TOKEN = 49407

ASSET_SHA256 = {
    "vocab.json": "5047b556ce86ccaf6aa22b3ffccfc52d391ea4accdab9c2f2407da5b742d4363",
    "merges.txt": "9fd691f7c8039210e0fced15865466c65820d09b63988b0174bfe25de299051a",
    "text_model_quantized.onnx": "73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a",
}


def bytes_to_unicode() -> dict[int, str]:
    bs = list(range(ord("!"), ord("~") + 1)) + list(range(ord("¡"), ord("¬") + 1)) + list(range(ord("®"), ord("ÿ") + 1))
    cs = bs[:]
    n = 0
    for b in range(256):
        if b not in bs:
            bs.append(b)
            cs.append(256 + n)
            n += 1
    return dict(zip(bs, [chr(c) for c in cs]))


class ClipBPE:
    """按 openai/CLIP 的 simple_tokenizer.py 实现的最小 BPE 编码器。"""

    def __init__(self, vocab_path: Path, merges_path: Path) -> None:
        self.encoder = json.loads(vocab_path.read_text(encoding="utf-8"))
        merges = merges_path.read_text(encoding="utf-8").splitlines()
        if merges and merges[0].startswith("#version"):
            merges = merges[1:]
        self.bpe_ranks = {tuple(m.split()): i for i, m in enumerate(merges) if m.strip()}
        self.byte_encoder = bytes_to_unicode()
        self.cache: dict[str, str] = {}
        self.pat = re.compile(r"'s|'t|'re|'ve|'m|'ll|'d|[a-z]+|[0-9]|[^\s a-z0-9]+")

    def bpe(self, token: str) -> str:
        if token in self.cache:
            return self.cache[token]
        word = tuple(token[:-1]) + (token[-1] + "</w>",)
        while True:
            pairs = {(word[i], word[i + 1]) for i in range(len(word) - 1)}
            if not pairs:
                break
            bigram = min(pairs, key=lambda p: self.bpe_ranks.get(p, float("inf")))
            if bigram not in self.bpe_ranks:
                break
            first, second = bigram
            new: list[str] = []
            i = 0
            while i < len(word):
                try:
                    j = word.index(first, i)
                except ValueError:
                    new.extend(word[i:])
                    break
                new.extend(word[i:j])
                i = j
                if i < len(word) - 1 and word[i] == first and word[i + 1] == second:
                    new.append(first + second)
                    i += 2
                else:
                    new.append(word[i])
                    i += 1
            word = tuple(new)
            if len(word) == 1:
                break
        out = " ".join(word)
        self.cache[token] = out
        return out

    def encode(self, text: str) -> list[int]:
        text = " ".join(text.strip().split()).lower()
        ids = [START_TOKEN]
        for token in self.pat.findall(text):
            encoded = "".join(self.byte_encoder[b] for b in token.encode("utf-8"))
            ids.extend(self.encoder[piece] for piece in self.bpe(encoded).split(" "))
        ids.append(END_TOKEN)
        return ids


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_words() -> list[str]:
    words: list[str] = []
    seen: set[str] = set()
    for name in SEED_FILES:
        path = SEED_DIR / name
        for item in json.loads(path.read_text(encoding="utf-8")):
            word = str(item["word"]).strip().lower()
            if not word or word in seen:
                raise SystemExit(f"duplicate or empty word in {name}: {word!r}")
            seen.add(word)
            words.append(word)
    return words


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--assets-dir", required=True, type=Path, help="存放 vocab.json / merges.txt / text_model_quantized.onnx 的目录")
    parser.add_argument("--out-dir", type=Path, default=MODELS_DIR)
    parser.add_argument("--threads", type=int, default=4)
    args = parser.parse_args()

    assets: Path = args.assets_dir
    for name, expected in ASSET_SHA256.items():
        path = assets / name
        if not path.exists():
            raise SystemExit(f"缺少离线资产 {path}，请从 {BASE_URL}/{name} 下载")
        actual = sha256_file(path)
        if actual != expected:
            raise SystemExit(f"{name} SHA-256 不匹配：{actual} != {expected}")

    import onnxruntime as ort

    words = load_words()
    if len(words) != 400:
        raise SystemExit(f"期望 400 个词，实际 {len(words)}")
    print(f"words: {len(words)} (unique), prompt: {PROMPT_TEMPLATE!r}")

    bpe = ClipBPE(assets / "vocab.json", assets / "merges.txt")
    options = ort.SessionOptions()
    options.intra_op_num_threads = args.threads
    session = ort.InferenceSession(
        str(assets / "text_model_quantized.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
    )
    embeddings = np.zeros((len(words), EMBED_DIM), dtype=np.float32)
    for i, word in enumerate(words):
        ids = np.array([bpe.encode(PROMPT_TEMPLATE.format(word))], dtype=np.int64)
        emb = session.run(None, {"input_ids": ids})[0][0].astype(np.float32)
        norm = float(np.linalg.norm(emb))
        if not np.isfinite(norm) or norm <= 0:
            raise SystemExit(f"invalid embedding for {word!r}")
        embeddings[i] = emb / norm
        if (i + 1) % 50 == 0 or i + 1 == len(words):
            print(f"  encoded {i + 1}/{len(words)}")

    args.out_dir.mkdir(parents=True, exist_ok=True)
    npy_path = args.out_dir / "clip_text_embeddings.npy"
    vocab_path = args.out_dir / "clip_vocab.json"
    np.save(npy_path, embeddings)
    meta = {
        "model": REPO,
        "upstream_model": "openai/clip-vit-base-patch32",
        "revision": REVISION,
        "license": "MIT",
        "source_url": f"https://huggingface.co/{REPO}",
        "mirror_url": BASE_URL,
        "prompt_template": PROMPT_TEMPLATE,
        "scale": 100.0,
        "embedding_dim": EMBED_DIM,
        "count": len(words),
        "text_model": "onnx/text_model_quantized.onnx",
        "text_model_sha256": ASSET_SHA256["text_model_quantized.onnx"],
        "tokenizer": {"vocab_sha256": ASSET_SHA256["vocab.json"], "merges_sha256": ASSET_SHA256["merges.txt"]},
        "words": words,
    }
    vocab_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"written {npy_path} ({npy_path.stat().st_size} bytes, shape {embeddings.shape})")
    print(f"written {vocab_path} ({vocab_path.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
