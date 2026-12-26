import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createUpdates, currentVersion, updateFiles, updateRequest } from '../mcp/updates.mjs';

const sha = data => createHash('sha256').update(data).digest('hex');
const prefix = 'skills/prompt-lens/';
const repo = 'https://api.github.com/repos/ICANSEEFOREVER66/codex-prompt-lens/releases';
const next = '2.10.0';
const read = path => fs.readFileSync(path,'utf8');

function bundle(version) {
  const files = updateFiles.map(name => {
    const content = ({
      'mcp/server.mjs': "// ui://prompt-lens/panel-v14.html\nconst serverInfo = {version:'" + version + "'};",
      'mcp/updates.mjs': "export const currentVersion = '" + version + "';\n",
      [prefix + 'agents/openai.yaml']: 'policy:\n  allow_implicit_invocation: false\n'
    })[name] || 'content of ' + name + ' v' + version;
    return { name, content, sha256:sha(content) };
  });
  return { format:1, product:'codex-prompt-lens', version, files };
}
function fixture(t, {withUI = true, withSkill = true, rename} = {}) {
  const home = fs.mkdtempSync(join(tmpdir(),'test-lens-update-'));
  t.after(() => fs.rmSync(home, { recursive:true,force:true }));
  const codex = join(home,'.codex');
  const base = join(codex,'prompt-lens');
  const ui = join(base,'ui');
  const root = join(home,'.agents','skills','prompt-lens');
  const before = new Map();
  function put(file, text) {
    fs.mkdirSync(dirname(file),{ recursive:true });
    fs.writeFileSync(file,text);
    before.set(file,text);
    return sha(text);
  }
  const panel = {}, hashes = {};
  for (const {name,content} of bundle(currentVersion).files) {
    if (name.startsWith(prefix)) {
      if (!withSkill) continue;
      const file = name.slice(prefix.length);
      hashes[file] = put(join(root,file),content.replace('allow_implicit_invocation: false','allow_implicit_invocation: true'));
    } else if (withUI) panel[name] = put(join(ui,name),content);
  }
  const settings = {mode:'active',direction:'custom',custom:'只改指定内容'};
  if (withUI) put(join(ui,'panel.json'), JSON.stringify(panel));
  if (withSkill) {
    hashes['preferences.json'] = put(join(root,'preferences.json'), JSON.stringify(settings));
    put(join(base,'install.json'),JSON.stringify({version:1,root,settings,hashes,hook:{group:{}}}));
  }
  put(join(base,'custom-api.json'),'private configuration marker');
  put(join(base,'sidebar.enabled'),'leave alone');
  put(join(codex,'AGENTS.md'),'unchanged');
  put(join(codex,'hooks.json'),'{}');
  const calls = [];
  const mock = {
    time:10000000, version:next, body:bundle(next), details:{}, asset:{},
    async request(url,opts) {
      assert.equal(opts.redirect,'manual');
      assert.equal(opts.credentials,'omit');
      assert.equal(opts.body,undefined);
      calls.push(url);
      const data = Buffer.from(JSON.stringify(mock.body));
      if (url === repo + '/latest') {
        if (mock.offline) throw Error('private upstream error');
        return new Response(JSON.stringify({
          tag_name:'v' + mock.version, draft:false, prerelease:false,
          assets:[{ name:'prompt-lens-update-v' + mock.version + '.json', state:'uploaded', id:123,
            digest:'sha256:' + sha(data), size:data.length, ...mock.asset }], ...mock.details
        }));
      }
      if (url === repo + '/assets/123') {
        return new Response(null, { status:302,headers:{ location:mock.redirect || 'https://release-assets.githubusercontent.com/object' } });
      }
      assert.equal(url,'https://release-assets.githubusercontent.com/object');
      return new Response(data);
    }
  };
  const make = () => createUpdates({home,codex,fetcher:mock.request,now:()=>mock.time,rename});
  function unchanged() {
    for (const [file,contents] of before) assert.equal(read(file),contents);
  }
  return {make,api:make(),base,ui,root,home,codex,mock,calls,unchanged,before};
}

test('stable checks are coalesced, cached across processes, forceable and resilient offline', async t => {
  const f = fixture(t);
  const [a,b] = await Promise.all([f.api.check(), f.api.check()]);
  assert.deepEqual(a,b);
  assert.equal(a.current,currentVersion);
  assert.equal(a.latest,next);
  assert.equal(a.canInstall,true);
  assert.equal(a.available,true);
  assert.deepEqual(await f.make().check(),a);
  assert.deepEqual(f.calls,[repo + '/latest']);
  await f.api.check({force:true});
  assert.equal(f.calls.length,2);
  f.mock.time += 6 * 3600000;
  f.mock.offline = true;
  await assert.rejects(f.api.check(), /连接更新服务/);
  await assert.rejects(f.make().check(), /连接更新服务/);
  assert.equal(f.calls.length,3);
  f.mock.time += 30 * 60000;
  f.mock.offline = false;
  f.mock.version = '2.5.0';
  assert.equal((await f.api.check()).available,false);
  assert.equal(f.calls.length,4);
  f.unchanged();
});

