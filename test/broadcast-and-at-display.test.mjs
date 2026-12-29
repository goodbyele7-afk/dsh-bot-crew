import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

test('isEveryoneCall detects 大家/所有人/各位/你们/全员 prompts (even questions) so all bots reply together without handoff tickets', async () => {
  const { isEveryoneCall } = await import('../lib/member-names.js');
  assert.ok(isEveryoneCall('你们都知道你们是谁吗？'));
  assert.ok(isEveryoneCall('大家好！认识一下'));
  assert.ok(isEveryoneCall('各位报个到'));
  assert.ok(isEveryoneCall('所有人听好了，说下自己在哪'));
  assert.ok(!isEveryoneCall('帮我做一个番茄钟网页'));
  assert.ok(!isEveryoneCall('Kimi 你做一个登录页'));

  // Integration: everyone replies concurrently, NO dispatch tickets created
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-all-'));
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  const fakeCtx = {
    on(n, fn) { if (n === 'session/event') listeners.push(fn); return () => {}; },
    get() { return undefined; },
    agents: {
      async create(opts) {
        const botName = opts.agentOptions.model === 'm-ds' ? 'DeepSeek' : (opts.agentOptions.model === 'm-km' ? 'Kimi' : 'Claude');
        const agent = {
          id: opts.sessionId, model: { select() {} }, cancel() {}, lastText: '',
          followup() {
            setTimeout(() => { for (const fn of listeners) fn({ id: agent.id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: `我是${botName}` }] } } }); }, 20);
          },
          async whenIdle() { await new Promise((r) => setTimeout(r, 35)); },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm-ds' });
  const km = store.createBot({ name: 'Kimi', brand: 'kimi', provider: 'workbuddy', model: 'm-km' });
  const cl = store.createBot({ name: 'Claude', brand: 'claude', provider: 'workbuddy', model: 'm-cl' });
  const room = store.createGroup({ name: 'g', botIds: [ds.id, km.id, cl.id] });

  await engine.sendUserMessage(room.id, '你们都知道你们是谁吗？', []);
  const r = store.getRoom(room.id);
  const replies = r.messages.filter((m) => m.kind === 'bot').map((m) => m.senderName);
  assert.ok(replies.includes('DeepSeek') && replies.includes('Kimi') && replies.includes('Claude'), `all 3 bots reply together to 你们, got: ${JSON.stringify(replies)}`);
  assert.equal((r.tickets || []).length, 0, 'casual broadcast question creates NO handoff tickets');
  assert.ok(!r.messages.some((m) => m.kind === 'dispatch'), 'no dispatch card for casual question');
});

test('crew_handoff dispatch card carries toBotIds for @ display and clean message body (底层工单，外表 @)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-atcard-'));
  const store = new CrewStore({ dataDir: dir });
  const fakeCtx = { on() { return () => {}; }, get() { return undefined; }, agents: { async create() { return { agent: {}, async dispose() {} }; } } };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm-ds' });
  const km = store.createBot({ name: 'Kimi', brand: 'kimi', provider: 'workbuddy', model: 'm-km' });
  const grp = store.createGroup({ name: 'g', botIds: [ds.id, km.id] });

  // Trigger onEvent callback used by collab tools via session setup
  // Directly invoke internal addMessage structure by simulating handoff onEvent through _ensureBotAgent tool registration:
  let handoffDef = null;
  const fakeTools = { register: (t) => { if (t.name === 'crew_handoff') handoffDef = t; }, guard: () => {} };
  // Patch _ensureBotAgent setup ctx via agents.create mock that injects fakeTools
  fakeCtx.agents.create = async (opts) => {
    const scope = { get: (n) => n === 'agentPresets' ? { mount: async () => {} } : (n === 'tools' ? fakeTools : undefined), tools: fakeTools, systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
    if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
    return { agent: { id: opts.sessionId, model: { select() {} } }, async dispose() {} };
  };
  return engine._ensureBotAgent(ds, grp.id, store.getRoom(grp.id).projectDir).then(async () => {
    assert.ok(handoffDef, 'handoff tool registered');
    await handoffDef.execute({ to: 'Kimi', task: '写番茄钟计时模块 timer.js', summary: '实现计时模块', files: ['timer.js'] }, {});
    const msg = store.getRoom(grp.id).messages.filter((m) => m.kind === 'dispatch').pop();
    assert.ok(msg, 'dispatch message exists');
    assert.deepEqual(msg.toBotIds, [km.id], 'dispatch message carries toBotIds for @ chips');
    assert.ok(msg.text.startsWith(`@${km.name}`), `dispatch body starts with @Kimi like a natural message: ${msg.text}`);

    // client.js dispatch renderer no longer hardcodes '🧠 DeepSeek 总调度' card for ticket handoffs
    const clientSrc = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');
    assert.ok(clientSrc.includes('m.toBotIds'), 'client renders @ chips from toBotIds');
  });
});
