import fs from 'node:fs';
function requireFs() { return fs; }
import path from 'node:path';
import crypto from 'node:crypto';
import { BRAND_MAP, inferBrandFromRoute } from './brands.js';
import { DEFAULT_BOT_SPECS, OFFICIAL_PERSONAS, pickDefaultModel, isLegacyTemplatePersona } from './presets.js';

import os from 'node:os';

// Cross-platform defaults (override via plugin Config `dataDir`/`workRoot` or env BOT_CREW_DATA_DIR / BOT_CREW_WORK_ROOT).
export const DEFAULT_DATA_DIR = path.join(os.homedir(), '.dsh', 'bot-crew');
export const DEFAULT_WORK_ROOT = path.join(os.homedir(), 'dsh-workspaces', 'bot-crew');

export function resolveStoragePaths(opts = {}, env = process.env) {
  const dataDir = opts.dataDir || env.BOT_CREW_DATA_DIR || DEFAULT_DATA_DIR;
  const workRoot = opts.workRoot || env.BOT_CREW_WORK_ROOT || DEFAULT_WORK_ROOT;
  return { dataDir: path.resolve(dataDir), workRoot: path.resolve(workRoot) };
}

const MAX_MESSAGES_PER_ROOM = 600;
const MAX_TEXT_CHARS = 24 * 1024;

export function cleanText(value, max = MAX_TEXT_CHARS) {
  return String(value ?? '').replace(/\r\n/g, '\n').slice(0, max);
}

export function redactSecrets(text) {
  return String(text ?? '')
    .replace(/\bsk-[A-Za-z0-9_-]{12,}\b/g, 'sk-***')
    .replace(/((?:api[_-]?key|token|password|authorization|secret)\s*["']?\s*[:=]\s*["']?)([^\s,"'}]{6,})/gi, '$1***')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]{12,}/gi, '$1***');
}

