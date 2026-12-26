# 验证与发布

## 发布完整版本

在项目根目录执行 `python3 scripts/release.py ../dist`，输出目录需为空。该命令同时构建 ZIP、独立网页、Skill、一键更新包、许可证和 SHA-256 清单。提交到 main 并更改 package.json 版本后，发布工作流会先进行构建和测试，再为新版本创建正式 Release。已有同名 Release 时保留原附件。

## 复现步骤

项目根目录提供以下检查。前两条无需 npm 安装。面板注册测试通过真实 Codex CLI 操作独立临时配置，找不到 CLI 时跳过该组。当前账户加密与跨进程配置测试仅在 Windows 运行。

```sh
node scripts/build.mjs --check
node --test
```

更改 `panel/template.html`、`panel/style.css`、`panel/engine.js`、`panel/ai.js` 、`panel/prompt.js`、`panel/ui.js`、`panel/updates.js` 或 `panel/updates.css` 后，执行 `node scripts/build.mjs` 并提交同步生成的 `panel/index.html`。修改页面后可运行浏览器检查。它需要可由 Node.js 加载的 Playwright 与 Chromium，仅在开发测试时使用。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node scripts/browser-smoke.cjs
node scripts/api-browser-smoke.cjs
node scripts/prompt-browser-smoke.cjs
```

## 2.6.0 验证要点

### 面板与编辑

- 在离线网页、本机智能面板和支持工具转发的模拟会话里检查「修改前」和「修改后」。主页面不再显示三步进度条、原简介、目标服务说明或旧结果标题。目标服务与模型可以在 **API 设置** 中核对。
- 窄屏、宽屏和生成中都要保留原文。核对加载动画、流式文字和完整结果均出现在「修改后」，生成未结束时不能复制或回填。
- 编辑结果后验证复制、回填和继续优化取编辑后的文字。检查 **清空结果** 保留原文，**清空** 清除两个框。改变原文后旧结果应失效。用按钮和 `Ctrl / ⌘ + Enter` 分别开始新需求，检查新请求没有 `previous` 或 `feedback`。
- 用模拟服务测试取消生成、断线、空响应、跨块推理标签、密钥回显防护和反馈修订失败。不要把真实提示词、密钥或用户草稿用于测试。
- 在支持当前会话草稿的宿主中检查回填只写草稿，独立主导航不向当前对话追加文字。核对全局提示词预填、保存、恢复默认和跨面板共享。

### 自定义 API

- 通过启动器打开的新面板优先推荐自定义 API。测试首次保存、更改配置、留空沿用密钥、更换远程地址需要新密钥、取消默认、忘记配置和旧目标保护。
- 从 MCP 面板点击 **配置 API** 或 **更改 API 设置**，检查本机设置页和复制地址入口。保存后点 **刷新配置**，核对模型变化。请确认 MCP 工具返回值、页面状态和日志没有密钥。
- 静态 HTML 仅能使用本地规则。检查智能识别、强度和继续优化仅在模型可用时出现或可用。

### 安装与更新

- 使用隔离的 Codex 目录测试从 v2.5.0 和更早支持的版本升级到 v2.6.0。检查侧栏设置、注册路径、已有偏好、重复安装、异常记录保护和卸载。桌面端入口的实际显示需要在支持相应功能的客户端检查。
- 运行 `node --test tests/updates.test.mjs`。用临时安装和模拟发行服务检查正式版过滤、版本比较、缓存和离线退避。检查时不下载附件。核对仅安装 Skill、仅安装面板、两个组件均安装和未托管四种情况。
- 在面板 **使用说明** 中关闭 **自动检查**，重新打开页面，核对设置仍然有效。手动 **检查更新** 应能读取新版，**稍后** 收起提醒。恢复自动检查后，面板打开和运行期间均可检查。使用模拟服务核对点 **一键更新** 后才会安装。
- 拒绝错误摘要、越界路径、重复项、跨站重定向、旧版本、与用户选择不符的版本和被篡改的托管文件。模拟写入中途失败，验证旧文件和安装记录恢复。成功后重启，检查不会重复提示同一版本。
- 核对 API 设置、全局提示词、优化偏好、触发模式、侧栏、`AGENTS.md` 与 `hooks.json` 保持不变。

以上为回归检查清单。测试环境中的模拟响应不代表实际服务耗时或用户设备上的宿主能力。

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

### 生成一键更新附件

发布正式版前，确认 `package.json`、MCP 服务、安装器和更新模块使用同一版本，并同步变更面板与主导航的资源版本。在项目根目录运行以下命令，`../dist` 应为已有的外部输出目录。

```sh
node scripts/build.mjs --check
node --test
node scripts/pack-update.mjs ../dist
```

[打包脚本](../scripts/pack-update.mjs)只读取项目中固定清单内的运行文件，核对版本和每个文件的摘要，输出 `prompt-lens-update-v2.6.0.json` 及其 SHA-256。目标文件已存在时，请使用新的输出目录。

将该文件作为同名资产上传到对应的 GitHub Release，和完整 ZIP、独立 HTML、单技能包一起列入校验清单。发布时使用正式标签 `v2.6.0`。发布后核对 [GitHub 最新正式版接口](https://api.github.com/repos/ICANSEEFOREVER66/codex-prompt-lens/releases/latest) 中的标签和附件名称、大小与 `digest`。没有可验证附件时，客户端只提示使用完整包。需要新增受管路径或变更包格式时，请先安排完整包迁移，旧版仅接受原文件清单。
