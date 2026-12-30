import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('../mcp/server.mjs', import.meta.url));
const filename = new URL('../panel/index.html', import.meta.url);
const uri = 'ui://prompt-lens/panel-v11.html';
const name = 'open_prompt_lens';
const optimizeName = 'optimize_prompt';
const statusName = 'api_status';
const modern = '2026-07-28';
const meta = {
  'io.modelcontextprotocol/protocolVersion': modern,
  'io.modelcontextprotocol/clientCapabilities': {}
};
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
const request = (id, method, params) => rpc(id, method, { _meta: meta, ...params });
const legacy = (protocolVersion = '2025-11-25') => [
  rpc(0, 'initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'test', version: '1' } }),
  rpc(undefined, 'notifications/initialized')
];

// Use an actual subprocess and a non-project cwd. No desktop or configuration needed.
function run(...messages) {
  const input = messages.map(m => typeof m === 'string' ? m : JSON.stringify(m)).join('\r\n') + '\r\n';
  const result = spawnSync(process.execPath, [server], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    input, encoding: 'utf8', timeout: 10000, maxBuffer: 4 * 1024 * 1024, windowsHide: true
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const replies = result.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  for (const reply of replies) assert.equal(reply.jsonrpc, '2.0');
  return replies;
}

test('MCP legacy handshake, notifications, tool discovery and empty arguments', () => {
  const replies = run(...legacy('2025-06-18'), rpc('a', 'ping'),
    rpc(2, 'tools/list'), rpc(3, 'tools/call', { name, arguments: {} }),
    rpc(4, 'tools/call', { name }), rpc(undefined, 'notifications/cancelled', { requestId: 4 }));
  assert.deepEqual(replies.map(r => r.id), [0, 'a', 2, 3, 4]);
  const [init, ping, list, call, noArgs] = replies.map(r => r.result);
  assert.equal(init.protocolVersion, '2025-06-18');
  assert.deepEqual(init.capabilities, { resources: {}, tools: {} });
  assert.deepEqual(ping, {});
  assert.equal(list.tools.length, 6);
  const promptTool = list.tools.find(tool=>tool.name==='lens_prompt');
  assert.deepEqual(promptTool._meta.ui.visibility, ['app']);
  assert.equal(promptTool.annotations.openWorldHint,false);
  assert.deepEqual(promptTool.inputSchema.properties.op.enum,['status','save','reset']);
  assert.equal(init.serverInfo.version, '2.8.2');
  const tool = list.tools[0];
  assert.equal(tool.name, name);
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.equal(tool.annotations.openWorldHint, false);
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.deepEqual(tool._meta.ui, { resourceUri: uri, visibility: ['model', 'app'] });
  assert.deepEqual(tool._meta['openai/ui'].entrypoints, [{ type: 'thread' }]);
  const optimization = list.tools[1];
  assert.equal(optimization.name, optimizeName);
  assert.deepEqual(optimization._meta, { ui: { visibility: ['app'] } });
  assert.equal(optimization.annotations.openWorldHint, true);
  assert.equal(optimization.annotations.idempotentHint, false);
  assert.equal(optimization.inputSchema.type, 'object');
  assert.deepEqual(optimization.inputSchema.properties.strength.enum, ['standard', 'deep']);
  assert.equal(optimization.inputSchema.properties.strength.default, 'deep');
  assert.ok(!optimization.inputSchema.required.includes('strength'));
  assert.equal(optimization.inputSchema.properties.previous.type, 'string');
  assert.match(optimization.description, /自定义 API/);
  for (const field of ['text', 'direction', 'custom', 'strength', 'previous', 'feedback', 'apiEndpoint', 'apiModel']) {
    assert.ok(Object.hasOwn(optimization.inputSchema.properties, field), field);
  }
  assert.deepEqual(optimization.inputSchema.properties.engine.enum, ['api']);
  assert.equal(optimization.inputSchema.additionalProperties, false);
  const status = list.tools[2];
  assert.equal(status.name, statusName);
  assert.deepEqual(status.inputSchema, { type:'object', properties:{}, additionalProperties:false });
  assert.deepEqual(status._meta, { ui: {visibility:['app']} });
  assert.equal(status.annotations.readOnlyHint, true);
  assert.equal(status.annotations.openWorldHint, false);
  assert.equal(call.isError, false);
  assert.match(call.content[0].text, /panel\/index\.html/);
  assert.deepEqual(call, noArgs);
});

test('MCP modern discovery, independent requests, caching and version errors', () => {
  const replies = run(request(0, 'tools/list'), request(1, 'server/discover'),
    request(2, 'resources/list'), request(3, 'resources/templates/list'),
    request(4, 'tools/call', { name, arguments: {} }),
    request(5, 'server/discover', { _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': 'unknown' } }),
    rpc(6, 'server/discover', {}), request(7, 'tools/list', { cursor: 'wrong' }));
  assert.deepEqual(replies.map(r => r.id), [0, 1, 2, 3, 4, 5, 6, 7]);
  for (const { result } of replies.slice(0, 5)) {
    assert.equal(result.resultType, 'complete');
    assert.equal(result._meta['io.modelcontextprotocol/serverInfo'].name, 'prompt-lens');
  }
  for (const { result } of replies.slice(0, 4)) {
    assert.equal(result.ttlMs, 0);
    assert.equal(result.cacheScope, 'private');
  }
  assert.equal(replies[0].result.tools[0].name, name);
  assert.equal(replies[0].result.tools[1].name, optimizeName);
  assert.deepEqual(replies[0].result.tools[1]._meta.ui.visibility, ['app']);
  assert.equal(replies[0].result.tools[2].name, statusName);
  assert.deepEqual(replies[0].result.tools[2]._meta.ui.visibility, ['app']);
  assert.ok(replies[1].result.supportedVersions.includes(modern));
  assert.equal(replies[2].result.resources[0].uri, uri);
  assert.deepEqual(replies[3].result.resourceTemplates, []);
  assert.equal(replies[4].result.isError, false);
  assert.equal(replies[5].error.code, -32022);
  assert.ok(replies[5].error.data.supported.includes(modern));
  assert.equal(replies[6].error.code, -32602);
  assert.equal(replies[7].error.code, -32602);
});

test('MCP returns exactly the bundled HTML and minimal sandbox permissions', () => {
  const html = readFileSync(filename, 'utf8');
  const [, list, old, current] = run(...legacy(), rpc(1, 'resources/list'),
    rpc(2, 'resources/read', { uri }), request(3, 'resources/read', { uri }));
  assert.equal(list.result.resources.length, 1);
  assert.equal(list.result.resources[0].uri, uri);
  for (const response of [old, current]) {
    const [page] = response.result.contents;
    assert.equal(page.uri, uri);
    assert.equal(page.mimeType, 'text/html;profile=mcp-app');
    assert.equal(page.text, html.replace('<html ', '<html data-lens-utilities="1" data-lens-prompt="1" '));
    assert.match(page.text, /<!doctype html>/i);
    assert.doesNotMatch(page.text, /id="skip(Label)?"|直接执行：/);
    assert.match(page.text, /<div id="updates" hidden>/, 'hide the banner even before its script runs');
    assert.deepEqual(page._meta.ui.permissions, { clipboardWrite: {} });
    for (const origins of Object.values(page._meta.ui.csp)) assert.deepEqual(origins, []);
  }
});

test('cached thread URIs survive an upgrade without exposing other resources', () => {
  const aliases = [11, 12, 13, 14].map(v => 'ui://prompt-lens/panel-v' + v + '.html');
  const rejected = ['panel-v10.html','panel-v15.html','panel-v011.html','panel-v14.html?x',
    '../panel-v11.html','home-v11.html','home-v12.html','home-v13.html','home-v14.html'].map(p => 'ui://prompt-lens/' + p);
  const responses = run(...[...aliases, ...rejected].map((uri, id) => request(id, 'resources/read', {uri})));
  assert.equal(responses.length, aliases.length + rejected.length);
  aliases.forEach((uri,i) => {
    const [entry] = responses[i].result.contents;
    assert.equal(entry.uri,uri);
    assert.equal(entry.text,responses[0].result.contents[0].text);
    assert.doesNotMatch(entry.text, /<html data-entry="global"/);
  });
  for (const response of responses.slice(aliases.length)) assert.equal(response.error.code,-32602);
});

test('MCP rejects arbitrary reads, unknown tools and unexpected data without echoing them', () => {
  const fake = 'file:///private-do-not-reflect';
  const [, read, readModern, unknown, shape, data, method, oldPage] = run(...legacy(),
    rpc(1, 'resources/read', { uri: fake }), request(2, 'resources/read', { uri: fake }),
    rpc(3, 'tools/call', { name: fake }), rpc(4, 'tools/call', { name, arguments: [] }),
    rpc(5, 'tools/call', { name, arguments: { prompt: fake } }), rpc(6, 'not/implemented'),
    request(7, 'resources/read', { uri: 'ui://prompt-lens/panel-v3.html' }));
  assert.equal(read.error.code, -32002);
  assert.equal(readModern.error.code, -32602);
  assert.equal(unknown.error.code, -32602);
  assert.equal(shape.error.code, -32602);
  assert.equal(data.result.isError, true);
  assert.equal(method.error.code, -32601);
  assert.equal(oldPage.error.code, -32602);
  assert.ok(!JSON.stringify([read, readModern, unknown, data]).includes(fake));
});

test('MCP recovers from malformed and oversized frames without polluting stdout', () => {
  const [bad, array, huge, init, ping] = run('{', '[]', 'x'.repeat(1024 * 1024 + 1),
    ...legacy('2099-01-01'), rpc('恢复', 'ping'));
  assert.equal(bad.error.code, -32700);
  assert.equal(array.error.code, -32600);
  assert.equal(huge.error.code, -32600);
  assert.equal(init.result.protocolVersion, '2025-11-25');
  assert.equal(ping.id, '恢复');
  assert.deepEqual(ping.result, {});
});

// Only this isolated copy ever receives optimize_prompt calls. Its sibling
// exports a fake optimizer, so the tests need neither Codex nor credentials.
const stub = `
  import { writeFileSync } from 'node:fs';
  export function promptRequest() { throw Error('Unexpected settings access'); }
  export const inputSchema = { type: 'object', title: 'isolated stub',
    properties: {text:{}, direction:{}, custom:{}, strength:{}, previous:{}, feedback:{}} };
  export async function optimize(args, { signal }) {
    if (!(signal instanceof AbortSignal)) throw Error('Missing abort signal');
    if (args.text === 'pending' || args.text === 'terminate') {
      return new Promise(resolve => {
        signal.addEventListener('abort', () => {
          writeFileSync(new URL('./aborted', import.meta.url), 'yes');
          setImmediate(() => resolve({prompt:'stale',direction:'code'}));
        }, { once: true });
        if (args.text === 'terminate') setImmediate(() => process.emit('SIGTERM'));
      });
    }
    if (args.text === 'public') throw Object.assign(Error('private diagnostic'), {publicMessage:'请填写方向。'});
    if (args.text === 'internal') throw Error('private diagnostic');
    if (args.text === 'malformed') return {prompt:'private diagnostic'};
    if (args.text === 'legacy') return {a:'private diagnostic',b:'old',direction:'writing'};
    if (args.text === 'mixed') return {prompt:'new',b:'private diagnostic',direction:'writing'};
    if (args.text === 'blank') return {prompt:'  ',direction:'writing'};
    const prompt = args.previous ? JSON.stringify(args) : args.text;
    return { prompt, direction: args.direction === 'auto' ? 'balanced' : args.direction };
  }
`;

function mockClient(t, shortenTimer = false, api = null) {
  const root = resolve(tmpdir());
  const folder = mkdtempSync(join(root, 'prompt-lens-rpc-'));
  const script = join(folder, 'server.mjs');
  copyFileSync(server, script);
  const timer = `
    const original = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...rest) => original(fn, ms === 55000 ? 250 : ms, ...rest);
  `;
  writeFileSync(join(folder, 'optimizer.mjs'), stub + (shortenTimer ? timer : ''));
  if (!api) api = { settings:apiStub.settings, direct:"export { optimize as directOptimize } from './optimizer.mjs';" };
  if (api) {
    writeFileSync(join(folder, 'settings.mjs'), api.settings);
    writeFileSync(join(folder, 'direct.mjs'), api.direct);
  }
  const child = spawn(process.execPath, [script], {
    cwd: folder, timeout: 8000, killSignal: 'SIGKILL', windowsHide: true
  });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', data => { stderr += data; });
  t.after(async () => {
    if (child.exitCode === null && !child.killed) child.kill('SIGKILL');
    await closed;
    assert.equal(dirname(folder), root);
    assert.match(basename(folder), /^prompt-lens-rpc-.{6}$/);
    rmSync(folder, { recursive: true, force: true });
  });
  return {
    marker: name => existsSync(join(folder, name)),
    send(...messages) {
      child.stdin.write(messages.map(m => JSON.stringify(m)).join('\n') + '\n');
    },
    async read(id) {
      const { done, value } = await lines.next();
      assert.equal(done, false, stderr || 'Missing server reply');
      const msg = JSON.parse(value);
      assert.equal(msg.jsonrpc, '2.0');
      assert.equal(msg.id, id);
      assert.equal(msg.error, undefined);
      return msg.result;
    },
    assertAborted() {
      assert.equal(readFileSync(join(folder, 'aborted'), 'utf8'), 'yes');
    },
    async end(closeInput = true) {
      if (closeInput) child.stdin.end();
      const [status] = await closed;
      assert.equal(status, 0, stderr);
      assert.equal(stderr, '');
      assert.equal((await lines.next()).done, true, 'Unexpected late frame');
    }
  };
}

const params = text => ({
  name: optimizeName,
  arguments: { text, direction: 'auto', custom: '', strength: 'standard' }
});

// Fake provider and settings live alongside an isolated server. No private
// configuration or real API is accessed, including on the failure paths.
const statusCall = { name: statusName, arguments: {} };
const endpoint = 'https://example.invalid/v1/chat/completions';
const model = 'test-model';
const secret = 'mock-secret-do-not-return';
const apiParams = text => ({
  name: optimizeName, arguments: { ...params(text).arguments, engine:'api', apiEndpoint:endpoint, apiModel:model }
});
const apiStub = {
  settings: `
    import { writeFileSync } from 'node:fs';
    const config = { endpoint:'${endpoint}', model:'${model}', key:'${secret}' };
    export async function getSettings() {
      return { ...config, configured:true, hasKey:true, defaultApi:true, editable:true,
        storage:'本机保存', diagnostics:'${secret}', credentials:{apiKey:'${secret}'} };
    }
    export async function getConfig() {
      writeFileSync(new URL('./loaded', import.meta.url), 'yes');
      return config;
    }
  `,
  direct: `
    import { optimize } from './optimizer.mjs';
    import { writeFileSync } from 'node:fs';
    export async function directOptimize(input, {config, signal}) {
      writeFileSync(new URL('./called', import.meta.url), 'yes');
      if (config.key !== '${secret}' || !(signal instanceof AbortSignal)) throw Error('invalid call');
      if (input.text === 'pending' || input.text === '重试') return optimize(input, {signal});
      if (input.text === 'leaky-error') throw Object.assign(Error(config.key), {publicMessage:config.key});
      if (input.text === 'leaky-result') return {prompt:config.key, direction:'code'};
      if (input.text === 'leaky-extra') return {prompt:'ok', direction:'code', key:config.key};
      if (input.text === 'provider-error') throw Error(config.key);
      return {prompt:JSON.stringify(input), direction:'code'};
    }
  `
};

test('MCP api_status returns only the public read-only settings without reading credentials', async t => {
  const client = mockClient(t, false, apiStub);
  const expected = {configured:true, endpoint, model, hasKey:true, defaultApi:true, editable:false, storage:'本机保存'};
  client.send(...legacy(), rpc(1, 'tools/call', statusCall));
  await client.read(0);
  const old = await client.read(1);
  client.send(request('new', 'tools/call', statusCall));
  const current = await client.read('new');
  assert.equal(current.resultType, 'complete');
  for (const result of [old, current]) {
    assert.equal(result.isError, false);
    assert.deepEqual(result.structuredContent, expected);
    assert.deepEqual(JSON.parse(result.content[0].text), expected);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
  client.send(request('reject', 'tools/call', {name:statusName, arguments:{key:secret}}));
  const rejected = await client.read('reject');
  assert.equal(rejected.isError, true);
  assert.ok(!JSON.stringify(rejected).includes(secret));
  assert.equal(client.marker('loaded'), false);
  assert.equal(client.marker('called'), false);
  await client.end();
});

test('MCP status hides nested data, endpoint credentials and internal settings failures', async t => {
  const client = mockClient(t, false, {...apiStub, settings: `
    let i = 0;
    export async function getSettings() {
      if (++i === 1) return {endpoint:'${endpoint}?key=${secret}'};
      if (i === 2) return {model:{key:'${secret}'}};
      if (i === 3) return {endpoint:'https://name:${secret}@example.invalid'};
      throw Object.assign(Error('private diagnostic'), {publicMessage:'${secret}'});
    }
    export const getConfig = getSettings;
  `});
  for (let i = 0; i < 5; i++) {
    client.send(request(i, 'tools/call', i === 4 ? apiParams('noop') : statusCall));
    const result = await client.read(i);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent, undefined);
    assert.ok(!JSON.stringify(result).includes(secret));
    assert.ok(!JSON.stringify(result).includes('private diagnostic'));
  }
  assert.equal(client.marker('called'), false);
  await client.end();
});

test('MCP only dispatches explicitly selected API requests with matching current settings', async t => {
  const client = mockClient(t, false, apiStub);
  const valid = apiParams('修复登录问题');
  for (const values of [
    {engine:'unsupported'}, {engine:null}, {engine:'api'}, {engine:'api', apiEndpoint:endpoint},
    {engine:'api', apiModel:model}, {apiModel:model}, {apiEndpoint:endpoint},
    {...valid.arguments, apiEndpoint:['invalid']}, {...valid.arguments, apiModel:' '},
    {...valid.arguments, key:secret}
  ]) {
    client.send(request('invalid', 'tools/call', {
      name:optimizeName, arguments:{...params('noop').arguments, ...values}
    }));
    const result = await client.read('invalid');
    assert.equal(result.isError, true);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
  assert.equal(client.marker('loaded'), false);
  for (const values of [{apiModel:'old model'}, {apiEndpoint:'https://old.invalid/v1'}]) {
    client.send(request('stale', 'tools/call', {name:optimizeName, arguments:{...valid.arguments, ...values}}));
    const result = await client.read('stale');
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /刷新/);
  }
  assert.equal(client.marker('called'), false);
  Object.assign(valid.arguments, {previous:'前一轮内容', feedback:'保留现有接口'});
  client.send(request('good', 'tools/call', valid));
  const good = await client.read('good');
  assert.equal(good.isError, false);
  assert.equal(good.structuredContent.direction, 'code');
  assert.deepEqual(JSON.parse(good.structuredContent.prompt), {
    ...params('修复登录问题').arguments, previous:'前一轮内容', feedback:'保留现有接口'
  });
  assert.deepEqual(JSON.parse(good.content[0].text), good.structuredContent);
  assert.ok(!JSON.stringify(good).includes(secret));
  assert.equal(client.marker('called'), true);
  // Missing engine must never launch a CLI or send data via an implicit route.
  client.send(request('codex', 'tools/call', params('默认路径')));
  assert.equal((await client.read('codex')).isError, true);
  await client.end();
});

test('MCP API output never reflects keys in provider diagnostics or malformed responses', async t => {
  const client = mockClient(t, false, apiStub);
  for (const kind of ['leaky-error','leaky-result','leaky-extra','provider-error']) {
    client.send(request(kind, 'tools/call', apiParams(kind)));
    const result = await client.read(kind);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent, undefined);
    assert.ok(!JSON.stringify(result).includes(secret));
  }
  await client.end();
});

test('MCP API enforces a deadline and does not issue requests after immediate cancellation', async t => {
  const client = mockClient(t, true, apiStub);
  client.send(request('cancelled', 'tools/call', apiParams('noop')),
    rpc(undefined, 'notifications/cancelled', {requestId:'cancelled'}),
    request('status', 'tools/call', statusCall));
  assert.equal((await client.read('status')).isError, false);
  assert.equal(client.marker('called'), false);
  client.send(request('pending', 'tools/call', apiParams('pending')));
  const expired = await client.read('pending');
  assert.equal(expired.isError, true);
  assert.match(expired.content[0].text, /超时/);
  client.assertAborted();
  client.send(request(3, 'tools/call', apiParams('重试')));
  assert.equal((await client.read(3)).structuredContent.prompt, '重试');
  await client.end();
});

test('MCP mock forwards the previous prompt and feedback, returning one prompt and direction', async t => {
  const client = mockClient(t);
  // A new server process may receive a modern call without a prior tools/list.
  const refinement = apiParams('整理笔记\n保留数字 📚');
  Object.assign(refinement.arguments, {
    strength: 'deep', direction: 'custom', custom: '保留老师语气',
    previous: '上轮定向版', feedback: '再精简'
  });
  client.send(request('first', 'tools/call', refinement));
  const result = await client.read('first');
  assert.equal(result.isError, false);
  assert.equal(result.resultType, 'complete');
  const expected = { prompt: JSON.stringify({ ...refinement.arguments,engine:undefined,apiEndpoint:undefined,apiModel:undefined }), direction: 'custom' };
  assert.deepEqual(result.structuredContent, expected);
  assert.deepEqual(JSON.parse(result.content[0].text), expected);
  assert.ok(!JSON.stringify(result).includes('private diagnostic'));
  client.send(...legacy(), rpc(1, 'tools/list'), rpc(2, 'tools/call', apiParams('旧版调用')));
  await client.read(0);
  assert.equal((await client.read(1)).tools[1].inputSchema.title, 'isolated stub');
  const old = await client.read(2);
  assert.equal(old.resultType, undefined);
  assert.deepEqual(old.structuredContent, {prompt: '旧版调用', direction: 'balanced'});
  await client.end();
});

test('MCP mock masks internal errors and malformed results, preserves safe messages', async t => {
  const client = mockClient(t);
  for (const text of ['public', 'internal', 'malformed', 'legacy', 'mixed', 'blank']) {
    client.send(request(text, 'tools/call', apiParams(text)));
    const result = await client.read(text);
    assert.equal(result.isError, true);
    assert.equal(result.structuredContent, undefined);
    assert.equal(result.content[0].text, text === 'public' ? '请填写方向。' : '优化未完成，请稍后重试。');
    assert.ok(!JSON.stringify(result).includes('private diagnostic'));
  }
  await client.end();
});

test('MCP mock keeps ping and panel responsive, limits concurrency and cancels only the specified id', async t => {
  const client = mockClient(t);
  const cancel = requestId => rpc(undefined, 'notifications/cancelled', { requestId });
  client.send(request(1, 'tools/call', apiParams('pending')), request(2, 'ping'),
    request(3, 'tools/call', { name }), cancel('1'), request(4, 'tools/call', apiParams('busy')));
  assert.equal((await client.read(2)).resultType, 'complete');
  assert.equal((await client.read(3)).isError, false);
  const busy = await client.read(4);
  assert.equal(busy.isError, true);
  assert.match(busy.content[0].text, /已有优化/);
  // The stale promise resolves after cancellation. It must not write another frame.
  await new Promise(resolve=>setTimeout(resolve,100));
  client.send(cancel(1), request(1, 'tools/call', apiParams('新的需求')));
  assert.equal((await client.read(1)).structuredContent.prompt, '新的需求');
  client.assertAborted();
  await client.end();
});

test('MCP mock aborts at its deadline, replies once, then accepts a new request', async t => {
  const client = mockClient(t, true);
  client.send(request(1, 'tools/call', apiParams('pending')));
  const expired = await client.read(1);
  assert.equal(expired.isError, true);
  assert.match(expired.content[0].text, /超时/);
  client.assertAborted();
  client.send(request(2, 'tools/call', apiParams('重试')));
  assert.equal((await client.read(2)).structuredContent.prompt, '重试');
  await client.end();
});

test('MCP mock aborts unfinished work on stdin EOF without emitting a reply', async t => {
  const client = mockClient(t);
  client.send(...legacy(), rpc(1, 'tools/call', apiParams('pending')), rpc(2, 'ping'));
  await client.read(0);
  await client.read(2);
  await new Promise(resolve=>setTimeout(resolve,100));
  await client.end();
  client.assertAborted();
});

test('MCP mock signal handler stops an in-flight request without leaking a stack trace', async t => {
  const client = mockClient(t);
  client.send(request(1, 'tools/call', apiParams('terminate')));
  await client.end(false);
  client.assertAborted();
});

test('app prompt editor shares local preferences and rejects unexpected or invalid writes', async t => {
  const folder = mkdtempSync(join(tmpdir(),'lens-prompt-'));
  const file = join(folder,'prompt-lens','global-prompt.txt');
  const child = spawn(process.execPath,[server],{windowsHide:true,env:{...process.env,CODEX_HOME:folder}});
  const closed = once(child,'exit');
  t.after(async()=>{ if(child.exitCode===null) child.kill(); await closed; rmSync(folder,{recursive:true,force:true}); });
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let id=0;
  async function send(args) {
    const msg=request(++id,'tools/call',{name:'lens_prompt',arguments:args});
    child.stdin.write(JSON.stringify(msg)+'\n');
    return JSON.parse((await lines.next()).value).result;
  }
  const initial = (await send({op:'status'})).structuredContent;
  assert.equal(initial.prompt, initial.defaultPrompt);
  assert.equal(initial.customized,false);
  assert.ok(!existsSync(file));
  const prompt='只优化表达。\n保留所有名称。';
  const result=await send({op:'save',prompt});
  assert.equal(result.structuredContent.prompt,prompt);
  assert.equal(result.structuredContent.customized,true);
  assert.ok(!result.content[0].text.includes(prompt));
  for (const args of [{}, {op:'save'}, {op:'save',prompt:' '}, {op:'save',prompt:'a'.repeat(4001)},
    {op:'save',prompt:'x',file:'other'}, {op:'status',prompt:'x'}, {op:'reset',prompt}, {op:'delete'}]) {
    const response=await send(args);
    assert.equal(response.isError,true);
    assert.equal(response.structuredContent,undefined);
    assert.equal(readFileSync(file,'utf8'),prompt);
  }
  assert.equal((await send({op:'status'})).structuredContent.prompt,prompt);
  assert.deepEqual((await send({op:'reset'})).structuredContent,initial);
  assert.ok(!existsSync(file));
  child.stdin.end();
  assert.equal((await closed)[0],0);
});

test('settings bridge returns only a reusable loopback URL and shuts down with the MCP process',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'lens-edit-'));
  const child=spawn(process.execPath,[server],{windowsHide:true,env:{...process.env,CODEX_HOME:folder}});
  const closed=once(child,'exit');
  t.after(async()=>{ if(child.exitCode===null) child.kill(); await closed; rmSync(folder,{recursive:true,force:true}); });
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let id=0;
  async function call(name,args={}) {
    child.stdin.write(JSON.stringify(request(++id,'tools/call',{name,arguments:args}))+'\n');
    return JSON.parse((await lines.next()).value).result;
  }
  const first=await call('open_lens_settings');
  assert.match(first.structuredContent.url,/^http:\/\/127\.0\.0\.1:\d+\/#api$/);
  assert.deepEqual((await call('open_lens_settings')).structuredContent,first.structuredContent);
  assert.equal((await call('open_lens_settings',{url:'https://example.invalid'})).isError,true);
  const page=await (await fetch(first.structuredContent.url)).text();
  assert.ok(page.includes('id="apiChange"')&&!page.includes('<meta name="lens-draft"'));
  assert.equal((await call('lens_updates',{op:'status'})).structuredContent.auto,true);
  assert.equal((await call('lens_updates',{op:'install',version:'../other'})).isError,true);
  child.stdin.end();
  assert.equal((await closed)[0],0);
});
