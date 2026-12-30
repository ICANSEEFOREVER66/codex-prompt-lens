#!/usr/bin/env node
// Local MCP Apps transport. Only an explicit optimize_prompt call runs the model.
import { once } from 'node:events';
import { lstatSync, readFileSync } from 'node:fs';
import { stdin, stdout } from 'node:process';
import { inputSchema, promptRequest } from './optimizer.mjs';

const modern = '2026-07-28';
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const protocol = 'io.modelcontextprotocol/protocolVersion';
const clientCaps = 'io.modelcontextprotocol/clientCapabilities';
const serverInfo = { name: 'prompt-lens', title: 'Prompt Lens', version: '2.8.2' };
const capabilities = { tools: {}, resources: {} };
const panel = new URL('../panel/index.html', import.meta.url);
// Keep the first pair of sidebar addresses stable. An old conversation may
// still have a v2.5 worker even after discovery has picked up a new release.
const uri = 'ui://prompt-lens/panel-v11.html';
const mimeType = 'text/html;profile=mcp-app';
const resource = { uri, mimeType, name: 'prompt-lens-panel', title: 'Prompt Lens' };
// Only the installed copy has a sidebar preference. Check it once per MCP
// connection, without loading the API settings or starting a web server.
function showHome() {
  if (!import.meta.url.endsWith('/prompt-lens/ui/mcp/server.mjs')) return false;
  try {
    const file = new URL('../../sidebar.enabled', import.meta.url);
    const stat = lstatSync(file);
    const marker = 'prompt-lens:global-v1\n';
    return stat.isFile() && stat.nlink === 1 && stat.size === marker.length &&
      readFileSync(file, 'utf8') === marker;
  } catch { return false; }
}
const icon = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA2NCA2NCI+CjxyZWN0IHdpZHRoPSI2NCIgaGVpZ2h0PSI2NCIgcng9IjE2IiBmaWxsPSIjMTE2OTVCIi8+CjxnIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI0IiBzdHJva2UtbGluZWNhcD0icm91bmQiIGZpbGw9Im5vbmUiPgo8Y2lyY2xlIGN4PSIyNyIgY3k9IjMwIiByPSIxNCIvPjxwYXRoIGQ9Ik0zNyA0MCA0OSA1Mk0yMSAyN2gxMm0tMTIgNmg3Ii8+CjwvZz48cGF0aCBmaWxsPSIjRDhGNTk0IiBkPSJNNDYgN3ExIDEwIDEwIDExLTkgMS0xMCAxMS0xLTEwLTEwLTExIDktMSAxMC0xMSIvPjwvc3ZnPgo=';
const tool = {
  icons: [{ src:icon, mimeType:'image/svg+xml' }],
  name: 'open_prompt_lens',
  title: 'Prompt Lens',
  description: '仅在用户要求打开 Prompt Lens 提示词面板时调用。无参数，不读取或提交草稿。',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  _meta: {
    ui: { resourceUri: uri, visibility: ['model', 'app'] },
    'openai/ui': { entrypoints: [{ type: 'thread' }] }
  }
};
// Visibility is enforced by the MCP Apps host, not authentication of raw stdio.
// No resourceUri here: a refinement must not cause another panel to open.
const optimizeTool = {
  name: 'optimize_prompt',
  title: '优化提示词',
  description: '仅供 Prompt Lens 面板在用户点击优化后调用。仅发送至用户配置的自定义 API，生成一份优化后的提示词。',
  inputSchema: {
    ...inputSchema,
    required:[...(inputSchema.required || []),'engine','apiEndpoint','apiModel'],
    properties: {
      ...inputSchema.properties,
      engine: { type: 'string', enum: ['api'] },
      apiEndpoint: { type: 'string', minLength: 1, description: '自定义 API 模式必填，须与当前设置一致。' },
      apiModel: { type: 'string', minLength: 1, description: '自定义 API 模式必填，须与当前设置一致。' }
    }
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  _meta: { ui: { visibility: ['app'] } }
};
const statusTool = {
  name: 'api_status',
  title: '读取自定义 API 状态',
  description: '仅供面板查看本机 API 配置状态，不能读取密钥或修改设置。',
  inputSchema: tool.inputSchema,
  annotations: tool.annotations,
  _meta: { ui: { visibility: ['app'] } }
};
// The global page has its own chat context. Give it a distinct resource
// so it cannot accidentally append to the wrong conversation.
const homePage = { ...resource, name:'prompt-lens-home', uri:'ui://prompt-lens/home-v11.html' };
const homeTool = {
  ...tool, name:'open_prompt_lens_home', description:'从主导航打开独立的 Prompt Lens 工作区。',
  _meta: {
    ui: { resourceUri: homePage.uri, visibility: ['app'] },
    'openai/ui': { entrypoints: [{type:'global'}] }
  }
};
const openSettingsTool = {
  ...statusTool, name:'open_lens_settings', title:'更改 API 设置',
  description:'用户点击后提供临时本机设置页，不传递密钥。',
  annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false}
};
const updateTool = {
  name:'lens_updates', title:'Prompt Lens 更新',
  description:'仅供面板使用。检查正式版、设置自动提醒，或在用户点击一键更新后安装指定的正式版。',
  inputSchema:{type:'object',additionalProperties:false,required:['op'],properties:{
    op:{type:'string',enum:['poll','check','status','auto','install']},version:{type:'string'},enabled:{type:'boolean'}
  }},
  annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false,openWorldHint:true},
  _meta:{ui:{visibility:['app']}}
};
const promptTool = {
  name: 'lens_prompt', title: '全局提示词',
  description: '仅供 Prompt Lens 编辑器读取、保存或恢复本机优化偏好。不更改 Codex 指令。',
  inputSchema: { type:'object', additionalProperties:false, required:['op'], properties:{
    op:{type:'string',enum:['status','save','reset']},
    prompt:{type:'string',minLength:1,maxLength:4000,description:'仅保存时填写。'}
  }},
  annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:true,openWorldHint:false},
  _meta:{ui:{visibility:['app']}}
};
const tools = [tool, optimizeTool, statusTool, openSettingsTool, updateTool, promptTool];
const resources = [resource];
if (showHome()) { tools.push(homeTool); resources.push(homePage); }

