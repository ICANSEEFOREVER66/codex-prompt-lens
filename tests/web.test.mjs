import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { startServer } from '../mcp/web.mjs';
import { createSettings } from '../mcp/settings.mjs';
import { createPromptStore, defaultPrompt } from '../mcp/optimizer.mjs';

const draft = {
  text: '请帮我整理 private-draft-518', direction: 'auto', strength: 'standard', custom: '',
  previous: '上轮定向版', feedback: '保留原话'
};
const output = { prompt: '定向版', direction: 'faithful' };

function send(url, { method = 'GET', path = '/', body, headers = {}, signal } = {}) {
  const options = { host: new URL(url).host, ...headers };
  for (const name of Object.keys(options)) if (options[name] == null) delete options[name];
  return new Promise((resolve, reject) => {
    const req = request(url, { path, method, headers: options, signal, agent: false }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; });
      res.on('error', reject);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.setTimeout(5000, () => req.destroy(new Error('No response from test server')));
    req.on('error', reject);
    if (Array.isArray(body)) {
      for (const part of body) req.write(part);
      req.end();
    } else req.end(body);
  });
}

async function fixture(t, runner = async () => output, idleMs, apiRunner, connectionTester, draftWriter = null, promptStore) {
  // Never fall through to the native writer, including on Windows.
  const app = await startServer({ runner, idleMs, apiRunner, connectionTester, draftWriter, promptStore,
    store:createSettings({persistent:false}) });
  t.after(app.close);
  const page = await send(app.url);
  assert.equal(page.status, 200);
  const token = page.text.match(/<meta name="lens-token" content="([a-f0-9]{64})">/)?.[1];
  assert.ok(token);
  const post = ({ headers, ...options } = {}) => send(app.url, {
    method: 'POST', path: '/api/optimize', body: JSON.stringify(draft), ...options,
    headers: {
      origin: new URL(app.url).origin, 'sec-fetch-site': 'same-origin',
      'x-lens-token': token, 'content-type': 'application/json', ...headers
    }
  });
  const writeDraft = (text, options = {}) => post({ path: '/api/draft', body: JSON.stringify({ text }), ...options });
  return { ...app, page, token, post, writeDraft };
}

const draftFixture = (t, writer) => fixture(t, undefined, undefined, undefined, undefined, writer);

function checkError(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers['access-control-allow-origin'], undefined);
  assert.match(response.headers['content-type'], /^application\/json/);
  const body = JSON.parse(response.text);
  assert.deepEqual(Object.keys(body), ['error']);
  assert.equal(typeof body.error, 'string');
  assert.doesNotMatch(body.error, /private-draft-518|hidden-exception|private-token/);
  return body.error;
}

