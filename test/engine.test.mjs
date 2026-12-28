import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewEngine, buildGroupPrompt } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bot-crew-eng-'));
}

function makeFakeAgentRuntime(handlers = {}) {
  const created = [];
  const agentMap = new Map();
  const ctx = {
    systemPrompt: {
      section(s) { ctx.lastSection = s; (ctx.sections = ctx.sections || []).push(s); },
      context(s) { (ctx.sections = ctx.sections || []).push(s); },
    },
    get(name) { return name === 'tools' ? { restrict() {} } : undefined; },
  };
  const setupScope = {
    systemPrompt: {
      section(s) { ctx.lastSection = s; (ctx.sections = ctx.sections || []).push(s); },
      context(s) { (ctx.sections = ctx.sections || []).push(s); },
      getSectionOrder() { return 10; },
    },
    get(name) {
      if (name === 'agentPresets') return { mount: async (_c, id) => { (ctx.presetCalls = ctx.presetCalls || []).push(id); } };
      return undefined;
    },
    tools: { restrict() {} },
  };
  const fakeCtx = setupScope;
  const agents = {
    async create(opts) {
      const id = opts.sessionId || `bot-sess-${created.length + 1}`;
      const calls = [];
      const agent = {
        id,
        status: 'idle',
        options: opts.agentOptions || {},
        ctx: fakeCtx,
        session: { id, append(ev, data) { (agent.appended = agent.appended || []).push([ev, data]); } },
        model: {
          select(sel) { agent.selected = sel; },
          current() { return agent.selected || opts.agentOptions; },
        },
        followup(msg) { calls.push(msg); agent.calls = calls; },
        cancel() { agent.cancelled = true; },
        async whenIdle() {
          if (handlers.onRun) await handlers.onRun({ id, agent, promptText: calls[calls.length - 1]?.content?.map((c) => c.text || '').join('') || '' });
        },
        ctx: fakeCtx,
      };
      // Populate optional preset mount in setup
      const presetCalls = [];
      ctx.presetCalls = presetCalls;
      if (opts.setup) {
        await opts.setup(setupScope, agent);
      }
      agent.presetCalls = presetCalls;
      created.push({ id, agent, opts });
      agentMap.set(id, agent);
      return { agent, async dispose() { agent.disposed = true; agentMap.delete(id); } };
    },
    get(id) { return agentMap.get(String(id)); },
  };

  const listeners = [];
  const approvals = [];
  const fakeHostCtx = {
    agents,
    on(name, fn, opts) {
      listeners.push({ name, fn, opts });
      return () => {};
    },
    approval: { setPolicy() {} },
  };
  return {
    ctx: fakeHostCtx,
    created,
    listeners,
    emitSessionEvent(session, event) {
      for (const l of listeners.filter((x) => x.name === 'session/event')) l.fn(session, event);
    },
    emitStream(sid, frame) {
      const ag = agentMap.get(sid);
      for (const l of listeners.filter((x) => x.name === 'agent/assistant-stream')) l.fn({ agent: ag, frame });
    },
    async triggerApproval(req) {
      // Simulate waterfall over registered approval/request listeners; fallback = remote UI ('next')
      const chain = [...listeners.filter((x) => x.name === 'approval/request')].sort((a, b) => (b.opts?.prepend ? 1 : 0) - (a.opts?.prepend ? 1 : 0));
      let idx = -1;
      const next = async () => {
        idx += 1;
        if (idx < chain.length) return chain[idx].fn(req, next);
        approvals.push(req);
        return 'remote-default';
      };
      const result = await next();
      return { result, delegatedCount: approvals.length };
    },
  };
}

test('buildGroupPrompt includes speaker names, persona identity and recent group context', () => {
  const prompt = buildGroupPrompt({
    bot: { name: 'DeepSeek' },
    roomTitle: '攻坚群',
    members: [{ name: 'DeepSeek' }, { name: 'Claude' }],
    transcript: [{ senderType: 'user', senderName: '你', text: '做个计算器' }, { senderType: 'bot', senderName: 'Claude', text: '我提议用 TS 写' }],
    message: 'DeepSeek 你负责核心逻辑',
    mentions: [{ name: 'DeepSeek' }],
  });
  assert.ok(prompt.includes('做个计算器') && prompt.includes('我提议用 TS 写'), 'includes transcript');
  assert.ok(prompt.includes('Claude'), 'lists group member names so @mentions work');
  assert.ok(prompt.includes('DeepSeek 你负责核心逻辑'), 'includes triggering instruction');
});

