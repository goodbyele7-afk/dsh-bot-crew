import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const modPath = path.join(root, 'lib', 'office-actions3d.js');

function loadMod() {
  assert.ok(fs.existsSync(modPath), 'lib/office-actions3d.js exists');
  return globalThis.OfficeActions3D;
}
globalThis.OfficeActions3D = undefined;

await import(pathToFileURL(modPath).href);

test('office-actions3d module exists, is CSP-safe, and exposes grid + director APIs', () => {
  const mod = loadMod();
  const src = fs.readFileSync(modPath, 'utf8');
  assert.ok(!src.includes('eval(') && !src.includes('new Function('), 'no eval or new Function');
  assert.equal(typeof mod.createGrid, 'function');
  assert.equal(typeof mod.chooseHandoffKind, 'function');
  assert.equal(typeof mod.createActionDirector, 'function');
});

test('Review fix: B1/B2 receiver is locked during catch phase so no concurrent session or ambient overrides them', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.3 });
  d.setActors([
    { id: 'a', x: -2, z: -1, rotY: 0 },
    { id: 'b', x: 2, z: -1, rotY: 0 },
    { id: 'c', x: 0, z: 3, rotY: 0 },
  ]);
  d.setObstacles([], []);
  d.requestHandoff('a', 'b', 0, 'B1');
  let sawLocked = false;
  for (let i = 1; i <= 30; i++) {
    d.update(i * 0.08, 0.08);
    const snap = d.getDebugSnapshot();
    const s = snap.activeSessions[0];
    // Check via attempting a new handoff onto b at t~1.6s (mid receive)
    if (i === 20) {
      const r = d.requestHandoff('c', 'b', 1.6, 'B2');
      assert.notEqual(r.accepted, true, 'receiver b must not accept a second concurrent handoff mid-catch');
      const bg = d.getActors().get('b').gesture;
      assert.ok(bg === 'receive' || bg === 'reachDesk' || bg === 'watchFly', 'receiver gesture stays reactive (' + bg + ', not overwritten by ambient)');
      sawLocked = true;
    }
  }
  assert.ok(sawLocked);
  d.dispose();
});

test('Review fix: ambient gestures are staggered on initialization instead of firing for all actors on first update tick', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.2 });
  d.setActors(Array.from({ length: 6 }, (_, i) => ({ id: 'b' + i, x: i * 2, z: 0, rotY: 0 })));
  d.setObstacles([], []);
  // First update at nowSec = 100 (simulating page open at 100s) must NOT trigger all 6 at once
  d.update(100, 0.05);
  const activeGestures = Array.from(d.getActors().values()).filter((a) => a.ambientKind && a.gesture !== 'none');
  assert.ok(activeGestures.length < 6, `not all actors fire ambient simultaneously on first frame (${activeGestures.length}/6)`);
  d.dispose();
});

test('Review fix: chair side-step spot avoids nearby furniture obstacles (never steps into neighbor furniture box)', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.5 });
  d.setActors([
    { id: 'a', x: 0, z: 0, rotY: 0 },
    { id: 'b', x: 5, z: 4, rotY: 0 },
  ]);
  // Block BOTH left and right side of chair so no valid lateral stand spot exists -> A/C must fallback to B
  d.setObstacles([{ minX: 0.6, maxX: 1.8, minZ: -1, maxZ: 1 }, { minX: -1.8, maxX: -0.6, minZ: -1, maxZ: 1 }], []);
  const r = d.requestHandoff('a', 'b', 0, 'C');
  assert.ok(r.accepted && r.kind.startsWith('B'), `blocked side step must fallback to B, got ${r.kind}`);
  d.dispose();
});

