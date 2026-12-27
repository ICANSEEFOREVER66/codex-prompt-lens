<h1 align="center">
  <img src="skills/prompt-lens/assets/lens.svg" alt="" width="36" height="36">
  让你的 Codex 也拥有内置的优化提示词 Skill
</h1>

<p align="center"><strong>Prompt Lens · 用自己的 API 优化提示词，对照原文改好，再填入 Codex 草稿。</strong></p>

<p align="center"><strong>v2.8.0 · 接入自己的 API</strong> · <a href="#在-codex-里打开面板">启用侧栏入口</a> · <a href="./docs/panel.md">面板说明</a></p>

<p align="center"><a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.8.0/codex-prompt-lens-v2.8.0.zip"><strong>下载完整包 ZIP</strong></a> · <a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.8.0/Prompt-Lens.html">接入指引</a> · <a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.8.0/prompt-lens.skill">仅下载技能文件</a> · <a href="https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/tag/v2.8.0">更新说明与校验值</a></p>

Prompt Lens 是可安装到 Codex 的第三方技能，配有独立面板和会话面板。它帮你把任务目标、限制和输出要求写清楚。比如整理会议记录时强调「不要推测负责人」，修复代码时保留「不改现有接口」。**修改前** 保留原文，**修改后** 直接显示一份可编辑的提示词。你可以边对照边改，也可以继续提修改意见。

