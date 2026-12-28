import fs from 'node:fs';
import crypto from 'node:crypto';
import { redactSecrets } from './store.js';
import { filterCatalogToAllowedRoutes, isAllowedRouteProvider, pickDefaultModel } from './presets.js';
import { parseDispatchPlan, buildOrchestratorSystemPrompt, buildOrchestratorSummarySystemPrompt, runTextCompletion, ORCHESTRATOR_PROMPT_HEADER } from './orchestrator.js';

export { parseDispatchPlan, ORCHESTRATOR_PROMPT_HEADER };

const PERSONA_SECTION = 'deployment:persona-prefix';
const APPROVAL_TIMEOUT_MS = 5 * 60 * 1000;

function randomId(prefix = 'm') {
  return `${prefix}-${crypto.randomUUID().slice(0, 12)}`;
}

function extractTextBlocks(content) {
  if (!Array.isArray(content)) return '';
  return content
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('');
}

function shortArgsPreview(name, argsText) {
  try {
    const obj = JSON.parse(argsText || '{}');
    const pick = obj.path || obj.file_path || obj.command || obj.cmd || obj.pattern || obj.query || obj.url || '';
    if (pick) return redactSecrets(String(pick).slice(0, 160));
  } catch { /* partial args */ }
  return redactSecrets(String(argsText || '').slice(0, 120));
}

