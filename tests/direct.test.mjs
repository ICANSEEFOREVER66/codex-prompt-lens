import test from 'node:test';
import assert from 'node:assert/strict';
import { directOptimize, testConnection } from '../mcp/direct.mjs';
import { defaultPrompt } from '../mcp/optimizer.mjs';

// Every fetch is injected. API origin strings are test inputs only; no network or credentials.
const config = {
  endpoint: 'https://provider.invalid/v1/chat/completions',
  model: 'mock-model',
  key: 'private-test-key'
};
const input = { text: '请保留 private-source 和数字 42。', direction: 'auto', strength: 'standard' };
const revision = {
  ...input, direction: 'custom', custom: '保留问答 private-custom', strength: 'deep',
  previous: 'private-previous', feedback: '分段\nprivate-feedback'
};
const defaults = {status: () => ({prompt:defaultPrompt})};
const run = (fetchImpl, options = {}, data = input) => directOptimize(data, { config, fetchImpl, promptStore:defaults, ...options });
const encode = text => new TextEncoder().encode(text);
const response = body => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
const message = (content, finish_reason = 'stop') => ({
  choices: [{ message: { role: 'assistant', content }, finish_reason }]
});
const frame = (delta, finish_reason) => ({ choices: [{ index: 0, delta, finish_reason }] });
const event = body => 'data: ' + JSON.stringify(body) + '\n\n';
const done = 'data: [DONE]\n\n';
function sse(chunks) {
  return new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === 'string' ? encode(chunk) : chunk);
      controller.close();
    }
  }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}
const safe = (expected = /\S/) => error => {
  assert.equal(typeof error.publicMessage, 'string');
  assert.equal(error.message, error.publicMessage);
  assert.match(error.publicMessage, expected);
  assert.doesNotMatch(error.stack + JSON.stringify(error), /private-|provider\.invalid|mock-model/);
  return true;
};

const official = 'https://api.deepseek.com';
const saved = { ...config, model: 'private-model', endpoint: official + '/chat/completions' };
const list = (...models) => response({ data: models.map(id => ({ id })) });
const probe = (fetchImpl, options = {}) => testConnection({ config: saved, fetchImpl, ...options });

test('diagnostics send only two fixed authenticated GETs, never prompts, model values or account amounts', async () => {
  for (const path of ['/chat/completions', '/v1/chat/completions']) {
    const requests = [];
    const result = await probe(async (url, options) => {
      requests.push({ url, options });
      return requests.length === 1 ? list(saved.model) :
        response({ is_available: true, balance_infos: [{ total_balance: 'private-amount' }] });
    }, { config: { ...saved, endpoint: official + path, text: 'private-text' } });
    assert.deepEqual(requests.map(r => r.url), [official + '/models', official + '/user/balance']);
    for (const { options } of requests) {
      assert.equal(options.method, 'GET');
      assert.equal(options.redirect, 'error');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.body, undefined);
      assert.ok(options.signal instanceof AbortSignal);
      assert.deepEqual(options.headers, { Authorization: 'Bearer ' + saved.key, Accept: 'application/json' });
    }
    assert.deepEqual(Object.keys(result), ['message']);
    assert.match(result.message, /余额可用/);
    assert.doesNotMatch(JSON.stringify(result), /private-/);
  }
});

test('diagnostics reject unofficial origins, nonstandard ports, paths and query strings before fetch', async () => {
  let calls = 0;
  for (const endpoint of [
    official, official + '/v1/completions', official + '/api/chat/completions', official + ':8443/chat/completions',
    saved.endpoint + '?private-query', 'https://api.deepseek.com.invalid/chat/completions',
    'http://127.0.0.1:8080/v1/chat/completions', 'https://private-user@api.deepseek.com/chat/completions'
  ]) await assert.rejects(probe(() => { calls++; }, { config: { ...saved, endpoint } }), safe(/官方/));
  assert.equal(calls, 0);
});

test('an exact model mismatch suggests only listed known IDs and skips the balance request', async () => {
  let calls = 0;
  await assert.rejects(probe(() => {
    calls++;
    return list(saved.model.toUpperCase(), 'private-other', 'deepseek-chat', 'deepseek-v4-flash');
  }), error => {
    safe(/deepseek-chat/)(error);
    assert.match(error.message, /deepseek-v4-flash/);
    assert.doesNotMatch(error.message, /deepseek-reasoner|deepseek-flash|PRIVATE-/);
    return true;
  });
  assert.equal(calls, 1);
  await assert.rejects(probe(() => list('private-model-plus')), safe(/请核对/));
  for (const body of [{ data: 'private' }, { data: [null] }, { error: { message: 'private-error' } }]) {
    await assert.rejects(probe(() => response(body)), safe(/异常/));
  }
  await assert.rejects(probe(() => new Response('x'.repeat(256 * 1024 + 1))), safe(/异常/));
});

