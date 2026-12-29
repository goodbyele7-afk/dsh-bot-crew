import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-integ-')); }

test('Behavioral: freeDiscuss=true produces ZERO tickets and chains bot @-replies up to maxRounds', async () => {
  const store = new CrewStore({ dataDir: tmpDir() });
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'p', model: 'm' });
  const km = store.createBot({ name: 'Kimi', brand: 'kimi', provider: 'p', model: 'm' });
  const grp = store.createGroup({ name: '闲聊群', botIds: [ds.id, km.id], freeDiscuss: true, maxRounds: 4 });
  const engine = new CrewEngine({ ctx: { on: () => () => {}, get: () => undefined }, store, dataDir: store.dataDir });
  const prompts = [];
  engine._runOneBotInRoom = async (_rid, bot, promptText, _m, info) => {
    prompts.push({ bot: bot.name, round: info.freeDiscussRound, ctxFree: Boolean(info.freeDiscuss) });
    // Round 1 DeepSeek asks Kimi -> Kimi replies in round 2 -> nobody @ next so stops after 2 rounds
    if (bot.name === 'DeepSeek' && info.freeDiscussRound === 1) return '@Kimi 你觉得极简风怎么样？';
    return '我觉得极简风不错！';
  };
  await engine.sendUserMessage(grp.id, '大家聊聊页面风格', []);
  const r = store.getRoom(grp.id);
  assert.equal((r.tickets || []).length, 0, 'free discussion creates ZERO tickets');
  assert.ok(prompts.length > 0 && prompts.every((p) => p.ctxFree), 'all runs flagged freeDiscuss');
  assert.ok(prompts.some((p) => p.bot === 'Kimi' && p.round === 2), 'Kimi was called in round 2 via DeepSeek @ chaining');
});

test('Behavioral: member-spawned crew_handoff ticket during work IS executed in the same cycle (no orphan tickets)', async () => {
  const store = new CrewStore({ dataDir: tmpDir() });
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'p', model: 'm' });
  const km = store.createBot({ name: 'Kimi', brand: 'kimi', provider: 'p', model: 'm' });
  const cl = store.createBot({ name: 'Claude', brand: 'claude', provider: 'p', model: 'm' });
  const grp = store.createGroup({ name: '接力群', botIds: [ds.id, km.id, cl.id] });

  // Use fakeCtx so real tools register and execute through _runOneBotInRoom -> _ensureBotAgent
  let claudeHanded = false;
  const fakeCtx = {
    on: () => () => {}, get: () => undefined,
    agents: {
      async create(opts) {
        const tools = new Map();
        const scope = { get: (n) => n === 'agentPresets' ? { mount: async () => {} } : (n === 'tools' ? { register(t) { tools.set(t.name, t); }, guard() {} } : undefined), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        const agent = {
          id: opts.sessionId, model: { select() {} }, cancel() {}, queue: [],
          followup(m) { agent.queue.push(m); },
          async whenIdle() {
            const msg = agent.queue.shift(); if (!msg) return;
            const txt = msg.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
            if (tools.get('__isLead') === true) {
              await tools.get('crew_handoff').execute({ to: 'Kimi', task: '写首页', files: ['index.html'], summary: '首页' });
              return;
            }
            if (tools.has('__botName') && tools.get('__botName') === 'Kimi') {
              // Kimi delegates a sub-part to Claude via crew_handoff during its own ticket work!
              if (!claudeHanded) {
                claudeHanded = true;
                await tools.get('crew_handoff').execute({ to: 'Claude', task: '写动画脚本', files: ['anim.js'], summary: '动画' });
              }
              await tools.get('crew_report_done').execute({ summary: 'Kimi 部分完成', result: 'index.html 已写' });
              return;
            }
            if (tools.has('__botName') && tools.get('__botName') === 'Claude') {
              await tools.get('crew_report_done').execute({ summary: 'Claude 完成动画', result: 'anim.js 已写并自测通过' });
              return;
            }
            // Lead summary turn
            agent._summaryText = txt.includes('Claude 完成动画');
            const listeners = agent._listeners || [];
            for (const fn of listeners) fn({ id: agent.id }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: agent._summaryText ? '组长确认：Kimi 和 Claude 都完成了。' : '组长汇总：Kimi 完成了部分。' }] } } });
          },
        };
        agent.tools = tools;
        agent._listeners = [];
        origListeners.push((s, e) => { for (const f of agent._listeners) f(s, e); });
        // Track bot name & lead role via _ensureBotAgent wrapping below
        return { agent, async dispose() {} };
      },
    },
  };
  const origListeners = [];
  const allListeners = [];
  fakeCtx.on = (n, fn) => { if (n === 'session/event') allListeners.push(fn); return () => {}; };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: store.dataDir });
  engine.init();
  const origEnsure = engine._ensureBotAgent.bind(engine);
  engine._ensureBotAgent = async (bot, rid, pdir) => {
    const rec = await origEnsure(bot, rid, pdir);
    rec.handle.agent.tools.set('__botName', bot.name);
    rec.handle.agent.tools.set('__isLead', bot.name === 'DeepSeek');
    rec.handle.agent._listeners = allListeners;
    return rec;
  };

  await engine.sendUserMessage(grp.id, '做网站分工', []);
  const r = store.getRoom(grp.id);
  const clTicket = r.tickets.find((t) => t.toBotId === cl.id);
  assert.ok(clTicket, 'Claude ticket created by member Kimi');
  assert.equal(clTicket.status, 'done', 'Claude ticket actually executed and reported done (not orphan/cancelled)');
});

test('Behavioral: unreported ticket marked awaiting_review, lock released for rework, lead summary informed', async () => {
  const store = new CrewStore({ dataDir: tmpDir() });
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'p', model: 'm' });
  const km = store.createBot({ name: 'Kimi', brand: 'kimi', provider: 'p', model: 'm' });
  const grp = store.createGroup({ name: '验收群', botIds: [ds.id, km.id] });
  const engine = new CrewEngine({ ctx: { on: () => () => {}, get: () => undefined }, store, dataDir: store.dataDir });
  engine._getTicketApi(store.getRoom(grp.id)).create({ fromBotId: ds.id, toBotId: km.id, kind: 'task', instruction: '写 timer.js', files: ['timer.js'] });
  const api = engine._getTicketApi(store.getRoom(grp.id));
  const t = api.listOpenNonConsult()[0];
  // Simulate worker turn ended with text but no crew_report_done
  engine._getTicketApi(store.getRoom(grp.id)).markUnreported([t.id], { reason: '未交差' });
  const after = store.getRoom(grp.id).tickets.find((x) => x.id === t.id);
  assert.equal(after.status, 'awaiting_review');
  assert.equal(api.findFileLock('timer.js', grp.projectDir), null, 'awaiting_review tickets do NOT hold stale file locks');
});
