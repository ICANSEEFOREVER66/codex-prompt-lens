#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { installedPanel, currentVersion } from './updates.mjs';

// After an in-place update the old download may still be on the desktop.
function serverModule() {
  try {
    const local = installedPanel();
    if (local && local.version.localeCompare(currentVersion,'en',{numeric:true}) > 0)
      return pathToFileURL(join(local.dir,'mcp','web.mjs'));
  } catch { /* A legacy or modified installation cannot replace this copy. */ }
  return new URL('./web.mjs',import.meta.url);
}

function openBrowser(url) {
  const [command, ...args] = process.platform === 'win32'
    ? [join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'), 'url.dll,FileProtocolHandler', url]
    : [process.platform === 'darwin' ? '/usr/bin/open' : 'xdg-open', url];
  const opener = spawn(command, args, {shell:false, windowsHide:true, stdio:'ignore'});
  const manual = () => console.error('请在浏览器打开上方地址。');
  opener.once('error', manual);
  opener.once('exit', code => { if (code) manual(); });
  opener.unref();
}

try {
  const {startServer} = await import(serverModule());
  const {url, close} = await startServer();
  const target = process.argv.includes('--prompt') ? new URL('#prompt', url).href : url;
  console.log(target);
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  if (!process.argv.includes('--no-open')) {
    console.log('Prompt Lens · 智能面板已启动。请保留此窗口，按 Ctrl+C 可停止。空闲两小时后自动关闭。');
    openBrowser(target);
  }
} catch {
  console.error('无法启动智能面板，请检查 Node.js 版本、面板文件和本机端口权限。');
  process.exitCode = 1;
}
