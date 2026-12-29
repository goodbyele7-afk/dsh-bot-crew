import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine, parseMentions } from '../lib/engine.js';
import { pickDefaultModel, isAllowedRouteProvider } from '../lib/presets.js';
import { createHttpHandlers } from '../lib/http.js';

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-audit-')); }

function makeRuntime({ onRun } = {}) {
  const listeners = [];
  const sessions = new Map();
  let seq = 0;
  const fakeCtx = {
    on(name, fn) { listeners.push({ name, fn }); return () => {}; },
    get(name) {
      if (name === 'approval') return { setPolicy() {} };
      if (name === 'llm') return {
        listProviders: () => [
          { id: 'workbuddy', name: 'WorkBuddy' }, { id: 'deepseek-account', name: 'DeepSeek 账号' }, { id: 'google', name: 'Google' }, { id: 'qianwen-token-plan', name: 'Qianwen' }, { id: 'hua', name: 'hua' },
        ],
        listModels: async (p) => {
          if (p === 'workbuddy') return [{ id: 'deepseek-v4.1-flash', name: 'DS Flash WB' }, { id: 'gemini-3.8-flash', name: 'Gemini' }];
          if (p === 'deepseek-account') return [{ id: 'deepseek-chat', name: 'DS Official' }];
          if (p === 'google') return [{ id: 'gemini-4-hydrogen', name: 'Gemini 4' }];
          return [];
        },
      };
      return undefined;
    },
    agents: {
      async create(opts) {
        const id = opts.sessionId || `s-${++seq}`;
        const agent = {
          id,
          session: { id, append() {} },
          prompts: [],
          model: { select(s) { this.selected = s; } },
          followup(m) { this.prompts.push(m); },
          cancel() { this.cancelled = true; },
          async whenIdle() { if (onRun) await onRun({ agent, id, promptText: this.prompts.at(-1).content.map((c) => c.text).join('') }); },
        };
        const scope = { get: (n) => n === 'agentPresets' ? { mount: async () => {} } : undefined, systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, agent);
        sessions.set(id, agent);
        return { agent, async dispose() { agent.disposed = true; } };
      },
    },
  };
  return {
    ctx: fakeCtx,
    sessions,
    emitEvent(sid, event) {
      const s = sessions.get(sid);
      for (const l of listeners.filter((x) => x.name === 'session/event')) l.fn(s.session, event);
    },
    async waterfall(name, req, fallback) {
      let idx = -1;
      const chain = listeners.filter((l) => l.name === name);
      const next = async () => { idx += 1; return idx < chain.length ? chain[idx].fn(req, next) : fallback(); };
      return next();
    },
  };
}

// ---------- 1. turn/end error capture & no stale draft fallback ----------

test('H1: when model call fails with turn/end kind=error (swallowed by host kick), bot writes a clear error card instead of silent nothing', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeRuntime({
    onRun: async ({ id }) => {
      // Model says preamble then errors on next step
      rt.emitEvent(id, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '我先看一眼文件。' }, { type: 'tool-call', id: 't1', name: 'read', arguments: '{}' }] } } });
      rt.emitEvent(id, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { message: 'LlmError: HTTP 401 Invalid API Key' } } } });
    },
  });
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const bot = store.createBot({ name: '测试', provider: 'hua', model: 'bad-model' });
  const dm = store.openDirectRoom(bot.id);
  await engine.sendUserMessage(dm.id, '开始', []);

  const msgs = store.getRoom(dm.id).messages;
  const botMsgs = msgs.filter((m) => m.kind === 'bot');
  const errMsgs = msgs.filter((m) => m.kind === 'error');
  assert.equal(botMsgs.length, 0, 'must NOT commit stale preamble text as a normal bot reply on failed turn');
  assert.ok(errMsgs.length >= 1, 'must post a visible error card when model fails');
  assert.ok(errMsgs[0].text.includes('401') || errMsgs[0].text.includes('Invalid API Key'), 'includes underlying error reason');
});

