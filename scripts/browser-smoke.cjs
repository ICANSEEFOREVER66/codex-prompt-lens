const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const fs = require('node:fs');
const target=pathToFileURL(require('node:path').resolve(__dirname, "../panel/index.html")).href;

// Both panes persist. Only the result area can switch to a loading state.
async function checkSlot(view, active) {
  const card = view.locator('#composer .editor');
  const busy = active === '#busy';
  assert.ok(await card.isVisible());
  assert.equal(await view.locator('#steps,#refineTarget,.lead p,#engine,#apiDefault,#defaultApi,#fallbackLocal,option[value=ai],option[value=local]').count(),0);
  assert.equal(await card.locator('#beforeTitle').textContent(),'修改前');
  assert.equal(await card.locator('#resultTitle').textContent(),'修改后');
  assert.ok(await card.locator('.before #original').isVisible());
  assert.equal(await card.locator('.afterEdit #prompt').isVisible(),!busy);
  assert.equal(await card.locator('.afterEdit #busy').isVisible(),busy);
  assert.equal(await card.locator('#original').isEditable(),!busy);
  for (const id of ['#controls', '#strength', '#direction', '#optimize', '#copyResult']) {
    assert.ok(await card.locator(id).isVisible(), id + ' visible during ' + active);
  }
  assert.ok(await card.evaluate(editor => {
    const box = s => editor.querySelector(s).getBoundingClientRect();
    const before = box('.before'), after = box('.afterEdit');
    return before.right <= after.left || before.bottom <= after.top;
  }));
  assert.equal(await view.locator('#deep').isVisible(), active === '#original');
  assert.equal(await card.locator('#optimize').isDisabled(), busy);
  assert.equal(await card.locator('#stop').isVisible(), busy);
}

async function checkGenerating(view, {text, feedback}, streaming = false) {
  await checkSlot(view, '#busy');
  const busy = view.locator('.textSlot #busy');
  assert.ok(await busy.locator(streaming ? '#streamText' : '.orbit').isVisible());
  assert.equal(await view.locator('#original').inputValue(), text);
  assert.ok(await view.locator('#stop').isEnabled());
  for (const id of ['#strength', '#direction', '#adopt', '#copyResult']) {
    assert.ok(await view.locator(id).isDisabled(), id + ' must be disabled while generating');
  }
  const revising = feedback !== undefined;
  assert.equal(await view.locator('#nextRound').isVisible(), revising);
  if (revising) {
    const field = view.locator('#nextRound #feedback');
    assert.ok(await field.isVisible() && await field.isDisabled());
    assert.equal(await field.inputValue(), feedback);
  }
}

async function checkSingle(view, directDraft = false) {
  await checkSlot(view, '#results');
  assert.ok(!await view.locator('#confirm').isVisible());
  assert.equal(await view.locator('#results textarea').count(), 1);
  assert.equal(await view.locator('#editResult, #backEdit').count(), 0);
  assert.equal(await view.locator('[role="tab"], #sourceText, #keep, #a, #b, #chooseA, #chooseB').count(), 0);
  const framed = await view.locator('#prompt').evaluate(() => parent !== window);
  const supported = directDraft || !framed;
  const button = view.locator('#resultActions #adopt');
  assert.ok(await button.isVisible());
  assert.equal(await button.isEnabled(), supported);
  assert.equal((await button.textContent()).trim(), directDraft || framed ? '填入对话框' : '预填新会话');
  const copy = view.locator('#resultActions #copyResult');
  assert.ok(await copy.isVisible() && await copy.isEnabled());
  assert.equal(await view.locator('#skip').isVisible(), supported);
  assert.ok(await view.locator('.textSlot #results textarea#prompt').isEditable());
  assert.ok(await view.locator('#nextRound').isVisible());
  assert.ok(await view.locator('#feedback').isEditable());
  assert.ok(await view.locator('#refine').isEnabled());
}

async function checkEditor(view) {
  await checkSlot(view, '#original');
  assert.ok(await view.locator('#original').isEditable());
  assert.ok(!await view.locator('#prompt').isEditable());
  assert.equal(await view.locator('#prompt').inputValue(),'');
  assert.ok(await view.locator('#copyResult').isDisabled());
  assert.ok(await view.locator('#adopt').isDisabled());
  assert.ok(!await view.locator('#nextRound').isVisible());
  for (const id of ['#strength', '#direction']) assert.ok(await view.locator(id).isEnabled());
}

