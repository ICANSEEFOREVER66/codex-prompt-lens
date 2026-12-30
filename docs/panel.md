# Prompt Lens 2.8.2 面板

首次打开时，在 **接入你的 API** 点 **配置 API**，选择兼容 OpenAI Chat Completions 的服务。面板和聊天技能都使用你接入的 API。**使用说明** 中也可查看接入步骤。

![首次接入 API](onboarding.png)

「修改前」保留输入，「修改后」显示加载状态和结果。点 **一键优化** 后可直接在「修改后」编辑，再点 **复制** 或 **填入对话框**。回填只准备草稿，发送前请自行检查。

| 打开方式 | 功能 | API 设置与更新 |
| --- | --- | --- |
| 双击 `启动智能面板.cmd` 或运行 `node mcp/launch.mjs` | 通过自己的 API 生成，可流式预览 | 可保存、更改或清除配置，支持检查和安装更新 |
| 在 Codex 会话中打开 Prompt Lens | 宿主支持工具转发时可用，结果整段显示 | 通过本机设置页配置密钥，回到面板刷新。支持工具转发时可更新 |
| 打开单文件 `Prompt-Lens.html` | 仅提供接入说明和下载指引 | 不会自行联网，不能配置或调用模型 |

## 启动本机智能面板

准备 Node.js 18.18 或更高版本。Windows 双击 `启动智能面板.cmd`，或在 `Prompt-Lens.cmd` 菜单选 `8`。各平台也可以在包含 `package.json` 的项目根目录运行下列命令。

```sh
node mcp/launch.mjs
```

启动器会尝试打开浏览器。若未自动打开，请访问终端显示的本机地址。保持启动窗口运行，在终端按 `Ctrl+C` 可停止服务。

![智能面板的需求输入、当前模型和方向选择](preview.png)

### 确认当前模型与数据去向

完成设置后，主界面会显示当前模型。Prompt Lens 通过本机服务把需求和优化偏好发给你配置的模型，按该服务的规则计费和处理数据。浏览器方式无需登录 Codex 或注册 MCP。请在 **API 设置** 中核对目标服务和模型，再点 **一键优化**。

使用自定义 API 时，面板不会自动附加当前对话、项目文件或附件。每次重试和继续优化都会发起新请求。已发出的请求即使取消或超时，也可能产生用量。会话面板的请求和结果还会经过 Codex 宿主转发。

[本机服务](../mcp/web.mjs) 只监听 `127.0.0.1` 的随机端口，空闲两小时后自动退出。仅在页面内打字不会延长服务时间。服务退出后，先复制要保留的文字，再重新启动并使用新地址。

## 全局提示词

在会话侧栏、左侧独立面板或本机智能面板顶部点击 **全局提示词**。窄侧栏中，三个入口会另起一行，编辑器的保存操作留在底部。也可用 `node mcp/launch.mjs --prompt` 进入。首次打开预填默认偏好。改写后点 **保存**，从下一次 AI 优化或修订开始应用。需要恢复时，点 **恢复默认 → 保存**。未保存的更改在关闭时丢弃。

| 窄侧栏的三个常用入口 | 侧栏内编辑全局提示词 |
| --- | --- |
| ![会话侧栏顶部的全局提示词、API 设置与使用说明](sidebar.png) | ![预填偏好与保存按钮](sidebar-editor.png) |

同一 CODEX_HOME 下的聊天技能和自定义 API 共用这一份偏好，最多 4000 个 UTF-16 码元。优化时它会一同发送给所选模型。单次要求优先，技能的触发、执行确认、权限和全局 AGENTS 指令均保持原状。侧栏的读取和保存由 Codex 转发，只在打开编辑器时读取正文。若要避开宿主转发，可在本机智能面板编辑。升级后旧进程可能还在运行，v2.7.2 和 v2.7.3 可先点 **打开本机编辑器**，完全退出并重启 Codex 后即可直接在新版侧栏编辑。

