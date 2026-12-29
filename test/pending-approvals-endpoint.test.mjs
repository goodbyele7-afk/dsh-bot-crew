import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';
import { createHttpHandlers } from '../lib/http.js';

test('Bot Crew exposes owner-only pending-approvals endpoint for external approval capsule integration', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-pend-'));
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'Claude', provider: 'workbuddy', model: 'm' });
  const g = store.createGroup({ name: '画图群', botIds: [b.id] });
  store.addMessage(g.id, { id: 'apm-ap1', kind: 'approval', senderType: 'bot', botId: b.id, senderName: 'Claude', approvalId: 'ap1', toolName: 'pwsh', text: '需要 headless Chrome 权限', status: 'pending' });
  const pendingApprovals = new Map([['ap1', { roomId: g.id, botId: b.id, messageId: 'apm-ap1', approvalId: 'ap1' }]]);
  const engine = { pendingApprovals, catalog: async () => [], isRoomBusy: () => false };
  const h = createHttpHandlers({ store, engine, iconDir: path.resolve('assets/icons') });
  assert.equal(typeof h.pendingApprovalsList, 'function');
  const call = async (peer) => {
    let out = '';
    await h.pendingApprovalsList({ method: 'GET' }, { setHeader() {}, end(s) { out = s; } }, peer);
    return JSON.parse(out);
  };
  const forbidden = await call({ principal: { kind: 'anonymous' } });
  assert.equal(forbidden.ok, false, 'non-owner rejected');
  const okRes = await call({ principal: { kind: 'owner' } });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.items.length, 1);
  assert.equal(okRes.items[0].approvalId, 'ap1');
  assert.equal(okRes.items[0].roomTitle, '画图群');
  assert.equal(okRes.items[0].toolName, 'pwsh');
  assert.ok(okRes.items[0].reason.includes('headless Chrome'));

  // After decision, item disappears
  engine.answerApproval = (id, outcome) => { pendingApprovals.delete(id); return true; };
  await new Promise((r) => { engine.answerApproval('ap1', 'allowed-once'); r(); });
  const after = await call({ principal: { kind: 'owner' } });
  assert.equal(after.items.length, 0);
});
