// No dependency on the API configuration. The only update source is the
// official public repository. Downloaded code is never imported by this module.
import * as fs from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { updateFetch, releaseStorage } from './transport.mjs';

export const currentVersion = '2.7.2';
const releases = 'https://api.github.com/repos/ICANSEEFOREVER66/codex-prompt-lens/releases';
const storage = new Set(releaseStorage);
const maxBytes = 2 * 1024 * 1024;
const maxAge = 6 * 3600000;
const retry = 30 * 60000;
const panel = ['mcp/server.mjs', 'panel/index.html', 'mcp/optimizer.mjs', 'mcp/output-schema.json',
  'mcp/web.mjs', 'mcp/launch.mjs', 'mcp/direct.mjs', 'mcp/settings.mjs', 'mcp/api-cli.mjs',
  'mcp/transport.mjs', 'mcp/draft.mjs', 'mcp/updates.mjs'];
// preferences.json is user-specific and is never included in an update.
const skill = ['SKILL.md', 'agents/openai.yaml', 'assets/lens.svg', 'references/directions.md', 'scripts/submit.cjs'];
const prefix = 'skills/prompt-lens/';
export const updateFiles = Object.freeze([...panel, ...skill.map(name => prefix + name)]);
const sha = data => createHash('sha256').update(data).digest('hex');
const assetName = version => 'prompt-lens-update-v' + version + '.json';
const semver = /^(?:0|[1-9]\d{0,6})(?:\.(?:0|[1-9]\d{0,6})){2}$/;
const valid = value => typeof value === 'string' && semver.test(value);
const moduleVersion = data => /^export const currentVersion = '([^']+)';\r?$/m.exec(data)?.[1];
const badInstall = '安装记录不完整或托管文件有变动，已停止。请检查安装目录。';
const badPackage = '更新包校验失败，未安装。请稍后重试或使用完整安装包。';
const offline = '暂时无法连接更新服务，请稍后重试。';
const failures = new Map([
  ['network', offline],
  ['dns', '无法解析 GitHub 域名。请检查网络和系统代理，再点「检查更新」。'],
  ['timeout', '连接 GitHub 超时。请检查网络和系统代理后重试。'],
  ['route', '无法连接 GitHub。请检查网络和系统代理是否可用。'],
  ['proxy', '无法读取系统代理。请检查 Windows 的 HTTP 或 HTTPS 代理设置。'],
  ['node', '当前 Node.js 无法使用系统代理。请升级到 Node.js 24.5 或更高版本后重启面板。'],
  ['limit', 'GitHub 暂时限制了请求次数，请稍后再检查更新。'],
  ['cert', '无法验证 GitHub 的安全连接。请检查系统时间和代理设置。']
]);
function reason(error) {
  const code = error?.cause?.code || error?.code;
  if (code === 'LENS_PROXY_CONFIG') return 'proxy';
  if (code === 'LENS_PROXY_NODE') return 'node';
  if (code === 'LENS_UPDATE_LIMIT') return 'limit';
  if (['ENOTFOUND','EAI_AGAIN'].includes(code)) return 'dns';
  if (['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT'].includes(code) ||
      ['TimeoutError','AbortError'].includes(error?.name)) return 'timeout';
  if (['ECONNREFUSED','ECONNRESET','ENETUNREACH','EHOSTUNREACH'].includes(code)) return 'route';
  if (/CERT|TLS|SELF_SIGNED/.test(code || '')) return 'cert';
  return 'network';
}
const manual = '请使用最新完整安装包更新。';
const problem = publicMessage => Object.assign(new Error(publicMessage), { publicMessage });
function ensure(value, message = badInstall) { if (!value) throw problem(message); }
function compare(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

async function download(fetcher, url, signal, limit, binary = false) {
  const headers = { 'User-Agent': 'Prompt-Lens-Updater', Accept: binary ? 'application/octet-stream' : 'application/vnd.github+json' };
  const request = target => fetcher(target, { method:'GET', headers, signal, redirect: 'manual', credentials: 'omit' });
  let response = await request(url);
  if (binary && [301,302,303,307,308].includes(response.status)) {
    await response.body?.cancel();
    const target = new URL(response.headers.get('location'));
    ensure(storage.has(target.origin) && !target.username && !target.password, badPackage);
    response = await request(target.href);
  }
  if (response.status === 429 || (response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' || response.headers.has('retry-after')))) {
    await response.body?.cancel();
    throw Object.assign(Error(), { code:'LENS_UPDATE_LIMIT' });
  }
  if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw problem(binary ? badPackage : offline);
  }
  let size = 0;
  const parts = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    ensure(size <= limit, binary ? badPackage : offline);
    parts.push(chunk);
  }
  return Buffer.concat(parts, size);
}

