import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Extract explicit boss preference/memory instructions (e.g. "记住：以后简洁点", "我讨厌啰嗦") into a durable note
export function extractPreferenceMemory(text) {
  const t = String(text || '').trim();
  if (!t || t.length > 600) return null;
  // Default scope is room-isolated; only cross-room keywords (永远/跨群/所有群/全局) promote to profile
  const globalIntent = /(永远|跨群|所有群|全局|以后不管|无论哪个群|一直都要)/.test(t);
  const m = /^(?:请|帮我|麻烦)?(?:永远|永久)?(?:记住|记一下|别忘了)\s*[：:，,]?\s*(.+)$/u.exec(t);
  if (m && m[1].trim().length >= 2) return { content: m[1].trim(), topic: globalIntent ? '老板通用偏好' : '老板叮嘱', scope: globalIntent ? 'profile' : 'room' };
  if (/^(我(?:很)?(?:讨厌|喜欢|不喜欢|偏好|习惯)|以后(?:都|请)?(?:不要|别|要|用|回复))/.test(t) && t.length <= 120) {
    return { content: t, topic: '老板偏好', scope: 'profile' };
  }
  return null;
}

// Per-bot two-tier memory store:
// - 'profile': shared across ALL rooms for this bot (boss preferences, personal habits, teammate impressions)
// - 'room:<roomId>': isolated to one room (project architecture, local conventions, secrets specific to a project)
export class BotMemoryStore {
  constructor(filePath) {
    this.filePath = filePath;
    this.entries = [];
    this._load();
  }

  _load() {
    try {
      if (this.filePath && fs.existsSync(this.filePath)) {
        const data = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        this.entries = Array.isArray(data.entries) ? data.entries : [];
      }
    } catch { this.entries = []; }
  }

  _save() {
    try {
      if (!this.filePath) return;
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify({ version: 1, entries: this.entries.slice(-3000) }, null, 2), 'utf8');
    } catch { /* best effort */ }
  }

  remember(botId, scope, content, topic = '') {
    const key = String(scope || '').trim() === 'profile' ? 'profile' : String(scope || '');
    if (!key.startsWith('profile') && !key.startsWith('room:')) return { ok: false, error: '记忆范围必须是 profile 或 room:<群ID>' };
    const text = String(content || '').trim();
    if (!text) return { ok: false, error: '记忆内容不能为空' };
    // Deduplicate exact content in same bot+scope: update timestamp instead of duplicating
    const dup = this.entries.find((e) => e.botId === botId && e.scope === key && e.content === text.slice(0, 800));
    if (dup) { dup.ts = Date.now(); this._save(); return { ok: true, id: dup.id, updated: true }; }
    // Keep profile memory lean (max 60 per bot) and per-room memory bounded (max 80 per bot+room)
    const sameScope = this.entries.filter((e) => e.botId === botId && e.scope === key);
    const cap = key === 'profile' ? 60 : 80;
    if (sameScope.length >= cap) {
      const oldest = [...sameScope].sort((a, b) => a.ts - b.ts)[0];
      if (oldest) this.entries = this.entries.filter((e) => e.id !== oldest.id);
    }
    const item = { id: `mem-${crypto.randomUUID().slice(0, 8)}`, botId: String(botId), scope: key, topic: String(topic || '').slice(0, 60), content: text.slice(0, 800), ts: Date.now() };
    this.entries.push(item);
    this._save();
    return { ok: true, id: item.id };
  }

  forget(botId, memId) {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => !(e.botId === botId && e.id === String(memId || '')));
    if (this.entries.length !== before) { this._save(); return { ok: true, removed: before - this.entries.length }; }
    return { ok: false, error: '未找到该记忆 id' };
  }

  // Newest first so budget allocation never drops the freshest facts in favor of stale ones
  listFor(botId, roomId, { newestFirst = false } = {}) {
    const roomScope = roomId ? `room:${roomId}` : null;
    const list = this.entries
      .filter((e) => e.botId === botId && (e.scope === 'profile' || (roomScope && e.scope === roomScope)));
    return list.sort((a, b) => newestFirst ? b.ts - a.ts : a.ts - b.ts);
  }

  promptBlock(botId, roomId, maxChars = 1800) {
    const list = this.listFor(botId, roomId, { newestFirst: true });
    if (!list.length) return '';
    const lines = [];
    let budget = maxChars;
    for (const m of list) {
      const line = `- [${m.scope === 'profile' ? '跨群通用记忆' : '本群专属记忆'}${m.topic ? '·' + m.topic : ''}] ${m.content} (id:${m.id})`;
      // Sanitize angle brackets/newlines from persisted text so stored content cannot spoof system prompt tags
      const safeLine = line.replace(/<\/?[a-zA-Z][^>]*>/g, '').replace(/[\r\n]+/g, ' ');
      if (budget - safeLine.length < 0) continue; // skip oversized item but allow smaller newer/fitting items
      lines.push(safeLine);
      budget -= safeLine.length;
    }
    return lines.length ? `【你的个人长期记忆（跨会话保留，随取随用）】\n${lines.join('\n')}` : '';
  }
}

