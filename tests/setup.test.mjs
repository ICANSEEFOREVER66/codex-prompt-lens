import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const installer = fileURLToPath(new URL('../setup.mjs', import.meta.url));
const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));
const put = (file, content) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
};

function fixture(t) {
  const base = resolve(tmpdir());
  const dir = mkdtempSync(join(base, 'prompt-lens-setup-'));
  t.after(() => {
    assert.equal(dirname(dir), base);
    assert.match(basename(dir), /^prompt-lens-setup-.{6}$/);
    rmSync(dir, { recursive: true, force: true });
  });
  const home = join(dir, "用户's home");
  mkdirSync(home);
  const codex = join(home, '.codex');
  const skill = join(home, '.agents', 'skills', 'prompt-lens');
  const ignored = join(dir, 'ignored-codex-home');
  function run(status, args) {
    const result = spawnSync(process.execPath, [installer, '--home', home, ...args], {
      cwd: home, encoding: 'utf8', timeout: 10000, windowsHide: true,
      env: { ...process.env, HOME: home, USERPROFILE: home, CODEX_HOME: ignored,
        TMP: dir, TEMP: dir, TMPDIR: dir }
    });
    assert.ifError(result.error);
    assert.equal(result.status, status, [args.join(' '), result.stdout, result.stderr].join('\n'));
    assert.equal(existsSync(ignored), false, '--home must take precedence over CODEX_HOME');
    return result.stdout + result.stderr;
  }
  return {
    home, skill, agents: join(codex, 'AGENTS.md'), override: join(codex, 'AGENTS.override.md'),
    hooks: join(codex, 'hooks.json'), state: join(codex, 'prompt-lens', 'install.json'),
    backups: join(codex, 'prompt-lens', 'backups'), prefs: join(skill, 'preferences.json'),
    yaml: join(skill, 'agents', 'openai.yaml'),
    ok: (...args) => run(0, args), reject: (...args) => run(1, args)
  };
}

test('dry run, status and uninstall on a clean home leave it empty', t => {
  const f = fixture(t);
  f.ok('install', '--mode', 'active', '--hook', '--dry-run');
  f.ok('status');
  f.ok('uninstall');
  assert.deepEqual(readdirSync(f.home), []);
});

test('fresh install is passive, explicit only, with no global rules or hooks', t => {
  const f = fixture(t);
  f.ok('install');
  assert.deepEqual(json(f.prefs), { mode: 'passive', direction: 'balanced', custom: '' });
  assert.match(read(f.yaml), /allow_implicit_invocation: false/);
  assert.equal(existsSync(f.agents), false);
  assert.equal(existsSync(f.hooks), false);
  f.ok('status');
  put(join(f.skill, 'my-notes.md'), 'keep');
  f.ok('uninstall');
  assert.deepEqual(readdirSync(f.skill), ['my-notes.md']);
  assert.equal(existsSync(f.state), false);
});

test('custom preferences survive mode switches and never enter global instructions', t => {
  const f = fixture(t);
  const custom = '保留问答和原话\n不要增加说明';
  f.ok('install', '--direction', 'faithful');
  assert.equal(json(f.prefs).direction, 'faithful');
  f.ok('set', '--custom', custom);
  f.ok('active');
  assert.deepEqual(json(f.prefs), { mode: 'active', direction: 'custom', custom });
  assert.match(read(f.yaml), /allow_implicit_invocation: true/);
  assert.equal(read(f.agents).includes('保留问答和原话'), false);
  assert.equal(existsSync(f.hooks), false);
  f.ok('passive');
  assert.deepEqual(json(f.prefs), { mode: 'passive', direction: 'custom', custom });
  assert.equal(existsSync(f.agents), false);
  assert.match(read(f.yaml), /allow_implicit_invocation: false/);
  f.ok('set', '--direction', 'code');
  assert.equal(json(f.prefs).direction, 'code');
});

test('reinstall is idempotent and uninstall restores BOM, CRLF and an unterminated line', t => {
  const f = fixture(t);
  const original = '\uFEFF# 全局\r\n保留已有约定';
  put(f.agents, original);
  f.ok('install', '--mode', 'active', '--hook');
  const once = [f.agents, f.hooks, f.state].map(read);
  assert.ok(once[0].startsWith(original));
  assert.doesNotMatch(once[0], /(?<!\r)\n/);
  assert.equal(once[0].match(/<!-- prompt-lens:begin/g)?.length, 1);
  assert.equal(json(f.hooks).hooks.UserPromptSubmit.length, 1);
  f.ok('install');
  f.ok('active', '--hook');
  f.ok('status');
  assert.deepEqual([f.agents, f.hooks, f.state].map(read), once);
  const copies = readdirSync(f.backups);
  assert.equal(copies.length, 1);
  assert.equal(read(join(f.backups, copies[0], 'AGENTS.md')), original);
  f.ok('uninstall');
  assert.equal(read(f.agents), original);
  for (const file of [f.skill, f.state, f.hooks]) assert.equal(existsSync(file), false);
});

