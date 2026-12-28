import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clientSource = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function loadHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', clientSource)(fakeWin);
  const fakeReact = { createElement: () => ({}), useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  return loaded.factory((id) => id === 'react' ? fakeReact : {}).__helpers;
}

test('mergeRoomsKeepDrafts never lets stale update/poll overwrite newer local drafts (via draftVersion)', () => {
  const h = loadHelpers();
  assert.equal(typeof h.mergeRoomsKeepingDrafts, 'function');
  const prev = [{ id: 'r1', messages: [{ id: 'm1' }], drafts: [{ botId: 'b1', text: '正在打字的新内容' }], draftVersion: 5 }];
  const incomingStale = [{ id: 'r1', messages: [{ id: 'm1' }], drafts: [], draftVersion: 4 }]; // older snapshot draftVersion 4 < local 5
  const merged = h.mergeRoomsKeepingDrafts(prev, incomingStale, true);
  assert.equal(merged[0].drafts[0].text, '正在打字的新内容', 'local newer draftVersion preserved on stale snapshot');

  // But a genuine explicit clear draft event (e.g. from drafts SSE with explicit array) works via applyDraftsFrame
  assert.equal(typeof h.applyDraftsFrame, 'function');
  const afterClear = h.applyDraftsFrame(prev, { items: [{ roomId: 'r1', drafts: [] }], busyIds: [] }, {});
  assert.equal(afterClear.rooms[0].drafts.length, 0);
});

test('cancelEditorDraft discards the draft for that bot key (cancel never leaves stale draft or __new__ leftover)', () => {
  const h = loadHelpers();
  assert.equal(typeof h.cancelEditorDraft, 'function');
  let map = h.ensureBotDraft({}, { id: 'bot-a', name: 'A', model: 'old-m' });
  map = h.patchDraftForBot(map, 'bot-a', { model: 'edited-unsaved' });
  map = h.ensureBotDraft(map, { id: '__new__', name: '新草稿残留' });
  map = h.cancelEditorDraft(map, 'bot-a');
  map = h.cancelEditorDraft(map, '__new__');
  assert.equal(map['bot-a'], undefined, 'draft removed on cancel');
  assert.equal(map['__new__'], undefined, 'new bot draft removed on cancel');
  // Reopening pulls fresh bot model
  const fresh = h.draftForBot(map, { id: 'bot-a', name: 'A', model: 'new-m' });
  assert.equal(fresh.model, 'new-m');
});

test('GroupModal uses opaque background (no transparent --dsw-specific-menu text overlap) and BotEditor onClose discards draft via cancelEditorDraft', () => {
  assert.ok(!clientSource.includes('background: var(--dsw-specific-menu, var(--dsw-alias-bg-layer-1)); border: 1px solid'), 'no semi-transparent menu var on .bc-modal');
  const modalCssLine = clientSource.split('\n').find((l) => l.startsWith('.bc-modal {'));
  assert.ok(modalCssLine && modalCssLine.includes('var(--dsw-alias-bg-layer-1)'), `.bc-modal uses opaque bg: ${modalCssLine}`);
  assert.ok(clientSource.includes('cancelEditorDraft'), 'client uses cancelEditorDraft on close');
  assert.ok(clientSource.includes('if (!j || !j.bot)'), 'saveBotDraft verifies returned bot object before closing');
});
