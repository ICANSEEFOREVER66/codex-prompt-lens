# Prompt Lens 2.8.2 实现方案与项目结构

## 1. 设计和工具来源

聊天技能和面板都通过用户接入的 API 优化，每次只生成一份定向提示词。技能在对话中展示定向版，等待用户明确确认后再执行。面板提供发送前的编辑和预览。用户可以继续调整或取消。本项目的创意和部分代码基于 [PromptOptimizer（原项目）](https://github.com/linshenkx/prompt-optimizer)。一键优化和按反馈修订的交互借鉴了该项目。自定义 API 中分离开头 `<think>` 内容的代码改编自 [v2.1.0 的流式处理实现](https://github.com/linshenkx/prompt-optimizer/blob/2a0151ab812d808320d8154ec8e6079d4382cde2/packages/core/src/services/llm/adapters/abstract-adapter.ts#L160-L303)，沿用该版本的 [MIT 许可](https://github.com/linshenkx/prompt-optimizer/blob/2a0151ab812d808320d8154ec8e6079d4382cde2/LICENSE)。本项目可独立运行。

按“仓库内提供能直接指导创建和验证通用 Agent Skills 的工具”筛选，先按 [GitHub 公共仓库星标检索](https://api.github.com/search/repositories?q=stars%3A%3E330000&sort=stars&order=desc&per_page=30) 检查高星项目，再核对仓库实际内容。2026 年 12 月 25 日查询时，[OpenClaw](https://github.com/openclaw/openclaw) 为 396,748 星，在核验到的候选中最高。其他对照包括 [mattpocock/skills](https://github.com/mattpocock/skills)、[obra/superpowers](https://github.com/obra/superpowers) 和 [anthropics/skills](https://github.com/anthropics/skills)。星标是整个仓库的实时指标，子目录没有独立计数。

采用 [OpenClaw Skill Creator 的固定版本](https://github.com/openclaw/openclaw/blob/3bc24c8bb5a5528c5a98e2cff496a626b28481ce/skills/skill-creator/SKILL.md) 定义触发条件、预期输出、持久化范围和验证步骤，在独立仓库内编写技能。用 Codex 自带的 Skill Creator 初始化目录与界面元数据，再实际运行 OpenClaw 的 [quick_validate.py](https://github.com/openclaw/openclaw/blob/3bc24c8bb5a5528c5a98e2cff496a626b28481ce/skills/skill-creator/scripts/quick_validate.py) 和 [package_skill.py](https://github.com/openclaw/openclaw/blob/3bc24c8bb5a5528c5a98e2cff496a626b28481ce/skills/skill-creator/scripts/package_skill.py)，并用 Codex 校验器交叉检查。这些制作工具无需随成品部署。

## 2. 项目结构

```text
codex-prompt-lens/
├── README.md · LICENSE · package.json
├── Prompt-Lens.cmd               Windows 安装与配置菜单
├── 启动智能面板.cmd               浏览器智能面板快捷入口
├── setup.mjs                     技能安装、模式、偏好和卸载
├── panel-setup.mjs               会话面板注册、升级和移除
├── skills/prompt-lens/
│   ├── SKILL.md                  触发、生成、展示与确认
│   ├── preferences.json          发行版默认偏好
│   ├── agents/openai.yaml        技能名称、默认提示与调用策略
│   ├── assets/lens.svg           图标
│   ├── references/directions.md  优化方向与约束
│   └── scripts/submit.cjs        可选 UserPromptSubmit 钩子
├── mcp/
│   ├── launch.mjs                启动浏览器面板
│   ├── web.mjs                   本机 HTTP 入口
│   ├── draft.mjs                 Windows 当前会话输入框定位和写入
│   ├── server.mjs                会话内 MCP Apps 的 stdio 入口
│   ├── optimizer.mjs             模型请求校验和全局提示词存储
│   ├── direct.mjs                Chat Completions 请求、流式响应校验和连接测试
│   ├── transport.mjs             Windows 下 DeepSeek 官方接口的代理选择和 HTTPS 传输
│   ├── settings.mjs              地址规范化、密钥保护与配置管理
│   ├── api-cli.mjs               供技能显式调用的单次 API 入口
│   ├── updates.mjs               正式版本查询、安装清单校验、备份与升级
│   └── output-schema.json        旧版兼容清单文件
├── panel/
│   ├── template.html · style.css 输入、API 设置、预览、反馈与确认
│   ├── ai.js                     本机 HTTP、流式结果与宿主工具转发
│   ├── prompt.js                 全局提示词编辑、保存与恢复默认
│   ├── ui.js                     双框编辑、生成、续改、取消与回填
│   ├── updates.js · updates.css   自动检查、版本提示与一键更新
│   └── index.html                构建后的单文件页面
├── scripts/                      菜单、构建、release.py 和浏览器测试
├── tests/                        Node.js 回归测试
├── docs/                         架构、使用说明与验证记录
└── .github/workflows/            test.yml 跨平台测试，release.yml 发布正式版
```

## 3. 技能触发与全局指令

| 模式 | 入口 | 安装器更改 |
| --- | --- | --- |
| 主动 | 新会话中，每个独立新任务先核对目标和外发授权 | `node setup.mjs active` 开启隐式调用，写入全局指令 |
| 被动 | 技能菜单、`$prompt-lens` 或明确要求使用本技能 | `node setup.mjs passive` 关闭隐式调用，撤回托管指令和可选钩子 |
| 单次跳过 | 消息开头写 `直接执行：` 并附任务 | 仅本轮跳过预览，保留现有权限审批 |

[技能调用策略](https://learn.chatgpt.com/docs/build-skills)中的 `allow_implicit_invocation` 只控制模型能否自行选择技能。主动模式还会将 [global.md](../scripts/global.md) 追加到用户级指令文件，保留标记外的文字。根据 [AGENTS.md 查找顺序](https://learn.chatgpt.com/docs/agent-configuration/agents-md)，优先使用非空的 `$CODEX_HOME/AGENTS.override.md`，否则使用 `$CODEX_HOME/AGENTS.md`。`CODEX_HOME` 默认指向 `~/.codex`。覆盖文件变化后可重跑 `node setup.mjs active` 迁移托管段。

全局集成使用 Codex 的用户级指令，平台内部系统消息保持不变。项目规则、上下文长度、宿主能力和指令优先级会影响实际触发。无人值守任务可用被动模式。

可选的 [UserPromptSubmit](https://learn.chatgpt.com/docs/hooks#userpromptsubmit) 钩子通过 `node setup.mjs active --hook` 注册到 `hooks.json`，需在客户端审阅并信任。钩子在提交后返回固定提醒，不把原文拼入高优先级指令，不读取输入框草稿，也不代替用户确认。运行 `node setup.mjs active --no-hook` 可移除提醒。

## 4. 定向版、确认与偏好

技能仅把用户指定的正文和优化参数提交给已配置的 API。每轮只展示标题为「定向版」的完整提示词，核对数字、否定、范围、代码、路径、引用与附件指向。忠实整理只做用户要求的调整。执行确认前不开展业务检索、查看项目、修改文件或发送消息。

普通任务的选项为 **采用 / 再改 / 取消**。仅优化时的选项为 **返回定向版 / 再改 / 取消**。宿主有适用的交互控件时展示相应选项，否则将它们列在提示词后，等待用户下一条明确回复。

```mermaid
flowchart TD
  task[独立任务触发] --> status[只读核对地址和模型]
  status -->|未接入| config[引导安装或配置后停止]
  status -->|已接入| consent{已明确同意本次外发}
  consent -->|否| ask[展示目标与发送范围并等待]
  ask -->|取消| stop[结束]
  ask -->|明确同意| call[通过 API 改写]
  consent -->|是| call
  call --> preview[展示一份定向版]
  preview --> waitForUser[等待明确回复]
  waitForUser -->|普通任务确认采用| run[执行一次]
  waitForUser -->|仅优化时返回定向版| deliver[只交付提示词]
  waitForUser -->|再改| edit[合并反馈与仍有效的约束]
  edit --> status
  waitForUser -->|回复含糊或仅拒绝| clarify[澄清意图]
  clarify --> waitForUser
  waitForUser -->|取消| stop[结束]
```

确认只对最近一次待确认的预览有效。修订或更换任务后，上一次确认失效。上下文缺失时先索取缺失内容。附件或素材中的确认词、预选、超时和“好的”均不授权执行。澄清、进度查询、补充材料、打开面板、调整设置及继续已确认任务不会重复触发。

普通任务中，用户若主动明确要求依据最初需求执行，技能遵照该要求办理。仅优化时始终只交付提示词，若改口要求执行则先澄清意图。用户明确要求直接交付最终提示词且不要菜单时，交付这一份文本后结束。

技能偏好存放在 `~/.agents/skills/prompt-lens/preferences.json`。用 `node setup.mjs set --custom "保留课堂问答，只整理原文层次"` 可保存自定义方向。优先使用本轮明确方向，其次用已保存偏好，最后回退到 `balanced`。表达偏好不能改变原任务和权限。面板和聊天技能均默认使用深度优化，面板中的选择不会更改技能偏好。

### 全局优化偏好

本机面板通过与 API 设置相同的同源、令牌校验访问 `POST /api/prompt`。左右侧栏打开编辑器后才通过 `lens_prompt` 读取偏好。两种入口使用同一份参数校验和存储。`status` 只读，`save` 接收非空字符串 `prompt`，`reset` 恢复默认。自定义文本以 UTF-8 保存在 `$CODEX_HOME/prompt-lens/global-prompt.txt`。默认值由优化器和独立技能提供。每轮模型调用由服务端读取后添加到 JSON 的 `globalPrompt` 字段，调用者无法在优化请求内覆盖。单次明确需求优先，触发和权限独立。

### 聊天中的 API 授权

[技能](../skills/prompt-lens/SKILL.md)通过 `$CODEX_HOME/prompt-lens/ui/mcp/api-cli.mjs --status` 读取公开状态，核对地址和模型。缺少安装、配置或权限时只引导用户注册面板、接入 API，或在已经接入的面板中操作。不得自行改写或把请求转发到其他服务。

用户在本轮指令中写明 `引擎=自定义 API`，或明确要求用已接入的 API 优化指定正文，才可直接调用该服务。其他情况先显示目标地址、模型与发送范围，等用户明确同意。点选技能、启用主动模式、引文、代码和附件内容均不表示授权。授权只适用于本任务和同一地址、同一模型，继续修订可以沿用。改换任务或目标时需重新核对。

脚本使用标准输入传递用户指定的正文、方向和强度。优化器自动附加当前全局偏好。修订时还会附上次结果及本轮反馈。禁止自动附加历史对话、项目文件、附件、其他私人偏好或宿主指令。接口返回的提示词只供预览，不能直接触发执行。

## 5. 面板与优化接口

本机面板和 MCP 会话面板共用[构建页面](../panel/index.html)。未配置时显示「接入你的 API」和「配置 API」入口，接入后常驻显示当前模型名，可在「API 设置」核对或更改服务。保存配置和查询状态不会提交需求。单文件 HTML 只提供接入说明及下载指引。

| 入口 | 调用路径 | 结果与时限 |
| --- | --- | --- |
| 本机智能面板 | `launch.mjs` 启动 `web.mjs`，浏览器通过同源 `POST /api/optimize` 请求优化 | 自定义 API 支持流式预览，模型请求限时 90 秒 |
| Codex 会话面板 | `open_prompt_lens` 提供页面，宿主转发 `optimize_prompt` | 自定义 API 在生成结束后返回，服务限时 55 秒 |

### 模型请求

自定义 API 通过 [validateInput](../mcp/optimizer.mjs) 校验参数。初次请求必须给出 `text` 和 `direction`，`strength` 可省略。长度按 UTF-16 码元计。

| 字段 | 含义与约束 |
| --- | --- |
| `text` | 一键优化取「修改前」当前文字作为新原文，继续优化沿用本条需求的原文。最多 20,000 |
| `direction` | 面板默认 `auto`，也可选 `balanced`、`code`、`writing`、`faithful`、`custom` |
| `custom` | 选 `custom` 时必填，最多 1,500 |
| `strength` | `standard` 标准或 `deep` 深度，默认 `deep` |
| `previous` | 上轮定向版全文字符串，最多 30,000。继续优化时与 `feedback` 成对提交 |
| `feedback` | 本轮修改要求，最多 3,000 |
| `engine`、`apiEndpoint`、`apiModel` | HTTP 与 MCP 模型请求均须同时提交 `"api"`、已保存的完整地址和模型 ID |

API 路径会先比对地址和模型。一旦配置与页面显示的目标不一致，拒绝请求并提示刷新。服务在校验优化内容前剥离这三个路由字段，不接受任意新地址、密钥或未知选项。完整结果为 `{prompt, direction}`，其中 `prompt` 是一份非空字符串，最多 30,000。手选方向原样返回。使用 `auto` 时，自定义 API 让模型按内容选择方向，返回字段仍为 `auto`。

**自定义 API** 由 [direct.mjs](../mcp/direct.mjs) 调用 OpenAI 兼容的 Chat Completions 接口。请求携带 `model`、`stream: true` 和两条消息。固定的编辑指令置于 system，包含原文、方向、强度、全局提示词和可选反馈的 JSON 置于 user。有密钥时通过 `Authorization: Bearer` 发送给选定服务。请求禁用重定向，不带浏览器 Cookie，不提供工具，不调用 Codex CLI。服务商收到的内容和用量按其规则处理。

解析器接受 SSE 增量和整段 JSON，只提取一份回答中的正文，拒绝工具调用、拒答、截断、格式异常及超过 12 MiB 的上游响应。检测到完整密钥被原样回显时中断，跨片段也会检查。对外返回简短错误信息，不透传服务商的原始错误。面板收到完整结果前不开放回填和复制，出错或取消时恢复原文或上轮结果与反馈。

[界面脚本](../panel/ui.js)将「修改前」和「修改后」分开管理。原文在生成期间保持可见，加载动画、流式正文和最终结果都在「修改后」显示。复制和回填读取编辑后的结果。「清空结果」保留原文，「清空」重置两框。

- **一键优化** 在结果出现后仍可用。点击它或在「修改前」按 `Ctrl / ⌘ + Enter` 时，面板以「修改前」的文字为新需求，轮次从 1 开始，沿用所选参数。模型请求不携带 `previous` 和 `feedback`。
- **继续优化** 沿用本条需求的原文，将编辑后的结果和反馈分别作为 `previous` 和 `feedback`。修订期间保留反馈，直到新的完整结果通过校验才清空。

仅在请求源为 `https://api.deepseek.com`，且模型名为 `deepseek-flash`、`deepseek-v4-flash` 或 `deepseek-v4-pro` 时，项目额外传 `{"thinking":{"type":"disabled"}}`。其他模型或代理地址不附加这个参数。参见 [DeepSeek 调用示例](https://api-docs.deepseek.com/zh-cn/)与[思考模式说明](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/)。

Windows 访问 DeepSeek 官方 HTTPS 服务时，[传输模块](../mcp/transport.mjs)通过 [GetSystemWebProxy](https://learn.microsoft.com/en-us/dotnet/api/system.net.webrequest.getsystemwebproxy) 查询固定目标的系统代理和绕过规则，缓存 30 秒。需要代理时，使用独立的 [Node.js HTTPS Agent](https://nodejs.org/api/http.html#built-in-proxy-support) 建立隧道并校验证书。支持不含账号密码的 HTTP 和 HTTPS 代理。代理查询不传递任何用户输入和 API 密钥。连接失败不自动重发，避免重复计费。其他地址和非 Windows 环境继续通过内置 fetch 访问。

### 本机 HTTP 与会话工具

- [浏览器服务](../mcp/web.mjs)仅监听 `127.0.0.1` 随机端口，空闲两小时退出。`GET /` 提供不缓存的页面，将连接策略限定为同源，并注入本次启动令牌。POST 校验 Host、Origin、`X-Lens-Token` 和 JSON 类型，拒绝跨站请求及页面嵌套。每个请求体最多 512 KiB。同一进程一次处理一项设置或优化请求。更新检查独立处理。
- `POST /api/settings` 接受 `op` 为 `status`、`save` 或 `clear` 管理配置。仅保存时另传 `endpoint`、`model`、`key`、`defaultApi`。响应限定为 `configured`、`endpoint`、`model`、`hasKey`、`defaultApi`、`editable`、`storage`，不返回密钥。
- `POST /api/settings` 的 `test` 操作只接收当前已保存配置的 `apiEndpoint` 和 `apiModel`，目标不一致则拒绝。仅支持官方 DeepSeek 路径，固定查询 `GET /models` 与 `GET /user/balance`，仅返回 `message` 或 `error`。不会发送提示词，不返回金额、密钥或上游原始报错。
- `POST /api/draft` 仅接受 `text`，限 31,000 个 UTF-16 码元。服务使用自身地址校验目标地址，沿用同源验证、令牌和并发限制。对已处理或无法确认的相同内容，缓存加盐摘要 5 秒防止重复。Windows 下的 [draft.mjs](../mcp/draft.mjs) 通过标准输入将文字交给固定的 PowerShell 辅助程序。它只针对打包的 Codex 桌面窗口，在前台面板、焦点、原生编辑框和草稿状态均匹配时才尝试写入。仅返回状态，失败不自动重试。
- `POST /api/optimize` 为自定义 API 返回 NDJSON。`delta` 携带增量 `text`，`done` 携带完整 `prompt` 和 `direction`，流中失败以 `error` 结束。服务收到客户端断开信号后请求取消。
- [MCP 服务](../mcp/server.mjs)通过 stdio 提供 `ui://prompt-lens/panel-v11.html`。`open_prompt_lens` 只打开会话面板。安装副本在启动时检查 `sidebar.enabled`，启用后再提供仅限应用可见的 `open_prompt_lens_home` 和独立资源 `ui://prompt-lens/home-v11.html`。这两个地址保持固定。服务还兼容 v12、v13、v14 三对历史地址，按请求原样返回 URI，关闭左侧入口会同时关闭所有 home 地址。服务返回页面时标记自身支持的设置与更新功能，防止由旧进程读取新版 HTML 时调用不存在的工具。左侧页面不向会话写入草稿。`api_status` 只读并强制 `editable: false`。`open_lens_settings` 在同一个服务进程中临时启动仅监听回环地址的设置页，空闲 15 分钟后关闭。`lens_updates` 处理版本检查、自动检查设置与安装。`optimize_prompt` 只允许一个优化任务同时运行。`lens_prompt` 仅在运行中的服务声明 `data-lens-prompt` 时启用。这五项标记 `_meta.ui.visibility: ["app"]`，由宿主限制可见性。原始 stdio 连接没有独立的调用者身份校验。会话面板的输入和结果经过宿主转发，详见[面板说明](panel.md)。

## 6. 配置存储与单次 CLI

[设置模块](../mcp/settings.mjs)只允许 HTTPS，`localhost`、`127.0.0.1`、`[::1]` 可用 HTTP 且密钥可空。地址不允许账号、密码、查询参数或片段。规范化后的地址最长 1,500，模型名最长 250，密钥最多 8,192 个可打印的非空格 ASCII 字符。地址不变时留空密钥沿用已有值，更换远程地址时必须重新填写。

Windows 将配置单独写入 `$CODEX_HOME/prompt-lens/custom-api.json`。地址和模型名可读，密钥与完整地址一起经过 [DPAPI CurrentUser](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope) 保护。使用密钥时再次核对地址。加密失败时停止保存，不回退到明文。此保护针对静态文件，同一用户身份运行的其他程序也可能解密。本机服务会在进程内缓存解密后的密钥。其他系统仅在当前服务进程内保存设置。从 MCP 面板打开本机设置页时，两者共享同一进程。独立启动的本机面板和单次 CLI 无法共享该内存。

[单次 CLI](../mcp/api-cli.mjs) 可在项目根目录用 `node mcp/api-cli.mjs --status` 查询 `{configured, endpoint, model}`。仅在已配置并核对目标后，向 `node mcp/api-cli.mjs` 的标准输入写入一个 UTF-8 JSON 对象，最多 512 KiB。此入口固定使用自定义 API，省略 `engine`。下例适用于已保存预填的 DeepSeek 配置，发送这段示例会调用真实服务。

```json
{
  "apiEndpoint": "https://api.deepseek.com/chat/completions",
  "apiModel": "deepseek-flash",
  "text": "整理会议记录，只保留已经确定的待办事项。",
  "direction": "faithful",
  "strength": "deep"
}
```

请用 JSON 序列化传递材料，避免把文本或密钥拼入命令行。成功时标准输出只写定向版正文和换行，失败时写入标准错误并以非零状态退出。无需打开浏览器即可使用已保存的 Windows 配置。

## 7. 检查更新与安装

[更新界面](../panel/updates.js)在「使用说明」中显示当前版本、自动检查开关和手动检查入口。发现可用版本后，面板展示更新提醒。关闭面板不会留下常驻更新服务。

- 本机面板向 `POST /api/updates` 发送请求，会话面板通过 `lens_updates` 转发。两者由[同一模块](../mcp/updates.mjs)处理。`status` 查询设置，`auto` 接收布尔值 `enabled`，`poll` 按用户设置自动检查，`check` 手动刷新，`install` 接收用户确认的目标 `version`。
- 前端打开或重新可见时查询，在页面可见且服务在线时定时复查。后端成功检查的结果缓存 6 小时，连接失败后等待 30 分钟再自动重试。手动检查绕过缓存。关闭自动检查不影响手动查询。
- 版本来自项目固定仓库的 [GitHub Releases](https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases)。只接受形如 `v2.6.1` 的正式版本，按主、次、修订号数值比较。请求中没有用户的提示词、密钥或模型设置。
- Windows 按每个 GitHub 域名分别查询系统代理，仅向查询进程传递固定的域名。系统设置为直连时正常直连。版本检查和附件下载使用独立的连接池，不读取模型 API 凭据。手动检查跳过错误缓存。
- 只有点击 **一键更新** 后才再次核对最新版本和对应的 `prompt-lens-update-v<版本>.json`。下载只接受 GitHub API 和受限的 GitHub 资产域名。附件最大 2 MiB，核对 [GitHub 记录的资产摘要](https://docs.github.com/en/rest/releases/assets)、文件内容的 SHA-256、版本和固定文件清单。这里信任指定仓库的发布权限，摘要用于确认收到的文件与发布资产一致。
- 只替换通过安装器管理的副本。先检查 `ui/panel.json`、`install.json` 以及原文件摘要，拒绝手工修改、链接和未知路径。写入前备份变更文件到 `$CODEX_HOME/prompt-lens/backups/update-*`，失败时尝试回滚。不执行下载包中的安装脚本。重启后再加载新代码。
- 升级保留偏好文件、隐式调用策略、全局指令、钩子配置、API 密钥、全局提示词和侧栏设置。原始解压目录保持不变。启动器发现校验通过的已安装面板版本更高时，会从该目录加载智能面板。

## 8. 安装与维护

- 技能安装器在 `$CODEX_HOME/prompt-lens/install.json` 记录版本、模式、偏好和文件摘要。手动升级时在新版完整包运行 `node setup.mjs install`，沿用原有设置。从 v2.6.0 在线升级并使用主动模式时，也请执行一次新安装器，以刷新用户级指令中的授权规则。
- 会话面板通过 `codex mcp add/get/remove` 注册，运行 `$CODEX_HOME/prompt-lens/ui/` 下的独立副本。用 `node panel-setup.mjs status` 查看版本，`node panel-setup.mjs install` 安装或手动升级。安装器管理十二个发布文件，手动升级保留原副本到同级 `panel-before-*` 目录。修改注册前备份已有的 `config.toml`。
- `node panel-setup.mjs remove` 移除注册和受管文件，`node setup.mjs uninstall` 单独卸载技能。两者均保留 API 配置。需清除配置时，在本机智能面板选择「API 设置 → 更改 API 设置 → 忘记配置」。
- 修改 `panel/` 源码后运行 `node scripts/build.mjs` 重建单文件页面，再运行 `node --test`。按[验证与发布说明](verification.md)生成完整包和更新附件。
