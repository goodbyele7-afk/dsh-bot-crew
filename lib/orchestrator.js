import crypto from 'node:crypto';
import { parseMentions } from './engine.js';

export const ORCHESTRATOR_PROMPT_HEADER = '__DISPATCH_PLAN_REQUEST__';

/**
 * Parse DeepSeek orchestrator's plan output. Supports strict JSON (preferred) and natural-language @mentions fallback.
 */
export function parseDispatchPlan(rawText, members, orchestratorId = '') {
  const text = String(rawText || '').trim();
  const others = (members || []).filter((m) => m.id !== orchestratorId);

  const findMember = (name) => {
    if (!name) return null;
    const target = String(name).replace(/^@/, '').trim().toLowerCase();
    return others.find((m) => String(m.name).toLowerCase() === target) ||
      others.find((m) => String(m.name).toLowerCase().includes(target) || target.includes(String(m.name).toLowerCase())) || null;
  };

  // Try JSON object extraction (first { ... } block)
  const jm = text.match(/\{[\s\S]*\}/);
  if (jm) {
    try {
      const j = JSON.parse(jm[0]);
      const rawAssign = Array.isArray(j.assignments) ? j.assignments : [];
      const seen = new Set();
      const assignments = [];
      for (const a of rawAssign) {
        const m = findMember(a?.name || a?.bot || a?.member);
        if (!m || seen.has(m.id)) continue;
        seen.add(m.id);
        assignments.push({ botId: m.id, name: m.name, task: String(a?.task || a?.instruction || '').trim() || '请回应用户的问题' });
      }
      return {
        summary: String(j.summary || j.reason || '').trim(),
        assignments,
        directReply: j.directReply ? String(j.directReply).trim() : '',
        needFinalSummary: Boolean(j.needFinalSummary !== false && assignments.length >= 1),
      };
    } catch { /* fallback below */ }
  }

  // Fallback: extract @mentions (excluding orchestrator itself)
  const mentioned = parseMentions(text, others);
  return {
    summary: text.replace(/\{[\s\S]*?\}/g, '').slice(0, 200).trim(),
    assignments: mentioned.map((m) => ({ botId: m.id, name: m.name, task: '请结合群内讨论和你的专长回应用户' })),
    directReply: '',
    needFinalSummary: mentioned.length > 1,
  };
}

export function buildOrchestratorSystemPrompt(members, projectBrief, notes) {
  const roster = (members || []).map((m) => `- ${m.name}（绑定模型 ${m.model || '默认'}）：${String(m.persona || '').slice(0, 140).replace(/\n/g, ' ')}`).join('\n');
  return [
    '你是这个多模型 AI 团队的总调度（Team Lead / Orchestrator），擅长拆解用户问题并分配给最合适的成员。',
    '',
    '【团队成员名单】（成员名字严格照抄，不能编造名单外的名字）：',
    roster || '- （暂无其他成员）',
    '',
    projectBrief ? `【群项目简报（长期背景）】\n${projectBrief}` : '',
    notes ? `【前情提要备忘录】\n${notes}` : '',
    '',
    '【你的职责】',
    '1. 看懂用户的问题，判断这需要哪些成员配合（1 到 4 人即可，按需点将，不要每次都全员出动）。',
    '2. 如果是很简单的寒暄、打招呼、闲聊或一句话就能直接回答的问题，可以不派活，由你直接回复。',
    '3. 如果需要派活，给每位被选中的成员写清楚**专属子任务指令**（聚焦它的强项，互补分工，不要几个人干同一件事）。',
    '',
    '【输出格式要求】只输出一个合法 JSON 对象，不要 markdown 代码围栏、不要额外解释：',
    '{"summary":"用一两句话向用户说明你为什么这样分工","assignments":[{"name":"成员名字","task":"该成员要具体完成的事情"}],"directReply":"（仅当不派活、你直接回复时填写）","needFinalSummary":true}',
    '- 当 assignments 非空时，needFinalSummary 设为 true（代表成员答完后由你统一做总结定稿）。',
  ].filter(Boolean).join('\n');
}

export function buildOrchestratorSummarySystemPrompt(projectBrief) {
  return [
    '你是团队总调度。团队里的成员刚刚针对用户的请求完成了各自的分工回复。现在由你来做最终总结与拍板。',
    '要求：1) 提炼共识和最优结论，去重，不要简单把每个人的话再复述一遍；2) 明确指出仍有分歧或风险的地方；3) 给出**下一步可以直接执行的行动清单**；4) 语气专业、清晰、有条理，篇幅精炼。',
    projectBrief ? `\n【项目背景】${projectBrief}` : '',
  ].filter(Boolean).join('\n');
}

/**
 * Lightweight LLM text call via ctx.llm.stream (no tool loop, fast, does not pollute Bot chat history).
 */
export async function runTextCompletion(ctx, { provider, model, system, user, signal, timeoutMs = 60_000 }) {
  const llm = ctx.get('llm');
  if (!llm) throw new Error('llm service unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('调度请求超时')), timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();
  const signalToUse = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  let text = '';
  try {
    const stream = llm.stream({
      provider,
      model,
      system: system || '',
      messages: [{ role: 'user', content: [{ type: 'text', text: user }], id: crypto.randomUUID(), source: { kind: 'user' } }],
      signal: signalToUse,
      maxTokens: 2048,
    });
    for await (const chunk of stream) {
      if (chunk?.type === 'text-delta' && chunk.text) text += chunk.text;
      if (chunk?.type === 'finish' && chunk.reason?.kind === 'error') {
        throw new Error(chunk.reason.failure?.message || '模型调用失败');
      }
    }
  } finally {
    clearTimeout(timer);
  }
  return text.trim();
}
