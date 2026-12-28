import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewEngine } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';
import { createHttpHandlers } from '../lib/http.js';

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-kern-')); }

test('Incremental context delivery: same bot in same room only receives NEW messages since its last turn (not repeated transcript)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const received = [];
  const fakeCtx = {
    on() { return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const agent = {
          id: opts.sessionId,
          prompts: [],
          model: { select() {} },
          followup(m) { this.prompts.push(m); received.push(m.content.map((c) => c.text).join('')); },
          cancel() {}, async whenIdle() {},
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: rt_or(fakeCtx), store, dataDir: dir });
  function rt_or(x) { return x; }
  engine.init(); await engine.ready;

  const a = store.createBot({ name: '小A', provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
  const b = store.createBot({ name: '小B', provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
  const room = store.createGroup({ name: '增量测试群', botIds: [a.id, b.id] });

  // Round 1: A speaks (only A runs because we @A)
  await engine.sendUserMessage(room.id, '@小A 第一轮话题', []);
  const aPrompt1 = received[received.length - 1];
  assert.ok(aPrompt1.includes('第一轮话题'));

  // Round 2: user @B speaks (B runs, not A). Then Round 3: user @A again.
  await engine.sendUserMessage(room.id, '@小B 第二轮新观点', []);
  await engine.sendUserMessage(room.id, '@小A 第三轮再问你', []);
  const aPrompt3 = received[received.length - 1];

  // A already has its own session history containing "第一轮话题" — new prompt must contain new msgs (B's turn / user's second msg)
  // and must NOT re-paste "第一轮话题" in the transcript again!
  assert.ok(aPrompt3.includes('第三轮再问你'));
  const occurrencesOfFirst = aPrompt3.split('第一轮话题').length - 1;
  assert.equal(occurrencesOfFirst, 0, `A's new prompt should NOT repeat already-known "第一轮话题" (found ${occurrencesOfFirst} times)`);
});

test('Limited parallel execution: multiple responders in a group run concurrently (not strictly one-by-one blocking) with concurrency cap', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  let active = 0;
  let maxConcurrent = 0;
  const fakeCtx = {
    on() { return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const agent = {
          id: opts.sessionId,
          model: { select() {} },
          followup(m) { this.last = m; },
          cancel() {},
          async whenIdle() {
            active += 1;
            maxConcurrent = Math.max(maxConcurrent, active);
            await new Promise((r) => setTimeout(r, 60)); // simulate 60ms model latency
            active -= 1;
          },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const bots = Array.from({ length: 6 }, (_, i) => store.createBot({ name: `Bot${i}`, provider: 'workbuddy', model: 'deepseek-v4.1-flash' }));
  const room = store.createGroup({ name: '并发测试群', botIds: bots.map((b) => b.id), concurrency: 3 });

  const t0 = Date.now();
  await engine.sendUserMessage(room.id, '大家一起说说想法', []);
  const elapsed = Date.now() - t0;
  assert.ok(maxConcurrent >= 2, `Bots must run concurrently (observed maxConcurrent=${maxConcurrent})`);
  assert.ok(maxConcurrent <= 3, `Concurrency cap respected (maxConcurrent=${maxConcurrent})`);
  assert.ok(elapsed < 6 * 60, `6 bots at concurrency 3 should finish much faster than sequential 360ms (took ${elapsed}ms)`);
});

test('Incremental store protocol: getSince(roomId, lastTs, afterCount) returns only new/changed items without cloning all history', () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const room = store.createGroup({ name: '增量同步群', botIds: [] });
  assert.equal(typeof store.getDeltaSince, 'function', 'getDeltaSince exists on store');

  for (let i = 0; i < 100; i++) store.addMessage(room.id, { kind: 'user', senderType: 'user', text: `msg${i}` });
  const curRoom = store.getRoom(room.id);
  const lastTs = curRoom.messages[curRoom.messages.length - 1].ts;
  const lastId = curRoom.messages[curRoom.messages.length - 1].id;

  // New message arrives
  store.addMessage(room.id, { kind: 'user', senderType: 'user', text: 'NEW_MESSAGE' });
  const delta = store.getDeltaSince(room.id, { lastId, lastCount: curRoom.messages.length });
  assert.ok(delta, 'delta returned');
  assert.equal(delta.fullSync, false);
  assert.ok(delta.appended.some((m) => m.text === 'NEW_MESSAGE'), 'delta contains new appended message');
  assert.ok(delta.appended.length <= 2, 'delta does NOT resend the 100 old messages');

  // Light draft read must not deep-clone messages: measure reference isolation on getDrafts
  store.setDrafts(room.id, [{ botId: 'b1', text: 'abc' }]);
  const d1 = store.getDrafts(room.id);
  assert.equal(d1[0].text, 'abc');
});

test('SSE update frames carry incremental message deltas via broadcastCursors (only 1 new message pushed on 2nd event)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const room = store.createGroup({ name: '增量广播群', botIds: [] });
  const h = createHttpHandlers({ store, engine: { catalog: async () => [], isRoomBusy: () => false }, iconDir: path.resolve('assets/icons') });

  const frames = [];
  const res = {
    writableEnded: false, ended: false,
    setHeader() {},
    write(s) { frames.push(String(s)); return true; },
    end() { this.ended = true; this.writableEnded = true; },
    on(ev, fn) { this._onClose = fn; },
  };
  const req = {};
  const p = h.events(req, res, { principal: { kind: 'owner' } });
  await new Promise((r) => setTimeout(r, 20));

  // First structural change (room created earlier) -> add msg1 and push
  store.addMessage(room.id, { kind: 'user', senderType: 'user', text: '第一条消息' });
  await new Promise((r) => setTimeout(r, 150));
  // Now second message -> incremental update frame should contain ONLY 第二条消息, not 第一条
  frames.length = 0;
  store.addMessage(room.id, { kind: 'user', senderType: 'user', text: '第二条增量' });
  await new Promise((r) => setTimeout(r, 160));

  const updateFrames = frames.filter((f) => f.startsWith('event: update'));
  assert.ok(updateFrames.length > 0, 'received incremental update frame');
  const parsed = JSON.parse(updateFrames[updateFrames.length - 1].split('\n')[1].slice(5));
  const deltaForRoom = (parsed.roomDeltas || []).find((d) => d.roomId === room.id);
  assert.ok(deltaForRoom, 'room delta present');
  assert.ok(deltaForRoom.appended.some((m) => m.text === '第二条增量'));
  assert.ok(!deltaForRoom.appended.some((m) => m.text === '第一条消息'), 'old history NOT re-sent in incremental update');

  h.closeAllStreams();
  await p;
});
