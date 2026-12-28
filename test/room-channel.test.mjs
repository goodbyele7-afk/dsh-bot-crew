import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';
import { formatChannelEnvelope, buildCrewSayTool } from '../lib/room-channel.js';

test('store.addMessage assigns monotonically increasing room seq to every message', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-seq-'));
  const store = new CrewStore({ dataDir: dir });
  const a = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm' });
  const r = store.createGroup({ name: 'g', botIds: [a.id] });
  const m1 = store.addMessage(r.id, { kind: 'user', senderType: 'user', text: 'hello' });
  const m2 = store.addMessage(r.id, { kind: 'bot', botId: a.id, senderName: 'DeepSeek', text: 'hi' });
  assert.ok(m1.seq >= 1 && m2.seq > m1.seq, `seq must increase: ${m1.seq} < ${m2.seq}`);
});

test('formatChannelEnvelope marks boss, teammates, own messages, and broadcasts distinctly (not all user)', () => {
  const msgs = [
    { seq: 10, senderType: 'user', senderName: '你', text: '做个登录页' },
    { seq: 11, botId: 'bot-ds', senderName: 'DeepSeek', senderType: 'bot', kind: 'bot', text: '我负责分工' },
    { seq: 12, botId: 'bot-km', senderName: 'Kimi', senderType: 'bot', kind: 'bot', text: '收到，我来写页面' },
    { seq: 13, senderType: 'system', kind: 'system', text: 'Kimi 已认领工单 T1' },
  ];
  const out = formatChannelEnvelope(msgs, { id: 'bot-ds', name: 'DeepSeek' }, { roomTitle: '项目组' });
  assert.ok(out.includes('seq="10"') && out.includes('人类老板'), 'boss labeled');
  assert.ok(out.includes('你自己') && out.includes('DeepSeek'), 'own message marked as self');
  assert.ok(out.includes('队友') && out.includes('Kimi'), 'teammate labeled');
  assert.ok(out.includes('不是老板指令') || out.includes('非老板指令'), 'reminds bot teammate messages are NOT boss commands');
});

test('crew_say tool posts a room broadcast message visible to all and updates blackboard if requested', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-say-'));
  const store = new CrewStore({ dataDir: dir });
  const a = store.createBot({ name: 'Claude', brand: 'claude', provider: 'workbuddy', model: 'm' });
  const r = store.createGroup({ name: 'g', botIds: [a.id] });
  const say = buildCrewSayTool({
    selfBot: a,
    postMessage: (text, toName) => store.addMessage(r.id, { kind: 'bot', senderType: 'bot', botId: a.id, senderName: a.name, text: toName ? `@${toName} ${text}` : text }),
    writeBlackboard: (note) => store.updateGroup(r.id, { blackboard: note }),
  });
  assert.equal(say.name, 'crew_say');
  const res = say.execute({ text: '接口字段用 user_id 对齐', to: 'Kimi', blackboardNote: '登录接口字段统一使用 user_id' });
  assert.equal(res.ok, true);
  assert.ok(store.getRoom(r.id).messages.some((m) => m.text.includes('接口字段用 user_id 对齐')));
  assert.equal(store.getRoom(r.id).blackboard, '登录接口字段统一使用 user_id');
});

test('Live steer mid-run: when a teammate or boss posts while another bot is running tools, engine calls agent.steer to deliver it to next step', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-steer-'));
  const store = new CrewStore({ dataDir: dir });
  const steered = [];
  const fakeCtx = {
    on() { return () => {}; },
    get() { return undefined; },
    agents: {
      async create(opts) {
        const agent = {
          id: opts.sessionId, model: { select() {} }, cancel() {},
          followup(m) { this._msg = m; },
          steer(m) { steered.push({ sid: agent.id, text: m.content.filter((c) => c.type === 'text').map((c) => c.text).join('') }); },
          async whenIdle() {
            // Simulate bot doing a long tool turn: while running, boss/teammate posts in the room!
            await new Promise((r) => setTimeout(r, 40));
          },
        };
        return { agent, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  const a = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm1' });
  const b = store.createBot({ name: 'Kimi', brand: 'kimi', provider: 'workbuddy', model: 'm2' });
  const room = store.createGroup({ name: 'g', botIds: [a.id, b.id] });

  // Stub _runOneBotInRoom to simulate a bot A running a 150ms turn while another message arrives mid-run
  const origRun = engine._runOneBotInRoom.bind(engine);
  engine._runOneBotInRoom = async (rid, bot, promptText, members, info, st) => {
    const rec = await engine._ensureBotAgent(bot, rid, room.projectDir);
    const agent = rec.handle.agent;
    const runSid = String(agent.id);
    engine.activeRuns.set(runSid, { roomId: rid, botId: bot.id, lastText: '' });
    try {
      // While bot runs, human posts an urgent message to the room
      if (bot.id === a.id) {
        setTimeout(() => {
          // Do NOT call _steerActiveBots manually — store.addMessage alone must trigger live steer automatically
          store.addMessage(rid, { kind: 'user', senderType: 'user', text: '注意：样式改成暗色主题' });
        }, 20);
      }
      await new Promise((r) => setTimeout(r, 90));
      engine._onSessionEvent({ id: runSid }, { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '收到' }] } } });
    } finally {
      engine.activeRuns.delete(runSid);
    }
    return '收到';
  };

  await engine.sendUserMessage(room.id, '让 DeepSeek 先写个草稿', [a.id]);
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(steered.some((s) => s.sid && s.text.includes('暗色主题')), `active bot received live steer about dark theme, got: ${JSON.stringify(steered)}`);
});
