#!/usr/bin/env node
// Optional one-shot hook for a user's explicit API optimization request.
// Input is one JSON object on stdin. No prompt or credential in command flags.
import { getSettings, getConfig } from './settings.mjs';
import { directOptimize } from './direct.mjs';

async function main() {
  if (process.argv.length===3 && process.argv[2]==='--status') {
    const {configured,endpoint,model}=await getSettings();
    console.log(JSON.stringify({configured,endpoint,model}));
    return;
  }
  if (process.argv.length!==2 || process.stdin.isTTY)
    throw Error('invalid input');
  const chunks=[];
  let size=0;
  for await (const chunk of process.stdin) {
    size+=chunk.length;
    if (size>512*1024) throw Error('too large');
    chunks.push(chunk);
  }
  const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
  const {apiEndpoint,apiModel,...input}=JSON.parse(raw);
  const config=await getConfig();
  if (config.endpoint!==apiEndpoint || config.model!==apiModel) {
    throw Object.assign(Error(),{publicMessage:'目标与本机设置不一致，请核对服务和模型。'});
  }
  const {prompt}=await directOptimize(input,{config});
  process.stdout.write(prompt+'\n');
}
main().catch(error=>{
  console.error(error?.publicMessage || '无法完成定向优化。请检查标准输入中的 JSON 或本机 API 设置。');
  process.exitCode=1;
});