// Remember only the exact addresses that shipped. Never resolve a URI as a
// path. A disabled home entry must also make every previous home URI private.
const resourceByUri = new Map();
for (const page of resources) {
  for (const revision of [11, 12, 13, 14]) {
    resourceByUri.set(page.uri.replace('-v11.', '-v' + revision + '.'), page);
  }
}

const metadata = {
  ui: {
    csp: { connectDomains: [], resourceDomains: [], frameDomains: [], baseUriDomains: [] },
    permissions: { clipboardWrite: {} }
  },
  'openai/ui': { availableDisplayModes: ['inline', 'fullscreen'], preferredDisplayMode: 'inline' }
};

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const failure = (id, code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, data } });
const textResult = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
const structured = data => ({ ...textResult(JSON.stringify(data)), structuredContent: data });
const statusReads = new Map();
let legacyInitialized = false;
let second = 0;
let opens = 0;
let active;

// A single write per frame keeps replies intact even when a model call
// completes out of order. The reader pauses when stdout needs to drain.
function send(reply) {
  if (!stdout.destroyed) stdout.write(JSON.stringify(reply) + '\n');
}

function cancel(job, timedOut = false) {
  if (job !== active) return;
  active = undefined;
  clearTimeout(job.timer);
  job.controller.abort();
  // A client cancellation must not produce a second reply or any late result.
  if (timedOut) send(job.complete(textResult('模型优化超时，请缩短内容后重试。', true)));
}