## 配置 DeepSeek 或其他兼容接口

1. 首次进入本机智能面板，点 **配置 API**。也可以随时点 **API 设置**。已保存过配置时，点 **更改 API 设置** 显示已有地址和模型，密钥不会回显。
2. 首次设置预填 `https://api.deepseek.com` 和 `deepseek-flash`。请按账户可用情况填写模型 ID，也可以更换为其他支持 OpenAI Chat Completions 的服务。详见 [DeepSeek 首次调用说明](https://api-docs.deepseek.com/zh-cn/)。
3. 在本机填写 API 密钥。首次点 **保存并使用**，再次编辑点 **保存更改**。设置成功后，面板会显示当前模型名。此设置不改变聊天技能的触发模式。
4. 重新打开 **API 设置**。使用 DeepSeek 官方接口时，点 **测试连接** 可查看[模型列表](https://api-docs.deepseek.com/zh-cn/api/list-models/)和[余额是否可用](https://api-docs.deepseek.com/zh-cn/api/get-user-balance/)。测试不发送提示词，不能保证实际生成成功。
5. 点 **试用示例 → 一键优化**。模型会收到原文和优化偏好。点 **继续优化** 时还会收到当前结果和本次反馈。

**从会话面板更改**　点 **API 设置 → 更改 API 设置**（第一次点 **配置 API**）。如果宿主没有自动打开本机设置页，点 **复制地址**，用同一台电脑的浏览器打开。保存后回到会话面板点 **刷新配置**。旧地址失效时重新打开设置。独立启动的本机智能面板与 MCP 进程在非 Windows 系统上不共享密钥，请用会话面板提供的本机地址。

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
- Windows 将配置放在 `$CODEX_HOME/prompt-lens/custom-api.json`。默认 `CODEX_HOME` 为 `~/.codex`。其中地址、模型可读，密钥使用 [Windows 当前用户保护](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.dataprotectionscope) 加密。同一账户运行的程序仍可能解密。调用时本机服务会把密钥作为认证信息发给指定的服务。
- macOS、Linux 等系统只在本次运行的本机服务进程内保存配置。服务停止后清除，独立启动的会话面板或 CLI 无法读取这份设置。从会话面板打开的临时本机设置页和该会话面板共用服务进程。
- 点击 **API 设置 → 更改 API 设置 → 忘记配置** 并确认，会清除本机保存的地址、模型和密钥，当前面板重新显示接入指引。此操作不会撤销服务商处的密钥。若其他已打开页面仍显示旧服务，请先保留草稿，再重新打开页面。

## 在 Codex 会话里打开

首次注册或从旧版完整包手动升级时，使用相同的安装命令。准备好 Node.js 和 Codex CLI 后，Windows 可双击 `Prompt-Lens.cmd` 选择 `5`，也可以在项目根目录运行下列命令。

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
3. 若宿主没有提供[服务器工具转发](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx#host-capabilities)，会话面板无法通过本机服务调用 API 或检查更新。此时请运行 `node mcp/launch.mjs` 打开本机智能面板。
4. 需要更改模型或密钥时，按[配置说明](#配置-deepseek-或其他兼容接口)打开本机设置页，保存后点 **刷新配置**。Windows 上独立启动的服务需使用相同账户和 `CODEX_HOME`。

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

1. 在 **修改前** 输入需求，或点 **试用示例**。方向可选通用、编程开发、写作表达、忠实整理或自定义。自定义时可以写「保留原话，只改错字并分段」。
2. 方向默认选 **智能识别**。优化强度有两档，默认的 **深度** 会按已有目标和约束重新组织内容，**标准** 侧重精简措辞、理顺层次。点 **一键优化** 或按 `Ctrl / ⌘ + Enter`。
3. **修改后** 显示加载动画和文字，原文保持可见。浏览器面板可以逐段显示流式结果，MCP 会话面板在完成后整段显示。**首字** 指收到第一段可见文字的时间，**总耗时** 指完整结果到达的时间。
4. 在 **修改后** 编辑结果。**复制** 和 **填入对话框** 都使用当前结果。结果为空或正在生成时不能复制或回填。

| 你想做什么 | 怎么操作 |
| --- | --- |
| 换一条需求 | 替换「修改前」的内容，旧结果随之清除。点 **一键优化** 开始，不附带上条原文和反馈 |
| 按同一份原文重新生成 | 再点 **一键优化**，从第 1 轮开始 |
| 让模型接着改 | 在「还想怎样调整？」中写意见，点 **继续优化**。修订失败或取消时会保留上轮结果和反馈 |
| 保留原文，清除结果 | 点「修改后」旁的 **清空结果** |
| 清空两框 | 点「修改前」旁的 **清空** |

新结果会替换上一版，若想留存请先复制。生成过程中按 `Esc` 可取消请求。

以下为窄屏下的加载状态。文档截图使用本机模拟响应，图中的耗时仅供展示。

![修改后框内的加载动画和取消生成按钮](loading.png)

## 把结果放入 Codex

![在修改后编辑结果，再点填入对话框](draft.png)

- **复制** 只复制「修改后」的当前文字。可粘贴到任意会话。若剪贴板写入被拦截，可选中文字手动复制。
- **Windows 本机面板** 在当前 Codex 会话右侧打开启动器打印的本机地址，确保左侧输入框可见。点击 **填入对话框** 后保持该窗口在前台。系统会检查应用身份、同一窗口内的面板地址、当前按钮焦点和唯一可编辑的聊天输入框。请等状态更新后再编辑。外部浏览器和不匹配的窗口无法使用这条路径。
- **已有文字** Windows 助手通过 UI Automation 在本机比对原有文字，尝试在纯文本后另起一行追加。原有草稿不会传给模型或本机网页。若存在嵌入对象、内容发生变化或无法确定状态，先检查草稿，再按需复制粘贴。写入助手不按回车、不点击发送、不使用剪贴板。
- **MCP 会话面板** 客户端须声明[扩展消息能力](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#prompt-target-and-send-behavior)。项目保守地对日期版本 26.1218 及以后、且具备文字消息和扩展能力的宿主开放入口。点击后通过 `ui/message` 请求 `target: "active", send: false`。这是项目的兼容性筛选，具体行为由宿主实现。遇到不支持的版本请使用复制。
- **直接编辑** 支持在结果框内输入、删除和粘贴。无草稿能力的客户端请复制。本机智能面板可通过桌面链接预填新会话，长文本和敏感文本建议直接复制。

**回填内容**　复制、填入对话框或预填新会话时，面板原样使用「修改后」框中的文字，不会自动加上前缀。请在发送前检查草稿内容。

**填入草稿和执行任务**　 面板的「填入对话框」仅用于准备草稿。在会话里，普通任务的选项为「采用 / 再改 / 取消」，回复「采用」会执行当前定向版一次。如果只想拿到提示词，请在请求中写「仅优化」。这时会话只提供「返回定向版 / 再改 / 取消」，不会执行提示词里的任务。

### 在聊天中授权一次优化

Windows 上注册会话面板、保存 API 并安装聊天技能后，在新会话输入 `$prompt-lens` 并附正文。技能会先核对已保存的地址和模型，等你同意后才发送。主动模式同样需要授权。若本轮明确要求使用已接入的 API 优化指定的正文，或写明 `引擎=自定义 API`，即视为授权本次调用。发送下例会实际请求所选服务。

```text
$prompt-lens
仅优化
引擎=自定义 API
方向=忠实整理
强度=深度
整理课堂口述稿，保留原话和问答，只校字、断句、分段。
```

技能先检查本机已保存的地址和模型，再通过单次 CLI 提交指定的材料。该路径整段返回。同一任务、同一地址及模型下，明确要求「再改」可沿用本次授权，同时提交上次结果和反馈。更换目标或开始新任务时需重新核对授权。授权请求与采用结果分开确认。脚本未安装或配置不可读时，先安装或接入服务。macOS 和 Linux 请直接在配置好的面板内优化。不要将密钥贴进对话。开发者可查阅[单次 CLI 的输入格式](architecture.md#6-配置存储与单次-cli)。

## 生成超时或失败

| 情况 | 处理方式 |
| --- | --- |
| API 设置已变更 | 服务拒绝把内容发到与当前页面不一致的地址或模型。先复制要保留的内容，再刷新并核对目标 |
| 拒绝访问、找不到模型 | 检查完整 Chat Completions 地址、模型 ID、密钥和账户权限。若服务只支持其他接口格式，需要选择兼容端点 |
| 生成中断或没有完整结果 | 检查服务是否支持 `stream: true` 的请求并返回 SSE 或完整 JSON。部分文字无法作为完成结果采用 |
| 服务正忙、用量或频率受限 | 每个进程同时处理一项优化。请等待当前请求完成，再检查服务额度与频率限制 |
| 生成超时 | 会话面板限时 **55 秒**。可缩短输入或改用本机智能面板，自定义 API 请求限时 **90 秒** |

会话面板的时限为 [Codex 默认的 60 秒工具时限](https://learn.chatgpt.com/docs/extend/mcp#other-configuration-options) 留出余量。客户端设置可能更短。若宿主没有回执，面板会在 61 秒后停止等待优化结果。失败时面板保留输入，不会自动重试或更换目标服务。

AI 优化的原始需求上限为 20,000，自定义方向为 1,500，定向版为 30,000，每轮反馈为 3,000，长度按 UTF-16 码元计算。面板不主动保存草稿，刷新或关闭前请先复制需要保留的内容。

## 检查与安装更新

打开 **使用说明** 即可看到版本、**检查更新** 和 **自动检查**。本机智能面板和支持工具转发的 MCP 面板默认在打开时查询正式发行版，成功后缓存 6 小时。页面保持可见并且服务在线时会定期复查。关闭自动检查后仍可手动检查。这个提醒只在面板内显示，关闭后不会在后台运行。

1. 面板顶部出现新版本提示时，点 **一键更新**，或点 **稍后** 暂时收起本次提醒。只有点击更新才下载和安装。
2. 更新只替换已托管的组件。使用 `node setup.mjs install` 安装聊天技能并用 `node panel-setup.mjs install` 注册面板后，即可一起更新。只安装其中一项时，仅更新已安装项。
3. 安装完成后重启 Codex 或重新启动本机智能面板。API 设置、全局提示词、方向、触发模式和侧栏入口不变。启动脚本会优先使用比当前包更新且校验通过的已安装面板。

| 遇到的情况 | 处理方式 |
| --- | --- |
| 侧栏显示「未能显示 Prompt Lens」或提示仍在运行旧版服务 | 保存草稿后完全退出 Codex 再打开，从会话侧栏重新进入。仅点「重试」可能仍会使用之前启动的进程。无需重装或清空配置。 |
| 旧版无法连接更新服务 | 用 v2.8.2 完整包更新已安装的组件，再重启面板。Windows 需要代理时建议使用 Node.js 24.5 以上版本，并检查系统 HTTP 或 HTTPS 代理是否可用。 |
| 从 v2.6.0 升级且启用主动模式 | 一键更新后再在新版完整包运行 `node setup.mjs install`，刷新用户级指令中的 API 授权规则 |
| 旧版找不到更新入口 | 首次从 v2.5.0 或更早版本升级，请在新版完整包里运行对应安装命令 |
| 无法连接更新服务 | 确认能访问项目的 GitHub Releases 后手动检查。失败不会自动把请求转给其他站点 |
| 没有可校验的更新包 | 请使用完整包手动升级。独立 HTML、解压目录和手工复制的技能也需自行替换 |
| 安装记录异常或文件被手工改过 | 备份本地修改，核对安装记录与文件，避免覆盖个人改动 |
| 更新时文件被占用 | 退出占用文件的程序再试。写入失败时会尝试回滚，原文件备份在 `$CODEX_HOME/prompt-lens/backups/update-*` |

## 验证与移除

在项目根目录运行以下测试，使用模拟模型和隔离配置检查接口、密钥处理、取消、超时、工具发现与升级流程。实际客户端的入口、草稿写入和服务商连接仍需在相应环境确认。

```sh
node --test tests/mcp.test.mjs tests/web.test.mjs tests/settings.test.mjs tests/direct.test.mjs tests/panel-install.test.mjs tests/updates.test.mjs
```

用安装器注册的面板可选择 Windows 菜单 `6` 或执行下列命令，移除注册和受管副本。

```sh
node panel-setup.mjs remove
```

手动直接注册源码的用户改用下列命令。

```sh
codex mcp remove prompt-lens
```

移除服务不会删除 Skill 或更改其触发模式，但聊天优化需要已注册面板提供的 API 脚本。它也会保留自定义 API 配置，如需一并清除，请在本机智能面板点 **API 设置 → 更改 API 设置 → 忘记配置**。若注册时自定义了名称，移除时使用同一名称。

## 接口和数据边界

- [MCP 服务](../mcp/server.mjs) 通过 [stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio) 读写 UTF-8 JSON 行。用户请求更改 API 设置或通过旧服务打开本机编辑器时，才会启动临时本机服务并返回本机地址。支持 `2026-07-28` 的 `server/discover` 和逐请求元数据，以及[旧版初始化握手](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)。
- `open_prompt_lens` 接受空对象 `{}`，附有只读标记和 `thread` 入口。`_meta.ui.resourceUri` 与 `resources/list` 指向 `ui://prompt-lens/panel-v11.html`。开启左侧入口还会提供 `open_prompt_lens_home` 和 `ui://prompt-lens/home-v11.html`，仅供应用打开。`resources/read` 接受这两个固定地址及已发布的 v12、v13、v14 对应地址，关闭主导航后所有 home 地址均失效。服务返回内联 HTML，禁止页面直接联网，仅请求剪贴板写入权限。
- `api_status`、`open_lens_settings`、`lens_updates`、`lens_prompt` 和 `optimize_prompt` 使用 `_meta.ui.visibility: ["app"]`。遵循该约定的宿主只向面板开放这几个工具。可见性由宿主执行，原始 stdio 不验证调用者身份。宿主在 `ui/initialize` 声明 `hostCapabilities.serverTools` 后，面板通过 `tools/call` 发起调用。
- `lens_prompt` 仅接受 `status`、`save`、`reset` 三种操作。仅保存时传入 `prompt`。偏好和默认值只通过 `structuredContent` 返回，普通文本只说明读取或保存结果。
- `api_status` 接受空对象 `{}`，只提供配置状态、地址、模型、是否有密钥、存储说明及 `editable: false`。不能返回密钥或修改设置。
- `optimize_prompt` 首次请求包含 `text`、`direction`，可选的 `strength` 为 `standard` 或 `deep`（默认），自定义方向用 `custom`。继续优化时，字符串 `previous` 和 `feedback` 必须同时传入。请求必须另附 `engine: "api"` 和与当前配置一致的 `apiEndpoint`、`apiModel`。成功时 `structuredContent` 只包含 `{prompt, direction}`，另附同内容的 JSON 文本。失败时返回 `isError: true` 与可展示的说明。取消能否传至服务取决于宿主是否转发 `notifications/cancelled`。
- 本机智能面板通过同源 `POST /api/settings`、`POST /api/prompt`、`POST /api/updates` 和 `POST /api/optimize` 访问[本机服务](../mcp/web.mjs)。服务检查主机、来源和每次启动生成的令牌。浏览器不直接请求外部模型。详细协议与安装目录见[实现方案](architecture.md)。