// A textarea exposes its value, not text nodes. Check its first line before any scroll or input.
async function checkFirstLine(view, label, directDraft = false) {
  const result = view.locator('#prompt');
  await view.locator('#prompt:not([readonly])').waitFor({state: 'visible', timeout: 3000});
  const visibility = await result.evaluate(async el => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
    const x = rect.left + parseFloat(style.paddingLeft) + 2;
    const top = rect.top + parseFloat(style.paddingTop);
    const bottom = top + parseFloat(style.lineHeight);
    const hit = document.elementFromPoint(x, (top + bottom) / 2);
    return {
      visible: !!el.value.trim() && el.scrollTop === 0 && hit === el &&
        top >= 0 && bottom <= innerHeight && bottom <= rect.bottom && rect.right <= innerWidth,
      top, bottom, height:innerHeight, scrollY, fieldScroll:el.scrollTop
    };
  });
  assert.ok(visibility.visible, label + ' first line: ' + JSON.stringify(visibility));
  await checkSingle(view, directDraft);
}

const errors=[];
const html = fs.readFileSync(new URL(target), 'utf8');

async function isolatedPage(browser, allowedURL) {
  const page = await browser.newPage({viewport:{width:1140,height:920}, serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/^https?:/i, route => {
    if (allowedURL && new URL(route.request().url()).origin === new URL(allowedURL).origin) return route.continue();
    errors.push('Unexpected request outside test host');
    return route.abort();
  });
  return page;
}

async function standalone(browser) {
  const file = await isolatedPage(browser);
  await file.goto(target);
  await file.locator('#onboarding').waitFor();
  assert.match(await file.locator('#onboarding').innerText(), /启动智能面板|完整包/);
  assert.ok(await file.locator('#launchGuide').isVisible());
  assert.ok(await file.locator('#apiShortcut').isHidden());
  assert.ok(await file.locator('#apiSettings').isHidden());
  assert.ok(await file.locator('#composer').isHidden());
  assert.ok(await file.locator('#apiFields').isHidden());
  assert.equal(await file.locator('input[type=password]:visible').count(), 0);
  assert.doesNotMatch(await file.locator('body').innerText(),/本地规则|Codex AI/);
  await file.close();
}

// Exercise the configured UI using a local mock with an old, non-default API flag.
async function compare(browser) {
  const {startServer} = await import('../mcp/web.mjs');
  const {createSettings} = await import('../mcp/settings.mjs');
  const store = createSettings({persistent:false});
  await store.save({endpoint:'http://127.0.0.1:5133', model:'preview-only', key:'', defaultApi:false});
  const app = await startServer({
    updater:{automatic:()=>false}, draftWriter:null, store,
    apiRunner:async ({text, custom, direction}) => ({prompt:[custom,text].filter(Boolean).join(' '), direction})
  });
  const page = await isolatedPage(browser, app.url);
  try {
    await compareScenarios(page,app.url);
  } finally {
    await app.close();
    await page.close();
  }
}

async function compareScenarios(page,url) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value:{
      writeText: async value => { window.copied = value; }
    }});
  });
  await page.goto(url);
  await page.locator('#modelName').filter({hasText:'preview-only'}).waitFor();
  await checkEditor(page);
  assert.ok(await page.locator('#onboarding').isHidden());
  assert.equal(await page.inputValue('#direction'), 'auto');
  assert.equal(await page.inputValue('#strength'), 'standard');
  await page.click('#optimize');
  assert.match(await page.textContent('#notice'), /输入/);
  await page.click('#sample');
  const sample = await page.inputValue('#original');
  await page.click('#info');
  assert.ok(await page.isVisible('#about[open]'));
  assert.match(await page.textContent('#about'),/API/);
  assert.match(await page.textContent('#about'),/密钥/);
  assert.match(await page.textContent('#helpResult'), /直接修改.*复制/);
  assert.match(await page.textContent('#about'),/保存/);
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#original'), sample);
  assert.ok(await page.locator('#info').evaluate(el => document.activeElement === el));
  await page.click('#optimize');
  await checkFirstLine(page, 'API comparison');
  assert.ok(await page.isVisible('#nextRound'));
  await page.click('#clearResult');
  assert.equal(await page.inputValue('#direction'), 'auto');
  assert.ok(await page.isVisible('#strength'));
  await page.press('#original','Control+Enter');
  await checkFirstLine(page, 'keyboard');
  const prompt = await page.inputValue('#prompt');
  assert.ok(prompt.trim() && prompt.includes('待办事项') && prompt.includes('负责人'));
  await page.click('#info');
  await page.keyboard.press('Escape');
  await checkSingle(page);
  assert.equal(await page.inputValue('#prompt'), prompt);
  await page.click('#copyResult');
  assert.equal(await page.evaluate(() => window.copied), prompt);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  const edited = prompt + '\n保留原意。💡';
  await page.fill('#prompt', edited);
  assert.equal(await page.textContent('#versionInfo'), Array.from(edited).length + ' 字');
  assert.equal(await page.isVisible('#versionInfo'), true);
  await page.click('#copyResult');
  assert.equal(await page.evaluate(() => window.copied), edited);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await page.inputValue('#original'), sample);
  await page.fill('#prompt', '  \n ');
  assert.ok(await page.isDisabled('#copyResult') && await page.isDisabled('#adopt'));
  const large = '长'.repeat(30001);
  await page.fill('#prompt', large);
  assert.ok(await page.isDisabled('#adopt'));
  await page.click('#copyResult');
  assert.equal(await page.evaluate(() => window.copied), large);
  await page.fill('#prompt', '长'.repeat(500));
  await page.click('#adopt');
  assert.match(await page.textContent('#resultMessage'), /较长/);
  await page.fill('#prompt', edited);
  await checkSingle(page);
  await page.click('#clearResult');
  assert.equal(await page.inputValue('#prompt'),'');
  await checkEditor(page);
  const task = '保留 {{name}} 整理原文。 <script>window.x=1</script>\nD:\\2026\\原稿.txt';
  await page.fill('#original', task);
  await page.selectOption('#direction', 'custom');
  await page.click('#optimize');
  assert.match(await page.textContent('#notice'), /方向/);
  await page.fill('#custom', '仅输出原有内容');
  const sizes = [320,360,415,600,700,940].map(width => [width,780]);
  sizes.push([320,340], [360,360], [415,420], [600,340]);
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  for (const [width,height] of sizes) {
    const label = width + 'x' + height;
    await page.setViewportSize({width,height});
    assert.ok(await fits(), 'editor overflow ' + label);
    await page.click('#info');
    assert.ok(await page.locator('#about').evaluate(el =>
      el.scrollWidth <= el.clientWidth && el.scrollTop === 0), 'guide overflow ' + label);
    await page.click('#about .close');
    assert.equal(await page.inputValue('#custom'), '仅输出原有内容');
    await page.click('#optimize');
    await checkFirstLine(page, label);
    assert.ok(await fits(), 'results overflow ' + label);
    assert.ok(await page.evaluate(() => {
      const buttons = ['optimize','copyResult','adopt'].map(id => document.getElementById(id));
      const [,copy,fill] = buttons.map(el => el.getBoundingClientRect());
      return buttons.every(button => button.scrollWidth <= button.clientWidth) &&
        copy.top === fill.top && copy.right < fill.left;
    }), 'result actions must fit their pane ' + label);
    const content = await page.inputValue('#prompt');
    assert.ok(content.includes(task) && content.includes('仅输出原有内容'));
    assert.equal(await page.evaluate(() => window.x), undefined);
    await page.click('#clearResult');
    await checkEditor(page);
    assert.equal(await page.inputValue('#original'), task);
    assert.equal(await page.inputValue('#direction'), 'custom');
    assert.equal(await page.inputValue('#custom'), '仅输出原有内容');
  }
  await page.fill('#original','请帮我修复登录问题。');
  await page.click('#optimize');
  await checkFirstLine(page, 'fresh run');
  await page.fill('#prompt','请帮我写一段介绍。');
  await page.click('#optimize');
  await page.waitForFunction(()=>document.getElementById('prompt').value.includes('登录问题'));
  const independent = await page.inputValue('#prompt');
  assert.ok(!independent.includes('写一段介绍') && independent.includes('登录问题'));
  await page.fill('#original','新的原文');
  await checkEditor(page);
  await page.click('#optimize');
  await checkFirstLine(page, 'changed original');
  assert.ok((await page.inputValue('#prompt')).includes('新的原文'));
  await page.click('#clearResult');
  await checkEditor(page);
  assert.equal(await page.inputValue('#original'),'新的原文');
  await page.click('#optimize');
  await checkFirstLine(page, 'clear both');
  await page.click('#clear');
  await checkEditor(page);
  assert.equal(await page.inputValue('#original'),'');
  assert.equal(await page.inputValue('#direction'),'custom');
  assert.ok(await page.locator('#original').evaluate(el => el === document.activeElement));
  await page.fill('#original', task);
  await page.setViewportSize({width:940,height:780});
  await page.click('#deep');
  assert.equal(await page.inputValue('#draft'), '$prompt-lens\n方向=仅输出原有内容\n强度=标准\n' + task);
  await page.fill('#draft', '长'.repeat(500));
  await page.click('#openBtn');
  assert.match(await page.textContent('#status'), /较长/);
  await page.keyboard.press('Escape');
  await page.fill('#original', '新需求');
  await checkEditor(page);
  await page.click('#optimize');
  await checkFirstLine(page, 'revised');
  assert.ok((await page.inputValue('#prompt')).includes('新需求'));
  assert.ok(!(await page.inputValue('#prompt')).includes(task));
}

