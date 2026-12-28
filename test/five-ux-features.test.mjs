import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';
import { createHttpHandlers } from '../lib/http.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-5ux-')); }
function mockRes() {
  return { statusCode: 0, chunks: [], setHeader() {}, end(c) { if (c) this.chunks.push(c); this.writableEnded = true; } };
}
async function post(h, name, body) {
  const req = { method: 'POST', url: '/__dsh_bot_crew/x', body: JSON.stringify(body) };
  const res = mockRes();
  await h[name](req, res, { principal: { kind: 'owner' } });
  return { status: res.statusCode, body: JSON.parse(res.chunks.join('') || '{}') };
}

test('Engine supports per-bot stop (stopBot) without interrupting other bots in the group, and retryMessage (re-runs only target bot)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm' });
  const cl = store.createBot({ name: 'Claude', brand: 'claude', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: '单停群', botIds: [ds.id, cl.id] });

  const listeners = [];
  const cancelledBySid = [];
  const runsByBot = {};
  const fakeCtx = {
    on(n, fn) { if (n === 'session/event') listeners.push(fn); return () => {}; },
    get() { return undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        let curBotName = 'Bot';
        const agent = {
          id: opts.sessionId, model: { select() {} },
          followup(msg) {
            const txt = msg.content.map((b) => b.text || '').join('');
            curBotName = txt.includes('Claude') && !txt.includes('DeepSeek 刚刚') ? 'Claude' : 'DeepSeek';
            runsByBot[curBotName] = (runsByBot[curBotName] || 0) + 1;
            const me = agent;
            me._resolve = null;
            const finish = () => {
              if (me.cancelled) return;
              for (const fn of listeners) fn({ id: me.id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: `${curBotName} 回答 ${runsByBot[curBotName]}` }] }, usage: { inputTokens: 100, outputTokens: 20 } } });
            };
            me._timer = setTimeout(finish, curBotName === 'Claude' ? 35 : 300);
          },
          cancel() { agent.cancelled = true; cancelledBySid.push(opts.sessionId); clearTimeout(agent._timer); if (agent._resolve) agent._resolve(); },
          async whenIdle() { return new Promise((resolve) => { agent._resolve = resolve; setTimeout(() => resolve(), agent._ms || 400); }); },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  // Faster clean simulation with explicit release handles:
  const releaseMap = new Map();
  fakeCtx.agents.create = async (opts) => {
    const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
    if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
    const agent = {
      id: opts.sessionId, model: { select() {} }, cancelled: false,
      followup(msg) {
        agent.cancelled = false;
        const txt = msg.content.map((b) => b.text || '').join('');
        const isClaude = /Claude/.test(txt) && !txt.includes('你是 DeepSeek');
        // Use setup persona to identify bot reliably via handle mapping below
        const key = agent._personaTag || 'unknown';
        runsByBot[key] = (runsByBot[key] || 0) + 1;
        releaseMap.set(key, () => {
          if (agent.cancelled) return;
          for (const fn of listeners) fn({ id: opts.sessionId }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: `${key} 回复 #${runsByBot[key]}` }] } } });
          if (agent._done) agent._done();
        });
      },
      cancel() { agent.cancelled = true; cancelledBySid.push(opts.sessionId); if (agent._done) agent._done(); },
      async whenIdle() { return new Promise((r) => { agent._done = r; }); },
    };
    // Identify bot by setup systemPrompt section text
    const origSection = scope.systemPrompt.section;
    scope.systemPrompt.section = (s) => { if (!agent._personaTag) { const t = s.text({}); if (t.includes('DeepSeek')) agent._personaTag = 'DeepSeek'; else if (t.includes('Claude')) agent._personaTag = 'Claude'; } origSection(s); };
    return { agent, async dispose() {} };
  };

  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  // Seed persona tags via store persona content check on handles after creation — simpler: tag via known mapping
  await engine._ensureBotAgent(ds, room.id, room.projectDir);
  await engine._ensureBotAgent(cl, room.id, room.projectDir);
  for (const rec of engine.handles.values()) {
    rec.handle.agent._personaTag = rec.botId === ds.id ? 'DeepSeek' : 'Claude';
  }

  assert.equal(typeof engine.stopBot, 'function', 'stopBot method exists');
  assert.equal(typeof engine.retryBotMessage, 'function', 'retryBotMessage method exists');

  const p = engine.sendUserMessage(room.id, '@DeepSeek @Claude 一起回答', []);
  await new Promise((r) => setTimeout(r, 30));
  // Stop ONLY DeepSeek while both are running
  const okStop = engine.stopBot(room.id, ds.id);
  assert.equal(okStop, true, 'stopBot returns true');
  // Release Claude
  releaseMap.get('Claude')();
  await p;

  const botMsgs = store.getRoom(room.id).messages.filter((m) => m.kind === 'bot').map((m) => m.senderName);
  assert.ok(botMsgs.includes('Claude'), 'Claude still finished its reply after DeepSeek was individually stopped');
  assert.ok(!botMsgs.includes('DeepSeek'), 'DeepSeek did NOT post reply after being individually stopped');

  // Test retryBotMessage: retry Claude's last message -> only Claude runs again
  const clMsg = store.getRoom(room.id).messages.filter((m) => m.kind === 'bot' && m.senderName === 'Claude')[0];
  const p2 = engine.retryBotMessage(room.id, clMsg.id);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(releaseMap.get('Claude'), 'retry triggered Claude turn');
  releaseMap.get('Claude')();
  await p2;
  const afterRetry = store.getRoom(room.id).messages.filter((m) => m.kind === 'bot');
  assert.equal(afterRetry.filter((m) => m.senderName === 'DeepSeek').length, 0, 'retry did not run other bots');
  assert.equal(afterRetry.filter((m) => m.senderName === 'Claude').length, 2, 'Claude replied once more');
});

test('HTTP endpoints stop-bot and retry-message exist and delegate to engine', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'DS', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: 'g', botIds: [b.id] });
  const calls = [];
  const engine = {
    isRoomBusy: () => false,
    stopBot(rid, bid) { calls.push(['stopBot', rid, bid]); return true; },
    retryBotMessage(rid, mid) { calls.push(['retryBotMessage', rid, mid]); return Promise.resolve(true); },
  };
  const h = createHttpHandlers({ store, engine, iconDir: path.join(root, 'assets', 'icons') });
  const r1 = await post(h, 'stopBotHandler', { roomId: room.id, botId: b.id });
  assert.equal(r1.status, 200);
  const r2 = await post(h, 'retryMessageHandler', { roomId: room.id, messageId: 'm123' });
  assert.equal(r2.status, 200);
  assert.ok(calls.some((c) => c[0] === 'stopBot' && c[2] === b.id));
  assert.ok(calls.some((c) => c[0] === 'retryBotMessage' && c[2] === 'm123'));
});

test('UI: per-room input draft persistence, message search bar with match navigation, handoff status text, forward ("转给") and per-bot stop/retry buttons', () => {
  assert.ok(clientSrc.includes('bot-crew:draft:'), 'per-room draft persistence key used');
  assert.ok(clientSrc.includes('searchHits') || clientSrc.includes('msgSearchQuery'), 'message search state present');
  assert.ok(clientSrc.includes('转给'), 'forward ("转给…") action present on bot messages');
  assert.ok(clientSrc.includes('stop-bot') && clientSrc.includes('retry-message'), 'stop-bot and retry-message endpoints called from UI');
  assert.ok(clientSrc.includes('正在接话') || clientSrc.includes('正在发言'), 'handoff / who-is-waiting status text displayed');
});
