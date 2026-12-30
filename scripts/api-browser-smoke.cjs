// A real loopback panel and a controlled Chat Completions endpoint. No model or credentials needed.
'use strict';
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { chromium } = require('playwright');
const { checkEditor, checkGenerating, checkSingle } = require('./browser-smoke.cjs');

const dummyKey = 'dummy-credential-for-panel-test-only';
const providerDetail = 'unfiltered-diagnostic-from-fixture';
const first = '请保留<原话>，';
const original = '整理课堂记录，保留教师原话和问答。';
const feedback = '先列问题，再列回答。';
const result = first + '按课堂顺序整理问答。';
const revision = first + feedback;

// Hold a stream after the first fragment until the browser explicitly cancels or the test releases it.
async function gateway() {
  const calls = [];
  const stub = { mode: 'hold', calls };
  const server = createServer(async (req, res) => {
    try {
      let text = '';
      req.setEncoding('utf8');
      for await (const chunk of req) text += chunk;
      const body = JSON.parse(text);
      const input = JSON.parse(body.messages.find(item => item.role === 'user').content);
      const call = {
        path: req.url, method: req.method, model: body.model, stream: body.stream, input,
        authorization: req.headers.authorization === undefined ? 'none'
          : req.headers.authorization === 'Bearer ' + dummyKey ? 'correct' : 'incorrect',
        leaked: text.includes(dummyKey), closed: false
      };
      calls.push(call);
      res.once('close', () => { call.closed = true; });
      if (stub.mode === 'error') {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: providerDetail } }));
        return;
      }
      const token = (content, finish_reason = null) => 'data: ' + JSON.stringify({
        choices: [{ index: 0, delta: { content }, finish_reason }]
      }) + '\n\n';
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(token(first));
      call.finish = () => res.end(token((input.previous ? revision : result).slice(first.length))
        + token('', 'stop') + 'data: [DONE]\n\n');
      if (stub.mode === 'complete') call.finish();
    } catch {
      stub.failed = true;
      res.destroy();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  stub.origin = 'http://127.0.0.1:' + server.address().port;
  stub.close = () => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  });
  return stub;
}

