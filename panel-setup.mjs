#!/usr/bin/env node
// Register a stable, self-contained copy, leaving other Codex settings to its CLI.
import { homedir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import * as fs from 'node:fs';

const name = 'prompt-lens';
const home = resolve(process.env.CODEX_HOME || join(homedir(), '.codex'));
const base = join(home, name);
const dir = join(base, 'ui');
const src = dirname(fileURLToPath(import.meta.url));
const legacy = ['mcp/server.mjs', 'panel/index.html'];
const codexOnly = [...legacy, 'mcp/optimizer.mjs', 'mcp/output-schema.json', 'mcp/web.mjs', 'mcp/launch.mjs'];
const v220 = [...codexOnly, 'mcp/direct.mjs', 'mcp/settings.mjs', 'mcp/api-cli.mjs'];
const v221 = [...v220, 'mcp/transport.mjs']; // Shared by 2.2.1 and 2.2.2.
const v250 = [...v221, 'mcp/draft.mjs'];
const files = [...v250, 'mcp/updates.mjs'];
const panelUri = 'ui://prompt-lens/panel-v14.html';
const currentVersion = '2.7.1';
const panelVersions = [
  [panelUri, currentVersion],
  ['ui://prompt-lens/panel-v11.html', '2.5.0'],
  ['ui://prompt-lens/panel-v10.html', '2.4.2'],
  ['ui://prompt-lens/panel-v9.html', '2.4.1'],
  ['ui://prompt-lens/panel-v8.html', '2.4.0'],
  ['ui://prompt-lens/panel-v7.html', '2.3.1'],
  ['ui://prompt-lens/panel-v6.html', '2.3.0']
];
const server = join(dir, files[0]);
const manifest = join(dir, 'panel.json');
const cli = process.platform === 'win32' ? 'codex.exe' : 'codex';
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function fail(message) { throw new Error(message); }
// Keep the user's opt-in outside the versioned panel, alongside other preferences.
const sidebar = join(base, 'sidebar.enabled');
const marker = 'prompt-lens:global-v1\n';
function sidebarEnabled() {
  const info = stat(sidebar);
  if (!info) return false;
  if (!info.isFile() || info.nlink !== 1 || info.size !== marker.length || fs.readFileSync(sidebar,'utf8') !== marker)
    fail('侧栏设置文件不是 Prompt Lens 创建的，已保留原文件。');
  return true;
}
function installedPanel() {
  const info = stat(manifest);
  if (!info) return null;
  if (!info.isFile() || info.nlink !== 1) fail('面板安装记录异常。');
  const raw = fs.readFileSync(manifest, 'utf8');
  let hashes;
  try { hashes = JSON.parse(raw); }
  catch { fail('面板安装记录不是有效 JSON。'); }
  if (!hashes || typeof hashes !== 'object' || Array.isArray(hashes)) fail('面板安装记录格式错误。');
  // Only trusted release lists supply paths. A partial or mixed manifest is never an upgrade.
  const keys = Object.keys(hashes);
  const managed = [legacy, codexOnly, v220, v221, v250, files].find(list => list.length === keys.length &&
    list.every(rel => Object.hasOwn(hashes, rel) && typeof hashes[rel] === 'string' &&
      /^[0-9a-f]{64}$/.test(hashes[rel])));
  // Release paths and digests contain no spaces or escapes. Detect duplicate keys too.
  if (!managed || JSON.stringify(hashes) !== raw.replace(/[ \t\n\r]/g, '')) {
    fail('面板安装记录的文件清单或散列异常，已停止。');
  }
  for (const rel of managed) {
    const file = join(dir, rel);
    const item = stat(file);
    if (!item?.isFile() || item.nlink !== 1 || sha(fs.readFileSync(file)) !== hashes[rel])
      fail('安装副本缺失或被手工更改，已停止：' + file);
  }
  const source = fs.readFileSync(server, 'utf8');
  // An older server cannot claim ownership of a pre-existing draft helper.
  if (managed === files) {
    const meta = fs.readFileSync(join(dir,'mcp/updates.mjs'),'utf8');
    const version = /^export const currentVersion = '(\d+\.\d+\.\d+)';\r?$/m.exec(meta)?.[1];
    if (!version || !source.includes("version: '" + version + "'") ||
        !(version === currentVersion ? source.includes(panelUri) : /ui:\/\/prompt-lens\/panel-v\d+\.html/.test(source))) {
      fail('更新模块与面板服务的版本不匹配。');
    }
    return {files,hashes,version};
  }
  const matches = panelVersions.filter(([uri]) => source.includes(uri));
  if (matches.length > 1 || (managed === files) !== (matches[0]?.[0] === panelUri) ||
      (managed === v250) !== (matches.length === 1 && matches[0][0] !== panelUri)) {
    fail('面板版本与安装记录不匹配，已停止。');
  }
  const version = matches.length ? matches[0][1] :
    managed === v221 ? (source.includes('ui://prompt-lens/panel-v5.html') ? '2.2.2' : '2.2.1') :
    managed === v220 ? '2.2.0' : managed === legacy ? '1.1' :
    source.includes('ui://prompt-lens/panel-v3.html') ? '2.1' : '2.0';
  return { files: managed, hashes, version };
}
function run(op) {
  const args = ['mcp', op, name];
  if (op === 'add') args.push('--', process.execPath, server);
  if (op === 'get') args.push('--json');
  const r = spawnSync(cli, args, {
    encoding: 'utf8', windowsHide: true, timeout: 30000,
    env: { ...process.env, CODEX_HOME: home }
  });
  if (r.error) fail('无法运行 Codex CLI，请确认 ' + cli + ' 可用。');
  if (op === 'get' && r.status === 1 && r.stderr.includes("No MCP server named 'prompt-lens' found")) return null;
  if (r.status !== 0) fail('codex mcp ' + op + ' 失败，请用 codex mcp get prompt-lens 检查。');
  if (op === 'get') return JSON.parse(r.stdout);
}
function owned(entry) {
  const t = entry?.transport;
  return entry?.name === name && t?.type === 'stdio' && t.args?.length === 1 &&
    t.args[0] === server && resolve(t.command) === resolve(process.execPath);
}
function backup() {
  const file = join(home, 'config.toml');
  if (!stat(file)) return;
  if (!stat(file).isFile()) fail('配置文件为链接或特殊文件，已停止。');
  const target = join(base, 'backups', Date.now() + '-' + randomUUID(), 'config.toml');
  fs.mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  fs.writeFileSync(target, fs.readFileSync(file), { mode: 0o600, flag: 'wx' });
  console.log('已备份', target);
}
function main(op) {
  if (!['install','status','remove','sidebar-on','sidebar-off'].includes(op)) {
    console.log('node panel-setup.mjs install | status | sidebar-on | sidebar-off | remove');
    return;
  }
  for (const path of [home, base, join(base, 'backups'), dir, join(dir, 'mcp'), join(dir, 'panel')]) {
    if (stat(path) && !stat(path).isDirectory()) fail('非普通目录，已停止：' + path);
  }
  if (!stat(home)) {
    if (op !== 'install') return fail('尚未创建 Codex 用户配置目录。');
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  }
  const previous = installedPanel();
  const newer = previous && previous.version.localeCompare(currentVersion,'en',{numeric:true}) > 0;
  if (op === 'install' && newer) return fail('已安装更新版本，保留本机副本。');
  const existing = run('get');
  if (existing && !owned(existing)) fail('存在其他同名服务，拒绝覆盖。请核对 codex mcp get prompt-lens');
  if (!previous && (existing || stat(dir))) fail('现有目录或注册项缺少安装记录，不覆盖。');
  if (op === 'sidebar-on' || op === 'sidebar-off') {
    if (!existing?.enabled || (!newer && previous?.version !== currentVersion))
      fail('请先运行 node panel-setup.mjs install 安装或更新面板。');
    const enabled = sidebarEnabled();
    if (!enabled && op === 'sidebar-on') fs.writeFileSync(sidebar, marker, { flag:'wx', mode:0o600 });
    if (enabled && op === 'sidebar-off') fs.unlinkSync(sidebar);
    console.log(sidebarEnabled() ? '左侧主导航入口已开启。' : '左侧主导航入口已关闭。',
      '右侧会话入口保留。请完全退出并重新打开 Codex 以刷新入口。');
    return;
  }
  if (op === 'status') {
    if (!existing || !existing.enabled) return fail('会话面板未注册或已禁用。');
    console.log('已注册并启用', name, 'v' + previous.version, '\n' + server);
    if (newer || previous.version === currentVersion)
      console.log('右侧会话入口 已开启 · 左侧主导航入口 ' + (sidebarEnabled() ? '已开启' : '已关闭') + '（显示取决于客户端支持）');
    if (!newer && previous.version !== currentVersion) console.log('运行 node panel-setup.mjs install 升级至 v' + currentVersion + '。');
    return;
  }
  if (op === 'remove') {
    if (existing) {
      backup();
      run('remove');
      if (run('get')) fail('注册项仍存在，未删除副本。');
    }
    if (previous) {
      for (const rel of previous.files) fs.unlinkSync(join(dir,rel));
      fs.unlinkSync(manifest);
      for (const path of [join(dir,'mcp'), join(dir,'panel'), dir]) {
        if (!fs.readdirSync(path).length) fs.rmdirSync(path);
      }
    }
    console.log('面板已移除，技能和独立网页不受影响。');
    return;
  }
  if (existing && !existing.enabled) fail('服务已被禁用，保留当前设置。');
  for (const rel of files) {
    if (!previous?.files.includes(rel) && stat(join(dir, rel))) fail('新版本路径中已有非托管文件，不覆盖：' + rel);
  }
  const bytes = files.map(rel => fs.readFileSync(join(src,rel)));
  if (!bytes[0].includes(panelUri)) fail('安装包内的面板服务版本不匹配，已停止。');
  const hashes = Object.fromEntries(files.map((rel,i) => [rel, sha(bytes[i])]));
  if (!previous || files.some(rel => previous.hashes[rel] !== hashes[rel])) {
    const tmp = join(base, 'panel-stage-' + randomUUID());
    fs.mkdirSync(tmp, { recursive: true, mode: 0o700 });
    for (const [i,rel] of files.entries()) {
      const dest = join(tmp,rel);
      fs.mkdirSync(dirname(dest), { recursive: true, mode: 0o700 });
      fs.writeFileSync(dest, bytes[i], { flag: 'wx', mode: 0o600 });
    }
    fs.writeFileSync(join(tmp,'panel.json'), JSON.stringify(hashes), { mode: 0o600 });
    const old = join(base, 'panel-before-' + randomUUID());
    if (previous) fs.renameSync(dir,old);
    try { fs.renameSync(tmp,dir); }
    catch (error) {
      if (previous) fs.renameSync(old,dir);
      throw error;
    }
    if (previous) console.log('面板旧版保留在',old);
  }
  if (!existing) {
    backup();
    run('add');
  }
  const installed = run('get');
  if (!owned(installed) || !installed.enabled) fail('未能验证注册。请检查 Codex 的 MCP 设置。');
  console.log('会话面板已注册。请在新会话中打开 Prompt Lens 面板。若无入口，请重启客户端。\n' + server);
}
try { main(process.argv[2]); }
catch (error) { console.error(error.message); process.exitCode = 1; }
