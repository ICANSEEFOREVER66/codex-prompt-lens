// Load shared preferences on demand. Never put them in the page or chat draft at startup.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const trigger = $('promptSettings'), dialog = $('promptDialog');
  const editor = $('globalPrompt'), save = $('promptSave'), reset = $('promptReset');
  const message = $('promptStatus'), close = $('promptClose');
  const api = globalThis.LensAI;
  const framed = window !== parent;
  let loaded, busy = false, revision = 0;
  if (framed) $('promptPrivacy').textContent = '侧栏编辑通过 Codex 转发，优化时会发给所选模型。请勿填写密钥或私人资料。';

  function refresh(note = '', error = false) {
    const value = editor.value;
    const changed = loaded && value !== loaded.prompt;
    editor.disabled = busy || !loaded;
    save.disabled = busy || !changed || !value.trim() || value.length > 4000;
    reset.disabled = busy || !loaded || value === loaded.defaultPrompt;
    close.disabled = busy && !!loaded;
    $('promptCount').textContent = value.length + ' / 4000';
    message.textContent = note || (!value.trim() ? '请填写优化提示词。' :
      changed ? '有未保存的修改' : loaded?.customized ? '正在使用自定义提示词' : '正在使用默认提示词');
    message.dataset.error = String(error);
  }
  async function request(op) {
    if (busy) return;
    const ticket = ++revision;
    busy = true;
    refresh(op === 'status' ? '正在读取…' : '正在保存…');
    try {
      const data = await api.globalPrompt(op, op === 'save' ? editor.value : undefined);
      if (ticket !== revision || !dialog.open) return;
      loaded = data;
      editor.value = loaded.prompt;
      busy = false;
      refresh(op === 'status' ? '' : '已保存，下次优化生效。');
    } catch (error) {
      if (ticket !== revision || !dialog.open) return;
      busy = false;
      refresh(error?.message || '无法更新设置，请重试。', true);
    }
  }
  function open() {
    if (trigger.disabled || dialog.open) return;
    loaded = null;
    editor.value = '';
    const editable = api?.canEditPrompt();
    $('promptEditor').hidden = !editable;
    $('promptFallback').hidden = !!editable;
    if (!editable) {
      const canLaunch = framed && api?.available() && !api.legacyHost;
      $('promptTip').textContent = canLaunch
        ? '当前服务支持在本机编辑。重启 Codex 加载新版后，也可以直接在侧栏编辑。'
        : framed ? '请完全退出并重新打开 Codex 以连接新版编辑器。也可以运行 Prompt-Lens.cmd，选择 9 编辑全局提示词。'
        : '请在完整安装包中运行 Prompt-Lens.cmd，选择 9，或运行 node mcp/launch.mjs --prompt。';
      $('promptLaunch').hidden = !canLaunch;
      $('promptLinkBox').hidden = true;
      $('promptLinkStatus').textContent = '';
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    if (editable) request('status');
  }
  trigger.onclick = open;
  close.onclick = () => dialog.close();
  dialog.oncancel = e => { if (close.disabled) e.preventDefault(); };
  dialog.onclose = () => {
    ++revision;
    busy = false;
    loaded = null;
    editor.value = $('promptLink').value = '';
  };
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
  if (!framed && location.hash === '#prompt') open();
})();
