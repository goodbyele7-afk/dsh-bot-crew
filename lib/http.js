import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffLines } from './diff.js';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));

export const ROUTE_PREFIX = '/__dsh_bot_crew';
const MAX_BODY = 16 * 1024 * 1024;

function sendJson(res, status, data) {
  if (res.writableEnded || res.ended) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(data));
}

function isOwner(peer) {
  return Boolean(peer && peer.principal && peer.principal.kind === 'owner');
}

async function readJson(req) {
  try {
    if (req.body !== undefined) {
      if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
      return req.body || {};
    }
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.byteLength;
      if (size > MAX_BODY) { req.resume?.(); return null; }
      chunks.push(Buffer.from(c));
    }
    const text = Buffer.concat(chunks).toString('utf8');
    return text ? JSON.parse(text) : {};
  } catch {
    return null;
  }
}

export function createHttpHandlers({ store, engine, iconDir, jobs, assetsDir }) {
  const effectiveAssetsDir = assetsDir || path.resolve(iconDir || '.', '..');
  const defaultAvatarFile = path.join(effectiveAssetsDir, 'group-default.png');
  const avatarsDir = path.join(store.dataDir || path.dirname(defaultAvatarFile), 'avatars');
  const avatarPathFor = (roomId) => path.join(avatarsDir, `${String(roomId).replace(/[^a-zA-Z0-9_-]/g, '_')}.png`);
  const sseClients = new Set();
  const sseCleanups = new Map();
  let updateTimer = null;
  let workbenchTimer = null;
  let draftTimer = null;
  let lastDraftPush = 0;
  let metaCache = null;
  let metaCacheDirty = true;

  function pushSse(event, payload) {
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of [...sseClients]) {
      try {
        if (res.writableEnded || res.ended) { sseClients.delete(res); continue; }
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  // Per-client cursors for incremental sync: client key (res) -> Map(roomId -> lastKnownMsgId)
  const clientCursors = new Map();

  function roomsMetaWithBusy() {
    const metas = store.listRoomMeta();
    return metas.map((m) => ({
      ...m,
      busy: typeof engine.isRoomBusy === 'function' ? engine.isRoomBusy(m.id) : false,
    }));
  }

  // Server-side broadcast cursor per room: tracks the last message id already broadcast over SSE.
  const broadcastCursors = new Map(); // roomId -> lastMsgId

  // Incremental updates: push bots on bot-change + room metadata + ONLY new messages appended since last SSE broadcast!
  const unsubscribe = store.subscribe((reason) => {
    if (!sseClients.size || reason === 'draft') return;
    // Workbench / tasks / files changes also trigger a light full-room update so board stays live
    if (reason === 'workbench' || reason === 'message') {
      if (workbenchTimer) return;
      workbenchTimer = setTimeout(() => {
        workbenchTimer = null;
        pushSse('roomWorkbench', { rooms: store.listRooms().map((r) => ({ id: r.id, tasks: r.tasks || [], files: r.files || [], notes: r.notes || '' })) });
      }, 150);
      if (typeof workbenchTimer.unref === 'function') workbenchTimer.unref();
    }
    if (reason === 'bot' || reason === 'rooms' || reason === 'seed') metaCacheDirty = true;
    if (updateTimer) return;
    updateTimer = setTimeout(() => {
      updateTimer = null;
      if (!sseClients.size) return;
      const metas = roomsMetaWithBusy();
      const roomDeltas = [];
      for (const m of metas) {
        const lastSentId = broadcastCursors.get(m.id) || null;
        const d = store.getDeltaSince(m.id, { lastId: lastSentId });
        if (d) {
          if (d.appended.length || d.fullSync || (d.updated && d.updated.length)) {
            const lastId = d.appended.length ? d.appended[d.appended.length - 1].id : m.lastMsgId;
            broadcastCursors.set(m.id, lastId);
            // Never silently drop appended messages: send all of them (ring buffer caps room size anyway)
            roomDeltas.push({
              roomId: m.id,
              appended: d.appended,
              updated: d.updated || [],
              fullSync: d.fullSync,
            });
          }
        }
      }
      if (store.dirtyUpdatedMsgIds) store.dirtyUpdatedMsgIds.clear();
      pushSse('update', {
        reason,
        bots: metaCacheDirty ? store.listBots() : undefined,
        metaOnly: true,
        roomDeltas,
        roomMeta: metas.map(({ id, title, botIds, freeDiscuss, maxRounds, concurrency, projectDir, busy }) => ({ id, title, botIds, freeDiscuss, maxRounds, concurrency, projectDir, busy })),
      });
      metaCacheDirty = false;
    }, 100);
    if (typeof updateTimer.unref === 'function') updateTimer.unref();
  });

  // Lightweight streaming draft frames — zero message cloning, direct Map read (throttled to 120ms)
  const unsubDrafts = store.subscribe((reason) => {
    if (reason !== 'draft' || !sseClients.size) return;
    if (draftTimer) return;
    const elapsed = Date.now() - lastDraftPush;
    const wait = elapsed < 120 ? (120 - elapsed) : 0;
    draftTimer = setTimeout(() => {
      draftTimer = null;
      lastDraftPush = Date.now();
      const items = [];
      const busyIds = [];
      const dirty = store.dirtyDraftRooms || new Set();
      for (const meta of store.listRoomMeta()) {
        const acts = typeof engine.getRoomActivities === 'function' ? engine.getRoomActivities(meta.id) : {};
        const drafts = store.getDrafts(meta.id).map((d) => (acts[d.botId] ? { ...d, activity: acts[d.botId] } : d));
        const fullRoom = store.getRoom(meta.id);
        const dv = fullRoom?.draftVersion || 0;
        // Include rooms that currently have drafts OR rooms whose drafts just got cleared (explicit clear)
        if (drafts.length > 0 || dirty.has(meta.id) || Object.keys(acts).length > 0) {
          const onlyAct = drafts.length === 0 && Object.keys(acts).length > 0;
          items.push({ roomId: meta.id, drafts, draftVersion: dv, activityOnly: onlyAct });
        }
        const busy = typeof engine.isRoomBusy === 'function' ? engine.isRoomBusy(meta.id) : false;
        if (busy || drafts.length > 0) busyIds.push(meta.id);
      }
      dirty.clear();
      pushSse('drafts', { items, busyIds });
    }, wait);
    if (typeof draftTimer.unref === 'function') draftTimer.unref();
  });

  const wrap = (fn) => async (req, res, peer) => {
    if (!isOwner(peer)) {
      sendJson(res, 403, { ok: false, error: '仅本机属主可操作' });
      return;
    }
    try {
      await fn(req, res, peer);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: String(err?.message || err) });
    }
  };
  const ok = (res, data = {}) => sendJson(res, 200, { ok: true, ...data });

  return {
    closeAllStreams() {
      if (updateTimer) { clearTimeout(updateTimer); updateTimer = null; }
      if (workbenchTimer) { clearTimeout(workbenchTimer); workbenchTimer = null; }
      if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
      unsubscribe();
      unsubDrafts();
      for (const fn of [...sseCleanups.values()]) fn();
      sseCleanups.clear();
      sseClients.clear();
    },

    snapshot: wrap(async (_req, res) => {
      // Full snapshot (fetched on open or explicit refresh)
      const rooms = store.listRooms().map((r) => ({ ...r, busy: typeof engine.isRoomBusy === 'function' ? engine.isRoomBusy(r.id) : false }));
      ok(res, { bots: store.listBots(), groups: store.listGroups(), rooms, workRoot: store.workRoot, dataDir: store.dataDir, serverNow: Date.now() });
    }),

    // Incremental snapshot for polling: client sends known lastMsgIds via POST or query to avoid re-downloading history
    sync: wrap(async (req, res) => {
      let cursors = {};
      try { cursors = (await readJson(req)) || {}; } catch { cursors = {}; }
      const known = cursors.known || {};
      const roomDeltas = [];
      for (const meta of store.listRoomMeta()) {
        const d = store.getDeltaSince(meta.id, { lastId: known[meta.id] || null });
        if (d && (d.appended.length || d.fullSync)) {
          roomDeltas.push({ roomId: meta.id, appended: d.appended, fullSync: d.fullSync });
        }
      }
      ok(res, {
        bots: store.listBots(),
        roomMeta: roomsMetaWithBusy(),
        roomDeltas,
      });
    }),

    models: wrap(async (_req, res) => {
      const list = await engine.catalog();
      ok(res, { models: list });
    }),

    botMemoryList: wrap(async (req, res) => {
      const body = await readJson(req) || {};
      const botId = String(body.botId || '');
      const ms = typeof engine._ensureBotMemoryStore === 'function' ? engine._ensureBotMemoryStore() : engine.botMemoryStore;
      const items = ms && botId ? ms.entries.filter((e) => e.botId === botId) : [];
      ok(res, { items });
    }),

    botMemoryDelete: wrap(async (req, res) => {
      const body = await readJson(req) || {};
      const ms = typeof engine._ensureBotMemoryStore === 'function' ? engine._ensureBotMemoryStore() : engine.botMemoryStore;
      const out = ms ? ms.forget(String(body.botId || ''), String(body.id || '')) : { ok: false };
      ok(res, { deleted: Boolean(out?.ok) });
    }),

    events: wrap(async (_req, res) => {
      res.statusCode = 200;
      res.setHeader('content-type', 'text/event-stream; charset=utf-8');
      res.setHeader('cache-control', 'no-cache, no-transform');
      res.setHeader('connection', 'keep-alive');
      const rooms = store.listRooms().map((r) => ({ ...r, busy: typeof engine.isRoomBusy === 'function' ? engine.isRoomBusy(r.id) : false }));
      res.write(`event: snapshot\ndata: ${JSON.stringify({ bots: store.listBots(), rooms })}\n\n`);
      sseClients.add(res);
      await new Promise((resolve) => {
        let finished = false;
        const cleanup = () => {
          if (finished) return;
          finished = true;
          sseClients.delete(res);
          sseCleanups.delete(res);
          try { res.end(); } catch { /* ignore */ }
          resolve();
        };
        sseCleanups.set(res, cleanup);
        res.on?.('close', cleanup);
      });
    }),

    threeVendorJs: wrap(async (req, res) => {
      const u = String(req.url || '');
      const fileMap = [
        [/\/vendor\/office-models3d\.js/, 'office-models3d.js'],
        [/\/vendor\/office-anime-engine\.js/, 'office-anime-engine.js'],
        [/\/vendor\/office-furniture3d\.js/, 'office-furniture3d.js'],
        [/\/vendor\/office-actions3d\.js/, 'office-actions3d.js'],
        [/\/vendor\/office-motion-smoother\.js/, 'office-motion-smoother.js'],
        [/\/vendor\/office-monitor\.js/, 'office-monitor.js'],
        [/\/vendor\/gltf-loader\.js/, 'gltf-loader.classic.js'],
        [/\/vendor\/three-vrm\.js/, 'three-vrm.min.js'],
      ];
      const matched = fileMap.find(([re]) => re.test(u));
      const file = matched ? matched[1] : 'three.global.js';
      const p = path.join(LIB_DIR, file);
      if (!fs.existsSync(p)) { res.statusCode = 404; res.end('not found'); return; }
      res.statusCode = 200;
      res.setHeader('content-type', 'application/javascript; charset=utf-8');
      res.setHeader('cache-control', (file === 'office-anime-engine.js' || file === 'office-furniture3d.js' || file === 'office-actions3d.js' || file === 'office-motion-smoother.js' || file === 'office-monitor.js') ? 'no-cache' : 'private, max-age=86400');
      res.end(fs.readFileSync(p));
    }),

    animeBaseModel: wrap(async (req, res) => {
      // Serve model binary stream (owner-authenticated) from plugin assets
      const p = path.resolve(LIB_DIR, '..', 'assets', 'anime', 'base.vrm');
      if (!fs.existsSync(p)) { res.statusCode = 404; res.end('model not found'); return; }
      res.statusCode = 200;
      res.setHeader('content-type', 'application/octet-stream');
      res.setHeader('cache-control', 'private, max-age=86400');
      res.setHeader('content-length', fs.statSync(p).size);
      fs.createReadStream(p).pipe(res);
    }),

    icon: wrap(async (req, res) => {
      const m = String(req.url || '').split('?')[0].match(/\/icon\/([a-z0-9-]+)\.svg$/i);
      const name = m ? m[1] : '';
      const allowed = new Set(['gemini', 'grok', 'chatgpt', 'claude', 'deepseek', 'kimi', 'qwen']);
      if (!name || !allowed.has(name)) { res.statusCode = 404; res.end('not found'); return; }
      const full = path.resolve(iconDir, `${name}.svg`);
      if (!full.startsWith(path.resolve(iconDir) + path.sep) || !fs.existsSync(full)) {
        res.statusCode = 404; res.end('not found'); return;
      }
      res.statusCode = 200;
      res.setHeader('content-type', 'image/svg+xml; charset=utf-8');
      res.setHeader('cache-control', 'private, max-age=86400');
      res.end(fs.readFileSync(full, 'utf8'));
    }),

    createBot: wrap(async (req, res) => {
      const body = await readJson(req);
      if (!body) { sendJson(res, 400, { ok: false, error: '请求体过大或 JSON 格式错误' }); return; }
      const bot = store.createBot(body);
      ok(res, { bot });
    }),

    updateBot: wrap(async (req, res) => {
      const body = await readJson(req);
      const bot = body?.id ? store.updateBot(body.id, body) : null;
      if (!bot) { sendJson(res, 404, { ok: false, error: 'Bot 不存在' }); return; }
      ok(res, { bot });
    }),

    deleteBot: wrap(async (req, res) => {
      const body = await readJson(req);
      if (body?.id) {
        if (typeof engine.disposeBot === 'function') await engine.disposeBot(body.id);
        store.removeBot(body.id);
      }
      ok(res);
    }),

    createGroup: wrap(async (req, res) => {
      const body = await readJson(req);
      if (!body) { sendJson(res, 400, { ok: false, error: '请求体过大或 JSON 格式错误' }); return; }
      const group = store.createGroup(body);
      ok(res, { group });
    }),

    updateGroupAvatar: wrap(async (req, res) => {
      const body = await readJson(req);
      const room = body?.roomId ? store.getRoom(body.roomId) : null;
      if (!room || room.type !== 'group') { sendJson(res, 404, { ok: false, error: '群不存在' }); return; }
      const dataUrl = String(body.dataUrl ?? '');
      if (!dataUrl) {
        try { fs.unlinkSync(avatarPathFor(room.id)); } catch { /* ignore */ }
        store.updateGroup(room.id, { avatar: '', avatarVersion: Date.now() });
        ok(res, { avatar: '', avatarVersion: store.getRoom(room.id).avatarVersion });
        return;
      }
      const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!m) { sendJson(res, 400, { ok: false, error: '只支持 PNG / JPG / WebP 图片' }); return; }
      const buf = Buffer.from(m[2], 'base64');
      if (!buf.length || buf.length > 6 * 1024 * 1024) { sendJson(res, 413, { ok: false, error: '图片大小需在 6MB 以内' }); return; }
      fs.mkdirSync(avatarsDir, { recursive: true });
      fs.writeFileSync(avatarPathFor(room.id), buf);
      store.updateGroup(room.id, { avatar: 'custom', avatarVersion: Date.now() });
      ok(res, { avatar: 'custom', avatarVersion: store.getRoom(room.id).avatarVersion });
    }),

    groupAvatarImage: wrap(async (req, res) => {
      const url = new URL(req.url || '/', 'http://localhost');
      const roomId = url.searchParams.get('roomId') || '';
      const room = store.getRoom(roomId);
      const p = room ? avatarPathFor(roomId) : '';
      if (room?.avatar === 'custom' && fs.existsSync(p)) {
        res.statusCode = 200;
        res.setHeader('content-type', 'image/png');
        res.setHeader('cache-control', 'private, max-age=3600');
        res.end(fs.readFileSync(p));
        return;
      }
      if (!fs.existsSync(defaultAvatarFile)) { res.statusCode = 404; res.end('not found'); return; }
      res.statusCode = 200;
      res.setHeader('content-type', 'image/png');
      res.setHeader('cache-control', 'no-cache');
      res.end(fs.readFileSync(defaultAvatarFile));
    }),

    fileDiff: wrap(async (req, res) => {
      const url = new URL(req.url || '/', 'http://localhost');
      const roomId = url.searchParams.get('roomId') || '';
      const filePath = url.searchParams.get('path') || '';
      const room = store.getRoom(roomId);
      if (!room) { sendJson(res, 404, { ok: false, error: '群不存在' }); return; }
      const f = (room.files || []).find((x) => x.path === filePath);
      if (!f) { sendJson(res, 404, { ok: false, error: '该文件不在本群记录中' }); return; }
      let current = '';
      try { current = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8').slice(0, 200 * 1024) : ''; } catch (e) { current = ''; }
      const before = f.beforeContent !== undefined ? String(f.beforeContent) : '';
      const lines = diffLines(before, current);
      const added = lines.filter((l) => l.kind === 'add').length;
      const removed = lines.filter((l) => l.kind === 'del').length;
      ok(res, { path: filePath, lines, added, removed, hasSnapshot: f.beforeContent !== undefined });
    }),

    updateGroup: wrap(async (req, res) => {
      const body = await readJson(req);
      const prev = body?.id ? store.getRoom(body.id) : null;
      const group = body?.id ? store.updateGroup(body.id, body) : null;
      if (group && prev && typeof engine.disposeRoom === 'function') {
        const removed = (prev.botIds || []).filter((id) => !(group.botIds || []).includes(id));
        if (prev.projectDir !== group.projectDir) {
          // Work directory changed -> all Bot sessions must be recreated in the new cwd (never keep old cwd handles)
          await engine.disposeRoom(group.id, []);
        } else if (removed.length) {
          await engine.disposeRoom(group.id, (group.botIds || []));
        }
      }
      if (!group) { sendJson(res, 404, { ok: false, error: '群不存在' }); return; }
      ok(res, { group });
    }),

    deleteGroup: wrap(async (req, res) => {
      const body = await readJson(req);
      if (body?.id) {
        if (typeof engine.disposeRoom === 'function') await engine.disposeRoom(body.id);
        store.removeGroup(body.id);
      }
      ok(res);
    }),

    openDirect: wrap(async (req, res) => {
      const body = await readJson(req);
      if (!body?.botId) { sendJson(res, 400, { ok: false, error: '缺少 botId' }); return; }
      const room = store.openDirectRoom(body.botId);
      ok(res, { room });
    }),

    sendMessage: wrap(async (req, res) => {
      const body = await readJson(req);
      const hasFiles = Array.isArray(body?.files) && body.files.length > 0;
      if (!body?.roomId || (!String(body.text || '').trim() && !hasFiles)) { sendJson(res, 400, { ok: false, error: '消息不能为空' }); return; }
      const attachments = hasFiles ? {
        files: body.files.slice(0, 8).map((f) => ({ name: String(f.name || 'file').slice(0, 120), content: String(f.content || '').slice(0, 80 * 1024), dataUrl: f.dataUrl ? String(f.dataUrl) : '' })),
      } : null;
      const labelText = String(body.text || '').trim() || (hasFiles ? `[发送了 ${attachments.files.length} 个附件：${attachments.files.map((f) => f.name).join('、')}]` : '');
      engine.sendUserMessage(body.roomId, labelText, Array.isArray(body.mentionIds) ? body.mentionIds : [], attachments)
        .catch(() => {});
      ok(res);
    }),

    queuePrioritize: wrap(async (req, res) => {
      const body = await readJson(req);
      if (!body?.roomId || !body?.messageId) { sendJson(res, 400, { ok: false, error: '缺少参数' }); return; }
      const okRes = typeof engine.prioritizeQueueItem === 'function' ? engine.prioritizeQueueItem(body.roomId, body.messageId) : false;
      ok(res, { prioritized: okRes });
    }),

    stopBotHandler: wrap(async (req, res) => {
      const body = await readJson(req);
      if (!body?.roomId || !body?.botId) { sendJson(res, 400, { ok: false, error: '缺少参数' }); return; }
      const done = typeof engine.stopBot === 'function' ? engine.stopBot(body.roomId, body.botId) : false;
      ok(res, { stopped: Boolean(done) });
    }),

    retryMessageHandler: wrap(async (req, res) => {
      const body = await readJson(req);
      if (!body?.roomId || !body?.messageId) { sendJson(res, 400, { ok: false, error: '缺少参数' }); return; }
      ok(res, { ok: true });
      if (typeof engine.retryBotMessage === 'function') engine.retryBotMessage(body.roomId, body.messageId).catch(() => {});
    }),

    stopRoom: wrap(async (req, res) => {
      const body = await readJson(req);
      if (body?.roomId) engine.stopRoom(body.roomId);
      ok(res);
    }),

    resetModels: wrap(async (_req, res) => {
      const ids = typeof engine.resetRecommendedModels === 'function' ? await engine.resetRecommendedModels() : [];
      ok(res, { updated: ids, bots: store.listBots() });
    }),

    jobsList: wrap(async (req, res) => {
      const url = new URL(req.url || '/', 'http://localhost');
      const roomId = url.searchParams.get('roomId') || '';
      const room = store.getRoom(roomId);
      if (!room) { ok(res, { jobs: [] }); return; }
      if (!jobs) { ok(res, { jobs: [] }); return; }

      // Collect bot sessionIds belonging to THIS room only (session mapping cached on engine.handles)
      const botSessions = [];
      for (const botId of room.botIds || []) {
        const bot = store.getBot(botId);
        if (!bot) continue;
        for (const rec of (engine.handles ? engine.handles.values() : [])) {
          if (rec.roomId === roomId && rec.botId === botId && rec.sessionId) {
            botSessions.push({ sessionId: rec.sessionId, bot });
          }
        }
      }
      const out = [];
      const seenJob = new Set();
      for (const { sessionId, bot } of botSessions) {
        let list = [];
        try { list = jobs.list(sessionId) || []; } catch { continue; }
        for (const j of list) {
          if (!j || !j.id || seenJob.has(j.id)) continue;
          seenJob.add(j.id);
          let tail = '';
          try {
            const total = j.output?.total || 0;
            const from = Math.max(0, total - 4096);
            const r = jobs.readAt(j.id, from, sessionId);
            tail = (r.chunks || []).map((c) => c.text || '').join('').slice(-1800);
          } catch { /* ignore tail errors */ }
          out.push({
            id: j.id,
            botId: bot.id,
            botName: bot.name,
            label: j.label || j.title || j.command || j.kind || '后台任务',
            command: j.command || '',
            status: j.status || 'unknown',
            startedAt: j.startedAt || Date.now(),
            endedAt: j.endedAt || undefined,
            outputTail: tail,
          });
        }
      }
      out.sort((a, b) => {
        const ar = a.status === 'running' ? 0 : 1;
        const br = b.status === 'running' ? 0 : 1;
        return ar - br || b.startedAt - a.startedAt;
      });
      ok(res, { jobs: out });
    }),

    jobsKill: wrap(async (req, res) => {
      const body = await readJson(req);
      if (!body?.roomId || !body?.jobId || !jobs) { ok(res, { killed: false }); return; }
      // Find which bot session owns this job so kill is fenced properly
      let callerSessionId = null;
      for (const rec of (engine.handles ? engine.handles.values() : [])) {
        if (rec.roomId === body.roomId && rec.sessionId) {
          try {
            const list = jobs.list(rec.sessionId) || [];
            if (list.some((j) => j && j.id === body.jobId)) { callerSessionId = rec.sessionId; break; }
          } catch { /* ignore */ }
        }
      }
      if (!callerSessionId) { sendJson(res, 403, { ok: false, error: '该后台任务不属于此群成员' }); return; }
      try { jobs.kill(body.jobId, callerSessionId, 'user requested from Bot Crew'); } catch (e) { sendJson(res, 400, { ok: false, error: e.message }); return; }
      ok(res, { killed: true });
    }),

    taskAdd: wrap(async (req, res) => {
      const body = await readJson(req);
      const task = body?.roomId ? store.addTask(body.roomId, body) : null;
      ok(res, { task });
    }),

    taskUpdate: wrap(async (req, res) => {
      const body = await readJson(req);
      const task = body?.roomId && body?.taskId ? store.updateTask(body.roomId, body.taskId, body) : null;
      ok(res, { task });
    }),

    exportMarkdown: wrap(async (req, res) => {
      const body = await readJson(req);
      const room = body?.roomId ? store.getRoom(body.roomId) : null;
      if (!room) { sendJson(res, 404, { ok: false, error: '群不存在' }); return; }
      const outDir = store.resolveProjectDir(room.projectDir, room.id);
      const file = store.exportMarkdown(room.id, outDir);
      ok(res, { file });
    }),

    answerApproval: wrap(async (req, res) => {
      const body = await readJson(req);
      const done = body?.approvalId ? engine.answerApproval(body.approvalId, body.outcome) : false;
      ok(res, { decided: done });
    }),

    pendingApprovalsList: wrap(async (_req, res) => {
      const map = engine?.pendingApprovals;
      const items = [];
      if (map && typeof map.values === 'function') {
        for (const entry of map.values()) {
          if (!entry?.roomId) continue;
          const room = store.getRoom(entry.roomId);
          if (!room) continue;
          const msg = (room.messages || []).find((m) => m.id === entry.messageId || m.approvalId === String(entry.approvalId || '') || (entry.messageId && m.id === entry.messageId));
          if (!msg || msg.status !== 'pending') continue;
          items.push({
            approvalId: String(msg.approvalId || msg.id),
            roomId: room.id,
            roomTitle: String(room.title || 'Bot 群聊'),
            botId: String(entry.botId || msg.botId || ''),
            senderName: String(msg.senderName || 'Bot'),
            toolName: String(msg.toolName || 'tool'),
            planReview: Boolean(msg.planReview),
            approveLabel: msg.approveLabel || '',
            declineLabel: msg.declineLabel || '',
            reason: String(msg.text || '').slice(0, 500),
            ts: msg.ts || 0,
          });
        }
      }
      const sessionIdSet = new Set(engine?.botSessionIds instanceof Set ? engine.botSessionIds : []);
      if (engine?.handles && typeof engine.handles.values === 'function') {
        for (const rec of engine.handles.values()) if (rec?.sessionId) sessionIdSet.add(String(rec.sessionId));
      }
      ok(res, { items, sessionIds: Array.from(sessionIdSet) });
    }),
  };
}
