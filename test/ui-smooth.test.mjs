import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function loadHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', src)(fakeWin);
  const fakeReact = {
    createElement: (t, p, ...c) => ({ type: t, props: { ...(p || {}), children: c } }),
    memo: (fn) => ({ __memo: fn }), Fragment: 'FRAGMENT',
    useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }),
  };
  return loaded.factory((id) => id === 'react' ? fakeReact : {}).__helpers;
}

test('mergeIncrementalRooms merges roomDeltas incrementally (appends only new messages, dedupes by id, keeps drafts & existing bubbles)', () => {
  const h = loadHelpers();
  assert.equal(typeof h.mergeIncrementalRooms, 'function');
  const prev = [{ id: 'r1', title: '群1', messages: [{ id: 'm1', text: '旧' }, { id: 'm2', text: '旧2' }], drafts: [{ botId: 'b1', text: '打字中' }], busy: false }];
  const payload = {
    metaOnly: true,
    roomMeta: [{ id: 'r1', title: '群1', busy: true }],
    roomDeltas: [{ roomId: 'r1', appended: [{ id: 'm2', text: '旧2' }, { id: 'm3', text: '新消息' }] }],
  };
  const merged = h.mergeIncrementalRooms(prev, payload);
  assert.equal(merged[0].messages.length, 3, 'appends only new message, dedupes m2');
  assert.equal(merged[0].messages[2].text, '新消息');
  assert.equal(merged[0].drafts[0].text, '打字中', 'drafts preserved');
  assert.equal(merged[0].busy, true, 'busy updated from roomMeta');

  // Unchanged payload -> returns identical room object reference (for React.memo fast-skip!)
  const mergedSame = h.mergeIncrementalRooms(merged, { metaOnly: true, roomMeta: merged.map(r => ({ id: r.id, title: r.title, busy: r.busy, freeDiscuss: r.freeDiscuss, botIds: r.botIds })), roomDeltas: [] });
  assert.equal(mergedSame[0], merged[0], 'returns unchanged reference when nothing changed');

  // Brand-new room in roomMeta gets added automatically (incremental create room support)
  const withNewRoom = h.mergeIncrementalRooms(merged, {
    metaOnly: true,
    roomMeta: [{ id: 'r-new', title: '新群' }, { id: 'r1', busy: true }],
    roomDeltas: [{ roomId: 'r-new', appended: [{ id: 'x1', text: '新群第一条' }] }],
  });
  assert.equal(withNewRoom.length, 2);
  assert.equal(withNewRoom.find((r) => r.id === 'r-new').messages[0].text, '新群第一条');
});

test('isNearBottom helper detects scroll position so user reading history is never yanked down', () => {
  const h = loadHelpers();
  assert.equal(typeof h.isNearBottom, 'function');
  assert.equal(h.isNearBottom({ scrollHeight: 1000, scrollTop: 800, clientHeight: 200 }), true, 'within threshold = near bottom');
  assert.equal(h.isNearBottom({ scrollHeight: 1000, scrollTop: 100, clientHeight: 200 }), false, 'scrolled up far from bottom = NOT near bottom');
});

test('client uses React.memo for message bubbles and isolated DraftBubbles component, and smart scroll container', () => {
  assert.ok(src.includes('memoFn(') || src.includes('React.memo('), 'React.memo used for message bubbles');
  assert.ok(src.includes('DraftBubbles'), 'DraftBubbles component present');
  assert.ok(src.includes('isNearBottom'), 'smart scroll near-bottom check wired');
});
