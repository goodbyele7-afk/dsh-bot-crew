import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function extractOfficeComponent(src) {
  const s = src.indexOf('    function OfficeRoomView(');
  const e = src.indexOf('    function BrandAvatar(');
  assert.ok(s > 0 && e > s, 'OfficeRoomView block bounds found');
  return src.slice(s, e);
}

test('OfficeRoomView has NO undefined free identifiers in JSX/render body (onJumpToMsg crash regression)', () => {
  const blk = extractOfficeComponent(clientSrc);
  const header = blk.slice(0, blk.indexOf('const [') + 200);
  // Props must declare onJumpToMsg if referenced in render output
  const propLine = /\{([^}]+)\}/.exec(blk.slice(0, blk.indexOf('{' , blk.indexOf('(') + 1)));
  const propsDecl = /function OfficeRoomView\(\{([^}]+)\}\)/.exec(blk);
  assert.ok(propsDecl, 'props destructuring exists');
  const declaredProps = propsDecl[1].split(',').map((p) => p.trim().split('=')[0].trim());
  const innerVars = new Set(declaredProps);
  for (const m of blk.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=/g)) innerVars.add(m[1]);
  for (const m of blk.matchAll(/let\s+([A-Za-z_$][\w$]*)\s*=/g)) innerVars.add(m[1]);
  // Check specific risky prop-style identifiers referenced bare
  const risky = ['onJumpToMsg', 'onMentionBot', 'onStopBot', 'onBackToChat', 'Portal'];
  for (const name of risky) {
    if (new RegExp('\\b' + name + '\\b').test(blk)) {
      assert.ok(innerVars.has(name), `${name} is referenced in OfficeRoomView but NOT in props or local consts -> ReferenceError white screen!`);
    }
  }
});

test('OfficeRoomView is wrapped in a local React ErrorBoundary so any 3D render error never whitescreens the whole app', () => {
  assert.ok(/class\s+OfficeErrorBoundary\s+extends\s+React\.Component/.test(clientSrc), 'OfficeErrorBoundary class component exists');
  assert.ok(clientSrc.includes('getDerivedStateFromError') && clientSrc.includes('componentDidCatch'), 'ErrorBoundary implements error lifecycle hooks');
  assert.ok(/h\(\s*OfficeErrorBoundary/.test(clientSrc), 'viewTab === office renders OfficeRoomView inside OfficeErrorBoundary');
});

test('Raycast desk selection includes character avatar meshes as well as desk group', () => {
  assert.ok(clientSrc.includes('userData.__botId = w.botId'), 'meshes tagged with botId for raycast picking');
  assert.ok(/w\.vrmObj\.traverse/.test(clientSrc) || /w\.vrm\.scene\.traverse/.test(clientSrc), 'avatar meshes included in raycast targets');
});

test('WebGL cleanup disposes GPU resources and forces context loss on unmount (no context exhaustion on repeated enter/exit)', () => {
  assert.ok(clientSrc.includes('forceContextLoss') && clientSrc.includes('renderer.dispose()'), 'renderer.dispose + forceContextLoss called in cleanup');
  assert.ok(clientSrc.includes('traverse') && clientSrc.includes('geometry.dispose'), 'scene geometries/materials disposed on cleanup');
});

test('Switching layout mode moves existing workstations instead of re-downloading/parsing VRM avatars', () => {
  assert.ok(clientSrc.includes('rebuildScene') && clientSrc.includes('applyLayoutPositions') || clientSrc.includes('repositionDesks'), 'layout mode repositions workstations without VRM re-parse');
});
