/**
 * office-actions3d.js — Action director, reservation grid, A* & aisle routing for Bot Crew 3D office.
 * Pure JS (CSP-safe, no eval / new Function). Exposes window.OfficeActions3D in browser and module.exports in Node.
 * Three.js dependent prop builders are exposed via buildActionProp(THREE, kind).
 */
(function (root) {
  'use strict';

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function angleLerp(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  // ---------------- ActionGrid: obstacle + reservation A* & aisle planner ----------------

  function createGrid(opts) {
    opts = opts || {};
    var cs = opts.cellSize || 0.35;
    var minX = opts.minX !== undefined ? opts.minX : -7.1;
    var maxX = opts.maxX !== undefined ? opts.maxX : 7.1;
    var minZ = opts.minZ !== undefined ? opts.minZ : -5.1;
    var maxZ = opts.maxZ !== undefined ? opts.maxZ : 8.8;
    var cols = Math.ceil((maxX - minX) / cs);
    var rows = Math.ceil((maxZ - minZ) / cs);
    var baseBlocked = new Uint8Array(cols * rows);
    var reservations = new Map(); // cellIndex -> ownerId
    var inflate = opts.inflate !== undefined ? opts.inflate : 0.2;

    function idx(cx, cz) { return cz * cols + cx; }
    function inBounds(cx, cz) { return cx >= 0 && cz >= 0 && cx < cols && cz < rows; }
    function worldToCell(x, z) { return [clamp(Math.floor((x - minX) / cs), 0, cols - 1), clamp(Math.floor((z - minZ) / cs), 0, rows - 1)]; }
    function cellToWorld(cx, cz) { return { x: minX + (cx + 0.5) * cs, z: minZ + (cz + 0.5) * cs }; }

    function isWalkable(cx, cz, selfId) {
      if (!inBounds(cx, cz)) return false;
      var i = idx(cx, cz);
      if (baseBlocked[i]) return false;
      var owner = reservations.get(i);
      if (owner !== undefined && owner !== selfId) return false;
      return true;
    }

    function setObstacles(rects) {
      baseBlocked.fill(0);
      for (var r = 0; r < (rects || []).length; r++) {
        var rc = rects[r];
        if (!rc) continue;
        var x0 = Math.min(rc.minX, rc.maxX) - inflate, x1 = Math.max(rc.minX, rc.maxX) + inflate;
        var z0 = Math.min(rc.minZ, rc.maxZ) - inflate, z1 = Math.max(rc.minZ, rc.maxZ) + inflate;
        var c0 = Math.max(0, Math.floor((x0 - minX) / cs)), c1 = Math.min(cols - 1, Math.floor((x1 - minX) / cs));
        var r0 = Math.max(0, Math.floor((z0 - minZ) / cs)), r1 = Math.min(rows - 1, Math.floor((z1 - minZ) / cs));
        for (var cz = r0; cz <= r1; cz++) for (var cx = c0; cx <= c1; cx++) baseBlocked[idx(cx, cz)] = 1;
      }
    }

    function reserveCells(points, ownerId) {
      var out = [];
      for (var i = 0; i < (points || []).length; i++) {
        var p = points[i];
        var c = worldToCell(p.x, p.z);
        var key = idx(c[0], c[1]);
        if (inBounds(c[0], c[1]) && !baseBlocked[key]) {
          reservations.set(key, ownerId);
          out.push(key);
        }
      }
      return out;
    }
    function releaseByOwner(ownerId) {
      for (var entry of Array.from(reservations.entries())) {
        if (entry[1] === ownerId) reservations.delete(entry[0]);
      }
    }
    function releaseCellKeys(keys) {
      for (var i = 0; i < (keys || []).length; i++) reservations.delete(keys[i]);
    }

    // Supercover line check: sample every cs*0.45 along segment and also verify perpendicular shoulder clearance
    function isSegmentClear(a, b, selfId) {
      var dx = b.x - a.x, dz = b.z - a.z;
      var dist = Math.hypot(dx, dz);
      var steps = Math.max(1, Math.ceil(dist / (cs * 0.42)));
      var nx = dist > 1e-6 ? -dz / dist : 0, nz = dist > 1e-6 ? dx / dist : 0;
      for (var s = 0; s <= steps; s++) {
        var t = s / steps;
        var x = a.x + dx * t, z = a.z + dz * t;
        var c = worldToCell(x, z);
        if (!isWalkable(c[0], c[1], selfId)) return false;
      }
      return true;
    }

    function nearestWalkable(cx, cz, selfId) {
      if (isWalkable(cx, cz, selfId)) return [cx, cz];
      for (var rad = 1; rad <= 8; rad++) {
        for (var dz = -rad; dz <= rad; dz++) for (var dx = -rad; dx <= rad; dx++) {
          if (Math.abs(dx) !== rad && Math.abs(dz) !== rad) continue;
          if (isWalkable(cx + dx, cz + dz, selfId)) return [cx + dx, cz + dz];
        }
      }
      return null;
    }

    var DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

    function findAStarRaw(start, goal, selfId) {
      var sc = worldToCell(start.x, start.z), gc = worldToCell(goal.x, goal.z);
      var sCell = nearestWalkable(sc[0], sc[1], selfId), gCell = nearestWalkable(gc[0], gc[1], selfId);
      if (!sCell || !gCell) return null;
      var si = idx(sCell[0], sCell[1]), gi = idx(gCell[0], gCell[1]);
      if (si === gi) return [start, goal];
      var gScore = new Float64Array(cols * rows).fill(Infinity);
      var closed = new Uint8Array(cols * rows);
      var came = new Int32Array(cols * rows).fill(-1);
      var open = [{ i: si, x: sCell[0], z: sCell[1], f: 0 }];
      gScore[si] = 0;
      var iter = 0;
      while (open.length && iter++ < 8000) {
        var bestK = 0;
        for (var k = 1; k < open.length; k++) if (open[k].f < open[bestK].f) bestK = k;
        var cur = open.splice(bestK, 1)[0];
        if (cur.i === gi) break;
        if (closed[cur.i]) continue;
        closed[cur.i] = 1;
        for (var d = 0; d < 8; d++) {
          var nx2 = cur.x + DIRS[d][0], nz2 = cur.z + DIRS[d][1];
          if (!isWalkable(nx2, nz2, selfId)) continue;
          if (d >= 4) {
            // Never cut diagonally through corners
            if (!isWalkable(cur.x + DIRS[d][0], cur.z, selfId) || !isWalkable(cur.x, cur.z + DIRS[d][1], selfId)) continue;
          }
          var ni = idx(nx2, nz2);
          if (closed[ni]) continue;
          var ng = gScore[cur.i] + DIRS[d][2];
          if (ng < gScore[ni]) {
            gScore[ni] = ng; came[ni] = cur.i;
            var h = Math.hypot(gCell[0] - nx2, gCell[1] - nz2);
            open.push({ i: ni, x: nx2, z: nz2, f: ng + h });
          }
        }
      }
      if (came[gi] === -1) return null;
      var cellsOut = [];
      for (var c = gi; c !== -1; c = came[c]) { var cx = c % cols, cz = Math.floor(c / cols); cellsOut.push(cellToWorld(cx, cz)); }
      cellsOut.reverse();
      // Prepend actual start (if start itself clear) and append exact goal (if goal spot clear)
      var raw = cellsOut;
      if (isSegmentClear(start, raw[0], selfId)) raw.unshift({ x: start.x, z: start.z });
      if (isSegmentClear(raw[raw.length - 1], goal, selfId)) raw.push({ x: goal.x, z: goal.z });
      // Line-of-sight smoothing so paths have clean straight segments without 8-dir stair-steps
      var smooth = [raw[0]];
      var i = 0;
      while (i < raw.length - 1) {
        var j = raw.length - 1;
        while (j > i + 1 && !isSegmentClear(raw[i], raw[j], selfId)) j--;
        smooth.push(raw[j]);
        i = j;
      }
      return smooth;
    }

    function findAStar(start, goal, selfId) {
      return findAStarRaw(start, goal, selfId);
    }

    // Plan A: route via orthogonal aisle corridors (horizontal Z aisles + vertical X aisles), shortest clear polyline wins
    function findAisleRoute(start, goal, selfId) {
      var hAisles = [-3.6, -1.4, 1.6, 3.9, -4.5];
      var vAisles = [0, -5.3, 5.3];
      var candidates = [];
      for (var i = 0; i < hAisles.length; i++) {
        var z = hAisles[i];
        candidates.push([start, { x: start.x, z: z }, { x: goal.x, z: z }, goal]);
      }
      for (var j = 0; j < vAisles.length; j++) {
        var x = vAisles[j];
        candidates.push([start, { x: x, z: start.z }, { x: x, z: goal.z }, goal]);
        for (var k = 0; k < hAisles.length; k++) {
          var z2 = hAisles[k];
          candidates.push([start, { x: x, z: start.z }, { x: x, z: z2 }, { x: goal.x, z: z2 }, goal]);
        }
      }
      var best = null, bestLen = Infinity;
      for (var c = 0; c < candidates.length; c++) {
        var poly = candidates[c];
        var ok = true, len = 0;
        // Compress near-duplicate consecutive points
        var clean = [poly[0]];
        for (var p = 1; p < poly.length; p++) {
          var last = clean[clean.length - 1];
          if (Math.hypot(poly[p].x - last.x, poly[p].z - last.z) > 0.12) clean.push(poly[p]);
        }
        if (clean.length < 2) continue;
        for (var q = 0; q < clean.length - 1; q++) {
          if (!isSegmentClear(clean[q], clean[q + 1], selfId)) { ok = false; break; }
          len += Math.hypot(clean[q + 1].x - clean[q].x, clean[q + 1].z - clean[q].z);
        }
        if (ok && len < bestLen) { bestLen = len; best = clean; }
      }
      return best;
    }

    return {
      cellSize: cs, minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, cols: cols, rows: rows,
      worldToCell: worldToCell, cellToWorld: cellToWorld,
      setObstacles: setObstacles, reserveCells: reserveCells, releaseByOwner: releaseByOwner, releaseCellKeys: releaseCellKeys,
      isWalkable: isWalkable, isSegmentClear: isSegmentClear,
      findAStar: findAStar, findAisleRoute: findAisleRoute,
      reservationCount: function () { return reservations.size; },
    };
  }

  // ---------------- Weighted random handoff selection ----------------

  function chooseHandoffKind(dist, r) {
    r = r === undefined ? Math.random() : r;
    var x = ((r % 1) + 1) % 1;
    // A: 24%, C: 26%, B1 plane: 18%, B2 note/paper: 18%, B3 wave: 14%
    if (x < 0.24) return 'A';
    if (x < 0.50) return 'C';
    if (x < 0.68) return 'B1';
    if (x < 0.86) return 'B2';
    return 'B3';
  }

  // ---------------- ActionDirector ----------------

  function createActionDirector(opts) {
    opts = opts || {};
    var rng = typeof opts.random === 'function' ? opts.random : Math.random;
    var grid = createGrid({ cellSize: 0.35, minX: -7.1, maxX: 7.1, minZ: -5.1, maxZ: 8.8, inflate: opts.inflate !== undefined ? opts.inflate : 0.18 });
    var actors = new Map(); // id -> actor record
    var sessions = []; // active handoff sessions
    var queue = []; // queued handoff requests (bounded)
    var ambientEnabled = opts.ambientEnabled !== undefined ? opts.ambientEnabled : true;
    var walkSpeed = opts.walkSpeed || 1.45;
    var ambientMin = opts.ambientMin !== undefined ? opts.ambientMin : 10;
    var ambientMax = opts.ambientMax !== undefined ? opts.ambientMax : 19;
    var homeObstaclesCache = { desks: [], furn: [] };
    var disposed = false;

    var virtualNow = 0; // tracked internally so relative timers work regardless of caller clock origin
    function createActorState(info) {
      var now0 = virtualNow;
      return {
        id: String(info.id), name: String(info.name || info.id),
        homeX: Number(info.x) || 0, homeZ: Number(info.z) || 0, homeRotY: Number(info.rotY) || 0,
        seatWorld: info.seatWorld || null, // {x,y,z} seat top center in world (for accurate sitting return)
        state: 'idleSeated', seatBlend: 1,
        x: Number(info.x) || 0, z: Number(info.z) || 0, rotY: Number(info.rotY) || 0,
        gesture: 'none', gestureT: 0, expr: null,
        heldItem: null, bubbleText: '', faceTarget: null,
        nextAmbientAt: now0 + 5 + rng() * 12,
        ambientKind: null, ambientEnd: 0,
        obstacleVersion: -1,
      };
    }

    function setActors(list) {
      var next = new Map();
      for (var i = 0; i < (list || []).length; i++) {
        var info = list[i];
        var id = String(info.id);
        if (actors.has(id)) {
          var old = actors.get(id);
          old.name = String(info.name || old.name);
          old.homeX = Number(info.x) || 0; old.homeZ = Number(info.z) || 0; old.homeRotY = Number(info.rotY) || 0;
          if (info.seatWorld) old.seatWorld = info.seatWorld;
          // If idle, snap home anchor smoothly (returning walker continues its own path)
          if (old.state === 'idleSeated') { old.x = old.homeX; old.z = old.homeZ; old.rotY = old.homeRotY; }
          next.set(id, old);
        } else {
          next.set(id, createActorState(info));
        }
      }
      // Cancel sessions referencing removed actors
      for (var s = sessions.length - 1; s >= 0; s--) {
        if (!next.has(sessions[s].fromId) || !next.has(sessions[s].toId)) cleanupSession(sessions[s], true);
      }
      actors = next;
    }

    function rectFromCenterRot(cx, cz, w, d, rotY) {
      // AABB of rotated rectangle around (cx, cz)
      var c = Math.abs(Math.cos(rotY || 0)), s = Math.abs(Math.sin(rotY || 0));
      var hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2;
      return { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd };
    }

    function setObstacles(deskRects, furnitureRects) {
      homeObstaclesCache.desks = deskRects || [];
      homeObstaclesCache.furn = furnitureRects || [];
      // Rugs are floor mats (walkable) -> caller should exclude rugRound from furnitureRects
      grid.setObstacles(homeObstaclesCache.desks.concat(homeObstaclesCache.furn));
      // Force active walkers to revalidate their path next update
      for (var s = 0; s < sessions.length; s++) if (sessions[s].stage === 'walk' || sessions[s].stage === 'return') sessions[s].dirtyPath = true;
    }

    function isBusyActor(id) {
      var a = actors.get(id);
      if (!a) return true;
      if (a.state !== 'idleSeated') return true;
      for (var i = 0; i < sessions.length; i++) {
        var s = sessions[i];
        if (s.fromId === id) return true; // sender locked for full duration
        // Receiver is locked for B receive reaction only during active catch phase
        if (s.toId === id && s.receiverLocked) return true;
      }
      return false;
    }

    function pairLocked(fromId, toId) {
      for (var i = 0; i < sessions.length; i++) {
        var s = sessions[i];
        if ((s.fromId === fromId && s.toId === toId) || (s.fromId === toId && s.toId === fromId)) return true;
      }
      return false;
    }

    // Compute a clean standing spot behind the chair (local (0, -0.85) relative to desk group) for stand-up / sit-down transition
    function chairStandSpot(a, botId) {
      // Step OUT to the SIDE of the chair on whichever side is clear of furniture & other walkers (never backrest at local z=-0.52!)
      var cands = [[0.86, -0.20], [-0.86, -0.20], [0.86, 0.05], [-0.86, 0.05]];
      var c = Math.cos(a.homeRotY), s = Math.sin(a.homeRotY);
      for (var i = 0; i < cands.length; i++) {
        var lx = cands[i][0], lz = cands[i][1];
        var wx = a.homeX + lx * c + lz * s, wz = a.homeZ - lx * s + lz * c;
        var cell = grid.worldToCell(wx, wz);
        if (!grid.isWalkable(cell[0], cell[1], botId || a.id)) continue;
        var clearPeople = true;
        for (var other of actors.values()) {
          if (other.id === a.id) continue;
          if (Math.hypot(other.x - wx, other.z - wz) < 0.65) { clearPeople = false; break; }
        }
        if (clearPeople) return { x: wx, z: wz };
      }
      return null;
    }

    // Visitor standing spot in front-side of target chair (clear of desk & chair, facing receiver)
    function visitSpotFor(target, fromId) {
      var candidates = [
        { lx: 0.82, lz: 0.22 }, { lx: -0.82, lz: 0.22 }, { lx: 1.0, lz: -0.15 }, { lx: -1.0, lz: -0.15 }, { lx: 0.9, lz: -0.28 }, { lx: -0.9, lz: -0.28 },
      ];
      for (var i = 0; i < candidates.length; i++) {
        var lx = candidates[i].lx, lz = candidates[i].lz;
        var c = Math.cos(target.homeRotY), s = Math.sin(target.homeRotY);
        var wx = target.homeX + lx * c + lz * s;
        var wz = target.homeZ - lx * s + lz * c;
        // Must be walkable in grid (not inside any obstacle or reserved by someone else)
        var cell = grid.worldToCell(wx, wz);
        if (!grid.isWalkable(cell[0], cell[1], fromId)) continue;
        // Must also keep >= 0.72m from every other actor's current position (no body overlap!)
        var clear = true;
        for (var other of actors.values()) {
          if (other.id === fromId) continue;
          // Receiver sitting in chair is ~0.26m forward; 0.72m standing spacing guarantees zero overlap
          var minD = other.id === target.id ? 0.62 : 0.75;
          if (Math.hypot(other.x - wx, other.z - wz) < minD) { clear = false; break; }
        }
        if (clear) return { x: wx, z: wz };
      }
      return null;
    }

    function cleanupSession(sess, silent) {
      var fa = actors.get(sess.fromId);
      grid.releaseByOwner(sess.fromId);
      if (fa) {
        fa.heldItem = null; fa.gesture = 'none'; fa.expr = null; fa.bubbleText = ''; fa.faceTarget = null; fa.lookAtWorld = null; fa.reachWorld = null;
        if (!silent) {
          fa.state = 'idleSeated'; fa.seatBlend = 1;
          fa.x = fa.homeX; fa.z = fa.homeZ; fa.rotY = fa.homeRotY;
        }
      }
      var ta = actors.get(sess.toId);
      if (ta) {
        if (ta.heldItem === sess.heldProp) ta.heldItem = null;
        ta.gesture = 'none'; ta.expr = null; ta.bubbleText = ''; ta.faceTarget = null; ta.lookAtWorld = null; ta.reachWorld = null;
        if (!silent) { ta.state = 'idleSeated'; ta.seatBlend = 1; ta.x = ta.homeX; ta.z = ta.homeZ; ta.rotY = ta.homeRotY; }
      }
      var idx = sessions.indexOf(sess);
      if (idx >= 0) sessions.splice(idx, 1);
    }

    function planWalkPath(fa, goalPt, kind) {
      var startPt = { x: fa.x, z: fa.z };
      if (kind === 'A') {
        var p = grid.findAisleRoute(startPt, goalPt, fa.id);
        if (p && p.length >= 2) return p;
        // Aisle blocked -> fall back to A* for continuation, or return null
      }
      return grid.findAStar(startPt, goalPt, fa.id);
    }

    function startSession(fromId, toId, reqKind, nowSec) {
      var fa = actors.get(fromId), ta = actors.get(toId);
      if (!fa || !ta || fromId === toId) return { accepted: false, reason: 'invalidBots' };
      var kind = reqKind || chooseHandoffKind(Math.hypot(ta.homeX - fa.homeX, ta.homeZ - fa.homeZ), rng());
      var infoDist = Math.hypot(ta.homeX - fa.homeX, ta.homeZ - fa.homeZ);
      if (kind === 'A' || kind === 'C') {
        var standSpot = chairStandSpot(fa, fromId);
        var spot = standSpot ? visitSpotFor(ta, fromId) : null;
        var path = null;
        if (spot) {
          var startProbe = { x: standSpot.x, z: standSpot.z };
          if (kind === 'A') path = grid.findAisleRoute(startProbe, spot, fromId);
          if (!path) path = grid.findAStar(startProbe, spot, fromId);
        }
        if (!spot || !path || path.length < 2) {
          // Fallback to B remote throw when path blocked / destination unreachable
          kind = rng() < 0.55 ? 'B1' : 'B2';
        } else {
          var sessW = {
            id: 's' + nowSec.toFixed(3) + '_' + fromId + '_' + Math.floor(rng() * 1e6),
            fromId: fromId, toId: toId, kind: kind, stage: 'stand', stageT: 0,
            standStart: { x: fa.x, z: fa.z, rotY: fa.homeRotY },
            standSpot: standSpot, visitSpot: spot, path: path, returnPath: null, pathIdx: 0,
            receiverLocked: false, heldProp: null, dirtyPath: false, timeoutT: 0,
          };
          fa.state = kind === 'A' ? 'walkA' : 'walkC'; // enter standing/walking family state machine (seatBlend drives blend)
          fa.seatBlend = 1;
          fa.ambientKind = null;
          fa.heldItem = 'folder';
          sessions.push(sessW);
          return { accepted: true, kind: kind, sessionId: sessW.id };
        }
      }
      // B kinds (B1 plane, B2 note/paper, B3 wave) — non-blocking throw in place
      var bProp = kind === 'B1' ? 'plane' : (kind === 'B2' ? (rng() < 0.5 ? 'note' : 'paper') : null);
      var bDur = kind === 'B3' ? 2.8 : 4.6;
      var sessB = {
        id: 'b' + nowSec.toFixed(3) + '_' + fromId + '_' + Math.floor(rng() * 1e6),
        fromId: fromId, toId: toId, kind: kind, stage: 'perform', stageT: 0, duration: bDur,
        projSpawned: false, projDone: false, projKind: bProp, receiverLocked: false,
        fromPos: { x: fa.x, z: fa.z, rotY: fa.homeRotY },
      };
      fa.ambientKind = null; fa.heldItem = kind === 'B3' ? null : bProp;
      sessions.push(sessB);
      return { accepted: true, kind: kind, sessionId: sessB.id };
    }

    function requestHandoff(fromId, toId, nowSec, preferredKind) {
      nowSec = Number(nowSec) || 0;
      if (disposed) return { accepted: false, reason: 'disposed' };
      if (fromId === toId || !actors.has(fromId) || !actors.has(toId)) return { accepted: false, reason: 'invalidBots' };
      if (pairLocked(fromId, toId)) return { accepted: false, reason: 'pairLocked' };
      if (isBusyActor(fromId) || isBusyActor(toId)) {
        var sameFromInQueue = queue.some(function (q) { return q.fromId === fromId; });
        if (!sameFromInQueue && queue.length < 8) queue.push({ fromId: fromId, toId: toId, kind: preferredKind || null, at: nowSec });
        return { accepted: false, queued: !sameFromInQueue, reason: 'busy' };
      }
      return startSession(fromId, toId, preferredKind || null, nowSec);
    }

    function triggerAmbient(botId, kind, nowSec) {
      var a = actors.get(botId);
      nowSec = Number(nowSec) || 0;
      if (!a || a.state !== 'idleSeated' || isBusyActor(botId)) return false;
      var kinds = ['chinRest', 'stretch', 'drink', 'scratch', 'look'];
      var pick = kind || kinds[Math.floor(rng() * kinds.length) % kinds.length];
      var dur = pick === 'stretch' ? 3.0 : (pick === 'drink' ? 2.8 : (pick === 'chinRest' ? 3.2 : 2.3));
      a.ambientKind = pick; a.ambientEnd = nowSec + dur; a.ambientStart = nowSec;
      a.nextAmbientAt = nowSec + ambientMin + rng() * (ambientMax - ambientMin);
      return true;
    }

    function requestRandomDemo(nowSec) {
      var list = Array.from(actors.values()).filter(function (a) { return !isBusyActor(a.id); });
      if (list.length < 2) return null;
      for (var tries = 0; tries < 12; tries++) {
        var f = list[Math.floor(rng() * list.length)];
        var t = list[Math.floor(rng() * list.length)];
        if (f.id === t.id || pairLocked(f.id, t.id)) continue;
        var res = requestHandoff(f.id, t.id, nowSec || 0);
        if (res.accepted) return res;
      }
      return null;
    }

    function advanceAlongPath(fa, sess, nowSec, dt) {
      if (!sess.path || sess.pathIdx >= sess.path.length) return true;
      var target = sess.path[sess.pathIdx];
      var dx = target.x - fa.x, dz = target.z - fa.z;
      var d = Math.hypot(dx, dz);
      var step = walkSpeed * dt;
      if (d <= step + 0.04) {
        fa.x = target.x; fa.z = target.z;
        sess.pathIdx++;
      } else {
        fa.x += (dx / d) * step;
        fa.z += (dz / d) * step;
      }
      var faceAng = Math.atan2(dx, dz);
      fa.rotY = angleLerp(fa.rotY, faceAng, Math.min(1, dt * 10));
      // Refresh short-horizon path reservations (~0.9m ahead) so approaching walkers don't cross paths on same cell
      grid.releaseByOwner(fa.id);
      var resPts = [];
      for (var k = sess.pathIdx; k < Math.min(sess.path.length, sess.pathIdx + 4); k++) resPts.push(sess.path[k]);
      grid.reserveCells(resPts, fa.id);
      return sess.pathIdx >= sess.path.length;
    }

    function returnToHomePose(fa, dt) {
      fa.x = fa.homeX; fa.z = fa.homeZ;
      fa.rotY = angleLerp(fa.rotY, fa.homeRotY, Math.min(1, dt * 14));
      fa.seatBlend = 1;
    }

    function getHandWorld(fa) {
      // Approximate world position of character's right hand during sitting/standing for prop spawn
      var c = Math.cos(fa.rotY), s = Math.sin(fa.rotY);
      var lx = 0.22, lz = 0.42;
      var wx = fa.x + lx * c + lz * s;
      var wz = fa.z - lx * s + lz * c;
      return { x: wx, y: 1.02, z: wz };
    }

    var projectiles = []; // { id, kind, visible, x, y, z, rx, ry, rz, from, to, t, dur, landY }

    function spawnProjectile(sess, nowSec, fa, ta) {
      var startP = getHandWorld(fa);
      // Aim onto receiver's desk top FRONT-RIGHT area (visible, not hidden behind monitor which sits at local x=-0.42)
      var c = Math.cos(ta.homeRotY), s = Math.sin(ta.homeRotY);
      var lxEnd = 0.22, lzEnd = 0.48;
      var endP = { x: ta.homeX + lxEnd * c + lzEnd * s, y: 0.73, z: ta.homeZ - lxEnd * s + lzEnd * c };
      if (sess.kind === 'B1') { endP.x = ta.homeX + 0.05 * c + 0.42 * s; endP.z = ta.homeZ - 0.05 * s + 0.42 * c; endP.y = 0.84; }
      projectiles.push({
        id: 'p' + nowSec.toFixed(3), kind: sess.projKind, visible: true,
        x: startP.x, y: startP.y, z: startP.z, rx: 0, ry: fa.rotY, rz: 0,
        from: startP, to: endP, t: 0, dur: sess.kind === 'B1' ? 1.25 : 0.95,
        arcH: sess.kind === 'B1' ? 0.72 : 0.62, ttlAfterLand: sess.kind === 'B1' ? 1.8 : 1.4,
      });
    }

    function updateProjectiles(dt) {
      for (var i = projectiles.length - 1; i >= 0; i--) {
        var p = projectiles[i];
        if (p.t < p.dur) {
          p.t = Math.min(p.dur, p.t + dt);
          var u = p.t / p.dur;
          p.x = lerp(p.from.x, p.to.x, u);
          p.z = lerp(p.from.z, p.to.z, u);
          p.y = lerp(p.from.y, p.to.y, u) + Math.sin(u * Math.PI) * p.arcH;
          if (p.kind === 'plane') {
            var faceYaw = Math.atan2(p.to.x - p.from.x, p.to.z - p.from.z);
            p.ry = faceYaw;
            p.rx = -0.22 + Math.sin(u * Math.PI * 2) * 0.1;
            p.rz = Math.sin(u * Math.PI * 3) * 0.22;
          } else {
            // Keep note/paper tumbling gently with bright face angled upward toward camera
            p.rx = -0.55 + Math.sin(p.t * 9) * 0.35; p.rz = Math.sin(p.t * 7) * 0.4;
          }
        } else {
          p.x = p.to.x; p.y = p.to.y; p.z = p.to.z;
          p.rx = 0; p.rz = 0;
          p.ttlAfterLand -= dt;
          if (p.ttlAfterLand <= 0) projectiles.splice(i, 1);
        }
      }
    }

    function update(nowSec, dt) {
      if (disposed) return;
      dt = clamp(Number(dt) || 0.016, 0, 1.0);
      virtualNow = Number(nowSec) || (virtualNow + dt);
      updateProjectiles(dt);

      // Advance active sessions
      for (var i = sessions.length - 1; i >= 0; i--) {
        var s = sessions[i];
        var fa = actors.get(s.fromId), ta = actors.get(s.toId);
        if (!fa || !ta) { cleanupSession(s, true); continue; }
        s.stageT += dt;
        s.timeoutT = (s.timeoutT || 0) + dt;

        if (s.kind === 'B1' || s.kind === 'B2' || s.kind === 'B3') {
          // Lock receiver during catch/reaction phase so ambient or other sessions never override their gesture
          var reactAtEarly = s.kind === 'B3' ? 0.2 : (s.kind === 'B1' ? 1.35 : 1.05);
          s.receiverLocked = (s.stageT >= reactAtEarly && s.stageT < s.duration - 0.5);
          fa.gestureT = s.stageT;
          fa.gestureT = s.stageT;
          // Reactive lookAt targets: sender tracks flying object after release; receiver tracks it from thrower -> in-flight -> landing spot
          var findProj = null;
          for (var pi = 0; pi < projectiles.length; pi++) if (projectiles[pi].ownerSessionId === s.id) findProj = projectiles[pi];
          var angToB = Math.atan2(ta.homeX - fa.homeX, ta.homeZ - fa.homeZ);
          if (s.kind === 'B1') {
            fa.gesture = s.stageT < 0.65 ? 'foldPlane' : 'throwPlane'; // single continuous throw gesture curve
            fa.faceTarget = { rotY: angToB };
            fa.lookAtWorld = findProj ? { x: findProj.x, y: findProj.y, z: findProj.z } : { x: ta.homeX, y: 1.2, z: ta.homeZ };
            if (!s.projSpawned && s.stageT >= 0.82) {
              s.projSpawned = true; fa.heldItem = null;
              spawnProjectile(s, nowSec, fa, ta);
              if (projectiles.length) projectiles[projectiles.length - 1].ownerSessionId = s.id;
            }
          } else if (s.kind === 'B2') {
            fa.gesture = 'throwPaper'; // one continuous curve instead of prep->throw jump
            fa.faceTarget = { rotY: angToB };
            fa.lookAtWorld = findProj ? { x: findProj.x, y: findProj.y, z: findProj.z } : { x: ta.homeX, y: 1.2, z: ta.homeZ };
            if (!s.projSpawned && s.stageT >= 0.56) {
              s.projSpawned = true; fa.heldItem = null;
              spawnProjectile(s, nowSec, fa, ta);
              if (projectiles.length) projectiles[projectiles.length - 1].ownerSessionId = s.id;
            }
          } else {
            fa.gesture = 'wave';
            fa.bubbleText = '@' + ta.name + ' 看过来～';
            fa.faceTarget = { rotY: angToB };
            fa.lookAtWorld = { x: ta.homeX, y: 1.25, z: ta.homeZ };
          }
          // Receiver: reactive tracking of projectile -> then reach toward where it landed on desk
          var reactAt = s.kind === 'B3' ? 0.2 : (s.kind === 'B1' ? 1.3 : 1.08);
          if (s.stageT >= reactAt * 0.45) {
            if (findProj) {
              ta.lookAtWorld = { x: findProj.x, y: findProj.y, z: findProj.z };
            } else {
              ta.lookAtWorld = { x: fa.homeX, y: 1.2, z: fa.homeZ };
            }
          }
          if (s.stageT >= reactAt) {
            s.receiverLocked = (s.stageT < s.duration - 0.4);
            var bAng = Math.atan2(fa.homeX - ta.homeX, fa.homeZ - ta.homeZ);
            ta.faceTarget = { rotY: bAng };
            if (s.kind === 'B3') { ta.gesture = 'nodSmile'; ta.bubbleText = '来啦！'; }
            else if (findProj && findProj.t < findProj.dur) {
              // Still watching it fly toward them — arms relaxed, eyes tracking
              ta.gesture = 'watchFly';
            } else {
              // Landed! Reach hand toward its actual landing point on desk
              ta.gesture = 'reachDesk';
              ta.reachWorld = findProj ? { x: findProj.to.x, y: findProj.to.y + 0.08, z: findProj.to.z } : null;
            }
            ta.expr = { joy: 0.7 };
          }
          if (s.stageT >= s.duration) {
            fa.faceTarget = null; fa.gesture = 'none'; fa.bubbleText = '';
            cleanupSession(s, false);
          }
          continue;
        }

        fa.gestureT = s.stageT;
        // A / C walking delivery state machine
        fa.gesture = 'walk';
        if (s.dirtyPath && (s.stage === 'walk' || s.stage === 'return')) {
          var goalP = s.stage === 'return' ? (chairStandSpot(fa, fa.id) || { x: fa.homeX, z: fa.homeZ }) : s.visitSpot;
          var np = planWalkPath(fa, goalP, 'C');
          s.dirtyPath = false;
          if (!np) {
            if (s.stage === 'walk') { s.stage = 'return'; s.stageT = 0; s.timeoutT = 0; }
            var hp = chairStandSpot(fa, fa.id) || { x: fa.homeX, z: fa.homeZ };
            s.path = grid.findAStar({ x: fa.x, z: fa.z }, hp, fa.id) || [hp];
            s.pathIdx = 0;
          } else { s.path = np; s.pathIdx = 0; }
        }

        if (s.stage === 'stand') {
          // Phase 1 (0..0.42s): rise UP IN PLACE at the chair seat (xy unchanged, seatBlend 1->0) so body never clips armrest/backrest
          // Phase 2 (0.42..0.78s): now fully standing, side-step laterally to the clear standing spot beside the chair, then walk
          fa.gesture = 'none';
          if (s.stageT < 0.42) {
            var u1 = s.stageT / 0.42;
            fa.seatBlend = 1 - (u1 * u1 * (3 - 2 * u1));
          } else {
            var u2 = clamp((s.stageT - 0.42) / 0.38, 0, 1);
            var e2 = u2 * u2 * (3 - 2 * u2);
            fa.seatBlend = 0;
            // Move straight sideways in local X to clear chair width before following path
            fa.x = lerp(s.standStart.x, s.standSpot.x, e2);
            fa.z = lerp(s.standStart.z, s.standSpot.z, e2);
            fa.gesture = 'walk';
            if (u2 >= 1) {
              // Recompute path from actual side-stand position so first leg goes cleanly to destination
              var freshPath = planWalkPath(fa, s.visitSpot, s.kind);
              if (freshPath && freshPath.length) s.path = freshPath;
              s.stage = 'walk'; s.stageT = 0; s.pathIdx = 0; s.timeoutT = 0;
            }
          }
        } else if (s.stage === 'walk') {
          fa.state = s.kind === 'A' ? 'walkA' : 'walkC';
          var doneW = advanceAlongPath(fa, s, nowSec, dt);
          if (doneW || s.timeoutT > 45) {
            s.stage = 'deliver'; s.stageT = 0;
            grid.releaseByOwner(fa.id);
            s.receiverLocked = true;
          }
        } else if (s.stage === 'deliver') {
          fa.gesture = s.stageT < 0.75 ? 'deliverHold' : 'deliverOut';
          fa.faceTarget = { rotY: Math.atan2(ta.homeX - fa.x, ta.homeZ - fa.z) };
          fa.bubbleText = s.kind === 'A' ? '过道送工单来啦' : '给你送文件～';
          // Receiver turns head toward sender (keeps sitting pose)
          ta.faceTarget = { rotY: Math.atan2(fa.x - ta.homeX, fa.z - ta.homeZ) };
          ta.gesture = 'receive'; ta.expr = { joy: 0.7 };
          if (s.stageT >= 0.7) { fa.heldItem = null; ta.heldItem = 'folder'; s.heldProp = 'folder'; }
          if (s.stageT >= 1.6) {
            fa.faceTarget = null; fa.bubbleText = '';
            ta.heldItem = null; ta.faceTarget = null; ta.gesture = 'none'; ta.expr = null; ta.bubbleText = '';
            s.receiverLocked = false;
            var backHome = chairStandSpot(fa, fa.id) || { x: fa.homeX, z: fa.homeZ };
            var rp = grid.findAStar({ x: fa.x, z: fa.z }, backHome, fa.id);
            if (!rp) rp = grid.findAStar({ x: fa.x, z: fa.z }, { x: fa.homeX, z: fa.homeZ + 1.0 }, fa.id);
            s.path = rp || [{ x: fa.homeX, z: fa.homeZ }];
            s.pathIdx = 0; s.stage = 'return'; s.stageT = 0; s.timeoutT = 0;
          }
        } else if (s.stage === 'return') {
          fa.gesture = 'walk'; fa.heldItem = null;
          var doneR = advanceAlongPath(fa, s, nowSec, dt);
          if (doneR || s.timeoutT > 45) {
            s.stage = 'sit'; s.stageT = 0;
            grid.releaseByOwner(fa.id);
            s.sitStart = { x: fa.x, z: fa.z, rotY: fa.rotY };
          }
        } else if (s.stage === 'sit') {
          var us = clamp(s.stageT / 0.6, 0, 1);
          var es = us * us * (3 - 2 * us);
          fa.x = lerp(s.sitStart.x, fa.homeX, es);
          fa.z = lerp(s.sitStart.z, fa.homeZ, es);
          fa.rotY = angleLerp(s.sitStart.rotY, fa.homeRotY, es);
          fa.seatBlend = es;
          fa.gesture = 'none';
          if (us >= 1) {
            returnToHomePose(fa, dt);
            fa.gesture = 'none';
            cleanupSession(s, false);
          }
        }
      }

      // Idle actors ambient life (sitting micro-gestures when not busy in any session)
      for (var a of actors.values()) {
        if (a.state !== 'idleSeated') continue;
        var inSession = false;
        for (var k = 0; k < sessions.length; k++) { if (sessions[k].fromId === a.id || (sessions[k].toId === a.id && sessions[k].receiverLocked)) { inSession = true; break; } }
        if (inSession) continue;
        if (a.ambientKind) {
          if (nowSec >= a.ambientEnd) {
            a.ambientKind = null; a.gesture = 'none'; a.expr = null; a.heldItem = null; a.faceTarget = null;
          } else {
            var ph = (nowSec - a.ambientStart) / Math.max(0.1, a.ambientEnd - a.ambientStart);
            a.gesture = a.ambientKind;
            if (a.ambientKind === 'drink') a.heldItem = (ph > 0.2 && ph < 0.85) ? 'mug' : null;
            if (a.ambientKind === 'chinRest') a.expr = { relaxed: 0.7 };
          }
        } else if (ambientEnabled && nowSec >= a.nextAmbientAt && projectiles.length === 0) {
          triggerAmbient(a.id, null, nowSec);
        }
      }

      // User attention (clicked character -> look at camera & smile/nod if not busy walking)
      for (var ua of actors.values()) {
        if (ua.attentionUntil && nowSec < ua.attentionUntil && ua.state === 'idleSeated' && !ua.ambientKind) {
          ua.lookAtWorld = ua.attentionLook || ua.lookAtWorld;
          ua.gesture = 'nodSmile';
        } else if (ua.attentionUntil && nowSec >= ua.attentionUntil) {
          ua.attentionUntil = 0; ua.lookAtWorld = null;
        }
      }

      // Drain bounded queue when participants become free
      for (var q = queue.length - 1; q >= 0; q--) {
        var qr = queue[q];
        if (nowSec - qr.at > 25 || pairLocked(qr.fromId, qr.toId)) { queue.splice(q, 1); continue; }
        if (!isBusyActor(qr.fromId) && !isBusyActor(qr.toId)) {
          queue.splice(q, 1);
          startSession(qr.fromId, qr.toId, qr.kind, nowSec);
        }
      }
    }

    function getDebugSnapshot() {
      return {
        activeSessions: sessions.map(function (s) { return { id: s.id, fromId: s.fromId, toId: s.toId, kind: s.kind, stage: s.stage }; }),
        reservationCount: grid.reservationCount(),
        queueLength: queue.length,
      };
    }

    function dispose() {
      for (var s of sessions.slice()) cleanupSession(s, true);
      sessions.length = 0; queue.length = 0; projectiles.length = 0;
      actors.clear();
      disposed = true;
    }

    return {
      setActors: setActors,
      setObstacles: setObstacles,
      requestHandoff: requestHandoff,
      requestRandomDemo: requestRandomDemo,
      triggerAmbient: triggerAmbient,
      attentionFromCamera: function (botId, camPos, nowSec) {
        var a = actors.get(botId);
        if (!a || isBusyActor(botId)) return false;
        a.attentionUntil = (Number(nowSec) || virtualNow) + 2.6;
        a.attentionLook = { x: camPos.x, y: camPos.y, z: camPos.z };
        a.lookAtWorld = a.attentionLook;
        return true;
      },
      update: update,
      getActors: function () { return actors; },
      getProjectiles: function () { return projectiles.slice(); },
      getDebugSnapshot: getDebugSnapshot,
      grid: grid,
      dispose: dispose,
    };
  }

  // ---------------- 3D prop meshes (plane, crumpled paper, sticky note, folder, mug, speech bubble sprite) ----------------

  function buildActionProp(THREE, kind) {
    var g = new THREE.Group();
    g.name = 'prop-' + kind;
    if (kind === 'plane') {
      // Classic folded paper dart: two angled wing triangles + center keel + tail fins
      var mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, side: THREE.DoubleSide });
      var stripeMat = new THREE.MeshStandardMaterial({ color: 0x60a5fa, roughness: 0.6, side: THREE.DoubleSide });
      function wingTri(xSign, m) {
        var geo = new THREE.BufferGeometry();
        var verts = new Float32Array([
          0, 0, 0.20,
          xSign * 0.15, 0.065, -0.14,
          0, -0.01, -0.16,
        ]);
        geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
        geo.computeVertexNormals();
        var mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; return mesh;
      }
      g.add(wingTri(1, mat)); g.add(wingTri(-1, mat));
      // Blue stripe accent decal on wings
      var keelGeo = new THREE.BufferGeometry();
      keelGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
        0, 0.0, 0.20, 0, -0.045, -0.16, 0, 0.045, -0.16,
      ]), 3));
      keelGeo.computeVertexNormals();
      var keelMesh = new THREE.Mesh(keelGeo, stripeMat);
      g.add(keelMesh);
      // Slight blue wing accent tip
      var tip = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.004, 0.025), stripeMat); tip.position.set(0, 0.03, -0.10); tip.rotation.x = -0.2; g.add(tip);
      g.scale.setScalar(1.15);
    } else if (kind === 'paper') {
      // Crumpled paper ball (faceted icosahedron in warm off-white)
      var m2 = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.88, flatShading: true });
      var ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.055, 1), m2);
      ball.scale.set(1, 0.85, 1.1); ball.castShadow = true;
      g.add(ball);
    } else if (kind === 'note') {
      // Pink/yellow sticky note pad (thin square with curled corner + tiny ruled lines)
      var noteMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.7 });
      var pad = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.012, 0.13), noteMat); pad.castShadow = true; g.add(pad);
      var lineM = new THREE.MeshStandardMaterial({ color: 0x475569 });
      for (var i = 0; i < 3; i++) {
        var ln = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.002, 0.006), lineM);
        ln.position.set(-0.01, 0.007, -0.03 + i * 0.03); g.add(ln);
      }
      var heart = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.002, 0.025), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
      heart.position.set(0.035, 0.007, -0.035); heart.rotation.y = Math.PI / 4; g.add(heart);
    } else if (kind === 'folder') {
      // Kraft manila document folder with white paper sheets sticking out + red ribbon seal
      var manila = new THREE.MeshStandardMaterial({ color: 0xd9a66c, roughness: 0.75 });
      var paperM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.022, 0.38), manila); body.castShadow = true; g.add(body);
      var sheet = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.012, 0.37), paperM); sheet.position.set(0, 0.004, 0.015); g.add(sheet);
      var cover = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.005, 0.38), manila); cover.position.set(0, 0.014, 0); g.add(cover);
      var tab = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.04), manila); tab.position.set(0.08, 0, -0.20); g.add(tab);
      var seal = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 16), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      seal.position.set(0, 0.019, 0.06); g.add(seal);
    } else if (kind === 'mug') {
      // Ceramic coffee mug with coffee surface + torus handle
      var cMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });
      var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.095, 20), cMat); cup.castShadow = true; g.add(cup);
      var cof = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.004, 16), new THREE.MeshStandardMaterial({ color: 0x4b2e1b }));
      cof.position.y = 0.04; g.add(cof);
      var hdl = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.006, 10, 18), cMat); hdl.position.set(0.042, 0, 0); g.add(hdl);
    }
    return g;
  }

  var API = {
    createGrid: createGrid,
    chooseHandoffKind: chooseHandoffKind,
    createActionDirector: createActionDirector,
    buildActionProp: buildActionProp,
  };
  if (typeof globalThis !== 'undefined') globalThis.OfficeActions3D = API;
  if (typeof window !== 'undefined') window.OfficeActions3D = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
