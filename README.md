# Codex Portable 0.2.6 · Windows x64

[下载 Windows x64 单文件 EXE](https://github.com/Asnowww/Codex-VPS/releases/download/v0.2.6/CodexPortable-0.2.6.exe)　｜　[历史版本](https://github.com/Asnowww/Codex-VPS/releases)

这是独立开发的非官方客户端。**新项目默认完全访问**，请只连接可信服务器并使用可信项目。升级前请保存未发送的内容并关闭旧版。

程序由独立客户端和 VPS 上的 Codex 共同工作。只需复制 EXE。当前版本未数字签名，依赖 Windows 自带的 .NET Framework 4.8 和 Windows PowerShell 5.1。首次启动会解包到当前用户的 `%LOCALAPPDATA%\CodexPortable\runtime`。在这台机器上首次解包超过两分钟，再次启动约两秒。首次运行时请等主窗口出现。

## v0.2.6 更新

- 在侧栏切换 VPS 和 Windows 文件夹，或使用前进、后退时，按账号、远端工作目录、Windows 文件夹和聊天分别恢复草稿与附件。新聊天拥有独立草稿。未发送内容只在当前进程内保留，退出后清空。
- 默认开启 SSH 自动重连，可在连接设置中关闭或在断线提示中取消。断线后从 1 秒起逐步延长等待时间，最长 30 秒，最多尝试 10 次。手动断开后不重试。指纹改变或认证失败时停止重试。
- 重连成功后尝试恢复上次聊天和项目权限。不会自动重新发送消息、上传文件或再次执行命令。断线前已发出的操作可能已生效，请核对后再决定是否重试。
- 调整窗口圆角、边框、侧栏缩进、输入框和表格间距。

## 文件附件

拖放普通文件到聊天窗口，或点击输入框的“+”多选。也可粘贴剪贴板文件。附件卡片标明大小和发送方式，点击 × 移除。目录请先压缩。客户端不按文件扩展名、单个文件大小或 4 件上限拒绝附件。

- **图片直发**。常见 PNG、JPEG、WebP 在单条消息合计 8 MiB 的直发预算内，通过原有图片接口发送。超出预算的原图改走文件路径，部分图片会附带缩略图。
- **本机引用**。Windows 项目直接使用磁盘原路径，请保留原文件。路径、图片预览及工具读取的内容会经 VPS 发给模型。没有磁盘路径的剪贴板附件分块存入本机临时目录。逐次批准模式下，项目外文件可通过批准的 PowerShell 命令处理。
- **上传至 VPS**。点击发送后，客户端通过 SSH 的 SFTP 子系统按 1 MiB 分块上传原文件，显示进度并允许取消。每个文件独立存放在远端工作目录下的 `.codex-attachments-<随机编号>`，即使模型为只读模式，用户主动发送附件也会在该目录写入文件。需要 SFTP、目录写权限及足够空间。已完成的文件会保留以便继续处理，使用完毕可自行清理。异常断线可能留下未完成的文件。
- 附件不是自动执行的指令。实际能否解析取决于模型、对应工具、系统权限、存储和服务端限制。视频等文件可能需要额外解码工具。

## 查看额度

连接 VPS 后点击顶部“帮助”右侧的“额度”。面板按远端 Codex 返回的实际时长显示剩余百分比、进度条和本机时间的重置日期，支持手动刷新和服务端推送。五小时、七天、额外模型额度、点数和可用重置次数以当前账号实际返回为准。API 密钥或第三方服务可能不提供 ChatGPT 订阅额度。

## 数学公式

客户端内置 KaTeX 和字体，支持行内公式 `$x^2$`、`\(x^2\)` 和独立公式 `$$x^2$$`、`\[x^2\]`。独占两行的方括号之间若有明显的公式，也会尝试排版。代码块和行内代码保持原样。无法解析的公式保留源码。

## 完全访问

首次使用项目时，Windows 和 VPS 默认完全访问。可在输入框旁切换权限，Windows 可选“逐次批准”，VPS 可选“只读”或“工作区写入”。选择按主机、SSH 端口、用户名、远端工作目录和本地项目目录分别保存在本机，新建聊天、重新连接和重启后继续生效。

- Windows 完全访问允许通过盘符绝对路径和 `..` 跨目录列出、读取和写入文件。PowerShell 可在当前用户权限下执行命令、访问共享目录和联网。不会自动提升管理员权限。只在信任 VPS 和项目时启用，文件内容与命令结果可能进入远端历史。
- 在 Windows 完全访问下，`win_read` 可以读取 VPS 上已启用技能的绝对路径 `/…/SKILL.md`。客户端通过 App Server 的 `skills/list` 核对路径，再通过 `fs/readFile` 读取。需 VPS 已安装并启用技能，且支持这两个接口。读取说明不会自动安装插件、传输视频或赋予视频分析工具。
- VPS 项目的“完全访问”独立作用于 SSH 用户。它不会打开 Windows 文件访问。

## 开始使用

1. 双击 `CodexPortable-0.2.6.exe`，点击“连接 VPS”。本版沿用 0.2 系列的用户数据目录 `%APPDATA%\Codex Portable 0.2`，首次使用会从旧版读取已保存的主机资料和指纹。客户端不会将密码和私钥口令写入配置文件。重连使用当前连接保存在内存中的认证信息。首次连接新设备需独立核对指纹。
2. 首次登录后默认操作 **VPS 项目**。右上角点击 **VPS → 打开 Windows 文件夹…**，也可从“文件”菜单进入。选择单独的测试目录，顶部会变成“Windows · 文件夹名”。此时新建的聊天使用本机工具。
3. 在输入框输入“请在当前 Windows 项目中新建 hello.txt，写入 OK，然后用 PowerShell 执行 Get-Content -LiteralPath .\hello.txt 并报告结果”。如果选择了逐次批准，请核对每张卡片的路径、文件内容或命令。只有点“允许一次”才会执行。
4. 连接同一 VPS 账号和远端工作目录后，可直接在侧栏中点击原有聊天。切换文件夹时优先恢复该文件夹上一次打开的聊天。聊天历史由 VPS 持有，目录映射保存在本机。请保留原 Windows 文件夹和客户端数据目录。
5. 要停止使用本机工具，请结束当前任务，再点击顶部项目菜单切回“VPS 项目”或断开连接。

## 模型和思考强度

![模型浮层预览，使用测试数据](./model-preview.png)

点击输入框末端的模型标签打开浮层。点击浮层中的模型名称切换模型，拖动蓝色滑杆或聚焦后用方向键调节强度。右上角恢复默认，左上角闪电仅在服务端声明支持快速档时可用。模型名、强度、档数和快速模式受 VPS 实际配置影响。截图里的 GPT-6.3 Astra 和五档用于界面测试，不代表账号一定有这个模型。更改随下一轮请求传给服务端。

## 权限与数据

- 本机工具使用当前 SSH 连接上的 [Codex App Server 动态工具](https://learn.chatgpt.com/docs/app-server)。不安装常驻服务，不开放 Windows 入站端口。VPS 须有兼容的 Codex CLI 和可用的模型授权，模型服务需要支持工具调用。该协议仍属实验性，已在 CLI 0.146.0 上测试。
- 文件工具支持列出单层目录，读取、新建和替换不超过 512 KiB 的 UTF-8 文本。写入前检查目标是否存在或摘要是否一致。逐次批准模式下的文件工具拒绝路径穿越、符号链接、目录联接和多重硬链接文件。建议使用独立项目目录，先提交重要修改。
- **PowerShell 不是沙箱。** 选中的文件夹是命令起始目录。批准后的命令以当前 Windows 用户身份运行，可能访问其他目录、联网或修改系统。只运行自己核对过的命令。运行时限 90 秒，标准输出与错误合计最多保留 65,536 个字符。停止会尝试结束进程树，无法撤销已完成的修改。
- 逐次批准模式下每次本机工具请求都需批准。文件内容、命令输出等结果会经 VPS 发给模型，也可能进入远端会话历史。不要批准读取或打印私钥、密码、令牌等敏感数据的任务。Windows 项目不会自动上传整个目录。
- 本版不包含完整桌面端所有功能。没有独立交互式终端、完整 Git 审阅、浏览器、插件市场、语音、云端自动化及 Windows 桌面控制。Windows 项目不为本机第三方程序提供系统代理。断线后可自动重连，也可手动连接。
- 如果发现远程服务不认识 `dynamicTools`、`environments` 或 `item/tool/call`，核对服务器登录环境中的 `codex --version`。在支持该协议的版本创建新 Windows 会话。请勿用远端同名文件判断本地修改是否成功。

## 开发与验证

在项目目录运行 `.\build.ps1`。安装开发依赖需要 Node.js 22 和网络，运行交付版无需安装 Node.js。依赖位于 `%LOCALAPPDATA%\CodexPortable-Dev`。界面测试需将已校验的 Electron ZIP 展开到该目录下的 runtime 文件夹。

```powershell
$env:NODE_PATH = "$env:LOCALAPPDATA\CodexPortable-Dev\node_modules"
$env:CLI = (Get-ChildItem "$env:APPDATA\npm\node_modules\@openai\codex" -Recurse -Filter codex.exe | Select-Object -First 1).FullName
node test/protocol.js
node test/link.js
node test/transfer.js
Start-Process -FilePath "$env:LOCALAPPDATA\CodexPortable-Dev\runtime\electron.exe" -ArgumentList 'test/contexts.cjs' -WindowStyle Hidden -Wait
node test/windows.js
node test/ssh.js
$env:CP_WIN_TEST = '1'
node test/ssh.js
$env:CP_UI_TEST = '1'
node test/ssh.js
Start-Process -FilePath (Resolve-Path .\dist\CodexPortable-0.2.6.exe) -ArgumentList '--smoke-test' -Wait -WindowStyle Hidden
Get-Content "$env:TEMP\codex-portable-smoke.json"
```

测试使用回环 SSH、独立临时目录、真实 Codex App Server、模拟模型服务和真实 Windows 文件系统及 PowerShell。自动化测试仅在隔离测试场景中代为点选批准。最终发布程序不含测试登录接口。默认开启完全访问。
