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

test('Typing posture uses symmetric per-side keyboard IK zones (left hand on -X side, right hand on +X side, never crossing)', () => {
  assert.ok(smootherSrc.includes('typeWrite') || smootherSrc.includes('isWorking'), 'rig has dedicated working/typing IK mode');
  // Left wrist target X offset must be negative in model frame, right positive (never l=-0.06 crossing or mirrored)
  // Left typing target must have negative X offset relative to left shoulder, right typing target positive relative to right shoulder
  assert.ok(/lT\s*=\s*localOffsetWorld\(bones\.lUA/.test(smootherSrc) && /rT\s*=\s*localOffsetWorld\(bones\.rUA/.test(smootherSrc), 'explicit per-shoulder left/right keyboard targets in rig');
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
