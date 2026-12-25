(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const original = $('original'), direction = $('direction'), custom = $('custom');
  const engine = $('engine'), strength = $('strength'), feedback = $('feedback');
  const preview = $('confirm'), draft = $('draft'), status = $('status');
  const framed = parent !== window;
  const homePage = document.documentElement.dataset.entry === 'global';
  if (homePage) {
    document.title = 'Prompt Lens';
    document.querySelector('.lead p').textContent = '优化后可直接复制。要填入对话框，请在目标会话右侧打开 Prompt Lens。';
  }
  const aiReady = () => !!globalThis.LensAI?.available?.();
  const localPanel = !framed && location.protocol === 'http:' && location.hostname === '127.0.0.1';
  const apiDialog = $('apiDialog'), endpoint = $('apiEndpoint'), model = $('apiModel'), apiKey = $('apiKey');
  const activate = '请运行「启动智能面板.cmd」或 node mcp/launch.mjs，在本机智能面板中配置 API。';
  let config = null, reading = null, settingsBusy = false, readFailed = false, engineChosen = false;
  let initialized;
  const handshake = new Promise(resolve => { initialized = resolve; });
  const resultText = $('prompt');
  let job = null, round = 0, restoreAuto = false;
  let hostReady = false, origin = null, pending = null, requestId = 1;
  let sample = 0;
  const localFill = localPanel && globalThis.LensAI?.canFill === true;
  const directDraft = () => hostReady || localFill;
  let lastInserted = null;
  function draftHost(result) {
    const info = result.hostInfo, caps = result.hostCapabilities;
    const group = value => !!value && typeof value === 'object' && !Array.isArray(value);
    // Older hosts can support messages but ignore the no-send flag. Restrict
    // one-click drafts to recent date-versioned hosts with both capabilities.
    const match = /^(?:20)?(\d{2})\.(\d{4})\.\d+(?:\.\d+)?$/.exec(info?.version || '');
    return !!match && Number(match[1]+match[2]) >= 261218 &&
      group(caps?.experimental?.['openai/message']) && group(caps?.message?.text);
  }
  const examples = [
    '帮我整理这次会议的记录，只保留决定和待办事项，不要补写没有提到的负责人。',
    '帮我修复登录页连续点击两次提交会发出两次请求的问题，不修改现有接口。',
    '请帮我写一封给老客户的活动邀请信，字数不超过三百字，保留轻松亲切的语气。',
    '请帮我整理这份课堂口述稿，保留老师原话和课堂问答，不要新增讲稿外的内容。'
  ];
  const count = value => Array.from(value).length + ' 字';
  const canEdit = () => localPanel && config?.editable === true;
  function target() {
    if (!config?.configured) return '';
    let host;
    try { host = new URL(config.endpoint).host; } catch { return ''; }
    return host ? host + ' · ' + config.model : '';
  }
  function loadingSettings() {
    return !!reading && engine.value !== 'local' && (engine.value === 'api' || !engineChosen);
  }
  function updateOptimize() {
    $('optimize').disabled = !!job || !!pending || loadingSettings() || (round > 0 && !resultText.value.trim());
  }
  function updateEngine() {
    const local = engine.value === 'local';
    const api = engine.value === 'api';
    const online = !local && aiReady();
    const connecting = !local && !online && framed && origin === null;
    const loading = loadingSettings();
    const ready = online && api && !!target();
    $('connection').textContent = local ? '本地规则' : connecting || loading ? '正在连接'
      : api ? (ready ? 'API 已配置' : 'API 未配置') : online ? 'Codex 已连接' : 'Codex 未连接';
    $('connection').classList.toggle('ready', !loading && (local || (api ? ready : online)));
    updateOptimize();
    $('apiShortcut').hidden = !api || loading || ready || !localPanel;
    $('engineHint').textContent = local ? '仅在本页处理，不调用模型。' : loading ? '正在读取面板设置。'
      : api ? (ready ? '将需求和偏好发送至 ' + target() : connecting ? '正在连接会话面板。'
        : !localPanel ? activate : readFailed ? '无法读取配置，请重新打开 API 设置。' : '请先设置服务地址和模型。')
      : online ? '使用 Codex 额度优化提示词，不执行原任务。'
      : connecting ? '正在检查会话中的 Codex 连接。'
      : '未连接 Codex，可切换到本地规则。';
    $('controls').classList.toggle('local', local);
    $('strengthField').hidden = local;
    $('stepEngine').textContent = local ? '选择方向，在本页处理'
      : !framed && !localPanel ? '离线使用请选择「本地规则」' : '选好引擎和方向，再点优化';
    direction.options[0].hidden = direction.options[0].disabled = local;
    if (local && direction.value === 'auto') {
      restoreAuto = true;
      direction.value = 'balanced';
    } else if (!local && restoreAuto) {
      direction.value = 'auto';
      restoreAuto = false;
    }
  }
  function notice(message = '', fallback = false) {
    $('notice').textContent = message;
    $('noticeBox').hidden = !message;
    $('fallbackLocal').hidden = !fallback;
  }
  function confirmAction(title, detail, action) {
    $('question').textContent = title;
    $('detail').textContent = detail;
    $('accept').onclick = () => { $('permission').close(); action(); };
    $('permission').showModal();
  }
  // Keep only public fields. The key is never restored to the page or included in a prompt.
  function applySettings(data) {
    const { configured, endpoint, model, hasKey, defaultApi, editable, storage } = data;
    config = { configured, endpoint, model, hasKey, defaultApi, editable, storage };
    readFailed = false;
  }
  function readSettings(initial = false) {
    if (reading || settingsBusy || !aiReady() || typeof globalThis.LensAI?.settings !== 'function') return;
    reading = Promise.resolve().then(() => globalThis.LensAI.settings()).then(data => {
      applySettings(data);
      if (initial && !engineChosen && !job && config.defaultApi && target()) engine.value = 'api';
    }).catch(() => {
      config = null;
      readFailed = true;
    }).finally(() => {
      reading = null;
      updateEngine();
      if (apiDialog.open) renderSettings();
    });
    updateEngine();
    if (apiDialog.open) renderSettings();
  }
  function keyHint() {
    const keep = config?.hasKey && config.endpoint === endpoint.value.trim();
    apiKey.placeholder = keep ? '已保存，留空沿用' : '输入 API 密钥';
    $('apiKeyHint').textContent = keep ? '密钥不回显。留空沿用已保存的密钥，填写则替换。'
      : '更换地址需重新填写密钥。本机无鉴权服务可留空。';
  }
  function unchanged() {
    return config && endpoint.value === config.endpoint && model.value === config.model &&
      !apiKey.value && $('apiDefault').checked === config.defaultApi;
  }
  function testStatus(state, message) {
    $('apiTest').setAttribute('aria-busy', String(state === 'loading'));
    $('apiTestStatus').dataset.state = state;
    $('apiTestStatus').textContent = message;
  }
  function resetTest() {
    const supported = !reading && canEdit() && globalThis.LensAI?.canTest?.();
    $('apiTestRow').hidden = !supported;
    $('apiTest').disabled = !supported || settingsBusy || !unchanged();
    $('apiTestHint').textContent = supported && !unchanged()
      ? '请先保存改动，再测试连接。' : '不发送提示词，不生成内容。';
    testStatus('', '');
  }
  function lockSettings(locked) {
    settingsBusy = locked;
    for (const control of apiDialog.querySelectorAll('button, input')) control.disabled = locked;
    if (!locked) $('apiTest').disabled = $('apiTestRow').hidden || !unchanged();
  }
  async function testConnection() {
    if (!apiDialog.open || settingsBusy || reading || !canEdit() ||
        !globalThis.LensAI?.canTest?.() || !unchanged()) return;
    lockSettings(true);
    $('apiError').hidden = true;
    testStatus('loading', '正在测试 DeepSeek 连接…');
    try {
      const result = await globalThis.LensAI.test();
      testStatus('success', result.message);
    } catch (error) {
      testStatus('error', error?.message || '连接测试失败，请稍后重试。');
    } finally {
      lockSettings(false);
    }
  }
  function renderSettings() {
    const editable = !reading && canEdit();
    const saved = config?.configured && !reading;
    apiKey.value = '';
    $('apiFields').hidden = $('apiActions').hidden = !editable;
    $('apiClear').hidden = !editable || !saved;
    $('apiError').hidden = true;
    $('apiStatus').classList.toggle('ready', !!saved);
    $('apiStatus').textContent = reading ? '正在读取设置' : readFailed ? '无法读取配置'
      : saved ? '已保存 · ' + (config.hasKey ? '密钥已保存' : '无密钥') + (config.defaultApi ? ' · 面板默认' : '')
      : '尚未配置';
    $('apiTarget').textContent = saved ? target() : '';
    $('apiTarget').hidden = !saved;
    $('apiStorage').textContent = config?.storage || '';
    $('apiGuide').textContent = reading ? '正在检查本机的 API 配置。'
      : readFailed ? '读取设置失败，请重新打开智能面板后重试。'
      : editable ? '点击优化后，需求和偏好会发送至所选服务。继续优化时还会附上当前结果和反馈。'
      : framed && saved ? '会话面板仅使用已保存的服务。更改配置请打开本机智能面板。'
      : activate;
    if (editable) {
      endpoint.value = config.endpoint || 'https://api.deepseek.com';
      model.value = config.model || 'deepseek-flash';
      $('apiDefault').checked = !!config.defaultApi;
      keyHint();
    }
    resetTest();
  }
  function openSettings() {
    if (job || apiDialog.open) return;
    renderSettings();
    apiDialog.showModal();
    if (!config) readSettings();
  }
  function settingsError(message, field) {
    $('apiError').textContent = message;
    $('apiError').hidden = false;
    field?.focus();
    $('apiError').scrollIntoView({block:'nearest'});
  }
  function loopback(url) {
    return ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  }
  async function writeSettings(remove = false) {
    if (!apiDialog.open || !canEdit() || reading || settingsBusy) return;
    const address = endpoint.value.trim(), modelId = model.value.trim();
    if (!remove) {
      let url;
      try { url = new URL(address); } catch { return settingsError('请填写完整的 API 地址。', endpoint); }
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback(url))) {
        return settingsError('请使用 HTTPS 地址，只有本机回环服务可以使用 HTTP。', endpoint);
      }
      if (url.username || url.password || url.search || url.hash) {
        return settingsError('请移除地址中的账号、密码、查询参数或片段。', endpoint);
      }
      if (!modelId) return settingsError('请填写模型名称。', model);
      if (!loopback(url) && !apiKey.value.trim() && !(config.hasKey && config.endpoint === address)) {
        return settingsError('请为该地址填写 API 密钥。', apiKey);
      }
    }
    lockSettings(true);
    $('apiError').hidden = true;
    try {
      const operation = remove ? globalThis.LensAI.clear() : globalThis.LensAI.save({
        endpoint:address, model:modelId, key:apiKey.value.trim(), defaultApi:$('apiDefault').checked
      });
      apiKey.value = '';
      applySettings(await operation);
      engineChosen = true;
      engine.value = remove ? 'ai' : 'api';
      updateEngine();
      prepareInput();
      renderSettings();
      apiDialog.close();
    } catch {
      settingsError(remove ? '无法清除配置，请重新打开面板后重试。'
        : '保存失败，请检查地址、模型和密钥后重试。');
    } finally {
      apiKey.value = '';
      lockSettings(false);
      resetTest();
    }
  }
  $('apiSettings').onclick = $('apiShortcut').onclick = openSettings;
  $('apiTest').onclick = testConnection;
  $('apiSave').onclick = () => writeSettings();
  $('apiClear').onclick = () => confirmAction('忘记 API 配置？',
    '将清除本机保存的地址、模型和密钥。面板将恢复使用 Codex AI。', () => writeSettings(true));
  endpoint.oninput = keyHint;
  for (const field of [endpoint, model, apiKey, $('apiDefault')]) field.addEventListener('input', resetTest);
  apiDialog.oncancel = event => { if (settingsBusy) event.preventDefault(); };
  apiDialog.onclose = () => { apiKey.value = ''; };
  window.addEventListener('pagehide', () => { apiKey.value = ''; });
  // One editor stays mounted. The original textarea keeps the slot's size,
  // including the user's manual resize, while the preview occupies its bounds.
  const slot = document.querySelector('.textSlot');
  const steps = [...$('steps').children];
  function renderSlot() {
    const busy = !!job, previewing = round > 0, editing = !busy && !previewing;
    const result = previewing && !busy;
    const current = result ? 2 : (busy || original.value.trim() ? 1 : 0);
    steps.forEach((step, index) => {
      if (current === index) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    });
    slot.classList.toggle('covered', !editing);
    slot.setAttribute('aria-busy', String(busy));
    $('editHead').hidden = !editing;
    $('progressHead').hidden = $('busy').hidden = $('stop').hidden = !busy;
    $('resultHead').hidden = $('results').hidden = $('resultActions').hidden = !result;
    $('editorFoot').hidden = $('hint').hidden = previewing;
    $('deep').hidden = !editing;
    $('resultFoot').hidden = !previewing;
    feedback.disabled = busy;
    updateTarget();
    original.disabled = !editing;
  }
  function revealSlot() {
    // Only scroll if the first line is outside a short viewport.
    const {top} = slot.getBoundingClientRect();
    if (top < 0 || top + 32 > window.innerHeight) slot.scrollIntoView({block:'nearest'});
  }
  function invalidate() {
    $('count').textContent = count(original.value);
    $('clear').disabled = !original.value;
    $('customBox').hidden = direction.value !== 'custom';
    notice();
    feedback.value = $('refineNotice').textContent = '';
    round = 0;
    lastInserted = null;
    resultText.value = '';
    renderSlot();
  }
  // A fresh run (or an engine change) uses only the text currently on screen.
  // Promote it before resetting so cancel, failure and retry all keep the new input.
  function prepareInput() {
    if (round) original.value = resultText.value;
    invalidate();
  }
  function returnToEditor() {
    invalidate();
    original.focus({preventScroll:true});
    revealSlot();
  }
  function checked() {
    if (!original.value.trim()) { original.focus(); throw Error('请先输入需求，或点「试用示例」。'); }
    if (direction.value === 'custom' && !custom.value.trim()) { custom.focus(); throw Error('请填写本次优化方向。'); }
    return original.value;
  }
  const seconds = ms => (ms / 1000).toFixed(2) + ' 秒';
  function showResults(result, request) {
    if (typeof result?.prompt !== 'string' || !result.prompt.trim()) {
      throw Error('没有收到定向提示词，请重试。');
    }
    const matched = Array.from(direction.options).find(o => o.value === result.direction);
    const focus = matched?.textContent ?? direction.selectedOptions[0].textContent;
    round++;
    lastInserted = null;
    resultText.value = result.prompt;
    resultText.setSelectionRange(0, 0);
    $('resultMessage').textContent = resultHint();
    $('roundInfo').textContent = request
      ? request.label + ' · 第 ' + round + ' 轮 · ' + focus + ' · ' + strength.selectedOptions[0].textContent
      : '本地规则 · ' + focus;
    $('timing').hidden = !request;
    if (request) {
      const total = performance.now() - request.since;
      $('timing').textContent = '首字 ' + seconds(request.first ?? total) + ' · 总耗时 ' + seconds(total);
    }
    $('refineTarget').hidden = !request?.destination;
    $('refineTarget').textContent = request?.destination
      ? '将需求、偏好、当前结果和反馈发送至 ' + request.destination : '';
    $('nextRound').hidden = !request;
    feedback.value = $('refineNotice').textContent = '';
    if (request) finish();
    renderSlot();
    resultText.scrollTop = 0;
    $('resultTitle').focus({preventScroll:true});
    revealSlot();
  }
  function start(revising) {
    const controller = new AbortController();
    const since = performance.now();
    const label = engine.selectedOptions[0].textContent;
    const destination = engine.value === 'api' ? target() : '';
    $('busyEngine').textContent = label + ' · ';
    $('busyFirst').hidden = true;
    $('elapsed').textContent = '0.0';
    $('busyTitle').textContent = revising ? '正在根据反馈调整' : '正在优化提示词';
    const timer = setInterval(() => {
      $('elapsed').textContent = ((performance.now() - since) / 1000).toFixed(1);
    }, 100);
    job = {controller, timer, revising, since, label, destination, first:null};
    renderSlot();
    $('stop').focus({preventScroll:true});
    revealSlot();
    return job;
  }
  function stream(request, fragment) {
    if (request !== job || typeof fragment !== 'string' || !fragment) return;
    const field = $('streamText');
    if (request.first === null) {
      if (!fragment.trim()) { request.leading=(request.leading || '') + fragment; return; }
      fragment=(request.leading || '') + fragment;
      request.first = performance.now() - request.since;
      $('busyFirst').textContent = '首字 ' + seconds(request.first) + ' · ';
      $('busyFirst').hidden = false;
      $('busyEngine').hidden = true;
      $('busy').classList.add('streaming');
      field.hidden = false;
      field.replaceChildren(document.createTextNode(''));
      field.scrollTop = 0;
    }
    const follow = field.scrollHeight - field.scrollTop - field.clientHeight < 24;
    field.firstChild.appendData(fragment);
    if (follow) field.scrollTop = field.scrollHeight;
  }
  function finish() {
    clearInterval(job.timer);
    $('busyEngine').hidden = false;
    $('busy').classList.remove('streaming');
    $('streamText').hidden = true;
    $('streamText').textContent = '';
    job = null;
  }
  function restore(revising, message, fallback) {
    renderSlot();
    if (revising) {
      $('refineNotice').textContent = message;
      feedback.focus({preventScroll:true});
      $('nextRound').scrollIntoView({block:'nearest'});
    } else {
      notice(message, fallback);
      original.focus({preventScroll:true});
      $('noticeBox').scrollIntoView({block:'nearest'});
    }
  }
  function stop() {
    if (!job) return;
    const {controller, revising} = job;
    finish();
    controller.abort();
    restore(revising, revising ? '已取消，保留上轮结果和反馈。' : '已取消，原始需求已保留。', false);
  }
  async function generate(revising = false) {
    if (job || pending || settingsBusy || $('optimize').disabled ||
        (revising && (!round || $('refine').disabled || $('nextRound').hidden))) return;
    if (!revising && round) prepareInput();
    engineChosen = true;
    notice();
    $('refineNotice').textContent = '';
    if (engine.value === 'api' && !target()) {
      if (!revising) openSettings();
      else $('refineNotice').textContent = '请先复制结果，再取消本轮优化并检查 API 设置。';
      return;
    }
    let text;
    try { text = checked(); }
    catch (error) { notice(error.message); $('noticeBox').scrollIntoView({block:'nearest'}); return; }
    const preference = direction.value === 'custom' ? custom.value : '';
    if (engine.value === 'local') {
      try { showResults(PromptLens.optimize(text, direction.value, preference), false); }
      catch (error) { notice(error.message); }
      return;
    }
    const args = {text, direction: direction.value, custom: preference, strength: strength.value};
    if (engine.value === 'api') args.engine = 'api';
    if (revising) {
      if (!feedback.value.trim()) {
        $('refineNotice').textContent = '请先写下想调整的地方。';
        feedback.focus();
        return;
      }
      args.previous = resultText.value;
      args.feedback = feedback.value;
    }
    const request = start(revising);
    try {
      if (framed && origin === null) {
        await Promise.race([handshake, new Promise(resolve => setTimeout(resolve, 4000))]);
        if (job !== request) return;
      }
      if (!aiReady()) {
        throw Error(framed ? '当前会话未连接 Codex 优化服务，请检查面板配置或使用「启动智能面板.cmd」。'
          : '请运行「启动智能面板.cmd」连接 Codex，或在此页改用本地规则。');
      }
      const result = await globalThis.LensAI.run(args, {
        signal:request.controller.signal, onDelta:fragment => stream(request, fragment)
      });
      // A cancelled response must not replace a later request or the user's edits.
      if (job !== request) return;
      showResults(result, request);
    } catch (error) {
      if (job !== request) return;
      finish();
      const message = error?.message || '本次优化未完成，请重试。';
      restore(revising, revising ? message + ' 上轮结果和反馈已保留。' : message, true);
    }
  }
  const maxResult = 30000; // Same limit as the optimizer's previous-prompt field.
  function payload() {
    const value = resultText.value;
    return $('skip').checked && !value.startsWith('直接执行：') ? '直接执行：\n' + value : value;
  }
  function resultHint() {
    if (!resultText.value.trim()) return '输入新需求，再点「一键优化」。';
    if (resultText.value.length > maxResult) return '内容超过 30000 字符，可复制全文或精简后再使用。';
    if (homePage) return '修改后复制到需要的对话。';
    if (framed && !hostReady) return '当前客户端不支持回填，请直接修改后复制。';
    if (!directDraft()) return '可直接修改。预填新会话会通过桌面链接传递文字，敏感内容请复制。';
    if (lastInserted === payload()) return '已填入，请检查草稿后手动发送。';
    return lastInserted ? '已修改。再次填入将追加到现有草稿。' : '可直接修改，尚未发送。';
  }
  function updateTarget() {
    const ready = directDraft();
    const unavailable = homePage || (framed && !ready);
    const inserting = !!pending;
    const shown = round > 0 && !job;
    const empty = !shown || !resultText.value.trim();
    const invalid = empty || resultText.value.length > maxResult;
    const filled = shown && lastInserted !== null && lastInserted === payload();
    const button = $('adopt');
    const resultStep = ready ? '直接修改，复制或填入对话框' : '直接修改结果，再复制使用';
    if ($('stepResult').textContent !== resultStep) $('stepResult').textContent = resultStep;
    $('versionInfo').textContent = count(resultText.value);
    $('skipLabel').hidden = !shown || unavailable;
    $('skip').disabled = inserting;
    resultText.readOnly = inserting || !shown;
    updateOptimize();
    for (const el of [custom, engine, direction, strength, $('apiSettings'), $('apiShortcut'), $('promptSettings'), $('clearResult')]) {
      el.disabled = !!job || inserting;
    }
    $('copyResult').disabled = empty || inserting;
    $('cancel').disabled = inserting || !!job;
    $('refine').disabled = inserting || invalid;
    // The Windows focus check requires an enabled button during insertion.
    button.hidden = homePage;
    button.disabled = invalid || unavailable || filled;
    button.textContent = inserting && shown ? '填入中…' : filled ? '已填入' : ready || framed ? '填入对话框' : '预填新会话';
    button.setAttribute('aria-busy', String(inserting));
    button.setAttribute('aria-disabled', String(inserting || button.disabled));
    button.title = unavailable ? '当前客户端不支持回填，请复制文字'
      : ready ? '填入当前 Codex 草稿，不发送' : '通过桌面链接预填新的 Codex 会话，不发送';
    $('openBtn').hidden = unavailable;
    $('openBtn').disabled = inserting && !localFill;
    $('openBtn').setAttribute('aria-disabled',String(inserting));
    $('openBtn').textContent = ready ? '填入对话框' : '预填新会话';
    $('destNote').textContent = homePage ? '请复制到目标对话。' : localFill ? '在 Codex 右侧面板中填入当前输入框，已有文字会保留。请自行检查并发送。' : !framed ? '预填会通过桌面链接传递文字。长文本、敏感内容或当前会话请使用复制。'
      : hostReady ? '仅新版客户端支持追加而不发送。旧版或版本不明时请复制。' : '当前宿主未声明草稿功能，请复制并自行粘贴。';
  }
  function deep() {
    try {
      const raw = checked();
      const focus = direction.value === 'custom' ? custom.value.trim() : direction.selectedOptions[0].textContent;
      draft.value = '$prompt-lens\n方向=' + focus + '\n强度=' + strength.selectedOptions[0].textContent + '\n' + raw;
      status.textContent = '';
      updateTarget();
      preview.showModal();
    } catch (error) { notice(error.message); $('noticeBox').scrollIntoView({block:'nearest'}); }
  }
  async function copyText(field, feedback) {
    const text = field.value;
    if (!text.trim()) { feedback.textContent = '文本为空。'; return; }
    try {
      await navigator.clipboard.writeText(text);
      if (field.value === text) feedback.textContent = '已复制到剪贴板。';
    } catch {
      if (field.value !== text || !field.getClientRects().length) return;
      field.focus();
      field.select();
      feedback.textContent = '已选中文字，请按 Ctrl / ⌘ + C 复制。';
    }
  }
  function post(message) {
    parent.postMessage({ jsonrpc: '2.0', ...message }, origin && origin !== 'null' ? origin : '*');
  }
  function openDesktop(text, note) {
    let link;
    try { link = 'codex://threads/new?prompt=' + encodeURIComponent(text); }
    catch { note.textContent = '无法编码，请复制文本。'; return; }
    if (link.length > 1900) { note.textContent = '内容较长，请复制后粘贴到 Codex。'; return; }
    note.textContent = '已请求打开桌面草稿。如无响应，请复制文本。';
    window.location.href = link;
  }
  function openDraft(event) {
    if (!event.isTrusted || pending || homePage) return;
    const text = draft.value;
    if (!text.trim()) { status.textContent = '请先填写文字。'; return; }
    if (localFill) return fillLocal(text, status);
    if (!framed) return openDesktop(text, status);
    if (!hostReady) return;
    confirmAction('追加到当前草稿？', '内容将接在现有文字之后。「直接执行：」须位于整条消息开头才生效。旧客户端可能直接发送，版本不明请取消并复制。', () => append(text));
  }
  function finishDraft(ticket, ok, message) {
    if (pending !== ticket) return;
    clearTimeout(ticket.timer);
    pending = null;
    if (ok && ticket.note === $('resultMessage')) lastInserted = payload();
    ticket.note.textContent = message;
    updateTarget();
  }
  async function fillLocal(text, note) {
    if (pending || job) return;
    const controller = new AbortController();
    const ticket = {note, controller};
    pending = ticket;
    const action = note === status ? $('openBtn') : $('adopt');
    action.focus({preventScroll:true});
    note.textContent = '正在定位当前输入框…';
    ticket.timer = setTimeout(() => controller.abort(), 9500);
    updateTarget();
    try {
      await globalThis.LensAI.fill(text,controller.signal);
      finishDraft(ticket,true,'已填入当前草稿，尚未发送。');
    } catch (error) {
      finishDraft(ticket,false,controller.signal.aborted ? '未收到回执，请检查当前草稿，避免重复填入。'
        : error?.message || '未能填入，请复制后粘贴。');
    }
  }
  function append(payload, note = status) {
    if (!hostReady || pending || job) return;
    const id = ++requestId, ticket = {id, note};
    pending = ticket;
    ticket.timer = setTimeout(() => finishDraft(ticket,false,'未收到回执，请先检查草稿，避免重复追加。'), 8000);
    note.textContent = '正在填入当前草稿…';
    updateTarget();
    post({ id, method: 'ui/message', params: { role: 'user', content: [{ type: 'text', text: payload }],
      _meta: { 'openai/message': { target: 'active', send: false } } } });
  }
  function insertResult(event) {
    if (!event.isTrusted || job || pending || !round || $('results').hidden || $('adopt').disabled) return;
    const text = payload(), note = $('resultMessage');
    if (localFill) return fillLocal(text, note);
    if (hostReady) return append(text, note);
    if (!framed) openDesktop(text, note);
  }
  if (framed) {
    window.addEventListener('message', event => {
      const msg = event.data;
      if (event.source !== parent || (origin !== null && event.origin !== origin) ||
          msg?.jsonrpc !== '2.0' || msg.method) return;
      if (msg.id === 1 && msg.result && origin === null) {
        origin = event.origin;
        const caps = msg.result.hostCapabilities;
        hostReady = !homePage && draftHost(msg.result);
        globalThis.LensAI?.connect?.(caps, origin);
        post({ method: 'ui/notifications/initialized', params: {} });
        initialized();
        updateEngine();
        if (caps?.serverTools) readSettings(true);
        updateTarget();
        return;
      }
      if (pending && pending.id !== undefined && msg.id === pending.id) {
        const ok = !msg.error && !!msg.result && !msg.result.isError;
        finishDraft(pending,ok,ok ? '已请求填入当前草稿，请检查后发送。' : '宿主未能追加，请复制文本。');
      }
    });
    post({id:1, method:'ui/initialize', params:{
      protocolVersion:'2026-01-26', appInfo:{name:'prompt-lens',version:'2.5.0'},
      appCapabilities:{availableDisplayModes:['inline','fullscreen']}
    }});
  }
  original.addEventListener('input', invalidate);
  function optionChanged() {
    if (!round) return invalidate();
    $('customBox').hidden = direction.value !== 'custom';
    notice();
  }
  custom.addEventListener('input', optionChanged);
  engine.onchange = () => {
    engineChosen = true;
    updateEngine();
    prepareInput();
    if (engine.value === 'api' && !config) readSettings();
  };
  direction.onchange = () => { restoreAuto = false; optionChanged(); if (direction.value === 'custom') custom.focus(); };
  strength.onchange = optionChanged;
  $('sample').onclick = () => {
    if (original.value && !examples.includes(original.value)) return confirmAction('替换为示例？', '示例将替换当前需求，并选择对应的方向。', showSample);
    showSample();
  };
  function showSample() {
    original.value = examples[sample];
    direction.value = engine.value !== 'local' ? 'auto' : ['balanced','code','writing','faithful'][sample];
    sample = (sample + 1) % examples.length;
    invalidate(); original.focus();
  }
  $('clear').onclick = $('clearResult').onclick = () => { original.value = ''; returnToEditor(); };
  $('optimize').onclick = () => generate();
  $('fallbackLocal').onclick = () => {
    engine.value = 'local';
    updateEngine();
    generate();
  };
  $('stop').onclick = stop;
  $('refine').onclick = () => generate(true);
  feedback.oninput = () => { $('refineNotice').textContent = ''; };
  $('deep').onclick = deep;
  $('adopt').onclick = insertResult;
  resultText.oninput = $('skip').onchange = () => {
    $('resultMessage').textContent = resultHint();
    $('refineNotice').textContent = '';
    updateTarget();
  };
  $('cancel').onclick = returnToEditor;
  $('copyResult').onclick = () => copyText(resultText, $('resultMessage'));
  $('copyBtn').onclick = () => copyText(draft, status);
  $('openBtn').onclick = openDraft;
  $('info').onclick = () => {
    const about = $('about');
    $('helpEngine').textContent = !framed && !localPanel
      ? '当前是离线网页。请先将「优化引擎」切换到「本地规则」，再选方向。'
      : engine.value === 'local' ? '当前使用本地规则，选择方向即可。'
      : '选好引擎。第一次可以保留「智能识别」和「标准」强度，也可以按需调整。';
    $('helpResult').textContent = directDraft()
      ? '在原输入框直接修改结果，点「填入对话框」写入当前草稿，检查后手动发送。也可以只复制文字。'
      : '在原输入框直接修改结果，点「复制」后粘贴到目标对话框。';
    about.showModal();
    about.scrollTop = 0;
  };
  for (const el of document.querySelectorAll('.close')) el.onclick = () => el.closest('dialog').close();
  preview.onclose = () => { draft.value = ''; };
  document.addEventListener('keydown', e => {
    if (e.isComposing || document.querySelector('dialog[open]')) return;
    if (job) {
      if (e.key === 'Escape') stop();
      return;
    }
    if (pending) return;
    const shown = !$('results').hidden;
    if (e.key === 'Escape' && shown) return returnToEditor();
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) &&
        (!shown || [resultText, feedback, custom, $('optimize'), $('refine')].includes(e.target))) {
      e.preventDefault();
      if (!e.repeat) generate(shown && (e.target === feedback || e.target === $('refine')));
    }
  });
  updateEngine();
  invalidate();
  if (localPanel) {
    readSettings(true);
    if (location.hash === '#api') openSettings();
  }
})();
