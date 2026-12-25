# Prompt Lens 2.5.0 面板

Prompt Lens 把你的需求整理成一份 **定向版** 提示词。首页的简介下方列出三个操作步骤，右上角的 **使用说明** 提供详细指引和常见问题解答。

1. **写下需求**　输入要做的事和需要保留的限制，或点 **试用示例**。
2. **一键优化**　选择引擎和优化方向，点 **一键优化**。生成进度和结果都显示在原输入框里。
3. **确认使用**　核对结果，按需继续调整。点 **复制**，或在支持回填的环境中点 **填入对话框**，检查草稿后自行发送。

**优化下一条**　结果出来后，**一键优化** 仍在主框下方。直接替换文字并点击它，或在主框按 `Ctrl / ⌘ + Enter`。想从空白开始，也可以点主框右上角的 **清空**。

| 打开方式 | 可用引擎 | API 设置 |
| --- | --- | --- |
| 双击 `启动智能面板.cmd` 或运行 `node mcp/launch.mjs` | Codex AI、自定义 API、本地规则 | 可保存、更改或清除 |
| 在 Codex 会话中打开 Prompt Lens | 本地规则。支持工具转发时可用 Codex AI，Windows 下还可用已配置的自定义 API | 只读，不能输入密钥 |
| 直接打开 [panel/index.html](../panel/index.html) | 仅本地规则，可离线使用，无需 Node.js | 无法读取或修改 |

## 启动本机智能面板

准备 Node.js 18.18 或更高版本。Windows 双击 `启动智能面板.cmd`，或在 `Prompt-Lens.cmd` 菜单选 `8`。各平台也可以在包含 `package.json` 的项目根目录运行下列命令。

```sh
node mcp/launch.mjs
```

启动器会尝试打开浏览器。若未自动打开，请访问终端显示的本机地址。保持启动窗口运行，在终端按 `Ctrl+C` 可停止服务。

![智能面板的需求输入、引擎和方向选择](preview.png)

### 选择引擎与数据去向

- **Codex AI** 是初始默认引擎。需要已登录的 Codex CLI，可用 `codex login status` 检查，未登录时运行 `codex login`。每次优化会启动独立的 Codex 进程，通过官方 HTTPS 接口使用 Codex 额度。优化进程忽略个人配置、项目指令及环境中的 Codex 和 OpenAI API 密钥，不继承当前会话的模型或第三方供应商设置。
- **自定义 API** 通过本机服务把需求和优化偏好发给你配置的模型，按该服务的规则计费和处理数据。浏览器方式无需登录 Codex 或注册 MCP。输入框下方会显示目标主机与模型，请先核对，再点 **一键优化**。
- **本地规则** 在页面内按所选方向整理文字，不向模型发送材料。若只需要离线使用，可直接打开 HTML 并选择此项。

两种 AI 引擎都不会自动附加当前对话、项目文件或附件。每次重试和继续优化都会发起新请求。已发出的请求即使取消或超时，也可能产生用量。会话面板的请求和结果还会经过 Codex 宿主转发。

[本机服务](../mcp/web.mjs) 只监听 `127.0.0.1` 的随机端口，空闲两小时后自动退出。仅在页面内打字不会延长服务时间。服务退出后，先复制要保留的文字，再重新启动并使用新地址。

## 全局提示词

在本机智能面板点击 **全局提示词**，或用 `node mcp/launch.mjs --prompt` 进入。首次打开预填默认偏好。改写后点 **保存**，从下一次 AI 优化或修订开始应用。需要恢复时，点 **恢复默认 → 保存**。未保存的更改在关闭时丢弃。

![全局提示词编辑器](global-prompt.png)

同一 CODEX_HOME 下的技能、Codex AI 和自定义 API 共用这一份偏好，最多 4000 个 UTF-16 码元。优化时它会一同发送给所选模型。单次要求优先，技能的触发、执行确认、权限和全局 AGENTS 指令均保持原状。会话面板只应用服务端设置，不能直接修改该文件。离线规则不调用模型。