test('upgrading a managed v1 block leaves a single directional prompt and preserves user rules', t => {
  const f = fixture(t);
  const userRules = '课堂问答按教师原话分段。\n';
  put(f.agents, userRules);
  f.ok('active');
  const previous = json(f.state);
  const oldBlock = '\n\n<!-- prompt-lens:begin v1 -->\n旧版说明\n<!-- prompt-lens:end -->\n';
  put(f.agents, read(f.agents).replace(previous.agent.block, oldBlock));
  previous.agent.block = oldBlock;
  put(f.state, JSON.stringify(previous));
  f.ok('install');
  const current = read(f.agents);
  const skill = read(join(f.skill, 'SKILL.md'));
  assert.ok(current.startsWith(userRules));
  assert.equal(current.match(/<!-- prompt-lens:begin v1 -->/g)?.length, 1);
  assert.equal(current.match(/<!-- prompt-lens:end -->/g)?.length, 1);
  assert.doesNotMatch(current, /旧版说明|按原文执行/);
  for (const text of [current, skill]) {
    assert.ok(text.includes('采用 / 再改 / 取消'));
    assert.ok(text.includes('返回定向版 / 再改 / 取消'));
  }
  for (const text of [current, skill, read(f.yaml), read(join(f.skill, 'references', 'directions.md'))]) {
    assert.doesNotMatch(text, /精简版|两版|两份|两个版本|(?:采用|返回)\s*[AB]|返回原文/);
  }
  f.ok('uninstall');
  assert.equal(read(f.agents), userRules);
});

test('nonempty global override wins and blank override falls back to AGENTS.md', t => {
  const f = fixture(t);
  put(f.override, '优先规则\n');
  put(f.agents, '已有约定\n');
  f.ok('active');
  assert.match(read(f.override), /prompt-lens:begin/);
  assert.equal(read(f.agents), '已有约定\n');
  f.ok('passive');
  assert.equal(read(f.override), '优先规则\n');
  put(f.override, '  \r\n');
  f.ok('active');
  assert.match(read(f.agents), /prompt-lens:begin/);
  assert.equal(read(f.override), '  \r\n');
  f.ok('uninstall');
  assert.equal(read(f.agents), '已有约定\n');
  assert.equal(read(f.override), '  \r\n');
});

test('user additions after the managed block stay separate from prior rules', t => {
  const f = fixture(t);
  put(f.agents, '原规则');
  f.ok('active');
  put(f.agents, read(f.agents) + '新规则\n');
  f.ok('uninstall');
  assert.equal(read(f.agents), '原规则\n新规则\n');
});

test('disabling hooks, passive mode and uninstall preserve other hook registrations', t => {
  const f = fixture(t);
  const group = { hooks: [{ type: 'command', command: 'existing' }] };
  const original = { hooks: { UserPromptSubmit: [group], Stop: [group] }, extra: { keep: true } };
  put(f.hooks, JSON.stringify(original));
  f.ok('active', '--hook');
  const installed = json(f.hooks);
  assert.equal(installed.hooks.UserPromptSubmit.length, 2);
  assert.deepEqual(installed.hooks.UserPromptSubmit[0], group);
  assert.match(installed.hooks.UserPromptSubmit[1].hooks[0].command, /submit\.cjs/);
  f.ok('active', '--no-hook');
  assert.deepEqual(json(f.hooks), original);
  assert.match(read(f.agents), /prompt-lens:begin/);
  f.ok('active', '--hook');
  f.ok('passive');
  assert.deepEqual(json(f.hooks), original);
  f.ok('active', '--hook');
  const updated = json(f.hooks);
  updated.hooks.UserPromptSubmit.push({ hooks: [{ type: 'command', command: 'later' }] });
  put(f.hooks, JSON.stringify(updated));
  f.ok('uninstall');
  updated.hooks.UserPromptSubmit.splice(1, 1);
  assert.deepEqual(json(f.hooks), updated);
});

test('invalid combinations and directions fail before creating files', t => {
  const f = fixture(t);
  for (const args of [
    ['install', '--hook'], ['active', '--hook', '--no-hook'], ['passive', '--mode', 'active'],
    ['install', '--direction', 'custom'], ['install', '--custom', ' '.repeat(4)],
    ['install', '--direction', 'code', '--custom', 'keep'], ['install', '--custom', 'x'.repeat(1501)]
  ]) f.reject(...args);
  assert.deepEqual(readdirSync(f.home), []);
});

test('foreign skill and global markers are not overwritten', t => {
  const f = fixture(t);
  put(f.agents, '<!-- prompt-lens:begin v1 -->');
  f.reject('active');
  assert.equal(existsSync(f.skill), false);
  assert.equal(read(f.agents), '<!-- prompt-lens:begin v1 -->');
  put(f.prefs, 'foreign');
  f.reject('install');
  f.ok('uninstall');
  assert.equal(read(f.prefs), 'foreign');
  assert.equal(existsSync(f.state), false);
});

test('malformed hook files cause no partial installation or loss of unrelated content', t => {
  const f = fixture(t);
  put(f.agents, 'keep');
  for (const invalid of ['{', '{"hooks":null}', '{"hooks":{"UserPromptSubmit":{}}}']) {
    put(f.hooks, invalid);
    f.reject('active', '--hook');
    assert.equal(read(f.hooks), invalid);
    assert.equal(read(f.agents), 'keep');
    assert.equal(existsSync(f.skill), false);
    assert.equal(existsSync(f.state), false);
  }
});

test('editing a managed file, rule or hook prevents overwrites and partial removal', t => {
  const f = fixture(t);
  f.ok('active', '--hook');
  const paths = [f.agents, f.prefs, f.hooks, f.state];
  const original = paths.map(read);
  for (const [file, changed] of [
    [f.agents, original[0].replace('prompt-lens:begin', 'edited')],
    [f.prefs, original[1] + '\n'],
    [f.hooks, original[2].replace('submit.cjs', 'edited.cjs')]
  ]) {
    put(file, changed);
    const before = paths.map(read);
    f.reject('install');
    f.reject('uninstall');
    assert.deepEqual(paths.map(read), before);
    put(file, original[paths.indexOf(file)]);
  }
  f.ok('uninstall');
});