test('unavailable balance is distinct from a failed optional balance check', async () => {
  const check = callback => probe(url => url.endsWith('/models') ? list(saved.model) : callback());
  await assert.rejects(check(() => response({ is_available: false, amount: 'private-amount' })), safe(/余额不可用/));
  for (const fail of [
    () => response({ is_available: 'private-value' }),
    () => new Response('private-details', { status: 403 }),
    () => { throw Error('private-failure'); }
  ]) {
    const result = await check(fail);
    assert.match(result.message, /余额未验证/);
    assert.doesNotMatch(result.message, /private-/);
  }
});

test('diagnostics and optimization share sanitized HTTP and network classifications', async () => {
  for (const [status, expected] of [
    [400, /格式/], [401, /身份验证/], [402, /余额/], [403, /权限/], [404, /找不到/],
    [408, /超时/], [422, /请求参数/], [429, /频率/], [503, /繁忙/]
  ]) {
    const http = () => new Response('private-body', { status });
    for (const call of [probe, run]) {
      await assert.rejects(call(http), error => {
        assert.ok(error.message.includes(String(status)));
        return safe(expected)(error);
      });
    }
  }
  for (const [code, expected] of [
    ['ENOTFOUND', /DNS/], ['EAI_AGAIN', /DNS/], ['CERT_HAS_EXPIRED', /TLS/],
    ['ERR_TLS_CERT_ALTNAME_INVALID', /TLS/], ['ECONNREFUSED', /拒绝/], ['ECONNRESET', /中断/],
    ['UND_ERR_CONNECT_TIMEOUT', /超时/], ['ETIMEDOUT', /超时/], ['ENETUNREACH', /无法到达/]
  ]) {
    const fail = () => { throw Error('private-diagnostic', { cause: { code, message: 'private-value' } }); };
    for (const call of [probe, run]) await assert.rejects(call(fail), safe(expected));
  }
});

test('diagnostics bound model and balance waits, honoring abort even when fetch ignores it',
  { timeout: 2500 }, async () => {
    const never = () => new Promise(() => {});
    await assert.rejects(probe(never, { timeoutMs: 20 }), safe(/超时/));
    const stalled = url => url.endsWith('/models') ? list(saved.model) : never();
    assert.match((await probe(stalled, { timeoutMs: 30 })).message, /余额未验证/);
    const controller = new AbortController();
    const signal = controller.signal;
    let calls = 0;
    const abortBalance = url => {
      calls++;
      if (url.endsWith('/models')) return list(saved.model);
      controller.abort(Error('private-reason'));
      return never();
    };
    await assert.rejects(probe(abortBalance, { signal }), safe(/取消/));
    await assert.rejects(probe(abortBalance, { signal }), safe(/取消/));
    assert.equal(calls, 2);
  });

test('sends only fixed instructions and validated JSON to one endpoint with redirects disabled', async () => {
  const requests = [], received = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    const body = message('不加标签的正文');
    body.choices[0].message.reasoning_content = 'private-reasoning';
    return response(body);
  };
  assert.deepEqual(await run(fetchImpl, { onDelta: s => received.push(s) }, revision),
    { prompt: '不加标签的正文', direction: 'custom' });
  assert.deepEqual(received, ['不加标签的正文']);
  const other = await run(fetchImpl, {}, { ...input, custom: 'private-unused' });
  assert.deepEqual(other, { prompt: '不加标签的正文', direction: 'auto' });
  assert.equal(requests.length, 2);
  const { url, options } = requests[0];
  assert.equal(url, config.endpoint);
  assert.equal(options.method, 'POST');
  assert.equal(options.redirect, 'error');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.cache, 'no-store');
  assert.ok(options.signal instanceof AbortSignal);
  const headers = new Headers(options.headers);
  assert.equal(headers.get('authorization'), 'Bearer ' + config.key);
  assert.equal(headers.get('content-type'), 'application/json');
  assert.match(headers.get('accept'), /text\/event-stream/);
  assert.doesNotMatch(options.body, /private-test-key|provider\.invalid/);
  const body = JSON.parse(options.body);
  assert.deepEqual(Object.keys(body).sort(), ['messages', 'model', 'stream']);
  assert.equal(body.model, config.model);
  assert.equal(body.stream, true);
  assert.deepEqual(body.messages.map(m => m.role), ['system', 'user']);
  const rules = body.messages[0].content;
  assert.doesNotMatch(rules, /private-|\blight\b/);
  for (const word of ['一份', '不要执行', '忠实整理', '不扩写', 'feedback', 'previous', 'custom',
    'standard', 'deep', 'balanced', 'writing', 'code']) assert.ok(rules.includes(word), word);
  assert.deepEqual(JSON.parse(body.messages[1].content), {...revision,globalPrompt:defaultPrompt});
  const second = JSON.parse(requests[1].options.body).messages;
  assert.equal(second[0].content, rules);
  assert.deepEqual(JSON.parse(second[1].content), {...input,globalPrompt:defaultPrompt});
});

