// Uses temporary preferences, in-memory settings, a mock model and a fake draft writer.
const { chromium } = require('playwright');
const { mkdtempSync, readFileSync, existsSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const capture = process.argv.includes('--screenshots');
const docs = name => join(__dirname, '..', 'docs', name + '.png');

(async () => {
  const { startServer } = await import('../mcp/web.mjs');
  const { createSettings } = await import('../mcp/settings.mjs');
  const { createPromptStore, defaultPrompt } = await import('../mcp/optimizer.mjs');
  const home = mkdtempSync(join(tmpdir(), 'lens-pref-'));
  const promptStore = createPromptStore({home});
  const file = join(home, 'prompt-lens', 'global-prompt.txt');
  const store = createSettings({home,persistent:false});
  await store.save({endpoint:'https://api.deepseek.com',model:'deepseek-flash',key:'demo-only',defaultApi:true});
  const text = '请将这次会议记录整理成两部分：决定和待办事项。只保留会议中明确提到的内容，不要补写未提及的负责人。';
  let finish, inserted;
  const apiRunner = (_, {signal}) => new Promise(resolve => {
    finish = () => resolve({prompt:text,direction:'auto'});
    signal.addEventListener('abort', () => resolve(), {once:true});
  });
  const server = await startServer({store,promptStore,apiRunner,draftWriter:async value=>{inserted = value.text;return "ok";}});
  const browser = await chromium.launch({headless:true});
  try {
    assert(readFileSync(join(__dirname,'../skills/prompt-lens/SKILL.md'),'utf8').replace(/\r\n/g,'\n').includes(defaultPrompt));
    const view = await browser.newPage({viewport:{width:960,height:900},deviceScaleFactor:1.5});
    view.setDefaultTimeout(4500);
    const errors=[];
    view.on('pageerror',e=>errors.push(e.message));
    await view.route('**/*',r=> new URL(r.request().url()).origin === new URL(server.url).origin ?
      r.continue() : r.abort());
    const click = id=>view.click('#'+id);
    const loaded = () => view.waitForFunction(()=>!document.querySelector('#globalPrompt').disabled);
    const saved = () => view.waitForFunction(()=>document.querySelector('#promptStatus').textContent.includes('已保存'));
    await view.goto(server.url+'#prompt');
    await loaded();
    assert.equal(await view.inputValue('#globalPrompt'),defaultPrompt);
    assert(!existsSync(file));
    if(capture) await view.locator('#promptDialog').screenshot({path:docs('global-prompt')});
    for(const width of [320,360,390,415,489,540,621,720,960]) {
      await view.setViewportSize({width,height:900});
      assert.ok(await view.evaluate(()=>['html','header','#promptDialog'].every(sel=>{
        const el=document.querySelector(sel);
        return el.scrollWidth<=el.clientWidth+1;
      })), 'overflow at '+width);
    }
    await view.fill('#globalPrompt','   ');
    assert(await view.isDisabled('#promptSave'));
    const custom='只优化表达，保留口语和问答。\n保留 {{name}} 和 <原文>。';
    await view.fill('#globalPrompt',custom);
    await click('promptSave');
    await saved();
    assert.equal(readFileSync(file,'utf8'),custom);
    await view.reload();
    await loaded();
    assert.equal(await view.inputValue('#globalPrompt'),custom);
    await click('promptReset');
    assert.equal(await view.inputValue('#globalPrompt'),defaultPrompt);
    await click('promptClose');
    assert.equal(promptStore.status().prompt,custom);
    await click('promptSettings');
    await loaded();
    await click('promptReset');
    await click('promptSave');
    await saved();
    assert(!existsSync(file));
    await click('promptClose');
    await view.waitForFunction(()=>document.querySelector('#engine').value==='api');
    await click('sample');
    await view.mouse.move(1,1);
    if(capture) await view.screenshot({path:docs('preview'),fullPage:true});
    await click('optimize');
    await view.locator('.orbit').waitFor();
    await view.emulateMedia({colorScheme:'dark'});
    await view.setViewportSize({width:420,height:830});
    if(capture) await view.locator('.editor').screenshot({path:docs('loading')});
    assert.equal(typeof finish,'function');
    finish();
    await view.locator('#prompt').waitFor();
    assert.equal(await view.inputValue('#prompt'),text);
    assert.equal(await view.locator('#editResult,#backEdit,dialog[open]').count(),0);
    assert.equal(await view.textContent('#adopt'),'填入对话框');
    assert.equal(await view.textContent('#copyResult'),'复制');
    assert(await view.isEditable('#prompt'));
    if(capture) await view.locator('.editor').screenshot({path:docs('draft')});
    await view.emulateMedia({colorScheme:'light'});
    await view.setViewportSize({width:960,height:980});
    if(capture) await view.screenshot({path:docs('result'),fullPage:true});
    await view.fill('#prompt','按原文整理，不补写负责人。');
    await click('skip');
    await click('adopt');
    await view.waitForFunction(()=>document.querySelector('#adopt').textContent==='已填入');
    assert.equal(inserted,'按原文整理，不补写负责人。');
    assert.deepEqual(errors,[]);
    console.log('PASS prefilled editor, save/reload/reset, sizing, exact edited draft with no secondary dialog.');
  } finally {
    await browser.close();
    await server.close();
    rmSync(home,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
