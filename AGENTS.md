# AGENTS.md

本文件面向前来协作的 Agent 与开发者。除了遵循 [CONTRIBUTING.md](CONTRIBUTING.md) 中的代码与测试约定外，涉及多人实时协作时请遵守以下规则；完整说明见 [COLLABORATION.md](COLLABORATION.md)。

## 实时协作方式

本项目使用 **GitHub Codespaces + Live Share** 实现类似在线文档的实时协作：

- **主机**：在 GitHub 仓库页面点击 **Code → Codespaces → Create codespace on main** 启动云端 VS Code；在扩展中搜索并安装 **Live Share**；点击左侧 Live Share 图标 → **Share** 复制链接；把链接发给协作者。
- **协作者**：打开 Live Share 链接，用 GitHub 或 Microsoft 账号登录后即可实时看到主机光标、一起编辑、共享终端和协同调试。
- **只读共享**：主机在点击 **Share** 后选择 **Make read-only**，协作者只能查看、不能修改。

## 协作纪律

- 拿到 Live Share 链接不等于拥有仓库写权限；需要自己 `git push` 或创建分支的协作者，必须由管理员在仓库 **Settings → Collaborators** 中添加并授予 **Write** 权限。
- 不要公开分享 Live Share 链接；协作结束后主机应点击 **Stop sharing**，并停止或删除不再使用的 Codespace。
- Codespace 空闲超时只对启动它的人生效，主机长时间不操作可能导致 Codespace 被自动停止；可在 GitHub **Settings → Codespaces** 中调整空闲超时。
- 不要在仓库中提交密钥、token、`.env` 或本地数据目录（`backend/data/`）；提交前确认 `git status` 只包含预期改动。
- 提交代码前遵循 [CONTRIBUTING.md](CONTRIBUTING.md) 的测试与格式要求，并保持工作树整洁。
