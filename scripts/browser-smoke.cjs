const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const fs = require('node:fs');
const target=pathToFileURL(require('node:path').resolve(__dirname, "../panel/index.html")).href;

// Compare the card's own elements so scrolling a short viewport cannot move the reference point.
async function checkSlot(view, active) {
  const card = view.locator('#composer .editor');
  const slot = card.locator('.textSlot');
  assert.ok(await card.isVisible());
  assert.ok(await slot.isVisible());
  for (const id of ['#original', '#busy', '#results']) {
    const item = slot.locator(id);
    assert.equal(await item.count(), 1, id + ' must share the input area');
    assert.equal(await item.isVisible(), id === active, id + ' visibility during ' + active);
  }
  for (const id of ['#controls', '#controls #engine', '#controls #direction']) {
    assert.ok(await card.locator(id).isVisible(), id + ' remains in the editor during ' + active);
  }
  const aligned = await card.evaluate((editor, id) => {
    const rect = selector => editor.querySelector(selector).getBoundingClientRect();
    const box = rect('.textSlot'), content = rect(id), controls = rect('#controls');
    return content.top >= box.top - 1 && content.bottom <= box.bottom + 1 &&
      content.left >= box.left - 1 && content.right <= box.right + 1 &&
      controls.top >= box.bottom - 1 && controls.bottom <= editor.getBoundingClientRect().bottom + 1;
  }, active);
  assert.ok(aligned, active + ' belongs inside the text slot above the controls');
  assert.equal(await view.locator('#deep').isVisible(), active === '#original');
  assert.equal(await card.locator('#controls #optimize').isVisible(), active === '#original');
  assert.equal(await card.locator('#controls #stop').isVisible(), active === '#busy');
}

async function checkGenerating(view, {text, feedback}, streaming = false) {
  await checkSlot(view, '#busy');
  const busy = view.locator('.textSlot #busy');
  assert.ok(await busy.locator(streaming ? '#streamText' : '.orbit').isVisible());
  assert.equal(await view.locator('#original').inputValue(), text);
  assert.ok(await view.locator('#stop').isEnabled());
  for (const id of ['#engine', '#direction', '#adopt', '#copyResult']) {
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
  assert.equal(await view.locator('#results pre').count(), 1);
  assert.equal(await view.locator('[role="tab"], #sourceText, #keep, #a, #b, #chooseA, #chooseB').count(), 0);
  assert.equal(await view.locator('#resultTitle').textContent(),'定向版');
  assert.equal((await view.locator('#adopt').textContent()).trim(), directDraft ? '填入对话框' : '采用');
  for (const id of ['#adopt', '#copyResult']) {
    const action = view.locator('#controls ' + id);
    assert.ok(await action.isVisible() && await action.isEnabled());
  }
  assert.ok(await view.locator('.textSlot #results #prompt').isVisible());
  const model = await view.locator('#engine').inputValue() !== 'local';
  assert.equal(await view.locator('#nextRound').isVisible(), model);
  if (model) {
    assert.ok(await view.locator('#feedback').isEditable());
    assert.ok(await view.locator('#refine').isEnabled());
  }
}

async function checkEditor(view) {
  await checkSlot(view, '#original');
  assert.ok(await view.locator('#original').isEditable());
  assert.ok(!await view.locator('#nextRound').isVisible());
  for (const id of ['#engine', '#direction']) assert.ok(await view.locator(id).isEnabled());
}

// Measure real text, not just the container. No interaction or scroll after Optimize.
async function checkFirstLine(view, label, directDraft = false) {
  const result = view.locator('#prompt');
  await result.waitFor({state: 'visible', timeout: 3000});
  const visibility = await result.evaluate(async el => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const offset = node.data.search(/\S/);
      if (offset < 0) continue;
      const range = document.createRange();
      range.setStart(node, offset);
      range.setEnd(node, offset + 1);
      const rect = range.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return {
        visible: rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.top >= 0 &&
          rect.bottom <= innerHeight && rect.right <= innerWidth && el.contains(hit),
        top: rect.top, bottom: rect.bottom, height: innerHeight, scrollY
      };
    }
    return {visible: false, reason: 'empty prompt'};
  });
  assert.ok(visibility.visible, label + ' first line: ' + JSON.stringify(visibility));
  await checkSingle(view, directDraft);
}