async function disconnected(call) {
  const deadline = Date.now() + 4000;
  while (!call.closed && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
  assert.ok(call.closed, 'the upstream stream must stop when the user cancels');
}

async function fits(page, state) {
  const inside = await page.evaluate(() => {
    const modal = document.querySelector('dialog[open]');
    return document.documentElement.scrollWidth <= innerWidth &&
      (!modal || modal.scrollWidth <= modal.clientWidth);
  });
  assert.ok(inside, 'horizontal overflow in ' + state);
}

async function run(page, app, stub, store) {
  const visible = id => page.locator(id).waitFor({ state: 'visible' });
  const hidden = id => page.locator(id).waitFor({ state: 'hidden' });
  const click = id => page.locator(id).click();
  const text = id => page.locator(id).textContent();
  const value = id => page.locator(id).inputValue();
  const endpoint = stub.origin + '/v1';
  const save = async () => {
    await click('#apiSave');
    await hidden('#apiDialog');
    assert.equal(await value('#apiKey'), '');
    assert.ok(!(await page.content()).includes(dummyKey));
    assert.ok(!JSON.stringify(await store.getSettings()).includes(dummyKey));
  };
  const stream = async (revising = false) => {
    await visible('#streamText');
    await checkGenerating(page, { text: original, feedback: revising ? feedback : undefined }, true);
    assert.equal(await text('#streamText'), first);
    assert.equal(await page.locator('#streamText *').count(), 0);
    assert.match(await text('#busyFirst'), /首字/);
    assert.match(await text('#modelName'), /another-model/);
    assert.equal(await value('#direction'), 'faithful');
    assert.equal(await value('#strength'), 'standard');
    await fits(page, revising ? 'live revision' : 'live stream');
  };
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async value => { window.lastCopy = value; } }
  }));
  await page.goto(app.url);
  await visible('#onboarding');
  assert.match(await text('#onboarding'), /接入你的 API/);
  assert.match(await text('#apiShortcut'), /配置 API/);
  assert.equal(await page.locator('#engine,#apiDefault,#defaultApi,#fallbackLocal').count(),0);
  assert.equal(await value('#original'), '');
  await checkEditor(page);
  await page.setViewportSize({width:320,height:650});
  await fits(page,'API onboarding');
  await page.fill('#original',original);
  await click('#optimize');
  await visible('#apiFields');
  assert.equal(stub.calls.length,0);
  await click('#apiClose');
  assert.equal(await value('#original'),original);
  await click('#apiShortcut');
  await visible('#apiFields');
  assert.equal(await value('#apiEndpoint'), 'https://api.deepseek.com');
  assert.equal(await value('#apiModel'), 'deepseek-flash');
  assert.equal(await page.getAttribute('#apiKey', 'type'), 'password');
  assert.ok(!await page.isVisible('#apiTestRow'), 'prefilled fields alone cannot be tested');
  assert.ok((await text('#apiStorage')).trim());
  for (const width of [320, 375, 540, 800]) {
    await page.setViewportSize({ width, height: 520 });
    await fits(page, 'API settings at ' + width);
  }
  await page.fill('#apiEndpoint', endpoint);
  await page.fill('#apiModel', 'test-model');
  await page.fill('#apiKey', dummyKey);
  await save();
  await page.reload();
  await page.locator('#modelName').filter({hasText:'test-model'}).waitFor();
  assert.ok(await page.isHidden('#onboarding'));
  await click('#apiSettings');
  await click('#apiChange');
  await visible('#apiFields');
  assert.equal(await value('#apiKey'), '');
  assert.equal((await store.getSettings()).defaultApi,true);
  assert.match(await text('#apiStatus'), /已保存/);
  assert.ok(!await page.isVisible('#apiTestRow'), 'a saved loopback provider is not DeepSeek');
  await page.fill('#apiModel', 'another-model');
  await save(); // A blank key for the same address must retain the previous credential.
  assert.ok(!(await page.locator('main').innerText()).includes(new URL(endpoint).host));
  assert.match(await text('#modelName'),/another-model/);
  await click('#apiSettings');
  assert.ok((await text('#apiTarget')).includes(new URL(endpoint).host));
  assert.ok((await text('#apiTarget')).includes('another-model'));
  await click('#apiClose');
  assert.equal(stub.calls.length, 0);
  await page.setViewportSize({ width: 320, height: 390 });
  await checkEditor(page);
  await fits(page, 'editor');
  await page.fill('#original', original);
  await page.selectOption('#direction', 'faithful');
  assert.equal(await value('#strength'), 'deep');
  await page.selectOption('#strength', 'standard');
  await click('#optimize');
  await stream();
  const initial = stub.calls[0];
  assert.equal(initial.path, '/v1/chat/completions');
  assert.equal(initial.method, 'POST');
  assert.equal(initial.model, 'another-model');
  assert.equal(initial.authorization, 'correct');
  assert.equal(initial.stream, true);
  assert.equal(initial.input.text, original);
  assert.equal(initial.input.direction, 'faithful');
  assert.equal(initial.input.strength, 'standard');
  await click('#stop');
  await disconnected(initial);
  await checkEditor(page);
  assert.equal(await value('#original'), original);
  assert.equal(await text('#streamText'), '');
  assert.equal(await value('#prompt'), '');

  await click('#optimize');
  await stream();
  stub.calls[1].finish();
  await visible('#prompt:not([readonly])');
  await checkSingle(page);
  assert.equal(await value('#prompt'), result);
  assert.match(await text('#timing'), /首字.*秒.*总耗时.*秒/);
  await fits(page, 'result');
  await click('#copyResult');
  assert.equal(await page.evaluate(() => window.lastCopy), result);
  const edited = result + '\n手动补充。';
  await page.fill('#prompt', edited);
  await click('#copyResult');
  assert.equal(await page.evaluate(() => window.lastCopy), edited);
  assert.equal(await page.locator('dialog[open]').count(), 0);

  await page.fill('#feedback', feedback);
  stub.mode = 'error';
  await click('#refine');
  await visible('#refineNotice');
  await checkSingle(page);
  assert.equal(await value('#prompt'), edited);
  assert.equal(await value('#feedback'), feedback);
  assert.ok(!(await page.content()).includes(providerDetail));
  stub.mode = 'hold';
  await click('#refine');
  await stream(true);
  await page.keyboard.press('Escape');
  await disconnected(stub.calls[3]);
  await checkSingle(page);
  assert.equal(await value('#prompt'), edited);
  assert.equal(await value('#feedback'), feedback);
  stub.mode = 'complete';
  await click('#refine');
  await page.waitForFunction(value => document.getElementById('prompt').value === value, revision);
  await checkSingle(page);
  assert.equal(stub.calls[4].input.previous, edited);
  assert.equal(stub.calls[4].input.feedback, feedback);
  assert.equal(await value('#feedback'), '');
  assert.match(await text('#roundInfo'), /第\s*2\s*轮/);

  await click('#clearResult');
  await checkEditor(page);
  await click('#apiSettings');
  await click('#apiChange');
  await click('#apiClear');
  await click('#accept');
  await hidden('#apiDialog');
  await visible('#onboarding');
  assert.equal((await store.getSettings()).configured, false);
  assert.equal(await value('#original'), original);
  await click('#apiShortcut');
  await visible('#apiFields');
  assert.equal(await value('#apiEndpoint'), 'https://api.deepseek.com');
  assert.equal(await value('#apiKey'), '');
  await page.fill('#apiEndpoint', endpoint);
  await page.fill('#apiModel', 'without-auth');
  await save();
  await click('#optimize');
  await visible('#prompt:not([readonly])');
  await checkSingle(page);
  assert.equal(stub.calls[5].authorization, 'none');
  await click('#clearResult');
  stub.mode = 'error';
  await click('#optimize');
  await visible('#noticeBox');
  await checkEditor(page);
  assert.match(await text('#modelName'), /without-auth/);
  assert.equal(await value('#original'), original);
  assert.ok(!(await page.content()).includes(providerDetail));
  assert.equal(await page.locator('#fallbackLocal').count(),0);
  assert.equal(await value('#prompt'),'');
  assert.ok(!await page.isVisible('#nextRound'));
  await page.reload();
  await page.locator('#modelName').filter({hasText:'without-auth'}).waitFor();
  assert.ok(await page.isHidden('#onboarding'));
  assert.equal(stub.calls.length, 7);
  assert.ok(stub.calls.every(c => !c.leaked));
  assert.ok(!stub.failed);
}

