import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { apply as hostApply, inject as hostInject } from '../index.js';
import { CrewEngine } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';
import { createHttpHandlers } from '../lib/http.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSource = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const indexSource = fs.readFileSync(path.join(root, 'index.js'), 'utf8');

function mockRes() {
  const chunks = [];
  return {
    statusCode: 200, headers: {}, ended: false, writableEnded: false, _ev: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    write(c) { chunks.push(Buffer.from(String(c))); return true; },
    end(c) { if (c) chunks.push(Buffer.from(String(c))); this.ended = true; this.writableEnded = true; (this._ev.close || []).forEach((f) => f()); },
    on(ev, fn) { (this._ev[ev] = this._ev[ev] || []).push(fn); },
    once(ev, fn) { this.on(ev, fn); },
    emit(ev) { (this._ev[ev] || []).forEach((f) => f()); },
    body() { return Buffer.concat(chunks).toString('utf8'); },
  };
}
const ownerPeer = { principal: { kind: 'owner' } };

test('Blocker 1 & 2 regression: Host inject declares agents+approval, Client module exports inject:["slots"], client.js runtime registers slots', () => {
  assert.ok(hostInject.includes('webServer') && hostInject.includes('agents'), 'Host inject includes webServer and agents');
  assert.ok(indexSource.includes("'webServer'") && indexSource.includes("'agents'"));
  assert.ok(!indexSource.includes("this.ctx.approval") && fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8').includes("ctx.get('approval')"), 'approval accessed via ctx.get(approval) not hard proxy property');

  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', clientSource)(fakeWin);
  const fakeReact = { createElement: () => ({}), useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  const mod = loaded.factory((id) => id === 'react' ? fakeReact : {});
  assert.ok(Array.isArray(mod.inject) && mod.inject.includes('slots'), 'Client module MUST export inject:["slots"] so ctx.slots is allowed');

  const calls = [];
  mod.apply({
    slots: { inject(name, cb) { calls.push(name); cb(); return () => {}; }, register(meta) { return () => {}; } },
    effect(fn) { fn(); },
    get() { return undefined; },
  });
  assert.deepEqual(calls.sort(), ['main', 'sidebar.panellist']);
});

test('High 4 regression: bot in room A and bot in room B run in isolated agent handles and never cross-post messages/tools/approvals', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-iso-'));
  const store = new CrewStore({ dataDir: dir });
  const createdSessions = [];
  const resolvers = new Map();
  const listeners = [];
  const fakeCtx = {
    on(name, fn) { listeners.push({ name, fn }); return () => {}; },
    approval: { setPolicy() {} },
    agents: {
      async create(opts) {
        const id = opts.sessionId;
        const scope = {
          get(n) { return n === 'agentPresets' ? { mount: async () => {} } : undefined; },
          systemPrompt: { section() {}, getSectionOrder() { return 10; }, context() {} },
        };
        if (opts.setup) await opts.setup(scope, { id });
        const agent = {
          id,
          session: { id, append() {} },
          model: { select() {}, current: () => ({}) },
          followup(msg) {
            const text = msg.content.map((c) => c.text || '').join('');
            agent.prompts = agent.prompts || [];
            agent.prompts.push(msg);
            const own = text.includes('甲群的秘密任务') ? '甲群专属结论' : text.includes('乙群的任务') ? '乙群专属结论' : '其它结论';
            agent.ownReply = own;
          },
          cancel() {},
          whenIdle() { return new Promise((resolve) => { resolvers.set(id, () => { for (const l of listeners.filter((x) => x.name === 'session/event')) l.fn(agent.session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: agent.ownReply }] } } }); resolve(); }); }); },
        };
        createdSessions.push(agent);
        return { agent, async dispose() {} };
      },
    },
  };

  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  await engine.ready;

  const bot = store.createBot({ name: '双子', provider: 'hua', model: 'claude-sonnet-5-5-thinking' });
  const ra = store.createGroup({ name: '甲群', botIds: [bot.id] });
  const rb = store.createGroup({ name: '乙群', botIds: [bot.id] });

  // Send concurrently to room A and room B while bot is in both
  const pa = engine.sendUserMessage(ra.id, '甲群的秘密任务', []);
  const pb = engine.sendUserMessage(rb.id, '乙群的任务', []);
  await new Promise((r) => setTimeout(r, 40));

  // Emit responses from all created bot sessions via their own resolvers
  assert.equal(createdSessions.length, 2, 'two isolated agents created (one per bot+room), never shared');
  for (const ag of createdSessions) {
    for (const l of listeners.filter((x) => x.name === 'session/event')) {
      l.fn(ag.session, { type: 'tool/call', data: { callId: `c-${ag.id}`, name: 'read', arguments: '{"path":"a.txt"}' } });
    }
  }
  for (const fn of [...resolvers.values()]) fn();
  await Promise.all([pa, pb]);

  const ma = store.getRoom(ra.id).messages;
  const mb = store.getRoom(rb.id).messages;
  const aFinal = ma.filter((m) => m.kind === 'bot');
  const bFinal = mb.filter((m) => m.kind === 'bot');
  assert.equal(aFinal.length, 1);
  assert.equal(bFinal.length, 1);
  assert.equal(ma.filter((m) => m.kind === 'tool').length, 1, 'room A only gets its own session tool calls');
  assert.equal(mb.filter((m) => m.kind === 'tool').length, 1, 'room B only gets its own session tool calls');
  assert.equal(aFinal[0].text, '甲群专属结论', 'room A gets ONLY room A reply');
  assert.equal(bFinal[0].text, '乙群专属结论', 'room B gets ONLY room B reply');
});

