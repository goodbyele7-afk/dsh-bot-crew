// Canonical member naming and write-progress estimation helpers.

export function canonicalBotAlias(bot) {
  if (!bot) return '';
  return String(bot.name || '').trim();
}

// Detect prompts addressed to the whole group (大家 / 你们 / 各位 / 所有人 / 全员 ...) rather than one specific member.
export function isEveryoneCall(text, members = []) {
  const t = String(text || '').trim();
  if (!t) return false;
  // Strip explicit single-person @mentions first; if user specifically @'d a subset, respect explicit mentions
  if (/@[^\s，,。！？?]+/.test(t)) {
    const mentions = (members || []).filter((m) => m?.name && t.toLowerCase().includes(`@${String(m.name).toLowerCase()}`));
    if (mentions.length) return false;
  }
  // Work delegation requests ("你们能不能帮我做", "大家帮我写") should go through ticket/handoff orchestration, not casual broadcast
  if (isWorkDelegationRequest(t)) return false;
  // Explicit collective address pronouns / vocatives
  if (/(^|[\s，,。！!、])(大家|各位|大伙儿|所有人|全体|全员|各位成员|群里的大家)(好|们|听|看|报|互相|都|请|各自)?/.test(t)) return true;
  // Second-person plural referring to all bots: 你们 / 你们都 / 你们谁 / 你们互相 ...
  if (/你们(都|谁|每个人|各自|互相|几位|大家|知道|觉得|认为|是谁|有没有|能不能|可以|介绍|说说|为什么|在|想)?/.test(t)) return true;
  return false;
}

// Distinguish "asking the group a question" from "asking the group to build/do work"
export function isWorkDelegationRequest(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  // Collective subject + work verb/request pattern
  if (/(你们|大家|各位|所有人|全员|大伙儿).{0,8}(帮我|帮忙|一起|各自|分工|做一|做个|写一个|写个|实现|开发|搭建|生成|做一个|修复|优化|完成|落地|动手)/.test(t)) return true;
  if (/^(帮我|请帮我|现在帮我|马上帮我|给我做|给我写|开发|实现|搭建|写一个|写个|做一个|做个).{0,80}(页面|网站|脚本|程序|游戏|功能|系统|工具|应用|组件|接口|网页)/.test(t)) return true;
  return false;
}

function stripDecorations(raw) {
  return String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[（(\[【][^）)\]】]*[）)\]】]/g, '') // drop parenthetical role suffix e.g. （前端）
    .replace(/[_\-][^_\-\s]{0,12}$/u, (m) => (/^[-_](?:前端|后端|ui|测试|代码|组长)/i.test(m) ? '' : m)) // drop role tags like Kimi_前端
    .trim()
    .toLowerCase();
}

export function resolveMemberTarget(target, members = []) {
  const raw = String(target || '').trim();
  if (!raw) return null;
  const list = (members || []).filter(Boolean);

  // 1) Exact ID or exact display name match always wins
  const exactId = list.find((m) => String(m.id).toLowerCase() === raw.toLowerCase());
  if (exactId) return exactId;
  const exactName = list.find((m) => String(m.name).toLowerCase() === raw.replace(/^@/, '').toLowerCase());
  if (exactName) return exactName;

  // 2) Match by model id / brand keyword only if unique
  const norm = stripDecorations(raw);
  if (!norm) return null;
  const byCleanName = list.find((m) => String(m.name).toLowerCase() === norm);
  if (byCleanName) return byCleanName;

  const byModel = list.filter((m) => {
    const modelId = String(m.model || '').toLowerCase();
    const brand = String(m.brand || '').toLowerCase();
    return (modelId && modelId.length >= 4 && modelId === norm) || (brand && brand.length >= 3 && brand === norm && m.name.toLowerCase() === brand);
  });
  if (byModel.length === 1) return byModel[0];

  // 3) Prefix/substring match ONLY when unambiguous (never guess between 2 candidates!)
  const candidates = list.filter((m) => {
    const nm = String(m.name || '').toLowerCase();
    if (!nm || nm.length < 2) return false;
    return nm.startsWith(norm) || (norm.length >= 3 && nm.includes(norm));
  });
  return candidates.length === 1 ? candidates[0] : null;
}

export function buildRosterTable(members = [], selfBotId = '') {
  const rows = (members || []).filter(Boolean).map((m) => {
    const tag = m.id === selfBotId ? '（这是你）' : '';
    const extra = m.brand && String(m.name).toLowerCase() !== String(m.brand).toLowerCase() ? `，品牌别名：${m.brand}` : '';
    return `- 准确称呼：@${m.name}${tag}（ID: ${m.id}${extra}${m.model ? `，模型：${m.model}` : ''}）`;
  });
  return [
    '【队友准确花名册 —— 派单与 @ 时必须严格照抄以下「准确称呼」，严禁自己编造外号或把模型型号当名字】',
    ...rows,
    '称呼规则：派单调用 crew_handoff 的 to 参数，以及正文中 @ 某人，都必须原样使用上面的 @名字（例如成员叫「Kimi」就只能写 Kimi，不要写成「小K」「kimi助手」或「kimi-k3.2-flash」）。',
  ].join('\n');
}

export function estimateRemainingSeconds({ writtenChars = 0, expectedChars = 3000, elapsedMs = 1000 } = {}) {
  if (elapsedMs < 1500 || writtenChars <= 0) return null;
  const charsPerSec = writtenChars / (elapsedMs / 1000);
  const remainChars = Math.max(0, expectedChars - writtenChars);
  const sec = remainChars / Math.max(10, charsPerSec);
  // Clamp into sane UX bounds (5s..180s) to avoid wild jitter
  return Math.max(5, Math.min(180, Math.round(sec)));
}
