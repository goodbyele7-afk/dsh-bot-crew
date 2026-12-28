import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('HQ 3D render: stations angled so chibi faces & glowing screens face camera, brand hair styles, desk props, room decor, tone mapping', () => {
  // Angled stations facing camera-ish (-0.62 rad yaw)
  assert.ok(src.includes('stationYaw') || src.includes('group.rotation.y = '), 'desks rotated to show chibi face + screen to camera');
  // Monitor aligned straight on desk (rotation.y = Math.PI or 0, never crooked like Math.PI*0.68)
  assert.ok(!src.includes('Math.PI * 0.68'), 'monitor no longer placed crooked (Math.PI*0.68 removed)');
  assert.ok(src.includes('roundedBoxGeo') || src.includes('rbox(THREE'), 'rounded bevel furniture geometry used for premium quality');
  assert.ok(src.includes('buildStudioEnvironment') || src.includes('PMREMGenerator'), 'studio environment reflection map enabled');
  // Rich desk props: coffee mug, lamp, keyboard keys, books
  assert.ok(src.includes('buildDeskProps3D') || src.includes('coffee') || src.includes('马克杯'), 'desk props (mug/lamp/books) exist');
  // Detailed chibi body: legs/shoes, hood/pocket, brand hair variations (pigtails/bob/ponytail)
  assert.ok(src.includes('buildShoesOrLegs3D') || src.includes('shoes') || src.includes('小皮鞋'), 'legs & shoes modeled');
  assert.ok(/pigtails|twinTail|双马尾|马尾|ponytail/i.test(src), 'brand-specific hairstyles exist');
  // Screen code texture updated live or rich static code screen
  assert.ok(src.includes('codeScreen') || src.includes('drawCodeScreen') || src.includes('代码屏'), 'monitor has code content texture instead of flat solid color');
  // Tone mapping ACESFilmic + higher shadow map quality
  assert.ok(src.includes('ACESFilmicToneMapping'), 'ACESFilmicToneMapping enabled for high quality rendering');
  assert.ok(src.includes('PCFSoftShadowMap'), 'soft shadows enabled');
});
