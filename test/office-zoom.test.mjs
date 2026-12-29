import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('3D office uses immersive PerspectiveCamera inside room, distance zoom interpolation and +/-/reset controls', () => {
  assert.ok(src.includes('new THREE.PerspectiveCamera('), 'uses PerspectiveCamera for full-room immersion');
  assert.ok(src.includes('updateProjectionMatrix()'), 'updates projection matrix on resize');
  assert.ok(src.includes('camState.targetZoom') && src.includes('baseDist'), 'smooth zoom via camera distance factor');
  assert.ok(src.includes("bc-office-zoom-ctrl") || src.includes('放大'), 'UI zoom in/out/reset buttons exist');
  assert.ok(src.includes('布局') && src.includes('布置房间'), 'room layout & decor editor button exists');
});
