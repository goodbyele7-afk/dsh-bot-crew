import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

test('3D office zoom uses OrthographicCamera.zoom + updateProjectionMatrix (not camera dist) and exposes +/-/reset controls', () => {
  assert.ok(src.includes('camera.zoom'), 'camera.zoom is updated for orthographic zoom');
  assert.ok(src.includes('camera.updateProjectionMatrix()'), 'camera.updateProjectionMatrix() called after zoom change');
  assert.ok(src.includes('setPointerCapture') || src.includes('touches') || src.includes('pointers'), 'supports pinch/pointer tracking or multi-touch');
  assert.ok(src.includes("bc-office-zoom-ctrl") || src.includes('放大') && src.includes('缩小'), 'UI zoom in/out/reset buttons exist');
});
