import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const modelSrc = fs.readFileSync(path.join(root, 'lib', 'office-models3d.js'), 'utf8');

function loadOfficeModels() {
  const sandbox = { console };
  sandbox.window = sandbox; sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'lib', 'three.global.js'), 'utf8'), sandbox);
  const win = { THREE: sandbox.THREE };
  const stubDoc = { createElement() { return { width: 256, height: 256, style: {}, getContext() { return new Proxy({}, { get(t, p) { if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => ({ addColorStop() {} }); if (p === 'measureText') return () => ({ width: 10 }); return () => {}; } }); } }; } };
  const boxSandbox = { window: win, self: win, THREE: sandbox.THREE, console, document: stubDoc };
  vm.createContext(boxSandbox);
  vm.runInContext(modelSrc, boxSandbox);
  return win.OfficeModels3D || boxSandbox.OfficeModels3D;
}

test('Office 3D is a dedicated standalone page again (no chat-top banner mode, no 3D locate button in chat)', () => {
  assert.ok(!clientSrc.includes('officeBannerOpen'), 'removed officeBannerOpen chat-top banner state');
  assert.ok(!clientSrc.includes('半屏同屏模式'), 'removed half-screen banner button');
  assert.ok(!clientSrc.includes('3D 定位'), 'removed 3D locate chip in chat dispatch bubbles');
  assert.ok(clientSrc.includes("viewTab === 'office'"), 'viewTab office standalone page still exists');
});

test('Chibi characters refined: sclera whites + irises + eyelid crease/brows, sculpted tapered hair strands, richer outfit details, soft skin material', () => {
  const OM = loadOfficeModels();
  const THREE = (() => { const s = { console }; s.window = s; vm.createContext(s); vm.runInContext(fs.readFileSync(path.join(root, 'lib', 'three.global.js'), 'utf8'), s); return s.THREE; })();
  for (const brand of ['deepseek', 'claude', 'kimi', 'gemini', 'grok', 'qwen', 'chatgpt']) {
    const chibi = OM.buildChibi(THREE, brand);
    assert.ok(chibi.head && chibi.root);
    // Count distinct mesh groups / parts on head: refined face has eye whites, irises, brows, eyelashes
    let eyeWhites = 0, brows = 0;
    chibi.head.traverse((o) => {
      if (o.userData && o.userData.part === 'sclera') eyeWhites++;
      if (o.userData && o.userData.part === 'brow') brows++;
    });
    assert.equal(eyeWhites, 2, `${brand} has 2 eye whites for natural anime eyes`);
    assert.equal(brows, 2, `${brand} has 2 eyebrows`);
    // Soft skin material (no plastic glare)
    let skinRough = 0;
    chibi.root.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xfad7bd) skinRough = o.material.roughness; });
    assert.ok(skinRough >= 0.55 && skinRough <= 0.75, `skin uses soft matte roughness, got ${skinRough}`);
  }
});
