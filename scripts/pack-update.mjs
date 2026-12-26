#!/usr/bin/env node
// Run after scripts/build.mjs. Publish the resulting file as a GitHub Release
// asset alongside the full package. Never collect any files from an installation.
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { currentVersion, updateFiles, verifyBundle } from '../mcp/updates.mjs';

const sha = content => createHash('sha256').update(content).digest('hex');
const { name,version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
if (version !== currentVersion) throw Error('package.json 和更新模块版本不一致。');
const files = updateFiles.map(name => {
  const source = new URL('../' + name, import.meta.url);
  if (!lstatSync(source).isFile()) throw Error('更新文件异常 ' + name);
  const content = readFileSync(source,'utf8').replace(/^\uFEFF/,'');
  return { name, sha256:sha(content), content };
});
const bytes = Buffer.from(JSON.stringify({ format:1, product:name, version, files }));
verifyBundle(bytes, version);
const out = resolve(process.argv[2] || '.', 'prompt-lens-update-v' + version + '.json');
writeFileSync(out, bytes, { flag:'wx' });
console.log(sha(bytes) + '  ' + out);

