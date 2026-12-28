import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

test('File lock blocks non-owner writes via registered guard and manual kanban drag releases lock', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-lock-'));
  const store = new CrewStore({ dataDir: dir });
  const guardsBySession = [];
  const fakeCtx = {
    on() { return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        const guards = [];
        const tools = new Map();
        const tscope = { register(t) { tools.set(t.name, t); }, guard(g) { guards.push(g); }, restrict() {} };
        const scope = { get: (n) => n === 'agentPresets' ? { mount: async () => {} } : (n === 'tools' ? tscope : undefined), tools: tscope, systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        guardsBySession.push({ id: opts.sessionId, guards, tools });
        const agent = { id: opts.sessionId, model: { select() {} }, followup() {}, cancel() {}, async whenIdle() {} };
        return { agent, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const a = store.createBot({ name: 'AliceBot', provider: 'workbuddy', model: 'm1' });
  const b = store.createBot({ name: 'BobBot', provider: 'workbuddy', model: 'm2' });
  const room = store.createGroup({ name: '锁测试群', botIds: [a.id, b.id] });
  const projectDir = room.projectDir;

  await engine._ensureBotAgent(a, room.id, projectDir);
  await engine._ensureBotAgent(b, room.id, projectDir);

  // Alice gets an open ticket claiming src/app.js
  const api = engine._getTicketApi(room);
  const tk = api.create({ fromBotId: b.id, toBotId: a.id, kind: 'task', instruction: '写 app', files: ['src/app.js'] });

  // Bob's guard must DENY writing src/app.js
  const bobEntry = guardsBySession.find((g) => g.tools.size > 0 && g.tools.get('crew_handoff'));
  void bobEntry;
  const bobSessionGuards = guardsBySession[1].guards;
  const denial = bobSessionGuards.map((fn) => fn({ name: 'write', definition: { name: 'write' }, args: { file_path: path.join(projectDir, 'src', 'app.js') } })).find(Boolean);
  assert.ok(denial && denial.includes('AliceBot'), `Bob write denied with owner name, got: ${denial}`);

  // Alice's own guard allows writing her own locked file
  const aliceAllow = guardsBySession[0].guards.map((fn) => fn({ name: 'write', definition: { name: 'write' }, args: { file_path: path.join(projectDir, 'src', 'app.js') } })).find(Boolean);
  assert.equal(aliceAllow, undefined, 'Owner Alice is allowed to write her ticket file');

  // User manually marks linked kanban card as done -> ticket closes -> Bob can now write!
  const card = store.getRoom(room.id).tasks.find((t) => t.ticketId === tk.id);
  assert.ok(card, 'kanban card linked');
  store.updateTask(room.id, card.id, { status: 'done' });
  const afterCloseDenial = guardsBySession[1].guards.map((fn) => fn({ name: 'write', definition: { name: 'write' }, args: { file_path: path.join(projectDir, 'src', 'app.js') } })).find(Boolean);
  assert.equal(afterCloseDenial, undefined, 'After kanban done, file lock released and Bob can edit');

  // Re-lock and verify PRODUCTION shape `exec.arguments` (not exec.args) also blocks, including PTC path key
  api.create({ fromBotId: b.id, toBotId: a.id, kind: 'task', instruction: '写 app2', files: ['src/app.js'] });
  const prodDenial = guardsBySession[1].guards.map((fn) => fn({ name: 'edit', definition: { name: 'edit' }, arguments: { file_path: path.join(projectDir, 'src', 'app.js') } })).find(Boolean);
  assert.ok(prodDenial && prodDenial.includes('AliceBot'), 'Production exec.arguments is read by guard for file lock');
});
