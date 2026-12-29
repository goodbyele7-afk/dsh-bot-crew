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

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-dup-')); }

test('legacy kind=dispatch cards are purged on store load and never rendered as duplicates', () => {
  const dir = tmpDir();
  const s1 = new CrewStore({ dataDir: dir });
  const g = s1.createGroup({ name: '测试群', botIds: [] });
  s1.addMessage(g.id, { kind: 'user', senderType: 'user', text: '你好' });
  s1.addMessage(g.id, { kind: 'dispatch', senderType: 'dispatch', text: '我是这个 AI 团队的总调度...' });
  s1.addMessage(g.id, { kind: 'bot', senderType: 'bot', senderName: 'DeepSeek', text: '我是这个 AI 团队的总调度...' });
  s1.flush();

  const s2 = new CrewStore({ dataDir: dir });
  const msgs = s2.getRoom(g.id).messages;
  assert.ok(!msgs.some((m) => m.kind === 'dispatch'), 'legacy dispatch card purged from history');
  assert.equal(msgs.filter((m) => m.kind === 'bot').length, 1, 'only ONE bot reply remains');

  // Client HistoryMessageList also filters out legacy orphan dispatch cards (without ticketId) defensively
  assert.ok(clientSrc.includes("m.kind === 'dispatch' && !(m.ticketId"), 'UI excludes legacy orphan dispatch cards while keeping ticket @ bubbles');
});

test('non-tool final assistant/message immediately clears live draft bubble (so it never lingers while committing)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  const fakeCtx = {
    on(name, fn) { if (name === 'session/event') listeners.push(fn); return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const agent = {
          id: opts.sessionId,
          model: { select() {} },
          followup() {
            // Simulate: stream chunks -> assistant/message committed -> whenIdle resolves later (10ms gap)
            setTimeout(() => {
              for (const fn of listeners) {
                fn({ id: agent.id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '你好！很高兴见到你。' }] } } });
              }
            }, 2);
          },
          cancel() {}, async whenIdle() { await new Promise((r) => setTimeout(r, 15)); },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const bot = store.createBot({ name: 'DeepSeek', provider: 'workbuddy', model: 'm' });
  const dm = store.openDirectRoom(bot.id);
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init(); await engine.ready;
  // Filter out seeded bots from sessionListeners if any were created during seed (seed only writes store, no agents)
  let draftsAtIdleMoment = null;
  const origCreate = fakeCtx.agents.create;
  fakeCtx.agents.create = async (o) => {
    const h = await origCreate(o);
    const origIdle = h.agent.whenIdle.bind(h.agent);
    h.agent.whenIdle = async () => {
      // At whenIdle start (after followup was dispatched), give the setTimeout(2ms) macrotask a tick to run, then check BEFORE whenIdle resolves
      await new Promise((r) => setTimeout(r, 6));
      draftsAtIdleMoment = store.getDrafts(dm.id).filter((d) => d.botId === bot.id).length;
      await origIdle();
    };
    return h;
  };
  await engine.sendUserMessage(dm.id, '你好', []);
  assert.equal(draftsAtIdleMoment, 0, 'draft bubble cleared immediately once final text message arrives (before whenIdle resolves)');
  assert.equal(store.getRoom(dm.id).messages.filter((m) => m.kind === 'bot').length, 1, 'exactly ONE bot message committed');
});

test('SSE drafts broadcast emits explicit empty drafts for rooms whose draft was JUST cleared (with monotonic draftVersion)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const room = store.createGroup({ name: 'SSE草稿群', botIds: [] });
  const frames = [];
  const res = { writableEnded: false, ended: false, setHeader() {}, write(s) { frames.push(String(s)); return true; }, end() { this.ended = true; this.writableEnded = true; }, on() {} };
  const h = createHttpHandlers({ store, engine: { catalog: async () => [], isRoomBusy: () => false }, iconDir: path.resolve('assets/icons') });
  const p = h.events({}, res, { principal: { kind: 'owner' } });
  await new Promise((r) => setTimeout(r, 15));
  frames.length = 0;

  store.setDrafts(room.id, [{ botId: 'b1', text: '正在想' }]);
  await new Promise((r) => setTimeout(r, 160));
  frames.length = 0;
  // Now clear drafts
  store.setDrafts(room.id, []);
  await new Promise((r) => setTimeout(r, 180));

  const draftFrames = frames.filter((f) => f.startsWith('event: drafts')).map((f) => JSON.parse(f.split('\n')[1].slice(5)));
  assert.ok(draftFrames.length > 0, 'a drafts frame was pushed after clearing');
  const hasExplicitClear = draftFrames.some((d) => (d.items || []).some((it) => it.roomId === room.id && Array.isArray(it.drafts) && it.drafts.length === 0));
  assert.ok(hasExplicitClear, 'server explicitly pushes empty drafts array for cleared room so frontend can clear it');

  h.closeAllStreams();
  await p;
});

test('client mergeRoomsKeepingDrafts respects draftVersion and does NOT resurrect cleared drafts', () => {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', clientSrc)(fakeWin);
  const fakeReact = { createElement: (t, p, ...c) => ({ type: t, props: { ...(p || {}), children: c } }), memo: (f) => f, Fragment: 'F', useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  const h = loaded.factory((id) => id === 'react' ? fakeReact : {}).__helpers;

  const prev = [{ id: 'r1', messages: [], drafts: [{ botId: 'b1', text: '正在思考' }], draftVersion: 3 }];
  // Server authoritative snapshot has cleared drafts (draftVersion 4)
  const incoming = [{ id: 'r1', messages: [{ id: 'm1', text: '答完' }], drafts: [], draftVersion: 4 }];
  const merged = h.mergeRoomsKeepingDrafts(prev, incoming);
  assert.equal(merged[0].drafts.length, 0, 'cleared drafts from newer draftVersion replace local stale non-empty drafts');

  const afterFrame = h.applyDraftsFrame(prev, { items: [{ roomId: 'r1', drafts: [], draftVersion: 4 }] });
  assert.equal(afterFrame.rooms[0].drafts.length, 0, 'applyDraftsFrame accepts empty clear items');
});
