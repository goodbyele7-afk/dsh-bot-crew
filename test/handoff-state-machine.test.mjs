import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

// Programmable fake agent runtime that exposes registered tools & guard to test scripts
function makeSimRuntime(script) {
  const sessions = new Map();
  const fakeCtx = {
    on() { return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        const tools = new Map();
        const guards = [];
        let restrictFilter = null;
        const toolScope = {
          register(t) { tools.set(t.name, t); return () => tools.delete(t.name); },
          guard(g) { guards.push(g); return () => { const i = guards.indexOf(g); if (i >= 0) guards.splice(i, 1); }; },
          restrict(f) { restrictFilter = f; return () => { restrictFilter = null; }; },
          getAll() { return [...tools.values()]; },
        };
        const scope = {
          get: (n) => {
            if (n === 'agentPresets') return { mount: async () => {} };
            if (n === 'tools') return toolScope;
            return undefined;
          },
          tools: toolScope,
          systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} },
        };
        const session = {
          id: opts.sessionId,
          meta: opts.meta || {},
          tools, guards, scope,
          get restrictFilter() { return restrictFilter; },
          prompts: [],
          lastText: '',
          cancelledByHandoff: false,
          runQueue: [],
          append() {},
          model: { select() {} },
          followup(m) { this.prompts.push(m); this.runQueue.push(m); },
          cancel() { this.cancelledByHandoff = true; },
          async whenIdle() {
            const msg = this.runQueue.shift();
            const promptText = msg.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
            if (script) await script(session, promptText);
            if (this.lastText) {
              // Simulate bot message via engine's session event flow or let mock append assistant event
            }
          },
        };
        if (opts.setup) await opts.setup(scope, session);
        sessions.set(session.id, session);
        return { agent: session, async dispose() {} };
      },
    },
  };
  return { fakeCtx, sessions };
}

function setupEngine(script) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ho-'));
  const store = new CrewStore({ dataDir: dir });
  const { fakeCtx, sessions } = makeSimRuntime(script);
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  // Feed assistant messages into activeRuns like real host session events do
  for (const s of sessions.values()) void s;
  const origCreate = fakeCtx.agents.create;
  fakeCtx.agents.create = async (opts) => {
    const h = await origCreate(opts);
    const agent = h.agent;
    const origWhenIdle = agent.whenIdle.bind(agent);
    agent.whenIdle = async () => {
      await origWhenIdle();
      // Simulate host emitting assistant/message into engine._onSessionEvent
      if (agent.lastText) {
        engine._onSessionEvent({ id: String(agent.id) }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: agent.lastText }] } } });
      }
    };
    return h;
  };
  return { engine, store, sessions };
}

