import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const engineSrc = fs.readFileSync(path.join(root, 'lib', 'office-anime-engine.js'), 'utf8');
const actionsSrc = fs.readFileSync(path.join(root, 'lib', 'office-actions3d.js'), 'utf8');

test('OfficeAnimeEngine exports applyActionPose for full-body walk/gesture/expression driving', () => {
  assert.ok(engineSrc.includes('function applyActionPose('), 'applyActionPose function defined');
  assert.ok(/applyActionPose:\s*applyActionPose/.test(engineSrc), 'applyActionPose exported on OfficeAnimeEngine');
});

test('Action module provides buildActionProp for plane, paper, note, folder, mug props', () => {
  assert.ok(actionsSrc.includes('function buildActionProp('), 'buildActionProp defined');
  for (const k of ["'plane'", "'paper'", "'note'", "'folder'", "'mug'"]) {
    assert.ok(actionsSrc.includes("kind === " + k), `prop kind ${k} handled`);
  }
});

test('Pose system supports seated->standing blend and walk leg cycle parameters', () => {
  assert.ok(engineSrc.includes('seatBlend') || actionsSrc.includes('seatBlend'), 'seatBlend parameter present in pose pipeline');
});

test('client.js, http.js and index.js wire office-actions3d.js, ActionDirector, demo trigger and cleanup', () => {
  const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  const httpSrc = fs.readFileSync(path.join(root, 'lib', 'http.js'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
  assert.ok(httpSrc.includes('office-actions3d.js'), 'http.js vendor route maps office-actions3d.js');
  assert.ok(indexSrc.includes('/vendor/office-actions3d.js'), 'index.js plugin route list includes /vendor/office-actions3d.js');
  assert.ok(client.includes('office-actions3d.js') && client.includes('OfficeActions3D'), 'client loads and uses OfficeActions3D');
  assert.ok(client.includes('createActionDirector('), 'client instantiates action director');
  assert.ok(client.includes('createCharacterMotionRig(') || client.includes('applyActionPose('), 'client drives full-body motion rig');
  assert.ok(client.includes('演示互动'), 'demo interaction button present');
  assert.ok(/actionDirector\.dispose\(\)/.test(client), 'action director disposed on unmount');
  // Real event integration: only new messages trigger, old history seeded as seen
  assert.ok(client.includes('actionSeenMsgIds'), 'message dedup set for action triggering present');
});
