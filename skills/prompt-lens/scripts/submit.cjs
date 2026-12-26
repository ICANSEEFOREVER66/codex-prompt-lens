'use strict';
// A reminder only. Never copy user-supplied bytes into developer context.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

function context(event, config) {
  if (config?.mode !== 'active' || event?.hook_event_name !== 'UserPromptSubmit' ||
      typeof event.prompt !== 'string' || !event.prompt.trim()) return {};
  const input = event.prompt.trim();
  if (/^直接执行[：:]\s*\S/u.test(input)) return {};
  const choice = /^(?:采用(?:定向版)?|返回定向版|只复制|按原文执行|取消|不采用|再改(?:[\s:：,，][\s\S]*)?)[。.!！]?$/u.test(input);
  const additionalContext = choice
    ? 'Prompt Lens 只处理本会话最近的待确认预览。仅优化时只返回提示词。修订后只展示一份新的定向版并再次等待。仅接受明确选择，拒绝或取消不授权执行。无预览不猜测，不重复执行。'
    : 'Prompt Lens 主动模式下，先处理待确认回复、接续答复和控制消息，勿重复优化。对独立新任务先读取 $prompt-lens，核对服务地址、模型和本轮外发授权后仅通过已接入的 API 优化。未配置时引导接入，不自行代写。成功后只展示一份定向提示词，不复述输入或附加对照。普通任务只提供「采用 / 再改 / 取消」，仅优化时只提供「返回定向版 / 再改 / 取消」且不执行。等待用户明确选择，确认前不进行业务操作。';
  return { hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext } };
}

if (require.main === module) {
  let output = {};
  try {
    const config = JSON.parse(readFileSync(join(__dirname, '..', 'preferences.json'), 'utf8'));
    output = context(JSON.parse(readFileSync(0, 'utf8')), config);
  } catch { /* Do not block the user on malformed input or log their text. */ }
  process.stdout.write(JSON.stringify(output));
}
module.exports = { context };