export function extractSearchText(result) {
  if (!result) return '（无搜索结果）';
  const items = Array.isArray(result.items) ? result.items : (Array.isArray(result.sources) ? result.sources : (Array.isArray(result.results) ? result.results : null));
  if (items && items.length) {
    return items.slice(0, 8).map((it, i) => {
      const title = it.title || it.name || `结果 ${i + 1}`;
      const url = it.url || it.link || '';
      const snip = it.snippet || it.summary || it.description || it.text || '';
      return `${i + 1}. ${title}\n   ${url}\n   ${String(snip).slice(0, 500)}`;
    }).join('\n\n');
  }
  return JSON.stringify(result).slice(0, 4000);
}

function walkFiles(rootDir, depth = 0, out = [], max = 600) {
  if (depth > 6 || out.length >= max) return out;
  let entries = [];
  try { entries = fs.readdirSync(rootDir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (out.length >= max) break;
    if (e.name.startsWith('.') || e.name === 'node_modules' || e.name === '__pycache__' || e.name === 'dist' || e.name === 'build') continue;
    const full = path.join(rootDir, e.name);
    if (e.isDirectory()) walkFiles(full, depth + 1, out, max);
    else out.push(full);
  }
  return out;
}

function globToRegex(pattern) {
  const clean = String(pattern || '*').replace(/\\/g, '/');
  let re = '';
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (c === '*') {
      if (clean[i + 1] === '*') { re += '.*'; i++; if (clean[i + 1] === '/') i++; }
      else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('(^|/)' + re + '$', 'i');
}

export function buildUtilityToolDefs({ ctx, bot, roomId, projectDir, memoryStore }) {
  const str = (description, required = false) => ({ type: 'string', description, ...(required ? { required: true } : {}) });
  const num = (description) => ({ type: 'number', description });

  const searchWeb = {
    name: 'bot_search_web',
    description: '在群聊工作环境中搜索互联网最新资料、文档、报错解法或资讯（走宿主当前配置的免费搜索渠道，不消耗 DeepSeek 官方钱包余额）。返回标题、链接和摘要。',
    parameters: { query: str('搜索关键词或问题', true), maxResults: num('返回条数（默认 5，最多 8）') },
    async execute(args = {}) {
      const q = String(args.query || '').trim();
      if (!q) return { ok: false, error: 'query 不能为空' };
      const web = ctx.get?.('web');
      if (!web?.search) return { ok: false, error: '宿主未提供搜索服务' };
      try {
        const r = await web.search({ query: q, maxResults: Math.min(8, Math.max(1, Number(args.maxResults) || 5)) });
        return { ok: true, resultsText: extractSearchText(r) };
      } catch (e) { return { ok: false, error: '搜索失败：' + (e?.message || String(e)) }; }
    },
  };

  const fetchUrl = {
    name: 'bot_fetch_url',
    description: '抓取并读取指定网页 URL 的正文内容（用于阅读文档、文章全文）。',
    parameters: { url: str('完整的 http/https 网页地址', true) },
    async execute(args = {}) {
      const url = String(args.url || '').trim();
      if (!/^https?:\/\//i.test(url)) return { ok: false, error: '请提供合法的 http/https URL' };
      const web = ctx.get?.('web');
      if (!web?.fetch) return { ok: false, error: '宿主未提供网页抓取服务' };
      try {
        const r = await web.fetch({ url });
        const text = r?.content || r?.text || r?.markdown || JSON.stringify(r || {});
        return { ok: true, content: String(text).slice(0, 12000) };
      } catch (e) { return { ok: false, error: '抓取失败：' + (e?.message || String(e)) }; }
    },
  };

  const searchFiles = {
    name: 'bot_search_files',
    description: '在当前群共享项目目录中按关键字或正则快速搜索文件内容（比全文盲读省时间，自动忽略 node_modules 和隐藏目录）。',
    parameters: { pattern: str('要搜索的文字或正则表达式', true), filePattern: str('限定文件名如 *.js（可选）'), maxMatches: num('最多返回匹配数（默认 30）') },
    execute(args = {}) {
      const pat = String(args.pattern || '');
      if (!pat) return { ok: false, error: 'pattern 不能为空' };
      let re;
      try { re = new RegExp(pat, 'i'); } catch { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'); }
      const fileRe = args.filePattern ? globToRegex(args.filePattern) : null;
      const files = walkFiles(projectDir);
      const hits = [];
      const limit = Math.min(60, Math.max(5, Number(args.maxMatches) || 30));
      for (const f of files) {
        const rel = path.relative(projectDir, f).replace(/\\/g, '/');
        if (fileRe && !fileRe.test(rel)) continue;
        try {
          const st = fs.statSync(f);
          if (st.size > 512 * 1024) continue;
          const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (re.test(lines[i])) {
              hits.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 180)}`);
              if (hits.length >= limit) return { ok: true, count: hits.length, matches: hits, truncated: true };
            }
          }
        } catch { /* binary/skip */ }
      }
      return { ok: true, count: hits.length, matches: hits, truncated: false };
    },
  };

  const findFiles = {
    name: 'bot_find_files',
    description: '按文件名模式（如 **/*.js、*.md、src/*.css）列出当前群共享项目目录里的文件路径。',
    parameters: { pattern: str('文件名匹配模式，例如 **/*.js 或 README*', true) },
    execute(args = {}) {
      const re = globToRegex(args.pattern || '*');
      const files = walkFiles(projectDir).map((f) => path.relative(projectDir, f).replace(/\\/g, '/'));
      const matched = files.filter((rel) => re.test(rel)).slice(0, 100);
      return { ok: true, count: matched.length, files: matched };
    },
  };

  const memory = {
    name: 'crew_memory',
    description: '你的个人长期记忆库（跨群永久保存）。action=remember 记一条记忆（scope="profile" 存老板的喜好习惯等跨群通用信息，scope="room" 存只在当前群有效的项目细节）；action=forget 按 id 忘掉一条过时记忆；action=list 查看你记住的所有事。',
    parameters: {
      action: { type: 'string', required: true, description: 'remember / forget / list' },
      content: str('要记住的具体事实（remember 时必填）'),
      scope: str('remember 时的记忆范围："profile"（跨群共享，存老板喜好与通用经验）或 "room"（只限本群项目细节，默认）'),
      topic: str('简短标签（如 偏好/技术栈，可选）'),
      memoryId: str('要忘记的记忆 id（forget 时必填）'),
    },
    execute(args = {}) {
      const act = String(args.action || 'list').toLowerCase();
      if (act === 'remember') {
        const sc = String(args.scope || 'room').toLowerCase() === 'profile' ? 'profile' : `room:${roomId}`;
        return memoryStore.remember(bot.id, sc, args.content, args.topic);
      }
      if (act === 'forget') return memoryStore.forget(bot.id, args.memoryId);
      return { ok: true, memories: memoryStore.listFor(bot.id, roomId) };
    },
  };

  return [searchWeb, fetchUrl, searchFiles, findFiles, memory];
}