const errors=[];
const html = fs.readFileSync(new URL(target), 'utf8');

async function isolatedPage(browser) {
  const page = await browser.newPage({viewport:{width:1140,height:920}, serviceWorkers:'block'});
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(String(e)));
  await page.route(/^https?:/i, route => {
    errors.push('Unexpected request outside test host');
    return route.abort();
  });
  return page;
}

async function standalone(browser) {
  const page = await isolatedPage(browser);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value:{
      writeText: async value => { window.copied = value; }
    }});
  });
  await page.goto(target);
  await checkEditor(page);
  assert.equal(await page.inputValue('#engine'), 'ai');
  assert.equal(await page.inputValue('#direction'), 'auto');
  assert.equal(await page.inputValue('#strength'), 'standard');
  await page.click('#optimize');
  assert.match(await page.textContent('#notice'), /输入/);
  await page.click('#sample');
  const sample = await page.inputValue('#original');
  await page.click('#optimize');
  await page.waitForSelector('#fallbackLocal');
  assert.match(await page.textContent('#notice'), /启动智能面板\.cmd/);
  assert.equal(await page.inputValue('#engine'), 'ai');
  assert.equal(await page.inputValue('#original'), sample);
  await checkEditor(page);
  await page.click('#fallbackLocal');
  await checkFirstLine(page, 'explicit offline fallback');
  assert.ok(!await page.isVisible('#nextRound'));
  await page.click('#backEdit');
  assert.equal(await page.inputValue('#engine'), 'local');
  assert.equal(await page.inputValue('#direction'), 'balanced');
  assert.ok(!await page.isVisible('#strengthField'));
  await page.keyboard.press('Control+Enter');
  await checkFirstLine(page, 'keyboard');
  const prompt = await page.textContent('#prompt');
  assert.ok(prompt.trim() && prompt.includes('待办事项') && prompt.includes('负责人'));
  await page.click('#copyResult');
  assert.equal(await page.evaluate(() => window.copied), prompt);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await page.click('#adopt');
  assert.equal(await page.inputValue('#draft'), prompt);
  const edited = prompt + '\n保留原意。';
  await page.fill('#draft', edited);
  await page.click('#copyBtn');
  assert.equal(await page.evaluate(() => window.copied), edited);
  await page.keyboard.press('Escape');
  await checkSingle(page);
  await page.click('#cancel');
  assert.equal(await page.textContent('#prompt'),'');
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
    await page.click('#optimize');
    await checkFirstLine(page, label);
    assert.ok(await fits(), 'results overflow ' + label);
    const content = await page.textContent('#prompt');
    assert.ok(content.includes(task) && content.includes('仅输出原有内容'));
    assert.equal(await page.evaluate(() => window.x), undefined);
    await page.click('#backEdit');
    await checkEditor(page);
    assert.equal(await page.inputValue('#original'), task);
    assert.equal(await page.inputValue('#direction'), 'custom');
    assert.equal(await page.inputValue('#custom'), '仅输出原有内容');
  }
  await page.setViewportSize({width:940,height:780});
  await page.click('#deep');
  assert.equal(await page.inputValue('#draft'), '$prompt-lens\n方向=仅输出原有内容\n强度=标准\n' + task);
  await page.fill('#draft', '长'.repeat(500));
  await page.click('#openBtn');
  assert.match(await page.textContent('#status'), /较长/);
  await page.keyboard.press('Escape');
  await page.fill('#original', '新需求');
  assert.ok(!await page.isVisible('#results'));
  await page.click('#optimize');
  await checkFirstLine(page, 'revised');
  assert.ok((await page.textContent('#prompt')).includes('新需求'));
  assert.ok(!(await page.textContent('#prompt')).includes(task));
  await page.close();
}