本项目的创意和部分代码基于 [PromptOptimizer（原项目）](https://github.com/linshenkx/prompt-optimizer)。一键优化和按反馈修订的交互借鉴了该项目。自定义 API 中分离开头 `<think>` 内容的代码改编自 [v2.1.0 的流式处理实现](https://github.com/linshenkx/prompt-optimizer/blob/2a0151ab812d808320d8154ec8e6079d4382cde2/packages/core/src/services/llm/adapters/abstract-adapter.ts#L160-L303)，沿用该版本的 [MIT 许可](https://github.com/linshenkx/prompt-optimizer/blob/2a0151ab812d808320d8154ec8e6079d4382cde2/LICENSE)。

## 第一次接入

[![首次打开 Prompt Lens，按「接入你的 API」中的说明填写服务地址、模型与密钥](docs/onboarding.png)](docs/onboarding.png)

**v2.8.0 的所有优化都由你接入的 API 完成。** 选择一个支持 OpenAI Chat Completions 的服务，准备接口地址、模型 ID 和对应密钥。可以用 DeepSeek，也可以接入本机兼容服务。费用和模型权限由你选择的服务商决定。

[安装面板](#安装面板) · [配置和更换模型](#配置和更换模型) · [优化一条需求](#优化一条需求) · [聊天技能](#在聊天中调用) · [全局提示词](#编辑全局提示词) · [一键更新](#检查与安装更新)

### 安装面板

1. 下载并解压 [v2.8.0 完整包](https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.8.0/codex-prompt-lens-v2.8.0.zip)，准备 [Node.js](https://nodejs.org/) 18.18 或更高版本和 Codex CLI。无需运行 `npm install`。
2. Windows 双击 `Prompt-Lens.cmd`。先选 `5` 注册会话面板，初次安装聊天技能选 `2`。需要左侧入口可再选 `11`。其他平台或已有安装的用户可改用下方命令。
3. 重启 Codex，在支持 MCP Apps 的客户端从会话面板打开 Prompt Lens。没有看到入口时，试试在新会话发送 `$prompt-lens 打开面板`。[其他打开方式](#在-codex-里打开面板)

```sh
node panel-setup.mjs install
node setup.mjs install
```

只想在浏览器使用时，Windows 双击 `启动智能面板.cmd`，其他平台运行 `node mcp/launch.mjs`，无需注册或安装聊天技能。保持启动窗口开启。浏览器未打开时，访问终端显示的本机地址，使用完毕按 `Ctrl+C` 退出。

> 单独下载的 `Prompt-Lens.html` 只提供接入说明和下载指引，不会自行联网。单独的 `.skill` 不包含 API 调用脚本。新用户请选择完整包。

### 配置和更换模型

1. 首次打开时，在 **接入你的 API** 中点 **配置 API**。会话面板会打开本机设置页，若宿主没有自动打开，点 **复制地址** 后在本机浏览器访问。
2. 核对 API 地址和模型名称，在本机设置页填写密钥，点 **保存并使用**。使用 DeepSeek 时可保留预填地址 `https://api.deepseek.com`，模型 ID 以账户实际可用的为准。密钥请勿发到聊天。
3. 回到会话面板点 **刷新配置**，检查面板显示的当前模型。使用 DeepSeek 官方接口时，还可在 **API 设置** 点 **测试连接** 检查模型与余额状态。
4. 想换模型或密钥，点 **API 设置 → 更改 API 设置**，完成后点 **保存更改**。地址不变时密钥留空可沿用，更换远程地址需要重新填写。接入步骤也可以在 **使用说明** 里查看。

Windows 用当前账户加密保存密钥。macOS 和 Linux 仅在当前服务进程内保存配置，请从会话面板打开的本机设置页接入，或直接在本机智能面板内使用。[连接排查与密钥管理](docs/panel.md#配置-deepseek-或其他兼容接口)

## 优化一条需求

在 **修改前** 写下要求，或点 **试用示例**。例如「帮我把登录页改好看点，别动登录逻辑」。选 **一键优化** 后，原文保持可见，[加载动画](docs/loading.png)和结果直接出现在 **修改后**。可以对照原文，在结果里补上「适配手机屏幕」。

| 写下需求，选择方向与强度 | 对照原文，直接编辑优化结果 |
| :---: | :---: |
| [![修改前、修改后及当前模型](docs/preview.png)](docs/preview.png) | [![修改后的结果、复制、回填和反馈](docs/result.png)](docs/result.png) |

- **开始下一条**　在「修改前」替换文字，再点 **一键优化** 或按 `Ctrl / ⌘ + Enter`。改动原文会清除上次结果和反馈。
- **继续改这一条**　输入反馈，点 **继续优化**。首次优化会向所选服务提交原文、方向、强度和全局偏好。修订还会附上当前结果和反馈。生成中按 `Esc` 可取消。
- **对照和使用**　在「修改后」直接改字。点 **复制**，或点 [**填入对话框**](docs/draft.png)，检查草稿后自己发送。点 **清空结果** 保留原文，点 **清空** 清除两框。

方向可选智能识别、通用、编程开发、写作表达、忠实整理和自定义。轻度侧重措辞，标准兼顾措辞和结构，深度进一步梳理目标与限制。

## 在聊天中调用

用完整包安装聊天技能并注册面板后，Windows 可在同一账户、同一 `CODEX_HOME` 下读取已保存的 API 配置。macOS 和 Linux 的独立聊天脚本读不到面板内存中的密钥，请直接在已接入的面板中优化。

```text
$prompt-lens
方向=忠实整理
请整理会议记录，只列决定和待办，未明确的负责人留空。
会议记录：大家决定周五上线。上线前要完成回归测试，负责人还没定。
```

技能会先告诉你目标地址、模型和发送范围，等你明确同意。若你在本轮指令中明确写出 `引擎=自定义 API` 或要求使用已接入的 API 优化指定正文，即可直接调用该服务。仅安装、打开技能或开启主动模式都不会自动把对话发给外部服务。

**同意发送正文和采用优化结果是两次不同的决定。** 收到预览后，回复「采用」才会按提示词执行一次。回复「再改」并附反馈，同一任务、同一地址和模型可沿用原授权。回复「取消」立即结束。只想拿到提示词时，先写「仅优化」，预览后回复「返回定向版」。

| 用法 | Windows 菜单 | 终端命令 |
| --- | :---: | --- |
| 手动调用，默认模式 | `2` | `node setup.mjs passive` |
| 主动触发，每个新任务先核对接口和授权 | `1` | `node setup.mjs active` |
| 查看安装位置、模式和优化方向 | `4` | `node setup.mjs status` |

只有主动模式会写入全局预览规则。用 `直接执行：` 开头并紧跟任务，可跳过本次优化。切回手动模式会移除 Prompt Lens 添加的规则。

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

## 编辑全局提示词

面板预填了一份面向编程助手的英文提示词，要求跟随原始需求的语言，只改写需求，篇幅以 800 个字符为参考。用中文输入，默认仍用中文改写。升级会保留已保存的自定义内容，想切换到新版预设可点 **恢复默认 → 保存**。

1. 在 Codex 会话侧栏、左侧独立面板或本机智能面板顶部点 **全局提示词**。窄窗口中它位于品牌下方一行，和 **API 设置**、**使用说明** 并列。也可以在 Windows 菜单中选 `9`，或运行 `node mcp/launch.mjs --prompt` 直接打开编辑器。
2. 编辑已经填好的优化要求。例如加上一句「整理采访时保留说话人和原话，按问答分段」。点击 **保存**，下次优化和修订就会使用新要求。
3. 想撤销自定义内容，点 **恢复默认**，核对后再点 **保存**。关闭而不保存会放弃本次修改。

[查看窄侧栏布局](docs/sidebar.png) · [查看侧栏编辑器](docs/sidebar-editor.png)

升级后若侧栏仍提示旧服务，请完全退出并重新打开 Codex。侧栏编辑时，Codex 会转发偏好内容。如需仅在本机网页中编辑，可使用上方的本机编辑器。

设置由同一用户的聊天技能和自定义 API 共享。它只影响改写方式，不修改 Codex 全局指令或触发模式。本轮明确要求优先。优化时偏好会一起交给所选模型，请勿填写密钥。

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

## 在 Codex 里打开面板

**Windows 桌面版**可以在当前会话右侧的内置浏览器打开启动窗口给出的本机网址。保持左侧聊天输入框可见，优化后点 [**填入对话框**](docs/draft.png)，检查草稿再手动发送。外部浏览器可使用 **复制**。

**支持 MCP Apps 的客户端**还可以注册会话面板。准备好 Codex CLI，在 `Prompt-Lens.cmd` 里选 `5`，或在项目目录运行以下命令。

```sh
node panel-setup.mjs install
node panel-setup.mjs status
```

**想在左侧看到 Prompt Lens？** 注册后，在 Windows 菜单选 `11`，或运行 `node panel-setup.mjs sidebar-on`。完全退出并重新打开 Codex。在支持 MCP Apps 入口的客户端，左侧主导航可以点开独立优化页，用于编辑和复制。要把结果填进正在写的消息，请在对应会话的右侧面板中选择 **Prompt Lens**。菜单 `10` 查看配置，`12` 关闭左侧入口。

加载入口不会自动优化或抢占屏幕。若看不到入口，可在已安装聊天技能的新会话中发送 `$prompt-lens 打开面板`。会话面板中的 AI 调用和草稿回填取决于客户端能力。密钥请通过 **API 设置** 打开的本机页面填写。[查看会话面板说明](docs/panel.md#在-codex-会话里打开)

## 检查与安装更新

**侧栏显示「未能显示 Prompt Lens」**　v2.7.2 固定了侧栏入口地址，并兼容 v2.5.0 至 v2.7.1 的旧地址。首次升级后请先保存草稿，完全退出 Codex 再重新打开，让已启动的旧服务也完成切换。无需重新填写 API 密钥。

**Windows 更新连接修复**　v2.7.1 起，检查版本和下载更新包会分别读取 GitHub 对应域名的系统代理设置。旧版若一直提示无法连接更新服务，请下载上方的完整包，在解压目录运行 `node panel-setup.mjs install` 和 `node setup.mjs install` 更新已安装的组件，再重启 Codex。需要通过系统代理联网时，建议使用 Node.js 24.5 或更高版本。

从 v2.6.0 开始，本机智能面板和支持工具调用的 Codex 会话面板会在打开及运行期间检查正式发布版本，通常每 6 小时复查一次。发现可安装的新版本时，面板内会出现提醒。点 **一键更新** 后再重启 Codex 或重新启动本机智能面板。在 **使用说明** 里可以关闭 **自动检查**，需要时点 **检查更新**。关闭面板后没有常驻推送服务。

- **安装范围**　用完整包安装的聊天技能和已注册的会话面板可一起更新。只安装了其中一个，就只更新该组件。更新保留 API 配置、全局提示词、方向、触发模式和侧栏设置。启动脚本会优先加载已安装且校验通过的更新版本。
- **从 v2.6.0 升级**　可直接在面板里更新。若你使用主动模式，请再下载 v2.8.0 完整包，在新目录执行一次 `node setup.mjs install`。在线更新保留用户级指令，这一步会刷新其中的 API 授权规则并沿用原模式。
- **从 v2.5.0 或更早版本升级**　首次下载新版完整包，在新目录运行 `node setup.mjs install` 和 `node panel-setup.mjs install`，再重新打开 Codex。只需要其中一个组件时，运行对应的命令即可。
- **未安装或无可用的更新包**　请重新下载完整包。单独打开的 HTML、手动复制的 Skill 和解压目录不会被在线更新覆盖。升级失败可查看[排查说明](docs/panel.md#检查与安装更新)。

## 常见问题

**为什么有的地方显示「预填新会话」？**

在不支持当前草稿的本机智能面板中，可以通过桌面链接预填一个新的 Codex 会话。文字较长或包含敏感信息时请用 **复制**。当前会话回填需要支持该功能的客户端，或在 Windows 的 Codex 右侧内置浏览器打开本机面板。

**为什么回填的草稿开头有「直接执行：」？**

它让主动模式跳过本次预览，避免重复优化。取消勾选结果框下方的「填入时加上『直接执行：』」即可省略前缀。若草稿中已有文字，发送前请检查前缀的位置和内容。直接复制不会添加前缀。

**打开网页后为什么不能设置 API？**

单独下载的 HTML 仅作接入指引。请用完整包启动智能面板。连接 DeepSeek 失败时，先检查模型权限和余额。Windows 需要使用系统代理时，请使用 Node.js 22.x（至少 22.21）或 24.5 及以上版本。[查看错误对照表](docs/panel.md#排查连接问题)

<details>
<summary><strong>如何检查全局设置或关闭预览提醒？</strong></summary>

技能安装在 `~/.agents/skills/prompt-lens/`。配置目录取 `CODEX_HOME`，默认为 `~/.codex`。主动模式向非空的 `AGENTS.override.md` 或默认的 `AGENTS.md` 追加一段可移除的指令。运行 `node setup.mjs active --dry-run` 可先查看计划。

主动模式依赖模型遵循指令，无法保证所有项目和自动化任务都会暂停。需要额外的提交提醒时运行 `node setup.mjs active --hook`，在客户端设置或 `/hooks` 中审阅并信任。运行 `node setup.mjs active --no-hook` 可关闭额外提醒。要完全切回手动触发，请运行 `node setup.mjs passive`。

</details>

<details>
<summary><strong>如何升级或卸载？</strong></summary>

- 已安装 v2.6.0 或更新版本时，推荐使用[一键更新](#检查与安装更新)。使用本机智能面板时，解压新版并运行新版启动脚本，打开新显示的地址。
- 手动升级聊天技能时，在新版目录运行 `node setup.mjs install`，保留原有偏好。独立 `.skill` 只含聊天技能，调用 API 还需完整包中的已注册面板。已用完整包安装的用户无需重复安装。
- 已注册会话面板时，运行 `node panel-setup.mjs install` 更新注册副本，再完全退出并重新打开 Codex。
- 要移除会话面板，选菜单 `6` 或运行 `node panel-setup.mjs remove`。要卸载技能，选菜单 `7` 或运行 `node setup.mjs uninstall`。两者可分别移除。

安装器将共享配置的备份存放在 `$CODEX_HOME/prompt-lens/backups/`。检测到同名冲突或受管理的内容被改动时会停止。

</details>

## 更多资料

[面板使用手册](docs/panel.md) · [响应速度实测](docs/performance.md) · [项目结构与实现方案](docs/architecture.md) · [测试与发布](docs/verification.md) · [MIT 许可](LICENSE)
