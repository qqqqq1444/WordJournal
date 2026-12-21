# -*- coding: utf-8 -*-
"""本地生成 3 张手账风示例场景图（不依赖网络/大图）。

用法：backend\\.venv\\Scripts\\python.exe tools\\gen_demo.py
输出：backend/seed/demo/{desk,cafe,park}.jpg（1200x900）
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "backend" / "seed" / "demo"
OUT.mkdir(parents=True, exist_ok=True)

W, H = 1200, 900
S = 2
INK = (61, 64, 91)
CORAL = (224, 122, 95)
SAGE = (129, 178, 154)
BUTTER = (242, 204, 143)
PAPER = (253, 248, 242)
CREAM = (247, 239, 230)
WHITE = (255, 255, 255)


def sc(v: float) -> int:
    return int(round(v * S))


def rrect(d: ImageDraw.ImageDraw, box, r, fill=None, outline=None, width=1):
    d.rounded_rectangle(
        [sc(box[0]), sc(box[1]), sc(box[2]), sc(box[3])],
        radius=sc(r),
        fill=fill,
        outline=outline,
        width=sc(width) if outline else 0,
    )


def ell(d: ImageDraw.ImageDraw, box, fill=None, outline=None, width=1):
    d.ellipse(
        [sc(box[0]), sc(box[1]), sc(box[2]), sc(box[3])],
        fill=fill,
        outline=outline,
        width=sc(width) if outline else 0,
    )


def poly(d: ImageDraw.ImageDraw, pts, fill, outline=None):
    d.polygon([(sc(x), sc(y)) for x, y in pts], fill=fill, outline=outline)


def line(d: ImageDraw.ImageDraw, pts, fill, width=6, joint="curve"):
    d.line([(sc(x), sc(y)) for x, y in pts], fill=fill, width=sc(width), joint=joint)


def new_canvas(top, bottom, split=None):
    img = Image.new("RGBA", (W * S, H * S), (*top, 255))
    d = ImageDraw.Draw(img, "RGBA")
    if split is None:
        for y in range(H * S):
            t = y / (H * S - 1)
            c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
            d.line([(0, y), (W * S, y)], fill=(*c, 255))
    else:
        for y in range(sc(split)):
            t = y / max(1, sc(split) - 1)
            c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
            d.line([(0, y), (W * S, y)], fill=(*c, 255))
    return img


def shadow(img: Image.Image, box, r=24, blur=16, dy=14, alpha=64):
    mask = Image.new("L", img.size, 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle(
        [sc(box[0]), sc(box[1] + dy), sc(box[2]), sc(box[3] + dy)],
        radius=sc(r),
        fill=alpha,
    )
    mask = mask.filter(ImageFilter.GaussianBlur(sc(blur) / 2))
    img.paste(INK, (0, 0), mask)


def sparkle(d, x, y, r, color, width=4):
    line(d, [(x - r, y), (x + r, y)], color, width)
    line(d, [(x, y - r), (x, y + r)], color, width)
    line(d, [(x - r * 0.55, y - r * 0.55), (x + r * 0.55, y + r * 0.55)], color, width * 0.7)
    line(d, [(x - r * 0.55, y + r * 0.55), (x + r * 0.55, y - r * 0.55)], color, width * 0.7)


def save(img: Image.Image, name: str):
    out = img.convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    path = OUT / f"{name}.jpg"
    out.save(path, format="JPEG", quality=88, optimize=True)
    print("saved", path, path.stat().st_size)


# ----------------------------------------------------------------------
# 书桌一角
# ----------------------------------------------------------------------
def make_desk():
    img = new_canvas((248, 240, 229), (239, 224, 205), split=560)
    d = ImageDraw.Draw(img, "RGBA")
    # 桌面
    rrect(d, (-40, 560, W + 40, H + 40), 0, fill=(216, 180, 142, 255))
    line(d, [(0, 566), (W, 566)], (196, 154, 114), 8)
    for y, x0, x1 in ((640, 60, 360), (720, 780, 1120), (810, 420, 700)):
        line(d, [(x0, y), (x1, y)], (205, 166, 128, 150), 3)
    # 台灯
    shadow(img, (90, 500, 220, 545), r=22, blur=12, dy=8, alpha=60)
    ell(d, (74, 500, 216, 544), fill=INK)
    line(d, [(145, 300), (145, 512)], INK, 9)
    ell(d, (126, 258, 164, 296), fill=BUTTER, outline=INK, width=6)
    poly(d, [(64, 300), (226, 300), (258, 190), (104, 150)], BUTTER)
    poly(d, [(104, 150), (226, 300), (258, 190)], (247, 216, 164))
    line(d, [(64, 300), (226, 300)], INK, 7)
    ell(d, (96, 318, 200, 360), fill=(255, 232, 180, 70))
    # 小盆栽
    shadow(img, (1000, 440, 1130, 490), r=18, blur=12, dy=8, alpha=55)
    poly(d, [(1010, 340), (1130, 340), (1112, 478), (1028, 478)], CORAL)
    rrect(d, (1002, 330, 1138, 362), 14, fill=(232, 136, 110))
    for (sx, sy, ex, ey) in ((1070, 336, 1020, 226), (1070, 336, 1114, 196), (1070, 336, 1068, 168), (1070, 336, 990, 270)):
        line(d, [(sx, sy), (ex, ey)], (95, 140, 118), 6)
        ell(d, (ex - 34, ey - 24, ex + 34, ey + 24), fill=SAGE)
        ell(d, (ex - 20, ey - 14, ex + 18, ey + 12), fill=(168, 208, 186))
    # 笔记本电脑
    shadow(img, (310, 540, 790, 600), r=20, blur=18, dy=16, alpha=80)
    rrect(d, (300, 538, 792, 594), 18, fill=(233, 226, 216))
    rrect(d, (350, 270, 822, 552), 22, fill=INK)
    rrect(d, (368, 288, 804, 534), 12, fill=(168, 213, 186))
    rrect(d, (368, 288, 804, 318), 12, fill=(88, 137, 116))
    for i, c in enumerate((CORAL, BUTTER, PAPER)):
        ell(d, (386 + i * 22, 297, 398 + i * 22, 309), fill=c)
    for i, w in enumerate((180, 220, 140, 250, 190, 120)):
        line(d, [(398, 346 + i * 30), (398 + w, 346 + i * 30)], (244, 250, 246), 9)
    line(d, [(700, 346), (700, 436)], (244, 250, 246), 9)
    sparkle(d, 730, 390, 16, BUTTER, 5)
    line(d, [(392, 555), (392, 572)], INK, 8)
    line(d, [(700, 555), (700, 572)], INK, 8)
    # 咖啡杯
    shadow(img, (890, 520, 1010, 585), r=24, blur=10, dy=8, alpha=60)
    ell(d, (884, 558, 1020, 592), fill=(238, 230, 218))
    ell(d, (900, 548, 1004, 578), fill=(196, 160, 128))
    rrect(d, (896, 470, 1008, 566), 26, fill=WHITE)
    ell(d, (900, 460, 1004, 492), fill=(111, 78, 55))
    ell(d, (920, 468, 956, 484), fill=(160, 112, 78, 160))
    d.arc([sc(1000), sc(486), sc(1052), sc(548)], -70, 80, fill=WHITE, width=sc(12))
    for sx in (928, 954, 980):
        line(d, [(sx, 444), (sx + 10, 420), (sx - 4, 398)], (255, 255, 255, 150), 5)
    # 笔记本
    shadow(img, (110, 660, 480, 826), r=18, blur=16, dy=14, alpha=70)
    rrect(d, (110, 660, 480, 826), 16, fill=CORAL)
    rrect(d, (126, 676, 464, 812), 10, fill=(246, 236, 224))
    rrect(d, (148, 692, 444, 800), 10, fill=(255, 252, 247))
    for y in (722, 748, 774):
        line(d, [(172, y), (414, y)], (209, 200, 188), 4)
    for y in range(686, 806, 28):
        ell(d, (122, y, 140, y + 14), fill=WHITE, outline=INK, width=3)
    # 笔
    line(d, [(520, 764), (820, 722)], BUTTER, 16)
    line(d, [(520, 764), (820, 722)], (250, 224, 178), 6)
    poly(d, [(820, 722), (850, 712), (826, 738)], INK)
    line(d, [(516, 765), (526, 763)], CORAL, 12)
    # 眼镜
    ell(d, (668, 676, 752, 760), outline=INK, width=9)
    ell(d, (790, 676, 874, 760), outline=INK, width=9)
    d.arc([sc(748), sc(690), sc(796), sc(724)], 20, 160, fill=INK, width=sc(9))
    line(d, [(668, 700), (630, 684)], INK, 8)
    line(d, [(874, 700), (912, 686)], INK, 8)
    ell(d, (684, 692, 716, 724), fill=(255, 255, 255, 90))
    # 书堆
    shadow(img, (860, 710, 1090, 822), r=14, blur=16, dy=12, alpha=70)
    rrect(d, (868, 766, 1082, 818), 10, fill=(111, 160, 138))
    rrect(d, (884, 718, 1072, 770), 10, fill=BUTTER)
    rrect(d, (856, 672, 1048, 722), 10, fill=CORAL)
    for x0, x1, y in ((868, 1082, 800), (884, 1072, 752), (856, 1048, 706)):
        line(d, [(x0 + 14, y), (x1 - 14, y)], (255, 255, 255, 150), 5)
    # 墙上的便签
    shadow(img, (820, 130, 960, 240), r=10, blur=10, dy=8, alpha=45)
    rrect(d, (820, 130, 960, 240), 8, fill=(255, 246, 214))
    line(d, [(842, 162), (934, 162)], (180, 166, 140), 5)
    line(d, [(842, 186), (916, 186)], (180, 166, 140), 5)
    sparkle(d, 760, 180, 14, CORAL, 5)
    save(img, "desk")


# ----------------------------------------------------------------------
# 咖啡馆
# ----------------------------------------------------------------------
def make_cafe():
    img = new_canvas((249, 243, 234), (240, 228, 212), split=None)
    d = ImageDraw.Draw(img, "RGBA")
    # 墙裙
    rrect(d, (-20, 520, W + 20, H + 20), 0, fill=(235, 220, 202, 255))
    line(d, [(0, 520), (W, 520)], (208, 186, 160), 8)
    # 窗户
    rrect(d, (96, 100, 520, 482), 26, fill=(242, 204, 143))
    rrect(d, (118, 122, 498, 460), 14, fill=(191, 227, 224))
    ell(d, (380, 156, 444, 220), fill=BUTTER)
    ell(d, (170, 214, 250, 252), fill=WHITE)
    ell(d, (208, 194, 290, 244), fill=WHITE)
    ell(d, (250, 212, 316, 248), fill=WHITE)
    poly(d, [(118, 390), (250, 320), (410, 368), (498, 336), (498, 460), (118, 460)], (148, 194, 166))
    line(d, [(308, 122), (308, 460)], (242, 204, 143), 14)
    line(d, [(118, 292), (498, 292)], (242, 204, 143), 14)
    # 窗帘
    poly(d, [(100, 112), (188, 112), (164, 300), (100, 350)], CORAL)
    poly(d, [(516, 112), (432, 112), (456, 300), (516, 350)], CORAL)
    line(d, [(60, 96), (560, 96)], INK, 9)
    # 墙面小画
    rrect(d, (640, 140, 780, 250), 10, fill=WHITE, outline=(224, 196, 160), width=5)
    ell(d, (690, 166, 730, 206), fill=BUTTER)
    poly(d, [(652, 238), (690, 200), (722, 232), (752, 196), (770, 238)], SAGE)
    # 椅子
    shadow(img, (860, 560, 1070, 650), r=20, blur=14, dy=10, alpha=60)
    rrect(d, (870, 300, 1060, 640), 36, fill=CORAL)
    rrect(d, (892, 330, 1038, 560), 24, fill=(238, 146, 120))
    rrect(d, (860, 548, 1070, 622), 26, fill=(206, 104, 78))
    line(d, [(890, 620), (876, 700)], INK, 10)
    line(d, [(1040, 620), (1054, 700)], INK, 10)
    # 桌面
    shadow(img, (0, 640, W, 900), r=0, blur=20, dy=0, alpha=50)
    rrect(d, (-30, 640, W + 30, H + 30), 0, fill=(227, 199, 168, 255))
    line(d, [(0, 646), (W, 646)], (203, 170, 134), 9)
    # 咖啡杯 + 碟
    shadow(img, (540, 620, 700, 700), r=40, blur=10, dy=8, alpha=50)
    ell(d, (534, 652, 716, 706), fill=(244, 238, 228))
    ell(d, (556, 640, 694, 682), fill=(222, 205, 186))
    rrect(d, (566, 560, 684, 664), 30, fill=WHITE)
    ell(d, (570, 548, 680, 584), fill=(196, 152, 112))
    ell(d, (604, 556, 646, 576), fill=(238, 214, 186))
    d.arc([sc(676), sc(578), sc(730), sc(640)], -70, 80, fill=WHITE, width=sc(12))
    for sx in (598, 624, 650):
        line(d, [(sx, 532), (sx + 9, 510), (sx - 3, 490)], (255, 255, 255, 150), 5)
    # 蛋糕
    shadow(img, (750, 610, 920, 700), r=18, blur=12, dy=10, alpha=55)
    ell(d, (740, 654, 924, 704), fill=WHITE)
    poly(d, [(762, 654), (902, 654), (884, 596), (780, 596)], (250, 226, 184))
    rrect(d, (762, 618, 902, 660), 12, fill=(255, 244, 222))
    ell(d, (812, 576, 852, 612), fill=CORAL)
    ell(d, (806, 570, 830, 590), fill=(240, 140, 116))
    line(d, [(842, 588), (856, 580)], (95, 140, 118), 5)
    # 面包篮
    shadow(img, (360, 664, 548, 726), r=20, blur=12, dy=10, alpha=55)
    poly(d, [(356, 648), (544, 648), (522, 730), (378, 730)], (196, 152, 106))
    line(d, [(368, 672), (532, 672)], (170, 126, 82), 6)
    line(d, [(378, 700), (522, 700)], (170, 126, 82), 6)
    ell(d, (382, 606, 470, 666), fill=(238, 200, 148))
    ell(d, (440, 594, 528, 656), fill=(244, 210, 160))
    line(d, [(410, 626), (442, 638)], (206, 164, 112), 5)
    line(d, [(468, 614), (500, 626)], (206, 164, 112), 5)
    # 牛奶瓶
    shadow(img, (236, 600, 326, 710), r=18, blur=10, dy=8, alpha=50)
    rrect(d, (238, 548, 318, 702), 22, fill=(249, 250, 248))
    rrect(d, (264, 512, 294, 562), 12, fill=WHITE)
    rrect(d, (258, 500, 300, 526), 10, fill=SAGE)
    rrect(d, (250, 600, 306, 654), 10, fill=(214, 232, 246))
    ell(d, (264, 612, 292, 640), fill=WHITE)
    # 小装饰
    sparkle(d, 600, 200, 14, CORAL, 5)
    sparkle(d, 700, 380, 10, SAGE, 4)
    save(img, "cafe")


# ----------------------------------------------------------------------
# 公园
# ----------------------------------------------------------------------
def make_park():
    img = new_canvas((205, 235, 230), (253, 248, 242), split=560)
    d = ImageDraw.Draw(img, "RGBA")
    # 太阳
    ell(d, (70, 86, 200, 216), fill=(255, 236, 194, 140))
    ell(d, (92, 108, 178, 194), fill=BUTTER)
    # 彩虹
    for i, (rad, col) in enumerate(((228, CORAL), (206, BUTTER), (184, SAGE), (162, (166, 210, 206)))):
        d.arc([sc(1060 - rad), sc(430 - rad), sc(1060 + rad), sc(430 + rad)], 185, 355, fill=col, width=sc(18))
    # 云
    for (cx, cy, s) in ((470, 120, 1.0), (880, 170, 0.8), (330, 230, 0.65)):
        ell(d, (cx - 70 * s, cy - 26 * s, cx + 70 * s, cy + 30 * s), fill=WHITE)
        ell(d, (cx - 46 * s, cy - 44 * s, cx + 18 * s, cy + 20 * s), fill=WHITE)
        ell(d, (cx - 6 * s, cy - 36 * s, cx + 56 * s, cy + 24 * s), fill=WHITE)
    # 远山
    ell(d, (260, 470, 860, 820), fill=(158, 198, 170))
    ell(d, (640, 500, 1240, 840), fill=(140, 184, 158))
    # 草地
    ell(d, (-120, 560, 1400, 1180), fill=(168, 201, 160))
    ell(d, (-80, 640, 1320, 1240), fill=(154, 190, 146))
    for x, y in ((90, 700), (210, 760), (330, 720), (640, 840), (760, 800), (1040, 730), (1120, 800), (980, 850)):
        line(d, [(x, y), (x - 8, y - 22)], (118, 158, 118), 5)
        line(d, [(x, y), (x + 10, y - 20)], (118, 158, 118), 5)
    # 小路
    poly(d, [(500, 900), (700, 900), (650, 790), (606, 710), (566, 656), (530, 650), (508, 676), (540, 730), (548, 800)], (238, 218, 188))
    # 大树
    shadow(img, (120, 620, 400, 676), r=30, blur=18, dy=10, alpha=50)
    poly(d, [(224, 650), (270, 650), (288, 420), (246, 380), (214, 420)], (169, 116, 79))
    line(d, [(246, 400), (200, 330)], (169, 116, 79), 16)
    line(d, [(262, 410), (322, 342)], (169, 116, 79), 14)
    for (cx, cy, rx, ry, col) in (
        (210, 300, 130, 110, (111, 160, 138)),
        (310, 330, 118, 96, (129, 178, 154)),
        (250, 230, 120, 96, (146, 192, 168)),
        (160, 370, 86, 70, (129, 178, 154)),
        (350, 400, 78, 62, (111, 160, 138)),
    ):
        ell(d, (cx - rx, cy - ry, cx + rx, cy + ry), fill=col)
    for (cx, cy) in ((190, 260), (300, 290), (240, 340), (340, 350)):
        ell(d, (cx - 14, cy - 10, cx + 14, cy + 10), fill=(170, 208, 186))
    # 长椅
    shadow(img, (500, 620, 800, 676), r=20, blur=14, dy=10, alpha=55)
    for y in (552, 586, 620):
        rrect(d, (500, y, 800, y + 26), 12, fill=(216, 154, 106))
    for x in (540, 760):
        line(d, [(x, 640), (x, 692)], INK, 10)
        line(d, [(x, 560), (x, 640)], INK, 10)
    line(d, [(520, 600), (520, 680)], INK, 9)
    line(d, [(780, 600), (780, 680)], INK, 9)
    # 小鸟
    ell(d, (748, 260, 812, 312), fill=BUTTER)
    ell(d, (760, 244, 800, 280), fill=(250, 224, 176))
    ell(d, (782, 268, 822, 300), fill=SAGE)
    poly(d, [(806, 276), (832, 284), (806, 290)], CORAL)
    ell(d, (790, 258, 800, 268), fill=INK)
    line(d, [(770, 310), (762, 326)], INK, 5)
    line(d, [(790, 310), (792, 328)], INK, 5)
    # 花丛
    for (fx, fy, col) in ((900, 760, CORAL), (960, 800, BUTTER), (1020, 750, WHITE), (1080, 810, CORAL), (1130, 760, BUTTER), (860, 820, WHITE)):
        line(d, [(fx, fy), (fx, fy + 46)], (95, 140, 118), 6)
        for k in range(5):
            import math

            a = k * math.tau / 5
            px, py = fx + math.cos(a) * 18, fy + math.sin(a) * 18
            ell(d, (px - 13, py - 13, px + 13, py + 13), fill=col)
        ell(d, (fx - 10, fy - 10, fx + 10, fy + 10), fill=BUTTER)
    # 蝴蝶
    ell(d, (680, 120, 712, 144), fill=CORAL)
    ell(d, (680, 152, 712, 172), fill=CORAL)
    line(d, [(696, 140), (696, 166)], INK, 5)
    # 小星星
    sparkle(d, 900, 90, 12, BUTTER, 4)
    sparkle(d, 600, 250, 10, WHITE, 4)
    save(img, "park")


if __name__ == "__main__":
    make_desk()
    make_cafe()
    make_park()