// The real loopback server and browser transport are used with an isolated runner.
async function checkLoopback(browser) {
  const {startServer} = await import('../mcp/web.mjs');
  const sent = [];
  const {createSettings}=await import('../mcp/settings.mjs');
  const app = await startServer({draftWriter:null,store:createSettings({persistent:false}),runner:async args => {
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
    const text = await page.inputValue('#original');
    assert.equal(sent.length,0);
    await page.click('#optimize');
    await checkFirstLine(page,'loopback');
    assert.equal(sent[0].text, text);
    assert.equal(await page.textContent('#prompt'),'定向结果 1');
    await page.fill('#feedback','保留原话');
    await page.click('#refine');
    await checkFirstLine(page,'loopback revision');
    assert.deepEqual(sent[1].previous,'定向结果 1');
    assert.equal(sent[1].feedback,'保留原话');
    assert.equal(await page.textContent('#prompt'),'定向结果 2');
    await page.click('#backEdit');
    await app.close();
    await page.click('#optimize');
    await page.waitForSelector('#fallbackLocal');
    assert.match(await page.textContent('#notice'), /重新运行/);
    assert.equal(await page.inputValue('#original'), text);
    await page.click('#fallbackLocal');
    await checkFirstLine(page, 'loopback explicit fallback');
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
  capabilities = {message:{text:{}}}, version = '26.1218.6710', ai = false, configured = false,
  holdDraft = false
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
      } else if (method === 'tools/call') {
        if (params.name==='api_status') {
          respond({structuredContent:{configured,endpoint:configured?'https://api.deepseek.com/chat/completions':'',
            model:configured?'deepseek-flash':'',defaultApi:configured,editable:false,hasKey:configured,storage:''}});
          return;
        }
        window.calls.push({id, ...params});
      } else if (method === 'notifications/cancelled') {
        window.cancellations.push(params.requestId);
      }
    });
    frame.srcdoc = html;
  }, {html, capabilities, version, ai, configured, holdDraft});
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
  const {page, view, click} = await simulatedHost(browser, options);
  await view.locator('#engine').selectOption('local');
  await click('#sample');
  await click('#optimize');
  await checkFirstLine(view, 'MCP frame without AI');
  await click('#adopt');
  assert.ok(await view.locator('#confirm').isVisible());
  assert.equal(await view.locator('#draft').inputValue(), await view.locator('#prompt').textContent());
  const open = view.locator('#openBtn');
  assert.ok(!await open.isVisible() || await open.isDisabled());
  await click('#confirm .close');
  assert.deepEqual(await page.evaluate(() => window.received), []);
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  await page.close();
}

async function checkDraftInsertion(browser, edit) {
  const {page, view, click} = await simulatedHost(browser, {capabilities:draftCapabilities, holdDraft:!edit});
  await view.locator('#engine').selectOption('local');
  await click('#sample');
  await click('#optimize');
  await checkFirstLine(view, 'MCP draft insertion', true);
  let prompt = await view.locator('#prompt').textContent();
  assert.deepEqual(await page.evaluate(() => window.received), []);
  if (edit) {
    await click('#editResult');
    assert.ok(await view.locator('#confirm').isVisible());
    assert.equal(await view.locator('#draft').inputValue(), prompt);
    prompt += '\n按原有顺序。';
    await view.locator('#draft').fill(prompt);
    await click('#openBtn');
    await click('#permission .close');
    assert.deepEqual(await page.evaluate(() => window.received), []);
    assert.equal(await view.locator('#draft').inputValue(), prompt);
    await click('#openBtn');
    await click('#accept');
    await page.waitForFunction(() => window.received.length > 0);
  } else {
    await click('#adopt');
    await page.waitForFunction(() => window.received.length > 0);
    assert.equal(await view.locator('dialog[open]').count(), 0);
    // Hold the response while repeating the gesture, even if the first click disabled the button.
    await view.locator('#adopt').evaluate(button => { button.click(); button.click(); });
    await page.evaluate(() => window.acknowledgeDraft());
    assert.equal(await view.locator('dialog[open]').count(), 0);
  }
  const received = await page.evaluate(() => window.received);
  assert.equal(received.length, 1, edit ? 'only confirmed edits may be inserted' : 'rapid clicks must produce only one draft request');
  assert.equal(received[0].role, 'user');
  assert.deepEqual(received[0]._meta['openai/message'], {target:'active', send:false});
  assert.deepEqual(received[0].content, [{type:'text', text:'直接执行：\n' + prompt}]);
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  await page.close();
}

