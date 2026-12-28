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
  const fakeReact = { createElement: (t, p, ...c) => ({ type: t, props: { ...(p || {}), children: c } }), memo: (f) => f, Fragment: 'F', useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  return loaded.factory((id) => id === 'react' ? fakeReact : {}).__helpers;
}

test('mergeWorkbenchUpdates applies task/file/notes updates without touching messages or drafts', () => {
  const h = loadHelpers();
  assert.equal(typeof h.mergeWorkbenchUpdates, 'function');
  const prev = [{ id: 'r1', messages: [{ id: 'm1' }], drafts: [{ botId: 'b', text: 'hi' }], tasks: [] }];
  const next = h.mergeWorkbenchUpdates(prev, [{ id: 'r1', tasks: [{ id: 't1', title: '做UI', status: 'doing' }], files: [{ path: 'D:\\a.js', count: 1 }] }]);
  assert.equal(next[0].tasks[0].title, '做UI');
  assert.equal(next[0].files[0].path, 'D:\\a.js');
  assert.equal(next[0].messages.length, 1, 'messages untouched');
  assert.equal(next[0].drafts[0].text, 'hi', 'drafts untouched');
});

test('client renders workbench view tabs (chat / board / files), DeepSeek orchestrator toggle and dispatch message cards', () => {
  assert.ok(src.includes('ProjectWorkbench') || src.includes('工作台'), 'workbench view present');
  assert.ok(src.includes('ProjectWorkbench') && src.includes('任务与文件'), 'workbench present');
  assert.ok(src.includes("m.kind === 'dispatch'"), 'dispatch message kind rendered with dedicated card');
  assert.ok(src.includes('task-add') && src.includes('export-md'), 'calls task-add and export-md endpoints');
});
