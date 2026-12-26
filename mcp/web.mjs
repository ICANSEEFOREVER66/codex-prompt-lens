import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { updateRequest, updates } from './updates.mjs';
import { globalPromptStore } from './optimizer.mjs';
import { settings } from './settings.mjs';
import { directOptimize, testConnection } from './direct.mjs';
import { windowsDraftWriter } from './draft.mjs';

const host = '127.0.0.1';
const limit = 512 * 1024;
const contentType = /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i;
const panel = new URL('../panel/index.html', import.meta.url);
const draftFailure = '无法确认写入结果，请先检查当前草稿。若未写入，请复制后手动粘贴。';
const recentDraft = '刚刚处理过相同内容，请先检查当前草稿，避免重复粘贴。';
// Allow CR, LF and TAB, but reject other C0/C1 controls and unpaired surrogates.
const forbiddenDraftCharacters = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ud800-\udfff]/u;
const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "frame-ancestors 'none'; connect-src 'self'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin'
};

// Node's normalized headers can discard duplicates. Require a single, exact value.
function single(req, name) {
  const values = req.headersDistinct[name];
  return values?.length === 1 ? values[0] : undefined;
}

function reply(res, status, body) {
  if (res.destroyed || res.writableEnded) return;
  const html = typeof body === 'string';
  const data = html ? body : JSON.stringify(body);
  res.writeHead(status, {
    ...headers,
    'Content-Type': (html ? 'text/html' : 'application/json') + '; charset=utf-8',
    'Content-Length': Buffer.byteLength(data),
    ...(status >= 400 ? { Connection: 'close' } : {})
  });
  res.end(data);
}

