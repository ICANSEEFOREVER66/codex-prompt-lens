#!/usr/bin/env node
import { parseArgs, isDeepStrictEqual as same } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as fs from 'node:fs';

const repository = dirname(fileURLToPath(import.meta.url));
const source = join(repository, 'skills', 'prompt-lens');
const files = ['SKILL.md', 'preferences.json', 'agents/openai.yaml', 'assets/lens.svg',
  'references/directions.md', 'scripts/submit.cjs'];
const agentNames = ['AGENTS.override.md', 'AGENTS.md'];
const directions = ['balanced', 'code', 'writing', 'faithful', 'custom'];
const begin = '<!-- prompt-lens:begin';
const end = '<!-- prompt-lens:end -->';
const json = value => JSON.stringify(value, null, 2) + '\n';
const sha = content => createHash('sha256').update(content).digest('hex');
const fail = message => { throw new Error(message); };
const data = file => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
function safeDir(dir) {
  const info = stat(dir);
  if (info && !info.isDirectory()) fail('目录为链接或文件，已停止：' + dir);
}
function read(file) {
  const info = stat(file);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1) fail('不能覆盖链接、目录或特殊文件：' + file);
  return fs.readFileSync(file);
}
function decode(buffer) {
  return new TextDecoder('utf-8', { ignoreBOM: true, fatal: true }).decode(buffer ?? new Uint8Array());
}
function object(buffer, file) {
  try {
    const obj = JSON.parse(decode(buffer).replace(/^\uFEFF/, ''));
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch { /* do not print user config */ }
  fail('需要有效的 UTF-8 JSON 对象，已停止：' + file);
}

// Preflight every file before writing. Replace one file at a time and undo a
// partially completed run if another process changed the files or a write fails.
function write(file, content) {
  if (content === null) return fs.unlinkSync(file);
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = join(dirname(file), '.prompt-lens-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(tmp, content, { flag: 'wx', mode: (stat(file)?.mode ?? 0o600) & 0o777 });
    fs.renameSync(tmp, file);
  } finally {
    if (stat(tmp)) fs.unlinkSync(tmp);
  }
}
function commit(changes, backup) {
  const applied = [];
  try {
    for (const change of changes) {
      const { file, before, after, shared } = change;
      if (!same(read(file), before)) fail('文件在安装期间变更：' + file);
      if (shared && before !== null) {
        const dest = join(backup, basename(file));
        write(dest, before);
        console.log('已备份', dest);
      }
      write(file, after);
      applied.push(change);
    }
  } catch (err) {
    for (const { file, before, after } of applied.reverse()) {
      try {
        if (same(read(file), after)) write(file, before);
        else console.error('文件已被外部修改，保留现状：', file);
      } catch { console.error('回滚失败，请检查：', file); }
    }
    throw err;
  }
}

function help() {
  console.log(`Prompt Lens 2.5.0  ·  Node.js 18.18+
  node setup.mjs install [--mode active|passive] [--hook]
  node setup.mjs active [--hook | --no-hook]
  node setup.mjs passive
  node setup.mjs set --direction balanced|code|writing|faithful|custom [--custom "优化偏好"]
  node setup.mjs status
  node setup.mjs uninstall
  --dry-run  只显示计划    --home  模拟用户主目录，忽略 CODEX_HOME
初次安装默认被动。主动模式写入全局 AGENTS，--hook 另需在 Codex 中审阅信任。`);
}

function main() {
  const str = { type: 'string' }, bool = { type: 'boolean' };
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: {
    help: bool, mode: str, home: str, direction: str, custom: str, 'dry-run': bool, hook: bool, 'no-hook': bool
  } });
  const [op] = positionals;
  if (!op || v.help) return help();
  if (positionals.length !== 1 || !['install','active','passive','set','status','uninstall'].includes(op)) fail('未知命令，请用 --help 查看用法。');
  if (v.home !== undefined && !v.home.trim()) fail('--home 不能为空。');
  if (v.mode && op !== 'install' || v.hook && v['no-hook']) fail('选项冲突，--mode 仅用于 install。');
  if (['status','uninstall'].includes(op) && Object.keys(v).some(k => !['home','dry-run'].includes(k))) fail('该操作不接受配置选项。');
  const home = resolve(v.home || homedir());
  const codex = resolve((!v.home && process.env.CODEX_HOME) || join(home, '.codex'));
  const root = join(home, '.agents', 'skills', 'prompt-lens');
  const meta = join(codex, 'prompt-lens');
  const stateFile = join(meta, 'install.json');
  const hookFile = join(codex, 'hooks.json');
  for (const dir of [codex, meta, join(meta, 'backups'), join(home,'.agents'), dirname(root), root,
      ...files.map(f => dirname(join(root, f)))]) safeDir(dir);
  const manifest = read(stateFile);
  const old = manifest && object(manifest, stateFile);
  if (old && (old.version !== 1 || old.root !== root || !old.hashes ||
      (old.agent && !agentNames.includes(old.agent.name)))) fail('安装记录不匹配，请检查 ' + stateFile);
  if (!old && ['status','uninstall'].includes(op)) {
    console.log(stat(root) ? '发现同名非托管技能，未作更改。' : 'Prompt Lens 尚未安装。');
    return;
  }
  if (!old && op === 'set') fail('请先安装。');
  if (!old && stat(root) && fs.readdirSync(root).length) fail('已存在同名目录，拒绝覆盖：' + root);
  const existing = new Map(files.map(rel => [rel, read(join(root, rel))]));
  const dirty = old ? files.filter(f => !existing.get(f) || old.hashes[f] !== sha(existing.get(f))) : [];
  const remove = op === 'uninstall';
  const mode = ['active','passive'].includes(op) ? op : v.mode ?? old?.settings.mode ?? 'passive';
  const active = mode === 'active' && !remove;
  const useHook = active && (v.hook || (!v['no-hook'] && !!old?.hook));
  if (!['active','passive'].includes(mode)) fail('模式只能为 active 或 passive。');
  if (v.hook && !active) fail('仅主动模式可启用 hook。');
  const direction = v.direction ?? (v.custom !== undefined ? 'custom' : old?.settings.direction ?? 'balanced');
  const custom = (v.custom ?? old?.settings.custom ?? '').trim();
  if (!directions.includes(direction) || (direction === 'custom' && !custom) || custom.length > 1500 ||
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(custom)) fail('无效的方向。自定义方向需要 1 至 1500 个字符。');
  if (v.custom !== undefined && direction !== 'custom') fail('请将 --custom 与 custom 方向配合使用。');
  const bundled = '2.7.2';
  const newer = typeof old?.skillVersion === 'string' && /^\d+\.\d+\.\d+$/.test(old.skillVersion)
    && old.skillVersion.localeCompare(bundled,'en',{numeric:true}) > 0;
  const state = { version: 1, skillVersion: newer ? old.skillVersion : bundled, root, settings: { mode, direction, custom }, hashes: {} };
  const changes = [];
  function queue(file, before, value, shared = false) {
    const after = value === null ? null : Buffer.from(value);
    if (!same(after, before)) changes.push({ file, before, after, shared });
  }
  if (dirty.length) fail('检测到缺失或手工修改的托管文件，未覆盖：' + dirty.join(', '));
  for (const [rel, before] of existing) {
    let content = null;
    if (!remove) {
      content = newer ? before.toString('utf8') : data(join(source, rel));
      if (rel === 'preferences.json') content = json(state.settings);
      if (rel === 'agents/openai.yaml') content = content.replace(/allow_implicit_invocation: (?:true|false)/, 'allow_implicit_invocation: ' + active);
      state.hashes[rel] = sha(content);
    }
    queue(join(root, rel), before, content);
  }

  if (active || old?.agent) {
    const documents = agentNames.map(name => {
      const file = join(codex, name);
      const before = read(file);
      let text = decode(before);
      if (old?.agent?.name === name) {
        const marker = old.agent.block;
        if (!marker?.includes(begin) || !marker.endsWith(end + old.agent.eol) || !text.includes(marker))
          fail('托管规则有变更，请对照备份检查 ' + file);
        const at = text.indexOf(marker);
        const prefix = text.slice(0, at), suffix = text.slice(at + marker.length);
        const separator = prefix && suffix && !/[\r\n]$/.test(prefix) && !/^[\r\n]/.test(suffix) ? old.agent.eol : '';
        text = prefix + separator + suffix;
      }
      if (text.includes(begin) || text.includes(end)) fail('已有未托管或重复的规则：' + file);
      return { name, file, before, text };
    });
    const chosen = documents[0].text.trim() ? documents[0] : documents[1];
    for (const doc of documents) {
      const { file, before, name, text } = doc;
      const created = before === null || (old?.agent?.name === name && old.agent.created);
      if (doc === chosen && active) {
        const eol = text.includes('\r\n') ? '\r\n' : '\n';
        const template = data(join(repository,'scripts/global.md')).trim().replace(/\r?\n/g, eol);
        const block = (text ? eol + eol : '') + template + eol;
        if (Buffer.byteLength(text + block) > 32768) console.warn('全局文件较长，请检查 Codex 指令读取限制。');
        state.agent = { name, block, eol, created };
        queue(file, before, text + block, true);
      } else if (old?.agent?.name === name) queue(file, before, created && !text ? null : text, true);
    }
  }

  if (useHook || old?.hook) {
    const original = read(hookFile);
    const doc = original ? object(original, hookFile) : {};
    const skeleton = old?.hook?.skeleton ?? { file: !original, hooks: !Object.hasOwn(doc, 'hooks'),
      event: !Object.hasOwn(doc.hooks ?? {}, 'UserPromptSubmit') };
    if (!Object.hasOwn(doc, 'hooks')) doc.hooks = {};
    if (doc.hooks === null || typeof doc.hooks !== 'object' || Array.isArray(doc.hooks)) fail('hooks.json 中 hooks 必须是对象。');
    if (!Object.hasOwn(doc.hooks,'UserPromptSubmit')) doc.hooks.UserPromptSubmit = [];
    const groups = doc.hooks.UserPromptSubmit;
    if (!Array.isArray(groups)) fail('UserPromptSubmit 必须是数组。');
    let index = groups.length;
    if (old?.hook) {
      index = groups.findIndex(g => same(g, old.hook.group));
      if (index === -1) fail('托管 hook 已被手动修改，未覆盖。');
      groups.splice(index, 1);
    }
    if (useHook) {
      const windows = process.platform === 'win32';
      const quote = s => "'" + s.replaceAll("'", windows ? "''" : "'\\''") + "'";
      const command = (windows ? '& ' : '') + quote(process.execPath) + ' ' + quote(join(root,'scripts','submit.cjs'));
      const group = { hooks: [{ type: 'command', command, timeout: 5 }] };
      if (groups.some(g => g?.hooks?.some?.(h => h?.command === command))) fail('已存在相同 hook，未重复添加。');
      groups.splice(index, 0, group);
      state.hook = { group, skeleton };
    }
    if (skeleton.event && !groups.length) delete doc.hooks.UserPromptSubmit;
    if (skeleton.hooks && !Object.keys(doc.hooks).length) delete doc.hooks;
    queue(hookFile, original, skeleton.file && !Object.keys(doc).length ? null : json(doc), true);
  }
  queue(stateFile, manifest, remove ? null : json(state));
  if (op === 'status') {
    console.log('安装位置', root, '\n模式', mode, '\n方向', direction, '\n全局指令', state.agent?.name ?? '未写入',
      '\n提交钩子', useHook ? '已配置，信任状态请在 Codex 中检查' : '未启用');
    if (changes.length) {
      console.warn('安装副本与当前发行版或配置存在差异。');
      process.exitCode = 1;
    } else console.log('安装校验通过。');
    return;
  }
  if (v['dry-run']) {
    for (const item of changes) console.log(item.after === null ? '移除' : '写入', item.file);
    console.log('演练完成，未写入任何文件。');
    return;
  }
  commit(changes, join(meta, 'backups', Date.now() + '-' + randomUUID()));
  if (remove) {
    for (const dir of ['agents','assets','references','scripts','']) {
      const folder = join(root,dir);
      if (stat(folder) && !fs.readdirSync(folder).length) fs.rmdirSync(folder);
    }
  }
  console.log(remove ? '已卸载，保留备份。' : '已安装 Prompt Lens · ' + mode + ' · ' + direction + '\n' + root);
  if (useHook) console.log('在 Codex 的 Hooks 设置或 /hooks 中审阅并信任本项后，提交钩子才会运行。');
  console.log('请在新会话中使用。若列表未刷新，请重启 Codex。');
}
try { main(); }
catch (error) { console.error(error.message); process.exitCode = 1; }
