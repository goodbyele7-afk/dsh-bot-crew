import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

function makeSimpleStoreAndEngine() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-edge-'));
  const store = new CrewStore({ dataDir: dir });
  const fakeCtx = { on() { return () => {}; }, get() { return undefined; }, agents: { async create() { throw new Error('not used'); } } };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  return { store, engine };
}

test('stopRoom cancels all open tickets so file locks are released immediately', () => {
  const { store, engine } = makeSimpleStoreAndEngine();
  const a = store.createBot({ name: 'A', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: 'g', botIds: [a.id] });
  const api = engine._getTicketApi(room);
  api.create({ fromBotId: 'user', toBotId: a.id, kind: 'task', instruction: 't', files: ['foo.js'] });
  assert.ok(api.listOpenNonConsult().length === 1);
  engine.stopRoom(room.id);
  assert.equal(engine._getTicketApi(store.getRoom(room.id)).listOpenNonConsult().length, 0, 'open tickets cancelled on stopRoom');
  assert.equal(engine._getTicketApi(store.getRoom(room.id)).findFileLock('foo.js', room.projectDir), null, 'file lock released');
});

test('stopBot cancels open tickets assigned to that bot so file locks are released', () => {
  const { store, engine } = makeSimpleStoreAndEngine();
  const a = store.createBot({ name: 'A', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: 'g', botIds: [a.id] });
  const api = engine._getTicketApi(room);
  api.create({ fromBotId: 'user', toBotId: a.id, kind: 'task', instruction: 't', files: ['foo.js'] });
  engine.stopBot(room.id, a.id);
  assert.equal(engine._getTicketApi(store.getRoom(room.id)).listOpenNonConsult().length, 0, 'bot tickets cancelled on stopBot');
});

test('New user message does NOT re-run stale open tickets left over from an earlier interrupted request', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-stale-'));
  const store = new CrewStore({ dataDir: dir });
  const ranBots = [];
  const fakeCtx = {
    on() { return () => {}; },
    get() { return undefined; },
    agents: {
      async create(opts) {
        const tools = new Map();
        const scope = { get: (n) => n === 'agentPresets' ? { mount: async () => {} } : (n === 'tools' ? { register(t) { tools.set(t.name, t); }, guard() {}, restrict() {} } : undefined), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const agent = {
          id: opts.sessionId, model: { select() {} }, followup() {}, cancel() {}, lastText: '', queue: [],
          followupQueue: [],
          followup(m) { this.queue.push(m); },
          async whenIdle() {
            const msg = this.queue.shift();
            if (!msg) return;
            const txt = msg.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
            const botName = /你是 ([^，\n]+)/.exec(txt)?.[1] || '';
            void botName;
            ranBots.push(txt.includes('新用户消息B') ? 'B-req' : 'A-req');
            // Never handoff in this test; lead for msg B replies directly
            if (txt.includes('新用户消息B')) {
              store.addMessage(opts.meta?.roomId || '', { kind: 'bot', botId: 'x', senderName: 'x', text: 'B direct answer' });
            }
          },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const a = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm1' });
  const b = store.createBot({ name: 'Kimi', brand: 'kimi', provider: 'workbuddy', model: 'm2' });
  const room = store.createGroup({ name: 'g', botIds: [a.id, b.id] });
  // Simulate stale open ticket from a previous cycle
  const api = engine._getTicketApi(room);
  api.create({ fromBotId: a.id, toBotId: b.id, kind: 'task', instruction: '旧任务A', files: ['old.js'] });

  // Override _runOneBotInRoom to track direct prompts cleanly without host mock complexities
  const promptsRun = [];
  engine._runOneBotInRoom = async (rid, bot, promptText) => { promptsRun.push(`${bot.name}:${promptText}`); return '答'; };

  await engine.sendUserMessage(room.id, '新用户消息B', []);
  assert.ok(!promptsRun.some((p) => p.includes('Kimi:') && p.includes('旧任务A')), `stale ticket from earlier user message should NOT run in new user turn: ${JSON.stringify(promptsRun)}`);
  assert.ok(api.listOpenNonConsult().every((t) => t.instruction !== '旧任务A'), 'stale auto-ticket cancelled and never executed in new user turn');
});


