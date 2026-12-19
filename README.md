# Historical release v0.1.0

App files recovered from the original Windows build. Renderer is bundled. Original unbundled sources unavailable. Portable EXE on GitHub Releases.

SHA256 53D939E4B519E976F3879DB0D6BE58DC563A1E603EC037249946E37FBA35FFA2

# Codex Portable 0.1.0

这是独立开发的 Windows x64 远程客户端。交付文件只有 [CodexPortable.exe](./dist/CodexPortable.exe)。使用现有 VPS 的 Codex CLI、授权和项目。此版本不包含 Windows 本地执行引擎，不改变 Windows 的代理或防火墙。

## 第一次使用

1. 双击 EXE。首次启动会向当前用户的本地应用数据目录解包 Electron，等待主窗口出现。程序未签名，请从可信位置获取并核对 SHA-256。
2. 点击中间或左下角的“连接 VPS”。填写 SSH 主机、端口和用户名。使用普通密码时让私钥栏留空。使用私钥时选择本机 OpenSSH 格式的私钥文件，有口令则填入下方口令栏。不能用公钥、MobaXterm 会话文件或密码管理器导出文件代替私钥。
3. 项目目录填 VPS 的绝对路径。留空会打开远程用户的主目录。建议使用普通用户和独立项目目录。以 root 连接时，远程操作受该账号的实际权限影响。默认请求只读沙箱和按需审批。
4. 新设备首次连接需独立核对服务器的 SSH 指纹。地址和指纹只保存在当前 Windows 用户配置中。程序不保存 SSH 密码或私钥口令。只有无口令私钥可选启动时自动连接。
5. 登录成功后输入“只回复 OK，不要运行命令”确认模型连通。再试“只读查看当前项目，告诉我使用的语言和测试入口”。输入框右侧的滑杆图标可选择模型和思考强度。在新会话发送第一条消息前，可选择工作区写入权限。
6. Enter 发送，Shift + Enter 换行。点击方形停止按钮中断。Ctrl + N 新聊天，Ctrl + K 搜索已加载的历史，Ctrl + B 切换侧栏，Ctrl + 逗号打开连接设置。右键会话可置顶、重命名或归档。当前只支持同时运行一个会话。
7. 若中途掉线，请重新连接，点击同一项目中的历史聊天恢复。不会自动重放已发出的任务。若写入或提交时掉线，请在重新操作前核对文件和 Git 状态。

## 故障定位

| 现象 | 处理 |
| --- | --- |
| 无法建立 SSH | 在同一台电脑上确认到指定 VPS 端口可达。若防火墙阻止该端口，先由网络管理员确认允许的连接路径 |
| All configured authentication methods failed | 检查 SSH 用户名、凭证、是否误选 .pub，以及服务器允许的登录方式。MobaXterm 可自动填密码并不代表配置了私钥 |
| 主机指纹改变 | 停止连接，向服务器管理员核对。请勿直接忽略警告 |
| 找不到 codex | 在 VPS 的登录终端中运行 `command -v codex`，在高级设置中填绝对路径。若使用 nvm，确保登录 shell 的 PATH 也包含相应的 node 目录 |
| 远程进程已退出 | 检查服务器上的 `codex --version`、`codex app-server --help` 和目录权限。要求 Linux / POSIX 兼容登录 shell |
| 提示登录或没有模型 | 用相同的 VPS 用户检查 `codex login status`，确认该账号或模型提供商在服务器端已可用 |
| Windows 应用控制阻止运行 | 让设备管理员审核应用和签名要求。此版本依赖系统已有的 .NET Framework 4.8 和可写的用户数据目录 |

## 数据与边界

- 运行文件缓存在 `%LOCALAPPDATA%\CodexPortable\runtime`。连接元数据和本机置顶索引位于 `%APPDATA%\Codex Portable`，其中 `connection.json` 中有目标主机、用户名、密钥路径、项目目录和指纹。可执行文件不内嵌个人配置。移动到新电脑需要重新配置。
- 发送的文字与图片会交给所选 VPS 上的 Codex 和其模型服务。工作区、命令和会话历史在远端。没有后台驻留保证。未接入 Windows 本机文件编辑、Windows 桌面操作、独立终端、内置浏览器、插件市场、dot、资料空间、语音和云自动化。代码审查入口会填入审查提示词。
- 不包含系统 VPN、全机代理或本地 Codex 运行时。未提供自动重连。未实现所有原版桌面功能或逐像素验收。基础界面根据用户提供的深色截图实现。
- SSH 直接通过内置 ssh2 库建立。不会自动读取 MobaXterm 保存的密码、SSH config 或系统代理。私钥认证目前使用本机所选文件。未支持多步交互认证和 SSH 跳板链。

## 构建和验证

在 Windows x64 上用 Node.js 22 和系统 .NET Framework 编译器运行 `.\build.ps1`。首次构建需要网络获取锁定版本的 npm 依赖和 Electron。常规运行不需要 Node.js。构建缓存位于 `%LOCALAPPDATA%\CodexPortable-Dev`。打包前校验 Electron 压缩包，内置第三方许可证。构建产生的 PE 没有代码签名。

```powershell
$env:NODE_PATH = "$env:LOCALAPPDATA\CodexPortable-Dev\node_modules"
$env:CLI = (Get-ChildItem "$env:APPDATA\npm\node_modules\@openai\codex" -Recurse -Filter codex.exe | Select-Object -First 1).FullName
node test/ssh.js
$env:CP_UI_TEST = '1'
node test/ssh.js
Start-Process -FilePath (Resolve-Path .\dist\CodexPortable.exe) -ArgumentList '--smoke-test' -Wait -WindowStyle Hidden
Get-Content "$env:TEMP\codex-portable-smoke.json"
```

界面集成测试额外需要将已验证的 Electron 压缩包展开到构建缓存的 runtime 子目录。测试在回环地址上启动临时 SSH 服务，使用真实 codex app-server、隔离的 CODEX_HOME 和固定流式回复，不使用真实模型配额。测试服务模拟远端 shell，因此 Linux 登录脚本及目标 VPS 的认证、模型可用性须另行验证。