test('download only on install and upgrade managed files without changing secrets or active mode', async t => {
  const f = fixture(t);
  const result = await f.api.install({version:next});
  assert.equal(result.installed,true);
  assert.equal(result.current,next);
  assert.deepEqual(f.calls,[repo+'/latest',repo+'/assets/123','https://release-assets.githubusercontent.com/object']);
  assert.deepEqual(f.make().installedPanel(), {dir:f.ui,version:next});
  assert.equal((await f.make().check()).available,false);
  assert.equal((await f.api.check()).current,next);
  assert.equal(f.calls.length,3);
  for (const file of ['custom-api.json','sidebar.enabled']) {
    assert.equal(read(join(f.base,file)),f.before.get(join(f.base,file)));
  }
  for (const file of ['AGENTS.md','hooks.json']) {
    assert.equal(read(join(f.codex,file)),f.before.get(join(f.codex,file)));
  }
  const state = JSON.parse(read(join(f.base,'install.json')));
  assert.equal(state.skillVersion,next);
  assert.deepEqual(state.hook,{group:{}});
  assert.equal(read(join(f.root,'preferences.json')),JSON.stringify(state.settings));
  assert.match(read(join(f.root,'agents/openai.yaml')), /allow_implicit_invocation: true/);
  for (const [name,hash] of Object.entries(state.hashes)) assert.equal(sha(read(join(f.root,name))),hash);
  const backups = join(f.base,'backups');
  const old = join(backups,fs.readdirSync(backups)[0]);
  assert.equal(read(join(old,'ui/panel.json')), f.before.get(join(f.ui,'panel.json')));
  await assert.rejects(f.api.install({version:next}));
});

test('panel-only and skill-only installs remain separate and unmanaged files are untouched', async t => {
  for (const withSkill of [true,false]) {
    const f = fixture(t,{withSkill,withUI:!withSkill});
    await f.api.install({version:next});
    assert.equal((await f.api.check()).current,next);
    assert.equal(fs.existsSync(f.ui),!withSkill);
    assert.equal(fs.existsSync(f.root),withSkill);
  }
  const f = fixture(t,{withSkill:false,withUI:false});
  assert.equal((await f.api.check()).canInstall,false);
  await assert.rejects(f.api.install({version:next}));
  f.unchanged();
});

test('reject drafts, prereleases, malformed tags, stale UI and missing official digests', async t => {
  const f = fixture(t);
  for (const details of [{draft:true},{prerelease:true},{tag_name:'v2.9.1-beta'},{tag_name:'v2.09.1'}]) {
    f.mock.details = details;
    await assert.rejects(f.api.check({force:true}));
  }
  f.mock.details = {};
  await assert.rejects(f.api.install({version:'2.8.0'}));
  for (const asset of [{digest:null},{size:3*1024*1024},{state:'pending'}]) {
    f.mock.asset = asset;
    assert.equal((await f.api.check({force:true})).canInstall,false);
    await assert.rejects(f.api.install({version:next}));
  }
  assert.ok(f.calls.every(url => url === repo + '/latest'));
  f.unchanged();
});

test('reject foreign or credential-bearing redirects and invalid lengths and digests', async t => {
  const f = fixture(t);
  for (const dest of ['https://untrusted.invalid/', 'https://user@objects.githubusercontent.com/', 'http://objects.githubusercontent.com/']) {
    f.mock.redirect = dest;
    await assert.rejects(f.api.install({version:next}), /校验失败/);
    assert.equal(f.calls.at(-1), repo + '/assets/123');
  }
  f.mock.redirect = null;
  for (const asset of [{size:10},{digest:'sha256:' + '0'.repeat(64)}]) {
    f.mock.asset = asset;
    await assert.rejects(f.api.install({version:next}), /校验失败/);
  }
  f.unchanged();
});

test('reject path substitution, duplicate files, hash mismatch, mismatched versions', async t => {
  const f = fixture(t);
  for (const mutate of [
    b => b.files[0].name = '../custom-api.json',
    b => b.files[0] = b.files[1],
    b => b.files.pop(),
    b => b.files[2].content += 'edited',
    b => b.version = '3.0.0',
    b => b.files[0] = bundle('3.0.0').files[0]
  ]) {
    f.mock.body = bundle(next);
    mutate(f.mock.body);
    await assert.rejects(f.api.install({version:next}), /校验失败/);
    f.unchanged();
  }
});

