import { readFileSync, writeFileSync } from 'node:fs';
const file = name => new URL('../panel/' + name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8').replace(/\r\n/g, '\n').trimEnd();
const html = read('template.html').replace('/* STYLE */', () => read('style.css') + '\n' + read('updates.css'))
  .replace('/* ENGINE */', () => read('engine.js')).replace('/* AI */', () => read('ai.js'))
  .replace('/* PROMPT */', () => read('prompt.js') + '\n' + read('updates.js'))
  .replace('/* UI */', () => read('ui.js')) + '\n';
if (process.argv.includes('--check')) {
  if (html.trimEnd() !== read('index.html')) throw new Error('请运行 node scripts/build.mjs 重新生成面板。');
} else writeFileSync(file('index.html'), html);
