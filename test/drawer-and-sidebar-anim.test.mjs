import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

function loadMainNodes(hookPatch = {}) {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', src)(fakeWin);
  const hooks = [];
  let cursor = 0;
  const fakeReact = {
    Fragment: 'FRAGMENT',
    memo: (fn) => (p) => fn(p),
    createElement: (type, props, ...children) => {
      const p = { ...(props || {}) };
      if (children.length === 1) p.children = children[0];
      else if (children.length > 1) p.children = children;
      return { type, props: p };
    },
    useState: (init) => { const i = cursor++; if (hooks[i] === undefined) hooks[i] = typeof init === 'function' ? init() : init; return [hooks[i], (v) => { hooks[i] = typeof v === 'function' ? v(hooks[i]) : v; }]; },
    useEffect: () => {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }),
  };
  const mod = loaded.factory((id) => (id === 'react' ? fakeReact : {}));
  let Main = null;
  mod.apply({ slots: { inject(n, cb) { cb(); return () => {}; }, register(m, C) { if (m.name === 'main') Main = C; } }, effect(f) { f(); }, get() { return undefined; } });
  for (const [k, v] of Object.entries(hookPatch)) hooks[Number(k)] = v;
  const nodes = [];
  function walk(el, d = 0) {
    if (d > 45 || !el || typeof el !== 'object') return;
    if (Array.isArray(el)) { el.forEach((x) => walk(x, d + 1)); return; }
    nodes.push(el);
    if (typeof el.type === 'function') { walk(el.type(el.props), d + 1); return; }
    if (el.props && 'children' in el.props) walk(el.props.children, d + 1);
  }
  cursor = 0;
  walk(Main({ useDocumentPortal: () => (p) => h('div', { className: 'bc-portal-host' }, p.children) }));
  return nodes;
}
function h(type, props) { return { type, props }; }

test('Sidebar collapse/expand uses smooth width + opacity CSS transition (aside stays mounted at width 0 when collapsed, never abruptly unmounted)', () => {
  const openNodes = loadMainNodes({ 13: false });
  const openAside = openNodes.find((n) => n.type === 'aside' && n.props.className === 'bc-side');
  assert.ok(openAside, 'aside rendered when open');
  assert.ok(String(openAside.props.style.transition || '').includes('width'), 'aside transition includes width');
  assert.ok(String(openAside.props.style.transition || '').includes('opacity'), 'aside transition includes opacity');
  assert.ok(Number(openAside.props.style.width.replace('px', '')) > 150, 'open width is full width');

  const closedNodes = loadMainNodes({ 13: true });
  const closedAside = closedNodes.find((n) => n.type === 'aside' && n.props.className === 'bc-side');
  assert.ok(closedAside, 'aside STILL mounted during collapse transition (not unmounted abruptly)');
  assert.equal(closedAside.props.style.width, '0px', 'collapsed aside width is 0px');
  assert.equal(closedAside.props.style.opacity, 0, 'collapsed aside opacity is 0 (fade back)');
});

test('JobsPill dropdown: uses Portal + solid opaque background + high z-index + anchored strictly below capsule rect, with smooth fade in/out', () => {
  const a = src.indexOf('function JobsPill(');
  const b = src.indexOf('// Full project workbench view');
  const jp = src.slice(a, b);
  assert.ok(jp.includes('getBoundingClientRect'), 'anchors using capsule bounding rect so position never overlaps header');
  assert.ok(jp.includes('Portal'), 'renders via Portal to escape header/message stacking contexts');
  assert.ok(jp.includes('zIndex'), 'explicit high zIndex set');
  assert.ok(/zIndex:\s*(1[0-9]{3}|[2-9][0-9]{3})/.test(jp), 'zIndex >= 1000 above animated message bubbles');
  assert.ok(jp.includes('transition') && jp.includes('opacity') && jp.includes('closeSmooth'), 'smooth opacity fade-out before unmount (mounted state kept during transition)');
});
