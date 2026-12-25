import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { normalizeEndpoint, createSettings } from '../mcp/settings.mjs';
import { createPromptStore } from '../mcp/optimizer.mjs';

const address='https://api.deepseek.com';
const input={endpoint:address,model:'deepseek-flash',key:randomUUID(),defaultApi:true};
function fixture(t) {
  const parent=resolve(tmpdir()),home=mkdtempSync(join(parent,'lens-test-api-'));
  t.after(()=>{
    assert.equal(dirname(home),parent);
    assert.match(basename(home),/^lens-test-api-.{6}$/);
    rmSync(home,{recursive:true,force:true});
  });
  return {home,file:join(home,'prompt-lens','custom-api.json')};
}
test('normalize API targets including DeepSeek, compatible prefixes and loopback',()=>{
  assert.equal(normalizeEndpoint(address),address+'/chat/completions');
  for(const [base,target] of [
    ['https://vendor.invalid','https://vendor.invalid/v1/chat/completions'],
    ['http://127.0.0.1:5678/v1/','http://127.0.0.1:5678/v1/chat/completions'],
    ['https://vendor.invalid/api/v2','https://vendor.invalid/api/v2/chat/completions'],
    ['http://[::1]:5678/chat/completions','http://[::1]:5678/chat/completions']]){
    assert.equal(normalizeEndpoint(base),target);
    assert.equal(normalizeEndpoint(target),target);
  }
  for(const bad of [null,'file:///x','http://external.invalid/v1','https://u:p@host.invalid','https://host.invalid/?key=test',
    'https://host.invalid/#frag','https://host.invalid/v1/responses','https://host.invalid/v1/messages','data:text/html,hello']){
    assert.throws(()=>normalizeEndpoint(bad));
  }
});
test('memory mode does not persist, expose or forward the key to another address',async t=>{
  const {home,file}=fixture(t);
  const store=createSettings({home,persistent:false});
  const saved=await store.save(input);
  assert.ok(saved.hasKey && saved.defaultApi && saved.configured);
  assert.ok(!JSON.stringify(saved).includes(input.key));
  assert.equal(await store.getConfig().then(c=>c.key),input.key);
  await store.save({...input,key:'',model:'other'});
  assert.equal((await store.getConfig()).key,input.key);
  await assert.rejects(store.save({...input,endpoint:'https://next.invalid/v1',key:''}));
  await assert.rejects(store.save({...input,model:'bad\nmodel'}));
  await assert.rejects(store.save({...input,endpoint:address+'/'+input.key}));
  await store.save({...input,endpoint:'http://localhost:3020/v1',key:''});
  assert.equal((await store.getConfig()).key,'');
  assert.equal(existsSync(file),false);
  assert.equal((await store.clear()).configured,false);
  await assert.rejects(store.getConfig());
});
test('persistent store binds the protected key to its destination, never stores on protection failure',async t=>{
  const {home,file}=fixture(t);
  const crypt=async (s,encrypt)=>encrypt?Buffer.from(s).toString('base64'):Buffer.from(s,'base64').toString();
  const broken=createSettings({home,persistent:true,crypt:async()=>{throw Error('private');}});
  await assert.rejects(broken.save(input),error=>!!error.publicMessage && !error.message.includes('private'));
  assert.equal(existsSync(file),false);
  const store=createSettings({home,persistent:true,crypt});
  await store.save(input);
  const data=JSON.parse(readFileSync(file,'utf8'));
  data.endpoint='https://other.invalid/v1/chat/completions';
  writeFileSync(file,JSON.stringify(data));
  await assert.rejects(store.getConfig());
  await store.clear();
  assert.equal(existsSync(file),false);
});
test('Windows protects a throwaway secret and restores it from a fresh instance',{skip:process.platform!=='win32'},async t=>{
  const {home,file}=fixture(t);
  const store=createSettings({home});
  await store.save(input);
  assert.equal(readFileSync(file,'utf8').includes(input.key),false);
  assert.equal((await createSettings({home}).getConfig()).key,input.key);
  const cli=fileURLToPath(new URL('../mcp/api-cli.mjs',import.meta.url));
  const result=spawnSync(process.execPath,[cli,'--status'],{encoding:'utf8',windowsHide:true,env:{...process.env,CODEX_HOME:home}});
  assert.equal(result.status,0);
  assert.deepEqual(JSON.parse(result.stdout),{configured:true,endpoint:address+'/chat/completions',model:input.model});
  await store.clear();
});

test('explicit skill API command checks the saved endpoint and sends the draft with its global preference',{skip:process.platform!=='win32'},async t=>{
  const {home}=fixture(t);
  const globalPrompt = '保留原话。';
  createPromptStore({home}).save(globalPrompt);
  const store=createSettings({home});
  const reqs=[];
  const server=createServer(async (req,res)=>{
    const parts=[];
    for await (const chunk of req) parts.push(chunk);
    reqs.push(JSON.parse(Buffer.concat(parts).toString()));
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify({choices:[{message:{content:'按顺序归纳结论。'},finish_reason:'stop'}]}));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const {endpoint,model}=await store.save({endpoint:'http://127.0.0.1:'+server.address().port,model:'mock',defaultApi:false,key:''});
  const cli=fileURLToPath(new URL('../mcp/api-cli.mjs',import.meta.url));
  async function run(apiEndpoint) {
    const child=spawn(process.execPath,[cli],{windowsHide:true,env:{...process.env,CODEX_HOME:home}});
    const data=[];
    child.stdout.on('data',chunk=>data.push(chunk));
    child.stdin.end(JSON.stringify({apiEndpoint,apiModel:model,text:'归纳结论',direction:'balanced',strength:'light'}));
    const [code]=await once(child,'close');
    return {code,text:Buffer.concat(data).toString().trim()};
  }
  assert.equal((await run(endpoint+'/wrong')).code,1);
  assert.deepEqual(await run(endpoint),{code:0,text:'按顺序归纳结论。'});
  assert.equal(reqs.length,1);
  assert.deepEqual(JSON.parse(reqs[0].messages[1].content),{text:'归纳结论',direction:'balanced',strength:'light',globalPrompt});
});