async function checkApiHost(browser) {
  const {page, view, click, getCall, succeed} = await simulatedHost(browser, {ai:true,configured:true});
  await view.getByText(/api\.deepseek\.com/).waitFor({state:'visible'});
  assert.equal(await view.locator('#engine').inputValue(),'api');
  await click('#apiSettings');
  assert.ok(!await view.locator('#apiKey').isVisible());
  assert.ok(!await view.locator('#apiSave').isVisible());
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
  assert.equal(await view.locator('#prompt').textContent(),'整理会议记录。');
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
  assert.equal(await input('#engine'), 'ai');
  assert.equal(await input('#direction'), 'auto');
  assert.equal(await input('#strength'), 'standard');
  assert.ok(await view.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.evaluate(() => window.calls.length), 0);
  const positions = () => view.locator('.editor').evaluate(editor => {
    const origin = editor.getBoundingClientRect();
    return ['.textSlot', '#controls', '#engine', '#direction', '#strength'].map(selector => {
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
  assert.equal(await text('#prompt'), first);
  assert.match(await text('#roundInfo'), /第\s*1\s*轮/);
  assert.match(await text('#roundInfo'), /编程/);
  assert.ok(await view.locator('#nextRound').isVisible());
  await click('#refine');
  assert.ok((await text('#refineNotice')).trim());
  assert.equal(await page.evaluate(() => window.calls.length), 2);

  await fill('#feedback', feedback);
  await click('#refine');
  const revision = await getCall(2);
  assert.deepEqual(await positions(), initialLayout, 'options moved during revision');
  assert.equal(revision.arguments.text, task);
  assert.equal(revision.arguments.feedback, feedback);
  assert.deepEqual(revision.arguments.previous, first);
  await fail(revision);
  await visible('#refineNotice');
  await checkSingle(view, true);
  assert.equal(await input('#feedback'), feedback);
  assert.equal(await text('#prompt'), first);
  assert.match(await text('#roundInfo'), /第\s*1\s*轮/);

  await click('#refine');
  const stopped = await getCall(3);
  await page.keyboard.press('Escape');
  await cancelled(stopped);
  await checkSingle(view, true);
  assert.equal(await input('#feedback'), feedback);
  assert.equal(await text('#prompt'), first);
  await succeed(stopped, '迟到结果');
  await view.locator('#feedback').press('Control+Enter');
  const retry = await getCall(4);
  assert.deepEqual(retry.arguments.previous, first);
  assert.equal(retry.arguments.feedback, feedback);
  await succeed(retry, second);
  await checkFirstLine(view, 'AI round two', true);
  assert.equal(await text('#prompt'), second);
  assert.equal(await input('#feedback'), '');
  assert.match(await text('#roundInfo'), /第\s*2\s*轮/);
  await click('#editResult');
  assert.ok(await view.locator('#confirm').isVisible());
  assert.equal(await input('#draft'), second);
  await click('#confirm .close');
  await click('#backEdit');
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
  await visible('#fallbackLocal');
  await checkEditor(view);
  assert.equal(await input('#engine'), 'ai');
  assert.equal(await input('#original'), task);
  assert.equal(await input('#custom'), '保留技术名词');
  await click('#fallbackLocal');
  await checkFirstLine(view, 'AI error with explicit local fallback', true);
  assert.ok((await text('#prompt')).includes('保留技术名词'));
  assert.ok(!await view.locator('#nextRound').isVisible());
  assert.equal(await page.evaluate(() => window.calls.length), 6);
  assert.deepEqual(await page.evaluate(() => window.received), []);
  await page.close();
}

module.exports = {checkEditor, checkGenerating, checkSingle};
if (require.main === module) (async () => {
  const browser = await chromium.launch({headless:true});
  try {
    await standalone(browser);
    await checkLoopback(browser);
    await checkDraftFallback(browser, {version:'1.0', capabilities:draftCapabilities});
    await checkDraftFallback(browser, {});
    await checkDraftFallback(browser, {capabilities:{experimental:draftCapabilities.experimental}});
    await checkDraftFallback(browser, {capabilities:{...draftCapabilities, message:{text:true}}});
    await checkDraftFallback(browser, {capabilities:{...draftCapabilities, experimental:{'openai/message':true}}});
    await checkDraftInsertion(browser, false);
    await checkDraftInsertion(browser, true);
    await checkAI(browser);
    await checkApiHost(browser);
    assert.deepEqual(errors, []);
    console.log('PASS offline, loopback, in-place generation and revision, single tailored prompt, copy, edits, 10 viewports, MCP drafts, simulated Codex AI, cancellation, retry, feedback and explicit fallback.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