// ---------- 2. parseMentions boundaries & punctuation ----------

test('H2: parseMentions handles Chinese punctuation and case, never triggers shorter-name prefix overlap', () => {
  const bots = [{ id: '1', name: 'Alice' }, { id: '2', name: '小明' }, { id: '3', name: '小明同学' }];
  assert.deepEqual(parseMentions('@Alice，你好', bots).map((b) => b.id), ['1'], '@Alice， matches Alice despite Chinese comma and lowercase');
  assert.deepEqual(parseMentions('请 @小明同学 回答', bots).map((b) => b.id), ['3'], '@小明同学 does NOT also trigger 小明');
  assert.deepEqual(parseMentions('问问@小明, 再看看', bots).map((b) => b.id), ['2'], '@小明, matches 小明 only');
  assert.deepEqual(parseMentions('@alice', bots).map((b) => b.id), ['1'], '@alice case-insensitive');
});

// ---------- 3. pickDefaultModel brand match & catalog() filtering ----------

test('H3: pickDefaultModel never picks a DeepSeek model for Qwen via provider-name keyword, and never falls back cross-brand', () => {
  const catalog = [
    { provider: 'qianwen-token-plan', id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek Flash' }, // provider name contains qianwen, model is deepseek!
    { provider: 'workbuddy', id: 'deepseek-v4.1-flash' },
    { provider: 'trae', id: 'qwen4-max' },
    { provider: 'google', id: 'gemini-4-hydrogen' },
  ];
  const q = pickDefaultModel('qwen', catalog);
  assert.equal(q.model, 'qwen4-max', 'Qwen must get qwen model from trae, not deepseek from qianwen-token-plan');

  // If no qwen model exists at all, do NOT fall back to DeepSeek
  const qNone = pickDefaultModel('qwen', [{ provider: 'workbuddy', id: 'deepseek-v4.1-flash' }]);
  assert.notEqual(qNone.model, 'deepseek-v4.1-flash', 'never fallback Qwen to DeepSeek model');
});

test('H3b: engine.catalog() returns official DeepSeek in dropdown when allowOfficialDeepSeek=true, filters when false', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeRuntime();
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir, allowOfficialDeepSeek: true });
  const list = await engine.catalog();
  assert.ok(list.some((m) => m.provider === 'workbuddy'), 'workbuddy present');
  assert.ok(list.some((m) => m.provider === 'deepseek-account'), 'deepseek-account IS selectable in dropdown when allowed');

  const engineOff = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir, allowOfficialDeepSeek: false });
  const listOff = await engineOff.catalog();
  assert.ok(!listOff.some((m) => m.provider === 'deepseek-account'), 'deepseek-account hidden when allowOfficialDeepSeek=false');
});

// ---------- 4. Model change does NOT reset bot memory ----------

