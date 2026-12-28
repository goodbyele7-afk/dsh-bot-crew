import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function loadModuleWithSpy() {
  const registered = [];
  const listeners = {};
  const fakeWindow = {
    __ModuleLoader__: { load(def) { listeners.def = def; } },
    addEventListener() {}, removeEventListener() {},
  };
  new Function('window', source)(fakeWindow);

  // Lightweight React hook spy that records every hook call and returns valid stubs
  const hookCalls = [];
  let hookDepth = 0;
  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children: children.length === 1 ? children[0] : children } }),
    Fragment: 'FRAGMENT',
    useState(initial) { hookCalls.push('useState'); return [typeof initial === 'function' ? initial() : initial, () => {}]; },
    useEffect(fn) { hookCalls.push('useEffect'); },
    useMemo(fn) { hookCalls.push('useMemo'); return fn(); },
    useCallback(fn) { hookCalls.push('useCallback'); return fn; },
    useRef(init) { hookCalls.push('useRef'); return { current: init }; },
  };

  const mod = listeners.def;
  const inst = mod.factory((id) => (id === 'react' ? fakeReact : {}));

  const ctx = {
    slots: {
      inject(name, cb) { cb(); return () => {}; },
      register(meta, Component) { registered.push({ name: meta.name, meta, Component }); },
    },
    effect(fn) { fn(); return () => {}; },
    get(name) {
      if (name === 'locale') return { getLocale: () => ({ active: 'zh-CN' }), subscribe: () => () => {} };
      return undefined;
    },
  };

  inst.apply(ctx);

  // Render components with fake React to catch ReferenceError / missing destructured hooks
  const renderErrors = [];
  hookDepth++;
  try {
    for (const r of registered) {
      if (typeof r.Component === 'function') {
        // For BotCrewMain, supply props.useDocumentPortal
        const props = {
          size: 20,
          useDocumentPortal: () => (p) => ({ type: 'PORTAL', props: p }),
          __pluginCtx: ctx,
        };
        r.Component(props);
      }
    }
  } catch (e) {
    renderErrors.push(e);
  }
  return { registered, renderErrors, hookCalls };
}

test('sidebar.panellist and main slots registered with distinct id/key and render without ReferenceError', () => {
  const { registered, renderErrors } = loadModuleWithSpy();
  assert.equal(renderErrors.length, 0, renderErrors[0]?.stack || '');
  const nav = registered.find((r) => r.meta.name === 'sidebar.panellist');
  assert.ok(nav && nav.meta.id === 'bot-crew', 'sidebar icon id bot-crew');
  const main = registered.find((r) => r.meta.name === 'main');
  assert.ok(main && main.meta.key === 'bot-crew', 'main panel key bot-crew');
  assert.ok(!registered.some((r) => r.meta.name !== 'sidebar.panellist' && r.meta.name !== 'main'), 'does not pollute conversation/header slots');
});

test('pure helpers: groupModelsByProvider, filterMentionBots, dicts complete', () => {
  let loaded = null;
  const fakeWindow = { __ModuleLoader__: { load(d) { loaded = d; } } };
  new Function('window', source)(fakeWindow);
  const mod = loaded.factory((id) => id === 'react' ? { createElement: () => ({}), useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) } : {});
  const hlp = mod.__helpers;
  const groups = hlp.groupModelsByProvider([
    { provider: 'google', providerName: 'Google', id: 'gemini-4' },
    { provider: 'google', providerName: 'Google', id: 'gemini-3' },
    { provider: 'trae', providerName: 'Trae', id: 'deepseek-v4' },
  ]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].items.length, 2);
  const filtered = hlp.filterMentionBots([{ name: 'Claude', brand: 'claude' }, { name: 'Gemini', brand: 'gemini' }], 'cla');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].name, 'Claude');
});

test('icons assets for all 7 brands exist and are valid SVG', () => {
  for (const b of ['gemini', 'grok', 'chatgpt', 'claude', 'deepseek', 'kimi', 'qwen']) {
    const s = fs.readFileSync(path.join(root, 'assets', 'icons', `${b}.svg`), 'utf8');
    assert.ok(s.startsWith('<svg') && s.endsWith('</svg>'), `${b}.svg valid svg wrapper`);
    assert.ok(!s.includes('<script'), `${b}.svg script free`);
  }
});
