# 验证与发布

## 复现步骤

项目根目录提供以下检查。前两条无需 npm 安装。面板注册测试通过真实 Codex CLI 操作独立临时配置，找不到 CLI 时跳过该组。当前账户加密与跨进程配置测试仅在 Windows 运行。

```sh
node scripts/build.mjs --check
node --test
```

更改 `panel/template.html`、`panel/style.css`、`panel/engine.js`、`panel/ai.js` 、`panel/prompt.js` 或 `panel/ui.js` 后，执行 `node scripts/build.mjs` 并提交同步生成的 `panel/index.html`。修改页面后可运行浏览器检查。它需要可由 Node.js 加载的 Playwright 与 Chromium，仅在开发测试时使用。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/browser-smoke.cjs
node scripts/api-browser-smoke.cjs
node scripts/prompt-browser-smoke.cjs
```

## 2.4.0 验证要点

- 直接编辑定向版，检查复制、回填、继续优化读取当前文字。结果为空时禁用相关操作。
- 核对全局提示词预填、保存、刷新、取消修改、恢复默认、跨面板共享、权限与请求字段校验。浏览器测试只使用临时配置与模拟服务。
- 验证自定义 API 在 JSON 和分片响应中处理开头的推理标签，保留正文中的字面标签。

- 在独立网页、浏览器智能面板和模拟会话面板中检查三步提示。空输入、输入或生成中、结果预览应分别标出第一、第二、第三步。
- 在 10 种窗口尺寸下检查说明弹窗。展开常见问题，再按 Esc 或点「关闭」，原始需求、自定义方向和当前结果应保持不变。
- 使用隔离的 Codex 目录测试从 2.3.0 或 2.3.1 升级到 2.4.0，检查面板资源版本、现有注册、API 设置和重复安装。

## 2.3.0 本机验证

Windows、Node.js 24.14.0、Codex CLI 0.180.0-alpha.5.1。116 项 Node.js 测试通过，0 失败，0 跳过。常规测试使用模拟模型，不产生 Codex 用量。

| 组件 | 数量 | 检查内容 |
| --- | ---: | --- |
| 离线引擎 | 7 | 五种方向，否定词、数字、换行、引文、变量和代码，非法输入 |
| 提交钩子 | 7 | 事件路由、无效输入、固定上下文、子进程标准输入输出 |
| MCP 协议 | 16 | 发现、调用、资源内容、新旧协议、异常输入、超时、取消和并发 |
| 真实 CLI 面板安装 | 15 | 全新安装、1.1、2.0、2.1、2.2.0、2.2.1 与 2.2.2 升级、备份、幂等、移除、清单校验、同名冲突、保留无关配置 |
| 直连接口 | 19 | 只读模型和余额检查、 DeepSeek 专用参数、兼容接口、SSE 与 JSON、UTF-8 分块、错误与超时、拦截跨块密钥回显 |
| 代理传输 | 5 | 系统代理选择和缓存、绕过规则、异常设置、取消、失败不重发 |
| API 设置和聊天脚本 | 5 | 地址规范、配置隔离、密钥绑定、Windows 当前账户保护、命令行定向优化 |
| Codex 优化器 | 12 | 方向与强度、历史与反馈、标准输入、取消超时、错误处理、工具事件和结构化输出 |
| 本机服务 | 18 | 草稿写入鉴权、异常保护、去重、 已保存目标的只读测试、API 设置、目标变更、流中断、定向版响应校验、同源校验、临时令牌、请求体、并发、断开、空闲退出和错误处理 |
| 技能安装 | 12 | 主被动切换、偏好、全局规则、覆盖文件、备份、冲突与卸载 |

另行验证了以下行为。

- OpenClaw 和 Codex 各自的技能验证器通过。OpenClaw `package_skill.py` 生成 ZIP 格式 `.skill`。校验器检查结构，无法保证模型始终遵循流程。
- 在本机账户用隔离的 Codex App Server 配置验证，`skills/list` 返回用户级 `prompt-lens` 且状态为启用。`mcpServerStatus/list` 可发现 2.2.0 的 `open_prompt_lens`、`optimize_prompt`、`api_status` 和会话入口。`mcpServer/resource/read` 读回的页面与构建产物一致。
- 在本机智能面板实测 Codex AI 和模拟 SSE 接口。输入和计时见[响应速度分析](performance.md)。额外的浏览器测试使用仅监听回环地址的模拟服务，验证首段在结束前可见、生成中不能采用、设置不回显密钥、只读连接测试的进度和成功失败状态、失败和取消保留输入、二次反馈、忘记设置、手动回退和窄屏布局。测试未把用户文字或凭据发给外部模型。
- 浏览器测试模拟支持工具调用的会话，覆盖取消、迟到结果、修订失败保留反馈、再次提交、自定义方向和手动回退。另在本机 HTTP 入口检查首次生成、继续优化、断线提示与手动回退。
- Chromium 测试十种视口尺寸，检查首次生成和继续优化时的动画、流式文本与结果均在原输入框内，参数控件保留原位，检查优化后首个字符进入可视范围、无版本切换栏、直接复制、返回编辑时还原输入、取消、自定义方向、文本转义、过长链接回退和模拟剪贴板。通过受限 iframe 模拟支持与不支持草稿的客户端，确认直接填入不弹窗，连点只产生一条请求，手动编辑取消时不会追加，草稿请求明确携带 `target: "active", send: false`。模拟 Windows 写入器检查窗口不匹配、原文保留、编辑后回填及防重复。
- Windows 桌面实测在空白聊天输入框通过 UI Automation 临时写入测试文字，核对文档内容后清除并确认空白，未发送消息。该项验证覆盖原生输入框读写，整条按钮流程使用模拟写入器验证。以上验证未覆盖特定桌面客户端最终侧栏渲染、系统深链接跳转和实际系统剪贴板。不同版本、会话模式及组织配置可能影响入口显示。未在 macOS、Linux 或远程 GitHub Actions 上实跑。
- 技能测试在临时目录中验证旧版全局规则迁移和原有偏好的保留。可在新会话中按下表检查模型是否遵循确认流程。

## 会话验收

| 输入或操作 | 预期 |
| --- | --- |
| 主动模式发送「按原文分段，不要改词。今天开会。明天继续。」 | 只展示一份定向提示词，保留不改词的约束，等待选择 |
| 回复「好的」 | 询问是否采用，保持待确认 |
| 回复「再改，保留所有标点」 | 更新定向版并等待 |
| 回复「按原文执行」 | 按最初需求处理一次，后续不重复确认 |
| 主动模式发送「仅优化，帮我写一个页面」后回复「返回定向版」 | 仅返回定向提示词 |
| 回复「取消」后再单独回复「采用」 | 不恢复旧任务 |
| 被动模式发送普通问题 | 不因本项目进入优化流程 |
| 被动模式在技能菜单选择 Prompt Lens 并发送草稿 | 显示定向版，等待确认 |
| 以「直接执行：」开头发送新任务 | 当次跳过优化，不改变默认模式 |

## 生成和发布

完整项目可直接作为 GitHub 仓库根目录。保留点文件、`.github/workflows/test.yml`、MIT 许可证和预生成的网页。只发布本项目代码，个人的 `.codex`、`.agents`、配置备份、密钥和真实请求均不属于仓库。`package.json` 中的 `private` 避免无意发布到 npm，不影响 GitHub 开源。

若需要重新生成单技能包，在本地准备[该版本的 OpenClaw 脚本](https://github.com/openclaw/openclaw/tree/3bc24c8bb5a5528c5a98e2cff496a626b28481ce/skills/skill-creator/scripts)，将 `quick_validate.py` 与 `package_skill.py` 放在同一目录。示例假定该目录为项目外部的 `../creator/scripts`。

```sh
python3 ../creator/scripts/quick_validate.py skills/prompt-lens
python3 ../creator/scripts/package_skill.py skills/prompt-lens ../dist
python3 -m zipfile -t ../dist/prompt-lens.skill
```

单技能包不含全局安装程序、面板服务与网页。需要完整体验时发布整个项目 ZIP，附上单技能包和独立 HTML 作为可选附件。
