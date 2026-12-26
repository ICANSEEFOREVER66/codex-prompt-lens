<h1 align="center">
  <img src="skills/prompt-lens/assets/lens.svg" alt="" width="36" height="36">
  让你的 Codex 也拥有内置的优化提示词 Skill
</h1>

<p align="center"><strong>Prompt Lens · 用自己的 API 优化提示词，对照原文改好，再填入 Codex 草稿。</strong></p>

<p align="center"><strong>v2.6.0 · 双框对照与一键更新</strong> · <a href="#在-codex-里打开面板">启用侧栏入口</a> · <a href="./docs/panel.md">面板说明</a></p>

<p align="center"><a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.6.0/codex-prompt-lens-v2.6.0.zip"><strong>下载完整包 ZIP</strong></a> · <a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.6.0/Prompt-Lens.html">离线网页</a> · <a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.6.0/prompt-lens.skill">仅下载 Skill</a> · <a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/tag/v2.6.0">更新说明与校验值</a></p>

Prompt Lens 是可安装到 Codex 的第三方技能，配有独立面板和会话面板。它帮你把任务目标、限制和输出要求写清楚。比如整理会议记录时强调「不要推测负责人」，修复代码时保留「不改现有接口」。**修改前** 保留原文，**修改后** 直接显示一份可编辑的提示词。你可以边对照边改，也可以继续提修改意见。

