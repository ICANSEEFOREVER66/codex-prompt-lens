import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync
} from 'node:fs';
import { basename, dirname, join, parse, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('../panel-setup.mjs', import.meta.url));
const project = dirname(installer);
const work = resolve(tmpdir());
const cli = process.platform === 'win32' ? 'codex.exe' : 'codex';
const read = file => readFileSync(file, 'utf8');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const legacy = ['mcp/server.mjs', 'panel/index.html'];
const codexOnly = [...legacy, 'mcp/optimizer.mjs', 'mcp/output-schema.json', 'mcp/web.mjs', 'mcp/launch.mjs'];
const v220 = [...codexOnly, 'mcp/direct.mjs', 'mcp/settings.mjs', 'mcp/api-cli.mjs'];
const v221 = [...v220, 'mcp/transport.mjs'];
const release = [...v221, 'mcp/draft.mjs'];
const previousReleases = {
  '1.1': [legacy, 'v1'], '2.0': [codexOnly, 'v2'], '2.1': [codexOnly, 'v3'],
  '2.2.0': [v220, 'v4'], '2.2.1': [v221, 'v4'], '2.2.2': [v221, 'v5'],
  '2.3.0': [release, 'v6'], '2.3.1': [release, 'v7'], '2.4.0': [release, 'v8'], '2.4.1': [release, 'v9'],
  '2.4.2': [release, 'v10'], '2.5.0': [release, 'v11'],
  '2.6.0': [[...release, 'mcp/updates.mjs'], 'v12'],
  '2.7.0': [[...release, 'mcp/updates.mjs'], 'v13'],
  '2.7.1': [[...release, 'mcp/updates.mjs'], 'v14'],
  '2.7.2': [[...release, 'mcp/updates.mjs'], 'v11'],
  '2.7.3': [[...release, 'mcp/updates.mjs'], 'v11'],
  '2.8.0': [[...release, 'mcp/updates.mjs'], 'v11'],
  '2.8.1': [[...release, 'mcp/updates.mjs'], 'v11']
};
const seed = [
  '# Keep my preferences', 'sandbox_mode = "read-only"', '',
  '[mcp_servers.other]', 'command = "other-tool"', 'args = ["--keep"]', ''
].join('\n');

