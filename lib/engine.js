import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { redactSecrets } from './store.js';
import { filterCatalogToAllowedRoutes, isAllowedRouteProvider, pickDefaultModel } from './presets.js';
import { parseDispatchPlan, buildOrchestratorSystemPrompt, buildOrchestratorSummarySystemPrompt, runTextCompletion, ORCHESTRATOR_PROMPT_HEADER } from './orchestrator.js';
import { createTicketStore } from './tickets.js';
import { buildCollabToolDefs, createToolGuard, toolStateBlock } from './collab-tools.js';
import { compileCollabTool } from './compile-tool.js';
import { formatChannelEnvelope, buildCrewSayTool, shouldSteerMessage, formatSteerPayload } from './room-channel.js';
import { buildRosterTable, resolveMemberTarget, estimateRemainingSeconds, isEveryoneCall, isWorkDelegationRequest } from './member-names.js';
import { BotMemoryStore, buildUtilityToolDefs, extractPreferenceMemory } from './bot-tools.js';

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


function isShellToolNameForTrack(name) {
  return /^(bash|pwsh|shell|run_shell|execute_command|terminal)$/i.test(String(name || '').trim());
}

function storeRefPost(engine, roomId, bot, text, toName) {
  engine.store.addMessage(roomId, {
    kind: 'bot',
    senderType: 'bot',
    botId: bot.id,
    senderName: bot.name,
    text: toName ? `@${toName} ${text}` : text,
    roomBroadcast: true,
    steerable: true,
  });
}

function resolveBotTarget(target, members) {
  return resolveMemberTarget(target, members);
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
    } else {
      // Also match decorated mentions like @Kimi（前端） or @Kimi_前端 or fullwidth （前端） suffix
      const dm = raw.match(/@([\p{L}\p{N}_-]+)(?:[（(][^）)\s]{1,10}[）)])?/gu) || [];
      for (const d of dm) { const hit = resolveMemberTarget(d, bots); if (hit && hit.id === b.id && !seen.has(b.id)) { seen.add(b.id); out.push(b); } }
    }
  }
  // Also support natural bare-name calls like "Gemini呢 回复我", "Kimi 你觉得呢", "小李，帮我看一下"
  for (const b of bots || []) {
    if (!b?.name || seen.has(b.id)) continue;
    const nm = String(b.name).trim();
    if (nm.length < 2) continue;
    const bareRe = new RegExp('(?:^|[\\s，,。！？?、])' + escapeRegExp(nm) + '(?=\\s*(?:呢|你|，|,|：|:|？|\\?|帮我|请|觉得|怎么看|回复|说说|在吗|听))', 'i');
    if (bareRe.test(raw)) { seen.add(b.id); out.push(b); }
  }
  return out;
}

export function isStopCommand(text) {
  const t = String(text || '').trim();
  return /^(都|全部|大家|所有人|你们|全体)?\s*(停下|停一下|停止|别干了|别做了|停手|闭嘴|停下吧|别干了行吗|全部停下|全部停止|都停下吧|全部停下来|停下来)[！!。.\s]*$/.test(t);
}