// Keep the first probe pending until the loading state has been inspected.
function connectionFixture() {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const calls = [];
  return {
    calls, release,
    async connectionTester({ config, signal }) {
      calls.push({
        endpoint: config.endpoint, model: config.model,
        authorized: config.key === dummyKey, active: signal?.aborted === false
      });
      if (calls.length === 1) {
        await gate;
        return { message: '测试通过' };
      }
      throw Object.assign(new Error(providerDetail), { publicMessage: '连接测试失败，请检查密钥。' });
    }
  };
}

async function checkConnectionButton(page, store, probe) {
  const endpoint = 'https://api.deepseek.com/chat/completions';
  const model = 'deepseek-flash';
  const button = page.locator('#apiTest');
  const status = page.locator('#apiTestStatus');
  const waitForState = state => page.locator('#apiTestStatus[data-state="' + state + '"]').waitFor();
  await page.click('#apiSettings');
  await page.click('#apiChange');
  await page.fill('#apiEndpoint', 'https://api.deepseek.com');
  await page.fill('#apiModel', model);
  await page.fill('#apiKey', dummyKey);
  await page.click('#apiSave');
  await page.locator('#apiDialog').waitFor({ state: 'hidden' });
  const saved = await store.getSettings();
  assert.equal(saved.endpoint, endpoint);
  assert.ok(saved.hasKey && saved.defaultApi);
  await page.reload();
  await page.locator('#modelName').filter({hasText:model}).waitFor();
  await page.fill('#original', original);
  await page.click('#apiSettings');
  await page.locator('#apiTestRow').waitFor();
  await page.click('#apiChange');
  assert.equal(await page.inputValue('#apiKey'), '');
  assert.match(await button.textContent(), /测试连接/);
  assert.match(await page.textContent('#apiTestHint'), /不发送提示词/);
  assert.ok(await button.isEnabled());
  await fits(page, 'DeepSeek connection settings');

  for (const [id, edit] of [['#apiEndpoint', 'https://api.deepseek.com/v1/chat/completions'],
    ['#apiModel', 'deepseek-v4-pro'], ['#apiKey', 'unsaved-test-key']]) {
    const field = page.locator(id);
    const current = await field.inputValue();
    const change = next => field.fill(next);
    await change(edit);
    assert.ok(await button.isDisabled(), 'unsaved change to ' + id);
    assert.match(await page.textContent('#apiTestHint'), /保存/);
    await change(current);
    assert.ok(await button.isEnabled(), 'restoring ' + id + ' re-enables testing');
  }
  assert.equal(probe.calls.length, 0, 'saving, reloading and editing must not trigger a probe');
  const [request] = await Promise.all([
    page.waitForRequest(req => req.url().endsWith('/api/settings') && req.method() === 'POST'),
    button.click()
  ]);
  const body = request.postDataJSON();
  assert.deepEqual(Object.keys(body).sort(), ['apiEndpoint', 'apiModel', 'op']);
  assert.deepEqual(body, { op: 'test', apiEndpoint: endpoint, apiModel: model });
  await waitForState('loading');
  assert.ok((await status.textContent()).trim());
  assert.ok(await button.isDisabled());
  assert.ok(await page.isVisible('#apiDialog'));
  await fits(page, 'connection test in progress');
  probe.release();
  await waitForState('success');
  assert.match(await status.textContent(), /测试通过/);
  assert.ok(await button.isEnabled());

  await button.click();
  await waitForState('error');
  assert.ok((await status.textContent()).trim());
  assert.doesNotMatch(await status.textContent(), /测试通过/);
  assert.ok(await button.isEnabled());
  assert.ok(await page.isVisible('#apiDialog'));
  assert.equal(await page.inputValue('#apiKey'), '');
  const html = await page.content();
  assert.ok(!html.includes(dummyKey) && !html.includes(providerDetail));
  assert.deepEqual(probe.calls, Array(2).fill({ endpoint, model, authorized: true, active: true }));
  assert.deepEqual(await store.getSettings(), saved);
  await fits(page, 'connection test error');
  await page.click('#apiClose');
  assert.equal(await page.inputValue('#original'), original);
}

