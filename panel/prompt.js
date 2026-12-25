// Only a top-level loopback page may read or write the user's shared preferences.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const trigger = $('promptSettings'), dialog = $('promptDialog');
  const editor = $('globalPrompt'), save = $('promptSave'), reset = $('promptReset');
  const message = $('promptStatus'), close = $('promptClose');
  const service = globalThis.LensAI?.globalPrompt;
  const local = window === parent && location.protocol === 'http:' && location.hostname === '127.0.0.1'
    && document.querySelector('meta[name="lens-token"]') && service;
  if (!local) return;
  trigger.hidden = false;
  let loaded, busy = false;

  function refresh(note = '', error = false) {
    const value = editor.value;
    const changed = loaded && value !== loaded.prompt;
    editor.disabled = busy || !loaded;
    save.disabled = busy || !changed || !value.trim() || value.length > 4000;
    reset.disabled = busy || !loaded || value === loaded.defaultPrompt;
    close.disabled = busy;
    $('promptCount').textContent = value.length + ' / 4000';
    message.textContent = note || (!value.trim() ? '请填写优化提示词。' :
      changed ? '有未保存的修改' : loaded?.customized ? '正在使用自定义提示词' : '正在使用默认提示词');
    message.dataset.error = String(error);
  }
  async function request(op) {
    if (busy) return;
    busy = true;
    refresh(op === 'status' ? '正在读取…' : '正在保存…');
    try {
      loaded = await service(op, op === 'save' ? editor.value : undefined);
      editor.value = loaded.prompt;
      busy = false;
      refresh(op === 'status' ? '' : '已保存，下次优化生效。');
    } catch (error) {
      busy = false;
      refresh(error?.message || '无法更新设置，请重试。', true);
    }
  }
  function open() {
    if (trigger.disabled || dialog.open) return;
    loaded = null;
    editor.value = '';
    dialog.showModal();
    request('status');
  }
  trigger.onclick = open;
  close.onclick = () => { if (!busy) dialog.close(); };
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  dialog.onclose = () => { loaded = null; editor.value = ''; };
  editor.oninput = () => refresh();
  reset.onclick = () => {
    if (!loaded || busy) return;
    editor.value = loaded.defaultPrompt;
    refresh(loaded.customized ? '已填入默认内容，点击保存后生效。' : '');
  };
  save.onclick = () => {
    if (save.disabled || !loaded) return;
    request(editor.value === loaded.defaultPrompt ? 'reset' : 'save');
  };
  if (location.hash === '#prompt') open();
})();