test('Lead calls crew_handoff -> cycle stops lead, locks files, runs assigned members, auto-wakes lead to summarize', async () => {
  const calledTools = [];
  const { engine, store, sessions } = setupEngine(async (s, promptText) => {
    const botId = s.id; // mapped below by name in prompt
    void botId;
    // Distinguish role by tool availability or prompt contents
    const handoffTool = s.tools.get('crew_handoff');
    const reportTool = s.tools.get('crew_report_done');
    if (!handoffTool || !reportTool) throw new Error('collab tools must be registered in bot scope');

    if (promptText.includes('成员交差汇总') || promptText.includes('请汇总')) {
      s.lastText = '最终汇总：前后端都已完成并验收通过。';
      return;
    }
    if (s.tools.get('__role')?.isLead) {
      // Lead tries to write a file AFTER calling handoff -> must be blocked by guard!
      const res = await handoffTool.execute({ to: 'Kimi', task: '写登录页 index.html', files: ['index.html'], summary: '做登录页' }, {});
      calledTools.push({ role: 'lead', tool: 'crew_handoff', res });
      // Guard must now block write:
      const denial = s.guards.map((g) => g({ name: 'write', definition: { name: 'write' }, args: { file_path: 'index.html' } })).find(Boolean);
      calledTools.push({ role: 'lead', guardAfterHandoffDenied: Boolean(denial) });
      s.lastText = '好的，已把登录页派给 Kimi，我来协调。';
      return;
    }
    // Member Kimi executes task
    const reportRes = await reportTool.execute({ summary: '完成登录页', result: '已写好 index.html' }, {});
    calledTools.push({ role: 'kimi', tool: 'crew_report_done', reportRes });
    s.lastText = '登录页写好了！';
  });

  // Tag roles via mark on session creation by patching _ensureBotAgent
  const origEnsure = engine._ensureBotAgent.bind(engine);
  engine._ensureBotAgent = async (bot, roomId, projectDir) => {
    const rec = await origEnsure(bot, roomId, projectDir);
    rec.handle.agent.tools.set('__role', { isLead: bot.brand === 'deepseek' });
    return rec;
  };

  store.seedDefaultBots([]); const ds = store.listBots().find((b) => b.brand === 'deepseek');
  const kimi = store.listBots().find((b) => b.brand === 'kimi');
  // Ensure bound models to bypass provider guard
  store.updateBot(ds.id, { provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
  store.updateBot(kimi.id, { provider: 'workbuddy', model: 'kimi-k3.2-flash' });

  // Create a group with ONLY DeepSeek and Kimi so other seeded bots don't interfere
  const grp = store.createGroup({ title: '测试派活组', botIds: [ds.id, kimi.id] });

  await engine.sendUserMessage(grp.id, '帮我做一个登录页，让团队一起分工做', []);

  const handoffCall = calledTools.find((c) => c.tool === 'crew_handoff');
  assert.ok(handoffCall, 'lead actually invoked crew_handoff tool');
  assert.ok(calledTools.some((c) => c.guardAfterHandoffDenied), 'guard blocks lead from writing after handoff');
  assert.ok(calledTools.some((c) => c.tool === 'crew_report_done'), 'Kimi ran and reported done');

  const roomAfter = store.getRoom(grp.id);
  const tickets = roomAfter.tickets || [];
  assert.ok(tickets.some((t) => t.toBotId === kimi.id && t.status === 'done'), 'Kimi ticket is done');
  assert.ok(!roomAfter.tickets.some((t) => t.status === 'open' && t.kind !== 'consult'), 'no open tickets left stuck');

  const botMsgs = roomAfter.messages.filter((m) => m.kind === 'bot').map((m) => `${m.botId}: ${m.text}`);
  assert.ok(botMsgs.some((m) => m.includes('最终汇总：前后端都已完成')), `lead final summary posted to chat: ${JSON.stringify(botMsgs)}`);
  // Check kanban synced to done
  assert.ok((roomAfter.tasks || []).some((t) => t.ticketId && t.status === 'done'), 'kanban task synced to done');
});

test('Casual chat without handoff stays simple: lead answers directly, zero tickets, zero kanban cards', async () => {
  const { engine, store } = setupEngine(async (s, promptText) => {
    const isLead = s.tools.get('__role')?.isLead;
    assert.ok(isLead, 'only lead should speak for casual greeting');
    s.lastText = '你好呀！今天想一起搞点什么？';
  });
  const origEnsure = engine._ensureBotAgent.bind(engine);
  engine._ensureBotAgent = async (bot, roomId, projectDir) => {
    const rec = await origEnsure(bot, roomId, projectDir);
    rec.handle.agent.tools.set('__role', { isLead: bot.brand === 'deepseek' });
    return rec;
  };
  store.seedDefaultBots([]); const ds = store.listBots().find((b) => b.brand === 'deepseek');
  store.updateBot(ds.id, { provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
  const grp = store.createGroup({ title: '闲聊组', botIds: [ds.id] });
  await engine.sendUserMessage(grp.id, '你好', []);
  const r = store.getRoom(grp.id);
  assert.equal((r.tickets || []).length, 0, 'no tickets created for casual chat');
  assert.equal((r.tasks || []).length, 0, 'no kanban cards created for casual chat');
  assert.ok(r.messages.some((m) => m.kind === 'bot' && m.text.includes('你好呀')));
});

test('Member forgetting crew_report_done is auto-closed at turn end so lead never hangs forever', async () => {
  const { engine, store } = setupEngine(async (s, promptText) => {
    const isLead = s.tools.get('__role')?.isLead;
    const handoffTool = s.tools.get('crew_handoff');
    if (isLead && !promptText.includes('成员交差汇总') && !promptText.includes('请汇总')) {
      await handoffTool.execute({ to: 'Kimi', task: '整理笔记', summary: '整理' }, {});
      s.lastText = '已派给 Kimi。';
      return;
    }
    if (!isLead) { s.lastText = '我凭文字交差：笔记整理好了。'; return; } // never calls report_done!
    s.lastText = '收到，全部完成！';
  });
  const origEnsure = engine._ensureBotAgent.bind(engine);
  engine._ensureBotAgent = async (bot, roomId, projectDir) => {
    const rec = await origEnsure(bot, roomId, projectDir);
    rec.handle.agent.tools.set('__role', { isLead: bot.brand === 'deepseek' });
    return rec;
  };
  store.seedDefaultBots([]); const ds = store.listBots().find((b) => b.brand === 'deepseek');
  const kimi = store.listBots().find((b) => b.brand === 'kimi');
  store.updateBot(ds.id, { provider: 'workbuddy', model: 'ds' });
  store.updateBot(kimi.id, { provider: 'workbuddy', model: 'kimi' });
  const grp = store.createGroup({ title: '忘交差测试', botIds: [ds.id, kimi.id] });
  await engine.sendUserMessage(grp.id, '整理一下笔记', []);
  const r = store.getRoom(grp.id);
  assert.ok((r.tickets || []).every((t) => t.status !== 'open'), 'forgotten tickets leave open state so lead never hangs');
  assert.ok((r.tickets || []).some((t) => t.status === 'awaiting_review'), 'forgotten tickets marked awaiting_review instead of fake done');
  assert.ok(r.messages.some((m) => m.text === '收到，全部完成！'), 'lead still woken up and summarized (told honestly which are unverified)');
});


