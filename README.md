# Notetaker

一款给概念、公式和计算密集课程用的 Mac 笔记应用。左边跟着老师生成大纲，右边留给自己的想法，底部可以翻看和回听原话。下课后仍然是同一页。

[下载 macOS 版](https://github.com/tzuo5/notetaker/releases/latest) · [交互设计](DESIGN.md) · [绘图演示](docs/velocity.svg)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/notebook-dark.png">
  <img src="docs/notebook.png" alt="示例课堂的大纲、公式、旁注和字幕">
</picture>

查看同一页笔记的[浅色外观](docs/notebook.png)和[深色外观](docs/notebook-dark.png)。

## 安装

需要 **Apple Silicon 和 macOS 26 或更新版本**。语音识别使用系统的 SpeechAnalyzer，部分语言第一次使用时需要联网安装系统语音资源。

1. 在 Releases 下载 DMG，将 Notetaker 拖入 Applications。也可解压 ZIP，把应用移入应用程序文件夹。
2. 当前版本使用本地 ad hoc 签名，未经过 Apple 公证。下载版可能被 Gatekeeper 拦截。核对来源和校验值后，参阅 [Apple 关于打开应用的说明](https://support.apple.com/102445)。不需要全局关闭安全功能。
3. 在设置中选好授课语言和模型，点「测试已保存的连接」。没有云端账号也可以用「仅本机转写」。
4. 开始录音或导入音频、视频。允许录音后才会访问麦克风。也可以直接导入带时间戳的 UTF-8 VTT/SRT 字幕，纯字幕笔记没有音频回放。

## 使用

- 外观默认跟随 macOS。点窗口右上角的外观图标，或在「设置 → 外观」选择浅色、深色或跟随系统。选择会立即保存在这台 Mac 上，切换时可继续录音和写旁注。
- 「中 → 中」「英 → 英」「英 → 中」可在设置切换。课前可以附加有文本层的 PDF，扫描件暂不支持 OCR。
- 上课时先显示原话，按小段异步补充标题、要点和公式。数值图用受限的坐标数据绘制，不执行模型提供的代码。大纲和配图分别排队，图还没画好时可以继续记。
- 点下划线词看定义。点右侧空白写旁注。没有对应要点时，点「正在讲」旁边的入口即可。点「问 AI」才发送自己的问题。每条旁注可独立追问。
- 翻字幕不打断大纲跟随。点一句字幕跳到大纲，再写旁注即可引用这一句。点时间回听。回放结束后可回到实时位置。
- 如果整理暂停，原话仍在。可在设置中检查服务后点「继续整理」。长录音按较长的片段整理，实时录音使用更短的片段。
- 快捷键支持 ⌘O 导入、⌘L 笔记库、⌘E 导出 Markdown 和 ⌘, 设置。导出的图表以数据表形式保存。
- 示例笔记不含录音，试写的内容只保留到切换笔记为止。真实课堂自动保存在本机。检查公式时请对照原话、课件和板书，尤其留意负号、上下标与单位。

## 模型和数据

默认使用 **OpenAI 订阅**，通过 Mac 上另行安装并已使用 ChatGPT 登录的 [Codex CLI](https://developers.openai.com/codex/cli/) 以非交互模式调用 GPT-6.2-Sol，推理强度 low。应用使用临时工作目录、只读沙箱和临时会话，不读取登录凭据。需要相应模型权限和可用额度。此方式依赖本机 CLI，处理长课可能产生多次模型请求。

也可选择 [OpenAI API](https://developers.openai.com/api/docs/quickstart)、[DeepSeek](https://api-docs.deepseek.com/)、[Gemini](https://ai.google.dev/gemini-api/docs/openai)、[OpenRouter](https://openrouter.ai/docs/quickstart) 或自定义 OpenAI 兼容服务。API 使用独立密钥。自定义地址填写基础路径，如 http://127.0.0.1:1234/v1，应用会追加 /chat/completions。模型名可修改。远程服务要求 HTTPS。

课堂数据保存在本机用户目录下的 Library/Application Support/Notetaker/Lectures。导入音频会保存副本，视频仅需保留音轨。移除笔记会将相应文件夹移入废纸篓，原始导入文件不受影响。API 密钥按服务和地址分开存入 macOS 钥匙串，切换服务不会复制密钥。

在获得许可后再录制或处理课程内容。语音由 Mac 转写。启用 AI 后，相关转写、课件文字、主动提交的提问及对话上下文会交给所选模型。自行确认服务商的保留规则和费用。「仅本机转写」保留字幕、原话分段、回听和手动旁注，暂不生成 AI 大纲。

## 从源码构建

在 Apple Silicon Mac 上使用含 macOS 26 SDK 的 Xcode 命令行工具、Node.js 和 npm。Swift 负责应用窗口、音频、系统语音识别、钥匙串、PDF 和本地存储。界面运行在自带的 WKWebView 内，公式使用随包附带的 [KaTeX](https://katex.org/)。

~~~sh
npm ci --ignore-scripts
Scripts/build.sh
open dist/Notetaker.app
~~~

运行 Scripts/test.sh 可检查字幕解析、旁注定位、绘图数据、兼容 API、本机语音识别与回放时间戳。Scripts/test.sh window 还会打开测试窗口，使用合成语音和独立笔记库检查外观切换、窄窗口下的公式、旁注编辑和保存。设置 NOTE_SUB=1 后运行窗口测试会用当前 Codex 登录向模型提交合成示例。Scripts/release.sh 生成 DMG、ZIP 和 SHA-256 校验文件。