## 配置 DeepSeek 或其他兼容接口

1. 在本机智能面板点击右上角 **API 设置**。切换引擎或保存新的接口配置后，框内的文字将作为新需求保留。
2. 初次打开会预填 `https://api.deepseek.com` 和 `deepseek-flash`。可沿用这两项并填写自己的 API 密钥，也可以换成其他支持 OpenAI Chat Completions 的服务地址与模型 ID。参见 [DeepSeek 首次调用说明](https://api-docs.deepseek.com/zh-cn/)。
3. 想让今后打开的面板预选该服务，可勾选 **设为面板默认引擎**。点击 **保存并使用** 后，本页面切到 **自定义 API**。若未勾选，新面板仍默认使用 Codex AI。此设置不会改变技能的主动或被动模式，也不会让聊天内容自动外发。
4. 若已保存 DeepSeek 官方配置，可重新打开 **API 设置**，点击 **测试连接**。更改字段后需先保存。测试只查询[模型列表](https://api-docs.deepseek.com/zh-cn/api/list-models/)和[余额是否可用](https://api-docs.deepseek.com/zh-cn/api/get-user-balance/)，不会发送输入文字或发起生成。测试成功只说明这两项的检查结果。
5. 点击 **试用示例**，核对引擎下方的主机和模型，再点 **一键优化**。保存配置只写入本机，实际生成时才会请求模型。**API 已配置** 表示已读取设置，密钥、模型权限和网络仍需实际请求验证。

### 排查连接问题

Windows 下，访问 DeepSeek 官方地址时会沿用系统代理或直连规则。使用代理需要 Node.js 22.x（至少 22.21）或 24.5 及以上版本。更改网络或代理后可等 30 秒再试，或重新启动面板。系统代理的启用状态、DNS 和证书设置不会被改动。

| 测试提示 | 处理方法 |
| --- | --- |
| DNS 解析失败、连接被拒绝或超时 | 检查网络，核对系统代理是否仍在运行，确认正在使用新版面板 |
| TLS 证书验证失败 | 核对系统时间、证书和代理配置，保留证书验证 |
| HTTP 401 或 403 | 在服务商控制台检查密钥状态与权限，必要时只在本机密钥栏替换 |
| HTTP 402 或余额不可用 | 检查 DeepSeek API 账户计费状态 |
| 当前模型不在列表 | 对照测试结果与服务商控制台，改为账户支持的模型并保存 |
| HTTP 429 或 503 | 等待后重试，避免连续提交 |

### 地址如何填写

| 输入的 API 地址 | 实际请求地址 |
| --- | --- |
| `https://api.deepseek.com` | `https://api.deepseek.com/chat/completions` |
| `https://api.example.com` 或 `https://api.example.com/v1` | `https://api.example.com/v1/chat/completions` |
| `https://api.example.com/service/chat/completions` | 保留该完整地址 |
| `http://127.0.0.1:8000/v1` | `http://127.0.0.1:8000/v1/chat/completions` |

有路径的基础地址会补上 `/chat/completions`。请使用服务商提供的兼容接口，`/responses`、`/messages` 和旧式 `/completions` 均不适用。只允许 HTTPS，回环地址 `localhost`、`127.0.0.1`、`[::1]` 还允许 HTTP。地址中不要包含账号、密码、查询参数或片段。请直接填写最终地址，服务不会跟随重定向。

仅对 `https://api.deepseek.com` 上的 `deepseek-flash`、`deepseek-v4-flash` 和 `deepseek-v4-pro`，面板请求会显式关闭[思考模式](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/)。其他地址和模型沿用其服务默认行为。「优化强度」控制文字调整幅度。

### 密钥如何保存和清除

- 仅在本机智能面板的 **API 密钥** 栏输入密钥。不要放进聊天、模型名、网址、命令行或仓库。远程服务必须填写密钥，无需鉴权的本机回环服务可留空。保存后不会回显。保持已保存地址不变，留空即可沿用密钥，填写新值即可更换。更换远程地址后要重新填写。
- Windows 将配置放在 `$CODEX_HOME/prompt-lens/custom-api.json`。默认 `CODEX_HOME` 为 `~/.codex`。其中地址、模型和默认引擎标志可读，密钥使用 [Windows 当前用户保护](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope) 加密。同一账户运行的程序仍可能解密。调用时本机服务会把密钥作为认证信息发给指定的服务。
- macOS、Linux 等系统只在本次运行的本机服务进程内保存配置。服务停止后清除，独立的会话面板或 CLI 无法读取这份设置。
- 点击 **API 设置 → 忘记配置** 并确认，会清除本机保存的地址、模型和密钥，当前面板切回 Codex AI。此操作不会撤销服务商处的密钥。若其他已打开页面仍显示旧服务，请先保留草稿，再重新打开页面。

## 在 Codex 会话里打开

首次注册或从 1.1、2.0、2.1、2.2.0、2.2.1、2.2.2、2.3.0、2.3.1、2.4.0、2.4.1 或 2.4.2 升级到 2.5.0 时，使用相同的安装命令。准备好 Node.js 和 Codex CLI 后，Windows 可双击 `Prompt-Lens.cmd` 选择 `5`，也可以在项目根目录运行下列命令。

```sh
node panel-setup.mjs install
node panel-setup.mjs status
```

该方式会在 `$CODEX_HOME/prompt-lens/ui/` 放置可独立运行的副本，通过官方 CLI 注册。修改注册前会备份已有 `config.toml`。更新时会检查清单和文件摘要，保留旧版副本。移动原始项目不会影响它。默认配置目录为 `~/.codex`。检测到其他同名服务时会停止。新会话仍无入口时请重启客户端。

### 随 Codex 加载入口

注册后，默认保留会话入口。要同时使用左侧入口，双击 Windows 的 `Prompt-Lens.cmd`，选 `11`。也可以在项目目录运行下面的命令。

```sh
node panel-setup.mjs sidebar-on
node panel-setup.mjs status
```

完全退出并重新打开 Codex。支持 [MCP Apps 扩展](https://developers.openai.com/plugins/build/extensions)的客户端会在发现工具时读取入口。是否显示入口及其位置由客户端决定，加载时不会自动展开页面、启动网页服务或发起优化。

- **左侧主导航**　选择 Prompt Lens 打开独立页面。它有独立的对话上下文，生成后可复制到任意会话。
- **右侧会话面板**　在目标对话中选择 Prompt Lens，支持草稿回填的客户端可以点「填入对话框」。
- **没有入口**　安装聊天技能后，在新会话发送 `$prompt-lens 打开面板`。若仅收到文字，可以明确要求「用本机智能面板在当前会话右侧打开」。本机网址为临时地址，请使用本次启动的链接。

菜单选 `10` 查看入口设置。选 `12` 或运行 `node panel-setup.mjs sidebar-off` 只关闭左侧入口。设置文件 `$CODEX_HOME/prompt-lens/sidebar.enabled` 随升级保留。切换设置不影响技能的主动或被动模式，不写全局指令。

### 连接检查

1. 在支持[会话入口](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#thread-entrypoint)的桌面客户端中选择 **Prompt Lens**。找不到入口时，可发送「请调用 `open_prompt_lens` 打开提示词面板」。该工具只打开面板。
2. 如果只看到文字，先用 `/mcp` 检查连接。CLI、IDE 和桌面版可以共享同一主机上的 MCP 配置，显示交互面板还需要客户端支持 [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview)。
3. 能看到面板却显示 **Codex 未连接** 时，宿主可能未提供[服务器工具转发](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx#host-capabilities)。此时可运行上面的启动脚本使用 AI，或选择 **本地规则**。**Codex 已连接** 表示面板可以发起调用，登录、网络和用量状态在实际请求时检查。
4. 使用自定义 API 时，请先在本机智能面板完成设置，再重新打开会话面板。Windows 下两者需使用相同的账户和 `CODEX_HOME`。会话面板允许查看配置状态、选择和使用已保存的服务。改地址、模型或密钥请返回本机智能面板。

### 可选的手动注册

已经用安装器注册的用户跳过此节。开发者若要直接加载仓库文件，可保留项目目录不动，改用下面的一种方式。若已有同名服务，先用 `codex mcp get prompt-lens` 核对路径，或为新服务换个名称。

**Windows PowerShell**

```powershell
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$server = (Resolve-Path -LiteralPath '.\mcp\server.mjs').Path
codex mcp add prompt-lens -- "$node" "$server"
```

**macOS 或 Linux**

```sh
codex mcp add prompt-lens -- "$(command -v node)" "$PWD/mcp/server.mjs"
```

也可以在桌面版的 **设置 → MCP 服务器 → 添加服务器** 选择 **STDIO**。名称填 `prompt-lens`，命令填 Node 可执行文件的绝对路径，唯一参数填 `mcp/server.mjs` 的绝对路径。两种方式选一种即可。保存后重启客户端，在本地会话里输入 `/mcp` 查看连接。[Codex MCP 配置文档](https://learn.chatgpt.com/docs/extend/mcp)

## 优化与确认

1. 输入 **原始需求** 或点击 **试用示例**。可选择通用、编程开发、写作表达、忠实整理或自定义方向。选 **自定义** 时填写要求，例如「保留老师的语气，只整理分段和错别字」。这些设置不会改动已安装技能的偏好。
2. 两种 AI 引擎还支持 **智能识别** 和三档强度。轻度侧重措辞，标准兼顾措辞与结构，深度重新梳理目标和约束。点击 **一键优化** 或按 `Ctrl / ⌘ + Enter`。模型只生成提示词。
3. 加载动画出现在原始需求输入框内。引擎、方向和强度保持原位，**一键优化** 在生成中暂时禁用，旁边会出现 **取消生成**。浏览器使用支持流式响应的自定义 API 时，同一个框里会逐段显示文字。会话面板和 Codex AI 在完成后整段显示。**首字** 从点击开始计到收到首段可见文字，**总耗时** 计到完整结果到达，整段返回时两者相同。
4. 生成完成后，直接在原框编辑定向版。**复制** 和 **填入对话框** 都使用当前文字，后者只回填草稿。

| 你想做什么 | 怎么操作 |
| --- | --- |
| 开始一条新需求 | 替换主框文字，点 **一键优化**。当前文字成为新原文，轮次从 1 开始。保留引擎、方向和强度，AI 引擎沿用全局提示词，不附加上一条的原文和反馈。 |
| 继续修改本条需求 | 在下方反馈框写修改意见，点 **继续优化**。AI 会收到本条原始需求、当前编辑后的结果和本次反馈。修订失败或取消生成时，保留结果与反馈。 |
| 从空白开始 | 点主框右上角的 **清空**，输入下一条需求。 |
| 找回本条原始需求 | 点底部的 **取消本轮优化**，或在结果显示时按 `Esc`。面板清除结果和反馈，保留本条原文和设置。 |

新结果会替换上一版，若想留存请先复制。生成过程中按 `Esc` 可取消请求。

以下为窄屏下的加载状态。文档截图使用本机模拟响应，图中的耗时仅供展示。

![原始需求输入框内的加载动画，下方原位显示取消生成](loading.png)

## 把定向版放入 Codex

![已生成定向版，右下角可直接填入对话框](draft.png)

- **复制文本** 只复制预览框中的文字。可粘贴到任意会话。若剪贴板写入被拦截，可选中文字手动复制。
- **Windows 本机面板** 在当前 Codex 会话右侧打开启动器打印的本机地址，确保左侧输入框可见。点击 **填入对话框** 后保持该窗口在前台。系统会检查应用身份、同一窗口内的面板地址、当前按钮焦点和唯一可编辑的聊天输入框。请等状态更新后再编辑。外部浏览器、独立 HTML 和不匹配的窗口无法使用这条路径。
- **已有文字** Windows 助手通过 UI Automation 在本机比对原有文字，尝试在纯文本后另起一行追加。原有草稿不会传给模型或本机网页。若存在嵌入对象、内容发生变化或无法确定状态，先检查草稿，再按需复制粘贴。写入助手不按回车、不点击发送、不使用剪贴板。
- **MCP 会话面板** 客户端须声明[扩展消息能力](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#prompt-target-and-send-behavior)。项目保守地对日期版本 26.1218 及以后、且具备文字消息和扩展能力的宿主开放入口。点击后通过 `ui/message` 请求 `target: "active", send: false`。这是项目的兼容性筛选，具体行为由宿主实现。遇到不支持的版本请使用复制。
- **直接编辑** 支持在结果框内输入、删除和粘贴。无草稿能力的客户端请复制。独立网页可通过桌面链接预填新会话，长文本和敏感文本建议直接复制。

**避免二次优化**　追加或预填定向版时，面板默认加上「直接执行：」，让主动模式跳过本次预览。请确认前缀位于整条消息的开头，并检查原草稿有无重复文字。希望发送后再次预览时可取消勾选。复制不会加前缀。

**需要当前对话的上下文**　已安装 [Prompt Lens 技能](../skills/prompt-lens/SKILL.md) 时，在输入页点 **复制技能请求**，检查包含 `$prompt-lens`、方向、强度和原始需求的请求，复制到目标会话后手动发送。也可以在桌面输入框通过 `@` [选择技能](https://learn.chatgpt.com/docs/build-skills)。该按钮不会附带 API 密钥或自动启用自定义 API。默认由 Codex 结合当前会话生成一份定向版。

**填入草稿和执行任务**　 面板的「填入对话框」仅用于准备草稿。在会话里，普通任务的选项为「采用 / 再改 / 取消」，回复「采用」会执行当前定向版一次。如果只想拿到提示词，请在请求中写「仅优化」。这时会话只提供「返回定向版 / 再改 / 取消」，不会执行提示词里的任务。

### 在聊天中明确指定自定义 API

Windows 上使用安装器注册 2.2 版面板、配置好 API 并更新技能后，可在会话中直接写明本轮要交给该服务的正文。发送以下示例将实际请求已配置的服务。

```text
$prompt-lens
仅优化
引擎=自定义 API
方向=忠实整理
强度=标准
整理课堂口述稿，保留原话和问答，只校字、断句、分段。
```

技能先检查本机已保存的地址和模型，再通过单次 CLI 提交指定的材料。该路径整段返回。若希望把上轮定向版和修改意见也发给同一服务，需在修订时再次明确说明。缺少配置时，请在本机智能面板设置。不要将密钥贴进对话。开发者可查阅[单次 CLI 的输入格式](architecture.md#6-配置存储与单次-cli)。

## 生成超时或失败

| 情况 | 处理方式 |
| --- | --- |
| API 设置已变更 | 服务拒绝把内容发到与当前页面不一致的地址或模型。先复制要保留的内容，再刷新并核对目标 |
| 拒绝访问、找不到模型 | 检查完整 Chat Completions 地址、模型 ID、密钥和账户权限。若服务只支持其他接口格式，需要选择兼容端点 |
| 生成中断或没有完整结果 | 检查服务是否支持 `stream: true` 的请求并返回 SSE 或完整 JSON。部分文字无法作为完成结果采用 |
| 服务正忙、用量或频率受限 | 每个进程同时处理一项优化。请等待当前请求完成，再检查服务额度与频率限制 |
| 生成超时 | 会话面板限时 **55 秒**。可缩短输入或改用本机智能面板，Codex AI 限时 **120 秒**，自定义 API 请求限时 **90 秒** |

会话面板的时限为 [Codex 默认的 60 秒工具时限](https://learn.chatgpt.com/docs/extend/mcp#other-configuration-options) 留出余量。客户端设置可能更短。若宿主没有回执，面板会在 61 秒后停止等待优化结果。初次生成失败后可点 **改用本地规则**，面板不会自动切换引擎。

AI 优化的原始需求上限为 20,000，自定义方向为 1,500，定向版为 30,000，每轮反馈为 3,000，长度按 UTF-16 码元计算。面板不主动保存草稿，刷新或关闭前请先复制需要保留的内容。

## 验证与移除

在项目根目录运行以下测试，使用模拟模型和隔离配置检查接口、密钥处理、取消、超时、工具发现与升级流程。实际客户端的入口、草稿写入和服务商连接仍需在相应环境确认。

```sh
node --test tests/mcp.test.mjs tests/web.test.mjs tests/settings.test.mjs tests/direct.test.mjs tests/panel-install.test.mjs
```

用安装器注册的面板可选择 Windows 菜单 `6` 或执行下列命令，移除注册和受管副本。

```sh
node panel-setup.mjs remove
```

手动直接注册源码的用户改用下列命令。

```sh
codex mcp remove prompt-lens
```

移除服务不会删除 Skill 或更改其优化模式。它也会保留自定义 API 配置，如需一并清除，请在本机智能面板点 **API 设置 → 忘记配置**。若注册时自定义了名称，移除时使用同一名称。

## 接口和数据边界

- [MCP 服务](../mcp/server.mjs) 通过 [stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio) 读写 UTF-8 JSON 行，不监听端口。支持 `2026-07-28` 的 `server/discover` 和逐请求元数据，以及[旧版初始化握手](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)。
- `open_prompt_lens` 接受空对象 `{}`，附有只读标记和 `thread` 入口。`_meta.ui.resourceUri` 与 `resources/list` 指向 `ui://prompt-lens/panel-v11.html`。开启左侧入口还会提供 `open_prompt_lens_home` 和 `ui://prompt-lens/home-v11.html`，仅供应用打开。`resources/read` 只接受当前声明的 URI，返回内联 HTML，禁止页面直接联网，仅请求剪贴板写入权限。
- `api_status` 和 `optimize_prompt` 都使用 `_meta.ui.visibility: ["app"]`。遵循该约定的宿主只向面板开放这两个工具。可见性由宿主执行，原始 stdio 不验证调用者身份。宿主在 `ui/initialize` 声明 `hostCapabilities.serverTools` 后，面板通过 `tools/call` 发起调用。
- `api_status` 接受空对象 `{}`，只提供配置状态、地址、模型、是否有密钥、默认引擎标志、存储说明及 `editable: false`。不能返回密钥或修改设置。
- `optimize_prompt` 首次请求包含 `text`、`direction`、`strength`，自定义方向用 `custom`。继续优化时，字符串 `previous` 和 `feedback` 必须同时传入。默认使用 Codex AI，自定义 API 另附 `engine: "api"` 和与当前配置一致的 `apiEndpoint`、`apiModel`。成功时 `structuredContent` 只包含 `{prompt, direction}`，另附同内容的 JSON 文本。失败时返回 `isError: true` 与可展示的说明。取消能否传至服务取决于宿主是否转发 `notifications/cancelled`。
- 独立网页通过同源 `POST /api/settings` 和 `POST /api/optimize` 访问[本机服务](../mcp/web.mjs)。服务检查主机、来源和每次启动生成的令牌。浏览器不直接请求外部模型。详细协议与安装目录见[实现方案](architecture.md)。