test('bot runtime mounts standard preset with ALL tools (no tool restriction) and custom persona section', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeFakeAgentRuntime();
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init();
  await engine.ready;

  const bot = store.createBot({ name: '全能工', provider: 'hua', model: 'claude-sonnet-5-5-thinking', persona: '你是执行专员', toolsEnabled: true });
  const dm = store.openDirectRoom(bot.id);
  await engine.sendUserMessage(dm.id, '你好', []);
  await new Promise((r) => setTimeout(r, 50));

  const liveEntry = rt.created.at(-1);
  assert.ok(liveEntry.opts.meta?.origin === 'side', 'session origin is side so hidden from main sidebar');
  assert.deepEqual(liveEntry.agent.presetCalls, ['ptc'], 'default bot mounts ptc preset');
  assert.ok(liveEntry.opts.agentOptions.provider === 'hua');

  // cordis preset when selected
  const corBot = store.createBot({ name: '创造者', provider: 'hua', model: 'claude-sonnet-5-5-thinking', preset: 'cordis' });
  await engine.sendUserMessage(store.openDirectRoom(corBot.id).id, '聊', []);
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(rt.created.at(-1).agent.presetCalls, ['cordis'], 'preset=cordis mounts cordis creation preset');
});

test('group working directory is shared with every bot agent (project collaboration)', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir, workRoot: 'D:\\dsh-workspaces\\test-proj' });
  const rt = makeFakeAgentRuntime();
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init();
  await engine.ready;

  const a = store.createBot({ name: '甲', provider: 'hua', model: 'claude-sonnet-5-5-thinking' });
  const b = store.createBot({ name: '乙', provider: 'hua', model: 'claude-sonnet-5-5-thinking' });
  const room = store.createGroup({ name: '共建项目', botIds: [a.id, b.id], projectDir: 'D:\\dsh-workspaces\\test-proj\\proj-1' });
  await engine.sendUserMessage(room.id, '一起看下目录', []);
  await new Promise((r) => setTimeout(r, 60));
  const cwds = rt.created.map((x) => x.opts.meta?.cwd);
  assert.ok(cwds.includes('D:\\dsh-workspaces\\test-proj\\proj-1'), `bots run inside shared group projectDir, got ${JSON.stringify(cwds)}`);
  // Also injected workspace path into runtime context so they know where files are
  assert.ok(rt.created.every((x) => {
    const allText = [];
    // Re-collect sections recorded on ctx from this setup via prompt check below
    return (x.agent.calls || []).every((c) => String(c.content?.map((b) => b.text).join('')).includes('D:\\dsh-workspaces\\test-proj\\proj-1'));
  }), 'every bot prompt explicitly states shared projectDir');
});

test('in-group approvals are exclusive (never delegated to native input box), answerable and idempotent', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeFakeAgentRuntime();
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init();
  await engine.ready;

  const bot = store.createBot({ name: '工具手', provider: 'hua', model: 'claude-sonnet-5-5-thinking', toolsEnabled: true });
  const dm = store.openDirectRoom(bot.id);
  const dmPromise = engine.sendUserMessage(dm.id, '跑个测试', []);
  await new Promise((r) => setTimeout(r, 30));

  // Fake a session approval originating from our bot session (looked up by room-specific handle)
  const botSessId = engine.handles.get(`${bot.id}::${dm.id}`)?.sessionId;
  assert.ok(botSessId, 'room-specific bot agent exists');
  const botAgent = rt.ctx.agents.get(botSessId);
  const req = { agent: botAgent, toolName: 'pwsh', callId: 'call-1', reason: '运行 npm test', signal: undefined };
  const p1 = rt.triggerApproval(req);
  await new Promise((r) => setTimeout(r, 20));

  const room = store.getRoom(dm.id);
  const approvalMsg = room.messages.find((m) => m.kind === 'approval');
  assert.ok(approvalMsg, 'approval card appended into chat room');
  assert.equal(approvalMsg.status, 'pending');
  assert.equal(approvalMsg.toolName, 'pwsh');

  // Approve it from group UI
  const ok = engine.answerApproval(approvalMsg.id, 'allowed-once');
  assert.equal(ok, true);
  const res1 = await p1;
  assert.equal(res1.result, 'allowed-once');
  assert.equal(res1.delegatedCount, 0, 'NEVER delegated next() to input box / native modal');
  assert.equal(store.getRoom(dm.id).messages.find((m) => m.id === approvalMsg.id).status, 'allowed-once');
  assert.equal(engine.answerApproval(approvalMsg.id, 'rejected'), false, 'second decision is rejected idempotently');

  // Non-bot session delegates normally via next()
  const otherRes = await rt.triggerApproval({ agent: { id: 'normal-human-session' }, toolName: 'read' });
  assert.equal(otherRes.delegatedCount, 1, 'non-bot approvals pass through to native UI');
  await dmPromise;
});