export class CrewStore {
  constructor(opts = {}) {
    const paths = resolveStoragePaths(opts);
    this.dataDir = paths.dataDir;
    this.workRoot = paths.workRoot;
    this.file = path.join(this.dataDir, 'state.json');
    this.state = { version: 1, bots: [], rooms: {}, seeded: false };
    this.listeners = new Set();
    this._saveTimer = null;
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.bots)) {
          this.state = {
            version: 1,
            bots: parsed.bots.map((b) => ({
              ...b,
              preset: b.preset === 'cordis' ? 'cordis' : 'ptc',
            })),
            rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
            seeded: Boolean(parsed.seeded),
          };
          // Cancel any stale pending approval cards left from a previous process — pendingApprovals is memory-only.
          let staleFixed = false;
          for (const r of Object.values(this.state.rooms)) {
            if (!Array.isArray(r.messages)) continue;
            for (const m of r.messages) {
              if (m && m.kind === 'approval' && m.status === 'pending') { m.status = 'cancelled'; staleFixed = true; }
            }
            // Purge only legacy synthetic 'dispatch' cards; keep ticket-backed natural @ dispatch bubbles
            if (r.messages.some((m) => m.kind === 'dispatch')) {
              r.messages = r.messages.filter((m) => m.kind !== 'dispatch' || (m.ticketId && Array.isArray(m.toBotIds) && m.toBotIds.length));
              staleFixed = true;
            }
            if (Array.isArray(r.drafts) && r.drafts.length) { r.drafts = []; staleFixed = true; }
            for (const m of r.messages) { if (m.queued) { delete m.queued; staleFixed = true; } }
          }
          // Migrate legacy states that predate the preset field
          if (staleFixed || parsed.bots.some((b) => b.preset !== 'cordis' && b.preset !== 'ptc')) {
            this.save(true);
          }
          return;
        }
      }
    } catch {
      // Corrupted state file -> keep backup and start clean
      try { fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}.bak`); } catch { /* ignore */ }
    }
  }

  save(immediate = false) {
    if (immediate) {
      if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
      this._writeSync();
      return;
    }
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._writeSync();
    }, 120);
    if (typeof this._saveTimer.unref === 'function') this._saveTimer.unref();
  }

  _writeSync() {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch {
      // Persistence best-effort; never crash Host
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify(reason = 'change', extra) {
    for (const fn of this.listeners) {
      try { fn(reason, extra); } catch { /* listener errors never break store */ }
    }
  }

  flush() {
    this.save(true);
  }

  // ---------- Bots ----------

  listBots() {
    return this.state.bots.map((b) => ({ ...b }));
  }

  getBot(id) {
    const b = this.state.bots.find((x) => x.id === String(id));
    return b ? { ...b } : null;
  }

  _getBotRaw(id) {
    return this.state.bots.find((x) => x.id === String(id)) || null;
  }

  migrateLegacyPersonas() {
    const changed = [];
    for (const b of this.state.bots) {
      const brand = b.brand;
      if (!brand || !OFFICIAL_PERSONAS[brand]) continue;
      // If never customized (or matches old legacy template text) and not already marked applied, upgrade to official persona
      const isDefaultTemplate = isLegacyTemplatePersona(b.persona);
      if (!b.officialPersonaApplied && (isDefaultTemplate || !b.persona || b.persona === OFFICIAL_PERSONAS[brand] || String(b.persona).startsWith('你是 '))) {
        // Guard: only auto-upgrade legacy known strings or unmodified seed bots (officialPersonaApplied explicitly false)
        if (isDefaultTemplate || b.officialPersonaApplied === false) {
          b.persona = OFFICIAL_PERSONAS[brand];
          b.officialPersonaApplied = true;
          changed.push(b.id);
        }
      } else if (!b.officialPersonaApplied && isDefaultTemplate) {
        b.persona = OFFICIAL_PERSONAS[brand];
        b.officialPersonaApplied = true;
        changed.push(b.id);
      }
    }
    if (changed.length) this.save(true);
    return changed;
  }

  seedDefaultBots(catalog = [], fallbackModel) {
    if (!this.state.seeded) {
      for (const spec of DEFAULT_BOT_SPECS) {
        const def = BRAND_MAP[spec.brand];
        const route = pickDefaultModel(spec.brand, Array.isArray(catalog) && catalog.length ? catalog : [], fallbackModel);
        this.state.bots.push({
          id: `bot-${spec.brand}`,
          brand: spec.brand,
          name: spec.name,
          persona: spec.persona,
          provider: route.provider,
          model: route.model,
          preset: spec.preset || 'ptc',
          officialPersonaApplied: true,
          color: def?.color || '#4D6BFE',
          sessionId: null,
          createdAt: Date.now(),
        });
      }
      this.state.seeded = true;
      this.save(true);
      this._notify('seed');
    }
    return this.listBots();
  }

  createBot(input = {}) {
    const name = cleanText(input.name || '新 Bot', 32).trim() || '新 Bot';
    const provider = cleanText(input.provider || '', 80);
    const model = cleanText(input.model || '', 120);
    const preset = input.preset === 'cordis' ? 'cordis' : 'ptc';
    const brand = input.brand && BRAND_MAP[input.brand]
      ? input.brand
      : (inferBrandFromRoute(provider, model) || 'custom');
    const def = brand !== 'custom' ? BRAND_MAP[brand] : null;
    const bot = {
      id: `bot-${crypto.randomUUID().slice(0, 12)}`,
      brand,
      name,
      persona: cleanText(input.persona || `你是 ${name}，一位乐于合作、能力扎实的 AI 助手。`, 8000),
      ...(input.tag ? { tag: cleanText(input.tag, 12) } : {}),
      provider,
      model,
      preset,
      officialPersonaApplied: true,
      color: cleanText(input.color || def?.color || '#4D6BFE', 20),
      sessionId: null,
      createdAt: Date.now(),
    };
    this.state.bots.push(bot);
    this.save(true);
    this._notify('bot');
    return { ...bot };
  }

  updateBot(id, patch = {}) {
    const bot = this._getBotRaw(id);
    if (!bot) return null;
    if (patch.name !== undefined) {
      bot.name = cleanText(patch.name, 32).trim() || bot.name;
      const dm = this.state.rooms[`dm:${bot.id}`];
      if (dm) dm.title = bot.name;
    }
    if (patch.persona !== undefined) {
      bot.persona = cleanText(patch.persona, 8000);
      // If user manually edits persona, treat as custom (do not overwrite on future migrations) unless reset explicitly
      if (patch.officialPersonaApplied === undefined) bot.officialPersonaApplied = false;
    }
    if (patch.officialPersonaApplied !== undefined) bot.officialPersonaApplied = Boolean(patch.officialPersonaApplied);
    if (patch.provider !== undefined) bot.provider = cleanText(patch.provider, 80);
    if (patch.model !== undefined) bot.model = cleanText(patch.model, 120);
    if (patch.preset !== undefined) bot.preset = patch.preset === 'cordis' ? 'cordis' : 'ptc';
    if (patch.color !== undefined) bot.color = cleanText(patch.color, 20);
    if (patch.tag !== undefined) bot.tag = cleanText(patch.tag, 12);
    if (patch.brand !== undefined) {
      bot.brand = (patch.brand === 'custom' || BRAND_MAP[patch.brand]) ? patch.brand : bot.brand;
    }
    this.save(true);
    this._notify('bot');
    return { ...bot };
  }

  setBotSession(id, sessionId) {
    const bot = this._getBotRaw(id);
    if (!bot) return;
    bot.sessionId = sessionId ? String(sessionId) : null;
    this.save(true);
  }

  removeBot(id) {
    const bid = String(id);
    this.state.bots = this.state.bots.filter((b) => b.id !== bid);
    delete this.state.rooms[`dm:${bid}`];
    for (const r of Object.values(this.state.rooms)) {
      if (Array.isArray(r.botIds)) r.botIds = r.botIds.filter((x) => x !== bid);
    }
    this.save(true);
    this._notify('bot');
  }

  // ---------- Rooms & Groups ----------

  resolveProjectDir(inputDir, roomId = '') {
    const root = path.resolve(this.workRoot);
    if (inputDir === undefined || inputDir === null || String(inputDir).trim() === '') {
      const safeId = String(roomId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
      return path.join(root, safeId);
    }
    const raw = String(inputDir).trim();
    if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith('\\\\')) {
      // Absolute path: user explicitly chose a project folder (must be non-C system path check only for relative escapes)
      return path.resolve(raw);
    }
    const candidate = path.resolve(root, raw);
    if (candidate !== root && candidate.startsWith(root + path.sep)) return candidate;
    const safeId = String(roomId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(root, safeId);
  }

  createGroup(input = {}) {
    const id = `grp-${crypto.randomUUID().slice(0, 12)}`;
    const name = cleanText(input.name || '新建群聊', 40).trim() || '新建群聊';
    const botIds = Array.isArray(input.botIds)
      ? [...new Set(input.botIds.map(String).filter((bid) => this._getBotRaw(bid)))]
      : [];
    const projectDir = this.resolveProjectDir(input.projectDir, id);
    const room = {
      id,
      type: 'group',
      title: name,
      botIds,
      projectDir,
      freeDiscuss: Boolean(input.freeDiscuss),
      maxRounds: Math.max(2, Math.min(20, Number(input.maxRounds) || 6)),
      concurrency: Math.max(1, Math.min(6, Number(input.concurrency) || 3)),
      orchestratorId: input.orchestratorId ? String(input.orchestratorId) : '',
      orchestratorEnabled: input.orchestratorEnabled !== false,
      finalSummaryEnabled: input.finalSummaryEnabled !== false,
      projectBrief: cleanText(input.projectBrief || '', 4000),
      notes: '',
      tasks: [],
      files: [],
      messages: [],
      drafts: [],
      updatedAt: Date.now(),
      createdAt: Date.now(),
    };
    this.state.rooms[id] = room;
    this.save(true);
    this._notify('rooms');
    return this.getRoom(id);
  }

  updateGroup(id, patch = {}) {
    const r = this.state.rooms[String(id)];
    if (!r || r.type !== 'group') return null;
    if (patch.avatarVersion !== undefined) r.avatarVersion = Number(patch.avatarVersion) || 0;
    if (patch.avatar !== undefined) r.avatar = cleanText(patch.avatar, 100);
    if (patch.name !== undefined || patch.title !== undefined) r.title = cleanText(patch.name ?? patch.title, 40).trim() || r.title;
    if (Array.isArray(patch.botIds)) {
      r.botIds = [...new Set(patch.botIds.map(String).filter((bid) => this._getBotRaw(bid)))];
    }
    if (patch.projectDir !== undefined) {
      r.projectDir = this.resolveProjectDir(patch.projectDir, r.id);
      // Bump epoch so future turns bind to new cwd
      r.cwdEpoch = (r.cwdEpoch || 0) + 1;
    }
    if (patch.freeDiscuss !== undefined) r.freeDiscuss = Boolean(patch.freeDiscuss);
    if (patch.blackboard !== undefined) r.blackboard = String(patch.blackboard || '').slice(0, 3000);
    if (patch.maxRounds !== undefined) r.maxRounds = Math.max(2, Math.min(20, Number(patch.maxRounds) || 6));
    if (patch.concurrency !== undefined) r.concurrency = Math.max(1, Math.min(6, Number(patch.concurrency) || 3));
    if (patch.orchestratorId !== undefined) r.orchestratorId = String(patch.orchestratorId || '');
    if (patch.orchestratorEnabled !== undefined) r.orchestratorEnabled = Boolean(patch.orchestratorEnabled);
    if (patch.finalSummaryEnabled !== undefined) r.finalSummaryEnabled = Boolean(patch.finalSummaryEnabled);
    if (patch.projectBrief !== undefined) r.projectBrief = cleanText(patch.projectBrief, 4000);
    if (patch.notes !== undefined) r.notes = cleanText(patch.notes, 6000);
    this.save(true);
    this._notify('rooms');
    return this.getRoom(r.id);
  }

  removeGroup(id) {
    delete this.state.rooms[String(id)];
    this.save(true);
    this._notify('rooms');
  }

  openDirectRoom(botId) {
    const bot = this._getBotRaw(botId);
    if (!bot) throw new Error(`Bot 不存在: ${botId}`);
    const rid = `dm:${bot.id}`;
    let r = this.state.rooms[rid];
    if (!r) {
      r = {
        id: rid,
        type: 'dm',
        title: bot.name,
        botIds: [bot.id],
        projectDir: this.resolveProjectDir('', rid),
        concurrency: 1,
        freeDiscuss: false,
        maxRounds: 2,
        messages: [],
        drafts: [],
        updatedAt: Date.now(),
        createdAt: Date.now(),
      };
      this.state.rooms[rid] = r;
      this.save(true);
      this._notify('rooms');
    }
    return this.getRoom(rid);
  }

  listGroups() {
    return Object.values(this.state.rooms)
      .filter((r) => r.type === 'group')
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .map((r) => this.getRoom(r.id));
  }

  listRooms() {
    return Object.values(this.state.rooms).map((r) => this.getRoom(r.id));
  }

  getRoom(id) {
    const r = this.state.rooms[String(id)];
    if (!r) return null;
    return JSON.parse(JSON.stringify(r));
  }

  addTask(roomId, { title, assigneeBotId = '', detail = '' }) {
    const r = this.state.rooms[String(roomId)];
    if (!r) return null;
    if (!Array.isArray(r.tasks)) r.tasks = [];
    const t = { id: `task-${crypto.randomUUID().slice(0, 8)}`, title: cleanText(title || '', 120), detail: cleanText(detail || '', 1000), assigneeBotId, status: 'todo', createdAt: Date.now() };
    r.tasks.push(t);
    this.save();
    this._notify('workbench', { roomId: r.id });
    return t;
  }

  updateTask(roomId, taskId, patch = {}) {
    const r = this.state.rooms[String(roomId)];
    if (!r || !Array.isArray(r.tasks)) return null;
    const t = r.tasks.find((x) => x.id === taskId);
    if (!t) return null;
    if (patch.status && ['todo', 'doing', 'done', 'cancelled'].includes(patch.status)) t.status = patch.status;
    if (patch.title !== undefined) t.title = cleanText(patch.title, 120);
    // Keep ticket-driven file locks in sync when user manually drags a linked kanban card
    if (t.ticketId && Array.isArray(r.tickets) && patch.status) {
      const tk = r.tickets.find((x) => x.id === t.ticketId);
      if (tk) {
        if (patch.status === 'done' && tk.status === 'open') { tk.status = 'done'; tk.doneAt = Date.now(); }
        else if ((patch.status === 'todo' || patch.status === 'doing') && tk.status === 'done') { tk.status = 'open'; tk.doneAt = null; }
      }
    }
    this.save();
    this._notify('workbench', { roomId: r.id });
    return t;
  }

  recordFileSnapshot(roomId, filePath, beforeContent, toolName = '') {
    const r = this.state.rooms[String(roomId)];
    if (!r || typeof beforeContent !== 'string') return;
    if (!Array.isArray(r.files)) r.files = [];
    const f = r.files.find((x) => x.path.toLowerCase() === String(filePath).toLowerCase());
    if (f && f.beforeContent === undefined) {
      f.beforeContent = String(beforeContent).slice(0, 200 * 1024);
      f.beforeTool = toolName;
    }
  }

  recordFile(roomId, filePath, toolName = '', botId = '') {
    if (!filePath || typeof filePath !== 'string') return;
    const r = this.state.rooms[String(roomId)];
    if (!r) return;
    if (!Array.isArray(r.files)) r.files = [];
    let normalized = filePath.trim();
    if (!/^[a-zA-Z]:[\\/]/.test(normalized) && !normalized.startsWith('/')) {
      if (normalized.startsWith('..')) return;
      normalized = path.resolve(r.projectDir || this.workRoot, normalized);
    }
    normalized = path.resolve(normalized);
    if (normalized.includes('node_modules')) return;
    const existing = r.files.find((f) => f.path.toLowerCase() === normalized.toLowerCase());
    if (existing) {
      existing.count = (existing.count || 1) + 1;
      existing.updatedAt = Date.now();
      if (botId) existing.lastBotId = botId;
    } else {
      r.files.unshift({ path: normalized, count: 1, toolName, firstBotId: botId, lastBotId: botId, updatedAt: Date.now() });
      if (r.files.length > 80) r.files.length = 80;
    }
    this.save();
    this._notify('workbench', { roomId: r.id });
  }

  exportMarkdown(roomId, outDir) {
    const r = this.state.rooms[String(roomId)];
    if (!r) throw new Error('群聊不存在');
    const lines = [
      `# ${r.title}`,
      '',
      `> 导出时间：${new Date().toLocaleString()}`,
      r.projectBrief ? `\n## 项目简报\n${r.projectBrief}\n` : '',
      r.notes ? `\n## 前情提要备忘录\n${r.notes}\n` : '',
      Array.isArray(r.tasks) && r.tasks.length ? `\n## 任务看板\n${r.tasks.map((t) => `- [${t.status === 'done' ? 'x' : ' '}] ${t.title}（${t.status}）`).join('\n')}\n` : '',
      '## 对话记录\n',
    ];
    for (const m of (r.messages || [])) {
      if (m.kind === 'user') lines.push(`### 👤 ${m.senderName || '用户'}\n${m.text}\n`);
      else if (m.kind === 'bot') lines.push(`### 🤖 ${m.senderName || 'Bot'}（${m.actualModel || m.model || ''}）\n${m.text}\n`);
      else if (m.kind === 'dispatch') lines.push(`> 🧠 总调度：${m.text}\n`);
      else if (m.kind === 'system') lines.push(`*${m.text}*\n`);
    }
    const fs = requireFs();
    fs.mkdirSync(outDir, { recursive: true });
    const safeName = String(r.title || 'chat').replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    const file = path.join(outDir, `${safeName}-纪要.md`);
    fs.writeFileSync(file, lines.join('\n'), 'utf8');
    return file;
  }

  // Match tool result back to its tool message (supports tool-${callId}, ptc-${subId}, or exact id) and mark success/error.
  updateToolStatus(roomId, callId, toolName = '', isError = false) {
    const r = this.state.rooms[String(roomId)];
    if (!r || !Array.isArray(r.messages)) return false;
    const cid = String(callId || '');
    let target = null;
    for (let i = r.messages.length - 1; i >= 0; i--) {
      const m = r.messages[i];
      if (m.kind !== 'tool' || m.toolStatus) continue;
      const mid = String(m.id || '');
      if ((cid && (mid === cid || mid === `tool-${cid}` || mid === `ptc-${cid}` || mid.endsWith(cid))) || (toolName && m.toolName === toolName)) {
        target = m;
        if (cid && (mid === cid || mid === `tool-${cid}` || mid === `ptc-${cid}`)) break;
      }
    }
    if (!target) return false;
    target.toolStatus = isError ? 'error' : 'success';
    this.dirtyUpdatedMsgIds = this.dirtyUpdatedMsgIds || new Set();
    this.dirtyUpdatedMsgIds.add(target.id);
    this.save();
    this._notify('message', { roomId: r.id, updatedId: target.id });
    return true;
  }

  addMessage(roomId, msg = {}) {
    const r = this.state.rooms[String(roomId)];
    if (!r) return null;
    const item = {
      id: msg.id ? String(msg.id) : `m-${crypto.randomUUID().slice(0, 12)}`,
      kind: msg.kind || (msg.senderType === 'user' ? 'user' : msg.senderType === 'system' ? 'system' : msg.senderType === 'dispatch' ? 'dispatch' : 'bot'),
      senderType: msg.senderType || 'bot',
      botId: msg.botId ? String(msg.botId) : undefined,
      senderName: cleanText(msg.senderName || '', 40),
      text: cleanText(msg.text ?? '', MAX_TEXT_CHARS),
      reasoning: msg.reasoning ? cleanText(msg.reasoning, 32 * 1024) : undefined,
      model: msg.model ? cleanText(msg.model, 140) : undefined,
      actualModel: msg.actualModel ? cleanText(msg.actualModel, 140) : undefined,
      status: msg.status,
      attachmentNames: Array.isArray(msg.attachmentNames) ? msg.attachmentNames.map((n) => cleanText(String(n), 120)).slice(0, 8) : undefined,
      toolName: msg.toolName ? cleanText(msg.toolName, 80) : undefined,
      toolStatus: msg.toolStatus || undefined,
      approvalId: msg.approvalId ? String(msg.approvalId) : undefined,
      durationMs: typeof msg.durationMs === 'number' ? msg.durationMs : undefined,
      usage: msg.usage && typeof msg.usage === 'object' ? {
        inputTokens: Number(msg.usage.inputTokens) || 0,
        outputTokens: Number(msg.usage.outputTokens) || 0,
        totalTokens: Number(msg.usage.totalTokens) || (Number(msg.usage.inputTokens) || 0) + (Number(msg.usage.outputTokens) || 0),
        contextTokens: Number(msg.usage.contextTokens) || (Number(msg.usage.inputTokens) || 0) + (Number(msg.usage.outputTokens) || 0),
      } : undefined,
      speedTps: typeof msg.speedTps === 'number' && Number.isFinite(msg.speedTps) ? Math.round(msg.speedTps * 10) / 10 : undefined,
      ts: Date.now(),
      seq: (Number(r.nextMsgSeq) || (r.messages?.reduce((m, x) => Math.max(m, Number(x.seq) || 0), 0) || 0)) + 1,
    };
    r.nextMsgSeq = item.seq;
    Object.keys(item).forEach((k) => item[k] === undefined && delete item[k]);
    if (msg.queued !== undefined) item.queued = Boolean(msg.queued);
    if (Array.isArray(msg.toBotIds)) item.toBotIds = msg.toBotIds.map(String);
    if (msg.ticketId) item.ticketId = String(msg.ticketId);
    if (msg.roomBroadcast !== undefined) item.roomBroadcast = Boolean(msg.roomBroadcast);
    if (msg.steerable !== undefined) item.steerable = Boolean(msg.steerable);
    r.messages.push(item);
    if (r.messages.length > MAX_MESSAGES_PER_ROOM) {
      // Prefer evicting non-pending old messages so pending approval cards are never silently dropped
      const removeCount = r.messages.length - MAX_MESSAGES_PER_ROOM;
      const droppable = r.messages.filter((m) => !(m.kind === 'approval' && m.status === 'pending'));
      const dropIds = new Set(droppable.slice(0, removeCount).map((m) => m.id));
      r.messages = r.messages.filter((m) => !dropIds.has(m.id));
      if (r.messages.length > MAX_MESSAGES_PER_ROOM) r.messages = r.messages.slice(r.messages.length - MAX_MESSAGES_PER_ROOM);
    }
    r.updatedAt = Date.now();
    // Debounced write avoids blocking Host event loop on rapid multi-bot tool messages;
    // persistence is flushed on dispose or explicit structural mutations.
    this.save();
    this._notify('message', { roomId: r.id, message: item });
    return item;
  }

  updateMessage(roomId, messageId, patch = {}) {
    const r = this.state.rooms[String(roomId)];
    if (!r) return null;
    const m = r.messages.find((x) => x.id === messageId);
    if (!m) return null;
    Object.assign(m, patch);
    this.dirtyUpdatedMsgIds = this.dirtyUpdatedMsgIds || new Set();
    this.dirtyUpdatedMsgIds.add(m.id);
    this.save(); // debounce (not sync write) on message status updates
    this._notify('message', { roomId: r.id, updatedId: m.id });
    return m;
  }

  setDrafts(roomId, drafts) {
    const r = this.state.rooms[String(roomId)];
    if (!r) return;
    r.drafts = (drafts || []).map((d) => ({
      botId: String(d.botId || ''),
      text: String(d.text || '').slice(0, 16 * 1024),
      reasoning: String(d.reasoning || '').slice(0, 32 * 1024),
      thinking: Boolean(d.thinking),
    }));
    r.draftVersion = (r.draftVersion || 0) + 1;
    this.dirtyDraftRooms = this.dirtyDraftRooms || new Set();
    this.dirtyDraftRooms.add(r.id);
    this._notify('draft', { roomId: r.id, drafts: r.drafts, draftVersion: r.draftVersion });
  }

  getDrafts(roomId) {
    const r = this.state.rooms[String(roomId)];
    return r ? (r.drafts || []).map((d) => ({ ...d })) : [];
  }

  // Incremental sync: given client's last known message id & count, return only appended/updated messages.
  getDeltaSince(roomId, cursor = {}) {
    const r = this.state.rooms[String(roomId)];
    if (!r) return null;
    const lastId = cursor.lastId;
    let idx = -1;
    if (lastId) idx = r.messages.findIndex((m) => m.id === lastId);
    // If client is out of sync or truncation happened, fall back to full sync flag (still capped to last 120 for UI)
    if (lastId && idx < 0) {
      const last120 = r.messages.slice(-120);
      return { roomId: r.id, fullSync: true, appended: last120, updated: [], updatedAt: r.updatedAt, draftVersion: r.draftVersion || 0 };
    }
    const appended = r.messages.slice(idx + 1);
    const updIds = (cursor.updatedIds || this.dirtyUpdatedMsgIds || new Set());
    return {
      roomId: r.id,
      fullSync: false,
      appended,
      updated: Array.from(updIds).map((id) => r.messages.find((m) => m.id === id)).filter(Boolean),
      updatedAt: r.updatedAt,
    };
  }

  listRoomMeta() {
    return Object.values(this.state.rooms).map((r) => ({
      id: r.id, type: r.type, title: r.title, botIds: r.botIds, projectDir: r.projectDir, avatar: r.avatar || '', avatarVersion: r.avatarVersion || 0,
      freeDiscuss: r.freeDiscuss, maxRounds: r.maxRounds, concurrency: r.concurrency || 3,
      updatedAt: r.updatedAt, lastMsgId: r.messages?.[r.messages.length - 1]?.id || null, msgCount: (r.messages || []).length,
      orchestratorId: r.orchestratorId || '', orchestratorEnabled: Boolean(r.orchestratorEnabled),
      finalSummaryEnabled: r.finalSummaryEnabled !== false, projectBrief: r.projectBrief || '',
    }));
  }
}
