# -*- coding: utf-8 -*-
"""生成 WordJournal 应用图标（assets/icon.ico 与 assets/icon.png）。"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"
OUT.mkdir(parents=True, exist_ok=True)
S = 4  # 超采样
W = 256


def sc(v: float) -> int:
    return int(round(v * S))


def rr(d, box, r, fill, outline=None, width=0):
    d.rounded_rectangle([sc(box[0]), sc(box[1]), sc(box[2]), sc(box[3])], radius=sc(r), fill=fill, outline=outline, width=sc(width))


def make() -> Image.Image:
    img = Image.new("RGBA", (W * S, W * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    ink = (61, 64, 91, 255)
    paper = (253, 248, 242, 255)
    butter = (242, 204, 143, 255)
    coral = (224, 122, 95, 255)
    sage = (129, 178, 154, 255)

    # 圆角底板
    rr(d, (14, 14, 242, 242), 58, butter)
    rr(d, (14, 14, 242, 242), 58, None, (255, 255, 255, 220), 6)

    # 相机 / 手账卡片主体
    rr(d, (46, 66, 210, 196), 30, paper, ink, 9)
    rr(d, (46, 66, 210, 116), 24, coral, ink, 9)
    # 顶部取景凸起
    rr(d, (96, 42, 160, 78), 14, paper, ink, 9)
    # 镜头
    d.ellipse([sc(92), sc(100), sc(164), sc(172)], fill=sage, outline=ink, width=sc(9))
    d.ellipse([sc(108), sc(116), sc(148), sc(156)], fill=paper, outline=ink, width=sc(8))
    d.ellipse([sc(118), sc(126), sc(138), sc(146)], fill=coral)
    # 小按钮
    d.ellipse([sc(64), sc(84), sc(82), sc(102)], fill=paper, outline=ink, width=sc(5))
    # 贴纸星星
    def star(cx, cy, r, fill):
        import math
        pts = []
        for i in range(10):
            ang = -math.pi / 2 + i * math.pi / 5
            rad = r if i % 2 == 0 else r * 0.46
            pts.append((sc(cx + math.cos(ang) * rad), sc(cy + math.sin(ang) * rad)))
        d.polygon(pts, fill=fill, outline=ink)

    star(208, 46, 30, coral)
    star(44, 204, 20, sage)
    # 高光小点
    d.ellipse([sc(60), sc(136), sc(72), sc(148)], fill=(255, 255, 255, 130))
    return img.resize((W, W), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    img = make()
    png = OUT / "icon.png"
    ico = OUT / "icon.ico"
    img.save(png, format="PNG")
    img.save(ico, format="ICO", sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
    print("saved", png, png.stat().st_size, "|", ico, ico.stat().st_size)
