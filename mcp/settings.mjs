import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';

function problem(message) { return Object.assign(new Error(message),{publicMessage:message}); }
function loopback(url) { return ['127.0.0.1','[::1]','localhost'].includes(url.hostname); }
export function normalizeEndpoint(raw) {
  const bad = () => problem('请输入 HTTPS 接口地址，不含账号、参数或密钥。只有本机回环地址可用 HTTP。');
  if (typeof raw !== 'string' || !raw.trim() || raw.length>1500 || /[?#\\\s@\u0000-\u001f\u007f]/.test(raw.trim())) throw bad();
  let url;
  try { url = new URL(raw.trim()); } catch { throw bad(); }
  if (url.username || url.password || !url.hostname || !/^https?:\/\//i.test(raw.trim()) ||
      !(url.protocol==='https:' || (loopback(url) && url.protocol==='http:'))) throw bad();
  const path = url.pathname.replace(/\/+$/,'') || (url.origin === 'https://api.deepseek.com' ? '' : '/v1');
  if (/\/(responses|messages|completions)$/i.test(path) && !path.endsWith('/chat/completions'))
    throw problem('这里需要 OpenAI 兼容的 Chat Completions 接口地址。');
  url.pathname = path.endsWith('/chat/completions') ? path : path+'/chat/completions';
  if (url.href.length>1500) throw bad();
  return url.href;
}

// Bind the secret to the normalized upstream address. Metadata may be displayed,
// the plaintext key is never part of status messages or command-line arguments.
const vaultError = () => problem('无法使用当前 Windows 账户保护或读取密钥，请在本机重新设置。');
function dpapi(value, encrypt) {
  const action = encrypt ? 'Protect' : 'Unprotect';
  const code = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())',
    '$bytes=[System.Security.Cryptography.ProtectedData]::'+action+'($bytes,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Out.Write([Convert]::ToBase64String($bytes))'
  ].join(';');
  return new Promise((accept,reject)=>{
    const exe = join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const child = spawn(exe,['-NoProfile','-NonInteractive','-Command',code],{
      windowsHide:true,shell:false,stdio:['pipe','pipe','ignore'],timeout:12000
    });
    let output='';
    child.stdout.setEncoding('ascii').on('data',chunk=>{
      output+=chunk;
      if (output.length>64000) child.kill();
    });
    child.on('error',()=>reject(vaultError()));
    child.stdin.on('error',()=>reject(vaultError()));
    child.on('close',exit=>{
      if (exit!==0 || !/^[a-zA-Z0-9+/]+=*$/.test(output)) return reject(vaultError());
      accept(encrypt ? output : Buffer.from(output,'base64').toString('utf8'));
    });
    child.stdin.end(encrypt ? Buffer.from(value,'utf8').toString('base64') : value);
  });
}

const badRecord = () => problem('自定义 API 设置无效，请检查本机设置。');
const field = key => typeof key==='string' && key.length <= 8192 && !/[^\x21-\x7e]/.test(key);
function modelName(s) {
  if (typeof s!=='string' || !s.trim() || s.length>250 || /[\x00-\x1f\x7f]/.test(s))
    throw problem('请输入有效的模型名称，最多 250 个字符。');
  return s.trim();
}