// The real loopback server and browser transport are used with an isolated runner.
async function checkLoopback(browser) {
  const {startServer} = await import('../mcp/web.mjs');
  const sent = [];
  const {createSettings}=await import('../mcp/settings.mjs');
  const store = createSettings({persistent:false});
  await store.save({endpoint:'http://127.0.0.1:5111', model:'test', key:'', defaultApi:true});
  const actions=[];
  let auto=true;
  const updater={
    automatic(enabled){ if(typeof enabled==='boolean') auto=enabled; return auto; },
    async check({force}){
      actions.push(force?'check':'poll');
      return {current:'2.7.3',latest:'9.0.0',canInstall:true,available:true,message:'9.0.0 可用'};
    },
    async install({version}){
      actions.push(version);
      return {current:version,latest:version,installed:true,message:'更新成功'};
    }
  };
  const app = await startServer({updater,draftWriter:null,store,apiRunner:async args => {
    sent.push(args);
    return {prompt:'定向结果 ' + sent.length, direction:'faithful'};
  }});
  const page = await browser.newPage({serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route('**/*', route => {
    if (route.request().url().startsWith(app.url)) return route.continue();
    errors.push('Unexpected request outside loopback');
    return route.abort();
  });
  try {
    await page.goto(app.url);
    await page.click('#sample');
    await page.locator('#updates .primary').waitFor();
    assert.match(await page.locator('#updates').innerText(), /9\.0\.0 可用/);
    assert.deepEqual(actions,['poll']);
    await page.click('#updates .plain');
    assert.ok(await page.isHidden('#updates'));
    await page.click('#info');
    await page.locator('.updateCard input').uncheck();
    await page.locator('.updateCard [role=status]').filter({hasText:'关闭'}).waitFor();
    assert.equal(auto,false);
    await page.click('.updateCard .plain');
    await page.locator('.updateCard [role=status]').filter({hasText:'9.0.0'}).waitFor();
    await page.click('#about .close');
    assert.deepEqual(actions,['poll','check']);
    await page.click('#updates .primary');
    await page.locator('#updates').filter({hasText:'更新成功'}).waitFor();
    assert.deepEqual(actions,['poll','check','9.0.0']);
    const text = await page.inputValue('#original');
    assert.equal(sent.length,0);
    await page.click('#optimize');
    await checkFirstLine(page,'loopback');
    assert.equal(sent[0].text, text);
    assert.equal(await page.inputValue('#prompt'),'定向结果 1');
    await page.fill('#prompt', '定向结果 1\n手动补充');
    await page.fill('#feedback','保留原话');
    await page.click('#refine');
    await checkFirstLine(page,'loopback revision');
    assert.deepEqual(sent[1].previous,'定向结果 1\n手动补充');
    assert.equal(sent[1].feedback,'保留原话');
    assert.equal(await page.inputValue('#prompt'),'定向结果 2');
    await page.click('#clearResult');
    await app.close();
    await page.click('#optimize');
    await page.waitForSelector('#noticeBox');
    assert.match(await page.textContent('#notice'), /重新运行/);
    assert.equal(await page.inputValue('#original'), text);
    await checkEditor(page);
    assert.equal(sent.length,2);
  } finally {
    await app.close();
    await page.close();
  }
}

// Use the production bundle in a sandbox. Only the host is simulated; replies
// are controlled by the test, including errors and out-of-order completions.
const draftCapabilities = {message:{text:{}}, experimental:{'openai/message':{}}};
async function simulatedHost(browser, {
  capabilities = {message:{text:{}}}, version = '26.1218.6710', ai = false, configured = true,
  holdDraft = false, home = false, oldWorker = false
}) {
  const page = await isolatedPage(browser);
  await page.setContent('<iframe sandbox="allow-scripts" width="590" height="400"></iframe>');
  await page.evaluate(({html, capabilities, version, ai, configured, holdDraft}) => {
    window.calls = [];
    window.cancellations = [];
    window.received = [];
    const frame = document.querySelector('iframe');
    addEventListener('message', event => {
      if (event.source !== frame.contentWindow || event.data?.jsonrpc !== '2.0') return;
      const {id, method, params} = event.data;
      const respond = result => event.source.postMessage({jsonrpc:'2.0', id, result}, '*');
      if (method === 'ui/initialize') {
        const hostCapabilities = {...capabilities};
        if (ai) hostCapabilities.serverTools = {};
        respond({protocolVersion:'2026-01-26', hostInfo:{name:'smoke',version}, hostCapabilities, hostContext:{}});
      } else if (method === 'ui/notifications/initialized') {
        window.ready = true;
      } else if (method === 'ui/message') {
        window.received.push(params);
        if (holdDraft) window.acknowledgeDraft = () => respond({});
        else respond({});
      } else if (method === 'ui/open-link') {
        window.openedLink = params.url;
        respond({});
      } else if (method === 'tools/call') {
        if (params.name==='lens_updates') {
          window.updateCalls ??= [];
          window.updateCalls.push(params.arguments);
          return respond({structuredContent:{current:'2.7.3',auto:true}});
        }
        if (params.name==='open_lens_settings') {
          window.triedSettings = true;
          return respond({structuredContent:{url:window.mockUrl || 'http://127.0.0.1:5151/#api'}});
        }
        if (params.name==='api_status') {
          if(window.justConfigured) configured=true;
          respond({structuredContent:{configured,endpoint:configured?'https://api.deepseek.com/chat/completions':'',
            model:configured?(window.mockModel || 'deepseek-flash'):'',defaultApi:configured,editable:false,hasKey:configured,storage:''}});
          return;
        }
        window.calls.push({id, ...params});
      } else if (method === 'notifications/cancelled') {
        window.cancellations.push(params.requestId);
      }
    });
    frame.srcdoc = html;
  }, {html:html.replace('<html ', '<html ' + (home ? 'data-entry="global" ' : '') +
    (oldWorker ? '' : 'data-lens-utilities="1" ')),
    capabilities, version, ai, configured, holdDraft});
  await page.waitForFunction(() => window.ready);
  const view = page.frameLocator('iframe');
  const click = id => view.locator(id).click();
  async function getCall(index) {
    await page.waitForFunction(i => window.calls.length > i, index);
    const call = await page.evaluate(i => window.calls[i], index);
    assert.equal(typeof call.id, 'string');
    assert.equal(call.name, 'optimize_prompt');
    await checkGenerating(view, call.arguments);
    return call;
  }
  const respond = (call, result) => page.evaluate(({id,result}) => {
    document.querySelector('iframe').contentWindow.postMessage({jsonrpc:'2.0', id, result}, '*');
  }, {id:call.id, result});
  const succeed = (call, prompt) => respond(call, {
    content:[], structuredContent: {prompt, direction:'code'}
  });
  const fail = call => respond(call, {
    isError:true, content:[{type:'text',text:'模拟生成失败'}]
  });
  const cancelled = call => page.waitForFunction(id => window.cancellations.includes(id), call.id);
  return {page, view, click, getCall, succeed, fail, cancelled};
}

async function checkDraftFallback(browser, options) {
  const {page, view, click, getCall, succeed} = await simulatedHost(browser, {...options,ai:true});
  await click('#sample');
  await click('#optimize');
  await succeed(await getCall(0),'整理会议记录。');
  await checkFirstLine(view, 'MCP frame without draft support');
  assert.ok(await view.locator('#adopt').isDisabled());
  assert.match(await view.locator('#resultMessage').textContent(), /不支持回填/);
  assert.equal(await view.locator('dialog[open]').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.received), []);
  assert.equal(await page.evaluate(() => window.calls.length), 1);
  await page.close();
}

async function checkDraftInsertion(browser, edit) {
  const {page, view, click, getCall, succeed} = await simulatedHost(browser, {capabilities:draftCapabilities, holdDraft:!edit, ai:true});
  await click('#sample');
  await click('#optimize');
  await succeed(await getCall(0),'整理会议记录。');
  await checkFirstLine(view, 'MCP draft insertion', true);
  let prompt = await view.locator('#prompt').inputValue();
  assert.deepEqual(await page.evaluate(() => window.received), []);
  if (edit) {
    prompt += '\n按原有顺序。';
    await view.locator('#prompt').fill(prompt);
    await view.locator('#skip').uncheck();
    await click('#adopt');
    await page.waitForFunction(() => window.received.length > 0);
    assert.equal(await view.locator('dialog[open]').count(), 0);
  } else {
    await click('#adopt');
    await page.waitForFunction(() => window.received.length > 0);
    assert.equal(await view.locator('dialog[open]').count(), 0);
    assert.ok(!await view.locator('#prompt').isEditable());
    assert.ok(await view.locator('#skip').isDisabled());
    assert.ok(await view.locator('#optimize').isDisabled());
    assert.ok(await view.locator('#clearResult').isDisabled());
    // Hold the response while repeating the gesture, even if the first click disabled the button.
    await view.locator('#adopt').evaluate(button => { button.click(); button.click(); });
    await page.evaluate(() => window.acknowledgeDraft());
    assert.equal(await view.locator('dialog[open]').count(), 0);
  }
  await view.getByText('已填入', {exact:true}).waitFor();
  assert.ok(await view.locator('#adopt').isDisabled());
  assert.ok(await view.locator('#prompt').isEditable());
  await view.locator('#prompt').fill(prompt+'新内容');
  assert.ok(await view.locator('#adopt').isEnabled());
  await view.locator('#prompt').fill(prompt);
  assert.ok(await view.locator('#adopt').isDisabled());
  const received = await page.evaluate(() => window.received);
  assert.equal(received.length, 1, edit ? 'only confirmed edits may be inserted' : 'rapid clicks must produce only one draft request');
  assert.equal(received[0].role, 'user');
  assert.deepEqual(received[0]._meta['openai/message'], {target:'active', send:false});
  assert.deepEqual(received[0].content, [{type:'text', text:edit ? prompt : '直接执行：\n' + prompt}]);
  assert.equal(await page.evaluate(() => window.calls.length), 1);
  await page.close();
}

async function checkGlobalHome(browser) {
  const {page,view,click,getCall,succeed} = await simulatedHost(browser, {
    home:true, ai:true, capabilities:draftCapabilities
  });
  await checkEditor(view);
  assert.equal(await page.evaluate(() => window.calls.length),0);
  await click('#sample');
  await click('#optimize');
  const call = await getCall(0);
  await succeed(call,'整理会议记录，仅列出明确的决定。');
  await view.locator('#prompt:not([readonly])').waitFor();
  assert.ok(await view.locator('#prompt').isEditable());
  assert.ok(await view.locator('#copyResult').isVisible());
  assert.ok(await view.locator('#adopt').isHidden());
  assert.ok(await view.locator('#skip').isHidden());
  assert.ok(await view.locator('#optimize').isEnabled());
  assert.deepEqual(await page.evaluate(() => window.received),[]);
  await click('#clear');
  await click('#sample');
  await click('#deep');
  await view.locator('#confirm[open]').waitFor();
  assert.ok(await view.locator('#openBtn').isHidden());
  await page.close();
}

async function checkMcpOnboarding(browser) {
  const {page,view,click,getCall,succeed}=await simulatedHost(browser,{ai:true,configured:false});
  await view.locator('#onboarding').waitFor();
  assert.match(await view.locator('#onboarding').innerText(),/接入你的 API/);
  assert.equal(await view.locator('#onboarding li:visible').count(),3);
  assert.match(await view.locator('#apiShortcut').innerText(),/配置 API/);
  await click('#sample');
  const original=await view.locator('#original').inputValue();
  await click('#apiShortcut');
  await page.waitForFunction(()=>window.openedLink==='http://127.0.0.1:5151/#api');
  assert.ok(await view.locator('#apiDialog').isVisible());
  assert.ok(await view.locator('#apiKey').isHidden());
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await page.evaluate(()=>{window.justConfigured=true;});
  await click('#apiRefresh');
  await view.locator('#modelName').filter({hasText:'deepseek-flash'}).waitFor();
  assert.ok(await view.locator('#onboarding').isHidden());
  await click('#apiClose');
  assert.equal(await view.locator('#original').inputValue(),original);
  assert.equal(await page.evaluate(()=>window.calls.length),0);
  await click('#optimize');
  const first=await getCall(0);
  assert.equal(first.arguments.text,original);
  assert.equal(first.arguments.engine,'api');
  assert.equal(first.arguments.apiModel,'deepseek-flash');
  assert.ok(!('key' in first.arguments));
  await succeed(first,'本轮结果');
  await checkFirstLine(view,'first API after onboarding');
  await page.close();
}

async function checkOlderWorker(browser) {
  for (const configured of [true,false]) {
    const {page,view,click,getCall,succeed} = await simulatedHost(browser,{ai:true,oldWorker:true,configured});
    await view.locator(configured ? '#modelName' : '#apiShortcut').waitFor();
    assert.equal(await view.locator('#updates').boundingBox(),null,'old workers must not leave a blank banner');
    await click(configured ? '#apiSettings' : '#apiShortcut');
    await view.locator('#apiGuide').filter({hasText:'完全退出'}).waitFor();
    assert.ok(await view.locator('#apiChange').isHidden());
    await click('#apiClose');
    if (configured) {
      await click('#sample');
      await click('#optimize');
      await succeed(await getCall(0),'保留原来的设置。');
      await view.locator('#prompt').waitFor();
      assert.equal(await view.locator('#prompt').inputValue(),'保留原来的设置。');
    }
    await click('#info');
    await view.locator('#about').filter({hasText:'旧版服务'}).waitFor();
    assert.equal(await page.evaluate(()=>Boolean(window.updateCalls || window.triedSettings)),false);
    await page.close();
  }
}

async function checkApiHost(browser) {
  const {page, view, click, getCall, succeed, cancelled, fail} = await simulatedHost(browser, {ai:true,configured:true});
  await page.waitForFunction(()=>window.updateCalls?.length===2);
  assert.deepEqual(await page.evaluate(()=>window.updateCalls),[{op:'status'},{op:'poll'}]);
  assert.equal(await view.locator('#updates').boundingBox(),null,'no space reserved without an update');
  await view.locator('#modelName').filter({hasText:'deepseek-flash'}).waitFor();
  assert.doesNotMatch(await view.locator('main').innerText(), /api\.deepseek\.com/);
  assert.ok(await view.locator('#onboarding').isHidden());
  await click('#apiSettings');
  assert.ok(!await view.locator('#apiKey').isVisible());
  assert.ok(!await view.locator('#apiSave').isVisible());
  await click('#apiChange');
  await page.waitForFunction(()=>window.openedLink==='http://127.0.0.1:5151/#api');
  assert.equal(await view.locator('#apiLink').inputValue(),'http://127.0.0.1:5151/#api');
  await click('#apiRefresh');
  await view.getByText(/已刷新/).waitFor();
  await page.evaluate(()=>{window.openedLink=null;window.mockUrl='http://127.0.0.1:5151@evil.invalid/#api';});
  await click('#apiChange');
  await view.locator('#apiError').waitFor();
  assert.equal(await page.evaluate(()=>window.openedLink),null);
  await click('#apiClose');
  await click('#sample');
  await click('#optimize');
  const call=await getCall(0);
  assert.equal(call.arguments.engine,'api');
  assert.equal(call.arguments.apiEndpoint,'https://api.deepseek.com/chat/completions');
  assert.equal(call.arguments.apiModel,'deepseek-flash');
  assert.ok(!('key' in call.arguments));
  await succeed(call,'整理会议记录。');
  await checkFirstLine(view,'MCP API');
  assert.equal(await view.locator('#prompt').inputValue(),'整理会议记录。');
  const next = '给产品写一段简介。';
  await view.locator('#feedback').fill('旧反馈');
  await view.locator('#original').fill(next);
  await view.locator('#strength').selectOption('light');
  await view.locator('#direction').selectOption('writing');
  await click('#optimize');
  const second = await getCall(1);
  assert.deepEqual(second.arguments, {...call.arguments, text:next, strength:'light', direction:'writing'});
  await click('#stop');
  await cancelled(second);
  await checkEditor(view);
  assert.equal(await view.locator('#original').inputValue(),next);
  assert.equal(await view.locator('#feedback').inputValue(),'');
  await click('#optimize');
  const retry = await getCall(2);
  await succeed(second,'过期的结果');
  assert.deepEqual(retry.arguments,second.arguments);
  await fail(retry);
  await view.locator('#noticeBox').waitFor();
  assert.equal(await view.locator('#original').inputValue(),next);
  await click('#optimize');
  const last = await getCall(3);
  await succeed(last,'请写产品简介。');
  await view.locator('#prompt:not([readonly])').waitFor();
  await view.locator('#feedback').fill('旧服务的反馈不应带入新服务。');
  await page.evaluate(()=>{window.mockModel='modified-model';});
  await click('#modelBadge');
  await view.locator('#apiTarget').filter({hasText:'modified-model'}).waitFor();
  assert.equal(await view.locator('#modelName').innerText(),'modified-model');
  await click('#apiClose');
  await checkEditor(view);
  assert.equal(await view.locator('#feedback').inputValue(),'');
  assert.equal(await view.locator('#original').inputValue(),next);
  await page.close();
}

async function checkAI(browser) {
  const {page, view, click, getCall, succeed, fail, cancelled} =
    await simulatedHost(browser, {capabilities:draftCapabilities, ai:true});
  const input = id => view.locator(id).inputValue();
  const text = id => view.locator(id).textContent();
  const fill = (id, value) => view.locator(id).fill(value);
  const visible = id => view.locator(id).waitFor({state:'visible'});
  const task = '帮我修复连续点击两次提交的问题，不改接口。';
  const first = '修复连续点击两次导致的重复提交。\n保留原有接口。';
  const second = '保持接口不变，修复连续点击两次造成的重复提交。';
  const feedback = '把接口约束放到最前面。';
  await page.locator('iframe').evaluate(frame => {frame.width = '320'; frame.height = '340';});
  await checkEditor(view);
  await fill('#original', task);
  await click('#info');
  assert.match(await text('#about'), /API/);
  assert.match(await text('#helpResult'), /填入对话框/);
  await click('#about .close');
  assert.equal(await input('#original'), task);
  assert.match(await text('#modelName'), /deepseek-flash/);
  assert.equal(await input('#direction'), 'auto');
  assert.equal(await input('#strength'), 'standard');
  assert.ok(await view.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  const positions = () => view.locator('.editor').evaluate(editor => {
    const origin = editor.getBoundingClientRect();
    return ['.textSlot', '#controls', '#strength', '#direction'].map(selector => {
      const box = editor.querySelector(selector).getBoundingClientRect();
      return [Math.round(box.left - origin.left), Math.round(box.top - origin.top)];
    });
  });
  const initialLayout = await positions();
  await click('#optimize');
  const aborted = await getCall(0);
  assert.deepEqual(await positions(), initialLayout, 'options moved during generation');
  assert.equal(aborted.arguments.text, task);
  assert.equal(aborted.arguments.direction, 'auto');
  assert.equal(aborted.arguments.strength, 'standard');
  await click('#stop');
  await cancelled(aborted);
  await checkEditor(view);
  assert.equal(await input('#original'), task);

  await view.locator('#strength').selectOption('deep');
  await click('#optimize');
  const initial = await getCall(1);
  assert.notEqual(initial.id, aborted.id);
  assert.equal(initial.arguments.strength, 'deep');
  await succeed(aborted, '过期结果');
  await succeed(initial, first);
  await checkFirstLine(view, 'AI 320x340', true);
  assert.deepEqual(await positions(), initialLayout, 'options moved on preview');
  assert.equal(await input('#original'), task);
  assert.ok(await view.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await input('#prompt'), first);
  assert.match(await text('#roundInfo'), /第\s*1\s*轮/);
  assert.match(await text('#roundInfo'), /编程/);
  assert.ok(await view.locator('#nextRound').isVisible());
  await click('#refine');
  assert.ok((await text('#refineNotice')).trim());
  assert.equal(await page.evaluate(() => window.calls.length), 2);

  await fill('#prompt', '   ');
  assert.ok(await view.locator('#refine').isDisabled());
  await fill('#prompt', '大'.repeat(30001));
  assert.ok(await view.locator('#refine').isDisabled());
  const editedFirst = first + '\n检查输入。';
  await fill('#prompt', editedFirst);
  await fill('#feedback', feedback);
  await click('#refine');
  const revision = await getCall(2);
  assert.deepEqual(await positions(), initialLayout, 'options moved during revision');
  assert.equal(revision.arguments.text, task);
  assert.equal(revision.arguments.feedback, feedback);
  assert.deepEqual(revision.arguments.previous, editedFirst);
  await fail(revision);
  await visible('#refineNotice');
  await checkSingle(view, true);
  assert.equal(await input('#feedback'), feedback);
  assert.equal(await input('#prompt'), editedFirst);
  assert.match(await text('#roundInfo'), /第\s*1\s*轮/);

  await click('#refine');
  const stopped = await getCall(3);
  await page.keyboard.press('Escape');
  await cancelled(stopped);
  await checkSingle(view, true);
  assert.equal(await input('#feedback'), feedback);
  assert.equal(await input('#prompt'), editedFirst);
  await succeed(stopped, '迟到结果');
  await view.locator('#feedback').press('Control+Enter');
  const retry = await getCall(4);
  assert.deepEqual(retry.arguments.previous, editedFirst);
  assert.equal(retry.arguments.feedback, feedback);
  await succeed(retry, second);
  await checkFirstLine(view, 'AI round two', true);
  assert.equal(await input('#prompt'), second);
  assert.equal(await input('#feedback'), '');
  assert.match(await text('#roundInfo'), /第\s*2\s*轮/);
  assert.equal(await view.locator('dialog[open]').count(), 0);
  await click('#clearResult');
  await checkEditor(view);
  assert.equal(await input('#original'), task);
  assert.equal(await input('#strength'), 'deep');

  await view.locator('#strength').selectOption('light');
  await view.locator('#direction').selectOption('custom');
  await fill('#custom', '保留技术名词');
  await click('#optimize');
  const failed = await getCall(5);
  assert.equal(failed.arguments.direction, 'custom');
  assert.equal(failed.arguments.custom, '保留技术名词');
  assert.equal(failed.arguments.strength, 'light');
  assert.equal(failed.arguments.previous, undefined);
  await fail(failed);
  await visible('#noticeBox');
  await checkEditor(view);
  assert.match(await text('#modelName'), /deepseek-flash/);
  assert.equal(await input('#original'), task);
  assert.equal(await input('#custom'), '保留技术名词');
  assert.match(await text('#notice'),/模拟生成失败/);
  assert.ok(!await view.locator('#nextRound').isVisible());
  assert.equal(await page.evaluate(() => window.calls.length), 6);
  await click('#optimize');
  const final = await getCall(6);
  assert.deepEqual(final.arguments, failed.arguments);
  await succeed(final,'请保留技术名词。');
  await checkFirstLine(view,'custom retry',true);
  assert.equal(await input('#prompt'),'请保留技术名词。');
  assert.deepEqual(await page.evaluate(() => window.received), []);
  await page.close();
}

module.exports = {checkEditor, checkGenerating, checkSingle};
if (require.main === module) (async () => {
  const browser = await chromium.launch({headless:true});
  try {
    await standalone(browser);
    await compare(browser);
    await checkLoopback(browser);
    await checkDraftFallback(browser, {version:'1.0', capabilities:draftCapabilities});
    await checkDraftFallback(browser, {});
    await checkDraftFallback(browser, {capabilities:{experimental:draftCapabilities.experimental}});
    await checkDraftFallback(browser, {capabilities:{...draftCapabilities, message:{text:true}}});
    await checkDraftFallback(browser, {capabilities:{...draftCapabilities, experimental:{'openai/message':true}}});
    await checkDraftInsertion(browser, false);
    await checkDraftInsertion(browser, true);
    await checkAI(browser);
    await checkGlobalHome(browser);
    await checkMcpOnboarding(browser);
    await checkOlderWorker(browser);
    await checkApiHost(browser);
    assert.deepEqual(errors, []);
    console.log('PASS file launch guide, API-only loopback, in-place generation and revision, single tailored prompt, copy, edits, 10 viewports, MCP drafts, simulated API, cancellation, retry, feedback and retry without fallback.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
