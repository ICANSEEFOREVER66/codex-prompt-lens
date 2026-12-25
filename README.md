# Prompt Lens 2.3.0 · Codex 提示词优化

在原输入框里一键优化需求，只生成一份 **定向版**。可以继续提修改意见，也可以把结果填回兼容的 Codex 会话草稿，检查后自己发送。

**[下载完整安装包（ZIP）](https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/download/v2.3.0/codex-prompt-lens-v2.3.0.zip)** · [独立技能、离线网页与 SHA-256 校验值](https://github.com/ICANSEEFOREVER66/codex-prompt-lens/releases/tag/v2.3.0)

- **直接使用面板**　安装 Node.js 18.18 或更新版本，解压后在 Windows 双击 `启动智能面板.cmd`，macOS 和 Linux 运行 `node mcp/launch.mjs`。
- **安装到 Codex**　运行 `node setup.mjs passive`，或在 `Prompt-Lens.cmd` 中选 `2`。首次安装默认手动触发，只有选择主动模式才会写入全局预览规则。

[面板说明](docs/panel.md) · [响应速度分析与实测](docs/performance.md) · [实现方案、项目结构与工具来源](docs/architecture.md) · [验证与发布](docs/verification.md) · [MIT 许可](LICENSE)

## 用自己的 API 边生成边查看

1. 解压完整项目并启动「启动智能面板.cmd」。在窗口右上角点 **API 设置**。其他系统使用 `node mcp/launch.mjs`。
2. 预填的是 DeepSeek 官方地址和 Flash 模型，也可以换成其他兼容 OpenAI Chat Completions 的地址和模型。密钥只填到本机设置页。勾选 **设为面板默认引擎** 后，下次打开时会预选该服务。点 **保存并使用**。
3. 使用 DeepSeek 官方接口时，可重新打开 **API 设置 → 测试连接**。它只核对密钥、模型列表和余额可用状态，不发送提示词。Windows 按系统代理设置连接 DeepSeek，使用代理时请安装 Node.js 22.x（至少 22.21）或 24.5 及以上版本。
4. 核对页面显示的服务和模型，输入需求，点 **一键优化**。支持 SSE 的服务会逐段显示正文，完成后可查看首字及完整耗时。优化和修订会将相应文本发给指定服务并产生该服务的用量。配置本身不会发送模型请求。

Windows 使用当前账户加密保存密钥。其他系统的 API 设置仅在当前浏览器服务进程内有效。支持工具转发的 Windows 会话面板可以使用本机已保存的服务，结果一次性返回。单独打开 HTML 只能使用本地规则。详细说明见[面板操作与数据去向](docs/panel.md)。

## 发送前一键优化

先解压完整项目。安装脚本和智能面板需要 [Node.js](https://nodejs.org/) 18.18 或更新版本，无需安装 npm 依赖。**Codex AI 使用本机 Codex CLI 的登录和模型用量**，无需另填 API 密钥。首次使用请确认 CLI 已登录。

| 入口 | 怎么打开 | 功能 |
| --- | --- | --- |
| 浏览器智能面板 | Windows 双击根目录的 `启动智能面板.cmd`，或在 `Prompt-Lens.cmd` 选 `8`。其他系统在项目根目录运行 `node mcp/launch.mjs` | 自定义 API、Codex AI 和本地规则，无需注册服务 |
| Codex 会话面板 | 在 `Prompt-Lens.cmd` 选 `5` 或运行 `node panel-setup.mjs install`。新建会话后说“打开 Prompt Lens 面板” | 客户端需支持 MCP Apps 和面板工具调用。没有相应入口时用浏览器智能面板 |
| 静态网页 | 直接打开 [panel/index.html](panel/index.html) | 可离线使用「本地规则」，无法在页内调用 AI、智能识别方向或多轮精修 |

1. 输入需求或点「试用示例」。初始默认使用「Codex AI」「智能识别」和「标准」强度，可按需改成轻度或深度，也可以自定义方向。
2. 点「一键优化」或按 `Ctrl / ⌘ + Enter`，加载动画、流式文字和最终 **定向版** 都在原始输入框内显示，无需切换页面。使用 AI 引擎时，可写下反馈，点「继续优化」。每次修订都会将原始需求、设置、上轮定向版和本次反馈交给所选引擎。
3. 点 **填入对话框**，定向版会连同「直接执行：」前缀写入当前会话草稿。你可以检查、修改后再手动发送。希望先修改文字或取消前缀时，点 **编辑定向版**。无回填入口时可直接复制。点「返回编辑」或「取消本轮优化」会清除结果，保留原始需求和设置。

[查看框内加载效果](docs/loading.png)。下图使用模拟响应演示界面，计时仅供展示。

![面板直接显示定向版提示词，下方可填写反馈继续优化](docs/result.png)

**Windows 桌面版** 请在 Codex 当前会话右侧的内置浏览器打开本机面板，保持左侧聊天输入框可见。点击回填时，本机助手会用 Windows 辅助功能核对活动面板和现有草稿，尝试在纯文本末尾追加内容。发现复杂草稿、窗口不匹配或无法确认时请使用复制。兼容的 MCP 会话面板使用宿主的草稿接口。详见[当前对话回填说明](docs/panel.md#把定向版放入-codex)。

浏览器服务只监听 `127.0.0.1` 的随机端口，空闲 2 小时自动退出。运行 `node mcp/launch.mjs --no-open` 可自行打开终端输出的链接。使用时保留终端窗口，按 `Ctrl+C` 可停止服务。浏览器面板的自定义 API 请求限时 90 秒，Codex AI 限时 120 秒。会话面板限时 55 秒。需要完全在页面内处理时请选择「本地规则」。

## 发送后先确认再执行

Windows 双击 `Prompt-Lens.cmd`，选 `1` 安装主动模式，选 `2` 安装被动模式。也可在项目根目录运行下表中的命令。安装或切换后请打开新会话，列表未刷新时重启客户端。

| 模式 | 安装或切换 | 触发方式 |
| --- | --- | --- |
| 主动 | `node setup.mjs active` | 每个独立新任务先预览 |
| 被动 | `node setup.mjs passive` | 在技能菜单选择 Prompt Lens 或显式输入 `$prompt-lens` |
| 检查 | `node setup.mjs status` | 查看安装位置、模式、方向及全局指令状态 |

首次执行 `node setup.mjs install` 默认被动。技能由当前会话的 Codex 模型结合上下文生成一份定向提示词。可用下面的请求试用任一模式。

```text
$prompt-lens
方向=保留原话和课堂问答，不添加原文没有的信息
整理我附上的课堂记录，按章节分段。
```

| 请求用途 | 预览后可回复 | 确认后的动作 |
| --- | --- | --- |
| 普通任务 | **采用 / 再改 / 取消** | 回复「采用」后，按当前定向版执行一次 |
| 请求中写明「仅优化」 | **返回定向版 / 再改 / 取消** | 回复「返回定向版」后，只交付提示词，不执行任务 |

可直接回复「再改，保留发言顺序」。技能只展示修订后的定向版，再等你确认。回复「取消」立即结束。「不采用」或「好的」都不会触发执行。

想跳过本次预览时，将 `直接执行：` 放在整条消息开头，后面紧跟任务。这个前缀不会跳过宿主原有的权限审批。

### 聊天中使用指定接口

面板默认引擎与聊天独立。Windows 注册新版会话面板并完成本机 API 设置后，可用下面的写法明确授权单次外发。材料只限这次指定的文字。希望直接看到流式内容时使用浏览器面板。

~~~text
$prompt-lens
引擎=自定义 API
仅优化
整理这次会议记录，保留决定和待办事项。
~~~

## 优化方向与全局配置

在 Windows 菜单选 `3`，或按需执行命令。技能的默认方向可选 `balanced` 通用、`code` 编程、`writing` 写作、`faithful` 忠实整理或 `custom` 自定义。`--custom` 会自动切换到自定义方向。本轮指定的方向优先，面板选项也只作用于当前草稿。

```sh
node setup.mjs set --direction faithful
node setup.mjs set --custom "保留说话人的口吻，按问题和回答分段"
node setup.mjs set --direction balanced
```

- 技能安装在 `~/.agents/skills/prompt-lens/`。配置目录取 `CODEX_HOME`，默认 `~/.codex`。主动模式向非空的 `AGENTS.override.md` 或默认的 `AGENTS.md` 追加托管段。切回被动时撤去该段。可先运行 `node setup.mjs active --dry-run` 检查变更。
- 若希望提交时额外提醒模型，运行 `node setup.mjs active --hook`，在客户端设置或 CLI 的 `/hooks` 中审阅并信任。`node setup.mjs active --no-hook` 可关闭该提醒。主动模式依靠模型遵循全局指令，无法保证每个项目和自动任务都强制停下。

## 升级与卸载

**从旧版升级**，请在新版根目录重新运行 `node setup.mjs install` 更新已安装的技能并保留偏好。已注册会话面板的用户还需重新运行 `node panel-setup.mjs install` 更新注册副本，再打开新会话。仅替换下载目录不会更新该副本。浏览器智能面板直接运行新版启动脚本即可。

安装器将改动前的共享配置备份到 `$CODEX_HOME/prompt-lens/backups/`。检测到同名冲突或托管内容被改动时会停止。技能和会话面板可分别卸载，保留无关文件和备份。

```sh
node panel-setup.mjs remove
node setup.mjs uninstall
```

单独发布的 `.skill` 是 OpenClaw 制作工具生成的 ZIP 格式基础技能包，默认被动，不含智能面板和全局安装器。已经用完整项目安装时无需再次解压同名技能。
