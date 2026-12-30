import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultPrompt, inputSchema, validateInput } from '../mcp/optimizer.mjs';

test('the Skill and README carry the full multiline model default', () => {
  assert.ok(defaultPrompt.startsWith('You are a Prompt Engineering Expert'));
  assert.ok(defaultPrompt.endsWith('Use canvas"\nEnhanced prompt:'));
  for (const path of ['../skills/prompt-lens/SKILL.md', '../README.md']) {
    const markdown = readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const fence = '```';
    assert.ok(markdown.includes(fence + 'text\n' + defaultPrompt + '\n' + fence), path);
  }
});


const draft = { text: '保留 17 和变量 $x，private-draft。', direction: 'auto', strength: 'standard' };
const revision = {
  ...draft, direction: 'custom', custom: '保留问答 private-custom', strength: 'deep',
  previous: 'private-previous', feedback: '去掉重复段落\nprivate-feedback'
};
const cleanError = (expected = /\S/) => error => {
  assert.equal(typeof error.publicMessage, 'string');
  assert.match(error.publicMessage, expected);
  assert.doesNotMatch(error.publicMessage, /private-|sk-test-|secret\.txt/);
  return true;
};

test('schema and validation accept exact limits and drop irrelevant custom preferences', () => {
  const max = {
    text: '课'.repeat(20000), direction: 'custom', strength: 'deep', custom: '方'.repeat(1500),
    previous: '甲'.repeat(30000), feedback: '留'.repeat(3000)
  };
  assert.deepEqual(validateInput(max), max);
  assert.deepEqual(validateInput({ ...draft, custom: 'unused' }), draft);
  assert.equal(inputSchema.additionalProperties, false);
  assert.deepEqual(inputSchema.required.slice().sort(), ['direction', 'text']);
  assert.deepEqual(inputSchema.properties.previous, { type: 'string', minLength: 1, maxLength: 30000 });
  for (const [name, { maxLength }] of Object.entries(inputSchema.properties)) {
    if (maxLength) assert.equal(max[name].length, maxLength);
  }
});

test('strength defaults to deep and rejects retired values before sending', () => {
  assert.deepEqual(inputSchema.properties.strength.enum, ['standard', 'deep']);
  assert.equal(inputSchema.properties.strength.default, 'deep');
  assert.equal(validateInput({ text: draft.text, direction: draft.direction }).strength, 'deep');
  assert.equal(validateInput(draft).strength, 'standard');
  assert.throws(() => validateInput({ ...draft, strength: 'light' }), cleanError(/标准.*深度/));
});

test('invalid inputs and incomplete revisions fail validation before any API call', () => {
  const { previous, feedback } = revision;
  const invalid = [
    null, [], 1, 'plain', {}, { ...draft, command: 'private-command' }, { ...draft, globalPrompt: 'override' },
    ...[null, 0, '', '  ', 'a\0b', 'x'.repeat(20001)].map(text => ({ ...draft, text })),
    ...['constructor', '__proto__', '', [], 'custom', 'invalid'].map(direction => ({ ...draft, direction })),
    ...['toString', null, 'invalid', 1].map(strength => ({ ...draft, strength })),
    ...['', '  ', 'a\0b', 'a'.repeat(1501), 12].map(custom => ({ ...revision, custom })),
    { ...draft, feedback }, { ...draft, previous }, { ...revision, feedback: ' ' },
    { ...revision, feedback: 'x'.repeat(3001) },
    { ...draft, a: 'x' }, { ...draft, b: 'y' },
    ...[null, [], { a: 'x', b: 'y' }, { prompt: 'x' }, '', '  ', 'a\0b',
      'x'.repeat(30001)].map(previous => ({ ...revision, previous }))
  ];
  for (const input of invalid) assert.throws(() => validateInput(input), cleanError());
});
