import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function loadHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  const fakeReact = { Fragment: 'F', memo: (fn) => fn, createElement: (t, p, ...c) => ({ t, p, c }), useState: (i) => [i, () => {}], useEffect: () => {}, useMemo: (f) => f(), useRef: (x) => ({ current: x }), useCallback: (f) => f };
  new Function('window', clientSrc)(fakeWin);
  return loaded.factory((id) => (id === 'react' ? fakeReact : {})).__helpers;
}

test('Backend tracks real per-bot live activity (tool name + file/command detail) and merges into drafts SSE', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-off-'));
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: '小屋群', botIds: [b.id] });
  const engine = new CrewEngine({ ctx: { on() {}, get() {} }, store, dataDir: dir });
  assert.equal(typeof engine._recordActivity, 'function');
  assert.equal(typeof engine.getRoomActivities, 'function');
  engine._recordActivity(room.id, b.id, 'edit', JSON.stringify({ file_path: 'D:\\work\\app.js' }), '');
  const acts = engine.getRoomActivities(room.id);
  assert.equal(acts[b.id].toolName, 'edit');
  assert.ok(acts[b.id].detail.includes('app.js'));
});

test('layoutOfficeRows helper places members in 3 balanced rows when >=3 people (and <=3 rows total)', () => {
  const h = loadHelpers();
  assert.equal(typeof h.layoutOfficeRows, 'function', 'layoutOfficeRows helper exists');
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 11]) {
    const rows = h.layoutOfficeRows(n);
    assert.ok(rows.length <= 3 && rows.length >= 1, `${n} members -> <=3 rows (got ${rows.length})`);
    const total = rows.reduce((a, b) => a + b, 0);
    assert.equal(total, n, `row counts sum to ${n}`);
    // Max imbalance between non-empty rows <= 1
    const maxR = Math.max(...rows), minR = Math.min(...rows.filter(Boolean));
    assert.ok(maxR - minR <= 1, `rows balanced for ${n}: ${rows}`);
  }
  // 3+ people -> 3 rows balanced (4->[2,1,1], 7->[3,2,2])
  assert.equal(h.layoutOfficeRows(4).length, 3);
  assert.equal(h.layoutOfficeRows(7).length, 3);
});

test('Office view UI: coexists with chat in linked banner mode (same-screen), desks, paper plane animation', () => {
  assert.ok(clientSrc.includes('function OfficeRoomView('), 'OfficeRoomView main-stage component exists');
  assert.ok(clientSrc.includes('OfficeModels3D'), 'uses OfficeModels3D dedicated 3D model module');
  assert.ok(clientSrc.includes('工作小屋'), '工作小屋 toggle button in header');
  assert.ok(clientSrc.includes('bc-office-room'), 'bc-office-room stage class');
  assert.ok(clientSrc.includes('buildPaperPlaneMesh'), '3D paper plane model builder exists');
  assert.ok(clientSrc.includes("viewTab === 'office'"), 'viewTab supports office full mode');
  assert.ok(clientSrc.includes('officeBannerOpen'), 'same-screen linked 3D banner mode exists alongside chat stream');
});

function srcClassOffice() { return clientSrc.includes('bc-office'); }