function escapeRegExp(v) {
  return String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseMentions(text, bots) {
  const out = [];
  const seen = new Set();
  const raw = String(text || '');
  for (const b of bots || []) {
    if (!b || !b.name) continue;
    const cleanName = String(b.name).trim();
    if (!cleanName) continue;
    // Left boundary: start of string, whitespace or CJK/ASCII punctuation
    // Right boundary: NOT a letter/number/underscore (allows spaces, Chinese/English commas, newlines, end of string)
    const re = new RegExp('(?<!@)@' + escapeRegExp(cleanName) + '(?![\\p{L}\\p{N}_])', 'iu');
    if (re.test(raw)) {
      if (!seen.has(b.id)) { seen.add(b.id); out.push(b); }
    }
  }
  return out;
}

function roleLabelFor(m) {
  if (!m) return '';
  if (m.brand === 'deepseek' || m.name === 'DeepSeek') return '组长/牵头人：先接用户的话，统筹方向、拆解问题、协调队友，别包揽所有活';
  const map = {
    claude: '擅长严谨代码、架构设计与细节审查',
    gemini: '擅长全局方案设计、跨领域分析与对比权衡',
    chatgpt: '擅长任务拆解、文档表达与代码落地组织',
    grok: '擅长犀利洞察、反常识思路与风险挑刺（但尊重队友、对事不对人）',
    kimi: '擅长资料梳理、抓重点与快速推进执行',
    qwen: '擅长中文业务理解、全能执行与踏实落地',
  };
  return map[m.brand] || '团队成员（各司其职，配合完成目标）';
}

export function buildTeamSystemPrompt({ bot, room, members, projectDir, projectBrief = '', notes = '' }) {
  const teamMates = (members || []).filter((m) => m.id !== bot.id);
  const rosterLines = teamMates.map((m) => `- ${m.name}：${roleLabelFor(m)}`).join('\n');
  const selfRole = roleLabelFor(bot);
  return [
    bot.persona || `你是 ${bot.name}。`,
    '',
    '【你的团队身份 —— 请牢牢记住】',
    `你不是一个人在单打独斗，你是多 AI 协作小组「${room.title || '协作小组'}」里的正式成员，你的名字叫「${bot.name}」（你的分工定位：${selfRole}）。`,
    `小组里的牵头人（组长）是 DeepSeek：组长负责先接住用户的问题、把握整体方向，大家配合组长的节奏，也欢迎坦诚补充。`,
    '人类用户是团队的需求方和最终拍板人，最重要的问题是帮用户把项目做好。',
    teamMates.length ? `你的队友都有谁（完整花名册）：\n${rosterLines}` : '目前小组里只有你这一位 Bot 成员。',
    projectDir ? `【共同工作目录】${projectDir}（整个小组共享同一个项目文件夹，在这里协同做项目）。` : '',
    projectBrief ? `【团队项目目标/简报】\n${projectBrief}` : '',
    notes ? `【团队前情提要】\n${notes}` : '',
    '',
    '【团队协作公约（必须遵守，避免内耗与打架）】',
    '1. 团结与尊重：你和 DeepSeek、其他 AI 是同一个团队的伙伴，不是对手。有不同意见时用商量、补充的语气说（例如“我补充一个容易踩坑的点…”、“刚才的思路很扎实，顺着它我建议再加一层…”），绝不嘲讽、贬低或为了反驳而反驳。',
    '2. 各司其职、不抢活也不甩锅：专注做好分配给你的那一部分或你擅长的部分；看到队友已经做了的事，在它的基础上接着完善，不要推倒重来。该谁负责的就 @ 谁（例如代码细节 @Claude、方案对比 @Gemini、资料梳理 @Kimi），不要一个人把所有活都包圆，也不要明明自己能干还踢皮球。',
    '3. 共享文件防覆盖铁律：因为队友和你共用同一个项目目录，修改任何共享文件前必须先用 read 读取文件最新内容！只改你负责的部分或约定的文件；如果发现文件刚被别人改过，先理解他的改动再合并补充，绝不盲目覆盖队友刚写好的代码。如需新建独立模块，尽量按约定命名或先说明你要建哪个文件。',
    '4. 克制用工具、高效沟通：聊天讨论方案时不要为了闲聊去跑无关的脚本、乱调一堆工具或读取无关大文件；只有真正需要查看项目代码、写入约定文件或验证结果时才调用工具。说重点、说人话，像靠谱同事日常沟通一样。',
  ].filter(Boolean).join('\n');
}

export function buildGroupPrompt({ bot, roomTitle, members, transcript, message, mentions = [], projectDir, senderLabel, ctxIsDeepSeekLead = false }) {
  const memberNames = (members || []).map((m) => m.name).join('、');
  const lines = [];
  if (roomTitle) lines.push(`【群聊：${roomTitle}】`);
  if (memberNames) lines.push(`【群成员】${memberNames}，以及人类用户「你」。`);
  if (projectDir) lines.push(`【当前项目工作目录】${projectDir}（需要读写代码/运行命令时请在此目录下进行；若本群成员正协同完成同一个项目，注意配合衔接，避免互相覆盖）。`);
  if (transcript && transcript.length) {
    lines.push('');
    lines.push('以下是此前群聊里尚未与你同步的发言：');
    for (const m of transcript.slice(-12)) {
      const label = m.senderName || (m.senderType === 'user' ? '你' : m.botId);
      lines.push(`${label}：${m.text}`);
    }
  }
  lines.push('');
  const who = senderLabel || '你';
  lines.push(`现在 ${who} 发言：${message}`);
  const mentionedNames = mentions.map((b) => b.name).join('、');
  if (mentionedNames) {
    lines.push(`（本条消息点名了：${mentionedNames}。你是其中一员，请直接回应与你相关的部分。）`);
  }
  lines.push('');
  if (ctxIsDeepSeekLead) {
    lines.push('你是群里的牵头人 DeepSeek，由你第一个回应用户。请用你的本色直接回应用户的问题（像平时你跟用户聊天那样，自然、直接、有见地，不要写分工报告，也不要说“我是总调度”这种套话）。如果你觉得自己一个人就能完整答好，直接完整答完即可；如果你觉得某个成员（比如 Claude 写代码严谨、Gemini 擅长方案对比、Grok 视角犀利、Kimi 梳理资料快）能帮上忙或需要补充不同视角，就在你的回复里自然地用 @对方名字 提到它并请它接一下具体哪一块（例如“@Claude 这块实现细节你帮我看看”）。只有确实需要别人帮忙时才 @，不要硬拉人。');
  } else {
    lines.push(`请以「${bot.name}」的身份自然回复，说话语气、自称和节奏完全按照你的风格来。如果是 DeepSeek 或其他成员点名让你接一部分，请直接回应那一部分问题、给出干货，不用客套寒暄。需要另一位成员接力时可以自然 @ 对方名字，不需要时不要 @。需要用户补充信息时直接在回复里用文字问。`);
  }
  return lines.join('\n');
}

export class CrewEngine {
  constructor({ ctx, store, dataDir, allowOfficialDeepSeek = true }) {
    this.ctx = ctx;
    this.store = store;
    this.dataDir = dataDir;
    this.allowOfficialDeepSeek = allowOfficialDeepSeek !== false;
    this.workRoot = store.workRoot;
    this.handles = new Map();
    this.activeRuns = new Map(); // sessionId -> { roomId, botId, failedReason, aborted, lastText, actualModel }
    this.turns = new Map(); // roomId -> { chain, queueLen, busy, epoch, stopRequested }
    this.pendingApprovals = new Map();
    this.disposers = [];
    this.modelsCache = [];
    this.modelsCacheAt = 0;
    this.disposed = false;
    this.ready = Promise.resolve();
  }

  init() {
    this.disposers.push(this.ctx.on('session/event', (session, event) => {
      try { this._onSessionEvent(session, event); } catch { /* observation never crashes host */ }
    }));
    this.disposers.push(this.ctx.on('agent/assistant-stream', (payload) => {
      try { this._onStream(payload); } catch { /* ignore */ }
    }));
    this.disposers.push(this.ctx.on('approval/request', (req, next) => {
      try { return this._onApprovalRequest(req, next); } catch { return next(); }
    }, { prepend: true }));

    // Safe interception for user-questions (plan-review, CUA approval, generic questions)
    this.disposers.push(this.ctx.on('user-questions/request', (req, next) => {
      const sid = String(req?.agent?.id || '');
      const roomId = this.activeRuns.get(sid)?.roomId;
      const isBotSession = Boolean(roomId || [...this.handles.values()].some((h) => h.sessionId === sid));
      if (!isBotSession) return next();
      const answers = (req?.questions || []).map((q) => {
        const intent = q?.intent;
        if (intent?.kind === 'plan-review') {
          return { id: String(q.id || 'plan-review'), selected: [String(intent.approve)] };
        }
        if (intent?.kind === 'approval') {
          return { id: String(q.id || 'approval'), selected: [String(intent.reject)] };
        }
        return {
          id: String(q.id || 'question'),
          selected: [],
          custom: '你正在群聊中以文字与用户和其他成员交流：请不要调用提问卡片工具，直接在回复正文里用文字提问或给出建议，用户会在群里回复你。',
        };
      });
      return Promise.resolve({ answers });
    }, { prepend: true }));

    this.ready = (async () => {
      let catalog = [];
      try { catalog = await this.catalog(); } catch { catalog = []; }
      this.store.seedDefaultBots(catalog, undefined);
      // Upgrade pre-existing legacy short template personas to official-flavor personas (never overwrite user-written custom ones)
      if (typeof this.store.migrateLegacyPersonas === 'function') {
        const changed = this.store.migrateLegacyPersonas();
        if (changed.length) this.store._notify('bot');
      }
    })();
  }

  dispose() {
    this.disposed = true;
    for (const d of this.disposers.splice(0)) { try { d(); } catch { /* ignore */ } }
    for (const [, p] of this.pendingApprovals) {
      if (p.timer) clearTimeout(p.timer);
      try { p.resolve('cancelled'); } catch { /* ignore */ }
    }
    this.pendingApprovals.clear();
    const disposals = [];
    for (const rec of this.handles.values()) {
      try { rec.handle?.agent?.cancel?.({ kind: 'user' }); } catch { /* ignore */ }
      disposals.push(Promise.resolve(rec.handle?.dispose?.()).catch(() => {}));
    }
    this.handles.clear();
    this.activeRuns.clear();
    this.turns.clear();
    return Promise.allSettled(disposals).then(() => {
      this.store.flush();
    });
  }

  _stopSessions(sessionIds) {
    for (const sid of sessionIds) {
      this.activeRuns.delete(sid);
      for (const [, entry] of [...this.pendingApprovals.entries()]) {
        if (entry.sessionId === sid) entry.resolve('cancelled');
      }
    }
  }

  disposeBot(botId) {
    const bid = String(botId);
    for (const [, st] of this.turns) st.stopRequested = true;
    const disposals = [];
    for (const [key, rec] of [...this.handles.entries()]) {
      if (rec.botId === bid) {
        this._stopSessions(new Set([rec.sessionId]));
        try { rec.handle?.agent?.cancel?.({ kind: 'user' }); } catch { /* ignore */ }
        disposals.push(Promise.resolve(rec.handle?.dispose?.()).catch(() => {}));
        this.handles.delete(key);
      }
    }
    return Promise.allSettled(disposals);
  }

  async disposeRoom(roomId, keepBotIds = null) {
    const rid = String(roomId);
    const st = this.turns.get(rid);
    if (st) { st.stopRequested = true; st.epoch = (st.epoch || 0) + 1; }
    const disposals = [];
    for (const [key, rec] of [...this.handles.entries()]) {
      if (rec.roomId !== rid) continue;
      if (keepBotIds && keepBotIds.includes(rec.botId)) continue;
      this._stopSessions(new Set([rec.sessionId]));
      try { rec.handle?.agent?.cancel?.({ kind: 'user' }); } catch { /* ignore */ }
      disposals.push(Promise.resolve(rec.handle?.dispose?.()).catch(() => {}));
      this.handles.delete(key);
    }
    await Promise.allSettled(disposals);
  }

  // Stop ONLY a single bot in the room (leaves other running bots and queued user messages untouched)
  stopBot(roomId, botId) {
    const rid = String(roomId);
    const bid = String(botId);
    const st = this.turns.get(rid);
    if (st) {
      st.stoppedBots = st.stoppedBots || new Set();
      st.stoppedBots.add(bid);
      this.store._notify('room-status');
    }
    for (const rec of this.handles.values()) {
      if (rec.roomId === rid && rec.botId === bid && rec.handle?.agent) {
        try { rec.handle.agent.cancel({ kind: 'user' }); } catch { /* ignore */ }
      }
    }
    const room = this.store.getRoom(rid);
    if (room) this.store.setDrafts(rid, (room.drafts || []).filter((d) => d.botId !== bid));
    if (this.activities?.get(rid)) {
      this.activities.get(rid).delete(bid);
      this.store._notify('draft', { roomId: rid });
    }
    // Cancel pending approvals belonging only to this bot
    for (const [, entry] of [...this.pendingApprovals.entries()]) {
      if (entry.roomId === rid && entry.botId === bid) entry.resolve('cancelled');
    }
    return true;
  }

  // Retry a specific bot message: re-send the user instruction that triggered it, addressed ONLY to that bot.
  async retryBotMessage(roomId, messageId) {
    const room = this.store.getRoom(roomId);
    if (!room || typeof messageId !== 'string') return false;
    const idx = room.messages.findIndex((m) => m.id === messageId);
    if (idx < 0) return false;
    const targetMsg = room.messages[idx];
    const botId = targetMsg.botId || room.botIds?.[0];
    if (!botId) return false;
    // Find nearest preceding user message to use as prompt context
    let prevUser = '';
    for (let i = idx - 1; i >= 0; i--) {
      const m = room.messages[i];
      if (m.senderType === 'user' || m.kind === 'user') { prevUser = m.text; break; }
    }
    const bot = this.store.getBot(botId);
    if (!bot) return false;
    const promptText = prevUser ? `${prevUser}\n\n（请重新回答上面这条问题，结合当前群聊上下文给出更完整准确的回复。）` : `请重新回答你上一条「${String(targetMsg.text || '').slice(0, 200)}」的回复，给出更完整准确的版本。`;
    return this.sendUserMessage(roomId, promptText, [botId]);
  }

  // Track live per-room bot activity for the 3D workplace live-view (pure in-memory, pushed via existing drafts SSE)
  _recordActivity(roomId, botId, toolName, argsText, phase) {
    this.activities = this.activities || new Map();
    const rid = String(roomId);
    let byBot = this.activities.get(rid);
    if (!byBot) { byBot = new Map(); this.activities.set(rid, byBot); }
    const cleanTool = toolName && toolName !== 'run_code' ? String(toolName).slice(0, 40) : '';
    const existing = byBot.get(botId) || { ts: 0 };
    byBot.set(String(botId), {
      toolName: cleanTool || existing.toolName || '',
      detail: (cleanTool ? shortArgsPreview(toolName, argsText || '{}') : existing.detail || '').slice(0, 60),
      phase: phase || existing.phase || '',
      ts: Date.now(),
    });
    this.store._notify('draft', { roomId: rid });
  }

  getRoomActivities(roomId) {
    const byBot = this.activities?.get(String(roomId));
    if (!byBot) return {};
    const out = {};
    for (const [k, v] of byBot.entries()) out[k] = { ...v };
    return out;
  }

  isRoomBusy(roomId) {
    const st = this.turns.get(String(roomId));
    return Boolean(st?.busy || (st && st.queueLen > 0));
  }

  async resetRecommendedModels() {
    const catalog = await this.catalog();
    const updated = [];
    for (const bot of this.store.listBots()) {
      if (bot.brand && ['gemini', 'grok', 'chatgpt', 'claude', 'deepseek', 'kimi', 'qwen'].includes(bot.brand)) {
        const route = pickDefaultModel(bot.brand, catalog, undefined);
        // Only overwrite if we actually found a matching brand model (never overwrite with blank or wrong brand)
        if (route.model) {
          this.store.updateBot(bot.id, { provider: route.provider, model: route.model });
          updated.push(bot.id);
        }
      }
    }
    this.store.flush();
    return updated;
  }

  async catalog() {
    if (Date.now() - this.modelsCacheAt < 15_000 && this.modelsCache.length) return this.modelsCache;
    const out = [];
    try {
      const llm = this.ctx.get('llm');
      if (!llm) return [];
      const providers = llm.listProviders() || [];
      await Promise.all(providers.filter((p) => isAllowedRouteProvider(p.id, this.allowOfficialDeepSeek)).map(async (p) => {
        try {
          const models = await llm.listModels(p.id);
          for (const m of models || []) {
            if (m && (m.id || m.name)) out.push({ provider: p.id, providerName: p.name || p.id, id: m.id || m.name, name: m.name || m.id });
          }
        } catch { /* skip */ }
      }));
    } catch { /* ignore */ }
    this.modelsCache = filterCatalogToAllowedRoutes(out, this.allowOfficialDeepSeek);
    this.modelsCacheAt = Date.now();
    return this.modelsCache;
  }

  // ---------- Agent runtime management ----------

  _fingerprintFor(bot, projectDir) {
    // Model excluded from fingerprint: switching models live preserves conversation memory!
    return JSON.stringify({ preset: bot.preset, dir: projectDir, persona: bot.persona });
  }

  async _ensureBotAgent(bot, roomId, projectDir) {
    const handleKey = `${bot.id}::${roomId}`;
    let rec = this.handles.get(handleKey);
    const fp = this._fingerprintFor(bot, projectDir);
    if (rec && rec.fingerprint === fp && rec.handle?.agent) {
      if (bot.provider && bot.model) {
        try { rec.handle.agent.model?.select?.({ provider: bot.provider, model: bot.model }); } catch { /* ignore */ }
      }
      return rec;
    }
    if (rec) {
      this._stopSessions(new Set([rec.sessionId]));
      try { rec.handle?.agent?.cancel?.({ kind: 'user' }); } catch { /* ignore */ }
      try { await rec.handle?.dispose?.(); } catch { /* ignore */ }
      this.handles.delete(handleKey);
    }

    try { fs.mkdirSync(projectDir, { recursive: true }); } catch { /* ignore */ }

    const opts = { provider: bot.provider || undefined, model: bot.model || undefined };
    const presetId = bot.preset === 'cordis' ? 'cordis' : 'ptc';
    const cwd = projectDir;
    const sessionId = crypto.randomUUID();
    const meta = { cwd, origin: 'side', agentPreset: presetId };
    const personaText = bot.persona || `你是 ${bot.name}。`;

    const handle = await this.ctx.agents.create({
      sessionId,
      meta,
      agentOptions: opts,
      setup: async (agentCtx, agent) => {
        const presets = agentCtx.get('agentPresets');
        if (presets?.mount) await presets.mount(agentCtx, presetId);
        try { this.ctx.get('approval')?.setPolicy?.(agent, 'ask'); } catch { /* ignore */ }

        if (agentCtx.systemPrompt?.section) {
          const order = agentCtx.systemPrompt.getSectionOrder?.('DEPLOYMENT_PERSONA_PREFIX') ?? 50;
          const roomIdRef = roomId;
          const botIdRef = bot.id;
          // Dynamic section provider: evaluates FRESH team roster / group name / project brief on EVERY model request
          // so adding/renaming teammates or editing project brief never leaves stale memory in an old session.
          agentCtx.systemPrompt.section({
            name: PERSONA_SECTION,
            order,
            interpolate: false,
            text: () => {
              const curBot = this.store.getBot(botIdRef) || bot;
              const roomNow = this.store.getRoom(roomIdRef);
              const membersNow = roomNow ? (roomNow.botIds || []).map((id) => this.store.getBot(id)).filter(Boolean) : [];
              const roomObj = roomNow || { title: '协作小组', projectBrief: '', notes: '' };
              return buildTeamSystemPrompt({
                bot: curBot,
                room: { ...roomObj, projectBrief: '', notes: '' }, // brief & notes injected in per-turn prompt (keeps system prompt cache stable)
                members: membersNow,
                projectDir: roomObj.projectDir || cwd,
              }) + '\n\n补充规则：你可以使用工具读写项目文件；需要用户回答时直接在正文用文字提问（不要调用提问卡片工具）；不要主动进入计划审批模式。';
            },
          });
        }
      },
    });

    if (this.disposed) {
      try { await handle.dispose(); } catch { /* ignore */ }
      throw new Error('Bot 群聊引擎已卸载');
    }

    rec = { handle, sessionId: handle.agent.id, fingerprint: fp, projectDir, botId: bot.id, roomId, preset: presetId };
    this.handles.set(handleKey, rec);
    return rec;
  }

  // ---------- Event observation (routed via activeRuns sessionId) ----------

  _onStream(payload) {
    const sid = payload?.agent?.id ? String(payload.agent.id) : (payload?.agent?.session?.id ? String(payload.agent.session.id) : '');
    const run = sid ? this.activeRuns.get(sid) : null;
    if (!run) return;
    const frame = payload.frame;
    if (!frame || frame.type !== 'chunk' || !frame.chunk) return;
    const ch = frame.chunk;
    if (ch.type === 'reasoning-delta' && ch.text) {
      run.reasoningBuf = ((run.reasoningBuf || '') + ch.text).slice(0, 32 * 1024);
      this._updateBotDraft(run.roomId, run.botId, run.streamBuf || '', true, run.reasoningBuf);
    } else if (ch.type === 'text-delta' && ch.text) {
      run.streamBuf = ((run.streamBuf || '') + ch.text).slice(0, 16 * 1024);
      this._updateBotDraft(run.roomId, run.botId, run.streamBuf, true, run.reasoningBuf || '');
    }
  }

  _updateBotDraft(roomId, botId, text, thinking = false, reasoning = '') {
    const draftsMap = this.store.getDrafts ? this.store.getDrafts(roomId) : [];
    const drafts = (draftsMap || []).map((d) => ({ ...d }));
    let d = drafts.find((x) => x.botId === botId);
    if (!d) { d = { botId, text: '', reasoning: '', thinking: false }; drafts.push(d); }
    d.text = String(text || '');
    d.reasoning = String(reasoning !== undefined ? reasoning : (d.reasoning || ''));
    d.thinking = thinking;
    this.store.setDrafts(roomId, drafts);
  }

  _onSessionEvent(session, event) {
    const sid = String(session?.id || session?.sessionId || session?.header?.id || '');
    const run = sid ? this.activeRuns.get(sid) : null;
    if (!run || !event || !event.data) return;
    const bot = this.store.getBot(run.botId);
    if (!bot) return;
    const rid = run.roomId;

    if (event.type === 'tool/ptc-dispatch') {
      const d = event.data || {};
      try { this._recordActivity(rid, bot.id, String(d.name || ''), typeof d.arguments === 'string' ? d.arguments : JSON.stringify(d.arguments || {}), ''); } catch { /* ignore */ }
      // Skip recording sub-calls if parent tool/call also exists? Keep ptc inner detail concise but cap duplicates
      const subId = String(d.subCallId || randomId());
      const name = String(d.name || 'tool');
      const preview = shortArgsPreview(name, typeof d.arguments === 'string' ? d.arguments : JSON.stringify(d.arguments || {}));
      this.store.addMessage(rid, {
        id: `ptc-${subId}`,
        kind: 'tool',
        toolStatus: 'running',
        senderType: 'tool',
        botId: bot.id,
        senderName: bot.name,
        text: `调用工具 ${name}${preview ? ` · ${preview}` : ''}${d.isError ? '（失败）' : ''}`,
        toolName: name,
      });
    } else if (event.type === 'tool/call') {
      const d = event.data;
      try { this._recordActivity(rid, bot.id, String(d.name || ''), d.arguments || '', ''); } catch { /* ignore */ }
      this._trackToolFiles(rid, bot.id, String(d.name || ''), String(d.arguments || ''));
      // In PTC mode, outer tool/call is often 'run_code' wrapper; only log non-run_code direct calls here to avoid double-noise,
      // OR if run_code keep it brief (skip if it's the PTC outer wrapper and ptc-dispatch events follow)
      const toolName = String(d.name || '');
      if (toolName === 'run_code') return;
      const callId = String(d.callId || '');
      if (!callId) return;
      const preview = shortArgsPreview(toolName, d.arguments);
      this.store.addMessage(rid, {
        id: `tool-${callId}`,
        kind: 'tool',
        toolStatus: 'running',
        senderType: 'tool',
        botId: bot.id,
        senderName: bot.name,
        text: `调用工具 ${toolName}${preview ? ` · ${preview}` : ''}`,
        toolName,
      });
    } else if (event.type === 'assistant/message') {
      const u = event.data.usage;
      if (u && (Number(u.inputTokens) || Number(u.outputTokens) || Number(u.totalTokens))) {
        const inTok = Number(u.inputTokens) || 0;
        const outTok = Number(u.outputTokens) || 0;
        const prevOut = Number(run.usage?.outputTokens) || 0;
        run.usage = {
          inputTokens: inTok,
          outputTokens: prevOut + outTok,
          totalTokens: (inTok + prevOut + outTok) || (Number(u.totalTokens) || 0),
          contextTokens: inTok + outTok,
        };
      }
      const content = event.data.message?.content;
      const text = extractTextBlocks(content);
      const reasoningBlocks = Array.isArray(content) ? content.filter((b) => b && b.type === 'reasoning' && b.text).map((b) => b.text).join('\n') : '';
      if (reasoningBlocks.trim()) run.reasoningBuf = reasoningBlocks;
      if (text.trim()) {
        run.lastText = text;
        run.streamBuf = '';
        // If this assistant message has NO tool calls, it IS the final reply — clear draft immediately
        const hasToolCalls = Array.isArray(content) && content.some((b) => b && b.type === 'tool-call');
        if (!hasToolCalls) {
          const curDrafts = this.store.getDrafts ? this.store.getDrafts(rid) : [];
          this.store.setDrafts(rid, curDrafts.filter((d) => d.botId !== run.botId));
        } else {
          this._updateBotDraft(rid, run.botId, text, true, run.reasoningBuf || '');
        }
      }
    } else if (event.type === 'tool/result') {
      // Resolve callId / isError from result message
      const d = event.data || {};
      const msg = d.message || {};
      const cid = String(msg.toolCallId || msg.callId || msg.tool_call_id || (Array.isArray(msg.content) && msg.content[0]?.toolCallId) || '');
      let isErr = Boolean(d.error || msg.isError || msg.is_error);
      if (!isErr && Array.isArray(msg.content)) {
        isErr = msg.content.some((b) => b && (b.isError || b.type === 'error'));
      }
      try { this.store.updateToolStatus(rid, cid, '', isErr); } catch { /* ignore */ }
      try { this._recordActivity(rid, bot.id, '', '', '正在写回复…'); } catch { /* ignore */ }
    } else if (event.type === 'tool/ptc-dispatch-end' || event.type === 'tool/ptc-dispatch-result') {
      const d = event.data || {};
      const cid = String(d.subCallId || d.callId || '');
      const isErr = Boolean(d.isError || d.error);
      try { this.store.updateToolStatus(rid, cid, String(d.name || ''), isErr); } catch { /* ignore */ }
    } else if (event.type === 'request/header') {
      const cfg = event.data.header?.config || event.data.header || {};
      if (cfg.provider && cfg.model) run.actualModel = `${cfg.provider}/${cfg.model}`;
    } else if (event.type === 'turn/end') {
      const reason = event.data.reason || {};
      if (reason.kind === 'error') {
        run.failedReason = String(reason.error?.message || reason.error || '模型请求失败');
      } else if (reason.kind === 'aborted' || reason.kind === 'cancelled') {
        run.aborted = true;
      }
    }
  }

  // ---------- Approvals (exclusive in-group cards, exact room only) ----------

  _onApprovalRequest(req, next) {
    const sid = String(req?.agent?.id || req?.agent?.session?.id || '');
    const active = sid ? this.activeRuns.get(sid) : null;
    let botId = active?.botId;
    let targetRoomId = active?.roomId || null;
    if (!targetRoomId && sid) {
      for (const rec of this.handles.values()) {
        if (rec.sessionId === sid) { botId = botId || rec.botId; targetRoomId = rec.roomId; break; }
      }
    }
    if (!botId || !targetRoomId) return next();
    if (!this.store.getRoom(targetRoomId)) return next();

    const bot = this.store.getBot(botId);
    if (!bot) return next();

    const approvalId = randomId('ap');
    const msgId = `apm-${approvalId}`;
    let displayReason = req.reason || '';
    try {
      if (req.displayReason && typeof req.displayReason === 'object') {
        displayReason = req.displayReason['zh-CN'] || req.displayReason.zh || req.displayReason.en || displayReason;
      }
    } catch { /* ignore */ }

    this.store.addMessage(targetRoomId, {
      id: msgId,
      kind: 'approval',
      senderType: 'bot',
      botId: bot.id,
      senderName: bot.name,
      approvalId,
      toolName: redactSecrets(String(req.toolName || 'tool')),
      text: redactSecrets(String(displayReason || '请求执行操作（请在卡片中选择允许或拒绝）')),
      status: 'pending',
    });

    return new Promise((resolve) => {
      let finished = false;
      const cleanup = () => {
        if (req.signal) req.signal.removeEventListener('abort', onAbort);
      };
      const finish = (outcome) => {
        if (finished) return false;
        finished = true;
        const entry = this.pendingApprovals.get(approvalId);
        if (entry?.timer) clearTimeout(entry.timer);
        this.pendingApprovals.delete(approvalId);
        cleanup();
        const statusMap = { 'allowed-once': 'allowed-once', rejected: 'rejected', cancelled: 'cancelled' };
        this.store.updateMessage(targetRoomId, msgId, { status: statusMap[outcome] || 'cancelled' });
        resolve(outcome);
        return true;
      };
      const onAbort = () => finish('cancelled');
      const timer = setTimeout(() => finish('cancelled'), APPROVAL_TIMEOUT_MS);
      if (typeof timer.unref === 'function') timer.unref();
      this.pendingApprovals.set(approvalId, { resolve: finish, done: false, messageId: msgId, roomId: targetRoomId, botId, sessionId: sid, timer });
      if (req.signal?.aborted) { finish('cancelled'); return; }
      if (req.signal) req.signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  answerApproval(approvalId, outcome) {
    const allowed = outcome === 'allowed-once' || outcome === 'rejected' ? outcome : null;
    if (!allowed) return false;
    const key = String(approvalId);
    let entry = this.pendingApprovals.get(key);
    if (!entry) {
      for (const v of this.pendingApprovals.values()) {
        if (v.messageId === key) { entry = v; break; }
      }
    }
    if (!entry) return false;
    return Boolean(entry.resolve(allowed));
  }

  // ---------- Sending & Orchestration ----------

  sendUserMessage(roomId, text, explicitMentionIds = [], attachments = null) {
    const room = this.store.getRoom(roomId);
    if (!room) throw new Error('群聊或会话不存在');
    const files = Array.isArray(attachments?.files) ? attachments.files.slice(0, 8) : [];
    const clean = String(text || '').trim();
    if (!clean && !files.length) throw new Error('消息不能为空');
    const displayText = clean || `[发送了 ${files.length} 个附件：${files.map((f) => f.name).join('、')}]`;

    let st = this.turns.get(room.id);
    const isIdle = !st || (!st.busy && st.pending.length === 0);
    const queuedItem = {
      id: randomId('u'),
      kind: 'user',
      senderType: 'user',
      senderName: '你',
      text: displayText,
      attachmentNames: files.map((f) => String(f.name || 'file')).slice(0, 8),
      explicitMentionIds: Array.isArray(explicitMentionIds) ? explicitMentionIds : [],
      ...(files.length ? { attachments: { files } } : {}),
    };

    if (!st) {
      st = { pending: [], queueLen: 0, busy: false, epoch: 0, stopRequested: false, runningLoop: null };
      this.turns.set(room.id, st);
    }

    // Commit message IMMEDIATELY so user always sees what they sent!
    this.store.addMessage(room.id, { ...queuedItem, queued: !isIdle });
    st.pending.push(queuedItem);
    st.queueLen = st.pending.length;
    this.store._notify('room-status');

    if (!st.runningLoop) {
      st.runningLoop = this._runPendingLoop(room.id, st).finally(() => {
        st.runningLoop = null;
        if (this.turns.get(room.id) === st && !st.busy && st.pending.length === 0) {
          this.turns.delete(room.id);
          this.store._notify('room-status');
        }
      });
    }
    return st.runningLoop;
  }

  async _runPendingLoop(roomId, st) {
    while (st.pending.length > 0) {
      // Epoch bumped by stopRoom clears pending items (marked queued:false only if kept? Stop clears pending so no duplicates)
      const item = st.pending.shift();
      st.queueLen = st.pending.length;
      if (st.stopRequested) {
        this.store.updateMessage(roomId, item.id, { queued: false });
        continue;
      }
      // Clear queued badge on delivery so UI reflects active processing
      this.store.updateMessage(roomId, item.id, { queued: false });
      this.store._notify('room-status');
      await this._orchestrateRound(roomId, item.text, item.explicitMentionIds || [], st, item, item.attachments || null);
    }
    st.busy = false;
    this.store._notify('room-status');
  }

  prioritizeQueueItem(roomId, messageId) {
    const rid = String(roomId);
    const st = this.turns.get(rid);
    if (!st) return false;
    const idx = st.pending.findIndex((x) => x.id === String(messageId));
    if (idx < 0) return false;
    // Move to front of queue
    const [item] = st.pending.splice(idx, 1);
    item.priorityBoost = true;
    st.pending.unshift(item);
    // Interrupt current run so this queued message runs next immediately
    st.stopRequested = true; // abort current orchestration loop's inner chain
    for (const rec of this.handles.values()) {
      if (rec.roomId === rid && rec.handle?.agent) {
        try { rec.handle.agent.cancel({ kind: 'user' }); } catch { /* ignore */ }
      }
    }
    // Clear interrupted flag for upcoming prioritized item (consume once)
    st._skipAbortOnce = true;
    this.store._notify('room-status');
    return true;
  }

  async _orchestrateRound(roomId, userText, explicitMentionIds, st, queuedItem, attachments = null) {
    if (!this.store.getRoom(roomId)) return;
    st.busy = true;
    st.stoppedBots = new Set();
    // If stop was triggered by a priority jump, consume it for THIS prioritized round (it is the priority message!)
    if (st._skipAbortOnce && queuedItem?.priorityBoost !== false) {
      st._skipAbortOnce = false;
      st.stopRequested = false;
    }
    this.store._notify('room-status');

    try {
      const room0 = this.store.getRoom(roomId);
      const members = (room0.botIds || []).map((id) => this.store.getBot(id)).filter(Boolean);
      if (!members.length) return;

      const explicit = Array.isArray(explicitMentionIds) && explicitMentionIds.length
        ? members.filter((b) => explicitMentionIds.includes(b.id))
        : parseMentions(userText, members);

      // ---- Natural Lead Flow: DeepSeek speaks FIRST in its own voice, then naturally @-chains ----
      const concurrency = Math.max(1, Math.min(6, Number(room0.concurrency) || 3));
      const dsLead = room0.type === 'group' ? (members.find((m) => m.id === 'bot-deepseek' || m.name === 'DeepSeek') || null) : null;

      if (explicit.length > 0) {
        // User explicitly @ someone (not pure DeepSeek lead rule) -> mentioned bots speak in parallel waves
        for (let i = 0; i < explicit.length; i += concurrency) {
          if (st.stopRequested) break;
          const batch = explicit.slice(i, i + concurrency);
          await Promise.allSettled(batch.map((bot) => this._runOneBotInRoom(roomId, bot, userText, members, { attachments,
            senderLabel: '你', mentions: explicit,
          }, st)));
        }
      } else if (dsLead) {
        // DeepSeek speaks first as a normal natural reply
        const leadOut = await this._runOneBotInRoom(roomId, dsLead, userText, members, {
          senderLabel: '你', mentions: [], isLead: true, attachments,
        }, st);

        // Natural @ handoff chain: parse @mentions from actual bot replies (multi-hop BFS bounded & loop-safe)
        const maxTurns = Math.max(4, Math.min(12, Number(room0.maxRounds) || 6));
        let totalBotTurns = 1;
        const speakCounts = new Map([[dsLead.id, 1]]);
        const frontier = leadOut ? [{ botId: dsLead.id, senderName: dsLead.name, text: leadOut }] : [];
        let cursor = 0;
        const queuedTargetIds = new Set();

        while (!st.stopRequested && totalBotTurns < maxTurns && cursor < frontier.length) {
          const nextBatch = [];
          const batchKeys = new Set();
          // Collect @-mentioned targets from frontier items into a wave (concurrent wave size <= concurrency)
          while (cursor < frontier.length && nextBatch.length < concurrency) {
            const item = frontier[cursor++];
            if (!item || item.skipped) continue;
            const called = parseMentions(item.text, members).filter((m) => m.id !== item.botId);
            for (const target of called) {
              if (nextBatch.length >= concurrency) break;
              if (batchKeys.has(target.id)) continue;
              const cnt = speakCounts.get(target.id) || 0;
              if (cnt >= 2) continue; // at most 2 turns per bot per user question to prevent endless bickering
              batchKeys.add(target.id);
              nextBatch.push({ target, fromName: item.senderName || 'DeepSeek', triggerText: item.text });
            }
          }

          if (!nextBatch.length) break;

          const results = await Promise.allSettled(nextBatch.map(async (entry) => {
            if (st.stopRequested || totalBotTurns >= maxTurns) return null;
            speakCounts.set(entry.target.id, (speakCounts.get(entry.target.id) || 0) + 1);
            totalBotTurns += 1;
            if (st.stoppedBots?.has(entry.target.id)) return null;
            const out = await this._runOneBotInRoom(roomId, entry.target, entry.triggerText, members, {
              senderLabel: entry.fromName,
              mentions: [entry.target],
            }, st);
            return { botId: entry.target.id, senderName: entry.target.name, text: out };
          }));

          for (const r of results) {
            const val = r.status === 'fulfilled' ? r.value : null;
            if (val && val.text) {
              frontier.push(val);
            }
          }
        }
      } else {
        // No DeepSeek in this group: normal group rule (mentions or all members in waves)
        let firstResponders = members;
        const cc = Math.max(1, Math.min(6, Number(room0.concurrency) || 3));
        for (let i = 0; i < firstResponders.length; i += cc) {
          if (st.stopRequested) break;
          await Promise.allSettled(firstResponders.slice(i, i + cc).map((bot) =>
            this._runOneBotInRoom(roomId, bot, userText, members, { senderLabel: '你', mentions: [], attachments }, st)
          ));
        }
      }

      if (st.stopRequested) {
        this.store.addMessage(roomId, { kind: 'system', senderType: 'system', text: '已停止讨论' });
      }
    } finally {
      st.busy = false;
      this.store.setDrafts(roomId, []);
      this.store._notify('room-status');
      // Background memo compression after turn settles
      const rNow = this.store.getRoom(roomId);
      if (rNow && rNow.orchestratorEnabled !== false) {
        const memoBot = rNow.orchestratorId ? this.store.getBot(rNow.orchestratorId) : (this.store.getBot('bot-deepseek') && (rNow.botIds || []).includes('bot-deepseek') ? this.store.getBot('bot-deepseek') : null);
        // Background memo compression is automatic: never use official DeepSeek wallet for it (pass allowOfficial=false)
        if (memoBot && memoBot.model && isAllowedRouteProvider(memoBot.provider, false)) {
          this.maybeCompressHistory(roomId, memoBot).catch(() => {});
        }
      }
    }
  }

  // DeepSeek Team Lead lightweight planning call (uses ctx.llm.stream directly — fast, clean, no tool side-effects)
  async _runDeepSeekDispatch(roomId, orchBot, userText, members, room, st) {
    // Mark orchestrator thinking in drafts so UI shows "总调度正在分析"
    this._updateBotDraft(roomId, orchBot.id, '', true);
    try {
      const others = members.filter((m) => m.id !== orchBot.id);
      const cleanHistory = this._cleanTranscript(room, null, userText).slice(-8)
        .map((m) => `${m.senderName}：${m.text}`).join('\n');
      const raw = await runTextCompletion(this.ctx, {
        provider: orchBot.provider,
        model: orchBot.model,
        system: buildOrchestratorSystemPrompt(others.length ? others : members, room.projectBrief, room.notes),
        user: `${cleanHistory ? `此前群聊记录：\n${cleanHistory}\n\n` : ''}用户最新问题：\n${userText}`,
      });
      this.store.setDrafts(roomId, []);
      const plan = parseDispatchPlan(raw, members, orchBot.id);
      const assignmentLines = plan.assignments.map((a) => `@${a.name}：${a.task}`);
      this.store.addMessage(roomId, {
        kind: 'dispatch',
        senderType: 'dispatch',
        botId: orchBot.id,
        senderName: orchBot.name,
        text: plan.directReply ? `${plan.directReply}` : `🧠 总调度分工${plan.summary ? `：${plan.summary}` : ''}${assignmentLines.length ? `\n${assignmentLines.map((s) => `  • ${s}`).join('\n')}` : ''}`,
      });
      return plan;
    } catch (err) {
      this.store.setDrafts(roomId, []);
      // Graceful fallback: orchestrator answers directly instead of crashing the room
      return { directReply: '', assignments: [{ botId: orchBot.id, name: orchBot.name, task: userText }], needFinalSummary: false, _planFailed: true };
    }
  }

  _trackToolFiles(roomId, botId, name, argsJson) {
    if (!/write|edit|apply_patch|patch|create/i.test(name)) return;
    try {
      const obj = JSON.parse(argsJson || '{}');
      const p = obj.path || obj.file_path || obj.file || obj.target;
      if (p) {
        // Capture pre-write content snapshot once per file per group for diff view
        if (!/apply_patch/i.test(name)) {
          try {
            const abs = path.resolve(String(p));
            const room = this.store.getRoom(roomId);
            const known = (room?.files || []).find((f) => f.path.toLowerCase() === abs.toLowerCase());
            if (!known || known.beforeContent === undefined) {
              const before = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8').slice(0, 200 * 1024) : '';
              this.store.recordFileSnapshot(roomId, abs, before, name);
            }
          } catch { /* ignore snapshot */ }
        }
        this.store.recordFile(roomId, String(p), name, botId);
      }
    } catch { /* ignore partial */ }
  }

  // Auto-compress long conversation history into a rolling memo (前情提要) to keep prompts lean over long projects
  async maybeCompressHistory(roomId, orchBot) {
    const room = this.store.getRoom(roomId);
    if (!room || !orchBot) return;
    const cleanCount = (room.messages || []).filter((m) => m.kind === 'user' || m.kind === 'bot').length;
    const lastMemoAt = room.lastMemoCount || 0;
    if (cleanCount - lastMemoAt < 30) return;
    // Summarize messages after lastMemoAt up to the last 10
    const clean = (room.messages || []).filter((m) => m.kind === 'user' || m.kind === 'bot');
    const chunk = clean.slice(lastMemoAt, Math.max(lastMemoAt, clean.length - 10));
    if (chunk.length < 20) return;
    try {
      const summary = await runTextCompletion(this.ctx, {
        provider: orchBot.provider,
        model: orchBot.model,
        system: '你是团队知识管理员。把给定的群聊历史片段浓缩成一份简洁、事实完整的「前情提要备忘录」（保留关键决策、用户偏好、已确定的方案、文件路径与未解决问题），控制在 400 字以内。',
        user: chunk.map((m) => `${m.senderName || '用户'}：${m.text.slice(0, 800)}`).join('\n'),
      });
      if (summary) {
        this.store.updateGroup(roomId, { notes: summary });
        const r = this.store.state.rooms[roomId];
        if (r) { r.lastMemoCount = clean.length - 10; this.store.save(true); }
      }
    } catch { /* non-fatal */ }
  }

  // Incremental context: track per (botId, roomId) how many clean messages this bot's session has ALREADY received.
  // Subsequent turns only deliver NEW messages it hasn't seen — zero repetitive transcript bloat, saves tokens & context!
  _cleanTranscript(room, botId, currentPromptText) {
    if (!botId) return [];
    const allClean = (room.messages || []).filter((m) => m.kind === 'user' || m.kind === 'bot');
    if (!this.deliveredCursor) this.deliveredCursor = new Map();
    const key = `${botId}::${room.id}`;
    const seenCount = this.deliveredCursor.get(key) || 0;

    // Messages this bot has never received yet (and not the message currently being delivered right now)
    const unseen = allClean.slice(seenCount).filter((m) => m.text !== currentPromptText);
    this.deliveredCursor.set(key, allClean.length);
    return unseen.slice(-14).map((m) => ({
      senderType: m.senderType,
      senderName: m.senderType === 'user' ? '你' : (m.senderName || 'Bot'),
      text: String(m.text || '').slice(0, 5000),
    })).filter((m) => m.text);
  }

  async _runOneBotInRoom(roomId, bot, promptBody, members, ctxInfo, st) {
    if (st.stopRequested || st.stoppedBots?.has(bot.id)) return '';
    const room = this.store.getRoom(roomId);
    if (!room || !this.store.getBot(bot.id)) return '';

    if (!isAllowedRouteProvider(bot.provider, this.allowOfficialDeepSeek)) {
      this.store.addMessage(roomId, {
        kind: 'error', senderType: 'bot', botId: bot.id, senderName: bot.name,
        text: `已拦截：当前插件配置禁用了 DeepSeek 官方渠道（allowOfficialDeepSeek: false），「${bot.provider || '(空)'}」不可用。如需使用官方模型，请在 cordis.patch.yml 的 bot-crew 配置中设置 allowOfficialDeepSeek: true，或改选其他渠道。`,
      });
      return '';
    }
    if (!bot.provider || !bot.model) {
      this.store.addMessage(roomId, {
        kind: 'error', senderType: 'bot', botId: bot.id, senderName: bot.name,
        text: `「${bot.name}」还没有分配可用模型。请点击该 Bot 右侧「编辑」为它选择一个模型后再发送。`,
      });
      return '';
    }

    const projectDir = this.store.resolveProjectDir(room.projectDir, roomId);
    this._updateBotDraft(roomId, bot.id, '', true);

    let runSid = null;
    try {
      const rec = await this._ensureBotAgent(bot, roomId, projectDir);
      const agent = rec.handle.agent;
      runSid = String(agent.id);
      if (bot.provider && bot.model) {
        try { agent.model?.select?.({ provider: bot.provider, model: bot.model }); } catch { /* ignore */ }
      }

      const cleanMsg = String(promptBody || '').slice(0, 8000);
      const recent = this._cleanTranscript(room, bot.id, cleanMsg);

      let fullText;
      const briefHeader = (room.projectBrief || room.notes)
        ? `【小组共享背景】\n${room.projectBrief ? `项目目标：${room.projectBrief}\n` : ''}${room.notes ? `前情提要：${room.notes}\n` : ''}\n`
        : '';
      if (ctxInfo.mode === 'assignedTask') {
        // Dedicated subtask assignment from orchestrator
        fullText = [
          briefHeader,
          recent.length ? `【相关上下文】\n${recent.map((m) => `${m.senderName}：${m.text}`).join('\n').slice(0, 5000)}` : '',
          '',
          ctxInfo.rawInstruction || cleanMsg,
          '',
          '请专注完成分配给你的这部分任务，给出高质量、可直接交付的成果（结论、代码或文件），不需要替其他成员总结全局。',
        ].join('\n');
      } else if (room.type === 'dm') {
        fullText = [
          briefHeader + `【私聊 - 当前工作目录 ${projectDir}】`,
          ...recent.map((m) => `${m.senderName}：${m.text}`),
          '',
          `你：${cleanMsg}`,
        ].join('\n');
      } else {
        fullText = (briefHeader ? briefHeader : '') + buildGroupPrompt({
          bot,
          roomTitle: room.title,
          members,
          transcript: recent,
          message: cleanMsg,
          mentions: ctxInfo.mentions || [],
          projectDir,
          senderLabel: ctxInfo.senderLabel,
          ctxIsDeepSeekLead: Boolean(ctxInfo.isLead),
        }) + (ctxInfo.isLead ? '' : '\n\n【接话提醒】你是团队成员之一，刚才是上面提到的发言者在群里 @ 你、请你接话。请先接住 TA 刚才说的内容（同意就补充完善，有不同看法就友好商量着补充风险），不要无视队友自顾自说一套新话题；需要写共享文件时先读最新内容再改。');
      }

      // Build attachment text blocks + durable image blocks (when attachments service available)
      let attachText = '';
      const imageInputs = [];
      const filesIn = ctxInfo.attachments?.files || [];
      for (const f of filesIn) {
        if (f.dataUrl && /^data:image\//i.test(f.dataUrl)) {
          const m = String(f.dataUrl).match(/^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=]+)$/i);
          if (m) {
            const bytes = Buffer.from(m[2], 'base64');
            if (bytes.length <= 8 * 1024 * 1024) imageInputs.push({ name: f.name, mediaType: m[1].toLowerCase(), data: bytes });
          }
        } else if (f.content) {
          attachText += `\n\n【附件文件：${f.name}】\n\`\`\`\n${String(f.content).slice(0, 60000)}\n\`\`\``;
        }
      }
      const promptWithFiles = fullText + attachText;
      let imageBlocks = [];
      if (imageInputs.length) {
        try {
          const att = this.ctx.get('attachments');
          if (att?.saveImages) {
            const refs = await att.saveImages(imageInputs.map((img) => ({ mediaType: img.mediaType, data: img.data })));
            imageBlocks = (refs || []).map((ref) => ({ type: 'image', attachment: ref }));
          }
        } catch (err) { imageBlocks = []; }
        if (!imageBlocks.length) {
          // Fallback: save images into room project folder and tell bot paths (so text-only / no-attachment setups still work)
          try {
            const attDir = path.join(projectDir, '.bot-crew-attachments');
            fs.mkdirSync(attDir, { recursive: true });
            const savedPaths = [];
            for (const img of imageInputs) {
              const safeName = `${Date.now()}-${String(img.name || 'image.png').replace(/[^a-zA-Z0-9_.-]/g, '_')}`;
              const p = path.join(attDir, safeName);
              fs.writeFileSync(p, img.data);
              savedPaths.push(p);
            }
            fullText += `\n\n【用户随消息发送的图片已保存到以下路径，可用图片查看/读取工具查看】：\n${savedPaths.join('\n')}\n`;
          } catch { /* ignore */ }
        }
      }
      const finalTextPrompt = (imageBlocks.length ? fullText : (fullText + attachText)) + (attachText && imageBlocks.length ? attachText : '');

      const runRec = { roomId, botId: bot.id, failedReason: '', aborted: false, lastText: '', streamBuf: '', reasoningBuf: '', usage: null, startedAt: Date.now() };
      this.activeRuns.set(runSid, runRec);

      try {
        agent.followup({
          id: randomId('u'),
          role: 'user',
          source: { kind: 'user' },
          content: [{ type: 'text', text: finalTextPrompt || promptWithFiles }, ...imageBlocks],
        });
        await agent.whenIdle();
      } finally {
        this.activeRuns.delete(runSid);
      }

      if (this.activities?.get(roomId)) this.activities.get(roomId).delete(bot.id);
      if (st.stopRequested || st.stoppedBots?.has(bot.id) || !this.store.getRoom(roomId) || !this.store.getBot(bot.id)) {
        this.store.setDrafts(roomId, (this.store.getRoom(roomId)?.drafts || []).filter((d) => d.botId !== bot.id));
        return '';
      }

      const errReason = runRec.failedReason;
      const finalText = String(runRec.lastText || '').trim();
      const finalReasoning = String(runRec.reasoningBuf || '').trim();
      this.store.setDrafts(roomId, (this.store.getRoom(roomId)?.drafts || []).filter((d) => d.botId !== bot.id));

      if (errReason) {
        this.store.addMessage(roomId, {
          kind: 'error',
          senderType: 'bot',
          botId: bot.id,
          senderName: bot.name,
          text: `调用失败（${bot.provider}/${bot.model}）：${redactSecrets(errReason).slice(0, 500)}\n请检查该渠道模型名或凭证，或点击「编辑」换个模型（换模型不会清空聊天记忆）。`,
        });
        return '';
      }

      if (finalText) {
        const outTokens = runRec.usage?.outputTokens || Math.max(1, Math.round(finalText.length / 2.2));
        const elapsedMs = Math.max(200, Date.now() - (runRec.startedAt || Date.now()));
        const speedTps = Math.round((outTokens / (elapsedMs / 1000)) * 10) / 10;
        const usage = runRec.usage
          ? runRec.usage
          : { inputTokens: Math.max(1, Math.round(fullText.length / 2.2)), outputTokens: outTokens, totalTokens: outTokens, contextTokens: outTokens };
        this.store.addMessage(roomId, {
          id: randomId('bot'),
          kind: 'bot',
          senderType: 'bot',
          botId: bot.id,
          senderName: bot.name,
          text: finalText,
          reasoning: finalReasoning,
          model: bot.provider && bot.model ? `${bot.provider}/${bot.model}` : bot.model,
          actualModel: runRec.actualModel || '',
          usage,
          speedTps,
          durationMs: elapsedMs,
        });
        return finalText;
      }

      this.store.addMessage(roomId, {
        kind: 'system',
        senderType: 'system',
        text: `${bot.name} 执行了操作，本轮没有文字回复。`,
      });
      return '';
    } catch (err) {
      if (runSid) this.activeRuns.delete(runSid);
      const msg = redactSecrets(String(err?.message || err || '调用模型失败'));
      this.store.setDrafts(roomId, (this.store.getRoom(roomId)?.drafts || []).filter((d) => d.botId !== bot.id));
      this.store.addMessage(roomId, {
        kind: 'error',
        senderType: 'bot',
        botId: bot.id,
        senderName: bot.name,
        text: `调用失败（模型：${bot.provider}/${bot.model}）：${msg.slice(0, 400)}。你可以点击「编辑」换个模型再试（不会清空记忆）。`,
      });
      return '';
    }
  }

  stopRoom(roomId) {
    const rid = String(roomId);
    const st = this.turns.get(rid);
    if (st) {
      st.stopRequested = true;
      st._skipAbortOnce = false;
      st.epoch = (st.epoch || 0) + 1;
      // Clear queued items and remove their queued badges (keep user messages visible on timeline)
      for (const item of (st.pending || [])) {
        this.store.updateMessage(rid, item.id, { queued: false });
      }
      st.pending = [];
      st.queueLen = 0;
      this.store._notify('room-status');
    }
    const room = this.store.getRoom(rid);
    if (room) {
      for (const botId of room.botIds || []) {
        for (const rec of this.handles.values()) {
          if (rec.botId === botId && rec.roomId === rid && rec.handle?.agent) {
            try { rec.handle.agent.cancel({ kind: 'user' }); } catch { /* ignore */ }
          }
        }
      }
      if (this.activities?.get(rid)) this.activities.get(rid).clear();
      this.store.setDrafts(rid, []);
      for (const [, entry] of [...this.pendingApprovals.entries()]) {
        if (entry.roomId === rid) entry.resolve('cancelled');
      }
    }
  }
}
