// Real bundle and browser layout, with in-memory settings and no external requests.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');

const html = readFileSync(join(__dirname, '../panel/index.html'), 'utf8');
const widths = [700, 500, 400, 360, 320, 280, 240];
const config = {
  configured:true, editable:true, model:'model-'+'long-name-'.repeat(10),
  endpoint:'https://model.example.org/v1/chat/completions', hasKey:false
};
const preference = {prompt:'保留原文。', defaultPrompt:'保持简明。', customized:true};

// Vertical scrolling is expected. Horizontal clipping and unreachable controls are not.
async function fit(page, view, state, required) {
  for (const width of widths) {
    const height = width <= 280 ? 270 : 760;
    await page.setViewportSize({width,height});
    const issues = await view.evaluate(({width,required}) => {
      const problems = [];
      const bounds = document.documentElement;
      const root = document.querySelector('dialog[open]') || bounds;
      if (innerWidth !== width) problems.push('viewport '+innerWidth);
      if (bounds.scrollWidth > bounds.clientWidth+1 || root.scrollWidth > root.clientWidth+1)
        problems.push('horizontal scroll');
      for (const selector of required.split(' ')) {
        const el = root.querySelector(selector);
        if (!el?.getClientRects().length || getComputedStyle(el).visibility !== 'visible')
          problems.push(selector+' missing');
      }
      if (root === bounds) {
        const labels = ['全局提示词','API 设置','使用说明'];
        const buttons = ['promptSettings','apiSettings','info'].map(id=>document.getElementById(id));
        buttons.forEach((button,i)=>{
          if (!button?.innerText.includes(labels[i])) problems.push(labels[i]+' hidden');
        });
      }
      for (const el of root.querySelectorAll('button, textarea, input, select, summary, .slotHead, .brand')) {
        if (!el.getClientRects().length) continue;
        const box = el.getBoundingClientRect();
        const name = el.id || el.className || el.tagName;
        if (!box.width || !box.height || box.left < -1 || box.right > bounds.clientWidth+1)
          problems.push(name+' out of bounds');
        if (el.matches('#promptSave, #promptClose, #promptReset') && (box.top < 0 || box.bottom > innerHeight+1))
          problems.push(name+' not reachable in short dialog');
        if (el.matches('button, .slotHead') && el.scrollWidth > el.clientWidth+1)
          problems.push(name+' clipped');
      }
      return problems;
    },{width,required});
    assert.deepEqual(issues,[],state+' at '+width+'px: '+issues.join(', '));
  }
}

async function embed(page, mode) {
  const flags = mode === 'legacy' ? '' : mode === 'utilities' ? 'data-lens-utilities="1" ' :
    'data-lens-utilities="1" data-lens-prompt="1" ';
  const entry = mode === 'home' ? 'data-entry="global" ' : '';
  const source = html.replace('<html ','<html '+entry+flags);
  await page.setContent('<style>*{margin:0;border:none}iframe{display:block;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts"></iframe>');
  await page.evaluate(({source,config,preference})=>{
    const frame = document.querySelector('iframe');
    window.promptOps=[];
    addEventListener('message',event=>{
      if (event.source !== frame.contentWindow || event.data?.jsonrpc !== '2.0') return;
      const {id,method,params} = event.data;
      const reply = result => event.source.postMessage({jsonrpc:'2.0',id,result},'*');
      if (method==='ui/initialize') {
        reply({protocolVersion:'2026-01-26',hostInfo:{name:'mock',version:'26.1218.6710'},
          hostCapabilities:{serverTools:{},message:{text:{}},experimental:{'openai/message':{}}}});
      } else if (method==='ui/open-link') {
        window.link=params.url;
        reply({});
      } else if (method==='tools/call') {
        if (params.name==='lens_prompt') {
          const args = params.arguments;
          window.promptOps.push(args);
          if (args.op==='save') preference.prompt=args.prompt;
          if (args.op==='reset') preference.prompt=preference.defaultPrompt;
          preference.customized=preference.prompt!==preference.defaultPrompt;
        }
        const responses = {
          api_status:{...config,editable:false},
          lens_updates:{current:'1.0.0',auto:false},
          open_lens_settings:{url:'http://127.0.0.1:5151/#api'},
          lens_prompt:preference
        };
        if (!Object.hasOwn(responses, params.name)) throw Error('Unexpected tool '+params.name);
        reply({structuredContent:responses[params.name]});
      }
    });
    frame.srcdoc=source;
  },{source,config,preference});
  return page.frames().find(frame=>frame.parentFrame());
}

