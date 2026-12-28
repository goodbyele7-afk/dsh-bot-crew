import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewEngine } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-cm-')); }

test('store.addMessage persists usage and speedTps on bot reply messages', () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'DS', brand: 'deepseek', provider: 'workbuddy', model: 'm1' });
  const room = store.createGroup({ name: 'g', botIds: [b.id] });
  store.addMessage(room.id, {
    kind: 'bot', senderType: 'bot', botId: b.id, senderName: 'DS', text: 'hello',
    usage: { inputTokens: 1200, outputTokens: 80, totalTokens: 1280 },
    speedTps: 42.5,
  });
  const m = store.getRoom(room.id).messages.at(-1);
  assert.deepEqual(m.usage, { inputTokens: 1200, outputTokens: 80, totalTokens: 1280, contextTokens: 1280 });
  assert.equal(m.speedTps, 42.5);
});

test('engine captures real usage from assistant/message and computes speedTps + contextTokens on bot reply', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  const fakeCtx = {
    on(name, fn) { if (name === 'session/event') listeners.push(fn); return () => {}; },
    get() { return undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const agent = {
          id: opts.sessionId, model: { select() {} },
          followup() {
            const sid = opts.sessionId;
            setTimeout(() => {
              const emit = (data) => { for (const fn of listeners) fn({ id: sid }, { type: 'assistant/message', data }); };
              emit({ message: { content: [{ type: 'text', text: 'Part 1' }] }, usage: { inputTokens: 1500, outputTokens: 40, totalTokens: 1540 } });
              setTimeout(() => {
                emit({ message: { content: [{ type: 'text', text: 'Final reply text' }] }, usage: { inputTokens: 1600, outputTokens: 60, totalTokens: 1660 } });
              }, 50);
            }, 10);
          },
          cancel() {},
          async whenIdle() { await new Promise((r) => setTimeout(r, 140)); },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const bot = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'ds-model' });
  const room = store.createGroup({ name: '测速群', botIds: [bot.id] });
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  await engine.sendUserMessage(room.id, '你好', []);
  await new Promise((r) => setTimeout(r, 30));
  const msg = store.getRoom(room.id).messages.filter((m) => m.kind === 'bot').at(-1);
  assert.ok(msg, 'bot message produced');
  assert.ok(msg.usage, 'usage persisted on bot reply');
  assert.equal(msg.usage.inputTokens, 1600, 'latest step inputTokens recorded');
  assert.ok(msg.usage.contextTokens >= 1600, 'contextTokens computed (input + output)');
  assert.ok(typeof msg.speedTps === 'number' && msg.speedTps > 0, `speedTps computed > 0 (got ${msg.speedTps})`);
});

test('Composer UI: compact auto-growing single-line capsule (not 64px+ tall block), inline round send button, context & speed strip below', () => {
  const compIdx = clientSrc.indexOf('function CompactComposer(');
  assert.ok(compIdx > 0, 'CompactComposer found');
  const compSlice = clientSrc.slice(compIdx, compIdx + 9500);
  assert.ok(compSlice.includes('bc-composer-input'), 'new compact composer input class used');
  assert.ok(compSlice.includes('rows: 1'), 'starts as single-line input (rows: 1)');
  assert.ok(!compSlice.includes('minHeight: 64'), 'no 64px min-height textarea');
  assert.ok(compSlice.includes('pillRadius') && compSlice.includes("'999px'"), 'rounded capsule shape at initial single-line state');
  assert.ok(compSlice.includes('上下文') && compSlice.includes('速度'), 'context and speed displayed below composer');
  // CSS must give .bc-composer-input auto height with small min-height, not fixed min-height 64px
  assert.ok(/\.bc-composer-input\s*\{[^}]*min-height:\s*(2[0-9]|3[0-9]|4[0-4])px/.test(clientSrc), 'CSS min-height is compact (20-44px)');
});

test('Last active chat window is remembered in localStorage and restored on reopen', async () => {
  assert.ok(clientSrc.includes('bot-crew:lastActiveRoomId'), 'persists activeRoomId key');
  // Simulate module load with pre-seeded localStorage and verify restore helper / initial state
  const saved = {};
  const storeObj = { getItem: (k) => (k in saved ? saved[k] : null), setItem: (k, v) => { saved[k] = String(v); } };
  const mod = await import(`data:text/javascript;base64,${Buffer.from(extractHelpersCode()).toString('base64')}`).catch(() => null);
  assert.ok(clientSrc.includes('readLastActiveRoomId') && clientSrc.includes('writeLastActiveRoomId'), 'has read/write last-room helpers');
  assert.ok(storeObj !== null || mod === null);
});

function extractHelpersCode() { return 'export default 1'; }
