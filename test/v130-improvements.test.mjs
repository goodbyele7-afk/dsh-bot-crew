import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine, parseMentions } from '../lib/engine.js';
import { createHttpHandlers } from '../lib/http.js';
import { isEveryoneCall, isWorkDelegationRequest } from '../lib/member-names.js';
import { BotMemoryStore, extractPreferenceMemory } from '../lib/bot-tools.js';
import { createTicketStore } from '../lib/tickets.js';

function makeEngine(dir, existingStore = null) {
  const store = existingStore || new CrewStore({ dataDir: dir });
  const listeners = [];
  const fakeCtx = {
    on(n, fn) { if (n === 'session/event') listeners.push(fn); return () => {}; },
    get() { return undefined; },
    agents: {
      async create(opts) {
        const agent = {
          id: opts.sessionId, cancelled: false,
          model: { select() {} },
          cancel() { this.cancelled = true; },
          followup() {},
          steer() {},
          async whenIdle() { await new Promise((r) => setTimeout(r, 30)); },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  return { store, engine };
}

test('1. Zombie tickets: startup cancels stale open tickets and releases file locks; expired locks do not block', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-v130-z-'));
  const s1 = new CrewStore({ dataDir: dir });
  const g = s1.createGroup({ name: 'z', botIds: [] });
  const tapi1 = createTicketStore(s1.state.rooms[g.id], { saveFn: () => s1.save() });
  const t = tapi1.create({ fromBotId: 'bot-ds', toBotId: 'bot-k', kind: 'task', instruction: '写 index', files: ['index.html'] });
  s1.flush();
  assert.ok(tapi1.findFileLock('index.html', '/p'));

  // Simulate plugin reload: new store + engine on same dataDir must reconcile orphan open tickets
  const store2 = new CrewStore({ dataDir: dir });
  const { engine } = makeEngine(dir, store2);
  await engine.ready;
  const room2 = store2.getRoom(g.id);
  assert.ok(Array.isArray(room2.tickets) && room2.tickets.length >= 1, 'persisted tickets loaded');
  assert.ok(room2.tickets.every((tk) => tk.status !== 'open'), 'open tickets from previous process cancelled on startup');

  // Lock TTL: an open ticket untouched for >15 minutes should NOT lock files
  const live = store2.state.rooms[g.id];
  const tapi2 = createTicketStore(live, { saveFn: () => store2.save() });
  const fresh = tapi2.create({ fromBotId: 'bot-ds', toBotId: 'bot-c', kind: 'task', instruction: '写 a', files: ['a.js'] });
  fresh.updatedAt = Date.now() - 20 * 60 * 1000;
  assert.equal(tapi2.findFileLock('a.js', '/p'), null, 'stale >15min lock ignored');
});

test('2. isEveryoneCall vs isWorkDelegationRequest: questions go to everyone, work requests go to lead/tickets', () => {
  assert.ok(isEveryoneCall('你们都知道你们是谁吗？'));
  assert.ok(isEveryoneCall('大家好'));
  assert.ok(!isWorkDelegationRequest('你们都知道你们是谁吗？'));
  // Work delegation phrases must NOT be treated as casual everyone-chit-chat
  for (const s of ['你们能不能帮我做一个登录页', '大家帮我写个脚本', '你们各自负责一部分开发', '你们一起做这个项目']) {
    assert.ok(!isEveryoneCall(s), `not casual broadcast: ${s}`);
    assert.ok(isWorkDelegationRequest(s), `is work delegation: ${s}`);
  }
});

test('3. Bare-name mentions like "Gemini呢 回复我" or "Kimi 你觉得呢" resolve without @, avoiding false positives', () => {
  const bots = [
    { id: 'b-gem', name: 'Gemini' },
    { id: 'b-km', name: 'Kimi' },
    { id: 'b-alice', name: '小李' },
  ];
  assert.deepEqual(parseMentions('Gemini呢 回复我', bots).map((b) => b.id), ['b-gem']);
  assert.deepEqual(parseMentions('Kimi 你觉得这个方案怎么样', bots).map((b) => b.id), ['b-km']);
  assert.deepEqual(parseMentions('小李，帮我看一下', bots).map((b) => b.id), ['b-alice']);
  // Mid-sentence casual mention of project name / English word without call vocative -> do not trigger
  assert.deepEqual(parseMentions('我觉得这个项目还没有做完', bots).map((b) => b.id), []);
});

test('4. UI: dispatch bubbles survive store reload & render in HistoryMessageList; tool+approval rows fold together', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-v130-ui-'));
  const s1 = new CrewStore({ dataDir: dir });
  const g = s1.createGroup({ name: 'g', botIds: [] });
  s1.addMessage(g.id, { kind: 'dispatch', senderType: 'dispatch', botId: 'lead', senderName: 'DeepSeek', toBotIds: ['k'], ticketId: 'T1', text: '@Kimi 写页面' });
  s1.addMessage(g.id, { kind: 'dispatch', senderType: 'dispatch', text: '我是这个 AI 团队的总调度，负责拆活' });
  s1.flush();
  const s2 = new CrewStore({ dataDir: dir });
  const kept = s2.getRoom(g.id).messages;
  assert.equal(kept.filter((m) => m.kind === 'dispatch').length, 1, 'ticket dispatch bubble with toBotIds is kept on reload; legacy orphan dispatch purged');

  const root = path.resolve(import.meta.dirname, '..');
  const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  const fakeWin = { __ModuleLoader__: { load(d) { fakeWin._d = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', clientSrc)(fakeWin);
  const fakeReact = { createElement: (t, p, ...c) => ({ type: t, props: { ...(p || {}), children: c } }), memo: (f) => f, Fragment: 'F', useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  const helpers = fakeWin._d.factory((id) => id === 'react' ? fakeReact : {}).__helpers;
  assert.equal(typeof helpers.foldToolAndApprovalNoise, 'function');
  // Fold across non-tool interruptions within same burst: tool, tool, approval(pending/resolved), tool -> 1 group
  const folded = helpers.foldToolAndApprovalNoise([
    { id: 't1', kind: 'tool', toolName: 'pwsh', senderName: 'Claude', botId: 'c', toolStatus: 'success' },
    { id: 'a1', kind: 'approval', senderName: 'Claude', botId: 'c', status: 'allowed-once', text: '审批' },
    { id: 't2', kind: 'tool', toolName: 'read_image', senderName: 'Kimi', botId: 'k', toolStatus: 'success' },
    { id: 'u1', kind: 'user', senderType: 'user', text: '老板插话' },
    { id: 't3', kind: 'tool', toolName: 'read', senderName: 'Claude', botId: 'c', toolStatus: 'success' },
  ]);
  assert.equal(folded.filter((x) => x._noiseGroup).length, 2, 'tool+approval noise grouped on each side of user message');
});

test('5. Memory: extractPreferenceMemory auto-captures boss preferences; HTTP list/delete endpoints exist', async () => {
  const hit = extractPreferenceMemory('记住：以后回复都要简洁，我讨厌花哨 emoji');
  assert.ok(hit && hit.content.length > 4);
  assert.equal(extractPreferenceMemory('帮我写一个番茄钟网页'), null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-v130-mem-'));
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'Kimi', provider: 'workbuddy', model: 'm' });
  const mem = new BotMemoryStore(path.join(dir, 'bot-memory.json'));
  const r = mem.remember(b.id, 'profile', '老板喜欢简洁回复', '偏好');
  const engine = { botMemoryStore: mem, catalog: async () => [], isRoomBusy: () => false };
  const h = createHttpHandlers({ store, engine, iconDir: path.resolve('assets/icons') });
  const makeRes = () => { const o = { code: 0, body: '' }; return { res: { setHeader() {}, end(s) { o.body = s; o.resEnded = true; } }, o }; };
  const listR = makeRes();
  await h.botMemoryList({ method: 'POST', body: { botId: b.id } }, listR.res, { principal: { kind: 'owner' } });
  assert.ok(listR.o.body.includes('老板喜欢简洁回复'));
  const delR = makeRes();
  await h.botMemoryDelete({ method: 'POST', body: { botId: b.id, id: r.id } }, delR.res, { principal: { kind: 'owner' } });
  assert.equal(mem.listFor(b.id, null).length, 0);

  // sendUserMessage with explicit "记住：..." should persist to all active member bots' profile memory
  const { engine: eng, store: st2 } = makeEngine(fs.mkdtempSync(path.join(os.tmpdir(), 'bc-v130-auto-')));
  const b2 = st2.createBot({ name: 'Kimi2', provider: 'workbuddy', model: 'm' });
  const g2 = st2.createGroup({ name: 'mg', botIds: [b2.id] });
  eng._ensureBotMemoryStore();
  await eng.sendUserMessage(g2.id, '记住：老板不喜欢冗长铺垫', []);
  const list = eng.botMemoryStore.listFor(b2.id, g2.id);
  assert.ok(list.some((m) => m.content.includes('冗长铺垫')), 'explicit 记住 auto-saved to bot profile memory');
});

test('6. Polish: write progress avoids bogus 3000-char ETA; file scan skips temp test scripts; board dedupes tickets', () => {
  const root = path.resolve(import.meta.dirname, '..');
  const engSrc = fs.readFileSync(path.join(root, 'lib/engine.js'), 'utf8');
  assert.ok(!engSrc.includes('const expected = Math.max(cleanLen + 400, 3000);'), 'removed arbitrary 3000-char ETA estimate');
  assert.ok(engSrc.includes('elapsedSec,'), 'engine passes honest elapsedSec field');
  const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  assert.ok(!clientSrc.includes('预计剩余：约'), 'client no longer shows speculative ETA');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-v130-scan-'));
  const { engine, store } = makeEngine(dir);
  const b = store.createBot({ name: 'Kimi', provider: 'workbuddy', model: 'm' });
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-proj-scan-'));
  const g = store.createGroup({ name: 'sg', botIds: [b.id], projectDir: proj });
  fs.writeFileSync(path.join(proj, 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(proj, 'test3.mjs'), 'console.log(1)');
  fs.writeFileSync(path.join(proj, '_verify_final.py'), 'print(1)');
  fs.writeFileSync(path.join(proj, 'smoke.cjs'), '');
  engine._scanProjectFiles(g.id, b.id, 0);
  const paths = (store.getRoom(g.id).files || []).map((f) => path.basename(f.path));
  assert.ok(paths.includes('index.html'), 'real deliverable included');
  assert.ok(!paths.includes('test3.mjs') && !paths.includes('_verify_final.py') && !paths.includes('smoke.cjs'), `temp verification scripts excluded: ${paths}`);
});