// Only Windows persists credentials. On other systems the key stays in the
// requesting server process; no fallback writes plaintext to a file.
export function createSettings({
  home=resolve(process.env.CODEX_HOME || join(homedir(),'.codex')),
  persistent=process.platform==='win32', crypt=dpapi
}={}) {
  const dir=join(home,'prompt-lens'), file=join(dir,'custom-api.json');
  const storage=persistent ? '密钥由 Windows 当前账户加密保存，清除设置可删除。'
    : '设置只在本次本机服务内有效，关闭后清除。';
  let memory=null, cache=null;
  function inspect() {
    for(const path of [home,dir]){
      const s=fs.lstatSync(path,{throwIfNoEntry:false});
      if(s && !s.isDirectory()) throw badRecord();
    }
    const info=fs.lstatSync(file,{throwIfNoEntry:false});
    if(info && (!info.isFile() || info.nlink!==1 || info.size>65536)) throw badRecord();
    return info;
  }
  function read() {
    if(!persistent) return memory;
    try {
      if(!inspect()) {cache=null;return null;}
      const data=JSON.parse(fs.readFileSync(file,'utf8'));
      if(data?.version!==1 || Object.keys(data).length!==5 || normalizeEndpoint(data.endpoint)!==data.endpoint ||
          modelName(data.model)!==data.model || typeof data.defaultApi!=='boolean' ||
          typeof data.sealed!=='string' || !/^(?:[A-Za-z0-9+/]+=*)?$/.test(data.sealed) ||
          (!data.sealed && !loopback(new URL(data.endpoint)))) throw badRecord();
      return data;
    } catch {throw badRecord();}
  }
  function write(data) {
    if(!persistent) {memory=data;return;}
    const tmp=join(dir,'api-'+randomUUID()+'.tmp');
    try {
      const found=inspect();
      if(!data) {
        if(found) fs.unlinkSync(file);
        return;
      }
      fs.mkdirSync(dir,{recursive:true,mode:0o700});
      fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx',mode:0o600});
      fs.renameSync(tmp,file);
    } catch {throw problem('无法更改本机 API 配置，请检查账户与目录权限。');}
    finally {try {fs.unlinkSync(tmp);} catch { /* moved or absent */ }}
  }
  const status=entry=>({configured:!!entry,endpoint:entry?.endpoint||'',model:entry?.model||'',
    hasKey:!!entry?.sealed,defaultApi:!!entry?.defaultApi,editable:true,storage});
  async function getSettings() { return status(read()); }
  async function getConfig() {
    const entry=read();
    if(!entry) throw problem('请先在智能面板中设置自定义 API。');
    const {endpoint,model,sealed}=entry;
    if(!sealed) return {endpoint,model,key:''};
    if(!persistent) return {endpoint,model,key:sealed};
    if(cache?.sealed!==sealed || cache?.endpoint!==endpoint) {
      try {
        const plain=JSON.parse(await crypt(sealed,false));
        if(plain.endpoint!==endpoint || !field(plain.key) || !plain.key) throw vaultError();
        cache={endpoint,sealed,key:plain.key};
      } catch {throw vaultError();}
    }
    return {endpoint,model,key:cache.key};
  }
  async function save(input) {
    if(!input || typeof input!=='object' || Array.isArray(input) ||
        Object.keys(input).some(k=>!['endpoint','model','key','defaultApi'].includes(k)) ||
        typeof input.defaultApi!=='boolean') throw badRecord();
    const endpoint=normalizeEndpoint(input.endpoint),model=modelName(input.model);
    const key=input.key??'';
    if(!field(key) || (key && (model.includes(key) || endpoint.includes(key))))
      throw problem('请检查密钥。只能在密钥栏填写，不要将密钥写入地址或模型名。');
    const old=read();
    let sealed='';
    if(key) {
      try {sealed=persistent ? await crypt(JSON.stringify({endpoint,key}),true) : key;}
      catch {throw vaultError();}
    } else if(old?.endpoint===endpoint) {
      sealed=old.sealed;
    } else if(!loopback(new URL(endpoint))){
      throw problem('首次配置或更换接口地址后，请填写该接口的密钥。');
    }
    const entry={version:1,endpoint,model,sealed,defaultApi:input.defaultApi};
    write(entry);
    cache=key && persistent ? {sealed,endpoint,key} : null;
    return status(entry);
  }
  async function clear() {write(null);cache=null;return status(null);}
  return {getSettings,getConfig,save,clear};
}
export const settings = createSettings();
export const {getSettings,getConfig} = settings;