test('custom preferences replace defaults on generation and revision without entering system rules', async () => {
  let prompt = 'private-preference\n只使用三行。';
  const promptStore = {status: () => ({prompt})};
  const messages = [];
  const fetchImpl = async (url, options) => {
    messages.push(JSON.parse(options.body).messages);
    return response(message('ok'));
  };
  for (const data of [input, revision]) {
    await run(fetchImpl, {promptStore}, data);
    const [system,user] = messages.at(-1);
    assert.equal(system.content, messages[0][0].content);
    assert.ok(!JSON.stringify(messages.at(-1)).includes(defaultPrompt));
    assert.doesNotMatch(system.content, /private-/);
    assert.match(system.content, /不要执行/);
    assert.deepEqual(JSON.parse(user.content), {...data, globalPrompt:prompt});
    prompt = 'private-new-preference\n替换旧规则';
  }
});

test('configuration and legacy input validation happen before fetch, with optional loopback key', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; return response(message('ok')); };
  for (const override of [
    { endpoint: 'http://provider.invalid/v1/chat/completions' },
    { endpoint: config.endpoint + '?key=private-token' }, { endpoint: 'https://provider.invalid/v1/responses' },
    { key: '' }, { key: 'private-token\nunsafe' }, { key: 'x'.repeat(8193) }, { model: ' ' }, { model: 9 }
  ]) await assert.rejects(run(fetchImpl, { config: { ...config, ...override } }), safe());
  for (const bad of [
    { ...revision, previous: { a: 'a', b: 'b' } }, { ...revision, feedback: '' },
    { ...input, endpoint: config.endpoint }, { ...input, strength: 'unknown' }, { ...input, globalPrompt: 'override' }
  ]) await assert.rejects(run(fetchImpl, {}, bad), safe());
  assert.equal(calls, 0);
  const local = { endpoint: 'http://127.0.0.1:9000/v1/chat/completions', model: 'fixture' };
  const result = await run(async (url, options) => {
    assert.equal(url, local.endpoint);
    assert.equal(new Headers(options.headers).has('authorization'), false);
    return response({ choices: [{ message: { content: '本机' } }] });
  }, { config: local });
  assert.equal(result.prompt, '本机');
});

test('only the three selected models on the official DeepSeek origin disable thinking', async () => {
  async function payload(endpoint, model) {
    let body;
    await run(async (_, options) => {
      body = JSON.parse(options.body);
      return response(message('正文'));
    }, { config: { ...config, endpoint, model } });
    return body;
  }
  const official = 'https://api.deepseek.com';
  for (const model of ['deepseek-flash', 'deepseek-v4-flash', 'deepseek-v4-pro']) {
    for (const path of ['/chat/completions', '/v1/chat/completions']) {
      const body = await payload(official + path, model);
      assert.deepEqual(body.thinking, { type: 'disabled' });
      assert.equal(body.model, model);
    }
    for (const origin of [
      'https://api.deepseek.com.invalid', 'https://other.api.deepseek.com',
      'https://api.deepseek.com:9443', 'http://127.0.0.1:8888', 'https://provider.invalid/api.deepseek.com'
    ]) assert.equal(Object.hasOwn(await payload(origin + '/chat/completions', model), 'thinking'), false);
  }
  for (const model of ['deepseek-chat', 'deepseek-reasoner', 'deepseek-v4-pro-test', 'mock-model']) {
    assert.equal(Object.hasOwn(await payload(official + '/chat/completions', model), 'thinking'), false);
  }
});

