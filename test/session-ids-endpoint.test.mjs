import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { createHttpHandlers } from '../lib/http.js';

test('Bot Crew pending-approvals response also includes exact botSessionIds list for pill dedup', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-sids-'));
  const store = new CrewStore({ dataDir: dir });
  const engine = {
    pendingApprovals: new Map(),
    botSessionIds: new Set(['bot-sess-1', 'bot-sess-2']),
    catalog: async () => [], isRoomBusy: () => false,
  };
  const h = createHttpHandlers({ store, engine, iconDir: path.resolve('assets/icons') });
  let out = '';
  await h.pendingApprovalsList({ method: 'GET' }, { setHeader() {}, end(s) { out = s; } }, { principal: { kind: 'owner' } });
  const j = JSON.parse(out);
  assert.equal(j.ok, true);
  assert.deepEqual(j.sessionIds, ['bot-sess-1', 'bot-sess-2']);
});
