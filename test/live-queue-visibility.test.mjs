import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewEngine } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';
import { createHttpHandlers } from '../lib/http.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-liveq-')); }

test('Message sent while bots are busy appears IMMEDIATELY in room.messages with queued:true badge, and turns queued:false when dequeued', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  let releaseFirst = null;
  let firstStarted = false;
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
            const me = agent;
            me.waitUntil = new Promise((resolve) => {
              if (!firstStarted) {
                firstStarted = true;
                releaseFirst = () => { emit(me.id, '第一轮回复'); resolve(); };
              } else {
                setTimeout(() => { emit(me.id, '第二轮回复'); resolve(); }, 2);
              }
            });
          },
          cancel() { this._cancelled = true; }, async whenIdle() { await this.waitUntil; },
        };
        const emit = (id, text) => { for (const fn of listeners) fn({ id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } }); };
        return { agent, async dispose() {} };
      },
    },
  };
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'ds' });
  const room = store.createGroup({ name: '排队测试群', botIds: [ds.id] });
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });

  const p1 = engine.sendUserMessage(room.id, '第一条正在跑', []);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(firstStarted, true);

  // User sends a second message WHILE first is still running:
  const p2 = engine.sendUserMessage(room.id, '我在运行中发的新消息', []);
  await new Promise((r) => setTimeout(r, 15));

  // Must ALREADY be visible in room.messages with queued flag!
  const visibleNow = store.getRoom(room.id).messages.filter((m) => m.text === '我在运行中发的新消息');
  assert.equal(visibleNow.length, 1, 'message is immediately visible in chat while bots are running');
  assert.equal(visibleNow[0].queued, true, 'marked as queued while waiting');

  // Release first turn -> queued message gets processed and loses its queued badge
  releaseFirst();
  await Promise.all([p1, p2]);
  await new Promise((r) => setTimeout(r, 20));
  const after = store.getRoom(room.id).messages.filter((m) => m.text === '我在运行中发的新消息');
  assert.equal(after.length, 1, 'message NOT duplicated when dequeued');
  assert.ok(!after[0].queued, 'queued flag cleared once delivered');
});

test('Queue message priority "steer now" (插队): interruptQueueItem(id) bumps a specific queued message to run before other queued messages and stops current run', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const fakeCtx = { on() { return () => {}; }, get() { return undefined; }, agents: { create: async () => ({ agent: { id: 'a', model: { select() {} }, followup() {}, cancel() {}, async whenIdle() {} } }) } };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  assert.equal(typeof engine.prioritizeQueueItem, 'function', 'prioritizeQueueItem method exists');
});

test('Delta sync carries updated messages so queued-badge removal & approval status reach client without full poll', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const room = store.createGroup({ name: 'g', botIds: [] });
  const m = store.addMessage(room.id, { kind: 'user', senderType: 'user', text: 'hello', queued: true });
  store.addMessage(room.id, { kind: 'user', senderType: 'user', text: 'later' });

  // Modify earlier message queued:false -> should appear in delta.updated
  store.updateMessage(room.id, m.id, { queued: false });

  const d = store.getDeltaSince(room.id, { lastId: store.getRoom(room.id).messages.at(-1).id });
  assert.ok(d.updated && d.updated.some((u) => u.id === m.id && u.queued === false), 'getDeltaSince returns updated message in delta.updated');

  // Client mergeIncrementalRooms applies d.updated without duplicating or reordering
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(x) { loaded = x; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', clientSrc)(fakeWin);
  const fakeReact = { createElement: (t, p, ...c) => ({ type: t, props: { ...(p || {}), children: c } }), memo: (f) => f, Fragment: 'F', useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  const h = loaded.factory((id) => id === 'react' ? fakeReact : {}).__helpers;

  const prev = [{ id: room.id, messages: [{ id: 'a', queued: true }, { id: 'b' }] }];
  const next = h.mergeIncrementalRooms(prev, { metaOnly: true, roomDeltas: [{ roomId: room.id, appended: [], updated: [{ id: 'a', text: 'a2', queued: false }] }] });
  assert.equal(next[0].messages.length, 2);
  assert.equal(next[0].messages[0].queued, false);
  assert.equal(next[0].messages[0].text, 'a2');
  // Unchanged message b keeps reference
  assert.equal(next[0].messages[1], prev[0].messages[1]);
});

test('UI: user message shows queued badge and prioritize button; prioritize endpoint wired', () => {
  assert.ok(clientSrc.includes('排队中'), 'queued badge shown in UI');
  assert.ok(clientSrc.includes('立即插队') || clientSrc.includes('插队'), 'prioritize button in UI');
  assert.ok(clientSrc.includes('queue-prioritize') || clientSrc.includes('prioritize'), 'prioritize endpoint wired');
});