test('Grid A* routes around furniture obstacles without stepping into blocked cells or cutting corners', () => {
  const { createGrid } = loadMod();
  const g = createGrid({ cellSize: 0.35, minX: -6, maxX: 6, minZ: -6, maxZ: 6 });
  // Solid wall with a gap on the right
  g.setObstacles([{ minX: -4, maxX: 2, minZ: -0.4, maxZ: 0.4 }]);
  const path = g.findAStar({ x: 0, z: -2.5 }, { x: 0, z: 2.5 }, 'botA');
  assert.ok(Array.isArray(path) && path.length >= 3, 'path found around wall');
  assert.ok(path[path.length - 1].x !== undefined && Math.abs(path[path.length - 1].z - 2.5) < 1e-6, 'reaches goal z');
  // Every segment must be collision-free (no line passing through the solid wall x in [-4,2], z in [-0.4,0.4])
  let prev = { x: 0, z: -2.5 };
  for (const pt of path) {
    assert.ok(g.isSegmentClear(prev, pt, 'botA'), `segment ${JSON.stringify(prev)}->${JSON.stringify(pt)} must not cross obstacle`);
    prev = pt;
  }
});

test('Grid reservations prevent two walkers from occupying overlapping cells and are released per owner', () => {
  const { createGrid } = loadMod();
  const g = createGrid({ cellSize: 0.35, minX: -5, maxX: 5, minZ: -5, maxZ: 5 });
  g.setObstacles([]);
  const [cx, cz] = g.worldToCell(0, 0);
  assert.equal(g.isWalkable(cx, cz, 'other'), true);
  g.reserveCells([{ x: 0, z: 0 }], 'botA');
  assert.equal(g.isWalkable(cx, cz, 'botA'), true, 'owner can still traverse own reservation');
  assert.equal(g.isWalkable(cx, cz, 'other'), false, 'other walker blocked by reservation');
  // A path from other bot should detour around reserved cell
  const p = g.findAStar({ x: -1.5, z: 0 }, { x: 1.5, z: 0 }, 'other');
  assert.ok(p && p.length > 0);
  g.releaseByOwner('botA');
  assert.equal(g.isWalkable(cx, cz, 'other'), true, 'released reservation becomes walkable');
});

test('Aisle route (plan A) routes via main aisles and returns null when blocked so caller can fall back to B', () => {
  const { createGrid } = loadMod();
  const g = createGrid({ cellSize: 0.35, minX: -6, maxX: 6, minZ: -6, maxZ: 6 });
  g.setObstacles([]);
  const ok = g.findAisleRoute({ x: -2, z: -2 }, { x: 2, z: 2 }, 'b1');
  assert.ok(Array.isArray(ok) && ok.length >= 2, 'open aisle route exists');
  // Completely enclose goal with solid obstacles -> no route
  g.setObstacles([{ minX: -1.5, maxX: 5, minZ: 1.5, maxZ: 3 }, { minX: 1.2, maxX: 3, minZ: -6, maxZ: 6 }]);
  const blocked = g.findAisleRoute({ x: -2, z: 0 }, { x: 3.5, z: 0 }, 'b1');
  assert.equal(blocked, null);
});

test('ActionDirector: A/C auto-downgrade to B* when A* and aisle routes are unreachable, no crash', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.1 }); // random low -> prefers C/A
  d.setActors([
    { id: 'a', name: 'DeepSeek', x: -2, z: 0, rotY: 0 },
    { id: 'b', name: 'Kimi', x: 2, z: 0, rotY: 0 },
  ]);
  // Encase target b behind impenetrable wall from a (a corridor around perimeter of map? close full wall across map)
  d.setObstacles([{ minX: -20, maxX: 20, minZ: -0.2, maxZ: 0.2 }], []);
  const res = d.requestHandoff('a', 'b', 0, 'C');
  assert.ok(res && res.accepted === true, 'handoff still accepted via fallback');
  assert.ok(res.kind.startsWith('B'), `expected fallback to B kind, got ${res.kind}`);
  const actors = d.getActors();
  // Nobody should be in a walking state when downgraded to B
  for (const a of actors.values()) assert.ok(!a.state.startsWith('walk'), `no walking after fallback (${a.state})`);
  d.dispose();
});

