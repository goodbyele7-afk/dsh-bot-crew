import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('Full Three.js 3D scene construction + station rebuild + 20 animation frames execute with zero runtime exceptions (using real THREE geometry/materials & mock WebGL context)', async () => {
  // Load real THREE library into global window
  const threeCode = fs.readFileSync(path.join(root, 'lib', 'three.global.js'), 'utf8');
  const win = { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {}, innerWidth: 1200, innerHeight: 800 };
  new Function('window', threeCode)(win);
  const THREE = win.THREE;
  assert.ok(THREE && THREE.WebGLRenderer, 'THREE loaded');

  // Mock HTMLCanvasElement getContext('2d') using a recording stub so CanvasTexture & drawCodeScreen run real drawing calls without exceptions
  const mock2d = () => ({
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
    fillRect() {}, strokeRect() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, closePath() {},
    moveTo() {}, lineTo() {}, rect() {}, roundRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, scale() {}, measureText: (s) => ({ width: String(s).length * 12 }),
  });
  const makeCanvas = () => ({ width: 300, height: 200, getContext: (t) => (t === '2d' ? mock2d() : null), style: {}, addEventListener() {}, removeEventListener() {} });

  const domElements = [];
  global.document = {
    visibilityState: 'visible',
    createElement: (tag) => (tag === 'canvas' ? makeCanvas() : { style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} }),
    createElementNS: (_ns, tag) => makeCanvas(),
    head: { appendChild() {} },
    documentElement: { appendChild() {} },
  };
  global.window = win;
  global.performance = { now: () => Date.now() };
  let rafCb = null;
  global.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
  global.cancelAnimationFrame = () => {};
  global.ResizeObserver = class { observe() {} disconnect() {} };

  // Stub WebGLRenderer on THREE to avoid needing a real GPU context, but let all geometry/material/scene building run 100% real!
  const renderCalls = { n: 0 };
  THREE.WebGLRenderer = class {
    constructor() { this.domElement = makeCanvas(); this.shadowMap = {}; this.toneMapping = 0; this.toneMappingExposure = 1; }
    setSize() {} setPixelRatio() {} dispose() {}
    render(scene, camera) {
      renderCalls.n++;
      // Force update world matrices to verify all scene graph transforms are finite numbers
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld();
      scene.traverse((obj) => {
        if (obj.matrixWorld && obj.matrixWorld.elements.some((v) => !Number.isFinite(v))) {
          throw new Error(`NaN in matrixWorld of ${obj.type}`);
        }
      });
    }
  };

  // Load client.js with React hooks harness that runs useEffect immediately
  let clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  clientSrc = clientSrc.replace('      __helpers: pureHelpers,', '      OfficeRoomView, __helpers: pureHelpers,');
  let loaded = null;
  const fakeWindow = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, devicePixelRatio: 1, THREE };
  // Replace window references inside client.js factory with our single fakeWindow object via parameter shadowing:
  const factoryWrapper = `return function(window, document, requestAnimationFrame, cancelAnimationFrame, ResizeObserver, performance) { ${clientSrc} }`;
  new Function('window', factoryWrapper)(fakeWindow)(fakeWindow, global.document, (...a) => global.requestAnimationFrame(...a), (...a) => global.cancelAnimationFrame(...a), global.ResizeObserver, global.performance);

  const effects = [];
  const mount = makeCanvas();
  mount.clientWidth = 1200; mount.clientHeight = 760;
  mount.appendChild = () => {}; mount.removeChild = () => {}; mount.innerHTML = '';
  const fakeReact = {
    Fragment: 'F', memo: (fn) => fn,
    createElement: (t, p, ...c) => { if (t === 'div' && p?.ref) p.ref.current = mount; return { t, p: { ...(p || {}), children: c } }; },
    useState: (i) => [i, (v) => { if (typeof v === 'string') throw new Error('loadErr: ' + v); }], useEffect: (fn) => effects.push(fn), useMemo: (fn) => fn(), useRef: (x) => ({ current: x }), useCallback: (fn) => fn,
  };
  const mod = loaded.factory((id) => (id === 'react' ? fakeReact : {}));
  const OfficeRoomView = mod.OfficeRoomView;
  const members = [
    { id: 'b1', name: 'DeepSeek', brand: 'deepseek' },
    { id: 'b2', name: 'Claude', brand: 'claude' },
    { id: 'b3', name: 'ChatGPT', brand: 'chatgpt' },
    { id: 'b4', name: 'Gemini', brand: 'gemini' },
    { id: 'b5', name: 'Kimi', brand: 'kimi' },
    { id: 'b6', name: 'Qwen', brand: 'qwen' },
    { id: 'b7', name: 'Grok', brand: 'grok' },
  ];
  const activeRoom = {
    id: 'g1', title: '大肥鱼项目组', messages: [], drafts: [
      { botId: 'b1', text: 'x', activity: { toolName: 'write' } },
      { botId: 'b3', text: '', activity: { toolName: 'pwsh' } },
      { botId: 'b2', text: '', activity: { phase: 'think' } },
    ],
  };
  OfficeRoomView({ activeRoom, roomMembers: members, iconUrl: '', onBackToChat() {} });
  for (const ef of effects) ef();
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(rafCb, 'animation loop registered');
  for (let i = 0; i < 30; i++) { const cb = rafCb; rafCb = null; cb(1000 + i * 40); }

  assert.ok(renderCalls.n > 0, `WebGL renderer.render was called (${renderCalls.n} times) with zero NaN/errors across 7 brand characters`);
  delete global.document;
  delete global.window;
  delete global.requestAnimationFrame;
  delete global.cancelAnimationFrame;
  delete global.ResizeObserver;
});
