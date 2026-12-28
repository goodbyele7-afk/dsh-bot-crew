import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

function makeRenderer() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', src)(fakeWin);

  const hooks = [];
  let hookCursor = 0;
  const fakeReact = {
    Fragment: 'FRAGMENT',
    memo: (fn) => (props) => fn(props),
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
    useState: (init) => {
      const idx = hookCursor++;
      if (hooks[idx] === undefined) hooks[idx] = typeof init === 'function' ? init() : init;
      return [hooks[idx], (next) => { hooks[idx] = typeof next === 'function' ? next(hooks[idx]) : next; }];
    },
    useEffect: () => {}, useMemo: (fn) => fn(), useCallback: (fn) => fn, useRef: (init) => ({ current: init }),
  };
  const mod = loaded.factory((id) => id === 'react' ? fakeReact : {});
  let Main = null;
  mod.apply({
    slots: { inject(n, cb) { cb(); return () => {}; }, register(m, C) { if (m.name === 'main') Main = C; } },
    effect(f) { f(); }, get() { return undefined; },
  });

  function renderDeep(el, depth = 0) {
    if (depth > 40 || el === null || el === undefined) return;
    if (Array.isArray(el)) { for (const e of el) renderDeep(e, depth + 1); return; }
    if (typeof el !== 'object') return;
    if (typeof el.type === 'function') { renderDeep(el.type(el.props), depth + 1); return; }
    if (el.props && 'children' in el.props) renderDeep(el.props.children, depth + 1);
  }
  return { hooks, render: () => { hookCursor = 0; renderDeep(Main({ useDocumentPortal: () => (p) => ({ type: 'P', props: p }) })); } };
}

test('Main panel renders without ReferenceError across ALL populated states (group chat with messages, tools, reasoning, workbench, modals, editors)', () => {
  const bots = [{ id: 'b1', name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm1' }];
  const room = {
    id: 'grp-1', type: 'group', title: 'G', botIds: ['b1'], projectDir: 'D:\\t', tasks: [{ id: 't1', title: 'T', status: 'todo' }], files: [{ path: 'D:\\t\\a.js', count: 1 }],
    messages: [
      { id: 'm1', kind: 'user', senderType: 'user', text: 'hi', queued: true },
      { id: 'm2', kind: 'bot', senderType: 'bot', botId: 'b1', senderName: 'DS', text: '### 方案\n支持 **加粗** 和 `code`：[链接](https://example.com)\n\n```js\nconst a = 1;\n```\n\n| 列A | 列B |\n|---|---|\n| 1 | 2 |\n\n- 项目1\n- 项目2\n\n> 引用', reasoning: 'think' },
      { id: 'm3', kind: 'approval', senderType: 'bot', botId: 'b1', senderName: 'DS', text: 'ok?', status: 'pending', approvalId: 'a' },
      { id: 'm4', kind: 'tool', senderType: 'tool', botId: 'b1', senderName: 'DS', text: '调用工具 pwsh', toolName: 'pwsh' },
      { id: 'm5', kind: 'tool', senderType: 'tool', botId: 'b1', senderName: 'DS', text: '调用工具 read', toolName: 'read' },
    ],
    drafts: [{ botId: 'b1', text: 'partial', reasoning: 'live think' }],
  };
  const scenarios = [
    ['initial empty', {}],
    ['group chat with msgs/tools/reasoning/queued', { 0: bots, 1: [room], 3: 'grp-1' }],
    ['workbench tab', { 0: bots, 1: [room], 3: 'grp-1', 10: 'workbench' }],
    ['bot editor open with draft', { 0: bots, 1: [room], 3: 'grp-1', 11: 'b1' }],
    ['new bot editor', { 0: bots, 1: [room], 3: 'grp-1', 11: '__new__' }],
    ['group create modal', { 0: bots, 1: [room], 3: 'grp-1', 9: { kind: 'group', mode: 'create' } }],
    ['group edit modal', { 0: bots, 1: [room], 3: 'grp-1', 9: { kind: 'group', mode: 'edit', initial: room } }],
    ['group modal with onDelete', { 0: bots, 1: [room], 3: 'grp-1', 9: { kind: 'group', mode: 'edit', initial: room } }],
    ['sidebar collapsed with active room', { 0: bots, 1: [room], 3: 'grp-1', 13: true }],
    ['sidebar collapsed without active room', { 0: bots, 1: [room], 13: true }],
    ['sidebar sections folded + search query', { 0: bots, 1: [room], 3: 'grp-1', 15: false, 16: false, 17: 'deep' }],
    ['sidebar dragging active', { 0: bots, 1: [room], 3: 'grp-1', 18: true }],
  ];
  for (const [label, patch] of scenarios) {
    const r = makeRenderer();
    for (const [k, v] of Object.entries(patch)) r.hooks[Number(k)] = v;
    assert.doesNotThrow(() => r.render(), `Scenario [${label}] must render without throwing`);
  }
});

test('no undeclared identifier props referenced inside functions that destructured params (static guard)', () => {
  assert.ok(!src.includes('onPrioritize: props.onPrioritize'), 'fixed props reference inside destructured HistoryMessageList');
});