test('SSE never closes on req stream close (only on res close or plugin unload)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-sse-'));
  const store = new CrewStore({ dataDir: dir });
  const h = createHttpHandlers({ store, engine: { catalog: async () => [] }, iconDir: path.join(root, 'assets', 'icons') });
  const req = { _ev: {}, on(ev, fn) { (this._ev[ev] = this._ev[ev] || []).push(fn); }, emit(ev) { (this._ev[ev] || []).forEach((f) => f()); } };
  const res = mockRes();
  const p = h.events(req, res, ownerPeer);
  await new Promise((r) => setTimeout(r, 10));
  req.emit('close'); // Node request stream finished
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(res.ended, false, 'SSE must NOT close when IncomingMessage close fires');
  h.closeAllStreams();
  await p;
  assert.equal(res.ended, true);
});

test('user-questions/request from Bot sessions returns structured fallback answer and never blocks room queue', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-uq-'));
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  const fakeCtx = {
    on(name, fn) { listeners.push({ name, fn }); return () => {}; },
    approval: { setPolicy() {} },
    agents: { create: async () => ({ agent: { id: 'x' }, dispose: async () => {} }) },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  await engine.ready;

  const bot = store.createBot({ name: '问问题Bot', provider: 'hua', model: 'claude-sonnet-5-5-thinking' });
  // Force handles entry to recognize this session
  engine.handles.set(bot.id, { botId: bot.id, sessionId: 'bot-sess-q1', projectDir: dir });
  const hook = listeners.find((l) => l.name === 'user-questions/request');
  assert.ok(hook, 'user-questions/request listener registered');
  const res = await hook.fn({
    agent: { id: 'bot-sess-q1', session: { id: 'bot-sess-q1' } },
    questions: [{ id: 'q0', question: '你要哪种方案？', options: [{ label: '方案A' }, { label: '方案B' }] }],
  }, async () => ({ answers: [] }));
  assert.ok(Array.isArray(res.answers) && res.answers.length === 1, 'returns valid structured AskUserQuestionAnswer');
  assert.ok(String(res.answers[0].custom || '').length > 0, 'contains custom guidance answer instead of hanging');

  const humanRes = await hook.fn({ agent: { id: 'human-session' }, questions: [{ id: 'q0' }] }, async () => ({ answers: [{ id: 'q0', selected: ['ok'] }] }));
  assert.equal(humanRes.answers[0].selected[0], 'ok', 'human user-questions pass through');
});

test('deleteBot disposes live bot handles so agents do not leak in memory', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-del-'));
  const store = new CrewStore({ dataDir: dir });
  const fakeCtx = { on() { return () => {}; }, approval: {}, agents: {} };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const bot = store.createBot({ name: '待删除', provider: 'hua', model: 'claude-sonnet-5-5-thinking' });
  let disposed = false;
  engine.handles.set(`${bot.id}::room1`, { botId: bot.id, handle: { agent: { cancel() {} }, async dispose() { disposed = true; } } });
  engine.disposeBot(bot.id);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(disposed, true, 'disposeBot calls handle.dispose()');
  assert.equal([...engine.handles.keys()].some((k) => k.startsWith(bot.id)), false);
});
