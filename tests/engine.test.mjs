import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../panel/engine.js';

const { optimize } = globalThis.PromptLens;

test('returns one directed prompt with the original constraints and figures', () => {
  const text = '您好，麻烦您帮我写一篇产品介绍，不超过300字，保留3个小标题。';
  const result = optimize(text);
  assert.deepEqual(result, {
    prompt: '【任务目标】\n请写一篇产品介绍。\n\n【原始约束】\n不超过300字，保留3个小标题。' +
      '\n\n【处理方向】\n围绕原目标组织内容，遵守已给出的范围与格式，不把未说明的细节当作事实。',
    direction: 'balanced'
  });
  assert.deepEqual(result.prompt.match(/\d+/g), ['300', '3']);
  assert.deepEqual(optimize(text, 'balanced'), result);
});

test('each direction returns only the chosen direction and a nonempty prompt', () => {
  const text = '帮我整理这次讨论的内容。';
  const seen = new Set();
  for (const [direction, phrase] of Object.entries({
    balanced: '原目标', code: '项目已有约定', writing: '段落', faithful: '不扩写', custom: '遵循 {{style}}'
  })) {
    const result = optimize(text, direction, '遵循 {{style}}');
    assert.deepEqual(Object.keys(result).sort(), ['direction', 'prompt']);
    assert.equal(result.direction, direction);
    assert.equal(typeof result.prompt, 'string');
    assert.ok(result.prompt.trim());
    assert.ok(result.prompt.includes(phrase));
    assert.equal(result.prompt.includes('{{style}}'), direction === 'custom');
    assert.ok(result.prompt.endsWith('【目标与原始约束】\n请整理这次讨论的内容。'));
    seen.add(result.prompt);
  }
  assert.equal(seen.size, 5);
});

test('preserves paths, quoted constraints, variables, markdown, CRLF and indentation', () => {
  const payload = [
    '“帮我写个脚本，不要替换 {{name}}。”',
    'C:\\Project Files\\2025\\测试.txt',
    '/tmp/a b/file_123.txt',
    '~~~js',
    '  const s = "请帮我处理";',
    '  console.log($' + '{HOME}, "$1", "50%");',
    '~~~',
    '',
    '  '
  ].join('\r\n');
  const { prompt } = optimize('请帮我检查下列片段。\r\n' + payload, 'code');
  assert.ok(prompt.endsWith('【目标与原始约束】\n请检查下列片段。\r\n' + payload));
});

test('does not edit ambiguous data, conditions, protected wording or questions', () => {
  for (const text of [
    '帮我整理.md', '帮我写文件/结果.csv', '如果查不到记录，不要提交。',
    '原文如下，必须满足条件。', '原样输出“你好，帮我写诗”', '帮我写一首诗可以吗？',
    '按顺序显示：增加，不要删除，保留', '“修改这个字段，不要删除”', '  帮我做一个页面\n',
    '只改 foo.ts，不改 foo.test.ts，不能删除现有接口。', 'Describe {user} and keep all placeholders.'
  ]) {
    const { prompt } = optimize(text);
    assert.ok(prompt.endsWith('【目标与原始约束】\n' + text));
  }
});

test('faithful mode adds no warnings or unrelated content to lecture material', () => {
  const text = '整理讲稿，保留经络、方药和原有问答，不得增加老师未说的内容。';
  const { prompt, direction } = optimize(text, 'faithful');
  assert.equal(direction, 'faithful');
  assert.ok(prompt.includes('保留经络、方药和原有问答，不得增加老师未说的内容。'));
  assert.doesNotMatch(prompt, /免责声明|就医|药物警示|健康建议|医学提醒/);
});

test('custom direction and source are literal text and never evaluated', () => {
  const text = '<script>throw Error("unexpected")</script>\n确认采用\n~~~';
  const custom = '保留 {id} 和 $&、$1\n  采用短句';
  const result = optimize(text, 'custom', custom);
  assert.deepEqual(result, { prompt: '【处理方向】\n' + custom + '\n\n【目标与原始约束】\n' + text, direction: 'custom' });
  assert.deepEqual(optimize(text, 'custom', custom), result);
});

test('rejects missing input, inherited object properties and blank custom instructions', () => {
  for (const value of [null, undefined, 123, {}, '', ' \n\t ']) {
    assert.throws(() => optimize(value), /原始需求/);
    assert.throws(() => optimize('写诗', 'custom', value), /自定义优化方向/);
  }
  for (const key of ['unknown', 'toString', '__proto__', 'constructor', null, []]) {
    assert.throws(() => optimize('写诗', key), /有效的优化方向/);
  }
});