// Do not read the private configuration just to display connection status.
async function readStatus(id, complete) {
  const ticket = Symbol();
  statusReads.set(id, ticket);
  let result;
  try {
    const { getSettings } = await import('./settings.mjs');
    const settings = await getSettings();
    const { endpoint = '', model = '', storage = '' } = settings;
    const visible = [endpoint, model, storage];
    if (!visible.every(value => typeof value === 'string') ||
        (typeof settings.key === 'string' && settings.key && visible.some(value => value.includes(settings.key)))) throw Error();
    if (endpoint) {
      const url = new URL(endpoint);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error();
    }
    result = structured({
      configured: settings.configured === true, endpoint, model, hasKey: settings.hasKey === true,
      defaultApi: settings.defaultApi === true, editable: false, storage
    });
  } catch {
    result = textResult('无法读取 API 设置，请检查配置后刷新面板。', true);
  }
  if (statusReads.get(id) !== ticket) return;
  statusReads.delete(id);
  send(complete(result));
}

async function useApi(args, signal) {
  const { engine, apiEndpoint, apiModel, ...input } = args;
  const [{ getConfig }, { directOptimize }] = await Promise.all([import('./settings.mjs'), import('./direct.mjs')]);
  if (signal.aborted) return;
  let config;
  try { config = await getConfig(); }
  catch { throw Object.assign(Error(), { publicMessage: '无法读取 API 配置，请检查设置后刷新面板。' }); }
  if (signal.aborted) return;
  // Only the stored configuration determines the destination. The panel sends
  // its last-seen values so stale drafts cannot silently go to a new provider.
  if (apiEndpoint !== config?.endpoint || apiModel !== config?.model) {
    throw Object.assign(Error(), { publicMessage: 'API 地址或模型已变更，请刷新面板后重试。' });
  }
  const hasSecret = value => typeof config.key === 'string' && !!config.key &&
    typeof value === 'string' && value.includes(config.key);
  try {
    const data = await directOptimize(input, { config, signal });
    if (hasSecret(data?.prompt) || hasSecret(data?.direction)) throw Error();
    return data;
  } catch (error) {
    if (hasSecret(error?.publicMessage)) throw Error();
    throw error;
  }
}

async function runOptimization(job, args) {
  let result;
  try {
    const { signal } = job.controller;
    const data = await useApi(args, signal);
    if (!record(data) || Object.keys(data).length !== 2 ||
        ![data.prompt, data.direction].every(value => typeof value === 'string' && value.trim())) {
      throw new Error('Invalid model result');
    }
    result = structured({prompt: data.prompt, direction: data.direction});
  } catch (error) {
    const safe = error instanceof Error && typeof error.publicMessage === 'string' && error.publicMessage.trim();
    result = textResult(safe || '优化未完成，请稍后重试。', true);
  }
  // The same JSON-RPC id may have been reused since cancellation.
  if (active !== job) return;
  active = undefined;
  clearTimeout(job.timer);
  send(job.complete(result));
}

function begin(id, args, complete) {
  if (inputSchema.properties && Object.keys(args).some(key => !Object.hasOwn(optimizeTool.inputSchema.properties, key)))
    return complete(textResult('请求包含不支持的字段。', true));
  if (args.engine !== 'api')
    return complete(textResult('不支持该优化引擎。', true));
  if (![args.apiEndpoint, args.apiModel].every(value => typeof value === 'string' && value.trim()))
    return complete(textResult('缺少 API 地址或模型，请刷新面板后重试。', true));
  if (active) return complete(textResult('已有优化正在进行，请稍后重试。', true));
  const job = { id, complete, controller: new AbortController() };
  active = job;
  // Leave headroom before Codex's default 60-second tool timeout.
  job.timer = setTimeout(() => cancel(job, true), 55_000);
  // Do not await here. The transport must keep reading notifications and pings.
  void runOptimization(job, args);
}