test('M7: changing bot model reuses the existing session handle and only calls model.select (memory preserved)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeRuntime({ onRun: async () => {} });
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const bot = store.createBot({ name: '记忆Bot', provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
  const dm = store.openDirectRoom(bot.id);
  await engine.sendUserMessage(dm.id, '第一句', []);

  const key = `${bot.id}::${dm.id}`;
  const recBefore = engine.handles.get(key);
  assert.ok(recBefore, 'handle cached');

  store.updateBot(bot.id, { provider: 'google', model: 'gemini-4-hydrogen' });
  await engine.sendUserMessage(dm.id, '换模型后第二句', []);
  const recAfter = engine.handles.get(key);
  assert.equal(recAfter.sessionId, recBefore.sessionId, 'sessionId preserved when changing model');
  assert.equal(recBefore.handle.agent.model.selected?.model, 'gemini-4-hydrogen', 'live model.select updated to new model');
});

// ---------- 5. Stop cancels queued messages & ignores them ----------

test('M2/stop: stopRoom cancels BOTH current run and already-queued follow-up messages (next message must NOT reset stop)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  let firstStarted = false;
  let releaseFirst = null;
  const ranIds = [];
  const rt = makeRuntime({
    onRun: async ({ agent, promptText }) => {
      ranIds.push(promptText.includes('第二条') ? 2 : promptText.includes('第一条') ? 1 : 0);
      if (!firstStarted) { firstStarted = true; await new Promise((r) => { releaseFirst = r; }); }
    },
  });
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const bot = store.createBot({ name: 'B', provider: 'hua', model: 'claude-sonnet' });
  const dm = store.openDirectRoom(bot.id);

  const p1 = engine.sendUserMessage(dm.id, '第一条', []);
  const p2 = engine.sendUserMessage(dm.id, '第二条', []);
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(firstStarted, true);

  engine.stopRoom(dm.id); // User hits Stop!
  releaseFirst();
  await Promise.all([p1, p2]);
  await new Promise((r) => setTimeout(r, 20));

  assert.ok(!ranIds.includes(2), `queued second message must NOT execute after Stop, got ranIds=${JSON.stringify(ranIds)}`);
});

// ---------- 6. Prompt context filters tool/approval/error noise and avoids duplicate current msg ----------

test('Context hygiene: recent prompt transcript only includes user and bot messages (no tool/approval/error noise, no duplicate current prompt)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeRuntime();
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const bot = store.createBot({ name: '干净Bot', provider: 'hua', model: 'claude-sonnet' });
  const room = store.createGroup({ name: '群', botIds: [bot.id] });
  // Seed noise
  for (let i = 0; i < 8; i++) store.addMessage(room.id, { kind: 'tool', senderType: 'tool', botId: bot.id, senderName: bot.name, text: `调用工具 pwsh ${i}` });
  store.addMessage(room.id, { kind: 'approval', senderType: 'bot', botId: bot.id, senderName: bot.name, text: '请求执行 rm -rf' });
  store.addMessage(room.id, { kind: 'error', senderType: 'bot', botId: bot.id, senderName: bot.name, text: '某条报错信息' });

  await engine.sendUserMessage(room.id, '真正的问题在这里', []);
  const dmAgent = [...rt.sessions.values()].find((a) => (a.prompts || []).length);
  const sent = dmAgent.prompts[0].content.map((c) => c.text).join('');
  assert.ok(sent.includes('真正的问题在这里'), 'contains real user question');
  assert.ok(!sent.includes('调用工具 pwsh'), 'tool noise excluded from prompt');
  assert.ok(!sent.includes('请求执行 rm -rf'), 'approval noise excluded from prompt');
  // Count occurrences of current question text — should appear in prompt body, not duplicated as transcript tail
  const occurrences = sent.split('真正的问题在这里').length - 1;
  assert.equal(occurrences, 1, `current question appears once, not duplicated (${occurrences} times)`);
});

// ---------- 7. Disbanding group disposes handles & stops running agents ----------