export async function startServer({
  port = 0, idleMs = 7200000, runner = null, updater = updates, store = settings, apiRunner = directOptimize,
  promptStore = globalPromptStore,
  connectionTester = testConnection, draftWriter = process.platform === 'win32' ? windowsDraftWriter : null
} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535 ||
      !Number.isInteger(idleMs) || idleMs < 0 || idleMs > 2147483647 || (runner !== null && typeof runner !== 'function') ||
      (draftWriter !== null && typeof draftWriter !== 'function')) {
    throw new TypeError('无效的本地服务参数。');
  }
  const token = Buffer.from(randomBytes(32).toString('hex'));
  const source = readFileSync(panel, 'utf8');
  if (!source.includes('<head>') || !source.includes("connect-src 'none'")) {
    throw new Error('面板文件不完整。');
  }
  const draftMeta = draftWriter ? '\n<meta name="lens-draft" content="windows">' : '';
  const html = source.replace("connect-src 'none'", "connect-src 'self'")
    .replace('<head>', '<head>\n<meta name="lens-token" content="' + token + '">' + draftMeta);
  const recentWrites = new Map();
  let address, active, timer, closing;
  const server = createServer({ headersTimeout: 10000, requestTimeout: 30000 }, (req, res) => {
    handle(req, res).catch(() => reply(res, 500, { error: '本地服务暂时无法处理请求。' }));
  });

  function close() {
    if (!closing) {
      clearTimeout(timer);
      closing = new Promise(resolve => server.close(() => resolve()));
      active?.abort();
      server.closeAllConnections();
    }
    return closing;
  }

  function resetIdle() {
    clearTimeout(timer);
    if (!active && !closing && idleMs) timer = setTimeout(close, idleMs).unref();
  }

  async function handle(req, res) {
    const reject = (status, error) => reply(res, status, { error });
    const denied = () => reject(403, '请求未通过验证，请重新打开本地面板。');
    const site = single(req, 'sec-fetch-site');
    const origin = single(req, 'origin');
    if (single(req, 'host') !== address.host ||
        (req.headers.origin !== undefined && origin !== address.origin) ||
        (req.headers['sec-fetch-site'] !== undefined && site !== 'same-origin' &&
          !(site === 'none' && req.method === 'GET')) ||
        ['iframe', 'frame', 'embed', 'object'].includes(single(req, 'sec-fetch-dest'))) return denied();

    if (req.url === '/') {
      if (req.method !== 'GET') return reject(405, '仅允许 GET。');
      resetIdle();
      return reply(res, 200, html);
    }
    const isDraft = req.url === '/api/draft';
    if (!isDraft && !['/api/optimize','/api/settings','/api/prompt','/api/updates'].includes(req.url)) return reject(404, '此地址不可用。');
    if (req.method !== 'POST') return reject(405, '仅允许 POST。');
    const candidate = Buffer.from(single(req, 'x-lens-token') ?? '', 'latin1');
    if (origin !== address.origin || candidate.length !== token.length ||
        !timingSafeEqual(candidate, token)) return denied();
    if (isDraft && !draftWriter) return reject(404, '当前环境无法写入草稿，请复制后手动粘贴。');
    if (!contentType.test(single(req, 'content-type') ?? '') || req.headers['content-encoding']) {
      return reject(415, '请使用 UTF-8 JSON。');
    }
    const tooLarge = () => {
      const respond = () => reject(413, '请求内容超过 512 KiB。');
      if (req.complete || req.destroyed) return respond();
      // Closing while the client is still writing can reset the connection on
      // Windows. Discard in-flight bytes without buffering or waiting indefinitely.
      const deadline = setTimeout(finish, 250).unref();
      function finish() {
        clearTimeout(deadline);
        req.off('end', finish);
        respond();
      }
      req.once('end', finish);
      req.resume();
    };
    if (Number(req.headers['content-length']) > limit) return tooLarge();
    const background = req.url === '/api/updates';
    if (active && !background) return reject(429, isDraft ? '已有操作正在进行，请先检查当前草稿。' : '已有操作正在进行，请稍后重试。');

    let streaming=false;
    const frame = object => {
      if (res.destroyed || res.writableEnded) return;
      if (!streaming) {
        res.writeHead(200,{...headers,'Content-Type':'application/x-ndjson; charset=utf-8'});
        streaming=true;
      }
      res.write(JSON.stringify(object)+'\n');
    };
    const controller = new AbortController();
    const { signal } = controller;
    if (!background) { active = controller; clearTimeout(timer); }
    // A completed request body does not mean the browser is still awaiting its reply.
    res.once('close', () => { if (!res.writableEnded) controller.abort(); });
    try {
      const chunks = [];
      let size = 0;
      for await (const part of req.iterator({ destroyOnReturn: false })) {
        size += part.length;
        if (size > limit) break;
        chunks.push(part);
      }
      // Let the iterator remove its readable listener before resuming the stream.
      if (size > limit) return tooLarge();
      let args;
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size));
        args = JSON.parse(text);
      } catch { return reject(400, '无法解析 JSON。'); }
      if (args === null || typeof args !== 'object' || Array.isArray(args)) {
        return reject(400, '需要 JSON 对象。');
      }
      if (signal.aborted || res.destroyed) return;
      if (background) {
        if (args.op === 'install' && active) return reject(409,'请等待当前操作完成再更新。');
        if (args.op === 'install') { active = controller; clearTimeout(timer); }
        return reply(res,200,await updateRequest(args,signal,updater));
      }
      if (isDraft) {
        const { text } = args;
        if (Object.keys(args).length !== 1 || !Object.hasOwn(args, 'text') ||
            typeof text !== 'string' || text.length > 31000 || !text.trim() || forbiddenDraftCharacters.test(text)) {
          return reject(400, '请检查草稿内容。仅支持非空文本，最多 31000 个字符，请移除异常控制符。');
        }
        // Only remember short-lived salted fingerprints. A lost response may follow a successful write.
        const id = createHash('sha256').update(token).update(text.replace(/\r\n?/g, '\n')).digest('hex');
        const now = performance.now();
        for (const [key, until] of recentWrites) if (until <= now) recentWrites.delete(key);
        if (recentWrites.has(id)) return reject(409, recentDraft);
        let result;
        try {
          result = await draftWriter({ text, url: address.href, signal });
        } finally {
          if (result !== 'context' && result !== 'occupied') {
            if (recentWrites.size >= 32) recentWrites.delete(recentWrites.keys().next().value);
            recentWrites.set(id, performance.now() + 5000);
          }
        }
        if (signal.aborted || res.destroyed) return;
        switch (result) {
          case 'ok': return reply(res, 200, { ok: true });
          case 'context': return reject(409, '未能确认当前 Codex 窗口或面板页面，请复制后手动粘贴。');
          case 'occupied': return reject(409, '当前草稿包含复杂内容，已保留原稿，请复制后手动粘贴。');
          case 'duplicate': return reject(409, '当前草稿已有相同内容，请检查草稿。');
          case 'unknown': return reject(409, draftFailure);
          default: return reject(502, draftFailure);
        }
      }
      if (req.url === '/api/prompt') {
        const { op, ...fields } = args;
        const names = Object.keys(fields);
        if (op === 'save' && names.length === 1 && names[0] === 'prompt')
          return reply(res, 200, promptStore.save(fields.prompt));
        if (!names.length && op === 'status') return reply(res, 200, promptStore.status());
        if (!names.length && op === 'reset') return reply(res, 200, promptStore.reset());
        return reject(400, '全局提示词参数无效。');
      }
      if (req.url === '/api/settings') {
        const { op, ...value }=args;
        if (op==='test') {
          const {apiEndpoint,apiModel,...extra}=value;
          if (Object.keys(extra).length || typeof apiEndpoint!=='string' || typeof apiModel!=='string')
            return reject(400,'连接测试仅允许使用已保存的接口与模型。');
          const config=await store.getConfig();
          if (signal.aborted) return;
          if (apiEndpoint!==config.endpoint || apiModel!==config.model)
            return reject(409,'API 设置已变更，请刷新面板后重试。');
          const {message}=await connectionTester({config,signal});
          if (!signal.aborted) reply(res,200,{message});
          return;
        }
        if ((op!=='save' && Object.keys(value).length) || !['status','save','clear'].includes(op))
          return reject(400,'设置参数无效。');
        const info = await (op==='save' ? store.save(value) : op==='clear' ? store.clear() : store.getSettings());
        const {configured,endpoint,model,hasKey,defaultApi,editable,storage}=info;
        return reply(res,200,{configured,endpoint,model,hasKey,defaultApi,editable,storage});
      }
      if (args.engine==='api') {
        const {engine,apiEndpoint,apiModel,...input}=args;
        const config=await store.getConfig();
        if (signal.aborted) return;
        if (config.endpoint!==apiEndpoint || config.model!==apiModel)
          return reject(409,'API 设置已变更，请刷新面板后重试。');
        const data=await apiRunner(input,{config,signal,promptStore,onDelta:segment=>{
          if (!signal.aborted) frame({type:'delta',text:segment});
        }});
        if (!signal.aborted) {
          frame({type:'done',prompt:data.prompt,direction:data.direction});
          res.end();
        }
        return;
      }
      if (!runner || 'engine' in args || 'apiEndpoint' in args || 'apiModel' in args)
        return reject(400,'请检查优化引擎。');
      const data = await runner(args, { signal, promptStore });
      if (signal.aborted) return;
      if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== 2 ||
          ![data.prompt, data.direction].every(value => typeof value === 'string' && value.trim())) {
        return reject(502, '优化结果格式不正确，请重试。');
      }
      reply(res, 200, data);
    } catch (error) {
      if (signal.aborted) return;
      if (isDraft) return reject(502, draftFailure);
      const detail=typeof error?.publicMessage === 'string' ? error.publicMessage : '优化未完成，请稍后重试。';
      if (streaming) { frame({type:'error',error:detail});res.end(); }
      else reject((req.url === '/api/prompt' || background) && error?.status === 400 ? 400 : 502,detail);
    } finally {
      if (active === controller) { active = undefined; resetIdle(); }
    }
  }

  server.listen(port, host);
  await once(server, 'listening');
  address = new URL('http://' + host + ':' + server.address().port);
  resetIdle();
  return { server, url: address.href, close };
}
