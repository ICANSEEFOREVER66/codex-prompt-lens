// Never take a download target or an API credential from the page.
(() => {
  'use strict';
  const root = document.getElementById('updates');
  const about = document.getElementById('about');
  const api = globalThis.LensAI;
  if (!root || !about || !api) return;
  const node = (tag, text, className) => {
    const el = document.createElement(tag);
    el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  if (api.legacyHost) {
    about.querySelector('.top').after(node('p','Codex 仍在运行旧版服务。请完全退出并重新打开 Codex，再检查更新或更改 API 设置。'));
    return;
  }
  const box = node('div','','updateCard');
  const line = node('div','','updateLine');
  const version = node('strong','Prompt Lens');
  const check = node('button','检查更新','plain');
  const toggle = node('input','');
  toggle.type='checkbox'; toggle.checked=true;
  const label = node('label','','check');
  label.append(toggle,'自动检查');
  const note = node('small','打开面板时检查，每 6 小时复查。仅在你点击后安装。');
  const message = node('div','');
  message.setAttribute('role','status');
  const install = node('button','一键更新','primary');
  const quick = node('button','一键更新','primary');
  const notice = node('span','');
  const dismiss = node('button','稍后','plain');
  line.append(version,check,label);
  box.append(line,note,message,install);
  about.querySelector('.top').after(box);
  root.setAttribute('role','status');
  root.append(notice,quick,dismiss);
  box.hidden = root.hidden = install.hidden = true;
  let target='', muted='', busy=false, started=false, lastPoll=0;
  const valid = s => typeof s === 'string' && /^\d{1,7}\.\d{1,7}\.\d{1,7}$/.test(s);
  const controls = [install,quick,check,toggle,dismiss];
  async function request(op,fields={}) {
    if (busy || !api.available()) return;
    busy=true;
    const poll=op==='poll';
    for (const el of controls) el.disabled=true;
    if (op==='check') message.textContent='正在检查更新…';
    if (op==='install') {
      notice.textContent=message.textContent='正在下载并校验更新包…';
      root.hidden=false;
    }
    try {
      const data = await api.updates({...fields,op});
      if (!valid(data?.current) || typeof data.auto !== 'boolean') throw Error('请重新打开新版面板。');
      version.textContent='Prompt Lens v'+data.current;
      toggle.checked=data.auto;
      if (!data.auto && op!=='check') root.hidden=true;
      if (op==='auto') message.textContent=data.auto?'已开启自动检查。':'已关闭自动检查，仍可手动检查。';
      if (valid(data.latest)) {
        target=data.canInstall && data.available ? data.latest : '';
        const text=String(data.message || '').slice(0,180);
        message.textContent=notice.textContent=text;
        install.hidden=quick.hidden=!target;
        dismiss.hidden=!!data.installed;
        root.hidden=!data.installed && (!data.available || (poll && muted===data.latest));
        if (data.installed) { install.hidden=quick.hidden=true; target=''; }
      }
    } catch (error) {
      if (op==='auto') toggle.checked=!fields.enabled;
      const detail=String(error.message || '暂时无法检查更新。').slice(0,180);
      if (!poll || !target) message.textContent=detail;
      if (op==='install') notice.textContent=detail;
    } finally {
      busy=false;
      for (const el of controls) el.disabled=false;
    }
  }
  function poll() {
    if (!toggle.checked || busy || document.hidden || Date.now()-lastPoll<60000) return;
    lastPoll=Date.now();
    void request('poll');
  }
  function init() {
    if (started || !api.available()) return;
    started=true;
    box.hidden=false;
    request('status').then(poll);
  }
  toggle.onchange=()=>request('auto',{enabled:toggle.checked}).then(()=>{lastPoll=0;poll()});
  check.onclick=()=>{muted='';void request('check')};
  install.onclick=quick.onclick=()=>{if (target) void request('install',{version:target})};
  dismiss.onclick=()=>{muted=target;root.hidden=true};
  document.addEventListener('visibilitychange',()=>{init();poll()});
  window.addEventListener('message',init);
  setInterval(()=>{init();poll()},30*60000);
  init();
})();