test('serves only a no-store, unframeable loopback page with a fresh token per server', async t => {
  const a = await fixture(t);
  const b = await fixture(t);
  assert.equal(a.server.address().address, '127.0.0.1');
  assert.equal(a.url, 'http://127.0.0.1:' + a.server.address().port + '/');
  assert.notEqual(a.url, b.url);
  assert.notEqual(a.token, b.token);
  assert.ok(!a.url.includes(a.token));
  const { headers, text } = a.page;
  assert.match(headers['content-type'], /^text\/html/);
  assert.equal(headers['cache-control'], 'no-store');
  assert.equal(headers['x-frame-options'], 'DENY');
  assert.match(headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(text, /<head>[^]*?<meta name="lens-token"[^]*?connect-src 'self'[^]*?<\/head>/);
  assert.doesNotMatch(text, /connect-src 'none'/);
  checkError(await b.post({ headers: { 'x-lens-token': a.token } }), 403);
});

test('allowed POST sends the full revision to the runner and returns its JSON result', async t => {
  let received;
  const app = await fixture(t, async (args, { signal }) => {
    received = { args, signal };
    return output;
  });
  const response = await app.post({ headers: { 'content-type': 'application/json; charset=UTF-8' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(JSON.parse(response.text), output);
  assert.deepEqual(received.args, draft);
  assert.ok(received.signal instanceof AbortSignal);
  assert.equal(received.signal.aborted, false);
});

test('draft capability is absent when disabled, and enabled requests use only the server URL and signal', async t => {
  const disabled = await fixture(t);
  assert.doesNotMatch(disabled.page.text, /<meta name="lens-draft"/);
  assert.match(checkError(await disabled.writeDraft(draft.text), 404), /复制/);
  const calls = [];
  const app = await draftFixture(t, async args => { calls.push(args); return 'ok'; });
  assert.match(app.page.text, /<meta name="lens-draft" content="windows">/);
  const text = ('\t' + draft.text + '\r\n保留空格 🌿\n').padEnd(31000, ' ');
  const result = await app.writeDraft(text);
  assert.equal(result.status, 200);
  assert.deepEqual(JSON.parse(result.text), { ok: true });
  assert.equal(result.headers['cache-control'], 'no-store');
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.deepEqual(Object.keys(call).sort(), ['signal', 'text', 'url']);
  assert.equal(call.text, text);
  assert.equal(call.url, app.url);
  assert.ok(call.signal instanceof AbortSignal);
  assert.equal(call.signal.aborted, false);
});

test('draft writes require the exact path, same origin, token, JSON type and POST', async t => {
  let calls = 0;
  const app = await draftFixture(t, () => { calls++; return 'ok'; });
  for (const headers of [
    { origin: null }, { origin: 'https://example.invalid' }, { host: 'localhost' },
    { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-dest': 'iframe' },
    { 'x-lens-token': null }, { 'x-lens-token': 'private-token' }, { 'x-lens-token': [app.token, app.token] }
  ]) checkError(await app.writeDraft(draft.text, { headers }), 403);
  checkError(await app.writeDraft(draft.text, { headers: { 'content-type': 'text/plain' } }), 415);
  checkError(await app.writeDraft(draft.text, { headers: { 'content-encoding': 'gzip' } }), 415);
  checkError(await app.writeDraft(draft.text, { path: '/api/draft?url=other' }), 404);
  checkError(await send(app.url, { path: '/api/draft' }), 405);
  checkError(await app.writeDraft(draft.text, { method: 'PUT' }), 405);
  assert.equal(calls, 0);
});

test('draft input rejects foreign fields, invalid controls, unpaired surrogates and oversized text', async t => {
  let calls = 0;
  const app = await draftFixture(t, () => { calls++; return 'ok'; });
  for (const value of [
    null, [], {}, draft, { text: draft.text, url: app.url }, { text: draft.text, send: true },
    ...[null, {}, [], 42, '', ' \t\r\n', 'x'.repeat(31001), 'x\0y', 'x\u0008y', 'x\u000by',
      'x\u001by', 'x\u007fy', 'x\u0080y', 'x\u009fy', 'x\ud800', '\udfffy'].map(text => ({ text }))
  ]) checkError(await app.writeDraft('', { body: JSON.stringify(value) }), 400);
  checkError(await app.writeDraft('', { body: Buffer.from([0xff]) }), 400);
  assert.equal(calls, 0);
});

test('draft results use fixed guidance even for forged public errors and unexpected return values', async t => {
  const app = await draftFixture(t, ({ text }) => {
    if (text === 'throw') throw Object.assign(Error('hidden-exception'), { publicMessage: 'private-token' });
    if (text === 'object') return { ok: true, detail: 'private-token' };
    return text;
  });
  for (const [input, status, hint] of [
    ['context', 409, /窗口/], ['occupied', 409, /保留原稿/], ['unknown', 409, /检查当前草稿/],
    ['duplicate', 409, /已有相同内容/], ['private-token', 502, /复制/], ['object', 502, /复制/],
    ['throw', 502, /复制/]
  ]) assert.match(checkError(await app.writeDraft(input), status), hint);
});

test('draft writes share the active request lock and suppress immediate retries after ambiguous results', async t => {
  let start, release, calls = 0;
  const started = new Promise(resolve => { start = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const app = await draftFixture(t, async ({ text }) => {
    if (++calls === 1) { start(); await gate; }
    return text === 'unknown' ? 'unknown' : 'ok';
  });
  const first = app.writeDraft('甲\r\n乙');
  await started;
  checkError(await app.writeDraft('其他草稿'), 429);
  checkError(await app.post(), 429);
  release();
  assert.equal((await first).status, 200);
  checkError(await app.writeDraft('甲\n乙'), 409);
  checkError(await app.writeDraft('unknown'), 409);
  checkError(await app.writeDraft('unknown'), 409);
  assert.equal(calls, 2);
  assert.equal((await app.writeDraft('其他草稿')).status, 200);
  assert.equal(calls, 3);
});

test('draft cancellation aborts the injected writer and prevents a second uncertain write',
  { timeout: 5000 }, async t => {
    let begin, finish, calls = 0;
    const started = new Promise(resolve => { begin = resolve; });
    const ended = new Promise(resolve => { finish = resolve; });
    const app = await draftFixture(t, async ({ signal }) => {
      calls++;
      begin(signal);
      await once(signal, 'abort');
      finish();
      return 'unknown';
    });
    const controller = new AbortController();
    const pending = app.writeDraft(draft.text, { signal: controller.signal });
    const signal = await started;
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    await ended;
    assert.equal(signal.aborted, true);
    checkError(await app.writeDraft(draft.text), 409);
    assert.equal(calls, 1);
  });

test('rejects other origins, incorrect hosts or tokens, foreign frames and unrecognized routes', async t => {
  let calls = 0;
  const app = await fixture(t, () => { calls++; return output; });
  for (const headers of [
    { origin: null }, { origin: 'null' }, { origin: app.url }, { origin: 'https://example.org' },
    { host: 'localhost:' + app.server.address().port }, { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' }, { 'x-lens-token': null }, { 'x-lens-token': 'private-token' },
    { 'x-lens-token': 'x'.repeat(64) }, { 'x-lens-token': [app.token, app.token] }
  ]) checkError(await app.post({ headers }), 403);
  for (const headers of [
    { host: 'example.org' }, { 'sec-fetch-dest': 'iframe' }, { 'sec-fetch-site': 'cross-site' }
  ]) checkError(await send(app.url, { headers }), 403);
  for (const path of ['/index.html', '/?q=1', '/api/optimize/', '/../mcp/server.mjs']) {
    checkError(await send(app.url, { path }), 404);
  }
  checkError(await send(app.url, { path: '/api/optimize' }), 405);
  checkError(await app.post({ method: 'OPTIONS' }), 405);
  checkError(await app.post({ path: '/' }), 405);
  assert.equal(calls, 0);
});

test('rejects malformed, compressed and oversized JSON, including chunked uploads', async t => {
  let calls = 0;
  const app = await fixture(t, () => { calls++; return output; });
  for (const type of ['text/plain', null, 'application/jsonx', 'application/json; charset=latin1']) {
    checkError(await app.post({ headers: { 'content-type': type } }), 415);
  }
  checkError(await app.post({ headers: { 'content-encoding': 'gzip' } }), 415);
  for (const body of ['', 'null', '[]', 'true', '"text"', '{private-draft-518', Buffer.from([0xff])]) {
    checkError(await app.post({ body }), 400);
  }
  const limit = 512 * 1024;
  const atLimit = JSON.stringify({ text: 'x'.repeat(limit - 11) });
  assert.equal(Buffer.byteLength(atLimit), limit);
  checkError(await app.post({ body: atLimit + ' ' }), 413);
  checkError(await app.post({ body: [atLimit, ' '] }), 413);
  // Extra chunks in flight must not hide the 413 behind a socket reset.
  checkError(await app.post({ body: [atLimit, ' ', atLimit] }), 413);
  // Even a client that never finishes its advertised body gets a bounded reply.
  checkError(await app.post({ body: 'x', headers: { 'content-length': limit + 1 } }), 413);
  assert.equal(calls, 0);
  assert.equal((await app.post({ body: atLimit })).status, 200);
  assert.equal(calls, 1);
});

test('exposes only deliberately public error text and recovers for the next request', async t => {
  let calls = 0;
  const app = await fixture(t, ({ text }) => {
    if (++calls === 1) throw new Error('hidden-exception ' + text);
    if (calls === 2) throw Object.assign(new Error(text), { publicMessage: '请填写优化方向。' });
    if (calls === 3) return '<html>private-token</html>';
    return output;
  });
  checkError(await app.post(), 502);
  assert.equal(checkError(await app.post(), 502), '请填写优化方向。');
  checkError(await app.post(), 502);
  assert.equal((await app.post()).status, 200);
});

test('rejects legacy, mixed, missing or blank prompt responses', async t => {
  let value;
  const app = await fixture(t, () => value);
  for (value of [
    { a: 'private-draft-518', b: 'old', direction: 'faithful' },
    { ...output, b: 'private-draft-518' },
    { prompt: 'private-draft-518' }, { ...output, prompt: ' ' }, { ...output, direction: '' }
  ]) checkError(await app.post(), 502);
  value = output;
  assert.deepEqual(JSON.parse((await app.post()).text), output);
});

test('one job at a time, browser cancellation aborts the runner and releases the slot',
  { timeout: 10000 }, async t => {
    let begin, stopped, calls = 0;
    const started = new Promise(resolve => { begin = resolve; });
    const cancelled = new Promise(resolve => { stopped = resolve; });
    const app = await fixture(t, async (_, { signal }) => {
      if (++calls === 1) {
        begin();
        await once(signal, 'abort');
        stopped();
      }
      return output;
    });
    const browser = new AbortController();
    const first = app.post({ signal: browser.signal });
    await started;
    checkError(await app.post(), 429);
    assert.equal(calls, 1);
    browser.abort();
    await assert.rejects(first, { name: 'AbortError' });
    await cancelled;
    assert.equal((await app.post()).status, 200);
    assert.equal(calls, 2);
  });

test('idle shutdown waits for running work, and close is safe to repeat', { timeout: 5000 }, async t => {
  const app = await fixture(t, async () => { await delay(400); return output; }, 250);
  assert.equal((await app.post()).status, 200);
  await once(app.server, 'close');
  assert.equal(app.server.listening, false);
  await app.close();
  await app.close();
});

test('explicit server shutdown cancels an in-flight job', { timeout: 5000 }, async t => {
  let begin;
  const started = new Promise(resolve => { begin = resolve; });
  const app = await fixture(t, async (_, { signal }) => {
    begin(signal);
    await once(signal, 'abort');
    return output;
  });
  const disconnected = assert.rejects(app.post());
  const signal = await started;
  await app.close();
  assert.equal(signal.aborted, true);
  await disconnected;
});

function promptFixture(t) {
  const parent = resolve(tmpdir());
  const home = mkdtempSync(join(parent, 'lens-prompt-test-'));
  t.after(() => {
    assert.equal(dirname(home), parent);
    assert.match(basename(home), /^lens-prompt-test-.{6}$/);
    rmSync(home, {recursive:true, force:true});
  });
  const dir = join(home, 'prompt-lens');
  return {home, dir, file:join(dir, 'global-prompt.txt'), store:createPromptStore({home})};
}

test('global prompt API protects reads, validates writes, shares preferences across panels and restores defaults', async t => {
  const {home,dir,file,store} = promptFixture(t);
  const received = [];
  const runner = async (input, {promptStore}) => {
    received.push(promptStore.status().prompt);
    return output;
  };
  const app = await fixture(t, runner, undefined, runner, undefined, null, store);
  const path = '/api/prompt';
  const post = (body, headers) => app.post({path, body:JSON.stringify(body),headers});
  const status = {op:'status'};
  const reset = {op:'reset'};
  const save = {op:'save',prompt:'保持自然语气。\nprivate-draft-518'};
  const initial = {prompt:defaultPrompt, defaultPrompt, customized:false};
  const custom = {prompt:save.prompt, defaultPrompt, customized:true};
  for (const action of [status, save, reset]) {
    for (const headers of [{origin:null}, {origin:'https://example.invalid'}, {'sec-fetch-site':'cross-site'},
      {'x-lens-token':'private-token'}, {'x-lens-token':null}, {'sec-fetch-dest':'iframe'}])
      checkError(await post(action,headers),403);
  }
  checkError(await app.post({method:'GET',path}),405);
  checkError(await post(save,{'content-type':'text/plain'}),415);
  checkError(await app.post({path:path+'?op=status'}),404);
  assert.deepEqual(JSON.parse((await post(status)).text),initial);
  assert.equal(existsSync(dir),false);
  assert.deepEqual(JSON.parse((await post(save)).text),custom);
  assert.equal(readFileSync(file, 'utf8'),save.prompt);
  assert.deepEqual(readdirSync(dir),['global-prompt.txt']);
  assert.deepEqual(createPromptStore({home}).status(),custom);
  for (const body of [{op:'unknown'}, {...status,prompt:'hidden'}, {...reset,home:'bad'},
    {...save,file:'unexpected'}, {op:'save'}, ...[false, null, '', ' \t', '\udfff', 'a\0b', '🍎'.repeat(2001)]
      .map(prompt=>({op:'save',prompt}))]) checkError(await post(body),400);
  assert.deepEqual(JSON.parse((await post(status)).text),custom);
  assert.equal((await send(app.url)).text.includes(save.prompt.split('\n')[1]),false);
  assert.deepEqual(received,[]);
  assert.equal((await app.post()).status,200);
  const limit = '🍎'.repeat(2000);
  createPromptStore({home}).save(limit);
  assert.equal(JSON.parse((await post(status)).text).prompt,limit);
  const target = {endpoint:'http://localhost:31000',model:'mock',defaultApi:false};
  const api = await app.post({path:'/api/settings',body:JSON.stringify({op:'save',...target})});
  const cfg = JSON.parse(api.text);
  const apiDraft = {...draft,engine:'api',apiEndpoint:cfg.endpoint,apiModel:cfg.model};
  assert.equal((await app.post({body:JSON.stringify(apiDraft)})).status,200);
  assert.deepEqual(received,[save.prompt,limit]);
  assert.deepEqual(JSON.parse((await post(reset)).text),initial);
  assert.equal(existsSync(file),false);
  assert.deepEqual(JSON.parse((await post(status)).text),initial);
  assert.equal((await app.post()).status,200);
  assert.deepEqual(received,[save.prompt,limit,defaultPrompt]);
});

test('global prompt files reject invalid UTF-8, unsafe links and oversized input without leaking content', t => {
  const {home,dir,file,store} = promptFixture(t);
  mkdirSync(dir);
  for (const data of [Buffer.from([0xff]),'private-token\0','x'.repeat(20000)]) {
    writeFileSync(file,data);
    assert.throws(store.status, err => err.publicMessage && !err.publicMessage.includes('private-token'));
    store.reset();
  }
  const other = join(home,'unrelated.txt');
  writeFileSync(other,'private-token');
  linkSync(other,file);
  for (const action of [store.status, () => store.save('replace'), store.reset])
    assert.throws(action,/global-prompt\.txt/);
  assert.equal(readFileSync(other,'utf8'),'private-token');
  assert.deepEqual(readdirSync(dir),['global-prompt.txt']);
});

test('API settings require same origin and token. A stale destination never reaches a provider',async t=>{
  let calls=0;
  const app=await fixture(t,undefined,undefined,async (input,{config,onDelta})=>{
    calls++;
    assert.deepEqual(input,draft);
    assert.equal(config.key,'private-token');
    onDelta('定向'); onDelta('版');
    return output;
  });
  const post=(data,headers={})=>app.post({path:'/api/settings',body:JSON.stringify(data),headers});
  const settings={op:'save',endpoint:'https://example.invalid/v1',model:'test-model',defaultApi:true,key:'private-token'};
  for (const headers of [{origin:'https://evil.invalid'},{'x-lens-token':null}]) checkError(await post(settings,headers),403);
  assert.equal(JSON.parse((await post({op:'status'})).text).configured,false);
  checkError(await post({op:'unknown'}),400);
  const result=await post(settings);
  assert.equal(result.status,200);
  assert.ok(!result.text.includes(settings.key));
  const state=JSON.parse(result.text);
  assert.deepEqual(JSON.parse((await post({op:'status'})).text),state);
  assert.ok(state.hasKey && state.editable);
  const input={...draft,engine:'api',apiEndpoint:state.endpoint,apiModel:state.model};
  const run=obj=>app.post({body:JSON.stringify(obj)});
  checkError(await run({...input,apiEndpoint:'https://another.invalid'}),409);
  checkError(await run({...input,apiModel:'other'}),409);
  checkError(await run({...input,engine:'other'}),400);
  assert.equal(calls,0);
  const response=await run(input);
  assert.match(response.headers['content-type'],/ndjson/);
  assert.deepEqual(response.text.trim().split('\n').map(s=>JSON.parse(s)),[
    {type:'delta',text:'定向'},{type:'delta',text:'版'},{type:'done',...output}
  ]);
  assert.equal(JSON.parse((await post({op:'clear'})).text).configured,false);
  checkError(await run(input),502);
  assert.equal(calls,1);
});

test('read-only test requires a token, exact saved target and no prompt or credential fields',async t=>{
  const calls=[];
  const app=await fixture(t,undefined,undefined,undefined,async ({config,signal})=>{
    calls.push(config.model);
    assert.equal(signal.aborted,false);
    assert.equal(config.key,'private-token');
    return {message:'已连接',extra:'hidden-exception'};
  });
  const post=(data,headers={})=>app.post({path:'/api/settings',body:JSON.stringify(data),headers});
  const saved={op:'save',endpoint:'https://api.deepseek.com',model:'deepseek-flash',
    defaultApi:false,key:'private-token'};
  const request={op:'test',apiEndpoint:saved.endpoint+'/chat/completions',apiModel:saved.model};
  checkError(await post(request),502);
  assert.equal((await post(saved)).status,200);
  checkError(await post(request,{'x-lens-token':null}),403);
  checkError(await post(request,{origin:'https://example.invalid'}),403);
  checkError(await post({op:'test'}),400);
  for(const extra of [{key:'private-token'},{text:draft.text},{engine:'api'},{body:{}}])
    checkError(await post({...request,...extra}),400);
  checkError(await post({...request,apiModel:'stale'}),409);
  checkError(await post({...request,apiEndpoint:'https://example.invalid'}),409);
  assert.equal(calls.length,0);
  const before=await post({op:'status'});
  const result=await post(request);
  assert.equal(result.status,200);
  assert.deepEqual(JSON.parse(result.text),{message:'已连接'});
  assert.deepEqual(calls,[saved.model]);
  assert.equal((await post({op:'status'})).text,before.text);
});

test('an error after first content emits a safe terminal frame, never a completed prompt', async t=>{
  const app=await fixture(t,undefined,undefined,async (_, {onDelta})=>{
    onDelta('草稿');
    throw Error('hidden-exception');
  });
  const response=await app.post({path:'/api/settings',body:JSON.stringify({
    op:'save',endpoint:'http://127.0.0.1:31000',key:'',model:'local',defaultApi:false
  })});
  const {model,endpoint}=JSON.parse(response.text);
  const result=await app.post({body:JSON.stringify({...draft,engine:'api',apiEndpoint:endpoint,apiModel:model})});
  assert.deepEqual(result.text.trim().split('\n').map(line=>JSON.parse(line).type),['delta','error']);
  assert.ok(!result.text.includes('hidden-exception'));
});

test('the production panel rejects missing engines and protects update actions',async t=>{
  let calls=0;
  const updater={automatic:()=>true, install:async({version})=>{
    calls++;return {installed:true,latest:version};
  }};
  const web=await startServer({updater,draftWriter:null});
  t.after(web.close);
  const token=(await send(web.url)).text.match(/name="lens-token" content="([a-f0-9]{64})"/)[1];
  const post=(args,pass=token,path='/api/updates')=>send(web.url,{
    path,body:JSON.stringify(args),method:'POST',headers:{origin:new URL(web.url).origin,
      'content-type':'application/json','x-lens-token':pass}
  });
  checkError(await post(draft,token,'/api/optimize'),400);
  const input={op:'install',version:'2.7.0'};
  checkError(await post(input,'invalid'),403);
  checkError(await post({...input,url:'https://example.invalid'}),400);
  assert.equal(calls,0);
  assert.equal(JSON.parse((await post(input)).text).installed,true);
  assert.equal(calls,1);
});
