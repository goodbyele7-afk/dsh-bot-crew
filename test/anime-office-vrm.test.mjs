import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'office-anime-engine.js'), 'utf8');

test('OfficeRoomView integrates VRoid real-proportion VRM anime avatars loaded locally (zero external CDN)', () => {
  assert.ok(clientSrc.includes('office-anime-engine.js'), 'client loads anime engine vendor script');
  assert.ok(clientSrc.includes('three-vrm.js') && clientSrc.includes('gltf-loader.js'), 'loads VRM and GLTF loader from plugin local routes');
  assert.ok(clientSrc.includes('assets/anime/base.vrm'), 'loads base VRM model via local plugin route');
  assert.ok(clientSrc.includes('OfficeAnimeEngine'), 'uses OfficeAnimeEngine to build avatars');
  assert.ok(fs.existsSync(path.join(root, 'assets', 'anime', 'base.vrm')), 'base.vrm bundled in assets');
  assert.ok(fs.existsSync(path.join(root, 'lib', 'office-anime-engine.js')), 'anime engine module exists');
});

test('Anime engine is CSP-safe (no eval / new Function) and implements hairstyle sculpting, texture recolor, IK pose & name badge', () => {
  assert.ok(!engineSrc.includes('new Function(') && !engineSrc.includes('eval('), 'no eval/new Function in anime engine');
  for (const fn of ['sculptHair', 'recolorHairTexture', 'attachFittedSleeves', 'paintInnerTorso', 'createNameBadge', 'applyTypingPose', 'computeTypingArmAngles', 'buildAnimeWorkstation', 'slimSleeves']) {
    assert.ok(engineSrc.includes(fn + ':') || engineSrc.includes('function ' + fn), `exports ${fn}`);
  }
});

test('Standalone office page mode remains intact (no chat-top banner)', () => {
  assert.ok(!clientSrc.includes('officeBannerOpen'), 'no banner mode');
  assert.ok(clientSrc.includes("viewTab === 'office'"), 'standalone office page preserved');
});
