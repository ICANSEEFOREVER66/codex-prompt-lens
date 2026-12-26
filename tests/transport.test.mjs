import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransport, createUpdateTransport } from '../mcp/transport.mjs';
import { directOptimize, testConnection } from '../mcp/direct.mjs';

const host = 'https://api.deepseek.com';
const endpoint = host + '/chat/completions';
const config = { endpoint, model: 'deepseek-flash', key: 'test-only' };
const draft = { text: '整理原话', direction: 'auto', strength: 'light', custom: '' };
const promptStore = {status: () => ({prompt:'测试规则'})};
const proxy = 'http://127.0.0.1:8123';
const fail = async () => { throw Error('unexpected route'); };
const transport = opts => createTransport({
  windows: true, lookup: async () => proxy, direct: fail, tunnel: fail, version: '24.14.0', ...opts
});

test('Windows DeepSeek checks and stream share one route lookup, without sending drafts to the resolver', async () => {
  const calls = [];
  let count = 0, firstAgent;
  const fetchImpl = transport({
    lookup: async (...args) => { count++; assert.deepEqual(args, []); return proxy; },
    tunnel: async (url, opts, agent) => {
      firstAgent ??= agent;
      assert.equal(firstAgent, agent);
      assert.equal(agent.options.proxyEnv.HTTPS_PROXY, proxy + '/');
      assert.equal(opts.headers.Authorization, 'Bearer test-only');
      calls.push([opts.method, url]);
      if (opts.method === 'GET') {
        assert.equal(opts.body, undefined);
        return Response.json(url.endsWith('/models') ? { data: [{id:config.model}] } : {is_available:true});
      }
      assert.equal(JSON.parse(opts.body).model,config.model);
      return new Response('data: {"choices":[{"delta":{"content":"整理原话。"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    }
  });
  assert.match((await testConnection({ config, fetchImpl })).message, /余额可用/);
  assert.equal((await directOptimize(draft,{config,fetchImpl,promptStore})).prompt, '整理原话。');
  assert.equal(count, 1);
  assert.deepEqual(calls, [['GET',host+'/models'],['GET',host+'/user/balance'],['POST',endpoint]]);
});

test('non-Windows, other API providers, loopback and Windows bypass rules preserve normal fetch',async () => {
  const direct = async url => url;
  const normal = transport({ lookup:fail, direct });
  for(const url of ['http://127.0.0.1:9812/v1', 'https://other.invalid',host+'.invalid/',host+':8888/models']) {
    assert.equal(await normal(url,{}),url);
  }
  assert.equal(await transport({ windows:false, lookup:fail, direct })(endpoint,{}),endpoint);
  assert.equal(await transport({ lookup:async()=>null, direct })(endpoint,{}),endpoint);
});

test('unsupported runtimes and unusable proxy settings fail safely before forwarding the request',async () => {
  for(const value of ['https://name:pass@proxy.invalid', 'socks5://proxy.invalid', 'http://proxy.invalid/path',
      'bad', 'http://proxy.invalid/?data=private']) {
    const fetchImpl = transport({ lookup:async()=>value });
    await assert.rejects(testConnection({config,fetchImpl}), e => /系统代理/.test(e.publicMessage) && !e.message.includes(value));
  }
  for(const version of ['18.19.0','20.20.0','22.20.0','23.0.0','24.4.1']) {
    await assert.rejects(directOptimize(draft,{config,promptStore,fetchImpl:transport({ version })}),/Node\.js/);
  }
});

test('a failed tunnel does not replay a generation and refreshes the route on the next user request',async () => {
  let tunnels = 0, lookups = 0, direct = 0;
  const fetchImpl = transport({
    lookup:async()=>++lookups === 1 ? proxy : null,
    tunnel:async()=>{ tunnels++; throw Object.assign(Error('hidden'),{code:'ECONNREFUSED'}); },
    direct:async()=>{direct++; return 'direct';}
  });
  await assert.rejects(directOptimize(draft,{config,fetchImpl,promptStore}),/连接被拒绝/);
  assert.deepEqual([tunnels,lookups,direct],[1,1,0]);
  assert.equal(await fetchImpl(endpoint,{}),'direct');
  assert.deepEqual([tunnels,lookups,direct],[1,2,1]);
});

test('cancellation during proxy lookup stops before starting a tunnel',async () => {
  const controller = new AbortController();
  const run = transport({lookup:async()=>{controller.abort(); return proxy;}});
  await assert.rejects(run(endpoint,{signal:controller.signal}),{name:'AbortError'});
});

test('update proxy resolution is isolated per trusted origin and excludes signed paths',async()=>{
  const origins=[],agents=[];
  const fetcher=createUpdateTransport({
    windows:true,version:'24.5.0',
    lookup:async (...args)=>{origins.push(args);return args[0].includes('objects.') ? null : proxy;},
    direct:async()=> 'direct',
    tunnel:async(url,opts,agent)=>{agents.push(agent);return 'proxy';}
  });
  const api='https://api.github.com';
  const assets='https://release-assets.githubusercontent.com';
  const objects='https://objects.githubusercontent.com';
  for(const url of [api+'/repos/org/repo/releases/latest',api+'/assets/123',assets+'/object?sig=temporary']) {
    assert.equal(await fetcher(url,{}),'proxy');
  }
  assert.equal(await fetcher(objects+'/fallback',{}),'direct');
  for(const url of ['http://api.github.com/','https://api.github.com.other.invalid/','https://me@api.github.com/',host]) {
    await assert.rejects(fetcher(url,{}),{code:'LENS_UPDATE_HOST'});
  }
  assert.deepEqual(origins,[[api],[assets],[objects]]);
  assert.equal(agents[0],agents[1]);
  assert.notEqual(agents[0],agents[2]);
});