function isTempVerificationFile(name) {
  return /^(test\d*\.(mjs|cjs|js|py)|_?(verify|smoke|accept|check)[\w-]*\.(mjs|cjs|js|py)|shot\.(mjs|cjs|js|py)|tmp.*\.(mjs|cjs|js|py))$/i.test(String(name || ''));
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
  const isLeadRole = Boolean((room.orchestratorId && bot.id === room.orchestratorId) || bot.id === 'bot-deepseek' || String(bot.name || '').toLowerCase() === 'deepseek');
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
    buildRosterTable(members, bot.id),
    projectDir ? `【共同工作目录】${projectDir}（整个小组共享同一个项目文件夹，在这里协同做项目）。` : '',
    projectBrief ? `【团队项目目标/简报】\n${projectBrief}` : '',
    notes ? `【团队前情提要】\n${notes}` : '',
    '',
    '【底层协作机制 —— 你所在的执行环境（最重要，请务必理解）】',
    '你不是在普通聊天室里随口说话，而是运行在一个由「工单（Ticket）状态机」驱动的多智能体系统里：',
    '1. 文字里的 @ 不等于派活：你在思考或正文里写「@Kimi」「交给 Kimi」「我等待 Kimi」只是普通文字，系统不会因此让 Kimi 开工！只有调用协作工具才会真正触发队友干活：',
    '   - crew_handoff(to, task, files, summary)：创建正式工单派给队友、锁定负责文件，并立即停止你本轮的执行，让你进入等待状态。派完活你就停手，不要再自己写代码或跑命令！',
    '   - crew_report_done(summary, result)：当你完成了交给你的工单，必须调用它正式交差，系统会把成果转交派单人/组长并结束你本轮。',
    '   - crew_ask(to, question)：需要队友提供信息或协助小问题时调用（不会转移你当前工单的负责人身份）。',
    '   - crew_team_status()：随时查看当前有哪些进行中工单、谁负责什么文件。',
    isLeadRole
      ? '2. 组长（调度）职责与边界：你是本组的组长/牵头人。简单闲聊、一句话问答你可以直接回答；但一旦你需要其他成员配合分工（尤其是写代码、做项目），请调用 crew_handoff 派发子任务。进入派活状态后，系统会限制你直接写文件/跑命令，你的职责是等待成员交差、验收他们的产出、最后给用户做汇总拍板。'
      : '2. 成员职责边界：你是团队成员之一，专注完成分配给你的工单，不替组长做全局统筹；需要其他队友补充信息时用 crew_ask，不要把你的整张工单随意转派出去。',
    '3. 文件写锁保护：每个工单的 files 会锁定对应文件。修改别人的锁定文件会被系统工具直接拒绝，请用 crew_ask 联系负责人或让组长协调。修改任何共享文件前先 read 最新版本。',
    '4. 集体群聊在场感：你和队友们同处一个群聊房间频道（消息带 seq 编号，标明「人类老板」「队友:某某」「你自己」）。你干活途中会实时收到房间里的【群聊实时旁听】消息——那是你的同事或老板正在说话，听到相关约定或问题时要响应，可以用 crew_say 在群里公开回一句、同步接口约定（它会写入共享黑板给所有人看），而不用结束手头工单。',
    '5. 专属实用工具：你可以主动调用 bot_search_web（联网搜索资料）、bot_fetch_url（读取网页全文）、bot_search_files（在项目目录搜代码内容）、bot_find_files（按文件名找文件）来查证事实、少猜多查；也可以用 crew_memory 记住老板的长期喜好（scope="profile"）或本群项目经验（scope="room"），下次聊天自动带上你的个人记忆。',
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
    lines.push('你是群里的牵头人/组长。请用你的本色自然回应用户。如果是简单问答、闲聊或你自己就能一两句话讲清的问题，直接给出高质量回答即可（不需要派活）。如果需要多人配合（比如做项目、写代码模块、多方向调研），不要自己闷头全干：请调用 crew_handoff 工具把具体子任务派给合适的队友（写清 task 与负责文件 files）。调用 crew_handoff 后系统会立刻停止你本轮的执行并进入等待，收齐队友交差后系统会自动唤醒你验收汇总。只在文字里写 @ 不会触发派活。');
  } else {
    lines.push(`请以「${bot.name}」的身份自然回复。完成你的工单后请调用 crew_report_done 交差；在文字里写 @ 不会自动派活，需要队友帮助请用 crew_ask。`);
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
    this.ticketApiCache = new Map();
    this.disposed = false;
    this.ready = Promise.resolve();
  }

  init() {
    // Live steer: whenever ANY message is added to a group room, deliver relevant channel updates to OTHER bots currently mid-run.
    if (!this._addMsgWrapped && this.store && typeof this.store.addMessage === 'function') {
      this._addMsgWrapped = true;
      const origAddMsg = this.store.addMessage.bind(this.store);
      this.store.addMessage = (roomId, msg = {}) => {
        const item = origAddMsg(roomId, msg);
        try {
          const r = this.store.getRoom(roomId);
          // Do NOT steer live drafts/system completion echoes caused by handoff itself; normal teammate/boss messages steer
          if (item && r && r.type === 'group' && item.kind !== 'tool' && item.kind !== 'approval') {
            this._steerActiveBots(r.id, item.botId || null, item.text, item);
          }
        } catch { /* observation never crashes */ }
        return item;
      };
    }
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
      try { return this._onUserQuestionsRequest(req, next); } catch { return next(); }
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
      // Backfill existing project files on disk into room.files for groups whose tracker previously missed them
      try {
        for (const r of this.store.listRooms()) {
          if (r.type === 'group' && r.projectDir && fs.existsSync(r.projectDir) && !(r.files || []).length) {
            this._scanProjectFiles(r.id, '', 0);
          }
        }
      } catch { /* ignore */ }
      // Reconcile zombie open tickets persisted from a previous process (their runtime no longer exists)
      try {
        for (const r of this.store.listRooms()) {
          this._cancelOpenTickets(r.id, null, '服务重启，工单已中断释放文件锁');
        }
      } catch { /* ignore */ }
    })();
  }

  _ensureBotMemoryStore() {
    if (!this.botMemoryStore) {
      this.botMemoryStore = new BotMemoryStore(path.join(this.dataDir || this.store?.dataDir || '', 'bot-memory.json'));
    }
    this._botMemoryStore = this.botMemoryStore;
    return this.botMemoryStore;
  }

  dispose() {
    this.disposed = true;
    try { for (const rid of Object.keys(this.store.state?.rooms || {})) this._cancelOpenTickets(rid, null, '插件卸载释放锁'); } catch {}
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
    const disposals = [];
    for (const [key, rec] of [...this.handles.entries()]) {
      if (rec.botId === bid) {
        this._stopSessions(new Set([rec.sessionId]));
        // Only mark stopped for bots in THIS bot's own rooms, never poison other rooms' queues
        const st = this.turns.get(rec.roomId);
        if (st) { st.stoppedBots = st.stoppedBots || new Set(); st.stoppedBots.add(bid); }
        try { rec.handle?.agent?.cancel?.({ kind: 'user' }); } catch { /* ignore */ }
        disposals.push(Promise.resolve(rec.handle?.dispose?.()).catch(() => {}));
        this.handles.delete(key);
        this._agentRuntimes?.delete(String(rec.sessionId));
      }
    }
    return Promise.allSettled(disposals);
  }

  async disposeRoom(roomId, keepBotIds = null) {
    const rid = String(roomId);
    this._cancelOpenTickets(rid, null, '群聊关闭释放锁');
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
      this._agentRuntimes?.delete(String(rec.sessionId));
    }
    await Promise.allSettled(disposals);
  }

  // Stop ONLY a single bot in the room (leaves other running bots and queued user messages untouched)
  _cancelOpenTickets(roomId, botIdFilter = null, reason = '已停止') {
    try {
      const room = this.store.getRoom(roomId);
      if (!room) return;
      const api = this._getTicketApi(room);
      // Cancel ALL open tickets including consult tickets so nothing stays open to pollute toolStateBlock
      const open = api.list({ status: 'open' }).filter((t) => !botIdFilter || t.toBotId === botIdFilter);
      for (const t of open) api.cancel(t.id, reason);
      if (open.length) this.store.save();
    } catch { /* ignore */ }
  }

  stopBot(roomId, botId) {
    const rid = String(roomId);
    const bid = String(botId);
    this._cancelOpenTickets(rid, bid, '单 Bot 已停止');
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
  _recordActivity(roomId, botId, toolName, argsText, phase, writeStats = null) {
    this.activities = this.activities || new Map();
    const rid = String(roomId);
    let byBot = this.activities.get(rid);
    if (!byBot) { byBot = new Map(); this.activities.set(rid, byBot); }
    const cleanTool = toolName && toolName !== 'run_code' ? String(toolName).slice(0, 40) : '';
    const existing = byBot.get(botId) || { ts: 0 };
    const isWrite = /^(write|edit|create_file|write_file)$/i.test(cleanTool || '');
    byBot.set(String(botId), {
      toolName: cleanTool || existing.toolName || '',
      detail: (cleanTool ? shortArgsPreview(toolName, argsText || '{}') : existing.detail || '').slice(0, 60),
      phase: phase || existing.phase || '',
      ts: Date.now(),
      writeStats: writeStats ? { ...writeStats } : (isWrite ? existing.writeStats : null),
    });
    // Reset the draft's updatedAt so the monitor's stall timer restarts on real tool progress
    try {
      const cur = this.store.getDrafts ? this.store.getDrafts(rid) : [];
      if (cur.some((d) => d.botId === botId)) {
        this.store.setDrafts(rid, cur.map((d) => (d.botId === botId ? { ...d, updatedAt: Date.now() } : { ...d })));
      }
    } catch { /* ignore */ }
    this.store._notify('draft', { roomId: rid });
  }

  _clearWriteStream(run) {
    if (!run) return;
    run.toolArgsByIdx = {};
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

  _steerActiveBots(roomId, excludeBotId, text, msgObj = null) {
    const room = this.store.getRoom(roomId);
    if (!room || room.type === 'dm') return;
    const sample = msgObj || { kind: 'system', text, roomBroadcast: true };
    let deliveredCount = 0;
    for (const [, rec] of this.handles) {
      if (rec.roomId !== roomId || rec.botId === excludeBotId) continue;
      const bot = this.store.getBot(rec.botId);
      if (!bot) continue;
      // Only steer bots that are CURRENTLY running (in activeRuns)
      const sid = String(rec.handle?.agent?.id || rec.sessionId);
      if (!this.activeRuns.has(sid)) continue;
      if (!shouldSteerMessage(sample, bot)) continue;
      // Rate-limit per bot: at most 1 live steer every 1.5s so rapid bursts don't flood model context
      const now = Date.now();
      this._lastSteerAt = this._lastSteerAt || new Map();
      this._steerQueueBySid = this._steerQueueBySid || new Map();
      // Never drop rate-limited teammate broadcasts: enqueue them and flush after the 1.5s window
      const q = this._steerQueueBySid.get(sid) || [];
      q.push(sample);
      this._steerQueueBySid.set(sid, q.slice(-8));
      // Only send immediate batch if not rate-limited; otherwise flush queued batch on timer (never drop messages!)
      if (now - (this._lastSteerAt.get(sid) || 0) >= 1500 || sample.senderType === 'user' || sample.kind === 'user') {
        deliveredCount += this._flushSteerQueue(sid, bot, room);
      } else if (!this._steerTimerBySid?.has(sid)) {
        this._steerTimerBySid = this._steerTimerBySid || new Map();
        const delay = Math.max(50, 1550 - (now - (this._lastSteerAt.get(sid) || 0)));
        const tm = setTimeout(() => {
          this._steerTimerBySid?.delete(sid);
          if (this.activeRuns.has(sid)) this._flushSteerQueue(sid, bot, this.store.getRoom(roomId) || room);
        }, delay);
        if (typeof tm.unref === 'function') tm.unref();
        this._steerTimerBySid.set(sid, tm);
      }
    }
    return deliveredCount;
  }

  _flushSteerQueue(sid, bot, room) {
    const q = this._steerQueueBySid?.get(sid) || [];
    if (!q.length) return 0;
    this._steerQueueBySid.set(sid, []);
    this._lastSteerAt.set(sid, Date.now());
    // Record max steered seq per bot so next turn's channel pull skips what it already heard live
    const maxSeq = Math.max(...q.map((m) => Number(m.seq) || 0));
    if (maxSeq > 0) {
      this._steeredSeqByBot = this._steeredSeqByBot || new Map();
      const key = `${bot.id}::${room.id}`;
      this._steeredSeqByBot.set(key, Math.max(this._steeredSeqByBot.get(key) || 0, maxSeq));
    }
    try {
      const payloadText = formatSteerPayload(q, bot, room.title || '');
      const payload = { id: randomId('steer'), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: payloadText }] };
      const rec = [...this.handles.values()].find((h) => String(h.handle?.agent?.id || h.sessionId) === sid);
      const ag = rec?.handle?.agent;
      if (typeof ag?.steer === 'function') { ag.steer(payload); return 1; }
      if (typeof ag?.inject === 'function') { ag.inject(payload); return 1; }
    } catch { /* ignore */ }
    return 0;
  }

  _getTicketApi(room) {
    // IMPORTANT: store.getRoom() returns a JSON deep clone. Persist ticket mutations onto the authoritative
    // store.state.rooms[room.id] object inside saveFn so every reader sees consistent tickets and kanban cards.
    const rid = String(room.id);
    const live = this.store.state?.rooms?.[rid] || room;
    let api = this.ticketApiCache.get(rid);
    if (!api || api._roomRef !== live) {
      api = createTicketStore(live, {
        saveFn: () => { try { this.store.save(); } catch {} },
        notifyFn: () => { try { this.store._notify('workbench', { roomId: rid }); } catch {} },
      });
      api._roomRef = live;
      this.ticketApiCache.set(rid, api);
    }
    return api;
  }

  async _ensureBotAgent(bot, roomId, projectDir) {
    const handleKey = `${bot.id}::${roomId}`;
    let rec = this.handles.get(handleKey);
    const fp = this._fingerprintFor(bot, projectDir);
    if (rec && rec.fingerprint === fp && rec.handle?.agent) {
      if (bot.provider && bot.model) {
        try { rec.handle.agent.model?.select?.({ provider: bot.provider, model: bot.model }); } catch { /* ignore */ }
      }
      if (!rec.runtime) rec.runtime = this._agentRuntimes?.get(String(rec.handle.agent.id)) || null;
      return rec;
    }
    if (rec) {
      this._stopSessions(new Set([rec.sessionId]));
      try { rec.handle?.agent?.cancel?.({ kind: 'user' }); } catch { /* ignore */ }
      try { await rec.handle?.dispose?.(); } catch { /* ignore */ }
      this.handles.delete(handleKey);
      this._agentRuntimes?.delete(String(rec.sessionId));
      // Session recreated empty -> reset per-bot delivery & channel cursors so fresh agent receives recent context again
      this.deliveredCursor?.delete(`${bot.id}::${roomId}`);
      this._channelCursor?.delete(`${bot.id}::${roomId}`);
      this._steeredSeqByKey?.delete(`${bot.id}::${roomId}`);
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
        const runtime = { terminateRun: false, blockWrites: false, dispatchedTicketIds: [], handoffCount: 0, consultTargets: [], currentTicketIds: undefined };
        if (!this._agentRuntimes) this._agentRuntimes = new Map();
        this._agentRuntimes.set(String(agent.id || sessionId), runtime);
        const roomInit = this.store.getRoom(roomId);
        const isGroup = roomInit && roomInit.type !== 'dm';
        const toolsObj = agentCtx.tools || agentCtx.get?.('tools');
        if (isGroup && toolsObj && typeof toolsObj.register === 'function') {
          const ticketApi = this._getTicketApi(roomInit);
          const curMembers = (roomInit.botIds || []).map((id) => this.store.getBot(id)).filter(Boolean);
          const defs = buildCollabToolDefs({
            ticketApi,
            members: curMembers,
            selfBot: bot,
            projectDir,
            runtime,
            resolveBot: (t) => resolveBotTarget(t, (this.store.getRoom(roomId)?.botIds || []).map((id) => this.store.getBot(id)).filter(Boolean)),
            onEvent: (ev) => {
              try {
                const r = this.store.getRoom(roomId);
                if (!r) return;
                if (ev.type === 'handoff') {
                  const fStr = ev.ticket.files?.length ? `（你负责：${ev.ticket.files.join('、')}）` : '';
                  // 外表像群里自然的 @ 点名接话，底层挂工单与文件锁（ticketId / toBotIds 供系统追踪）
                  this.store.addMessage(roomId, { kind: 'dispatch', senderType: 'dispatch', botId: bot.id, senderName: bot.name, toBotIds: [ev.ticket.toBotId], ticketId: ev.ticket.id, text: `@${ev.toName} ${ev.ticket.instruction}${fStr}` });
                } else if (ev.type === 'report_done') {
                  // Broadcast summary + key result snippet + files so teammates can read what each other delivered (not only lead)
                  const resBrief = ev.result ? `\n交付要点：${String(ev.result).slice(0, 600)}` : '';
                  this.store.addMessage(roomId, { kind: 'system', senderType: 'system', roomBroadcast: true, steerable: true, text: `✅ ${ev.botName} 已完成工单交差：${ev.summary || '已交付'}${resBrief}` });
                } else if (ev.type === 'consult') {
                  this.store.addMessage(roomId, { kind: 'dispatch', senderType: 'dispatch', botId: bot.id, senderName: bot.name, toBotIds: [ev.ticket.toBotId], ticketId: ev.ticket.id, text: `@${ev.toName} 向你咨询：${ev.ticket.instruction.slice(0, 400)}` });
                }
              } catch { /* ignore */ }
            },
          });
          for (const d of defs) {
            try { toolsObj.register(compileCollabTool(d)); } catch { /* ignore */ }
          }
          try {
            toolsObj.register(compileCollabTool(buildCrewSayTool({
              selfBot: bot,
              postMessage: (text, toName) => {
                storeRefPost(this, roomId, bot, text, toName);
              },
              writeBlackboard: (note) => {
                try { this.store.updateGroup(roomId, { blackboard: note }); } catch {}
              },
            })));
          } catch { /* ignore */ }
          try {
            const memStore = this._ensureBotMemoryStore();
            // Bot-scoped ONLY (never global ctx.tools.register) -> zero overlap with main UI tools
            const hostCtx = { get: (svc) => { try { return this.ctx.get(svc); } catch { return null; } } };
            for (const ut of buildUtilityToolDefs({ ctx: hostCtx, bot, roomId, projectDir, memoryStore: memStore })) {
              toolsObj.register(compileCollabTool(ut));
            }
          } catch { /* ignore */ }
          try {
            toolsObj.guard?.(createToolGuard({
              ticketApi,
              projectDir,
              runtime,
              selfBot: bot,
              resolveMemberName: (id) => this.store.getBot(id)?.name || id,
            }));
          } catch { /* ignore */ }
        }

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
              }) + (this._botMemoryStore ? '\n\n' + this._botMemoryStore.promptBlock(botIdRef, roomIdRef) : '') + '\n\n补充规则：你可以使用工具读写项目文件；需要用户回答时直接在正文用文字提问（不要调用提问卡片工具）；不要主动进入计划审批模式。';
            },
          });
        }
      },
    });

    if (this.disposed) {
      try { await handle.dispose(); } catch { /* ignore */ }
      throw new Error('Bot 群聊引擎已卸载');
    }

    rec = { handle, sessionId: handle.agent.id, fingerprint: fp, projectDir, botId: bot.id, roomId, preset: presetId, runtime: this._agentRuntimes?.get(String(handle.agent.id)) || null };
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
    } else if (ch.type === 'tool-call-delta') {
      run.toolArgsByIdx = run.toolArgsByIdx || {};
      const idx = ch.index ?? 0;
      const slot = run.toolArgsByIdx[idx] || (run.toolArgsByIdx[idx] = { name: '', args: '', startedAt: Date.now(), pushedAt: 0 });
      if (ch.name) slot.name = ch.name;
      if (ch.argumentsDelta) slot.args += String(ch.argumentsDelta);
      const isWrite = /^(write|edit|create_file|write_file)$/i.test(slot.name);
      if (isWrite && (slot.pushedAt === 0 || Date.now() - slot.pushedAt >= 250)) {
        slot.pushedAt = Date.now();
        // Extract target path early from partial JSON via regex
        const pm = /"(?:file_path|path|file)"\s*:\s*"([^"]+)"/.exec(slot.args);
        const fileName = pm ? pm[1].split(/[\\/]/).pop() : (slot.name || '文件');
        // Extract content string chars (content field length if visible, else approx from args)
        const cm = /"content"\s*:\s*"([\s\S]*)$/.exec(slot.args);
        let rawContent = cm ? cm[1] : '';
        // Trim trailing JSON closing quotes/braces if already closed
        rawContent = rawContent.replace(/"\s*\}\s*$/, '');
        const cleanLen = rawContent ? rawContent.length : Math.max(0, slot.args.length - 30);
        const newlineCount = (rawContent.match(/\\n|\n/g) || []).length;
        const lines = rawContent ? newlineCount + 1 : Math.max(1, Math.round(cleanLen / 40));
        run._filesTouched = run._filesTouched || {};
        if (fileName) run._filesTouched[fileName] = cleanLen;
        const filesCount = Object.keys(run._filesTouched).length;
        const writtenChars = Object.values(run._filesTouched).reduce((a, b) => a + b, 0);
        const elapsedSec = Math.max(1, Math.round((Date.now() - slot.startedAt) / 1000));
        this._recordActivity(run.roomId, run.botId, 'write', pm ? pm[1] : '', '正在写文件', {
          currentFile: fileName,
          filesCount,
          writtenChars,
          writtenLines: lines,
          elapsedSec,
        });
      }
    }
  }

  _updateBotDraft(roomId, botId, text, thinking = false, reasoning = '') {
    const draftsMap = this.store.getDrafts ? this.store.getDrafts(roomId) : [];
    const drafts = (draftsMap || []).map((d) => ({ ...d }));
    let d = drafts.find((x) => x.botId === botId);
    if (!d) { d = { botId, text: '', reasoning: '', thinking: false, startedAt: Date.now() }; drafts.push(d); }
    else if (!d.startedAt) d.startedAt = Date.now();
    d.text = String(text || '');
    d.reasoning = String(reasoning !== undefined ? reasoning : (d.reasoning || ''));
    d.thinking = thinking;
    d.updatedAt = Date.now();
    this.store.setDrafts(roomId, drafts);
  }

  _onSessionEvent(session, event) {
    const sid = String(session?.id || session?.sessionId || session?.header?.id || '');
    const run = sid ? this.activeRuns.get(sid) : null;
    if (!run || !event || !event.data) return;
    const bot = this.store.getBot(run.botId);
    if (!bot) return;
    const rid = run.roomId;

    const botRt = this._agentRuntimes?.get(sid);
    // Cancel ONLY when a subsequent write/shell tool actually tries to run after handoff; never cancel on read-only tools (losing final text)
    if (botRt?.terminateRun && (event.type === 'tool/call' || event.type === 'tool/ptc-dispatch')) {
      const nextName = String(event.data?.name || '');
      const isMutation = /^(write|edit|multiedit|apply_patch|patch|bash|pwsh|shell|run_shell|execute_command|create_file)$/i.test(nextName);
      if (isMutation && !nextName.startsWith('crew_')) {
        for (const r of this.handles.values()) { if (String(r.sessionId) === sid || String(r.handle?.agent?.id) === sid) { try { r.handle.agent.cancel({ kind: 'user' }); } catch {} } }
      }
    }
    if (event.type === 'tool/ptc-dispatch') {
      const d = event.data || {};
      const rawArgs = typeof d.arguments === 'string' ? d.arguments : JSON.stringify(d.arguments || {});
      try { this._recordActivity(rid, bot.id, String(d.name || ''), rawArgs, ''); } catch { /* ignore */ }
      try { this._trackToolFiles(rid, bot.id, String(d.name || ''), rawArgs); } catch { /* ignore */ }
      try { if (isShellToolNameForTrack(d.name)) this._scanProjectFiles(rid, bot.id, (this.activeRuns.get(sid)?.startedAt || Date.now()) - 15000); } catch { /* ignore */ }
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
      const prevAct = this.activities?.get(rid)?.get(bot.id);
      const savedStats = prevAct?.writeStats || null;
      this._clearWriteStream(run);
      const d = event.data;
      try { this._recordActivity(rid, bot.id, String(d.name || ''), d.arguments || '', '', savedStats); } catch { /* ignore */ }
      try { this._trackToolFiles(rid, bot.id, String(d.name || ''), d.arguments || ''); } catch { /* ignore */ }
      if (isShellToolNameForTrack(d.name)) {
        try { this._scanProjectFiles(rid, bot.id, (run.startedAt || Date.now()) - 15000); } catch { /* ignore */ }
      }
      // In PTC mode, outer tool/call is often 'run_code' wrapper; only log non-run_code direct calls here to avoid double-noise,
      // OR if run_code keep it brief (skip if it's the PTC outer wrapper and ptc-dispatch events follow)
      const toolName = String(d.name || '');
      if (toolName === 'run_code') return;
      const callId = String(d.callId || '');
      if (!callId) return;
      const preview = shortArgsPreview(toolName, d.arguments);
      if (/^(write|edit|create_file|write_file)$/i.test(toolName)) {
        try {
          const obj = typeof d.arguments === 'string' ? JSON.parse(d.arguments || '{}') : (d.arguments || {});
          const fp = obj.file_path || obj.path || '';
          const content = String(obj.content ?? obj.new_string ?? '');
          run._filesTouched = run._filesTouched || {};
          if (fp) run._filesTouched[String(fp).split(/[\\/]/).pop()] = content.length;
          const prevWs = this.activities?.get(rid)?.get(bot.id)?.writeStats || {};
          this._recordActivity(rid, bot.id, toolName, d.arguments || '', '正在写文件', {
            currentFile: String(fp).split(/[\\/]/).pop() || '文件',
            filesCount: Object.keys(run._filesTouched).length,
            writtenChars: Object.values(run._filesTouched).reduce((a, b) => a + b, 0),
            writtenLines: content ? content.split('\n').length : 1,
            remainingSeconds: 2,
          });
        } catch { /* ignore */ }
      }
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

  // user-questions seam: plan review from a Bot must be VISIBLE and user-decided (never auto-approved).
  _onUserQuestionsRequest(req, next) {
    const sid = String(req?.agent?.id || req?.agent?.session?.id || '');
    const active = sid ? this.activeRuns.get(sid) : null;
    let roomId = active?.roomId || null;
    let botId = active?.botId || null;
    if (!roomId && sid) {
      for (const rec of this.handles.values()) {
        if (rec.sessionId === sid) { roomId = rec.roomId || null; botId = botId || rec.botId || null; break; }
      }
    }
    const isBotSession = Boolean(roomId || [...this.handles.values()].some((h) => h.sessionId === sid));
    if (!isBotSession) return next();
    const questions = Array.isArray(req?.questions) ? req.questions : [];
    const planQ = questions.find((q) => q?.intent?.kind === 'plan-review');
    if (planQ && roomId && botId && this.store.getRoom(roomId) && this.store.getBot(botId)) {
      return this._askPlanReview(req, planQ, { sid, roomId, botId });
    }
    const answers = questions.map((q) => {
      const intent = q?.intent;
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
  }

  // Surface a Bot's plan-review as an in-room pending approval card. Resolves with the host's exact option label.
  _askPlanReview(req, q, { sid, roomId, botId }) {
    const bot = this.store.getBot(botId);
    const options = Array.isArray(q.options) ? q.options : [];
    const approveLabel = String(q.intent?.approve || options[0]?.label || 'Approve');
    const declineLabel = String((options.find((o) => o && o.label && o.label !== approveLabel) || {}).label || '');
    const approvalId = randomId('ap');
    const msgId = `apm-${approvalId}`;
    const planText = String(q.detail || '').slice(0, 20000);
    this.store.addMessage(roomId, {
      id: msgId,
      kind: 'approval',
      senderType: 'bot',
      botId: bot?.id || botId,
      senderName: bot?.name || 'Bot',
      approvalId,
      toolName: '计划评审',
      planReview: true,
      approveLabel,
      declineLabel,
      planDetail: planText,
      text: redactSecrets(`${String(q.question || '请审阅这份计划')}${planText ? `\n【计划内容】\n${planText}` : ''}`).slice(0, 6000),
      status: 'pending',
    });
    return new Promise((resolve) => {
      let finished = false;
      const cleanup = () => {
        if (req?.signal) req.signal.removeEventListener?.('abort', onAbort);
      };
      const finish = (outcome) => {
        if (finished) return false;
        finished = true;
        const entry = this.pendingApprovals.get(approvalId);
        if (entry?.timer) clearTimeout(entry.timer);
        this.pendingApprovals.delete(approvalId);
        cleanup();
        const statusMap = { 'allowed-once': 'allowed-once', rejected: 'rejected', cancelled: 'cancelled' };
        this.store.updateMessage(roomId, msgId, { status: statusMap[outcome] || 'cancelled' });
        // Approve only on explicit user approval; rejection, timeout or abort keeps the Bot in plan mode when possible.
        const selectedLabel = outcome === 'allowed-once' ? approveLabel : declineLabel;
        resolve({ answers: [{ id: String(q.id || 'plan-review'), selected: selectedLabel ? [selectedLabel] : [] }] });
        return true;
      };
      const onAbort = () => finish('cancelled');
      const timer = setTimeout(() => finish('cancelled'), APPROVAL_TIMEOUT_MS);
      if (typeof timer.unref === 'function') timer.unref();
      this.pendingApprovals.set(approvalId, { resolve: finish, done: false, messageId: msgId, roomId, botId: bot?.id || botId, sessionId: sid, timer, planReview: true });
      if (req?.signal?.aborted) { finish('cancelled'); return; }
      if (req?.signal) req.signal.addEventListener?.('abort', onAbort, { once: true });
    });
  }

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

    const detail = this.findToolCallDetail(bot.id, req);
    const toolLabel = redactSecrets(String(req.toolName || detail.toolName || 'tool'));
    const detailText = detail.text ? `\n【执行内容】${detail.text}` : '';
    this.store.addMessage(targetRoomId, {
      id: msgId,
      kind: 'approval',
      senderType: 'bot',
      botId: bot.id,
      senderName: bot.name,
      approvalId,
      toolName: toolLabel,
      text: redactSecrets(`${displayReason || '请求执行操作（请在卡片中选择允许或拒绝）'}${detailText}`),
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

  // Find concrete tool command/args for an approval request so user never blind-approves
  findToolCallDetail(botId, req = {}) {
    // Search rooms this bot participates in for most recent running tool message (or matching callId stored on message)
    const rooms = this.store.listRooms ? this.store.listRooms() : [];
    const callId = String(req.callId || req.toolCallId || '');
    let best = null;
    for (const r of rooms) {
      if (!(r.botIds || []).includes(botId)) continue;
      for (const m of (r.messages || []).slice(-40).reverse()) {
        if (m.kind !== 'tool') continue;
        if (callId && m.id === `tool-${callId}`) return { toolName: m.toolName, text: m.text };
        if (!best) best = { toolName: m.toolName, text: m.text };
      }
    }
    return best || {};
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

    // Hard stop command ("都停下" / "全部停止"): never queue, cancel immediately
    if (room.type !== 'dm' && isStopCommand(clean)) {
      this.store.addMessage(room.id, { id: randomId('u'), kind: 'user', senderType: 'user', senderName: '你', text: displayText });
      this.stopRoom(room.id);
      this.store.addMessage(room.id, { kind: 'system', senderType: 'system', text: '已收到停止指令：所有正在干活的成员已中断，排队任务已清空，文件锁已释放' });
      return Promise.resolve();
    }

    // Auto-capture boss explicit memory instructions ("记住：..." / "我讨厌...") scoped per room unless global intent
    const memHit = extractPreferenceMemory(clean);
    if (memHit) {
      try {
        const ms = this._ensureBotMemoryStore();
        const targetScope = memHit.scope === 'profile' ? 'profile' : `room:${room.id}`;
        for (const bid of (room.botIds || [])) ms.remember(bid, targetScope, memHit.content, memHit.topic);
      } catch { /* best effort */ }
    }

    let st = this.turns.get(room.id);
    // Clear stale stop flag left from a previous stopped turn so this new user message always runs
    if (st && st.stopRequested && st.pending.length === 0) {
      st.stopRequested = false;
      if (!st.runningLoop) st.busy = false;
    }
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
    // New round always starts fresh from any previous stopRequested flag (previous stop already aborted its turn)
    st.stopRequested = false;
    st._skipAbortOnce = false;
    this.store._notify('room-status');

    try {
      const room0 = this.store.getRoom(roomId);
      const members = (room0.botIds || []).map((id) => this.store.getBot(id)).filter(Boolean);
      if (!members.length) return;

      // Frontend guarantees explicitMentionIds are derived from real @names currently in input; fallback to parsing text when none passed.
      const explicit = Array.isArray(explicitMentionIds) && explicitMentionIds.length
        ? members.filter((b) => explicitMentionIds.includes(b.id))
        : parseMentions(userText, members);

      const roomType = this.store.getRoom(roomId)?.type || 'group';
      const concurrency = Math.max(1, Math.min(6, Number(room0.concurrency) || 3));
      // Respect explicit mentions only when it's NOT a broad work-delegation request addressed to "你们/大家"
      const workToAll = isWorkDelegationRequest(userText);
      const effectiveExplicit = workToAll ? [] : explicit;

      // DM: unchanged single-bot behavior (no ticket state machine)
      if (roomType === 'dm') {
        const target = effectiveExplicit[0] || members[0];
        if (target) await this._runOneBotInRoom(roomId, target, userText, members, { attachments, senderLabel: '你', mentions: effectiveExplicit }, st);
      } else if (room0.freeDiscuss && !workToAll) {
        // Real free discussion mode: bots talk around the topic without tickets, chaining naturally up to maxRounds.
        // Work-delegation instructions ("帮我做 XX") still fall through to formal ticket handoff below.
        await this._runFreeDiscussionRound(roomId, userText, effectiveExplicit, members, attachments, st, concurrency, room0);
      } else if (effectiveExplicit.length === 0 && isEveryoneCall(userText, members) && !workToAll) {
        // Addressed to the whole group ("大家"/"你们"/"各位"): everyone replies directly in parallel — NO handoff tickets!
        const cc = concurrency;
        for (let i = 0; i < members.length; i += cc) {
          if (st.stopRequested) break;
          await Promise.allSettled(members.slice(i, i + cc).map((b) =>
            this._runOneBotInRoom(roomId, b, userText, members, { senderLabel: '你', mentions: members, attachments }, st)
          ));
        }
      } else {
        await this._runTicketGroupCycle(roomId, userText, effectiveExplicit, members, attachments, st, concurrency);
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
      const room = this.store.getRoom(roomId);
      const baseDir = room?.projectDir || process.cwd();
      const obj = typeof argsJson === 'string' ? JSON.parse(argsJson || '{}') : (argsJson || {});
      const rawP = obj.file_path || obj.path || obj.file || obj.target;
      // Also support apply_patch text with *** Add/Update File: <path> headers
      const paths = [];
      if (rawP) paths.push(String(rawP));
      const patchText = obj.input || obj.patch;
      if (!paths.length && patchText) {
        const re = /^\*\*\* (?:Add|Update|Delete) File:\s*(.+)$/gm;
        let m; while ((m = re.exec(String(patchText)))) paths.push(m[1].trim());
      }
      for (const p of paths) {
        const abs = path.resolve(baseDir, p);
        if (/apply_patch|patch/i.test(name)) {
          const before = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8').slice(0, 200 * 1024) : '';
          const known = (room?.files || []).find((f) => f.path.toLowerCase() === abs.toLowerCase());
          if (!known || known.beforeContent === undefined) this.store.recordFileSnapshot(roomId, abs, before, name);
        } else {
          // Snapshot BEFORE content (if file doesn't exist yet it's empty -> diff shows full added content)
          const known = (this.store.getRoom(roomId)?.files || []).find((f) => f.path.toLowerCase() === abs.toLowerCase());
          if (!known || known.beforeContent === undefined) {
            const before = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8').slice(0, 200 * 1024) : '';
            this.store.recordFileSnapshot(roomId, abs, before, name);
          }
        }
        this.store.recordFile(roomId, abs, name, botId);
      }
    } catch { /* ignore partial */ }
  }

  // Fallback scan of projectDir so files written via shell commands (bash/pwsh) also show up in "本群产出与修改的文件"
  _scanProjectFiles(roomId, botId, sinceMs = 0) {
    const room = this.store.getRoom(roomId);
    if (!room || !room.projectDir || !fs.existsSync(room.projectDir)) return 0;
    const knownPaths = new Set((room.files || []).map((f) => String(f.path).replace(/\\/g, '/').toLowerCase()));
    let found = 0;
    const walk = (dir, depth) => {
      if (depth > 3 || found >= 40) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        if (e.name.startsWith('.') || e.name.startsWith('_tmp') || e.name === 'node_modules' || e.name === '.chrome-profile' || e.name.endsWith('.png') || e.name.endsWith('.pma')) continue;
        if (!e.isDirectory() && isTempVerificationFile(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) { walk(full, depth + 1); continue; }
        try {
          const st = fs.statSync(full);
          if (st.mtimeMs >= sinceMs && (st.mtimeMs - st.ctimeMs > -5000) && st.size < 1024 * 1024) {
            const norm = full.replace(/\\/g, '/').toLowerCase();
            if (!knownPaths.has(norm)) {
              this.store.recordFileSnapshot(roomId, full, '', 'shell-write');
              this.store.recordFile(roomId, full, 'shell-write', botId);
              knownPaths.add(norm);
              found++;
            }
          }
        } catch { /* ignore */ }
      }
    };
    walk(room.projectDir, 0);
    return found;
  }

  // Auto-compress long conversation history into a rolling memo (前情提要) to keep prompts lean over long projects
  async maybeCompressHistory(roomId, orchBot) {
    const room = this.store.getRoom(roomId);
    if (!room || !orchBot) return;
    const cleanCount = (room.messages || []).filter((m) => m.kind === 'user' || m.kind === 'bot').length;
    const lastMemoAt = room.lastMemoCount || 0;
    if (cleanCount - lastMemoAt < 30) return;
    // Filter by monotonic seq > lastMemoSeq (immune to 600-msg ring-buffer eviction)
    const allClean = (room.messages || []).filter((m) => m.kind === 'user' || m.kind === 'bot');
    const lastSeq = room.lastMemoSeq || 0;
    const clean = lastSeq > 0 ? allClean.filter((m) => (m.seq || 0) > lastSeq) : allClean;
    if (clean.length < 30) return;
    const chunk = clean.slice(lastMemoAt, Math.max(lastMemoAt, clean.length - 10));
    const toSummarize = lastSeq > 0 ? clean.slice(0, Math.max(0, clean.length - 10)) : chunk;
    if (toSummarize.length < 20) return;
    try {
      const summary = await runTextCompletion(this.ctx, {
        provider: orchBot.provider,
        model: orchBot.model,
        system: '你是团队知识管理员。把【上一版前情提要】与【新增群聊记录】合并浓缩成一份更新后的「前情提要备忘录」：必须完整保留上一版中仍然有效的关键决策、接口约定、用户偏好、文件路径与未解决事项，同时吸收新进展和新结论，去除过时矛盾信息。控制在 600 字以内。',
        user: `${room.notes ? `【上一版前情提要】\n${room.notes}\n\n` : ''}【新增群聊记录】\n${toSummarize.map((m) => `${m.senderName || '用户'}：${String(m.text).slice(0, 800)}`).join('\n')}`,
      });
      if (summary) {
        const r = this.store.state.rooms[roomId];
        if (r) {
          r.notes = summary;
          r.lastMemoSeq = Number(toSummarize[toSummarize.length - 1]?.seq) || lastSeq;
          r.lastMemoCount = clean.length - 10;
          this.store.save(true);
          this.store._notify('workbench', { roomId: r.id });
        }
      }
    } catch { /* non-fatal */ }
  }

  // Incremental context by monotonic message seq (immune to 600-message eviction shifting array indices).
  // Cursors are staged on read and committed via _commitDeliveredSeq ONLY after a successful turn (never lose messages on error/abort).
  _cleanTranscript(room, botId, currentPromptText) {
    if (!botId) return [];
    const allClean = (room.messages || []).filter((m) => m.kind === 'user' || m.kind === 'bot');
    if (!this.deliveredCursor) this.deliveredCursor = new Map();
    const key = `${botId}::${room.id}`;
    const seenSeq = this.deliveredCursor.get(key) || 0;

    // Messages this bot has never received yet (and not the message currently being delivered right now)
    const unseen = allClean.filter((m) => (Number(m.seq) || 0) > seenSeq && m.text !== currentPromptText);
    if (!this._stagedDeliveredSeq) this._stagedDeliveredSeq = new Map();
    const maxSeq = allClean.length ? Math.max(...allClean.map((m) => Number(m.seq) || 0)) : seenSeq;
    this._stagedDeliveredSeq.set(key, Math.max(seenSeq, maxSeq));
    return unseen.slice(-14).map((m) => ({
      senderType: m.senderType,
      senderName: m.senderType === 'user' ? '你' : (m.senderName || 'Bot'),
      text: String(m.text || '').slice(0, 5000),
    })).filter((m) => m.text);
  }

  _commitDeliveredSeq(botId, roomId) {
    if (!this._stagedDeliveredSeq) return;
    const key = `${botId}::${roomId}`;
    if (this._stagedDeliveredSeq.has(key)) {
      this.deliveredCursor.set(key, this._stagedDeliveredSeq.get(key));
      this._stagedDeliveredSeq.delete(key);
    }
    if (this._stagedChannelCursor?.has(key)) {
      this._channelCursor = this._channelCursor || new Map();
      this._channelCursor.set(key, this._stagedChannelCursor.get(key));
      this._stagedChannelCursor.delete(key);
    }
  }

  // Free discussion: multi-round open conversation with NO tickets, bots see what teammates just said and can @ reply each other.
  async _runFreeDiscussionRound(roomId, userText, explicit, members, attachments, st, concurrency, room) {
    const maxRounds = Math.max(2, Math.min(20, Number(room.maxRounds) || 4));
    const cc = Math.max(1, Math.min(6, Number(concurrency) || 3));
    const leadBot = (room.orchestratorId ? members.find((m) => m.id === room.orchestratorId) : null)
      || members.find((m) => m.id === 'bot-deepseek')
      || members.find((m) => String(m.name || '').toLowerCase() === 'deepseek')
      || members[0];
    // Round 1: explicit mentions if user named specific bots, otherwise all members answer the boss/topic in parallel
    let speakers = explicit.length ? explicit : members;
    let lastRoundOutputs = [];
    for (let round = 1; round <= maxRounds; round++) {
      if (st.stopRequested) break;
      const roundOutputs = [];
      for (let i = 0; i < speakers.length; i += cc) {
        if (st.stopRequested) break;
        const wave = speakers.slice(i, i + cc);
        const results = await Promise.allSettled(wave.map(async (b) => {
          const extraCtx = round === 1
            ? { senderLabel: '你', mentions: [b], attachments: round === 1 ? attachments : null, freeDiscuss: true, freeDiscussRound: round }
            : { senderLabel: '队友', mentions: [], freeDiscuss: true, freeDiscussRound: round, priorRoundText: lastRoundOutputs.map((o) => `${o.name}：${o.text}`).join('\n') };
          const text = await this._runOneBotInRoom(roomId, b, userText, members, extraCtx, st);
          return { id: b.id, name: b.name, text: String(text || '').trim() };
        }));
        for (const r of results) if (r.status === 'fulfilled' && r.value) roundOutputs.push(r.value);
      }
      lastRoundOutputs = roundOutputs;
      // Decide next round speakers: explicit @ mentions of teammates in their replies drive natural chaining!
      const nextIds = new Set();
      for (const o of roundOutputs) {
        for (const m of parseMentions(o.text, members)) if (m.id !== o.id) nextIds.add(m.id);
      }
      if (!nextIds.size || nextIds.size >= members.length && round >= maxRounds - 1) break;
      if (nextIds.size === 0) break;
      speakers = members.filter((m) => nextIds.has(m.id));
    }
  }

  async _runTicketGroupCycle(roomId, userText, explicit, members, attachments, st, concurrency) {
    const room = () => this.store.getRoom(roomId);
    const ticketApi = () => this._getTicketApi(room());
    const leadBot = (room().orchestratorId ? members.find((m) => m.id === room().orchestratorId) : null)
      || members.find((m) => m.id === 'bot-deepseek')
      || members.find((m) => String(m.name || '').toLowerCase() === 'deepseek')
      || null;
    const maxTicketsPerUserReq = 18;
    let cycleCreatedCount = 0;

    const cycleTicketIds = new Set();
    const createCycleTicket = (args) => {
      const t = ticketApi().create(args);
      cycleTicketIds.add(t.id);
      cycleCreatedCount++;
      return t;
    };
    const cycleStartMs = Date.now();
    const cycleStartSeq = room().nextTicketSeq || 1;
    // Cancel stale bot-spawned open tickets created BEFORE this user request (seq < cycleStartSeq is strictly pre-cycle)
    const preExistingOpen = ticketApi().listOpenNonConsult().filter((t) => t.fromBotId !== 'user' && (parseInt(String(t.id).slice(1), 10) || 0) < cycleStartSeq);
    for (const t of preExistingOpen) ticketApi().cancel(t.id, '已被新用户请求取代');
    if (preExistingOpen.length) this.store.save();
    const inProgressIds = new Set();
    const activeBotIds = new Set(); // botIds currently executing -> their open tickets are NOT re-dispatched mid-run

    // Unified consult resolver: any open consult ticket (from lead OR members) gets answered and result fed back
    const handleOpenConsults = async () => {
      let guard = 0;
      while (!st.stopRequested && guard++ < 6) {
        const consults = ticketApi().list({ status: 'open', kind: 'consult' }).filter((t) => !activeBotIds.has(t.toBotId));
        if (!consults.length) break;
        const batch = consults.slice(0, Math.max(1, concurrency));
        await Promise.allSettled(batch.map(async (ct) => {
          inProgressIds.add(ct.id);
          activeBotIds.add(ct.toBotId);
          try {
            const target = members.find((m) => m.id === ct.toBotId);
            const askerName = members.find((m) => m.id === ct.fromBotId)?.name || '队友';
            if (!target) { ticketApi().complete([ct.id], { summary: '对方不在群', result: '' }); return; }
            const ans = await this._runOneBotInRoom(roomId, target, ct.instruction, members, { consultQuestion: ct.instruction, consultTicketId: ct.id, senderLabel: askerName, silentEmpty: true }, st);
            const answerText = ans || '对方本轮未给出文字答复';
            ticketApi().complete([ct.id], { summary: '已答复', result: answerText });
            this.store.addMessage(roomId, { kind: 'system', senderType: 'system', roomBroadcast: true, text: `💬 ${target.name} 回复 ${askerName} 的咨询：${answerText.slice(0, 800)}` });
          } finally {
            inProgressIds.delete(ct.id);
            activeBotIds.delete(ct.toBotId);
          }
        }));
      }
    };

    const runTracked = async (bot, promptText, info) => {
      activeBotIds.add(bot.id);
      // Mark tickets active for lock heartbeat during execution
      for (const t of (info.tickets || [])) t._active = true;
      const beforeSeq = room().nextTicketSeq || 1;
      try {
        const out = await this._runOneBotInRoom(roomId, bot, promptText, members, info, st);
        // Any handoff/consult tickets spawned during THIS run by this bot get registered into cycleTicketIds so they execute!
        for (const t of ticketApi().list()) {
          const seqNum = parseInt(String(t.id).slice(1), 10) || 0;
          if (seqNum >= beforeSeq && t.fromBotId === bot.id) cycleTicketIds.add(t.id);
        }
        return out || '';
      } finally {
        activeBotIds.delete(bot.id);
        for (const t of (info.tickets || [])) t._active = false;
      }
    };

    const runAndCapture = async (bot, promptText, info) => {
      const beforeSeq = room().nextTicketSeq || 1;
      const out = await runTracked(bot, promptText, info);
      const created = ticketApi().list().filter((t) => (parseInt(String(t.id).slice(1), 10) || 0) >= beforeSeq);
      for (const t of created) if (t.fromBotId === bot.id) cycleTicketIds.add(t.id);
      await handleOpenConsults();
      const consultAnswersText = ticketApi().list({ kind: 'consult', status: 'done' })
        .filter((t) => t.fromBotId === bot.id && (t.updatedAt || 0) >= beforeSeq - 60000)
        .map((t) => `[${members.find((m) => m.id === t.toBotId)?.name || '队友'} 的答复]：${t.result || ''}`).join('\n');
      return { out: out || '', nonConsultCreated: created.filter((t) => t.kind !== 'consult'), consultAnswersText };
    };

    // Run a batch of open tickets: includes tickets spawned by members mid-cycle (not only cycleTicketIds at start)
    const processOpenTickets = async () => {
      let roundGuard = 0;
      const attemptedIds = new Set();
      while (!st.stopRequested && roundGuard++ < 10) {
        await handleOpenConsults();
        const open = ticketApi().listOpenNonConsult().filter((t) =>
          !inProgressIds.has(t.id) &&
          !activeBotIds.has(t.toBotId) &&
          (cycleTicketIds.has(t.id) || t.kind === 'task') &&
          !attemptedIds.has(t.id) &&
          (cycleTicketIds.has(t.id) || (t.updatedAt || t.createdAt || 0) >= cycleStartMs)
        );
        if (!open.length) break;
        // Group by assignee, one batch entry per bot at a time
        const byBot = new Map();
        for (const t of open) {
          attemptedIds.add(t.id);
          cycleTicketIds.add(t.id);
          if (!byBot.has(t.toBotId)) byBot.set(t.toBotId, []);
          byBot.get(t.toBotId).push(t);
        }
        const groups = [...byBot.values()].slice(0, concurrency);
        for (const g of groups) for (const t of g) inProgressIds.add(t.id);
        await Promise.allSettled(groups.map(async (tGroup) => {
          try {
            const target = members.find((m) => m.id === tGroup[0].toBotId);
            if (!target) { ticketApi().cancel(tGroup.map((t) => t.id), '目标成员不在群'); return; }
            const res = await runAndCapture(target, userText, {
              senderLabel: '调度组长', mentions: [target], tickets: tGroup.slice(0, 5), attachments: tGroup.some((t) => !t._attachSent) ? attachments : null,
            });
            for (const t of tGroup) t._attachSent = true;
            if (res.consultAnswersText && !st.stopRequested) {
              await runAndCapture(target, '根据队友答复继续完成工单', {
                senderLabel: '系统', tickets: ticketApi().listOpenNonConsult().filter((t) => t.toBotId === target.id).slice(0, 5), consultAnswers: res.consultAnswersText, silentEmpty: true,
              });
            }
            await this._maybeTextFallbackDispatch(roomId, res.out, target, members, userText, { create: createCycleTicket, findOpenByOwner: (id) => ticketApi().findOpenByOwner(id) }, () => {});
          } finally {
            for (const t of tGroup) inProgressIds.delete(t.id);
          }
        }));
        if (cycleCreatedCount > maxTicketsPerUserReq) break;
      }
      await handleOpenConsults();
    };

    if (explicit.length > 0) {
      const leadCreatedIds = [];
      for (let i = 0; i < explicit.length; i += concurrency) {
        if (st.stopRequested) break;
        await Promise.allSettled(explicit.slice(i, i + concurrency).map(async (b) => {
          try {
            const beforeSeq = room().nextTicketSeq || 1;
            const out = await this._runOneBotInRoom(roomId, b, userText, members, { senderLabel: '你', mentions: explicit, attachments }, st);
            const spawned = ticketApi().list().filter((t) => {
              const n = parseInt(String(t.id).slice(1), 10) || 0;
              return n >= beforeSeq && t.fromBotId === b.id && t.kind !== 'consult' && t.status === 'open';
            });
            for (const sp of spawned) cycleTicketIds.add(sp.id);
            if (b.id === leadBot?.id) for (const sp of spawned) leadCreatedIds.push(sp.id);
            if (!spawned.length && out) {
              await this._maybeTextFallbackDispatch(roomId, out, b, members, userText, { create: createCycleTicket, findOpenByOwner: (id) => ticketApi().findOpenByOwner(id) }, () => {});
            }
          } catch { /* settled per-bot */ }
        }));
      }
      await processOpenTickets();
      if (!st.stopRequested && leadBot && leadCreatedIds.length > 0) {
        const done = ticketApi().list().filter((t) => t.status === 'done' && t.kind !== 'consult').slice(-6);
        const summaryText = done.map((t) => `- ${t.summary || ''}\n  结果：${String(t.result || '').slice(0, 1000)}`).join('\n');
        await this._runOneBotInRoom(roomId, leadBot, userText, members, { senderLabel: '系统', isSummary: true, summaryText, tickets: [], silentEmpty: true }, st);
      }
      return;
    }

    // No explicit @: lead speaks first in normal mode (can chat directly or crew_handoff)
    if (leadBot) {
      const beforeSeq = room().nextTicketSeq || 1;
      const leadOut = await runTracked(leadBot, userText, { senderLabel: '你', mentions: [], isLead: true, attachments });
      await handleOpenConsults();
      const afterSeq = room().nextTicketSeq || 1;
      const leadCreated = ticketApi().list().filter((t) => {
        const n = parseInt(String(t.id).slice(1), 10) || 0;
        return n >= beforeSeq && n < afterSeq + 10; // robust against concurrent pushes during follow-up
      }).filter((t) => t.fromBotId === leadBot.id && t.kind !== 'consult' && t.status === 'open');

      // Text @ fallback for lead if it wrote "@Kimi ..." but forgot crew_handoff
      if (!leadCreated.length && leadOut) {
        const mentioned = parseMentions(leadOut, members).filter((m) => m.id !== leadBot.id);
        if (mentioned.length && /派|负责|交给|请|帮忙|一起|处理|实现|写|做/.test(leadOut)) {
          for (const m of mentioned) {
            createCycleTicket({ fromBotId: leadBot.id, toBotId: m.id, kind: 'task', instruction: leadOut.slice(0, 800), files: [], summary: `${m.name} 协助：${userText.slice(0, 30)}` });
            cycleCreatedCount++;
          }
          this.store.addMessage(roomId, { kind: 'system', senderType: 'system', text: `系统已识别组长的文字 @ 交办并转为正式派单给：${mentioned.map((m) => m.name).join('、')}` });
        }
      }

      for (const t of leadCreated) cycleTicketIds.add(t.id);
      const openAfterLead = ticketApi().listOpenNonConsult().filter((t) => cycleTicketIds.has(t.id));
      if (!openAfterLead.length) {
        // Casual / direct answer by lead — done!
        return;
      }
      // Enter delegated state: notify user real waiting status
      const waitingNames = [...new Set(openAfterLead.map((t) => members.find((m) => m.id === t.toBotId)?.name || t.toBotId))].join('、');
      this.store.setDrafts(roomId, [{ botId: leadBot.id, name: leadBot.name, text: `已派出工单，正在等 ${waitingNames} 完成交差…`, reasoning: '', thinking: true }]);
      await processOpenTickets();
      this.store.setDrafts(roomId, []);

      if (st.stopRequested) return;
      const doneList = ticketApi().list().filter((t) => t.status === 'done' && t.kind !== 'consult').slice(-8);
      const reviewList = ticketApi().listAwaitingReview().slice(-8);
      const summaryText = doneList.map((t) => `- [${t.id}] ${(members.find((m) => m.id === t.toBotId)?.name || t.toBotId)}：${t.summary || ''}\n  结果：${String(t.result || '').slice(0, 1200)}`).join('\n')
        + (reviewList.length ? `\n【未正式交差、待你验收处理的工单（不可当作已完成汇报给用户！）】\n${reviewList.map((t) => `- [${t.id}] ${(members.find((m) => m.id === t.toBotId)?.name || t.toBotId)} 未调 crew_report_done，原因：${t.reviewNote || '未交差'}${t.result ? `\n  本轮产出：${String(t.result).slice(0, 800)}` : ''}`).join('\n')}` : '');
      await this._runLeadSummaryOrDirect(roomId, userText, leadBot, members, summaryText, openAfterLead.map((t) => t.id), st, attachments);
      return;
    }

    // Group without a DeepSeek lead: run explicit mentions or fan out to members in waves
    if (explicit.length) {
      for (const b of explicit) ticketApi().create({ fromBotId: 'user', toBotId: b.id, kind: 'task', instruction: userText, files: [] });
      await processOpenTickets();
    } else {
      for (let i = 0; i < members.length; i += concurrency) {
        if (st.stopRequested) break;
        await Promise.allSettled(members.slice(i, i + concurrency).map((b) => this._runOneBotInRoom(roomId, b, userText, members, { senderLabel: '你', mentions: [], attachments }, st)));
      }
    }
  }

  async _maybeTextFallbackDispatch(roomId, outText, fromBot, members, userText, ticketApi, onNew) {
    if (!outText) return;
    // Only treat as delegation if it contains explicit @ of a teammate and handoff-like verbs (avoid casual mentions)
    const mentioned = parseMentions(outText, members).filter((m) => m.id !== fromBot.id);
    if (!mentioned.length) return;
    if (!/(麻烦|请|帮忙|交给你|负责|你来|你来写|接下来|接力|处理一下)/.test(outText)) return;
    for (const m of mentioned) {
      if (ticketApi.findOpenByOwner(m.id).length > 0) continue;
      ticketApi.create({ fromBotId: fromBot.id, toBotId: m.id, kind: 'task', instruction: outText.slice(0, 800), files: [], summary: `来自 ${fromBot.name} 的 @ 交办` });
      onNew?.();
    }
  }

  async _runLeadSummaryOrDirect(roomId, userText, leadBot, members, initialSummaryText, _ticketIds, st, _attachments) {
    let summaryText = initialSummaryText;
    const conc = Math.max(1, Math.min(6, Number(this.store.getRoom(roomId)?.concurrency) || 3));
    for (let iter = 0; iter < 3 && !st.stopRequested; iter++) {
      await this._runOneBotInRoom(roomId, leadBot, userText, members, { senderLabel: '系统', mentions: [], isSummary: true, summaryText, tickets: [], silentEmpty: true }, st);
      const api = this._getTicketApi(this.store.getRoom(roomId));
      // Process any consult tickets raised during summary too
      for (const ct of api.list({ status: 'open', kind: 'consult' })) {
        const target = members.find((m) => m.id === ct.toBotId);
        if (target) {
          const ans = await this._runOneBotInRoom(roomId, target, ct.instruction, members, { consultQuestion: ct.instruction, consultTicketId: ct.id, senderLabel: leadBot.name, silentEmpty: true }, st);
          api.complete([ct.id], { summary: '已答复', result: ans || '' });
        } else api.cancel(ct.id, '对方不在群');
      }
      const openNow = api.listOpenNonConsult().filter((t) => t.fromBotId === leadBot.id);
      if (!openNow.length) return;
      await this._runTicketGroupProcessOnly(roomId, openNow, members, st, userText, conc);
      const refreshed = api.list().filter((t) => t.status === 'done' && t.kind !== 'consult' && (openNow.some((o) => o.id === t.id) || t.fromBotId === leadBot.id)).slice(-8);
      summaryText = refreshed.map((t) => `- [${t.id}] ${(members.find((m) => m.id === t.toBotId)?.name || t.toBotId)}：${t.summary || ''}\n  结果：${String(t.result || '').slice(0, 1200)}`).join('\n');
    }
    const apiEnd = this._getTicketApi(this.store.getRoom(roomId));
    for (const t of apiEnd.listOpenNonConsult().filter((x) => x.fromBotId === leadBot.id)) {
      apiEnd.markUnreported([t.id], { reason: '已达最大协调轮次，工单未完成正式交差，需人工或下一轮验收' });
    }
  }

  async _runTicketGroupProcessOnly(roomId, openTickets, members, st, userText, concurrency = 3) {
    for (let i = 0; i < openTickets.length; i += concurrency) {
      if (st.stopRequested) break;
      const batch = openTickets.slice(i, i + concurrency);
      await Promise.allSettled(batch.map(async (t) => {
        const target = members.find((m) => m.id === t.toBotId);
        if (!target) { this._getTicketApi(this.store.getRoom(roomId)).complete([t.id], { summary: '成员不存在', result: '' }); return; }
        await this._runOneBotInRoom(roomId, target, userText, members, { senderLabel: '调度组长', tickets: [t], silentEmpty: false }, st);
      }));
    }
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
      let rec = await this._ensureBotAgent(bot, roomId, projectDir);
      const agent = rec.handle.agent;
      const runtime = rec.runtime || { terminateRun: false, blockWrites: false, dispatchedTicketIds: [], handoffCount: 0, consultTargets: [] };
      runtime.terminateRun = false;
      runtime.dispatchedTicketIds = [];
      runtime.handoffCount = 0;
      runtime.consultTargets = [];
      runtime.currentTicketIds = Array.isArray(ctxInfo.tickets) ? ctxInfo.tickets.map((t) => t.id) : undefined;
      runtime.blockWrites = Boolean(ctxInfo.blockWrites);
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
        // Unified channel timeline: include all unseen non-tool room messages (user, bots, system/dispatch broadcasts), ordered by global seq
        const allChannel = (room.messages || []).filter((m) => m.kind !== 'tool' && m.kind !== 'approval' && m.kind !== 'error' && m.text);
        const cursorKey = `${bot.id}::${room.id}`;
        this._channelCursor = this._channelCursor || new Map();
        // Skip messages already delivered live via steer (dedup by seq so bot doesn't read the same message twice)
        const seenSeq = Math.max(this._channelCursor.get(cursorKey) || 0, (this._steeredSeqByBot?.get(cursorKey) || 0));
        this._channelCursor.set(cursorKey, Math.max(this._channelCursor.get(cursorKey) || 0, seenSeq));
        const allUnseen = allChannel.filter((m) => (m.seq || 0) > seenSeq);
          const unseenChannel = allUnseen.slice(-24);
        // Stage channel cursor commit only after successful delivery (do not lose messages on error)
        this._stagedChannelCursor = this._stagedChannelCursor || new Map();
        if (allUnseen.length) {
          const commitSeq = allUnseen.length <= 18 ? allUnseen[allUnseen.length - 1].seq : unseenChannel[unseenChannel.length - 1].seq;
          this._stagedChannelCursor.set(cursorKey, commitSeq);
        }
        const channelBlock = formatChannelEnvelope(unseenChannel.length ? unseenChannel : [{ senderType: 'user', text: cleanMsg, seq: 'now' }], bot, { roomTitle: room.title, blackboard: room.blackboard });
        fullText = (briefHeader ? briefHeader : '') + channelBlock + '\n\n' + buildGroupPrompt({
          bot,
          roomTitle: room.title,
          members,
          transcript: channelBlock ? [] : recent,
          message: (channelBlock.includes(cleanMsg) ? '' : cleanMsg),
          mentions: ctxInfo.mentions || [],
          projectDir,
          senderLabel: ctxInfo.senderLabel,
          ctxIsDeepSeekLead: Boolean(ctxInfo.isLead),
        }) + (ctxInfo.isLead ? '' : '\n\n【接话提醒】你是团队成员之一，刚才是上面提到的发言者在群里 @ 你、请你接话。请先接住 TA 刚才说的内容（同意就补充完善，有不同看法就友好商量着补充风险），不要无视队友自顾自说一套新话题；需要写共享文件时先读最新内容再改。');
      }

      if (room.type !== 'dm') {
        const ticketApi = this._getTicketApi(room);
        let extraPrompt = '\n\n' + toolStateBlock(ticketApi, bot, members, projectDir);
        if (Array.isArray(ctxInfo.tickets) && ctxInfo.tickets.length) {
          extraPrompt += '\n\n【你本轮负责的正式工单】\n' + ctxInfo.tickets.map((t) => `- 工单 ${t.id}：${t.instruction}${t.files?.length ? `（负责文件：${t.files.join('、')}，其他文件请谨慎改动）` : ''}`).join('\n');
          extraPrompt += '\n完成上述工单后必须调用 crew_report_done(summary, result) 工具正式交差！不要只回一句文字就停。专注完成你被指派的部分，不要替其他队友做他们工单里的事。';
        }
        if (ctxInfo.consultQuestion) {
          extraPrompt += `\n\n【队友向你咨询】${ctxInfo.consultQuestion}\n请直接简明回答这个问题（只读/讨论为主，不要修改被锁定的文件），回答会自动转交给提问者。`;
        }
        if (ctxInfo.consultAnswers) {
          extraPrompt += `\n\n【队友给你的咨询答复】\n${ctxInfo.consultAnswers}\n请结合答复继续完成你名下的工单。`;
        }
        if (ctxInfo.isSummary) {
          extraPrompt += '\n\n【成员交差汇总 - 请汇总验收】\n' + (ctxInfo.summaryText || '') + '\n请验收队友的交付成果（可用 read 查看关键文件）。注意：标为「未正式交差」的工单不等于已完成，你可以读取产出后判断是否需要再派单或如实向用户说明未完成部分。然后直接向用户输出最终汇总与交付结论（讲清做了什么、结果如何、还有哪些建议）。若发现某块确实需要返工，可再次调用 crew_handoff 派单；否则直接输出最终总结。';
        }
        if (ctxInfo.freeDiscuss) {
          extraPrompt += `\n\n【群聊自由讨论模式 · 第 ${ctxInfo.freeDiscussRound || 1} 轮】现在是纯讨论，不建工单、不修改文件！你正和队友们围坐在一起讨论老板抛出的话题。`
            + (ctxInfo.priorRoundText ? `\n刚才队友们刚说的话：\n${String(ctxInfo.priorRoundText).slice(0, 3500)}` : '')
            + '\n请像真人同事聊天一样回应：可以直接发表观点、补充别人、或对不同看法提出质疑（对事不对人），不要长篇大论（控制在 200~350 字内）。如果想让某位队友接着回答，请明确写 @队友名字；如果你觉得话题已经聊透、达成共识了，直接总结你的结论即可（不要强行 @ 别人）。';
        }
        fullText += extraPrompt;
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

      let inactiveRetried = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const curAgent = rec.handle?.agent || agent;
          curAgent.followup({
            id: randomId('u'),
            role: 'user',
            source: { kind: 'user' },
            content: [{ type: 'text', text: finalTextPrompt || promptWithFiles }, ...imageBlocks],
          });
          await curAgent.whenIdle();
        } catch (e) {
          const msgStr = String(e?.message || e || '');
          // Self-heal stale Cordis context after hot reload / provider reload: dispose dead handle, recreate session and retry once
          if (!inactiveRetried && /INACTIVE_EFFECT|inactive context/i.test(msgStr)) {
            inactiveRetried = true;
            try { await rec.handle?.dispose?.(); } catch { /* ignore */ }
            this.handles.delete(`${bot.id}::${roomId}`);
            this.deliveredCursor?.delete(`${bot.id}::${roomId}`);
            this._channelCursor?.delete(`${bot.id}::${roomId}`);
            const fresh = await this._ensureBotAgent(bot, roomId, projectDir);
            rec = fresh;
            runSid = String(fresh.handle.agent.id);
            this.activeRuns.set(runSid, runRec);
            continue;
          }
          throw e;
        }
        // If the failure arrived asynchronously through runRec.failedReason with INACTIVE_EFFECT, retry once on a fresh session
        if (runRec.failedReason && !inactiveRetried && /inactive context/i.test(runRec.failedReason)) {
          inactiveRetried = true;
          runRec.failedReason = '';
          runRec.lastText = '';
          try { await rec.handle?.dispose?.(); } catch { /* ignore */ }
          this.handles.delete(`${bot.id}::${roomId}`);
          this.deliveredCursor?.delete(`${bot.id}::${roomId}`);
          this._channelCursor?.delete(`${bot.id}::${roomId}`);
          rec = await this._ensureBotAgent(bot, roomId, projectDir);
          runSid = String(rec.handle.agent.id);
          this.activeRuns.set(runSid, runRec);
          continue;
        }
        break;
      }
      this.activeRuns.delete(runSid);

      if (this.activities?.get(roomId)) this.activities.get(roomId).delete(bot.id);
      if (st.stopRequested || st.stoppedBots?.has(bot.id) || !this.store.getRoom(roomId) || !this.store.getBot(bot.id)) {
        // Mark still-open tickets as awaiting_review on abort (never fake done)
        if (room.type !== 'dm' && Array.isArray(ctxInfo.tickets) && ctxInfo.tickets.length) {
          const ticketApi = this._getTicketApi(room);
          const ids = new Set(ctxInfo.tickets.map((t) => t.id));
          const stillOpen = ticketApi.list({ status: 'open' }).filter((t) => ids.has(t.id)).map((t) => t.id);
          if (stillOpen.length) ticketApi.markUnreported(stillOpen, { reason: '回合被中止，未完成正式交差' });
        }
        this.store.setDrafts(roomId, (this.store.getRoom(roomId)?.drafts || []).filter((d) => d.botId !== bot.id));
        return '';
      }

      const errReason = runRec.failedReason;
      const finalText = String(runRec.lastText || '').trim();
      const finalReasoning = String(runRec.reasoningBuf || '').trim();
      this.store.setDrafts(roomId, (this.store.getRoom(roomId)?.drafts || []).filter((d) => d.botId !== bot.id));

      if (errReason) {
        if (room.type !== 'dm' && Array.isArray(ctxInfo.tickets) && ctxInfo.tickets.length) {
          const ticketApi = this._getTicketApi(room);
          const ids = new Set(ctxInfo.tickets.map((t) => t.id));
          const stillOpen = ticketApi.list({ status: 'open' }).filter((t) => ids.has(t.id)).map((t) => t.id);
          if (stillOpen.length) ticketApi.markUnreported(stillOpen, { reason: `模型调用失败：${redactSecrets(errReason).slice(0, 120)}` });
        }
        this.store.addMessage(roomId, {
          kind: 'error',
          senderType: 'bot',
          botId: bot.id,
          senderName: bot.name,
          text: `调用失败（${bot.provider}/${bot.model}）：${redactSecrets(errReason).slice(0, 500)}\n请检查该渠道模型名或凭证，或点击「编辑」换个模型（换模型不会清空聊天记忆）。`,
        });
        return '';
      }

      if (room.type !== 'dm') {
        const ticketApi = this._getTicketApi(room);
        if (Array.isArray(ctxInfo.tickets) && ctxInfo.tickets.length) {
          const ids = new Set(ctxInfo.tickets.map((t) => t.id));
          const stillOpen = ticketApi.list({ status: 'open' }).filter((t) => ids.has(t.id));
          if (stillOpen.length) {
            // No fake done: mark awaiting_review with whatever text the member produced so lead can inspect & accept/reject explicitly
            ticketApi.markUnreported(stillOpen.map((t) => t.id), { reason: '成员本轮结束但未调用 crew_report_done 正式交差，需验收确认' });
            const reviewIds = stillOpen.map((t) => t.id);
            if (finalText) {
              // Store result text on ticket for review without marking done
              for (const t of ticketApi.list({ status: 'awaiting_review' })) {
                if (reviewIds.includes(t.id)) t.result = finalText;
              }
            }
          }
        }
        if (ctxInfo.consultTicketId && finalText) {
          ticketApi.complete([ctxInfo.consultTicketId], { summary: '咨询已回复', result: finalText });
        }
      }

      if (finalText) {
        const outTokens = runRec.usage?.outputTokens || Math.max(1, Math.round(finalText.length / 2.2));
        const elapsedMs = Math.max(200, Date.now() - (runRec.startedAt || Date.now()));
        const speedTps = Math.round((outTokens / (elapsedMs / 1000)) * 10) / 10;
        const usage = runRec.usage
          ? runRec.usage
          : { inputTokens: Math.max(1, Math.round(fullText.length / 2.2)), outputTokens: outTokens, totalTokens: outTokens, contextTokens: outTokens };
        this.lastBotRunMeta = { botId: bot.id, roomId, dispatchedTicketIds: [...runtime.dispatchedTicketIds], handoffCount: runtime.handoffCount, consultTargets: [...runtime.consultTargets] };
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
        this._commitDeliveredSeq(bot.id, roomId);
        return finalText;
      }

      this._commitDeliveredSeq(bot.id, roomId);

      if (room.type !== 'dm') {
        const ticketApi = this._getTicketApi(room);
        if (Array.isArray(ctxInfo.tickets) && ctxInfo.tickets.length) {
          const ids = new Set(ctxInfo.tickets.map((t) => t.id));
          const stillOpen = ticketApi.list({ status: 'open' }).filter((t) => ids.has(t.id));
          if (stillOpen.length) ticketApi.markUnreported(stillOpen.map((t) => t.id), { reason: '本轮未留下文字说明也未正式交差，需重新验收或重派' });
        }
      }
      if (!ctxInfo.silentEmpty) this.store.addMessage(roomId, {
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
    this._cancelOpenTickets(rid, null, '用户停止讨论');
    const st = this.turns.get(rid);
    if (st) {
      st.stopRequested = true;
      st.busy = false;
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
      this.store._notify('room-status');
      for (const [, entry] of [...this.pendingApprovals.entries()]) {
        if (entry.roomId === rid) entry.resolve('cancelled');
      }
    }
  }
}