test('ActionDirector enforces per-bot and pair mutual exclusion (no overlapping deliveries on same actor)', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.5 });
  d.setActors([
    { id: 'a', name: 'A', x: -2, z: -1, rotY: 0 },
    { id: 'b', name: 'B', x: 2, z: -1, rotY: 0 },
    { id: 'c', name: 'C', x: 0, z: 2, rotY: 0 },
  ]);
  d.setObstacles([], []);
  const r1 = d.requestHandoff('a', 'b', 0, 'C');
  assert.equal(r1.accepted, true);
  assert.equal(r1.kind, 'C');
  // Advance a tiny bit so state machine enters walk stage
  d.update(0.6, 0.6);
  // Now a is walking -> a cannot start another handoff concurrently as sender
  const r2 = d.requestHandoff('a', 'c', 0.65, 'B1');
  assert.equal(r2.accepted, false, 'busy walker cannot start concurrent action immediately');
  // And queued request for pair (a,b) while pair lock active must not spawn second active session
  const snap = d.getDebugSnapshot();
  assert.ok(snap.activeSessions.filter((s) => (s.fromId === 'a' && s.toId === 'b') || (s.fromId === 'b' && s.toId === 'a')).length === 1, 'only one active session per pair');
  d.dispose();
});

test('ActionDirector full A/C walk cycle returns sender to exact home pose with seatBlend=1 and releases reservations', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.99 });
  d.setActors([
    { id: 'a', name: 'A', x: -2, z: -1, rotY: 0 },
    { id: 'b', name: 'B', x: 2, z: -1, rotY: 0 },
  ]);
  d.setObstacles([], []);
  const r = d.requestHandoff('a', 'b', 0, 'C');
  assert.equal(r.accepted, true);
  assert.equal(r.kind, 'C');
  // Simulate 30 seconds of 0.1s steps — more than enough for stand+walk+deliver+return+sit
  let t = 0;
  for (let i = 0; i < 300; i++) { t += 0.1; d.update(t, 0.1); }
  const snap = d.getDebugSnapshot();
  assert.equal(snap.activeSessions.length, 0, 'all sessions completed and cleaned up');
  assert.equal(snap.reservationCount, 0, 'all grid reservations released');
  const a = d.getActors().get('a');
  assert.equal(a.state, 'idleSeated');
  assert.equal(a.seatBlend, 1);
  assert.ok(Math.hypot(a.x - (-2), a.z - (-1)) < 0.08, `returned home (${a.x}, ${a.z})`);
  assert.ok(Math.abs(a.rotY) < 0.05, 'rotY restored to home rotY=0');
  d.dispose();
});

test('chooseHandoffKind returns all of A, B* and C across random samples and never returns invalid kind', () => {
  const { chooseHandoffKind } = loadMod();
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const k = chooseHandoffKind(4.0, i / 200);
    assert.ok(['A', 'C', 'B1', 'B2', 'B3'].includes(k), `valid kind ${k}`);
    seen.add(k);
  }
  assert.ok(seen.size >= 4, `diverse kinds chosen: ${[...seen].join(',')}`);
});

test('B1 plane handoff spawns visible plane projectile in flight and lands cleanly without walking', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.3 });
  d.setActors([
    { id: 'a', name: 'A', x: -2, z: -1, rotY: 0 },
    { id: 'b', name: 'B', x: 2, z: -1, rotY: 0 },
  ]);
  d.setObstacles([], []);
  const r = d.requestHandoff('a', 'b', 0, 'B1');
  assert.equal(r.accepted, true);
  assert.equal(r.kind, 'B1');
  let sawFlyingPlane = false;
  for (let i = 0; i < 40; i++) {
    d.update(0.05 * (i + 1), 0.05);
    const projs = d.getProjectiles();
    if (projs.some((p) => p.kind === 'plane' && p.visible && p.y > 0.3)) sawFlyingPlane = true;
  }
  assert.ok(sawFlyingPlane, 'plane projectile flew through the air');
  // After 15s everything cleaned up
  for (let i = 0; i < 300; i++) d.update(2 + i * 0.05, 0.05);
  assert.equal(d.getProjectiles().filter((p) => p.visible).length, 0, 'landed plane cleaned up');
  assert.equal(d.getDebugSnapshot().activeSessions.length, 0);
  d.dispose();
});