async function latestRelease(fetcher, signal) {
  const raw = await download(fetcher, releases + '/latest', signal, 512 * 1024);
  const info = JSON.parse(raw.toString('utf8'));
  const latest = typeof info.tag_name === 'string' && info.tag_name.startsWith('v') && info.tag_name.slice(1);
  ensure(valid(latest) && info.draft === false && info.prerelease === false && Array.isArray(info.assets), offline);
  const matches = info.assets.filter(item => item?.name === assetName(latest));
  const item = matches[0];
  const ready = matches.length === 1 && item.state === 'uploaded' && Number.isSafeInteger(item.id) && item.id > 0 &&
    Number.isSafeInteger(item.size) && item.size > 0 && item.size <= maxBytes && /^sha256:[a-f0-9]{64}$/.test(item.digest);
  return { latest, ready, item };
}

// Used at package time as well as before installation. The bundle is a canonical
// UTF-8 document. Only this local allowlist can supply a destination path.
export function verifyBundle(raw, version) {
  try {
    const text = new TextDecoder('utf-8', { fatal:true }).decode(raw);
    const doc = JSON.parse(text);
    ensure(raw.length <= maxBytes && valid(version) && doc.format === 1 && doc.version === version &&
      doc.product === 'codex-prompt-lens' && JSON.stringify(doc) === text &&
      Array.isArray(doc.files) && doc.files.length === updateFiles.length, badPackage);
    const files = new Map();
    for (const entry of doc.files) {
      ensure(updateFiles.includes(entry.name) && !files.has(entry.name) && typeof entry.content === 'string' &&
        entry.content.trim() && entry.sha256 === sha(entry.content), badPackage);
      files.set(entry.name, entry.content);
    }
    ensure(moduleVersion(files.get('mcp/updates.mjs')) === version &&
      /\bversion:\s*['"]([^'"]+)['"]/.exec(files.get('mcp/server.mjs'))?.[1] === version &&
      /ui:\/\/prompt-lens\/panel-v\d+\.html/.test(files.get('mcp/server.mjs')) &&
      /\ballow_implicit_invocation: false\b/.test(files.get(prefix + 'agents/openai.yaml')), badPackage);
    return files;
  } catch { throw problem(badPackage); }
}

const stat = name => fs.lstatSync(name, { throwIfNoEntry:false });
function safeDir(dir) {
  const item = stat(dir);
  ensure(!item || item.isDirectory());
}
function read(file) {
  safeDir(dirname(file));
  const item = stat(file);
  if (!item) return null;
  ensure(item.isFile() && item.nlink === 1 && item.size <= maxBytes);
  return fs.readFileSync(file);
}
function managed(root, names, manifest) {
  ensure(manifest && Object.keys(manifest).length === names.length);
  return Object.fromEntries(names.map(name => {
    const bytes = read(join(root, name));
    ensure(bytes && sha(bytes) === manifest[name]);
    return [name, bytes];
  }));
}
function replace(file, bytes, rename = fs.renameSync) {
  safeDir(dirname(file));
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, bytes, { mode: (stat(file)?.mode ?? 0o600) & 0o777, flag:'wx' });
  try { rename(tmp, file); }
  finally { if (stat(tmp)) fs.unlinkSync(tmp); }
}

// Save original files before the first replacement. External edits are not
// silently overwritten, including while rolling back a failed transaction.
function commit(base, changes, rename) {
  const backups = join(base, 'backups');
  safeDir(backups);
  const backup = join(backups, 'update-' + randomUUID());
  const applied = [];
  try {
    for (const change of changes) {
      const dest = join(backup, change.rel);
      fs.mkdirSync(dirname(dest), { recursive:true, mode:0o700 });
      fs.writeFileSync(dest, change.before, { flag:'wx', mode:0o600 });
    }
    for (const change of changes) {
      ensure(change.before.equals(read(change.file)));
      replace(change.file, change.after, rename);
      applied.push(change);
    }
  } catch {
    let rolledBack = true;
    for (const change of applied.reverse()) {
      try {
        ensure(change.after.equals(read(change.file)));
        replace(change.file, change.before);
      } catch { rolledBack = false; }
    }
    throw problem(rolledBack ? '更新未完成，已保留旧版。请关闭占用文件的程序后重试。' :
      '更新回滚未完成，请从 prompt-lens/backups 中的 update 备份恢复。');
  }
}

