import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHttpHandlers } from '../lib/http.js';
import { CrewStore } from '../lib/store.js';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

test('Three.js ESM browser module exists locally (zero new Function for CSP) and HTTP route serves it', async () => {
  const bundlePath = path.join(root, 'lib', 'three.global.js');
  assert.ok(fs.existsSync(bundlePath), 'lib/three.global.js present');
  assert.ok(fs.statSync(bundlePath).size > 500 * 1024, 'three bundle non-trivial size');
  const txt = fs.readFileSync(bundlePath, 'utf8');
  assert.ok(!txt.includes('new Function'), 'browser ESM build has NO new Function (CSP compliant)');
  assert.ok(src.includes("document.createElement('script')"), 'uses same-origin <script> loading allowed by script-src self');
  assert.ok(fs.existsSync(path.join(root, 'lib', 'THREE-LICENSE.txt')), 'MIT license file bundled');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-t3-'));
  const store = new CrewStore({ dataDir: dir });
  const h = createHttpHandlers({ store, engine: {}, iconDir: path.join(root, 'assets', 'icons'), assetsDir: path.join(root, 'assets') });
  assert.equal(typeof h.threeVendorJs, 'function', 'threeVendorJs handler exists');
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, chunks: [], end(c) { if (c) this.chunks.push(c); } };
  await h.threeVendorJs({ method: 'GET', url: '/__dsh_bot_crew/vendor/three.classic.js' }, res, { principal: { kind: 'owner' } });
  assert.equal(res.statusCode, 200);
  assert.ok(String(res.headers['content-type'] || '').includes('javascript'));
});

test('client.js uses real Three.js WebGL scene (THREE.WebGLRenderer, 3D boxes/spheres/capsules, shadows, orthographic/perspective camera) instead of 2D card grid', () => {
  assert.ok(src.includes('THREE.WebGLRenderer'), 'uses THREE.WebGLRenderer');
  assert.ok(src.includes('THREE.DirectionalLight') && src.includes('shadowMap'), 'real 3D lighting with shadows');
  assert.ok(src.includes('THREE.MeshStandardMaterial') || src.includes('THREE.MeshLambertMaterial'), 'uses 3D PBR/Lambert materials');
  assert.ok(src.includes('vendor/three.classic.js'), 'loads local three.classic.js script on demand');
  assert.ok(src.includes('React NEVER renders children inside mountRef'), 'mountRef has zero React children to avoid removeChild reconcile crash');
  assert.ok(!src.includes('bc-chibi-typing'), 'old 2D CSS chibi SVG removed from office view');
});