test('whole or fragmented key echoes are rejected before reaching a preview or final result', async () => {
  const echo = 'Bearer ' + config.key + ' echoed';
  const parts = content => event(frame({ content }));
  const bodies = [
    () => response(message(echo)),
    () => sse([parts(echo), done]),
    () => sse([parts('安全文字private-'), parts('test-'), parts('key'), done]),
    () => sse([...Array.from(config.key, parts), done])
  ];
  for (const make of bodies) {
    const shown = [];
    await assert.rejects(run(async () => make(), { onDelta: s => shown.push(s) }), safe(/密钥/));
    assert.ok(shown.join('') === '' || shown.join('') === '安全文字');
    await assert.rejects(run(async () => make()), safe(/密钥/));
  }
});

test('holds only a possible key prefix and immediately releases a mismatch, including overlaps', async () => {
  const cfg = { ...config, key: 'ababac' };
  const stream = chunks => sse([...chunks.map(content => event(frame({ content }))), done]);
  const shown = [];
  const options = { config: cfg, onDelta: text => shown.push(text) };
  const result = await run(async () => stream(['即时ab', 'aba', 'b', 'X', '末尾aba']), options);
  assert.deepEqual(shown, ['即时', 'ab', 'ababX', '末尾', 'aba']);
  assert.equal(result.prompt, '即时abababX末尾aba');
  assert.equal(shown.join(''), result.prompt);
  shown.length = 0;
  await assert.rejects(run(async () => stream(['abab', 'aba', 'c']), options), safe(/密钥/));
  assert.equal(shown.join(''), 'ab');
});

test('SSE handles split UTF-8, CR/LF boundaries, multi-line data, comments and metadata', async () => {
  const stream = '\uFEFF: keep-alive\r\n\r\n' +
    'event: message\r\nid: 8\r\ndata: {"choices":\r\ndata: [{"delta":{"role":"assistant"}}]}\r\n\n' +
    event(frame({ reasoning_content: 'private-reasoning' }, null)) +
    event(frame({ content: '中文🌿', reasoning_content: 'private-hidden' })).replaceAll('\n', '\r') +
    event(frame({ content: '\n下一行' })) + event(frame({}, 'stop')) +
    event({ choices: [], usage: { total_tokens: 30 } }) + done;
  const fragments = [];
  const result = await run(async () => sse(Array.from(encode(stream), b => Uint8Array.of(b))),
    { onDelta: text => fragments.push(text) }, { ...input, direction: 'faithful' });
  assert.deepEqual(fragments, ['中文🌿', '\n下一行']);
  assert.deepEqual(result, { prompt: '中文🌿\n下一行', direction: 'faithful' });
});

test('emits the first delta before EOF and releases the open stream on [DONE]', { timeout: 2000 }, async () => {
  let push, released = false;
  const body = new ReadableStream({
    start(controller) {
      push = text => controller.enqueue(encode(text));
      push(event(frame({ content: '首段' })));
    },
    cancel() { released = true; }
  });
  const fragments = [];
  const result = await run(async () => new Response(body), {
    onDelta(text) {
      fragments.push(text);
      if (text === '首段') push(event(frame({ content: '末段' })) + done);
    },
    timeoutMs: 1000
  });
  assert.equal(result.prompt, '首段末段');
  assert.deepEqual(fragments, ['首段', '末段']);
  assert.equal(released, true);
});

test('SSE accepts a stop or [DONE], including boundaries without a final newline', async () => {
  const chunk = event(frame({ content: '正文' }));
  for (const end of [done, done.trimEnd(), event(frame({}, 'stop')), event(frame(null, 'stop')).trimEnd()]) {
    const result = await run(async () => sse([chunk, end]));
    assert.equal(result.prompt, '正文');
  }
  for (const end of ['', ': keep-alive\n\n', event(frame({}, null))]) {
    await assert.rejects(run(async () => sse([chunk, end])), safe(/完整/));
  }
});