test('live streaming text deltas reach room drafts and tools activity is summarized and secret-redacted', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  let draftCheckedDuringRun = false;
  let toolSawDraftText = '';
  const rt = makeFakeAgentRuntime({
    onRun: async ({ id }) => {
      const fakeSession = rt.ctx.agents.get(id).session;
      rt.emitStream(id, { type: 'chunk', attemptId: 't1', chunk: { type: 'text-delta', index: 0, text: '正在写' } });
      draftCheckedDuringRun = store.listRooms().flatMap((r) => r.drafts).some((d) => d.text === '正在写');
      rt.emitSessionEvent(fakeSession, { type: 'tool/call', data: { callId: 'c1', name: 'write', arguments: '{"path":"a.txt","api_key":"sk-supersecret123456"}' } });
      rt.emitSessionEvent(fakeSession, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '最终回复全文' }] } } });
    },
  });
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init();
  await engine.ready;
  const bot = store.createBot({ name: '流式Bot', provider: 'hua', model: 'claude-sonnet-5-5-thinking' });
  const dm = store.openDirectRoom(bot.id);

  await engine.sendUserMessage(dm.id, '开始流式', []);
  await new Promise((r) => setTimeout(r, 20));
  const finalRoom = store.getRoom(dm.id);
  assert.equal(draftCheckedDuringRun, true, 'live draft was visible during streaming');
  assert.equal(finalRoom.drafts.length, 0, 'draft cleared after message committed');
  assert.ok(finalRoom.messages.some((m) => m.kind === 'bot' && m.text === '最终回复全文'));
  const toolMsg = finalRoom.messages.find((m) => m.kind === 'tool');
  assert.ok(toolMsg, 'tool call recorded');
  assert.ok(!JSON.stringify(toolMsg).includes('sk-supersecret123456'), 'API keys are redacted in tool summaries');
});

test('multi-step tool turn coalesces intermediate and final assistant texts into ONE clean bot message', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeFakeAgentRuntime({
    onRun: async ({ id }) => {
      const sess = rt.ctx.agents.get(id).session;
      rt.emitSessionEvent(sess, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '我先看一下文件。' }, { type: 'tool-call', id: 't1', name: 'read', arguments: '{}' }] } } });
      rt.emitSessionEvent(sess, { type: 'tool/result', data: { message: { content: [{ type: 'text', text: 'file body' }] } } });
      rt.emitSessionEvent(sess, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '看完文件了，结论如下：一切正常。' }] } } });
    },
  });
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init();
  await engine.ready;
  const bot = store.createBot({ name: '干活Bot', provider: 'hua', model: 'claude-sonnet-5-5-thinking' });
  const dm = store.openDirectRoom(bot.id);
  await engine.sendUserMessage(dm.id, '检查一下', []);
  await new Promise((r) => setTimeout(r, 20));

  const botMsgs = store.getRoom(dm.id).messages.filter((m) => m.kind === 'bot');
  assert.equal(botMsgs.length, 1, 'multi-step tool turn produces exactly ONE bot message in chat, not fragmented bubbles');
  assert.ok(botMsgs[0].text.includes('结论如下'), 'contains final conclusion');
  assert.ok(!botMsgs[0].text.includes('我先看一下文件'), 'drops transient tool- preamble chatter');
});

test('PTC mode sub-tool dispatches (tool/ptc-dispatch) are visible in group tool feed', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const rt = makeFakeAgentRuntime({
    onRun: async ({ agent }) => {
      rt.emitSessionEvent(agent.session, { type: 'tool/ptc-dispatch', data: { subCallId: 's1', name: 'pwsh', arguments: '{"command":"npm test"}', isError: false } });
      rt.emitSessionEvent(agent.session, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '测试全部通过' }] } } });
    },
  });
  const engine = new CrewEngine({ ctx: rt.ctx, store, dataDir: dir });
  engine.init();
  await engine.ready;
  const bot = store.createBot({ name: 'PTC手', provider: 'hua', model: 'claude-sonnet-5-5-thinking', preset: 'ptc' });
  await engine.sendUserMessage(store.openDirectRoom(bot.id).id, '跑测试', []);
  await new Promise((r) => setTimeout(r, 20));
  const tools = store.getRoom(store.openDirectRoom(bot.id).id).messages.filter((m) => m.kind === 'tool');
  assert.ok(tools.some((m) => m.toolName === 'pwsh' && m.text.includes('npm test')), 'ptc sub-dispatch command shown in tool feed');
});

