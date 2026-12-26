import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../panel/index.html', import.meta.url), 'utf8');

test('the release page offers only the configured API and cannot fall back to a local rewrite', () => {
  assert.doesNotMatch(page, /本地规则|Codex AI|id="engine"|id="apiDefault"|globalThis\.PromptLens\s*=|PromptLens\.optimize/);
  assert.match(page, /args\.engine = 'api'/);
});

test('the release page ships with a setup guide, a model shortcut and a before\/after editor', () => {
  for (const id of ['onboarding','apiShortcut','launchGuide','modelBadge','original','prompt','optimize']) {
    assert.equal(page.split('id="' + id + '"').length, 2, id);
  }
  assert.match(page, /接入你的 API/);
  assert.match(page, /服务地址/);
  assert.match(page, /模型名/);
  assert.match(page, /密钥/);
});