test('refuse manual edits and hard links before network or mutation', async t => {
  const f = fixture(t);
  const path = join(f.root,'SKILL.md');
  fs.writeFileSync(path,'user edit');
  await assert.rejects(f.api.install({version:next}),/安装记录/);
  assert.equal(read(path),'user edit');
  fs.writeFileSync(path,f.before.get(path));
  fs.linkSync(path,join(f.home,'another'));
  await assert.rejects(f.api.install({version:next}),/安装记录/);
  assert.equal(f.calls.length,0);
  f.unchanged();
});

test('a late write failure rolls back all earlier changes, including the panel manifest', async t => {
  let writes = 0;
  const f = fixture(t, {rename(tmp,file) {
    if (file.endsWith('install.json')) throw Error('simulated lock');
    writes++;
    fs.renameSync(tmp,file);
  }});
  await assert.rejects(f.api.install({version:next}), /已保留旧版/);
  assert.ok(writes > 5);
  f.unchanged();
  assert.ok(!fs.existsSync(join(f.base,'.update-lock')));
});


test('only an explicit user install can write an update, opt-out persists across processes',async t=>{
  const f=fixture(t);
  const ask=(args,service=f.api)=>updateRequest(args,undefined,service);
  assert.equal((await ask({op:'status'})).auto,true);
  assert.equal((await ask({op:'auto',enabled:false})).auto,false);
  assert.equal((await ask({op:'poll'},f.make())).auto,false);
  assert.equal(f.calls.length,0);
  for(const args of [{op:'auto',enabled:'true'},{op:'check',url:'https://example.invalid'},
      {op:'install',version:next,extra:true},{op:'install'},{op:'install',version:'main'}]) {
    await assert.rejects(ask(args),err=>err.status===400);
  }
  assert.equal((await ask({op:'check'})).canInstall,true);
  assert.equal(f.calls.length,1);
  f.unchanged();
  assert.equal((await ask({op:'auto',enabled:true})).auto,true);
  assert.equal((await ask({op:'poll'},f.make())).latest,next);
  assert.equal(f.calls.length,1);
  assert.equal((await ask({op:'install',version:next})).installed,true);
  assert.equal((await ask({op:'check'})).available,false);
});

test('check explains network failures and a manual retry replaces the cached error', async t=>{
  const f=fixture(t);
  const get=()=>createUpdates({home:f.home,codex:f.codex,now:()=>f.mock.time,fetcher:async()=>{
    throw Object.assign(Error('private endpoint'),{cause:{code:'EAI_AGAIN'}});
  }});
  fs.writeFileSync(join(f.base,'update-cache.json'),JSON.stringify({checkedAt:f.mock.time,error:true}));
  await assert.rejects(get().check(),/解析 GitHub/);
  await assert.rejects(f.make().check(),/解析 GitHub/);
  assert.equal(f.calls.length,0);
  assert.doesNotMatch(read(join(f.base,'update-cache.json')),/private endpoint/);
  assert.equal((await f.api.check({force:true})).latest,next);
  assert.equal((await f.make().check()).latest,next);
  assert.equal(f.calls.length,1);
});

test('safe diagnostics for proxy, timeout, rate limit and a failed asset download',async t=>{
  const f=fixture(t);
  for(const [code,expected] of [['LENS_PROXY_CONFIG',/代理/],['LENS_PROXY_NODE',/Node.js/],
     ['UND_ERR_CONNECT_TIMEOUT',/超时/],['ECONNREFUSED',/系统代理/],['CERT_HAS_EXPIRED',/安全连接/]]) {
    const fail=async()=>{throw Object.assign(Error('private proxy'),{code});};
    const api=createUpdates({home:f.home,codex:f.codex,fetcher:fail});
    await assert.rejects(api.check({force:true}),expected);
    const asset=createUpdates({home:f.home,codex:f.codex,fetcher:(url,opts)=>
      url===repo+'/latest'?f.mock.request(url,opts):fail()});
    await assert.rejects(asset.install({version:next}),expected);
  }
  for(const status of [429,403]){
    const api=createUpdates({home:f.home,codex:f.codex,fetcher:async()=>new Response('private info',
      {status,headers:{'x-ratelimit-remaining':'0'}})});
    await assert.rejects(api.check({force:true}),/限制了请求次数/);
  }
  f.unchanged();
});
