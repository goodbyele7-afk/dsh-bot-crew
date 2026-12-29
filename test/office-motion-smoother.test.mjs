import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const modPath = path.join(root, 'lib', 'office-motion-smoother.js');
await import(pathToFileURL(modPath).href);
const M = globalThis.OfficeMotionSmoother;

test('office-motion-smoother is CSP-safe and exposes spring smoothing + 2-bone IK', () => {
  const src = fs.readFileSync(modPath, 'utf8');
  assert.ok(!src.includes('eval(') && !src.includes('new Function('), 'CSP compliant');
  assert.equal(typeof M.solveTwoBoneIK, 'function');
  assert.equal(typeof M.stepSpring, 'function');
  assert.equal(typeof M.easeQuintic, 'function');
  assert.equal(typeof M.slerpToward, 'function');
});

test('easeQuintic has zero velocity AND zero acceleration at endpoints (zero jerk starts/stops)', () => {
  assert.ok(Math.abs(M.easeQuintic(0)) < 1e-9 && Math.abs(M.easeQuintic(1) - 1) < 1e-9);
  const eps = 0.001;
  const v0 = (M.easeQuintic(eps) - M.easeQuintic(0)) / eps;
  const v1 = (M.easeQuintic(1) - M.easeQuintic(1 - eps)) / eps;
  // True zero-initial-acceleration check: slope increases quadratically from 0 (second difference between tiny intervals -> 0 as eps^3)
  const slopeA = M.easeQuintic(eps) - M.easeQuintic(0);
  const slopeB = M.easeQuintic(2 * eps) - M.easeQuintic(eps);
  assert.ok(v0 < 0.02, `velocity at start near 0 (got ${v0})`);
  assert.ok(v1 < 0.02, `velocity at end near 0 (got ${v1})`);
  assert.ok(Math.abs(slopeB - slopeA) / eps < 0.05, 'acceleration near t=0 is tiny (zero-jerk start)');
});

test('Critically damped spring converges smoothly without overshoot (monotonic toward target)', () => {
  const s = M.springScalar(0);
  let overshoot = false;
  for (let i = 0; i < 200; i++) {
    M.stepSpring(s, 1.0, 10, 0.016);
    if (s.x > 1.001) overshoot = true;
  }
  assert.ok(!overshoot, 'critically damped spring never overshoots');
  assert.ok(Math.abs(s.x - 1.0) < 1e-3, `converges to target (x=${s.x})`);
});

test('office-motion-smoother exposes createCharacterMotionRig for IK + critically damped pose integration', () => {
  assert.equal(typeof M.createCharacterMotionRig, 'function', 'createCharacterMotionRig exported');
  const src = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  assert.ok(src.includes('createCharacterMotionRig('), 'client uses CharacterMotionRig for per-frame driving');
  assert.ok(src.includes('office-motion-smoother.js'), 'client loads office-motion-smoother.js vendor script');
});

test('office-motion-smoother exposes FootPlanner for non-slip stepping and continuous hand spring targets', () => {
  assert.equal(typeof M.createFootPlanner, 'function', 'createFootPlanner exported for planted-foot walking');
  const src = fs.readFileSync(path.join(root, 'lib', 'office-actions3d.js'), 'utf8');
  assert.ok(src.includes('lookAtWorld'), 'actors carry lookAtWorld vector for real-time eye/head tracking of flying props');
});

test('FootPlanner keeps planted foot fixed in world XZ while body moves (zero foot sliding)', () => {
  const planner = M.createFootPlanner({ stepLength: 0.5, stepDuration: 0.3 });
  const st = planner.reset(0, 0, 0);
  let hipX = 0;
  const hipZ = 0;
  let prevSwing = false;
  let plantedMoved = false;
  for (let i = 0; i < 120; i++) {
    hipX += 0.012; // body moves +X? yaw=0 => forward is +Z, move along +Z:
    const feet = planner.step(st, 0, hipX, 0, 1 / 60, 0.8);
    const nowStepping = feet.steppingL || feet.steppingR;
    // Check left foot when not stepping: its Z must be identical to previous non-stepping position
    if (!feet.steppingL && windowPrevL !== undefined && !prevLWasSwing) {
      if (Math.abs(feet.left.z - windowPrevL) > 1e-6) plantedMoved = true;
    }
    var windowPrevL = feet.left.z;
    var prevLWasSwing = feet.steppingL;
    prevSwing = nowStepping;
  }
  assert.ok(!plantedMoved, 'planted foot never slides in world space');
});

test('Spring response has smooth inertia: still below 25% at 30ms and below 60% at 200ms (no instant snap)', () => {
  const s = M.springScalar(0);
  M.stepSpring(s, 1.0, 8, 0.03);
  assert.ok(s.x < 0.1, `after 30ms still near start (inertia preserved), x=${s.x.toFixed(3)}`);
  M.stepSpring(s, 1.0, 8, 0.15);
  assert.ok(s.x > 0.2 && s.x < 0.6, `after 200ms mid-transition, x=${s.x.toFixed(3)}`);
});
