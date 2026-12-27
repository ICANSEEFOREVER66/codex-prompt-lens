(() => {
  'use strict';
  const framed = parent !== window;
  // An older stdio worker can serve a new index.html without its newer tools.
  const legacyHost = framed && document.documentElement.dataset.lensUtilities !== '1';
  const token = !framed && location.protocol === 'http:' && location.hostname === '127.0.0.1'
    && document.querySelector('meta[name="lens-token"]')?.content;
  let hostOrigin = null;
  let sequence = 0;
  function connect(capabilities, origin) {
    if (framed && hostOrigin === null && capabilities?.serverTools && typeof origin === 'string' && origin) {
      hostOrigin = origin;
    }
  }
  const available = () => Boolean(token || hostOrigin);
  const expired = '智能面板连接已断开，请重新运行「启动智能面板.cmd」并打开新页面。';
  const malformed='服务未返回完整的结果，请重试。';
  let current=null;
  async function stream(response, onDelta) {
    const reader=response.body.getReader();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let pending='',size=0;
    try {
      for (;;) {
        const {value,done}=await reader.read();
        if (done) throw Error(malformed);
        size+=value.byteLength;
        if (size>4*1024*1024) throw Error(malformed);
        const lines=(pending+decoder.decode(value,{stream:true})).split('\n');
        pending=lines.pop();
        for (const line of lines) {
          const item=JSON.parse(line);
          if (item.type==='error') throw Error(item.error||malformed);
          if (item.type==='delta' && typeof item.text==='string') onDelta?.(item.text);
          else if (item.type==='done') return {prompt:item.prompt,direction:item.direction};
          else throw Error(malformed);
        }
      }
    } finally {reader.cancel().catch(()=>{});}
  }
  async function localService(args, signal, onDelta, path='/api/optimize') {
    let response, data;
    try {
      response = await fetch(path, {
        method:'POST', cache:'no-store', credentials:'omit', mode:'same-origin', redirect:'error',
        headers:{'Content-Type':'application/json', 'X-Lens-Token':token},
        body:JSON.stringify(args), signal
      });
      if (response.ok && response.headers.get('Content-Type')?.startsWith('application/x-ndjson'))
        return stream(response,onDelta);
      data = await response.json();
    } catch {
      throw Error(signal?.aborted ? '已取消本次优化。' : expired);
    }
    if (!response.ok) throw Error(typeof data?.error === 'string' ? data.error : expired);
    return data;
  }
  function viaHost(args, signal, name="optimize_prompt") {
    return new Promise((resolve, reject) => {
      const id = 'lens-' + Date.now() + '-' + (++sequence);
      const send = msg => parent.postMessage({jsonrpc:'2.0', ...msg}, hostOrigin === 'null' ? '*' : hostOrigin);
      const cleanup = () => {
        clearTimeout(timer);
        window.removeEventListener('message', receive);
        signal?.removeEventListener('abort', cancel);
      };
      function finish(error) {
        cleanup();
        reject(Error(error));
        try { send({method:'notifications/cancelled', params:{requestId:id}}); } catch { /* host closed */ }
      }
      const cancel = () => finish('已取消本次优化。');
      function receive(event) {
        const msg = event.data;
        if (event.source !== parent || event.origin !== hostOrigin ||
            msg?.jsonrpc !== '2.0' || msg.id !== id || msg.method) return;
        cleanup();
        const result = msg.result;
        const body = result?.content?.find?.(item => item.type === 'text')?.text;
        if (msg.error || !result) return reject(Error(name==='lens_prompt'
          ? '未能连接提示词编辑器，请重启 Codex 后再试。' : '会话未能调用优化工具，请重试或运行「启动智能面板.cmd」。'));
        if (result.isError) return reject(Error(body || '本次优化未完成，请重试。'));
        try { resolve(result.structuredContent ?? JSON.parse(body)); }
        catch { reject(Error('未收到有效的提示词，请重试。')); }
      }
      const timeout = name==='api_status' ? 3500 : name==='lens_prompt' ? 10000 : 61000;
      const timeoutNote = name==='lens_prompt' ? '编辑器响应超时，请重新打开并核对已保存的内容。'
        : '会话优化超时，请重试或运行「启动智能面板.cmd」。';
      const timer = setTimeout(() => finish(timeoutNote), timeout);
      signal?.addEventListener('abort', cancel, {once:true});
      window.addEventListener('message', receive);
      try { send({id, method:'tools/call', params:{name, arguments:args}}); }
      catch { cleanup(); reject(Error('会话未连接，请重新打开面板。')); }
    });
  }
  async function configRequest(op,input={}) {
    if(!available() || (!token && op!=='status')) throw Error('请用本机智能面板管理 API 设置。');
    const data=token ? await localService({...input,op},undefined,undefined,'/api/settings')
      : await viaHost({},undefined,'api_status');
    if(typeof data?.configured!=='boolean' || typeof data.model!=='string' || typeof data.endpoint!=='string')
      throw Error('无法读取 API 设置。');
    current=Object.freeze({...data,editable:Boolean(token && data.editable)});
    return current;
  }
  function canTest() {
    return Boolean(token && current?.editable && current.configured && current.hasKey &&
      /^https:\/\/api\.deepseek\.com\/(?:v1\/)?chat\/completions$/.test(current.endpoint));
  }
  async function test() {
    if (!canTest()) throw Error('请先在本机智能面板保存官方 DeepSeek 配置。');
    const data = await localService({
      op:'test', apiEndpoint:current.endpoint, apiModel:current.model
    }, undefined, undefined, '/api/settings');
    if (typeof data?.message !== 'string' || !data.message.trim()) throw Error('未收到有效的连接测试结果。');
    return { message:data.message };
  }
  async function run(args, {signal,onDelta} = {}) {
    if (!available()) throw Error('请先连接提示词优化服务。');
    if (signal?.aborted) throw Error('已取消本次优化。');
    if(args.engine!=='api' || !current?.configured) throw Error('请先配置 API 地址、模型和密钥。');
    args={...args,apiEndpoint:current.endpoint,apiModel:current.model};
    const data = await (token ? localService(args, signal, onDelta) : viaHost(args, signal));
    if (typeof data?.prompt !== 'string' || !data.prompt.trim() || data.prompt.length > 30000 ||
        Object.keys(data).some(key => !['prompt','direction'].includes(key)))
      throw Error('没有收到有效的定向提示词，请重试。');
    return data;
  }
  const canFill = Boolean(token && document.querySelector('meta[name="lens-draft"]')?.content === 'windows');
  async function fill(text, signal) {
    if (!canFill) throw Error('当前面板不支持写入草稿。');
    const reply = await localService({text}, signal, undefined, '/api/draft');
    if (reply?.ok !== true) throw Error('请检查当前草稿，避免重复填入。');
  }
  const canEditPrompt = () => Boolean(token || (hostOrigin && document.documentElement.dataset.lensPrompt === '1'));
  async function globalPrompt(op, prompt) {
    if (!canEditPrompt()) throw Error('请重新打开面板，或在本机智能面板中编辑。');
    const args = op === 'save' ? {op,prompt} : {op};
    const data = token ? await localService(args, undefined, undefined, '/api/prompt')
      : await viaHost(args, undefined, 'lens_prompt');
    if (typeof data?.prompt !== 'string' || typeof data.defaultPrompt !== 'string' ||
        typeof data.customized !== 'boolean') throw Error('全局提示词读取失败，请重新启动智能面板。');
    return data;
  }
  function updates(args) {
    if (!available()) throw Error('请在本机智能面板或 Codex 面板中检查更新。');
    return token ? localService(args,undefined,undefined,'/api/updates')
      : viaHost(args,undefined,'lens_updates');
  }
  async function openSettings() {
    if (!hostOrigin) throw Error('请先连接会话面板。');
    const {url} = await viaHost({},undefined,'open_lens_settings');
    const match = typeof url === 'string' && /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/#api$/.exec(url);
    if (!match || Number(match[1]) > 65535) throw Error('本机设置页地址无效，请重新打开面板。');
    return url;
  }
  globalThis.LensAI = Object.freeze({legacyHost,canEditPrompt,globalPrompt,updates,openSettings,connect,available,run,canTest,test,canFill,fill,
    settings:()=>configRequest('status'), save:input=>configRequest('save',input), clear:()=>configRequest('clear')});
})();