test('Actor standing position transitions via SIDE of chair, NEVER passes through backrest (local z >= -0.36)', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.9 });
  d.setActors([
    { id: 'a', name: 'A', x: 0, z: -1, rotY: 0 }, // facing +Z, chair backrest at local z=-0.52
    { id: 'b', name: 'B', x: 4, z: 2, rotY: 0 },
  ]);
  d.setObstacles([], []);
  d.requestHandoff('a', 'b', 0, 'C');
  let minLocalZDuringStand = 0;
  for (let i = 1; i <= 40; i++) {
    d.update(i * 0.05, 0.05);
    const a = d.getActors().get('a');
    // Relative position to home anchor in local frame (rotY=0 => localZ = a.z - homeZ)
    const localZ = a.z - (-1);
    const localX = Math.abs(a.x - 0);
    if (localZ < -0.42 && localX < 0.35) minLocalZDuringStand = localZ; // directly behind backrest zone
  }
  assert.ok(minLocalZDuringStand >= -0.42, `character must NOT step through backrest; minLocalZ=${minLocalZDuringStand}`);
  d.dispose();
});

test('A/C sessions always complete within 30s of simulation time and leave zero stuck locks', () => {
  const { createActionDirector } = loadMod();
  for (const kind of ['A', 'C']) {
    const d = createActionDirector({ random: () => 0.5 });
    d.setActors([{ id: 'a', x: -2.5, z: -1, rotY: 0 }, { id: 'b', x: 2.5, z: -1, rotY: 0 }]);
    d.setObstacles([], []);
    d.requestHandoff('a', 'b', 0, kind);
    let t = 0;
    for (let i = 0; i < 300; i++) { t += 0.1; d.update(t, 0.1); }
    assert.equal(d.getDebugSnapshot().activeSessions.length, 0, `kind ${kind} session finished within 30s`);
    assert.equal(d.getActors().get('a').state, 'idleSeated');
    d.dispose();
  }
});

test('Stand-up rises IN PLACE first (XY stays near seat until seatBlend reaches 0) before moving laterally', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.5 });
  d.setActors([{ id: 'a', x: 0, z: -1, rotY: 0 }, { id: 'b', x: 5, z: 3, rotY: 0 }]);
  d.setObstacles([], []);
  d.requestHandoff('a', 'b', 0, 'C');
  // At t=0.25s (halfway up), actor should NOT have moved horizontally far from home chair while still half-seated
  d.update(0.25, 0.25);
  const a = d.getActors().get('a');
  const movedXY = Math.hypot(a.x - 0, a.z - (-1));
  assert.ok(a.seatBlend < 1, 'already rising');
  assert.ok(movedXY < 0.08, `actor must rise in place before stepping out (movedXY=${movedXY.toFixed(3)})`);
  d.dispose();
});

test('Visit spot is in FRONT-side of target (local z >= -0.1 when rotY=0) never behind backrest', () => {
  const { createActionDirector } = loadMod();
  const d = createActionDirector({ random: () => 0.5 });
  d.setActors([{ id: 'a', x: 0, z: -3, rotY: 0 }, { id: 'b', x: 0, z: 0, rotY: 0 }]);
  d.setObstacles([], []);
  d.requestHandoff('a', 'b', 0, 'C');
  let t = 0;
  for (let i = 0; i < 200; i++) {
    t += 0.1; d.update(t, 0.1);
    const s = d.getDebugSnapshot().activeSessions[0];
    if (s && s.stage === 'deliver') break;
  }
  const a = d.getActors().get('a');
  assert.ok(a.z >= -0.15, `visitor stands beside/in front of chair, not behind backrest (z=${a.z})`);
  d.dispose();
});