(async () => {
  const { createSettings } = await import('../mcp/settings.mjs');
  const { startServer } = await import('../mcp/web.mjs');
  const store = createSettings({ persistent: false, home: join(tmpdir(), 'unused-lens-smoke-home') });
  const stub = await gateway();
  const probe = connectionFixture();
  const fetchImpl = globalThis.fetch;
  let browser, app, unexpected = false;
  globalThis.fetch = (url, options) => {
    if (new URL(url).origin === stub.origin) return fetchImpl(url, options);
    unexpected = true;
    throw new Error('Unexpected upstream');
  };
  try {
    app = await startServer({ updater:{automatic:()=>false}, draftWriter:null, store, connectionTester: probe.connectionTester, runner: async () => {
      unexpected = true;
      throw new Error('Unexpected CLI invocation');
    } });
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(6000);
    page.on('pageerror', () => { unexpected = true; });
    page.on('console', msg => { if (msg.text().includes(dummyKey)) unexpected = true; });
    await page.route('**/*', route => {
      if (route.request().url().startsWith(app.url)) return route.continue();
      unexpected = true;
      return route.abort();
    });
    await run(page, app, stub, store);
    await checkConnectionButton(page, store, probe);
    assert.equal(stub.calls.length, 7, 'testing the connection must not generate any completions');
    await app.close();
    let latest, outcome = 'context';
    const fills = [];
    app = await startServer({ updater:{automatic:()=>false}, store,
      apiRunner:async ()=>({prompt:result,direction:'auto'}), draftWriter:async ({text,url}) => {
      assert.equal(url, app.url);
      fills.push(text);
      if (outcome === 'hold') return new Promise(resolve => { latest = resolve; });
      return outcome;
    }});
    await page.goto(app.url);
    await page.locator('#modelName').filter({hasText:'deepseek-flash'}).waitFor();
    await page.click('#sample');
    await page.click('#optimize');
    await page.locator('#prompt:not([readonly])').waitFor();
    const resultText = await page.inputValue('#prompt');
    assert.equal(resultText,result);
    assert.equal(await page.textContent('#adopt'),'填入对话框');
    assert.equal(fills.length,0);
    await page.click('#adopt');
    await page.waitForFunction(() => document.getElementById('resultMessage').textContent.includes('复制'));
    assert.equal(await page.locator('dialog[open]').count(),0);
    assert.equal(await page.inputValue('#prompt'),resultText);
    outcome = 'hold';
    await page.click('#adopt');
    await page.waitForFunction(() => document.getElementById('adopt').getAttribute('aria-busy')==='true');
    await page.evaluate(()=>document.getElementById('adopt').click());
    const due = Date.now()+2500;
    while (!latest && Date.now()<due) await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(fills.length,2);
    assert.equal(fills[1],resultText);
    latest('ok');
    await page.waitForFunction(() => document.getElementById('adopt').textContent==='已填入');
    assert.equal(await page.locator('dialog[open]').count(),0);
    assert.ok(await page.isDisabled('#adopt'));
    await page.fill('#prompt','已编辑');
    assert.ok(await page.isEnabled('#adopt'));
    outcome='ok';
    await page.click('#adopt');
    await page.waitForFunction(()=>document.getElementById('resultMessage').textContent.includes('尚未发送'));
    assert.equal(await page.locator('dialog[open]').count(),0);
    assert.equal(fills[2],'已编辑');
    assert.equal(await page.url(),app.url);
    assert.equal(unexpected, false);
    console.log('PASS API settings, masked key, defaults, simulated DeepSeek probes, Windows draft insertion and deduplication, loopback SSE, cancellation, edits, errors without fallback, onboarding and narrow screens.');
  } finally {
    probe.release();
    globalThis.fetch = fetchImpl;
    await browser?.close();
    await app?.close();
    await stub.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