async function checkDialogs(page,view,mode) {
  const click = selector => view.locator(selector).click();
  await view.locator('#modelName').filter({hasText:config.model}).waitFor();
  await fit(page,view,mode+' header','#promptSettings #apiSettings #info #modelBadge #original #direction #strength #optimize');
  if (mode!=='web') assert.deepEqual(await page.evaluate(()=>window.promptOps),[]);
  await click('#promptSettings');
  if (mode==='legacy' || mode==='utilities') {
    await view.locator('#promptFallback').waitFor();
    await fit(page,view,mode+' fallback','#promptFallback #promptClose');
    if (mode==='utilities') {
      await click('#promptLaunch');
      await view.locator('#promptLink').waitFor();
      await fit(page,view,'prompt link','#promptLaunch #promptLink #promptClose');
      await page.waitForFunction(()=>!!window.link);
      assert.equal(await page.evaluate(()=>window.link),'http://127.0.0.1:5151/#prompt');
      assert.equal(await view.locator('#promptLink').inputValue(),'http://127.0.0.1:5151/#prompt');
    }
    assert.deepEqual(await page.evaluate(()=>window.promptOps),[]);
  } else {
    await view.locator('#globalPrompt:enabled').waitFor();
    assert.equal(await view.locator('#globalPrompt').inputValue(),preference.prompt);
    await view.fill('#globalPrompt','更改测试。');
    await fit(page,view,mode+' prompt','#globalPrompt #promptClose #promptSave #promptReset');
    if (mode==='web') {
      await view.locator('#promptSave').click({trial:true});
      await click('#promptReset');
    } else {
      const saved = () => view.locator('#promptStatus').filter({hasText:'已保存'}).waitFor();
      await click('#promptSave');
      await saved();
      await click('#promptReset');
      assert.equal(await view.locator('#globalPrompt').inputValue(),preference.defaultPrompt);
      assert.equal(await page.evaluate(()=>window.promptOps.length),2);
      await click('#promptSave');
      await saved();
      assert.deepEqual(await page.evaluate(()=>window.promptOps),
        [{op:'status'},{op:'save',prompt:'更改测试。'},{op:'reset'}]);
    }
  }
  await click('#promptClose');
  await click('#apiSettings');
  await view.locator('#apiTarget').filter({hasText:config.model}).waitFor();
  await fit(page,view,mode+' API','#apiClose #apiTarget '+(mode==='legacy'?'#apiRefresh':'#apiChange'));
  if (mode==='web') {
    await click('#apiChange');
    await fit(page,view,'API editor','#apiClose #apiSave #apiClear #apiModel #apiEndpoint #apiKey');
    await view.locator('#apiSave').click({trial:true});
  } else if (mode==='thread') {
    await click('#apiChange');
    await view.locator('#apiLinkBox').waitFor();
    await fit(page,view,'settings link','#apiLink #copyLink #apiRefresh');
  }
  await click('#apiClose');
  await click('#info');
  await view.locator('summary').filter({hasText:'全局提示词'}).click();
  await fit(page,view,mode+' help','.close summary');
  await click('#about .close');
}

(async()=>{
  const {startServer} = await import('../mcp/web.mjs');
  const browser = await chromium.launch({headless:true});
  let server, release;
  const holding = new Promise(resolve=>{release=resolve;});
  const errors = [];
  try {
    let connected = false;
    server = await startServer({
      store:{getConfig:()=>config,getSettings:()=>connected?config:{configured:false,editable:true,model:'',endpoint:''}},
      promptStore:{status:()=>preference},updater:{automatic:()=>false},
      draftWriter:async()=>'ok',
      apiRunner:async(input,{onDelta})=>{
        onDelta('正在生成');
        await holding;
        return {prompt:'简短的测试结果',direction:input.direction};
      }
    });
    for (const mode of ['web','thread','home','legacy','utilities']) {
      const page = await browser.newPage({colorScheme:mode==='web'?'light':'dark',serviceWorkers:'block'});
      page.setDefaultTimeout(4000);
      page.on('pageerror',err=>errors.push(err.message));
      await page.route('**/*',r=>r.request().url().startsWith(server.url)?r.continue():r.abort());
      if (mode==='web') {
        await page.goto(server.url);
        await page.locator('#apiShortcut').waitFor();
        await fit(page,page.mainFrame(),'setup','#onboarding #apiShortcut #promptSettings #apiSettings #info');
        await page.click('#apiShortcut');
        await fit(page,page.mainFrame(),'first API','#apiEndpoint #apiModel #apiKey #apiSave #apiClose');
        await page.click('#apiClose');
        connected=true;
        await page.reload();
      }
      const view = mode==='web' ? page.mainFrame() : await embed(page,mode);
      await checkDialogs(page,view,mode);
      if (mode==='web') {
        await view.fill('#original','原'.repeat(10000));
        await view.selectOption('#direction','custom');
        await view.fill('#custom','保留原意。');
        await fit(page,view,'editor','#custom #original #sample #clear #deep #optimize');
        await view.click('#deep');
        await fit(page,view,'copy dialog','#draft #copyBtn #openBtn .close');
        await view.click('#confirm .close');
        await view.click('#optimize');
        await view.locator('#streamText').waitFor();
        await fit(page,view,'streaming','#progressHead #stop #optimize #streamText');
        await view.locator('#stop').click({trial:true});
        release();
        await view.locator('#prompt:not([readonly])').waitFor();
        await view.fill('#prompt','改'.repeat(10000));
        await view.fill('#feedback','更精简一些。');
        await fit(page,view,'revision','#clearResult #prompt #copyResult #adopt #feedback #refine');
        for (const id of ['copyResult','adopt','refine']) await view.locator('#'+id).click({trial:true});
      }
      await page.close();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS narrow layouts at '+widths.join('/')+'px, short dialogs, web and MCP, streaming and feedback.');
  }finally{
    release();
    await browser.close();
    await server?.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