// Use real CLI subprocesses, with no account, tokens, or user configuration inherited.
function fixture(t, config = seed) {
  mkdirSync(work, { recursive: true });
  const dir = mkdtempSync(join(work, 'prompt-lens-panel-'));
  t.after(() => {
    assert.equal(dirname(dir), work);
    assert.match(basename(dir), /^prompt-lens-panel-.{6}$/);
    rmSync(dir, { recursive: true, force: true });
  });
  const home = join(dir, "临时 user's home");
  const codex = join(home, '.codex');
  const cfg = join(codex, 'config.toml');
  const ui = join(codex, 'prompt-lens', 'ui');
  const backups = join(codex, 'prompt-lens', 'backups');
  const server = join(ui, 'mcp', 'server.mjs');
  mkdirSync(codex, { recursive: true });
  if (config !== null) writeFileSync(cfg, config);
  const env = {
    HOME: home, USERPROFILE: home, CODEX_HOME: codex,
    TEMP: dir, TMP: dir, TMPDIR: dir, APPDATA: home, LOCALAPPDATA: home,
    XDG_CONFIG_HOME: home, XDG_DATA_HOME: home, XDG_CACHE_HOME: home
  };
  if (process.platform === 'win32') {
    env.HOMEDRIVE = parse(home).root.slice(0, -1);
    env.HOMEPATH = home.slice(env.HOMEDRIVE.length);
  }
  for (const key of ['PATH', 'PATHEXT', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'LANG', 'LC_ALL']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  const spawn = (exe, args) => spawnSync(exe, args, {
    cwd: home, env, windowsHide: true, timeout: 100000, encoding: 'utf8'
  });
  const version = spawn(cli, ['--version']);
  if (version.error?.code === 'ENOENT') {
    t.skip('Codex CLI is not available on PATH');
    return;
  }
  assert.ifError(version.error);
  assert.equal(version.status, 0, version.stderr);
  function run(exe, args, expected = 0) {
    const result = spawn(exe, args);
    assert.ifError(result.error);
    assert.equal(result.status, expected, [args.join(' '), result.stdout, result.stderr].join('\n'));
    return result;
  }
  return {
    cfg, ui, backups, server, manifest: join(ui, 'panel.json'),
    register: () => run(cli, ['mcp', 'add', 'prompt-lens', '--', process.execPath, server]),
    setup: (op, status = 0) => run(process.execPath, [installer, op], status),
    get: (name = 'prompt-lens') => JSON.parse(run(cli, ['mcp', 'get', name, '--json']).stdout),
    missing: () => run(cli, ['mcp', 'get', 'prompt-lens', '--json'], 1)
  };
}

function seedLegacy(f, version = '1.1') {
  const hashes = {};
  const [files, panel] = previousReleases[version];
  for (const rel of files) {
    const file = join(f.ui, rel);
    mkdirSync(dirname(file), { recursive: true });
    const content = rel === 'mcp/server.mjs' ? "// ui://prompt-lens/panel-" + panel + ".html\n// version: '" + version + "'\n"
      : rel === 'mcp/updates.mjs' ? "export const currentVersion = '" + version + "';\n"
      : 'Prompt Lens ' + version + ' ' + rel;
    writeFileSync(file, content);
    hashes[rel] = sha(content);
  }
  writeFileSync(f.manifest, JSON.stringify(hashes));
  f.register();
  return hashes;
}

function verifyCurrent(f) {
  const hashes = {};
  for (const rel of [...release, 'mcp/updates.mjs']) {
    const original = readFileSync(join(project, rel));
    assert.deepEqual(readFileSync(join(f.ui, rel)), original);
    hashes[rel] = sha(original);
  }
  assert.deepEqual(JSON.parse(read(f.manifest)), hashes);
  assert.ok(read(f.server).includes('ui://prompt-lens/panel-v11.html'));
  const status = f.setup('status').stdout;
  assert.match(status, /prompt-lens v2\.8\.2\b/);
  assert.doesNotMatch(status, /升级至/);
}

test('real Codex registers the installed panel once and retains unrelated settings on removal', t => {
  const f = fixture(t);
  if (!f) return;
  const other = f.get('other');
  f.missing();
  f.setup('install');
  const registered = f.get();
  assert.equal(registered.enabled, true);
  assert.equal(registered.transport.type, 'stdio');
  assert.equal(resolve(registered.transport.command), resolve(process.execPath));
  assert.deepEqual(registered.transport.args, [f.server]);
  verifyCurrent(f);
  const before = read(f.cfg);
  f.setup('install');
  assert.deepEqual(f.get(), registered);
  assert.equal(read(f.cfg), before);
  const copies = readdirSync(f.backups);
  assert.equal(copies.length, 1);
  assert.equal(read(join(f.backups, copies[0], 'config.toml')), seed);
  f.setup('remove');
  f.missing();
  assert.equal(existsSync(f.ui), false);
  assert.deepEqual(f.get('other'), other);
  assert.match(read(f.cfg), /# Keep my preferences/);
  assert.match(read(f.cfg), /sandbox_mode\s*=\s*"read-only"/);
  f.setup('remove');
  f.setup('status', 1);
});

test('sidebar opt-in survives install, can be disabled and never changes Codex configuration', t => {
  const f = fixture(t);
  if (!f) return;
  f.setup('sidebar-on',1);
  f.setup('install');
  const before = read(f.cfg);
  const flag = join(dirname(f.ui),'sidebar.enabled');
  const discover = enabled => {
    const home = 'ui://prompt-lens/home-v11.html';
    const older = [12,13,14].map(v => 'ui://prompt-lens/home-v' + v + '.html');
    const open = 'open_prompt_lens_home';
    const messages = [
      ['initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}}],
      ['tools/list',{}], ['resources/list',{}], ['resources/read',{uri:home}],
      ['tools/call',{name:open,arguments:{}}], ['tools/call',{name:open,arguments:{text:'not accepted'}}],
      ['resources/read',{uri:'ui://prompt-lens/panel-v11.html'}],
      ...older.map(uri => ['resources/read',{uri}])
    ];
    const proc = spawnSync(process.execPath, [f.server], {
      input: messages.map(([method,params],id) => JSON.stringify({id,method,params,jsonrpc:'2.0'})).join('\n')+'\n',
      cwd:dirname(f.cfg), encoding:'utf8', timeout:10000, windowsHide:true,
      env:{CODEX_HOME:dirname(f.cfg), ...(process.platform === 'win32' ? {SystemRoot:process.env.SystemRoot} : {})}
    });
    assert.equal(proc.status,0,proc.stderr);
    const [,list,resources,page,call,invalid,thread,...cached] = proc.stdout.trim().split('\n').map(line=>JSON.parse(line));
    const visible = list.result.tools.filter(item => item._meta.ui.visibility.includes('model'));
    assert.deepEqual(visible.map(item=>item.name), ['open_prompt_lens']);
    assert.deepEqual(visible[0]._meta['openai/ui'].entrypoints, [{type:'thread'}]);
    assert.equal(thread.result.contents[0].text, read(join(f.ui,'panel/index.html')).replace('<html ', '<html data-lens-utilities="1" data-lens-prompt="1" '));
    assert.equal(cached.length,older.length);
    for (const [i,reply] of cached.entries()) {
      if (!enabled) assert.equal(reply.error.code,-32002);
      else {
        assert.equal(reply.result.contents[0].uri,older[i]);
        assert.equal(reply.result.contents[0].text,page.result.contents[0].text);
      }
    }
    assert.equal(resources.result.resources.length, enabled ? 2 : 1);
    const launcher = list.result.tools.find(t=>t.name===open);
    if (!enabled) {
      assert.equal(launcher,undefined);
      assert.equal(page.error.code,-32002);
      assert.equal(call.error.code,-32602);
      return;
    }
    assert.deepEqual(launcher._meta['openai/ui'].entrypoints,[{type:'global'}]);
    assert.deepEqual(launcher._meta.ui,{resourceUri:home,visibility:['app']});
    assert.equal(launcher.annotations.readOnlyHint,true);
    assert.equal(call.result.isError,false);
    assert.equal(invalid.result.isError,true);
    assert.equal(page.result.contents[0].uri,home);
    assert.match(page.result.contents[0].text,/<html data-entry="global"/);
  };
  discover(false);
  f.setup('sidebar-on');
  f.setup('sidebar-on');
  f.setup('install');
  assert.match(f.setup('status').stdout,/左侧主导航入口 已开启/);
  discover(true);
  f.setup('sidebar-off');
  f.setup('sidebar-off');
  assert.equal(existsSync(flag),false);
  discover(false);
  writeFileSync(flag,'not a Prompt Lens file');
  f.setup('sidebar-off',1);
  f.setup('sidebar-on',1);
  assert.equal(read(flag),'not a Prompt Lens file');
  discover(false);
  assert.equal(read(f.cfg),before);
});

for (const version of Object.keys(previousReleases)) {
  test('v' + version + ' upgrades once to v2.8.2 without replacing the registration or API settings', t => {
    const f = fixture(t);
    if (!f) return;
    const hashes = seedLegacy(f, version);
    const entry = f.get();
    const before = read(f.cfg);
    const parent = dirname(f.ui);
    const settings = join(parent, 'custom-api.json');
    writeFileSync(settings, '{"preserve":true}');
    const custom = join(parent, 'global-prompt.txt');
    const preference = '保留用户偏好。\nKeep all lines.';
    writeFileSync(custom, preference);
    const oldStatus = f.setup('status').stdout;
    assert.ok(oldStatus.split('\n')[0].trimEnd().endsWith('prompt-lens v' + version));
    assert.match(oldStatus, /升级至 v2\.8\.2/);
    f.setup('install');
    verifyCurrent(f);
    f.setup('install');
    assert.deepEqual(f.get(), entry);
    assert.equal(read(f.cfg), before);
    assert.equal(read(settings), '{"preserve":true}');
    assert.equal(read(custom), preference);
    const saves = readdirSync(parent).filter(name => name.startsWith('panel-before-'));
    assert.equal(saves.length, 1);
    const backup = join(parent, saves[0]);
    assert.deepEqual(JSON.parse(read(join(backup, 'panel.json'))), hashes);
    for (const rel of Object.keys(hashes)) assert.equal(sha(readFileSync(join(backup, rel))), hashes[rel]);
    f.setup('remove');
    f.missing();
    assert.equal(existsSync(f.ui), false);
    assert.equal(read(settings), '{"preserve":true}');
    assert.ok(existsSync(backup));
  });
}

test('v2.2.2 cannot claim or overwrite a user-owned draft helper', t => {
  const f = fixture(t);
  if (!f) return;
  const hashes = seedLegacy(f, '2.2.2');
  const draft = join(f.ui, 'mcp', 'draft.mjs');
  writeFileSync(draft, '// user file');
  const before = [f.cfg, f.server, f.manifest, draft].map(read);
  const registration = f.get();
  f.setup('install', 1);
  assert.deepEqual([f.cfg, f.server, f.manifest, draft].map(read), before);
  // Even a complete-looking new manifest is inconsistent with the old v5 server.
  writeFileSync(f.manifest, JSON.stringify({ ...hashes, 'mcp/draft.mjs': sha(read(draft)) }));
  for (const op of ['status', 'install', 'remove']) f.setup(op, 1);
  assert.equal(read(f.cfg), before[0]);
  assert.deepEqual(f.get(), registration);
  assert.equal(read(draft), '// user file');
  writeFileSync(f.manifest, before[2]);
  f.setup('remove');
  f.missing();
  assert.equal(read(draft), '// user file');
  for (const rel of v221) assert.equal(existsSync(join(f.ui, rel)), false);
});

test('a partial v2.2 file set is never installed or removed as an earlier release', t => {
  const f = fixture(t);
  if (!f) return;
  const old = seedLegacy(f, '2.1');
  const cfg = read(f.cfg);
  const file = join(f.ui, 'mcp', 'settings.mjs');
  writeFileSync(file, 'unmanaged');
  writeFileSync(f.manifest, JSON.stringify({...old, 'mcp/settings.mjs': sha('unmanaged')}));
  for (const op of ['install', 'status', 'remove']) f.setup(op, 1);
  assert.equal(read(f.cfg), cfg);
  assert.equal(read(file), 'unmanaged');
  // A genuine older manifest cannot claim files introduced by the upgrade.
  writeFileSync(f.manifest, JSON.stringify(old));
  f.setup('install', 1);
  assert.equal(read(f.cfg), cfg);
  f.setup('remove');
  f.missing();
  assert.equal(read(file), 'unmanaged');
  for (const rel of codexOnly) assert.equal(existsSync(join(f.ui, rel)), false);
});

test('v1.1 rejects collisions during upgrade and removes only its own files', t => {
  const f = fixture(t);
  if (!f) return;
  seedLegacy(f);
  const file = join(f.ui, 'mcp', 'optimizer.mjs');
  writeFileSync(file, 'unmanaged');
  const before = [f.cfg, f.server, f.manifest].map(read);
  f.setup('install', 1);
  assert.deepEqual([f.cfg, f.server, f.manifest].map(read), before);
  assert.equal(read(file), 'unmanaged');
  f.setup('remove');
  f.missing();
  for (const rel of legacy) assert.equal(existsSync(join(f.ui, rel)), false);
  assert.equal(existsSync(f.manifest), false);
  assert.equal(read(file), 'unmanaged');
});

test('only exact release manifests are accepted, even if an extra file hash is valid', t => {
  const f = fixture(t);
  if (!f) return;
  const valid = seedLegacy(f);
  const outside = join(dirname(f.ui), 'keep.txt');
  writeFileSync(outside, 'untouched');
  const extra = sha(read(outside));
  const before = read(f.cfg);
  const invalid = [
    '{', 'null', '[]', '{}',
    JSON.stringify({...valid, '../keep.txt': extra}),
    JSON.stringify({...valid, 'mcp/optimizer.mjs': extra}),
    JSON.stringify({[legacy[0]]: valid[legacy[0]], '../keep.txt': extra}),
    JSON.stringify({...valid, [legacy[1]]: ['not a digest']}),
    '{"mcp/server.mjs":"' + extra + '",' + JSON.stringify(valid).slice(1)
  ];
  for (const value of invalid) {
    writeFileSync(f.manifest, value);
    for (const op of ['status', 'install', 'remove']) f.setup(op, 1);
    assert.equal(read(f.manifest), value);
    assert.equal(read(f.cfg), before);
    assert.equal(read(outside), 'untouched');
    for (const rel of legacy) assert.equal(sha(readFileSync(join(f.ui, rel))), valid[rel]);
  }
  writeFileSync(f.manifest, JSON.stringify(valid));
  writeFileSync(f.server, '// edited in v1.1');
  for (const op of ['install', 'remove']) f.setup(op, 1);
  assert.equal(read(f.server), '// edited in v1.1');
  assert.equal(read(f.cfg), before);
});

test('a foreign registration with the same name is never replaced or removed', t => {
  const f = fixture(t, seed + '\n[mcp_servers.prompt-lens]\ncommand = "another-program"\n');
  if (!f) return;
  const original = read(f.cfg);
  assert.equal(f.get().transport.command, 'another-program');
  for (const op of ['install', 'status', 'remove']) {
    f.setup(op, 1);
    assert.equal(read(f.cfg), original);
    assert.equal(existsSync(f.ui), false);
  }
  assert.equal(f.get().transport.command, 'another-program');
});

test('a fresh profile can install the panel, and reinstall respects an explicit disable', t => {
  const f = fixture(t, null);
  if (!f) return;
  assert.equal(existsSync(f.cfg), false);
  f.setup('install');
  assert.equal(f.get().enabled, true);
  const disabled = read(f.cfg).replace(
    /^(\[mcp_servers\.["']?prompt-lens["']?\])\s*$/m, '$1\nenabled = false'
  );
  writeFileSync(f.cfg, disabled);
  assert.equal(f.get().enabled, false);
  f.setup('install', 1);
  f.setup('status', 1);
  assert.equal(read(f.cfg), disabled);
  assert.equal(f.get().enabled, false);
  const note = join(f.ui, 'mine.txt');
  writeFileSync(note, 'keep this file');
  f.setup('remove');
  f.missing();
  assert.equal(read(note), 'keep this file');
  assert.equal(existsSync(f.server), false);
});

test('an unmanaged panel directory is preserved without adding an MCP registration', t => {
  const f = fixture(t);
  if (!f) return;
  mkdirSync(f.ui, { recursive: true });
  const note = join(f.ui, 'mine.txt');
  writeFileSync(note, 'keep this file');
  f.setup('install', 1);
  assert.equal(read(note), 'keep this file');
  assert.equal(read(f.cfg), seed);
  f.missing();
});

test('local edits to a managed panel stop both reinstall and removal before CLI changes', t => {
  const f = fixture(t);
  if (!f) return;
  f.setup('install');
  const original = read(f.cfg);
  const registration = f.get();
  for (const rel of ['mcp/optimizer.mjs', 'mcp/transport.mjs', 'mcp/direct.mjs', 'mcp/settings.mjs', 'mcp/api-cli.mjs', 'mcp/draft.mjs']) {
    const file = join(f.ui, rel);
    const before = readFileSync(file);
    writeFileSync(file, '// edited');
    for (const op of ['status', 'install', 'remove']) {
      f.setup(op, 1);
      assert.equal(read(file), '// edited');
      assert.equal(read(f.cfg), original);
    }
    writeFileSync(file, before);
  }
  assert.deepEqual(f.get(), registration);
});
