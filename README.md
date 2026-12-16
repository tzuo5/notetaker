# Notetaker

一款给概念、公式和计算密集课程用的 Mac 笔记应用。左边跟着老师生成大纲，右边留给自己的想法，底部可以翻看和回听原话。下课后仍然是同一页。

[下载 macOS 版](https://github.com/tzuo5/notetaker/releases/latest) · [交互设计](DESIGN.md) · [绘图演示](docs/velocity.svg)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/notebook-dark.png">
  <img src="docs/notebook.png" alt="示例课堂的大纲、公式、旁注和字幕">
</picture>

[浅色外观](docs/notebook.png) · [深色外观](docs/notebook-dark.png) · [选文和格式栏](docs/format.png) · [概念卡](docs/deck.png) · [示意图](docs/diagrams.png)

## 安装

需要 **Apple Silicon 和 macOS 26 或更新版本**。语音识别使用系统的 SpeechAnalyzer，部分语言第一次使用时需要联网安装系统语音资源。

1. 在 Releases 下载 DMG，将 Notetaker 拖入 Applications。也可解压 ZIP，把应用移入应用程序文件夹。
2. 当前版本使用本地 ad hoc 签名，未经过 Apple 公证。下载版可能被 Gatekeeper 拦截。核对来源和校验值后，参阅 [Apple 关于打开应用的说明](https://support.apple.com/102445)。不需要全局关闭安全功能。
3. 在设置中选好授课语言和模型，点「测试已保存的连接」。没有云端账号也可以用「仅本机转写」。
4. 开始录音或导入音频、视频。允许录音后才会访问麦克风。也可以直接导入带时间戳的 UTF-8 VTT/SRT 字幕，纯字幕笔记没有音频回放。

## 听课和写笔记

- 「中 → 中」「英 → 英」「英 → 中」可在设置切换。课前可以附加有文本层的 PDF，扫描件暂不支持 OCR。
- 上课时先显示原话。每段新大纲保留一个短标题、1–3 条要点和必要的公式。点下划线术语可以看定义、适用条件、公式、课堂应用、易混点和原话。点「概念卡」可以逐张阅读、只看钉住的卡或跳回大纲。
- 直接点标题或要点即可增删文字。选中同一段大纲里的文字，可加粗、倾斜、加下划线、设置高亮和字色或清除样式。点段落旁的「ƒx」添加公式，双击已有公式可修改 LaTeX。
- 选中文字点「旁注」或按 ⌘⇧M，在右侧给这句话加注释。修改前面的文字时，标记会跟着移动。即使删掉整段选文，原句仍保存在旁注里。
- 也可以点右侧空白写旁注。要点还没出现时，点「正在讲」旁边的入口即可。点「问 AI」才发送自己的问题。每条旁注可独立追问。
- 翻字幕不打断大纲跟随。点一句字幕跳到大纲，再写旁注即可引用这一句。点时间回听。回放结束后可回到实时位置。
- 如果整理暂停，原话仍在。可在设置中检查服务后点「继续整理」。长录音按较长的片段整理，实时录音使用更短的片段。
- 示例笔记不含录音，试写的内容只保留到切换笔记为止。真实课堂自动保存在本机。旧笔记保留原文和原有卡片，打开时不会发给模型重新整理。

## 自动配图

根据课堂内容自动决定是否配图。应用内置 19 种示意图模板，包括运放、分压、RC 电路、活塞压缩和膨胀、受力图、弹簧、流程和反馈回路。模型选择模板并提供参数，Mac 在本机绘制矢量图。需要计算曲线时，正文先出现，图框显示「正在画图…」。应用只接受结构化参数和坐标，不执行模型生成的代码。

![运放积分器、活塞压缩、斜面受力和反馈回路的绘制示例](docs/diagrams.png)

受力图标注方向，箭头长度不代表力的大小。示意图使用典型结构。核对计算时请对照课件、板书和原话，尤其留意接线、负号、上下标与单位。导出 Markdown 时，数值图保留为数据表，示意图保留图名和可用的流程标签。

## 笔记库和快捷键

左侧栏支持按标题或文件夹名搜索。点文件夹图标新建文件夹，拖入笔记或点笔记旁的「•••」移动。移除文件夹会将其中的笔记放回「未归档」，录音仍在原处。点侧栏底部的「设置」可更改模型、语言、外观和缩放。外观默认跟随 macOS，也可在右上角切换浅色和深色。

| 操作 | 快捷键 |
| --- | --- |
| 收起或展开笔记库 | ⌘L |
| 打开设置 | ⌘, |
| 放大、缩小、恢复 100% | ⌘+、⌘−、⌘0，范围 75%–150% |
| 给选文添加旁注 | ⌘⇧M |
| 加粗、斜体、下划线 | ⌘B、⌘I、⌘U |
| 导入、导出 Markdown | ⌘O、⌘E |

## 模型和数据

默认使用 **OpenAI 订阅**，通过 Mac 上另行安装并已使用 ChatGPT 登录的 [Codex CLI](https://developers.openai.com/codex/cli/) 以非交互模式调用 GPT-6.2-Sol，推理强度 low。应用使用临时工作目录、只读沙箱和临时会话，不读取登录凭据。需要相应模型权限和可用额度。此方式依赖本机 CLI，处理长课可能产生多次模型请求。

也可选择 [OpenAI API](https://developers.openai.com/api/docs/quickstart)、[DeepSeek](https://api-docs.deepseek.com/)、[Gemini](https://ai.google.dev/gemini-api/docs/openai)、[OpenRouter](https://openrouter.ai/docs/quickstart) 或自定义 OpenAI 兼容服务。API 使用独立密钥。自定义地址填写基础路径，如 http://127.0.0.1:1234/v1，应用会追加 /chat/completions。模型名可修改。远程服务要求 HTTPS。

课堂数据保存在本机用户目录下的 Library/Application Support/Notetaker/Lectures。导入音频会保存副本，视频仅需保留音轨。移除笔记会将相应文件夹移入废纸篓，原始导入文件不受影响。API 密钥按服务和地址分开存入 macOS 钥匙串，切换服务不会复制密钥。

在获得许可后再录制或处理课程内容。语音由 Mac 转写。启用 AI 后，相关转写、课件文字、主动提交的提问及对话上下文会交给所选模型。自行确认服务商的保留规则和费用。「仅本机转写」保留字幕、原话分段、回听和手动旁注，暂不生成 AI 大纲。

## 从源码构建

在 Apple Silicon Mac 上使用含 macOS 26 SDK 的 Xcode 命令行工具、Node.js 和 npm。Swift 负责应用窗口、音频、系统语音识别、钥匙串、PDF 和本地存储。界面运行在自带的 WKWebView 内，[ProseMirror](https://prosemirror.net/) 编辑器和 [KaTeX](https://katex.org/) 公式渲染器随应用打包。

~~~sh
npm ci --ignore-scripts
Scripts/build.sh
open dist/Notetaker.app
~~~

运行 Scripts/test.sh 可检查字幕解析、旁注定位、绘图数据、兼容 API、本机语音识别与回放时间戳。Scripts/test.sh window 还会打开测试窗口，使用合成语音和独立笔记库检查外观切换、选文与格式、概念卡、示意图、缩放、文件夹和重开后的保存结果。设置 NOTE_SUB=1 后运行窗口测试会用当前 Codex 登录向模型提交合成示例。Scripts/release.sh 生成 DMG、ZIP 和 SHA-256 校验文件。
