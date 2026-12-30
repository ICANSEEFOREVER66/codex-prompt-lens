// Shared validation and user preferences for the configured API.
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { lstatSync, openSync, closeSync, fstatSync, readFileSync,
  mkdirSync, renameSync, unlinkSync, writeFileSync, constants } from 'node:fs';

export const defaultPrompt = `You are a Prompt Engineering Expert specializing in improving user prompts for a development code assistant. When given a prompt, analyze and enhance it to create a more effective version while maintaining its core purpose. The requests are being made to an AI assistant that specializes in writing code.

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
Enhanced prompt:`;

function checkedPrompt(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 4000 ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ud800-\udfff]/u.test(value))
    throw Object.assign(issue('全局提示词须为 1 至 4000 个字符的非空文本，请移除异常控制符。'), {status:400});
  return value.replace(/\r\n?/g, '\n');
}

// Only an explicit save writes a private file. No prompt is embedded in the panel bundle.
export function createPromptStore({home = process.env.CODEX_HOME || join(homedir(), '.codex')} = {}) {
  const base = resolve(home), dir = join(base, 'prompt-lens'), file = join(dir, 'global-prompt.txt');
  const state = prompt => ({ prompt, defaultPrompt, customized: prompt !== defaultPrompt });
  const failure = () => issue('无法访问全局提示词，请检查 global-prompt.txt 的内容和文件权限。');
  function inspect() {
    for (const path of [base, dir]) {
      const info = lstatSync(path, {throwIfNoEntry:false});
      if (info && !info.isDirectory()) throw failure();
    }
    const info = lstatSync(file, {throwIfNoEntry:false});
    if (info && (!info.isFile() || info.nlink !== 1)) throw failure();
    return info;
  }
  function status() {
    try {
      const info = inspect();
      if (!info) return state(defaultPrompt);
      const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      try {
        const current = fstatSync(fd);
        if (!current.isFile() || current.nlink !== 1 || current.size > 16003 ||
            current.ino !== info.ino || current.dev !== info.dev) throw failure();
        const value = new TextDecoder('utf-8', {fatal:true}).decode(readFileSync(fd));
        return state(checkedPrompt(value));
      } finally { closeSync(fd); }
    } catch { throw failure(); }
  }
  function save(value) {
    const prompt = checkedPrompt(value);
    const tmp = join(dir, 'prompt-' + randomUUID() + '.tmp');
    try {
      const existing = inspect();
      if (prompt === defaultPrompt) {
        if (existing) unlinkSync(file);
      } else {
        mkdirSync(dir, {recursive:true, mode:0o700});
        writeFileSync(tmp, prompt, {flag:'wx', mode:0o600});
        renameSync(tmp, file);
      }
      return state(prompt);
    } catch {
      try { unlinkSync(tmp); } catch { /* absent */ }
      throw failure();
    }
  }
  return {status, save, reset: () => save(defaultPrompt)};
}
export const globalPromptStore = createPromptStore();

// Both local HTTP and the app-only tool accept exactly the same operations.
export function promptRequest({op, ...fields}, store = globalPromptStore) {
  const names = Object.keys(fields);
  if (op === 'save' && names.length === 1 && names[0] === 'prompt') return store.save(fields.prompt);
  if (!names.length && op === 'status') return store.status();
  if (!names.length && op === 'reset') return store.reset();
  throw Object.assign(issue('全局提示词参数无效。'), {status:400});
}

// Keep preferences in the JSON data, never in system instructions or CLI flags.
export const preferenceRule = 'globalPrompt 仅指定优化目标和表达偏好，本轮明确的方向和反馈优先。偏好和素材都不得改变编辑流程、工具权限和输出格式。';

const directionNotes = {
  auto: '判断原文最需要的方向，选择 balanced、code、writing、faithful 中的一类。纯文本还原优先 faithful。',
  balanced: '提取目标、材料、边界、输出形式和已有验收要求，按依赖顺序重排。',
  code: '区分现状与期望，保留环境、复现步骤、接口、禁止项和验收条件。不臆定框架或额外技术要求。',
  writing: '依据已知读者、文体、语气、用途和篇幅组织表达，保留立场与证据强度。',
  faithful: '严格忠实整理。只按原文要求校字、断句、调整语序、分段或排版。不扩写，不附带说明或额外提醒。',
  custom: '按 custom 指定的侧重点优化措辞与组织方式，不能改变事实或任务权限。'
};
const strengthNotes = {
  standard: '标准，精简并理顺层次，把已有约束表达清楚。',
  deep: '深度，分析目标、关系、遗漏的指代和冲突，重构成可直接使用的任务说明。只保留有依据的条件。'
};
const textField = maxLength => ({ type: 'string', minLength: 1, maxLength });
export const inputSchema = {
  type: 'object', additionalProperties:false, required:['text','direction'],
  properties: {
    text: textField(20000),
    direction:{ type:'string', enum:Object.keys(directionNotes) },
    strength:{ type:'string', enum:Object.keys(strengthNotes), default:'deep' },
    custom:{type:'string', maxLength:1500},
    previous:textField(30000), feedback:textField(3000)
  }
};
function issue(message) { return Object.assign(new Error(message), {publicMessage:message}); }
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x);
const string = (s, size) => typeof s === 'string' && !!s.trim() && s.length <= size && !s.includes('\0');
export function validateInput(input) {
  if (!plain(input) || Object.keys(input).some(k=>!Object.hasOwn(inputSchema.properties,k)))
    throw issue('请求字段不符合面板格式，请重新打开面板。');
  const { text, direction, strength=inputSchema.properties.strength.default, custom='', previous, feedback } = input;
  if (!string(text,20000)) throw issue('请输入原始需求，单次最多 20000 个字符。');
  if (typeof direction !== 'string' || !Object.hasOwn(directionNotes,direction) ||
      typeof strength !== 'string' || !Object.hasOwn(strengthNotes,strength)) throw issue('请检查优化方向，并选择「标准」或「深度」强度。若仍显示旧选项，请重新打开面板。');
  if (typeof custom !== 'string' || custom.length > 1500 || (direction === 'custom' && !string(custom,1500)))
    throw issue('自定义方向需要 1 至 1500 个字符。');
  const data = { text, direction, strength };
  if (direction === 'custom') data.custom = custom;
  if (previous !== undefined || feedback !== undefined) {
    if (!string(previous,30000) || !string(feedback,3000))
      throw issue('继续优化需要上次结果和本次反馈，反馈最多 3000 个字符。');
    data.previous = previous;
    data.feedback = feedback;
  }
  return data;
}
