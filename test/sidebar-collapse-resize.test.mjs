import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

function renderMain(hookPatch = {}, extra = {}) {
  let loaded = null;
  const listeners = {};
  const fakeStorage = extra.storage || {};
  const fakeWin = {
    __ModuleLoader__: { load(d) { loaded = d; } },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener() {},
    localStorage: {
      getItem: (k) => (k in fakeStorage ? fakeStorage[k] : null),
      setItem: (k, v) => { fakeStorage[k] = String(v); },
    },
  };
  new Function('window', src)(fakeWin);

  const hooks = [];
  let hookCursor = 0;
  const fakeReact = {
    Fragment: 'FRAGMENT',
    memo: (fn) => (props) => fn(props),
    createElement: (type, props, ...children) => {
      const p = { ...(props || {}) };
      if (children.length === 1) p.children = children[0];
      else if (children.length > 1) p.children = children;
      return { type, props: p };
    },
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
  for (const [k, v] of Object.entries(hookPatch)) hooks[Number(k)] = v;

  const allNodes = [];
  function collect(el, depth = 0) {
    if (depth > 50 || el === null || el === undefined || typeof el !== 'object') return;
    if (Array.isArray(el)) { for (const e of el) collect(e, depth + 1); return; }
    allNodes.push(el);
    if (typeof el.type === 'function') {
      collect(el.type(el.props), depth + 1);
      return;
    }
    if (el.props && 'children' in el.props) collect(el.props.children, depth + 1);
  }

  hookCursor = 0;
  collect(Main({ useDocumentPortal: () => (p) => ({ type: 'P', props: p }) }));
  return { nodes: allNodes, hooks, fakeStorage, listeners, win: fakeWin };
}

function findByClass(nodes, cls) {
  return nodes.filter((n) => typeof n.type === 'string' && typeof n.props.className === 'string' && n.props.className.split(/\s+/).includes(cls));
}

test('Sidebar has collapsible state, persisted width + collapsed state, and drag resize handle', () => {
  const bots = [{ id: 'b1', name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm1' }];
  const groups = [{ id: 'g1', type: 'group', title: '研发团队', botIds: ['b1'], messages: [] }];

  // 1) Default expanded state: aside exists with explicit width style and a resize handle
  const expanded = renderMain({ 0: bots, 1: groups });
  assert.ok(findByClass(expanded.nodes, 'bc-side').length === 1, 'expanded sidebar rendered');
  const resizers = findByClass(expanded.nodes, 'bc-side-resizer');
  assert.equal(resizers.length, 1, 'drag resize handle present');
  assert.equal(typeof resizers[0].props.onPointerDown, 'function', 'handle has pointerdown drag handler');
  assert.equal(typeof resizers[0].props.onDoubleClick, 'function', 'double click resets width');

  // 2) Collapsed state: sidebar collapses to slim rail OR zero-width with reopen button in main header
  // Find the sidebar collapse button in expanded header and simulate click
  const collapseBtns = expanded.nodes.filter((n) => typeof n.type === 'string' && n.type === 'button' && /collapse|收起侧栏|折叠/.test(String(n.props.title || '')));
  assert.ok(collapseBtns.length >= 1, 'has a sidebar collapse toggle button with clear title');
  const hooksBefore = expanded.hooks.length;
  assert.ok(hooksBefore > 13, 'sidebar state hooks appended after existing hooks (keeps hook indices stable)');

  // Simulate collapsed state via hook index (first new hook after botDrafts index 12)
  const collapsed = renderMain({ 0: bots, 1: groups, 13: true });
  const collapsedAside = findByClass(collapsed.nodes, 'bc-side')[0];
  assert.ok(collapsedAside && collapsedAside.props.style.width === '0px', 'collapsed sidebar animates width down to 0px instead of abrupt unmount');
  // Reopen button must be visible in main area when collapsed
  const openBtns = collapsed.nodes.filter((n) => n.type === 'button' && /展开.*栏|展开群组|sidebar|reopen/i.test(String(n.props.title || '') + String(n.props['aria-label'] || '')));
  assert.ok(openBtns.length >= 1, 'collapsed mode shows a clear reopen button in main header');

  // 3) Section-level collapse: group section & bot section headers clickable to fold lists
  const secToggles = expanded.nodes.filter((n) => n.type === 'button' && n.props.className === 'bc-sec-toggle');
  assert.ok(secToggles.length >= 2, 'both Bots and Groups section headers are clickable toggles');
});

test('Sidebar width is clamped to [200, 460] and drag updates width + localStorage persistence', () => {
  const storage = { 'bot-crew:sideWidth': '340' };
  const r = renderMain({}, { storage });
  const aside = findByClass(r.nodes, 'bc-side')[0];
  assert.ok(aside.props.style.width === '340px' || aside.props.style.width === 340, `restores persisted width 340px (got ${aside.props.style.width})`);

  // Simulate drag from clientX 100 to 150 (+50px -> 390)
  const handle = findByClass(r.nodes, 'bc-side-resizer')[0];
  handle.props.onPointerDown({ clientX: 100, preventDefault() {}, stopPropagation() {} });
  const moveFns = r.listeners.pointermove || [];
  assert.ok(moveFns.length >= 1, 'registers window pointermove during drag');
  for (const fn of moveFns) fn({ clientX: 150 });
  assert.ok(r.fakeStorage['bot-crew:sideWidth'] === '390', `persists new width 390 after drag (got ${r.fakeStorage['bot-crew:sideWidth']})`);

  // Drag far left -> clamped at 200
  for (const fn of moveFns) fn({ clientX: -500 });
  assert.ok(r.fakeStorage['bot-crew:sideWidth'] === '200', `clamped min width 200 (got ${r.fakeStorage['bot-crew:sideWidth']})`);

  // Double-click resets to default 268
  handle.props.onDoubleClick();
  assert.ok(r.fakeStorage['bot-crew:sideWidth'] === '268', 'double click resets to 268px');
});
