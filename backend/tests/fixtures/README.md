# 测试图片说明

`bus.jpg` 是项目唯一提交到仓库的第三方测试照片，用于验证本地 CLIP 零样本分类与 U²-Netp 主体贴纸链路：

- 作品：**Toronto Public Transit Bus in Urban Setting**（多伦多公交总站停靠的公交车）
- 作者：Ahnaf Piash（Pexels 主页：<https://www.pexels.com/@the-ahnafpiash/>）
- 来源：<https://www.pexels.com/photo/toronto-public-transit-bus-in-urban-setting-32533339/>
- 许可：[Pexels License](https://www.pexels.com/license/)（可免费使用、可修改，无需署名；本项目仍在此注明出处）
- 处理：下载 `w=1000` 版本（135,132 字节，1000×562），未做其他修改。
- 当前模型输出：`bus`（公交车），置信度约 0.7066（> 默认阈值 0.01，判定为确定）；`predictions` 保留置信度 > 0.01 的最多 5 个候选；同时生成透明底 `/media/stickers/{sha}.webp` 主体贴纸。

其余测试图（暗色横向微渐变图、纯暗色图等）均在 `tests/test_api.py` 运行时用 Pillow 生成，不包含第三方素材。