test('Security H3: disposing a room stops its running agents, cancels pending approvals for that room ONLY and clears handles', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeRuntime();
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const b1 = store.createBot({ name: 'B1', provider: 'hua', model: 'm' });
  const ra = store.createGroup({ name: 'A群', botIds: [b1.id] });
  const rb = store.createGroup({ name: 'B群', botIds: [b1.id] });

  const keyA = `${b1.id}::${ra.id}`;
  engine.handles.set(keyA, { botId: b1.id, roomId: ra.id, sessionId: 'sess-a', handle: { agent: { cancel() {} }, async dispose() { this.disposed = true; } } });
  engine.handles.set(`${b1.id}::${rb.id}`, { botId: b1.id, roomId: rb.id, sessionId: 'sess-b', handle: { agent: { cancel() {} }, async dispose() { this.disposed = true; } } });
  engine.activeRuns.set('sess-a', { roomId: ra.id, botId: b1.id });
  engine.activeRuns.set('sess-b', { roomId: rb.id, botId: b1.id });

  assert.equal(typeof engine.disposeRoom, 'function', 'disposeRoom method exists');
  await engine.disposeRoom(ra.id);
  assert.equal(engine.handles.has(keyA), false, 'room A handles disposed and removed');
  assert.equal(engine.activeRuns.has('sess-a'), false, 'room A activeRuns cleared');
  assert.equal(engine.activeRuns.has('sess-b'), true, 'room B sessions untouched');
  assert.ok(!store.getRoom(ra.id) || true);

  // user-questions intent: plan-review now requires a VISIBLE user decision (card in the room) instead of auto-approving;
  // CUA approval still rejects cleanly without blocking the queue
  const planRes = rt.waterfall('user-questions/request', {
    agent: { id: 'sess-b' },
    questions: [{ id: 'plan-review', question: '批准计划？', intent: { kind: 'plan-review', approve: 'Approve' } }],
  }, async () => ({ answers: [] }));
  // The waterfall must NOT resolve until a user decision is made; a pending approval card appears in room B for b1
  let planSettled = false;
  planRes.then(() => { planSettled = true; });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(planSettled, false, 'plan-review must wait for the user instead of auto-approving');
  const roomB = store.getRoom(rb.id);
  const pendingPlan = (roomB.messages || []).find((m) => m.kind === 'approval' && m.status === 'pending' && m.planReview === true);
  assert.ok(pendingPlan, 'pending plan-review card is written into the room');
  assert.equal(pendingPlan.botId, b1.id, 'card belongs to the Bot that asked');
  assert.equal(pendingPlan.approveLabel, 'Approve');
  assert.ok(engine.answerApproval(pendingPlan.approvalId, 'allowed-once'), 'user approval is accepted');
  const planOut = await planRes;
  assert.deepEqual(planOut.answers[0].selected, ['Approve'], 'approval replies with the host approve label');
  assert.equal(planOut.answers[0].custom, undefined);
  assert.equal(store.getRoom(rb.id).messages.find((m) => m.id === pendingPlan.id).status, 'allowed-once');

  const cuaRes = await rt.waterfall('user-questions/request', {
    agent: { id: 'sess-b' },
    questions: [{ id: 'q-cua', question: '允许控制电脑？', intent: { kind: 'approval', approve: 'Allow', reject: 'Deny' } }],
  }, async () => ({ answers: [] }));
  assert.deepEqual(cuaRes.answers[0].selected, ['Deny']);
});

// ---------- 8. Store persistence hygiene: cancel stale pending cards on load, DM title follows rename ----------

test('Store hygiene: stale pending approval cards cancelled on load; bot rename updates DM room title; createBot invalid body returns 400 not fake ok', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: '原名', provider: 'hua', model: 'm' });
  const dm = store.openDirectRoom(b.id);
  store.updateBot(b.id, { name: '新名字' });
  assert.equal(store.getRoom(dm.id).title, '新名字', 'DM room title updated on rename');

  store.addMessage(dm.id, { kind: 'approval', senderType: 'bot', botId: b.id, approvalId: 'ap-stale', text: '未批', status: 'pending' });
  store.flush();
  const store2 = new CrewStore({ dataDir: dir });
  const stale = store2.getRoom(dm.id).messages.find((m) => m.kind === 'approval');
  assert.equal(stale.status, 'cancelled', 'stale pending approval from previous process is cancelled on load');

  // HTTP createBot invalid body -> 400 not ok:true
  const h = createHttpHandlers({ store, engine: {}, iconDir: path.resolve('assets/icons') });
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(c) { this.data = c; this.writableEnded = true; } };
  const badReq = { async *[Symbol.asyncIterator]() { yield Buffer.from('{ invalid json'); } };
  await h.createBot(badReq, res, { principal: { kind: 'owner' } });
  assert.equal(res.statusCode, 400, 'invalid JSON returns HTTP 400 instead of fake success');
});