let localPage;
async function settingsPage() {
  if (!localPage) {
    const job = import('./web.mjs').then(({startServer})=>startServer({idleMs:900000,draftWriter:null}));
    localPage = job;
    try {
      const page = await job;
      const clear = () => { if (localPage === job) localPage = undefined; };
      page.server.once('close',clear);
      if (stopping) await page.close();
    } catch (error) { localPage = undefined; throw error; }
  }
  const page = await localPage;
  return {url:page.url+'#api'};
}
const utilities = new Map();
async function utility(id, name, args, complete) {
  const controller = new AbortController();
  utilities.set(id,controller);
  let result;
  try {
    const data = name === updateTool.name ?
      await (await import('./updates.mjs')).updateRequest(args,controller.signal) : await settingsPage();
    result = structured(data);
  } catch (error) {
    result = textResult(error?.publicMessage || '操作未完成，请在本机智能面板重试。',true);
  }
  if (utilities.get(id) !== controller) return;
  utilities.delete(id);
  send(complete(result));
}

function handle(message) {
  if (!record(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return failure(null, -32600, 'Invalid Request');
  }
  const { id, method, params = {} } = message;
  if (id === undefined) {
    if (method === 'notifications/cancelled') {
      if (active && params?.requestId === active.id) cancel(active);
      statusReads.delete(params?.requestId);
      utilities.get(params?.requestId)?.abort();
      utilities.delete(params?.requestId);
    }
    return;
  }
  if (!Number.isInteger(id) && typeof id !== 'string') return failure(null, -32600, 'Invalid ID');
  if (active?.id === id || statusReads.has(id) || utilities.has(id)) return failure(null, -32600, 'Duplicate request ID');
  const invalid = (reason = 'Invalid params') => failure(id, -32602, reason);
  const ok = result => ({ jsonrpc: '2.0', id, result });
  if (!record(params) || (params._meta !== undefined && !record(params._meta))) return invalid();

  if (method === 'initialize') {
    if (typeof params.protocolVersion !== 'string' || !record(params.capabilities) ||
        typeof params.clientInfo?.name !== 'string' || typeof params.clientInfo.version !== 'string') {
      return invalid();
    }
    const protocolVersion = legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0];
    legacyInitialized = true;
    return ok({ protocolVersion, serverInfo, capabilities });
  }

  const requested = params._meta?.[protocol];
  const isModern = requested !== undefined || params._meta?.[clientCaps] !== undefined ||
                   method === 'server/discover' || (!legacyInitialized && method !== 'ping');
  if (isModern) {
    if (typeof requested !== 'string' || !record(params._meta?.[clientCaps])) return invalid();
    if (requested !== modern) {
      return failure(id, -32022, 'Unsupported protocol version', {
        requested, supported: [modern, ...legacy]
      });
    }
  }
  function complete(result, cacheable = false) {
    if (!isModern) return ok(result);
    return ok({
      resultType: 'complete',
      _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo },
      ...(cacheable ? { ttlMs: 0, cacheScope: 'private' } : {}),
      ...result
    });
  }

  switch (method) {
    case 'server/discover':
      return complete({ capabilities, supportedVersions: [modern, ...legacy] }, true);
    case 'ping':
      return complete({});
    case 'tools/list':
    case 'resources/list':
    case 'resources/templates/list':
      if (params.cursor !== undefined) return invalid('Unknown cursor');
      if (method === 'tools/list') return complete({ tools }, true);
      if (method === 'resources/list') return complete({ resources }, true);
      return complete({ resourceTemplates: [] }, true);
    case 'resources/read': {
      if (typeof params.uri !== 'string') return invalid();
      const page = resourceByUri.get(params.uri);
      if (!page) return failure(id, isModern ? -32602 : -32002, 'Resource not found');
      try {
        const html = readFileSync(panel, 'utf8');
        // Mark the actual running worker, not just the HTML installed on disk.
        const entry = page === homePage ? 'data-entry="global" ' : '';
        const text = html.replace('<html ', '<html ' + entry + 'data-lens-utilities="1" data-lens-prompt="1" ');
        if (text === html) throw Error('Missing entry marker');
        return complete({ contents: [{ uri: params.uri, mimeType, text, _meta: metadata }] }, true);
      } catch {
        return failure(id, -32603, 'Cannot read the bundled panel/index.html');
      }
    }
    case 'tools/call': {
      if (!tools.some(item => item.name === params.name)) return invalid('Unknown tool');
      const { arguments: args = {} } = params;
      if (!record(args)) return invalid();
      if (params.name === optimizeTool.name) return begin(id, args, complete);
      if (params.name === promptTool.name) {
        try {
          const data = promptRequest(args);
          // Keep preference text out of the host's ordinary text transcript.
          return complete({...textResult(args.op === 'status' ? '已读取优化偏好。' : '已保存优化偏好。'),
            structuredContent: data});
        } catch (error) {
          return complete(textResult(error?.publicMessage || '全局提示词操作失败。', true));
        }
      }
      if (params.name === updateTool.name || (params.name === openSettingsTool.name && !Object.keys(args).length)) {
        if (utilities.size >= 8) return complete(textResult('请求太多，请稍后再试。',true));
        if (active && args.op === 'install') return complete(textResult('请等待优化完成再更新。',true));
        void utility(id,params.name,args,complete);
        return;
      }
      if (Object.keys(args).length > 0) return complete(textResult('此工具不接受参数，请使用 {}。', true));
      if (params.name === statusTool.name) {
        if (statusReads.size >= 30) return complete(textResult('读取设置过于频繁，请稍后重试。', true));
        void readStatus(id, complete);
        return;
      }
      const now = Math.floor(performance.now() / 1000);
      if (now !== second) { second = now; opens = 0; }
      if (++opens > 30) return complete(textResult('打开次数过多，请稍后重试。', true));
      if (params.name === homeTool.name) return complete(textResult('在左侧入口生成和复制提示词。要填入当前草稿，请从目标会话打开 Prompt Lens。'));
      return complete(textResult('请在 Prompt Lens 面板中输入需求。若未显示面板，请运行项目里的「启动智能面板.cmd」或 node mcp/launch.mjs。首次使用请点「配置 API」，panel/index.html 仅提供接入说明。'));
    }
    default:
      return failure(id, -32601, 'Method not found');
  }
}

