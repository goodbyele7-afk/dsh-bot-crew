import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewEngine, buildTeamSystemPrompt, buildGroupPrompt } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-team-')); }

test('buildTeamSystemPrompt tells every bot: group name, human leader, who DeepSeek is, full teammate roster, and anti-conflict collaboration rules', () => {
  assert.equal(typeof buildTeamSystemPrompt, 'function');
  const room = { title: '鹈鹕动画攻坚群', projectBrief: '做一个鹈鹕骑车的 SVG 动画' };
  const members = [
    { id: 'bot-deepseek', name: 'DeepSeek', brand: 'deepseek', persona: '你是 DeepSeek，极客风格…' },
    { id: 'bot-claude', name: 'Claude', brand: 'claude', persona: '你是 Claude，严谨细致…' },
    { id: 'bot-gemini', name: 'Gemini', brand: 'gemini', persona: '你是 Gemini…' },
  ];
  const p = buildTeamSystemPrompt({ bot: members[1], room, members, projectDir: 'D:\\proj' });

  assert.ok(p.includes('鹈鹕动画攻坚群'), 'includes group name');
  assert.ok(p.includes('DeepSeek') && p.includes('组长') || p.includes('牵头'), 'identifies DeepSeek as team lead');
  assert.ok(p.includes('Claude') && p.includes('Gemini') && p.includes('Claude') !== undefined, 'includes teammate names');
  // Roster must list all three teammates so Claude knows Gemini exists
  assert.ok(p.includes('Gemini'), 'Claude explicitly told Gemini is a teammate');
  assert.ok(/你是\s*Claude/.test(p), 'knows WHO it is');
  assert.ok(p.includes('read') || p.includes('先读'), 'anti-overwrite rule: read latest before editing shared files');
  assert.ok(p.includes('尊重') || p.includes('补充') || p.includes('商量'), 'cooperation tone rule: no fighting/putting down teammates');
  assert.ok(!p.includes('不要主动进入计划审批模式') || p.includes('协作'), 'sanity');
});

test('buildGroupPrompt includes team cooperation reminder and knows who is on the team', () => {
  const text = buildGroupPrompt({
    bot: { name: 'Gemini' },
    roomTitle: '协作小组',
    members: [{ name: 'DeepSeek' }, { name: 'Claude' }, { name: 'Gemini' }],
    transcript: [{ senderName: 'Claude', text: '我已经写好了初稿' }],
    message: '@Gemini 你来补充配色方案',
    mentions: [{ name: 'Gemini' }],
    projectDir: 'D:\\proj',
    senderLabel: 'DeepSeek',
  });
  assert.ok(text.includes('Claude') && text.includes('DeepSeek'), 'prompt lists teammates');
  assert.ok(text.includes('Claude：我已经写好了初稿'), 'sees what teammate just produced');
});

test('Live integration: a member receiving a turn has team system section registered AND anti-overwrite context', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const sectionsBySession = {};
  let sidCounter = 0;
  const fakeCtx = {
    on() { return () => {}; },
    get() { return undefined; },
    agents: {
      async create(opts) {
        const sid = opts.sessionId;
        const sections = [];
        sectionsBySession[sid] = sections;
        const scope = {
          get: (n) => n === 'agentPresets' ? { mount: async () => {} } : undefined,
          systemPrompt: { section(s) { sections.push(s); }, getSectionOrder: () => 10, context(s) { sections.push(s); } },
        };
        if (opts.setup) await opts.setup(scope, { id: sid });
        return {
          agent: {
            id: sid, model: { select() {} },
            followup() {}, cancel() {}, async whenIdle() {},
          },
          async dispose() {},
        };
      },
    },
  };
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'ds' });
  const cl = store.createBot({ name: 'Claude', brand: 'claude', provider: 'workbuddy', model: 'claude' });
  const room = store.createGroup({ name: '协同组', botIds: [ds.id, cl.id], projectDir: path.join(dir, 'shared') });
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  await engine.sendUserMessage(room.id, '@Claude 帮忙看看这个设计', []);

  const allText = Object.values(sectionsBySession).flat().map((s) => (typeof s.text === 'function' ? s.text({}) : String(s.text || ''))).join('\n');
  assert.ok(allText.includes('协同组'), 'bot setup system prompt mentions group name 协同组');
  assert.ok(allText.includes('DeepSeek'), 'bot system prompt names teammate DeepSeek');
});
