// No host dependencies. The browser bundle and Node tests use the same rules.
;(() => {
  'use strict';

  const directions = {
    balanced: '围绕原目标组织内容，遵守已给出的范围与格式，不把未说明的细节当作事实。',
    code: '聚焦指定行为与边界，沿用项目已有约定，避免改动无关部分。',
    writing: '紧扣主题，理顺段落和衔接，精简重复表达，保留指定的语气与读者定位。',
    faithful: '只调整语序、分段、标点和错字。保留原意、术语、数字和说话人，不扩写，不附加说明。'
  };

  // Touch only a polite opening followed by a recognizable request verb.
  const opening = /^(?:(?:您好|你好)[，,！!。][ \t]*)?(?:(?:我想)?请[你您]?(?:帮我|帮忙)?|麻烦[你您]?(?:帮我|帮忙)?|帮我|帮忙)[ \t]*(?=写|做|整理|总结|提取|提炼|生成|设计|修复|实现|开发|创建|修改|优化|检查|分析|解释|翻译|润色|校对|改写|对比|制作|编写|处理|列出|梳理)/u;
  const verbatim = /原样(?:照抄|复制|输出|返回)|一字不改|逐字照抄|[?？]|^[\p{Script=Han}A-Za-z0-9_-]+[./\\]/u;
  const plain = /^[\p{Script=Han}A-Za-z0-9 ，。；：、]+$/u;
  const dependent = /如果|倘若|假如|除非|否则|当|例如|比如|举例|如下|原文|正文|素材|翻译|引用|：/u;
  const boundary = /[，。；](?= *(?:要求|必须|请勿|不要|不得|不可|禁止|务必|仅限|只(?:用|能|保留|允许|输出)|不(?:超过|少于|允许|修改|改变)|保留|限制在|字数|输出格式))/u;

  function optimize(text, direction = 'balanced', custom = '') {
    if (typeof text !== 'string' || !text.trim()) throw new Error('请先输入原始需求。');
    if (typeof direction !== 'string' || (direction !== 'custom' && !Object.hasOwn(directions, direction))) {
      throw new Error('请选择有效的优化方向。');
    }
    const focus = direction === 'custom' ? custom : directions[direction];
    if (typeof focus !== 'string' || !focus.trim()) throw new Error('请填写自定义优化方向。');

    const exact = verbatim.test(text);
    const draft = exact ? text : text.replace(opening, '请');
    // Only split simple, independent clauses. Leave rich text and line endings intact.
    const cut = !exact && plain.test(draft) && !dependent.test(draft) ? draft.search(boundary) : -1;
    const guidance = '【处理方向】\n' + focus;
    if (cut > 0) {
      const goal = draft.slice(0, cut) + '。';
      const limits = draft.slice(cut + 1).trimStart();
      return {
        prompt: '【任务目标】\n' + goal + '\n\n【原始约束】\n' + limits + '\n\n' + guidance,
        direction
      };
    }
    // Put source material last so a trailing code block cannot swallow the guidance.
    return { prompt: guidance + '\n\n【目标与原始约束】\n' + draft, direction };
  }

  globalThis.PromptLens = { optimize };
})();