// Bound a partial frame even when the client never sends a newline. Decode a
// UTF-8 character only after all its bytes arrive, and respect stdout pressure.
const limit = 1024 * 1024;
const utf8 = new TextDecoder('utf-8', { fatal: true });
let stopping = false;
function shutdown() {
  stopping = true;
  statusReads.clear();
  for (const job of utilities.values()) job.abort();
  utilities.clear();
  localPage?.then(page=>page.close()).catch(()=>{});
  if (active) cancel(active);
  stdin.destroy();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
stdout.once('error', shutdown);

function frame(parts, size) {
  if (size > limit) return failure(null, -32600, 'Frame exceeds 1 MiB');
  let message;
  try {
    const line = utf8.decode(Buffer.concat(parts, size));
    if (!line.trim()) return;
    message = JSON.parse(line);
  } catch {
    return failure(null, -32700, 'Parse error');
  }
  return handle(message);
}

try {
  let parts = [];
  let size = 0;
  for await (const chunk of stdin) {
    let start = 0;
    while (start < chunk.length && !stopping) {
      const end = chunk.indexOf(10, start);
      const piece = chunk.subarray(start, end < 0 ? chunk.length : end);
      size += piece.length;
      if (size <= limit) parts.push(piece);
      if (end < 0) break;
      start = end + 1;
      const reply = frame(parts, size);
      parts = [];
      size = 0;
      if (reply) send(reply);
      if (stdout.writableNeedDrain) await once(stdout, 'drain');
    }
  }
} catch {
  // A signal or closed output pipe can interrupt the async input iterator.
  if (!stopping) process.exitCode = 1;
} finally {
  shutdown();
}
