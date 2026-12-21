# 测试图片说明

`bus.jpg` 是项目唯一提交到仓库的第三方测试照片，仅用于验证 MobileNetV3 分类置信度分支：

- 作品：**Toronto Public Transit Bus in Urban Setting**（多伦多公交总站停靠的公交车）
- 作者：Ahnaf Piash（Pexels 主页：<https://www.pexels.com/@the-ahnafpiash/>）
- 来源：<https://www.pexels.com/photo/toronto-public-transit-bus-in-urban-setting-32533339/>
- 许可：[Pexels License](https://www.pexels.com/license/)（可免费使用、可修改，无需署名；本项目仍在此注明出处）
- 处理：下载 `w=1000` 版本（135,132 字节，1000×562），未做其他修改。
- 当前模型输出：`trolleybus`（Top-1，置信度约 0.81，判定为确定）。

其余测试图（抽象波浪图、纯色图、噪声图）均在 `tests/test_api.py` 运行时用 Pillow 生成，不包含第三方素材。