export function createUpdates({
  home = homedir(), codex = resolve(process.env.CODEX_HOME || join(home, '.codex')),
  fetcher = updateFetch, now = Date.now, rename = fs.renameSync
} = {}) {
  const base = join(codex, 'prompt-lens');
  const dir = join(base, 'ui'), root = join(home, '.agents', 'skills', 'prompt-lens');
  const panelRecord = join(dir, 'panel.json'), skillRecord = join(base, 'install.json');
  const cache = join(base, 'update-cache.json'), lock = join(base, '.update-lock');
  let memo, pending, busy = false;
  const optOut = join(base,'auto-check.disabled');
  function automatic(value) {
    [codex,base].forEach(safeDir);
    const existing = read(optOut);
    const marker = 'prompt-lens:no-auto-update-check\n';
    if (existing && existing.toString('utf8') !== marker) throw problem(badInstall);
    if (value === true && existing) fs.unlinkSync(optOut);
    if (value === false && !existing) {
      fs.mkdirSync(base,{recursive:true,mode:0o700});
      fs.writeFileSync(optOut,marker,{flag:'wx',mode:0o600});
    }
    return value ?? !existing;
  }
  function installedPanel() {
    try {
      [codex, base, dir].forEach(safeDir);
      const before = read(panelRecord);
      if (!before) return null;
      const originals = managed(dir, panel, JSON.parse(before));
      const version = moduleVersion(originals['mcp/updates.mjs']);
      ensure(valid(version));
      return { dir, version, before, originals };
    } catch { throw problem(badInstall); }
  }
  function local() {
    try {
      const ui = installedPanel();
      const before = read(skillRecord);
      let state, originals;
      if (before) {
        [join(home, '.agents'), dirname(root), root].forEach(safeDir);
        state = JSON.parse(before);
        ensure(state.version === 1 && state.root === root && ['active','passive'].includes(state.settings?.mode));
        originals = managed(root, [...skill,'preferences.json'], state.hashes);
        ensure(state.skillVersion === undefined || valid(state.skillVersion));
      }
      const versions = [ui?.version, state?.skillVersion].filter(Boolean).sort(compare);
      return { ui, state, before, originals, current:versions[0] ?? currentVersion,
        highest:versions.at(-1) ?? currentVersion, managed:!!(ui || state) };
    } catch { throw problem(badInstall); }
  }
  function apply(files, version) {
    try { fs.writeFileSync(lock, '', { flag:'wx', mode:0o600 }); }
    catch { throw problem('无法取得更新锁。请检查是否正在更新或目录不可写。'); }
    try {
      const { ui, state, before, originals, current, highest, managed } = local();
      ensure(managed && compare(version,current) > 0 && compare(version,highest) >= 0, '本机版本已变化，请重新检查。');
      const changes = [];
      function queue(file, rel, before, content) {
        const after = Buffer.from(content);
        if (!after.equals(before)) changes.push({ file, rel, before, after });
        return sha(after);
      }
      if (ui) {
        const hashes = {};
        for (const name of panel) {
          hashes[name] = queue(join(dir,name), 'ui/' + name, ui.originals[name], files.get(name));
        }
        queue(panelRecord, 'ui/panel.json', ui.before, JSON.stringify(hashes));
      }
      if (state) {
        for (const name of skill) {
          let data = files.get(prefix + name);
          if (name === 'agents/openai.yaml' && state.settings.mode === 'active')
            data = data.replace('allow_implicit_invocation: false', 'allow_implicit_invocation: true');
          state.hashes[name] = queue(join(root,name), prefix + name, originals[name], data);
        }
        state.skillVersion = version;
        queue(skillRecord, 'install.json', before, JSON.stringify(state,null,2) + '\n');
      }
      commit(base, changes, rename);
    } finally { fs.unlinkSync(lock); }
  }
  function cached(persist) {
    if (!memo && persist) {
      try { memo = JSON.parse(read(cache)); } catch { /* cache miss */ }
    }
    const age = now() - memo?.checkedAt;
    return Number.isSafeInteger(memo?.checkedAt) && age >= 0 &&
      (memo.error === true ? memo.version === currentVersion && age < retry : age < maxAge && valid(memo.latest) && typeof memo.ready === 'boolean');
  }
  function remember(value, persist) {
    memo = value;
    if (persist) {
      try { read(cache); replace(cache, JSON.stringify(memo)); }
      catch { /* Cache writes must not block updates. */ }
    }
  }
  function summary(location, latest, ready, checkedAt, installed = false) {
    const {current,highest,managed} = location;
    const available = compare(latest,current) > 0;
    const canInstall = available && ready && managed && compare(latest,highest) >= 0;
    const message = installed ? '已更新至 v' + latest + '。请重启 Codex 或重新启动智能面板。' :
      !available ? '当前已是最新版本。' : canInstall ? '发现新版 v' + latest :
      !managed ? '请先安装 Prompt Lens 再使用一键更新。' : manual;
    return { current,latest,available,canInstall,installed,checkedAt,message };
  }
  async function check({force = false, signal} = {}) {
    const location = local();
    if (!force && cached(location.managed)) {
      if (memo.error) throw problem(failures.get(memo.reason) || offline);
      return summary(location,memo.latest,memo.ready,memo.checkedAt);
    }
    if (pending) return pending;
    pending = (async () => {
      try {
        const { latest,ready } = await latestRelease(fetcher, timeout(signal, 10000));
        const checkedAt = now();
        remember({latest,ready,checkedAt}, location.managed);
        return summary(location,latest,ready,checkedAt);
      } catch (error) {
        const kind = reason(error);
        if (!signal?.aborted) remember({error:true,version:currentVersion,reason:kind,checkedAt:now()},location.managed);
        throw problem(failures.get(kind));
      }
    })();
    try { return await pending; } finally { pending = undefined; }
  }
  async function install({version, signal} = {}) {
    ensure(valid(version), '请先检查可用版本。');
    ensure(!busy, '正在更新，请稍候。');
    busy = true;
    try {
      const location = local();
      ensure(location.managed && compare(version,location.current) > 0 && compare(version,location.highest) >= 0, '请检查已安装版本。');
      const deadline = timeout(signal, 25000);
      const { latest,ready,item } = await latestRelease(fetcher, deadline);
      ensure(version === latest && ready, '发行版本已变化或没有可校验的更新包，请重新检查。');
      const bytes = await download(fetcher, releases + '/assets/' + item.id, deadline, item.size, true);
      ensure(bytes.length === item.size && 'sha256:' + sha(bytes) === item.digest, badPackage);
      const files = verifyBundle(bytes,latest);
      deadline.throwIfAborted();
      apply(files,latest);
      const checkedAt = now();
      remember({latest,ready,checkedAt},true);
      return summary({ ...location,current:latest },latest,true,checkedAt,true);
    } catch (error) { throw problem(error.publicMessage || failures.get(reason(error))); }
    finally { busy = false; }
  }
  return { check, install, automatic, installedPanel: () => {
    const info = installedPanel();
    return info && { dir:info.dir, version:info.version };
  }};
}

function timeout(signal, ms) {
  const deadline = AbortSignal.timeout(ms);
  if (!signal) return deadline;
  if (AbortSignal.any) return AbortSignal.any([signal,deadline]);
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener('abort',abort,{once:true});
  deadline.addEventListener('abort',abort,{once:true});
  return controller.signal;
}

export const updates = createUpdates();
export const installedPanel = updates.installedPanel;


export async function updateRequest(args, signal, service = updates) {
  const {op,...fields} = args;
  const count = Object.keys(fields).length;
  const info = () => ({ current: currentVersion, auto: service.automatic() });
  if (!count && op === 'status') return info();
  if (count === 1 && op === 'auto' && typeof fields.enabled === 'boolean') {
    service.automatic(fields.enabled);
    return info();
  }
  if (!count && (op === 'check' || op === 'poll')) {
    if (op === 'poll' && !service.automatic()) return info();
    return { ...await service.check({force:op === 'check',signal}), auto:service.automatic() };
  }
  if (op === 'install' && count === 1 && valid(fields.version))
    return { ...await service.install({version:fields.version,signal}), auto:service.automatic() };
  throw Object.assign(problem('更新参数无效。'),{status:400});
}
