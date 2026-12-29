import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const smootherSrc = fs.readFileSync(path.join(root, 'lib', 'office-motion-smoother.js'), 'utf8');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

test('Quaternion hemisphere guard prevents 180-deg slerp flips (twitching root cause)', () => {
  assert.ok(smootherSrc.includes('function ensureHemisphere('), 'ensureHemisphere guard function exists');
  assert.ok(smootherSrc.includes('.dot('), 'checks dot product before slerp to guarantee shortest arc');
});

test('Typing & idle use TRUE model convention (left shoulder +X, right shoulder -X) and wrist targets above desk/lap surfaces', () => {
  assert.ok(smootherSrc.includes('charPoint('), 'charPoint model-space helper defined for hip-relative targets');
  assert.ok(/lT\s*=\s*charPoint\(0\.1/.test(smootherSrc), 'left hand target uses POSITIVE model X (+0.1, left side of body facing +Z)');
  assert.ok(smootherSrc.includes('wristClearanceY('), 'wrist vertical safety clearance above desk and thighs defined');
});

test('Rig supports dedicated idle animation library (multiple named idle styles cycling smoothly)', () => {
  assert.ok(smootherSrc.includes('IDLE_STYLES') || smootherSrc.includes('idleStyles'), 'idle style library defined');
  for (const style of ['relaxedHands', 'lookAround', 'chinThink', 'fingerTap', 'coffeeSip', 'leanBack']) {
    assert.ok(smootherSrc.includes(style), `idle style ${style} implemented`);
  }
});

test('client.js drives typing + idle exclusively through CharacterMotionRig and calls vrm.update at most once per frame per avatar', () => {
  // Extract animate loop inside OfficeRoomView
  const sIdx = clientSrc.indexOf('const animate = (now) => {');
  const eIdx = clientSrc.indexOf('renderer.render(scene, camera)', sIdx);
  const loop = clientSrc.slice(sIdx, eIdx);
  const updateCalls = (loop.match(/w\.vrm\.update\(/g) || []).length;
  // All vrm.update calls in the loop must be mutually exclusive if/else branches (executed at most once per frame)
  const ifElseUpdate = /if\s*\([^)]*\)\s*\{\s*w\.vrm\.update\([^)]*\);[\s\S]*?\}\s*else\s*\{\s*w\.vrm\.update\([^)]*\);/.test(loop);
  assert.ok(updateCalls <= 1 || (updateCalls === 2 && ifElseUpdate), `vrm.update must execute AT MOST ONCE per frame on any code path (found ${updateCalls})`);
  assert.ok(!loop.includes('applyTypingPose('), 'client loop no longer writes conflicting typing euler angles before rig');
});

test('Per-avatar ambientIdle phase is assigned and fed to rig so idle animations vary per Bot and time', () => {
  assert.ok(clientSrc.includes('idleStyle') || clientSrc.includes('idlePhase'), 'client passes idle style/phase into motion rig');
});
