# 实时协作指南（GitHub Codespaces + Live Share）

本项目支持通过 **GitHub Codespaces** 启动云端开发环境，并使用 VS Code **Live Share** 进行实时协作：多人可以同时看到彼此的光标、一起编辑代码、共享终端和共同调试，体验类似在线文档。

## 协作前准备

- 一个 GitHub 账号。
- 主机（创建 Codespace 的人）需要对 GitHub 仓库有访问权限。
- 协作者只需拿到 Live Share 链接，并准备 GitHub 或 Microsoft 账号用于登录。
- 如果协作者还需要自己执行 `git push` 或创建分支，请先由仓库管理员在 GitHub 仓库的 **Settings → Collaborators → Add people** 中把对方加为协作者，并授予 **Write** 权限。

## 主机（创建并分享协作环境）

1. 打开 GitHub 仓库页面，点击 **Code → Codespaces → Create codespace on main**（或点击 **New with options** 选择配置）。
2. GitHub 会在浏览器中打开云端 VS Code，并自动准备项目环境。
3. 在左侧活动栏点击 **扩展（Extensions）**，搜索 **Live Share**，安装 Microsoft 提供的 **Live Share** 扩展。
4. 在左侧活动栏点击 **Live Share** 图标。
5. 点击 **Share**，Live Share 会自动生成协作链接并复制到剪贴板。
6. 把链接发给协作者；协作者打开链接即可加入。
7. 如果希望对方只能查看、不能修改代码，在点击 **Share** 后选择 **Make read-only**。
8. 协作结束后，回到 Live Share 面板点击 **Stop sharing** 停止共享；不再使用时请手动停止或删除 Codespace，避免持续占用额度。

## 协作者（通过链接加入）

1. 在浏览器中打开主机发来的 Live Share 链接。
2. 使用 GitHub 或 Microsoft 账号登录并接受邀请。
3. 加入后即可实时看到主机的光标和选区，与主机同时编辑文件、查看共享终端，并参与协同调试。
4. 只读链接只能查看，无法修改文件；如需编辑，请让主机重新发送可编辑链接，或使用只读模式之外的普通 Share 链接。

## 权限与注意事项

- **Live Share 链接与仓库协作者权限相互独立**：拿到链接的人可以加入实时会话，但这不等于对方拥有仓库的写权限。
- 需要独立推送代码、创建分支或管理 Issue / PR 的协作者，仍须由管理员在 **Settings → Collaborators** 中添加并授予 **Write** 权限。
- 不要把 Live Share 链接公开到聊天群或公开网页；链接相当于临时协作凭证，用完请停止共享。
- **Codespace 空闲超时只对启动 Codespace 的主机生效**：即使协作者仍在编辑，主机长时间不操作也可能触发自动停止。可以在 GitHub 的 **Settings → Codespaces → Default idle timeout** 中调长超时时间；协作结束后建议主动停止 Codespace。
- Codespaces 可用额度与配额取决于主机 GitHub 账号的方案，长期协作前请留意用量。