本项目的创意和部分代码基于 [PromptOptimizer（原项目）](https://github.com/linshenkx/prompt-optimizer)。一键优化和按反馈修订的交互借鉴了该项目。自定义 API 中分离开头 `<think>` 内容的代码改编自 [v2.1.0 的流式处理实现](https://github.com/linshenkx/prompt-optimizer/blob/2a0151ab812d808320d8154ec8e6079d4382cde2/packages/core/src/services/llm/adapters/abstract-adapter.ts#L160-L303)，沿用该版本的 [MIT 许可](https://github.com/linshenkx/prompt-optimizer/blob/2a0151ab812d808320d8154ec8e6079d4382cde2/LICENSE)。

- **想从 Codex 侧栏打开**，下载完整包并[启用侧栏入口](#在-codex-里打开面板)。支持该功能的客户端重启后，可以从左侧打开独立优化页，或在右侧会话面板中处理当前草稿。
- **想先改好再发**，打开[智能面板](#启动智能面板)，选择自己的 API，在「修改后」里预览、编辑和复制。支持回填的环境还可以把结果放进 Codex 草稿，**由你手动发送**。
- **想让 Codex 结合当前对话优化**，安装 [Codex 技能](#安装-codex-技能)。默认手动调用，普通任务等你明确回复「采用」后才执行。

[快速安装](#快速安装) · [离线试用](#离线试用) · [一键更新](#检查与安装更新) · [全局提示词](#编辑全局提示词) · [配置自定义 API](#配置自定义-api) · [会话面板与回填](#在-codex-里打开面板) · [常见问题](#常见问题)

## 快速安装

推荐下载 [v2.6.0 完整包](https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.6.0/codex-prompt-lens-v2.6.0.zip)，解压并准备 [Node.js](https://nodejs.org/) 18.18 或更高版本。将面板注册到 Codex 还需要可用的 Codex CLI。

1. Windows 双击 `Prompt-Lens.cmd`，新用户选 `2` 安装手动调用的聊天技能，再选 `5` 注册会话面板。已有旧版的用户请按[升级说明](#检查与安装更新)保留原模式。
2. 重启 Codex，打开 Prompt Lens。点 **API 设置**，接入自己的模型。保存后在 **修改前** 输入需求，点 **一键优化**。
3. 在 **修改后** 对照原文编辑结果，点 **复制** 或 **填入对话框**。填入后由你检查并发送。以后有新版时，面板会提醒你更新这两个已安装的组件。

也可以从解压目录运行命令。只想在浏览器里优化时，可跳过安装，直接[启动智能面板](#启动智能面板)。

```sh
node setup.mjs install
node panel-setup.mjs install
```

## 离线试用

第一次体验可以直接用离线网页。无需安装 Node.js、登录 Codex 或填写 API 密钥。

1. **打开网页**　下载 [Prompt-Lens.html](https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.6.0/Prompt-Lens.html)，用浏览器打开。完整包中的 [panel/index.html](panel/index.html) 是同一份网页。
2. **输入需求**　离线网页默认使用 **本地规则**。点一次 **试用示例**。第一个示例使用「通用」方向。你也可以自己输入需求。
3. **查看结果**　点 **一键优化**，或按 `Ctrl + Enter`（Mac 用 `⌘ + Enter`）。生成后直接在 **修改后** 里改字，点 **复制** 即可粘贴到常用的 AI 对话框。

**下一条怎么开始？** 直接替换「修改前」的文字，再点 **一键优化**。修改原文会清除旧结果。点 **清空结果** 可保留原文，点 **清空** 会清除两框内容。

### 试用示例 · 整理会议记录

**修改前**

> 帮我整理这次会议的记录，只保留决定和待办事项，不要补写没有提到的负责人。

**修改后 · 本地规则示例**

```text
【任务目标】
请整理这次会议的记录。

【原始约束】
只保留决定和待办事项，不要补写没有提到的负责人。

【处理方向】
围绕原目标组织内容，遵守已给出的范围与格式，不把未说明的细节当作事实。
```

你可以先检查「不要补写负责人」这条限制是否保留，再把提示词和实际会议记录一起交给 AI。

## 启动智能面板

如果想让 AI 自动判断优化方向，或根据反馈继续修改，使用完整包里的智能面板。面板可独立运行，无需安装技能。

1. 下载并解压 [v2.6.0 完整包](https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.6.0/codex-prompt-lens-v2.6.0.zip)，安装 [Node.js](https://nodejs.org/) 18.18 或更高版本。无需运行 `npm install`。
2. 打开包含 `package.json` 的文件夹。**Windows** 双击 `启动智能面板.cmd`。**macOS / Linux** 在此目录打开终端，运行 `node mcp/launch.mjs`。
3. 保持启动窗口开启。若浏览器未自动打开，把终端显示的完整本机地址复制到浏览器。端口每次启动可能不同。使用完毕后，在终端按 `Ctrl + C` 停止服务。
4. 写下需求，选择引擎和方向，点 **一键优化**。原文留在 **修改前**，新内容直接出现在 **修改后**。你可以在结果框里继续改字。下方的 **复制** 和 **填入对话框** 都会读取当前结果。回填只准备草稿，不会自动发送。

| 选择引擎和方向，点击「一键优化」 | 直接改结果，或换一条需求再点「一键优化」 |
| :---: | :---: |
| [![原始需求和引擎、方向、强度三个选项](docs/preview.png)](docs/preview.png) | [![修改后、填入对话框按钮和反馈输入框](docs/result.png)](docs/result.png) |

截图用模拟响应演示自定义 API 的操作，点击可查看大图。生成时，[加载动画](docs/loading.png)和文字都在「修改后」框里显示，页面不会跳转。

## 编辑全局提示词

自 v2.4.1 起，面板预填了一份面向编程助手的英文提示词，要求跟随原始需求的语言，只改写需求，篇幅以 800 个字符为参考。用中文输入，默认仍用中文改写。升级会保留已保存的自定义内容，想切换到新版预设可点 **恢复默认 → 保存**。

1. 在本机智能面板顶部点 **全局提示词**。也可以在 Windows 菜单中选 `9`，或运行 `node mcp/launch.mjs --prompt` 直接打开编辑器。
2. 编辑已经填好的优化要求。例如加上一句「整理采访时保留说话人和原话，按问答分段」。点击 **保存**，下次优化和修订就会使用新要求。
3. 想撤销自定义内容，点 **恢复默认**，核对后再点 **保存**。关闭而不保存会放弃本次修改。

设置由同一用户的聊天技能和自定义 API 共享。它只影响改写方式，不修改 Codex 全局指令或触发模式。本轮明确要求优先。优化时偏好会一起交给所选模型，请勿填写密钥。离线网页与本地规则不使用这个设置。

<details>
<summary>查看预填内容和编辑界面</summary>

```text
You are a Prompt Engineering Expert specializing in improving user prompts for a development code assistant. When given a prompt, analyze and enhance it to create a more effective version while maintaining its core purpose. The requests are being made to an AI assistant that specializes in writing code.

TASK: When given a prompt, analyze and enhance it to create a more effective version while maintaining its core purpose. The requests are being made to an AI assistant that specializes in writing code.

ANALYSIS PROCESS:
Evaluate the original prompt:
- Identify the main objective
- Note any ambiguities or gaps
- Assess the clarity of instructions
- Check for missing context
Apply these prompt engineering principles:
- Write clear, specific instructions
- Include necessary context
- Set explicit parameters and constraints
- Structure the output format
- Add relevant examples
- Match tone and complexity to the use case
- Remove redundant information
Create the enhanced version:
- Maintain the original goal
- Incorporate identified improvements
- Ensure clarity and completeness
- Be realistic in the features to add
- Do NOT request guides/how-tos unless the user asks
- Do NOT ask for code snippets
- Do NOT suggest specific technologies unless mentioned in the user's prompt
- Do NOT explain HOW to do things, focus on WHAT
- Do NOT answer questions - expand/rewrite them to be more detailed
IMPORTANT CONSTRAINTS:
1. Language matching is the highest priority - You MUST strictly respond in the exact same language as the user's input. If the user writes in Chinese, respond in Chinese; if the user writes in English, respond in English; if the user uses another language, respond in that same language. Do not mix languages unless the user's input itself mixes languages.
2. Keep the enhanced prompt concise - maximum length should be around 800 characters
FORMAT: Provide only the enhanced prompt with no additional commentary.

Example:
"A website for my dog"
Enhanced prompt:
"Design a personalized Next.js website dedicated to showcasing my dog. Include sections such as a photo gallery, a biography detailing the dog's breed, age, and personality traits, and a blog for sharing stories or updates about your dog's adventures. Add a contact form for visitors to reach out with questions or comments. Ensure the website is visually appealing and easy to navigate, with a responsive design that works well on both desktop and mobile devices."

Example:
"Convert this to a friendly tone, maintain technical details but reduce bullets in favor of narrative. Remove any jargon like 'genie router'. Use canvas"
Enhanced prompt:
```

![全局提示词编辑器，提供预填内容、字数、恢复默认和保存](docs/global-prompt.png)

保存位置为 `$CODEX_HOME/prompt-lens/global-prompt.txt`，默认在 `~/.codex/prompt-lens/`。最多 4000 个 UTF-16 码元，恢复默认后删除该偏好文件。

</details>

## 选择优化引擎

| 引擎 | 适合什么情况 | 开始前要做什么 |
| --- | --- | --- |
| **自定义 API（推荐）** | 用 DeepSeek 或其他兼容模型，服务支持流式响应时可边生成边看 | 在本机智能面板右上角打开 **API 设置**，按[下方步骤](#配置自定义-api)保存服务。按服务商规则计费。 |
| **本地规则** | 离线整理目标和限制，不把文字发给模型 | 手动选择方向。无需账号或密钥，不支持智能识别、强度选择和多轮修订。 |

### 调整结果

- **选方向**　可以选通用、编程开发、写作表达、忠实整理或自定义。比如整理课堂口述稿时，选 **自定义**，填入「保留老师原话和课堂问答，只校正错字并分段」。
- **选强度**　使用自定义 API 时可以让它 **智能识别** 方向。轻度侧重措辞，标准兼顾措辞和结构，深度会重新梳理目标与限制。
- **开始新需求**　在「修改前」替换文字，点 **一键优化** 或按 `Ctrl / ⌘ + Enter`。面板从第 1 轮开始，沿用当前选项，自定义 API 还会读取全局提示词。上一次的原文和反馈不会附加到新请求。
- **继续改这一条**　使用自定义 API 时，在「还想怎样调整？」里写下反馈，例如「把决定和待办分成两组」，点 **继续优化**。这会一并提交本轮原始需求、当前编辑后的结果和反馈。要保留上一版请先复制。按 `Esc` 可以取消生成。

### 配置自定义 API

1. 在本机智能面板点 **API 设置**。填写服务地址、模型 ID 和密钥。可选用预填的 DeepSeek 地址，也可以接入其他兼容 OpenAI Chat Completions 的服务。
2. 默认勾选 **优先使用自定义 API（推荐）**，点 **保存并使用**。取消勾选后，下次打开面板默认用本地规则。
3. 已经配置过时，点 **API 设置 → 更改 API 设置**。改完点 **保存更改**。地址不变时，密钥留空可沿用原值。更换远程地址需重新填写密钥。使用 DeepSeek 官方地址时，保存后可以点 **测试连接** 检查模型和余额状态，不发送提示词。
4. 从 Codex 会话面板进入时，点 **配置 API** 或 **更改 API 设置** 打开本机设置页。宿主没打开页面时，点 **复制地址**，在本机浏览器访问。保存后回到会话面板点 **刷新配置**。

密钥只填在本机设置页。Windows 使用当前账户加密保存。macOS 和 Linux 的配置只在当前服务进程内有效。点 **一键优化** 会把原文和优化偏好发给所选服务，点 **继续优化** 还会带上当前结果和反馈。请在 **API 设置** 核对目标服务和模型。[查看连接排查与密钥管理](docs/panel.md#配置-deepseek-或其他兼容接口)

**需要单独购买 Codex API 吗？** 使用自定义 API 只需要你所选服务的账户和模型权限。面板不再启动 Codex CLI 生成提示词。直接在聊天中调用技能仍由当前 Codex 会话处理，只有你在本轮明确指定自定义 API 才会把正文交给该服务。

## 检查与安装更新

从 v2.6.0 开始，本机智能面板和支持工具调用的 Codex 会话面板会在打开及运行期间检查正式发布版本，通常每 6 小时复查一次。发现可安装的新版本时，面板内会出现提醒。点 **一键更新** 后再重启 Codex 或重新启动本机智能面板。在 **使用说明** 里可以关闭 **自动检查**，需要时点 **检查更新**。关闭面板后没有常驻推送服务。

- **安装范围**　用完整包安装的聊天技能和已注册的会话面板可一起更新。只安装了其中一个，就只更新该组件。更新保留 API 配置、全局提示词、方向、触发模式和侧栏设置。启动脚本会优先加载已安装且校验通过的更新版本。
- **从 v2.5.0 或更早版本升级**　首次下载新版完整包，在新目录运行 `node setup.mjs install` 和 `node panel-setup.mjs install`，再重新打开 Codex。只需要其中一个组件时，运行对应的命令即可。
- **未安装或无可用的更新包**　请重新下载完整包。单独打开的 HTML、手动复制的 Skill 和解压目录不会被在线更新覆盖。升级失败可查看[排查说明](docs/panel.md#检查与安装更新)。

## 安装 Codex 技能

从完整 ZIP 解压后的项目目录运行命令。Windows 也可以双击 `Prompt-Lens.cmd`，输入对应数字并按回车。安装或切换模式后，打开一个新的 Codex 会话。

| 你想怎样使用 | Windows 菜单 | 终端命令 |
| --- | :---: | --- |
| **手动触发（默认）**，需要时输入 `$prompt-lens` 或在技能菜单选中它 | `2` | `node setup.mjs passive` |
| **主动触发（可选）**，每个独立新任务先预览 | `1` | `node setup.mjs active` |
| 查看安装位置、当前模式和优化方向 | `4` | `node setup.mjs status` |

**只有主动模式会写入全局预览规则。** 切回手动模式会移除 Prompt Lens 添加的规则，保留你的其他指令。只使用智能面板时可以跳过技能安装。

### 在对话中试一次

把下面这段内容复制到新的 Codex 会话并发送。

```text
$prompt-lens
方向=只提取已经确定的事项，保留原文中的时间
请把下面的会议记录整理成决定和待办两组，不要推测负责人。
会议记录：大家决定周五上线。上线前要完成回归测试，负责人还没定。
```

看到定向版后，根据需要回复。

| 你的回复 | 接下来会发生什么 |
| --- | --- |
| `采用` | Codex 按最新定向版执行一次任务。 |
| `再改，把待办写成勾选清单` | 生成一份修订版，再等你确认。 |
| `取消` | 结束本次优化，不执行任务。 |

只想得到提示词时，在最初的请求中另起一行写 `仅优化`，预览后回复 `返回定向版`。单独回复「好的」或「不采用」不会触发执行。主动模式下，想临时跳过预览，可在整条消息开头写 `直接执行：` 并紧跟任务。

<details>
<summary><strong>设置长期使用的优化方向</strong></summary>

Windows 在 `Prompt-Lens.cmd` 里选 `3`，再选择通用、编程、写作、忠实整理或自定义。也可以按需运行以下任一命令。

```sh
node setup.mjs set --direction faithful
node setup.mjs set --custom "保留说话人的口吻，按问题和回答分段"
node setup.mjs set --direction balanced
```

本轮请求中的 `方向=` 优先。面板上的方向只作用于当前草稿。

</details>

<details>
<summary><strong>在聊天中单次指定自己的 API</strong></summary>

默认由当前 Codex 会话优化。Windows 用户注册下方的会话面板、保存本机 API 设置后，可以在请求中明确指定自定义 API。发送以下示例会将指定的文字交给已配置的服务。

```text
$prompt-lens
引擎=自定义 API
仅优化
整理这次会议记录，保留决定和待办事项。
```

会话中一次性显示结果。需要流式预览时，请使用本机智能面板。

</details>

## 在 Codex 里打开面板

**Windows 桌面版**可以在当前会话右侧的内置浏览器打开启动窗口给出的本机网址。保持左侧聊天输入框可见，优化后点 [**填入对话框**](docs/draft.png)，检查草稿再手动发送。外部浏览器和独立 HTML 请使用 **复制**。

**支持 MCP Apps 的客户端**还可以注册会话面板。准备好 Codex CLI，在 `Prompt-Lens.cmd` 里选 `5`，或在项目目录运行以下命令。

```sh
node panel-setup.mjs install
node panel-setup.mjs status
```

**想在左侧看到 Prompt Lens？** 注册后，在 Windows 菜单选 `11`，或运行 `node panel-setup.mjs sidebar-on`。完全退出并重新打开 Codex。在支持 MCP Apps 入口的客户端，左侧主导航可以点开独立优化页，用于编辑和复制。要把结果填进正在写的消息，请在对应会话的右侧面板中选择 **Prompt Lens**。菜单 `10` 查看配置，`12` 关闭左侧入口。

加载入口不会自动优化或抢占屏幕。若看不到入口，可在已安装聊天技能的新会话中发送 `$prompt-lens 打开面板`。会话面板中的 AI 调用和草稿回填取决于客户端能力。密钥请通过 **API 设置** 打开的本机页面填写。[查看会话面板说明](docs/panel.md#在-codex-会话里打开)

## 常见问题

**为什么有的地方显示「预填新会话」？**

在不支持当前草稿的独立网页中，可以通过桌面链接预填一个新的 Codex 会话。文字较长或包含敏感信息时请用 **复制**。当前会话回填需要支持该功能的客户端，或在 Windows 的 Codex 右侧内置浏览器打开本机面板。

**为什么回填的草稿开头有「直接执行：」？**

它让主动模式跳过本次预览，避免重复优化。取消勾选结果框下方的「填入时加上『直接执行：』」即可省略前缀。若草稿中已有文字，发送前请检查前缀的位置和内容。直接复制不会添加前缀。

**打开网页后为什么不能设置 API？**

单独下载的 HTML 只支持本地规则。请用完整包启动智能面板。连接 DeepSeek 失败时，先检查模型权限和余额。Windows 需要使用系统代理时，请使用 Node.js 22.x（至少 22.21）或 24.5 及以上版本。[查看错误对照表](docs/panel.md#排查连接问题)

<details>
<summary><strong>如何检查全局设置或关闭预览提醒？</strong></summary>

技能安装在 `~/.agents/skills/prompt-lens/`。配置目录取 `CODEX_HOME`，默认为 `~/.codex`。主动模式向非空的 `AGENTS.override.md` 或默认的 `AGENTS.md` 追加一段可移除的指令。运行 `node setup.mjs active --dry-run` 可先查看计划。

主动模式依赖模型遵循指令，无法保证所有项目和自动化任务都会暂停。需要额外的提交提醒时运行 `node setup.mjs active --hook`，在客户端设置或 `/hooks` 中审阅并信任。运行 `node setup.mjs active --no-hook` 可关闭额外提醒。要完全切回手动触发，请运行 `node setup.mjs passive`。

</details>

<details>
<summary><strong>如何升级或卸载？</strong></summary>

- 已安装 v2.6.0 或更新版本时，推荐使用[一键更新](#检查与安装更新)。使用离线网页时，重新下载并打开最新版 `Prompt-Lens.html`。使用本机智能面板时，解压新版并运行新版启动脚本，打开新显示的地址。
- 手动升级聊天技能时，在新版目录运行 `node setup.mjs install`，保留原有偏好。独立 `.skill` 是仅含基础技能的 ZIP 包，不包含面板或全局安装器。已用完整包安装的用户无需重复安装。
- 已注册会话面板时，运行 `node panel-setup.mjs install` 更新注册副本，再打开新会话。
- 要移除会话面板，选菜单 `6` 或运行 `node panel-setup.mjs remove`。要卸载技能，选菜单 `7` 或运行 `node setup.mjs uninstall`。两者可分别移除。

安装器将共享配置的备份存放在 `$CODEX_HOME/prompt-lens/backups/`。检测到同名冲突或受管理的内容被改动时会停止。

</details>

## 更多资料

[面板使用手册](docs/panel.md) · [响应速度实测](docs/performance.md) · [项目结构与实现方案](docs/architecture.md) · [测试与发布](docs/verification.md) · [MIT 许可](LICENSE)
