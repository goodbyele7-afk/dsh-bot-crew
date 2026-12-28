import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewEngine, parseMentions } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';

const root = path.resolve(import.meta.dirname, '..');
const engineSrc = fs.readFileSync(path.join(root, 'lib/engine.js'), 'utf8');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-lead-')); }

test('DeepSeek speaks FIRST as a normal persona reply (no orchestrator switch, no JSON plan card), then @mentioned bots reply', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const runOrder = [];
  const sessionListeners = [];
  const fakeCtx = {
    on(name, fn) { if (name === 'session/event') sessionListeners.push(fn); return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const agent = {
          id: opts.sessionId,
          model: { select() {} },
          followup(m) {
            const prompt = m.content.map((x) => x.text).join('');
            let reply = '';
            let reason = '';
            if (opts.agentOptions.model === 'ds-model') {
              runOrder.push('DeepSeek');
              reason = '用户在问 UI 和代码，我应该让 Claude 帮忙看看代码细节。';
              reply = '我来先说下整体思路：分两期做最稳。具体代码细节我想听听 @Claude 的意见。';
            } else {
              runOrder.push('Claude');
              reason = 'DeepSeek 让我看代码，我补充一下架构细节。';
              reply = '我是 Claude，补充一下代码层面的三点建议……';
            }
            // Emit reasoning chunk then text then assistant/message with reasoning block
            setTimeout(() => {
              for (const fn of sessionListeners) {
                fn({ id: agent.id }, { type: 'assistant/message', data: { message: { content: [{ type: 'reasoning', text: reason }, { type: 'text', text: reply }] } } });
              }
            }, 0);
          },
          cancel() {}, async whenIdle() { await new Promise((r) => setTimeout(r, 10)); },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'ds-model' });
  const cl = store.createBot({ name: 'Claude', brand: 'claude', provider: 'workbuddy', model: 'claude-model' });
  const room = store.createGroup({ name: '自然群', botIds: [ds.id, cl.id] });

  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init(); await engine.ready;
  await engine.sendUserMessage(room.id, '帮我规划一下这个功能', []);

  assert.deepEqual(runOrder.slice(0, 2), ['DeepSeek', 'Claude'], `DeepSeek speaks first, then Claude via natural @: got ${JSON.stringify(runOrder)}`);
  const msgs = store.getRoom(room.id).messages;
  assert.ok(!msgs.some((m) => m.kind === 'dispatch'), 'no synthetic dispatch cards — DeepSeek speaks naturally');
  const botMsgs = msgs.filter((m) => m.kind === 'bot');
  assert.equal(botMsgs[0].senderName, 'DeepSeek');
  assert.ok(botMsgs[0].reasoning && botMsgs[0].reasoning.includes('UI 和代码'), 'DeepSeek reasoning captured on message');
  assert.equal(botMsgs[1].senderName, 'Claude');
  assert.equal(botMsgs[1].reasoning, 'DeepSeek 让我看代码，我补充一下架构细节。', 'Claude reasoning captured');
});

test('DeepSeek does NOT @ anyone -> only DeepSeek replies once and round ends cleanly (no auto-summary spam)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const runs = [];
  const sessionListeners = [];
  const fakeCtx = {
    on(name, fn) { if (name === 'session/event') sessionListeners.push(fn); return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const name = opts.agentOptions.model === 'ds' ? 'DeepSeek' : 'Other';
        const agent = {
          id: opts.sessionId,
          model: { select() {} },
          followup() { runs.push(name); setTimeout(() => { for (const fn of sessionListeners) fn({ id: agent.id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '你好呀' }] } } }); }, 0); },
          cancel() {}, async whenIdle() { await new Promise((r) => setTimeout(r, 8)); },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'ds' });
  const ot = store.createBot({ name: 'Other', provider: 'workbuddy', model: 'ot' });
  const room = store.createGroup({ name: '闲聊群', botIds: [ds.id, ot.id] });
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  await engine.sendUserMessage(room.id, '你好', []);
  assert.deepEqual(runs, ['DeepSeek'], 'only DeepSeek speaks when it does not @ anyone');
});

test('UI: no orchestrator toggle switch; ReasoningBox mini scrollable box with click-to-open modal', () => {
  assert.ok(!clientSrc.includes('DeepSeek 总调度</'), 'no "DeepSeek 总调度" checkbox label');
  assert.ok(!clientSrc.includes('title: \'开启后由 DeepSeek 先思考分析问题'), 'orchestrator switch removed from header');
  assert.ok(clientSrc.includes('ReasoningBox'), 'ReasoningBox component present');
  assert.ok(clientSrc.includes('reasoning-box') && clientSrc.includes('max-height') || clientSrc.includes('bc-reasoning'), 'ReasoningBox styled with small max-height scroll');
});