test('both transports reject truncation, refusals, tool calls, multiple choices and invalid output', async () => {
  for (const [part, reason] of [
    [{ content: 'partial' }, 'length'], [{ content: 'partial' }, 'content_filter'],
    [{ content: 'partial' }, 'tool_calls'], [{ content: 'partial' }, 'function_call'],
    [{ function_call: { name: 'private-call' } }, 'stop'],
    [{ tool_calls: [{ id: 'private-tool' }], content: 'private-draft' }, 'stop'],
    [{ refusal: 'private-refusal' }, 'stop'], [{ content: ' ' }, 'stop'],
    [{ reasoning_content: 'private-reasoning' }, 'stop'], [{ content: 'a\0b' }, 'stop'],
    [{ content: ['private-draft'] }, 'stop'], [{ content: '字'.repeat(30001) }, 'stop']
  ]) {
    await assert.rejects(run(async () => response({ choices: [{ message: part, finish_reason: reason }] })), safe());
    await assert.rejects(run(async () => sse([event(frame(part, reason)), done])), safe());
  }
  for (const data of [null, {}, { error: { message: 'private-error' } }, { choices: [{}, {}] }]) {
    await assert.rejects(run(async () => response(data)), safe());
    await assert.rejects(run(async () => sse([event(data), done])), safe());
  }
  const over = event(frame({ content: '字'.repeat(30000) })) + event(frame({ content: 'x' }));
  await assert.rejects(run(async () => sse([over, done])), safe(/过长/));
  await assert.rejects(run(async () => response(message('无效', null))), safe(/完整/));
});

test('an explicit provider failure overrides any text and a completion marker', async () => {
  for (const failure of [
    { error: { message: 'private-provider' } }, { status: 'incomplete' },
    { incomplete_details: { reason: 'private-provider' } }
  ]) {
    const fragments = [];
    const onDelta = text => fragments.push(text);
    const body = { ...message('private-result'), ...failure };
    await assert.rejects(run(async () => response(body), { onDelta }), safe());
    const bad = { ...frame({ content: 'private-result' }), ...failure };
    await assert.rejects(run(async () => sse([event(bad), done]), { onDelta }), safe());
    assert.deepEqual(fragments, []);
  }
  const first = event(frame({ content: '首段' }));
  const failed = event({ error: { message: 'private-error' } });
  await assert.rejects(run(async () => sse([first, failed, done])), safe());
});

test('provider, network, decoding and callback errors never expose private diagnostics', async () => {
  for (const status of [301, 400, 401, 403, 404, 429, 500, 503]) {
    let cancelled = false;
    const stream = new ReadableStream({ cancel() { cancelled = true; } });
    await assert.rejects(run(async () => new Response(stream, { status })), safe());
    assert.equal(cancelled, true);
  }
  const fail = () => { throw Object.assign(Error('private-details'), { publicMessage: 'private-leak' }); };
  await assert.rejects(run(fail), safe());
  await assert.rejects(run(async () => response(message('text')), { onDelta: fail }), safe());
  for (const bad of [
    Uint8Array.of(0xc3), 'data: private-malformed\n\n', 'event: error\ndata: private-error\n\n',
    '{"error":"private-error"', 'data: [DONE]\n\n'
  ]) await assert.rejects(run(async () => sse([bad])), safe());
  const stream = new ReadableStream({ start(controller) { controller.error(Error('private-disconnect')); } });
  await assert.rejects(run(async () => new Response(stream)), safe());
});

test('abort before or during fetch never leaks the external reason or waits for an uncooperative fetch',
  { timeout: 2500 }, async () => {
    const controller = new AbortController();
    const reason = Error('private-cancellation');
    let calls = 0, internal;
    const never = (_, { signal }) => {
      calls++;
      internal = signal;
      return new Promise(() => {});
    };
    const waiting = run(never, { signal: controller.signal });
    controller.abort(reason);
    await assert.rejects(waiting, safe(/取消/));
    assert.equal(internal.aborted, true);
    await assert.rejects(run(never, { signal: controller.signal }), safe(/取消/));
    assert.equal(calls, 1);
    await assert.rejects(run(never, { timeoutMs: 20 }), safe(/超时/));
    assert.equal(internal.aborted, true);
  });

test('streaming cancellation suppresses further deltas and timeouts close stalled response bodies',
  { timeout: 2500 }, async () => {
    const controller = new AbortController();
    const fragments = [];
    const data = event(frame({ content: '首段' })) + event(frame({ content: '迟来的内容' })) + done;
    await assert.rejects(run(async () => sse([data]), {
      signal: controller.signal,
      onDelta(text) { fragments.push(text); controller.abort('private-marker'); }
    }), safe(/取消/));
    assert.deepEqual(fragments, ['首段']);
    let closed = false;
    const stream = new ReadableStream({ cancel() { closed = true; } });
    await assert.rejects(run(async () => new Response(stream), { timeoutMs: 20 }), safe(/超时/));
    assert.equal(closed, true);
  });
