import test from 'node:test';
import assert from 'node:assert/strict';
import { directOptimize } from '../mcp/direct.mjs';

// Exercise the real direct transport, with no network or access to saved settings.
const input = { text: '整理需求', direction: 'auto', strength: 'standard' };
const config = { endpoint: 'https://example.invalid/v1/chat/completions', model: 'mock', key: 'test-only-key' };
const promptStore = { status: () => ({ prompt: '测试规则' }) };
function run(parts, chunks) {
  const fetchImpl = async () => {
    if (!Array.isArray(parts)) {
      return new Response(JSON.stringify({ choices: [{ message: { content: parts }, finish_reason: 'stop' }] }));
    }
    const events = parts.map(content => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n');
    return new Response(events.join('') + 'data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  };
  return directOptimize(input, { config, promptStore, fetchImpl, onDelta: text => chunks.push(text) });
}

test('both transports remove leading think blocks before publishing any characters', async () => {
  const prompt = '保留文字 <think>示例</think> 与换行。\n第二行。';
  const raw = '\n<think>hidden<think>nested</think>\ntext</think> \n<think>hidden again</think>\n' + prompt;
  for (const source of [raw, [raw], Array.from(raw), ['\n<th', 'ink>hidden', ' text</thin', 'k>', '\n', prompt]]) {
    const chunks = [];
    const result = await run(source, chunks);
    assert.equal(result.prompt, prompt);
    assert.equal(chunks.join(''), prompt);
  }
});

test('ordinary markup, indentation and partial lookalikes stay literal', async () => {
  for (const prompt of ['  <thing>example</thing>', '\n<thinkable>', '<th', '  <think', '示例 <think>未闭合']) {
    const chunks = [];
    const result = await run(Array.from(prompt), chunks);
    assert.equal(result.prompt, prompt);
    assert.equal(chunks.join(''), prompt);
  }
});

test('unterminated and reasoning-only responses fail without exposing the hidden text', async () => {
  for (const raw of ['<think>hidden', '<think>hidden</thin', '<think>hidden</think> \n', '<think><think>nested</think>hidden']) {
    for (const source of [raw, Array.from(raw)]) {
      const chunks = [];
      await assert.rejects(run(source, chunks), /未返回完整/);
      assert.deepEqual(chunks, []);
    }
  }
});

test('key guarding still applies to hidden text and to the visible stream', async () => {
  for (const source of [
    ['<think>test-on', 'ly-key</think>正文'],
    ['<think>omitted</think>test-', 'only-', 'key']
  ]) {
    const chunks = [];
    await assert.rejects(run(source, chunks), /密钥/);
    assert.deepEqual(chunks, []);
  }
});
