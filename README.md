# Historical release v0.2.0

App files recovered from the original Windows build. Renderer is bundled. Original unbundled sources unavailable. Portable EXE on GitHub Releases.

SHA256 529579F2DB579C34A3C2B87D0B928F1C2767AD2FB0C87595C55F66535111C75A

# Codex Portable 0.2.0 · Windows x64

[打开新版单文件程序](./dist/CodexPortable-0.2.0.exe)　｜　[0.1.0 旧版说明](./README-0.1.md)

程序由独立客户端和 VPS 上的 Codex 共同工作。只需复制 EXE。当前版本未数字签名，依赖 Windows 自带的 .NET Framework 4.8 和 Windows PowerShell 5.1。首次启动会解包到当前用户的 `%LOCALAPPDATA%\CodexPortable\runtime`。在这台机器上首次解包超过两分钟，再次启动约两秒。首次运行时请等主窗口出现。

## 开始使用

1. 双击 `CodexPortable-0.2.0.exe`，点击“连接 VPS”。新版使用独立的用户数据目录 `%APPDATA%\Codex Portable 0.2`，首次使用会从旧版读取已保存的主机资料和指纹。密码和私钥口令不落盘。首次连接新设备需独立核对指纹。
2. 登录后默认操作 **VPS 项目**。右上角点击 **VPS → 打开 Windows 文件夹…**，也可从“文件”菜单进入。选择单独的测试目录，顶部会变成“Windows · 文件夹名”。此时新建的聊天使用本机工具。
3. 在输入框输入“请在当前 Windows 项目中新建 hello.txt，写入 OK，然后用 PowerShell 执行 Get-Content -LiteralPath .\hello.txt 并报告结果”。核对每张卡片的路径、文件内容或命令。只有点“允许一次”才会执行。也可以拒绝或停止。
4. 要恢复 Windows 聊天，请连接同一 VPS 用户、同一远端工作目录，再重新选择原来的 Windows 目录。历史由 VPS 持有，本机保留目录与会话的对应关系。切换项目会开始新聊天，不会将已有 VPS 会话的执行位置自动改到本机。
5. 要停止使用本机工具，请结束当前任务，再点击顶部项目菜单切回“VPS 项目”或断开连接。

## 模型和思考强度

![模型浮层预览，使用测试数据](./model-preview.png)

点击输入框末端的模型标签打开浮层。点击浮层中的模型名称切换模型，拖动蓝色滑杆或聚焦后用方向键调节强度。右上角恢复默认，左上角闪电仅在服务端声明支持快速档时可用。模型名、强度、档数和快速模式受 VPS 实际配置影响。截图里的 GPT-6.3 Astra 和五档用于界面测试，不代表账号一定有这个模型。更改随下一轮请求传给服务端。

## 权限与数据

- 本机工具使用当前 SSH 连接上的 [Codex App Server 动态工具](https://learn.chatgpt.com/docs/app-server)。不安装常驻服务，不开放 Windows 入站端口。VPS 须有兼容的 Codex CLI 和可用的模型授权，模型服务需要支持工具调用。该协议仍属实验性，已在 CLI 0.146.0 上测试。
- 文件工具支持列出单层目录，读取、新建和替换不超过 512 KiB 的 UTF-8 文本。写入前检查目标是否存在或摘要是否一致。拒绝路径穿越、符号链接、目录联接和多重硬链接文件。建议使用独立项目目录，先提交重要修改。
- **PowerShell 不是沙箱。** 选中的文件夹是命令起始目录。批准后的命令以当前 Windows 用户身份运行，可能访问其他目录、联网或修改系统。只运行自己核对过的命令。运行时限 90 秒，标准输出与错误合计最多保留 65,536 个字符。停止会尝试结束进程树，无法撤销已完成的修改。
- 每次本机工具请求都需批准。文件内容、命令输出等结果会经 VPS 发给模型，也可能进入远端会话历史。不要批准读取或打印私钥、密码、令牌等敏感数据的任务。Windows 项目不会自动上传整个目录。
- 本版不包含完整桌面端所有功能。没有独立交互式终端、完整 Git 审阅、浏览器、插件市场、语音、云端自动化及 Windows 桌面控制。Windows 项目不为本机第三方程序提供系统代理。断线后手动重新连接，不自动重放上轮操作。
- 如果发现远程服务不认识 `dynamicTools`、`environments` 或 `item/tool/call`，核对服务器登录环境中的 `codex --version`。在支持该协议的版本创建新 Windows 会话。请勿用远端同名文件判断本地修改是否成功。

## 开发与验证

在项目目录运行 `.\build.ps1`。安装开发依赖需要 Node.js 22 和网络，运行交付版无需安装 Node.js。依赖位于 `%LOCALAPPDATA%\CodexPortable-Dev`。界面测试需将已校验的 Electron ZIP 展开到该目录下的 runtime 文件夹。

```powershell
$env:NODE_PATH = "$env:LOCALAPPDATA\CodexPortable-Dev\node_modules"
$env:CLI = (Get-ChildItem "$env:APPDATA\npm\node_modules\@openai\codex" -Recurse -Filter codex.exe | Select-Object -First 1).FullName
node test/protocol.js
node test/windows.js
node test/ssh.js
$env:CP_WIN_TEST = '1'
node test/ssh.js
$env:CP_UI_TEST = '1'
node test/ssh.js
Start-Process -FilePath (Resolve-Path .\dist\CodexPortable-0.2.0.exe) -ArgumentList '--smoke-test' -Wait -WindowStyle Hidden
Get-Content "$env:TEMP\codex-portable-smoke.json"
```

测试使用回环 SSH、独立临时目录、真实 Codex App Server、模拟模型服务和真实 Windows 文件系统及 PowerShell。自动化测试仅在隔离测试场景中代为点选批准。最终发布程序不含测试登录或自动批准接口。

