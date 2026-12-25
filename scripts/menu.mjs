import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const reader = createInterface({input:process.stdin, output:process.stdout});
const call = (file, ...args) => {
  const task = fileURLToPath(new URL('../' + file, import.meta.url));
  const run = spawnSync(process.execPath, [task,...args], {stdio:'inherit',windowsHide:true});
  if (run.status !== 0) console.error('操作未完成，请检查上方说明。');
};
const skill = (...args) => call('setup.mjs', ...args);
const panel = op => call('panel-setup.mjs', op);
try {
  for (;;) {
    console.log(`
  Prompt Lens  ·  安装与配置

  1  安装或切换到主动模式     2  安装或切换到被动模式
  3  设置默认优化方向         4  检查技能状态
  5  注册会话面板             6  移除会话面板
  7  卸载技能                 8  启动智能面板
  9  编辑全局提示词          10  查看侧栏入口状态
 11  开启左侧入口            12  关闭左侧入口
  0  退出

  左侧入口随 Codex 加载，点击后打开。右侧会话入口独立保留。
`);
    const option = (await reader.question('请选择数字并按回车 > ')).trim();
    if (option === '0' || !option) break;
    if (option === '9') { reader.close(); call('mcp/launch.mjs', '--prompt'); break; }
    if (option === '1') skill('active');
    else if (option === '2') skill('passive');
    else if (option === '3') {
      const d = (await reader.question('1 通用  2 编程  3 写作  4 忠实整理  5 自定义 > ')).trim();
      if (d === '5') {
        const custom = (await reader.question('希望如何优化 > ')).trim();
        if (custom) skill('set','--custom=' + custom);
      } else if (/^[1-4]$/.test(d)) skill('set','--direction',['balanced','code','writing','faithful'][Number(d)-1]);
    }
    else if (option === '4') skill('status');
    else if (option === '5') panel('install');
    else if (option === '6') panel('remove');
    else if (option === '7') skill('uninstall');
    else if (option === '10') panel('status');
    else if (option === '11') panel('sidebar-on');
    else if (option === '12') panel('sidebar-off');
    else if (option === '8') { reader.close(); call('mcp/launch.mjs'); break; }
  }
} finally { reader.close(); }
