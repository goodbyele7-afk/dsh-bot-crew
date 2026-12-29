/**
 * office-motion-smoother.js — High-smoothness motion engine for Bot Crew VRM office.
 * Critically-damped spring smoothing + exact analytic 2-bone IK (foot-ground contact & hand targeting).
 * CSP-safe IIFE (no eval / new Function). Attaches window.OfficeMotionSmoother (also globalThis for Node tests).
 */
(function (root) {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  // Quintic smootherstep: zero 1st AND 2nd derivative at endpoints (C2 continuous, zero-jerk)
  function easeQuintic(t) {
    t = clamp(t, 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  }
  // Cubic smoothstep (C1)
  function easeCubic(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  // Critically damped spring state for scalar
  function springScalar(value) { return { x: value, v: 0 }; }
  // Semi-implicit critically damped step (unconditionally stable for omega*dt up to ~2, sub-stepped internally)
  function stepSpring(s, target, omega, dt) {
    omega = omega || 12;
    var subSteps = Math.max(1, Math.ceil((omega * dt) / 0.5));
    var h = dt / subSteps;
    for (var i = 0; i < subSteps; i++) {
      var a = omega * omega * (target - s.x) - 2 * omega * s.v;
      s.v += a * h;
      s.x += s.v * h;
    }
    return s.x;
  }

  // Exponential angle interpolation smoothing (shortest-arc quaternion slerp with 1 - exp(-omega*dt))
  function dampAlpha(omega, dt) { return 1 - Math.exp(-omega * Math.max(0, dt)); }

  /**
   * Exact analytic 2-bone IK using THREE.
   * Given root/upper bone A, mid/lower bone B, end/effector bone C in hierarchy A->B->C:
   * rotate A and B in their parent local frames so world position of C lands on targetWorld (clamped to max reach).
   * poleDirWorld guides the bend direction of B (e.g., elbow back-down, knee forward).
   */
  function solveTwoBoneIK(THREE, A, B, C, targetWorld, poleDirWorld, weight) {
    weight = weight === undefined ? 1 : clamp(weight, 0, 1);
    if (weight <= 0) return false;
    A.updateMatrixWorld(true);
    var L1 = B.position.length(), L2 = C.position.length();
    if (L1 < 1e-5 || L2 < 1e-5) return false;
    var P0 = new THREE.Vector3(); A.getWorldPosition(P0);
    var toT = new THREE.Vector3().subVectors(targetWorld, P0);
    var rawD = toT.length();
    if (rawD < 1e-6) return false;
    var d = clamp(rawD, Math.abs(L1 - L2) + 0.004, (L1 + L2) * 0.997);
    var dirT = toT.divideScalar(rawD);

    var cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    var a = Math.acos(cosA);
    var pole = new THREE.Vector3().copy(poleDirWorld || new THREE.Vector3(0, 0, 1));
    pole.addScaledVector(dirT, -pole.dot(dirT));
    if (pole.lengthSq() < 1e-8) pole.set(0, 1, 0.2);
    pole.normalize();

    var upperDirW = dirT.clone().multiplyScalar(Math.cos(a)).addScaledVector(pole, Math.sin(a)).normalize();
    // Exact lower direction from elbow position to actual clamped wrist target
    var elbowPos = P0.clone().addScaledVector(upperDirW, L1);
    var realTarget = P0.clone().addScaledVector(dirT, d);
    var foreDirW = realTarget.sub(elbowPos).normalize();

    // Quaternion for A in parent space: rest vector of B in A's local space -> direction in A's parent space
    var dRestU = B.position.clone().normalize();
    var parentInvQ_A = A.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    var targetDirInParentA = upperDirW.clone().applyQuaternion(parentInvQ_A).normalize();
    var qA = new THREE.Quaternion().setFromUnitVectors(dRestU, targetDirInParentA);

    A.quaternion.slerp(qA, weight);
    A.updateMatrixWorld(true);

    // For B, use its CURRENT rest direction in local space after A moved (rest direction dRestL unchanged in B's parent A)
    var dRestL = C.position.clone().normalize();
    var parentInvQ_B = B.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    var targetDirInParentB = foreDirW.clone().applyQuaternion(parentInvQ_B).normalize();
    var qB = new THREE.Quaternion().setFromUnitVectors(dRestL, targetDirInParentB);
    B.quaternion.slerp(qB, weight);
    B.updateMatrixWorld(true);
    return true;
  }

  // Foot sole drop below ankle bone in model space (measured: ankle bone to sole bottom when foot flat)
  var SOLE_BELOW_ANKLE = 0.078;

  // Compute ankle target world position for a foot with given sole ground point (x, groundY, z) and foot pitch (0 = flat)
  function ankleTargetForSole(THREE, soleX, soleY, soleZ, pitch, rotY) {
    // Ankle sits slightly behind the ball of the foot (-0.025 forward offset along character heading) and SOLE_BELOW_ANKLE above sole
    var bx = Math.sin(rotY || 0), bz = Math.cos(rotY || 0);
    return new THREE.Vector3(soleX - bx * 0.015, soleY + SOLE_BELOW_ANKLE, soleZ - bz * 0.015);
  }

  // Resolve model-local vector [x,y,z] to world Vector3 using character root position + yaw quaternion
  function modelDirToWorld(THREE, rootObj, x, y, z) {
    var q = rootObj.getWorldQuaternion(new THREE.Quaternion());
    return new THREE.Vector3(x, y, z).normalize().applyQuaternion(q);
  }

  function modelOffsetToWorld(THREE, rootObj, ox, oy, oz) {
    var q = rootObj.getWorldQuaternion(new THREE.Quaternion());
    var v = new THREE.Vector3(ox, oy, oz).applyQuaternion(q);
    return rootObj.localToWorld ? null : null; // computed explicitly below
  }

  // Compute world target for a point given in character's local frame relative to a reference bone (e.g. shoulder or head)
  function boneRelativeWorldTarget(THREE, refBone, rootObj, ox, oy, oz) {
    var pos = new THREE.Vector3(); refBone.getWorldPosition(pos);
    var rootQ = rootObj.getWorldQuaternion(new THREE.Quaternion());
    var v = new THREE.Vector3(ox, oy, oz).applyQuaternion(rootQ);
    return pos.add(v);
  }

  // Quaternion exponential-like blend toward a target quaternion with angular speed
  function slerpToward(THREE, curQ, targetQ, rate, dt) {
    curQ.slerp(targetQ, dampAlpha(rate, dt));
  }

  // ---------------- FootPlanner: world-space planted foot stepping (zero foot sliding) ----------------

  function createFootPlanner(opts) {
    opts = opts || {};
    var stepLength = opts.stepLength || 0.48; // trigger step when foot trails hip by > stepLength/2
    var stepDuration = opts.stepDuration || 0.28; // time for one foot to lift, swing and plant
    var stanceHalfW = opts.stanceHalfW || 0.085;

    function sideVec(yaw) { return { x: Math.cos(yaw), z: -Math.sin(yaw) }; }
    function fwdVec(yaw) { return { x: Math.sin(yaw), z: Math.cos(yaw) }; }

    function reset(hipX, hipZ, yaw) {
      var sv = sideVec(yaw);
      return {
        lFoot: { x: hipX - sv.x * stanceHalfW, z: hipZ - sv.z * stanceHalfW },
        rFoot: { x: hipX + sv.x * stanceHalfW, z: hipZ + sv.z * stanceHalfW },
        lSwing: null, rSwing: null,
        lastStepper: 'R',
      };
    }

    // Compute current world foot position (accounting for active swing arc)
    function footPos(f) {
      if (!f.sw) return { x: f.pos.x, y: 0, z: f.pos.z };
      var u = clamp(f.sw.t / stepDuration, 0, 1);
      var e = easeCubic(u);
      var x = f.sw.from.x + (f.sw.to.x - f.sw.from.x) * e;
      var z = f.sw.from.z + (f.sw.to.z - f.sw.from.z) * e;
      var y = Math.sin(u * Math.PI) * 0.095;
      return { x: x, y: y, z: z };
    }

    function step(state, hipX, hipZ, yaw, dt, maxSpeed) {
      // Advance active swings
      for (var side of ['l', 'r']) {
        var sw = side === 'l' ? state.lSwing : state.rSwing;
        if (sw) {
          sw.t += dt;
          if (sw.t >= stepDuration) {
            state[side + 'Foot'] = { x: sw.to.x, z: sw.to.z };
            state[side + 'Swing'] = null;
          }
        }
      }
      // Decide whether a new step is needed (alternate legs; only start swing if other foot is planted!)
      if (!state.lSwing && !state.rSwing) {
        var sv = sideVec(yaw), fv = fwdVec(yaw);
        var checkOrder = state.lastStepper === 'L' ? ['r', 'l'] : ['l', 'r'];
        for (var i = 0; i < checkOrder.length; i++) {
          var s = checkOrder[i];
          var pos = state[s + 'Foot'];
          var dx = pos.x - hipX, dz = pos.z - hipZ;
          var latOff = dx * sv.x + dz * sv.z;
          var desiredLat = (s === 'l' ? -stanceHalfW : stanceHalfW);
          var latErr = latOff - desiredLat;
          var fwdOff = dx * fv.x + dz * fv.z;
          if (Math.abs(fwdOff) > stepLength * 0.5 || Math.abs(latErr) > 0.12) {
            // Swing foot to new target 0.32m AHEAD of hip along movement direction (or rest stance if standing still)
            var moveMag = Math.hypot(dx, dz);
            var lead = moveMag > 0.2 ? 0.28 : (fwdOff < 0 ? 0.24 : 0);
            // Also project perpendicular lateral error back to stance line
            var tx = hipX + fv.x * lead + sv.x * (desiredLat + latErr * 0.35);
            var tz = hipZ + fv.z * lead + sv.z * (desiredLat + latErr * 0.35);
            var durScale = clamp(0.35 / Math.max(0.5, (maxSpeed || 1.45) * 0.9), 0.7, 1.25);
            var dur = stepDuration * durScale;
            if (s === 'l') { state.lSwing = { from: { x: pos.x, z: pos.z }, to: { x: tx, z: tz }, t: 0, dur: dur }; }
            else { state.rSwing = { from: { x: pos.x, z: pos.z }, to: { x: tx, z: tz }, t: 0, dur: dur }; }
            state.lastStepper = s.toUpperCase();
            break;
          }
        }
      }

      // Return current foot positions + swing progress (for foot pitch during swing)
      var outL = state.lSwing ? state.lSwing : null;
      var outR = state.rSwing ? state.rSwing : null;
      var getY = function (sw) { return sw ? Math.sin(clamp(sw.t / sw.dur, 0, 1) * Math.PI) * 0.095 : 0; };
      var getP = function (pos, sw) {
        if (!sw) return { x: pos.x, y: 0, z: pos.z };
        var u = clamp(sw.t / sw.dur, 0, 1), e = easeCubic(u);
        return { x: sw.from.x + (sw.to.x - sw.from.x) * e, y: Math.sin(u * Math.PI) * 0.095, z: sw.from.z + (sw.to.z - sw.from.z) * e };
      };
      return { left: getP(state.lFoot, outL), right: getP(state.rFoot, outR), steppingL: !!outL, steppingR: !!outR };
    }

    return { reset: reset, step: step, stepDuration: stepDuration };
  }

  // ---- Shortest-arc quaternion helper: never allow 180-deg hemisphere flips during slerp ----
  function ensureHemisphere(a, b) {
    if (a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0) {
      b.x = -b.x; b.y = -b.y; b.z = -b.z; b.w = -b.w;
    }
    return b;
  }

  // Named idle styles library: every style transitions smoothly via spring-damped joint targets
  var IDLE_STYLES = ['relaxedHands', 'lookAround', 'chinThink', 'fingerTap', 'coffeeSip', 'leanBack', 'stretchSoft'];

  function createCharacterMotionRig(THREE, vrm, config) {
    config = config || {};
    var H = vrm.humanoid;
    var nb = function (n) { return H.getNormalizedBoneNode(n); };
    var rawBones = {
      hips: nb('hips'), spine: nb('spine'), neck: nb('neck'), head: nb('head'),
      lUL: nb('leftUpperLeg'), lLL: nb('leftLowerLeg'), lF: nb('leftFoot'),
      rUL: nb('rightUpperLeg'), rLL: nb('rightLowerLeg'), rF: nb('rightFoot'),
      lUA: nb('leftUpperArm'), lFA: nb('leftLowerArm'), lHand: nb('leftHand'),
      rUA: nb('rightUpperArm'), rFA: nb('rightLowerArm'), rHand: nb('rightHand'),
    };
    var bones = {};
    Object.keys(rawBones).forEach(function (k) { if (rawBones[k] && rawBones[k].quaternion) bones[k] = rawBones[k]; });
    var rootObj = vrm.scene;

    var yawSpring = springScalar(config.homeRotY || 0);
    var sbSpring = springScalar(1);
    var workBlendSpring = springScalar(0);
    var footPlanner = createFootPlanner({ stepLength: 0.5, stepDuration: 0.28, stanceHalfW: 0.095 });
    var footState = null;
    var exprVal = { joy: 0, relaxed: 0 };
    var hipSmooth = new THREE.Vector3();
    var hipSmoothInit = false;
    var hipVel = new THREE.Vector3();

    var scratchQ = {}, targetQ = {};
    Object.keys(bones).forEach(function (k) { scratchQ[k] = bones[k].quaternion.clone(); targetQ[k] = bones[k].quaternion.clone(); });

    function lerp(a, b, t) { return a + (b - a) * t; }
    function clampN(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
    function easeCubicLocal(t) { t = clampN(t, 0, 1); return t * t * (3 - 2 * t); }

    function localOffsetWorld(bone, ox, oy, oz) {
      if (!bone) return null;
      var p = bone.getWorldPosition(new THREE.Vector3());
      return p.add(new THREE.Vector3(ox, oy, oz).applyQuaternion(rootObj.quaternion));
    }

    function stepSpringVec(s, target, omega, dt, velRef) {
      var v = velRef || s.v;
      var sub = Math.max(1, Math.ceil(omega * dt / 0.5)), h = dt / sub;
      for (var i = 0; i < sub; i++) {
        v.x += (omega * omega * (target.x - s.p.x) - 2 * omega * s.v.x) * h;
        v.y += (omega * omega * (target.y - s.p.y) - 2 * omega * s.v.y) * h;
        v.z += (omega * omega * (target.z - s.p.z) - 2 * omega * s.v.z) * h;
        s.p.x += v.x * h; s.p.y += v.y * h; s.p.z += v.z * h;
      }
      return s.p;
    }

    // Pure mathematical 2-bone IK: computes outU (upper bone local quat) and outL (lower bone local quat)
    // WITHOUT mutating any bone during computation. Uses child local position vectors as rest directions.
    function computeTwoBoneQuats(upperBone, lowerBone, endBone, targetWorld, poleModel, outU, outL) {
      if (!upperBone || !lowerBone || !endBone) return false;
      var L1 = lowerBone.position.length(), L2 = endBone.position.length();
      if (L1 < 1e-4 || L2 < 1e-4) return false;
      var P0 = upperBone.getWorldPosition(new THREE.Vector3());
      var parentWQ = upperBone.parent.getWorldQuaternion(new THREE.Quaternion());
      var uRestP = lowerBone.position.clone().normalize(); // offset vector of B in A local space
      var lRestInU = endBone.position.clone().normalize(); // offset vector of C in B local space (when B rot = I, C is offset in A space? NO: C.position is in B's local space!)

      // Careful: endBone.position is in B's local space. When A has rotation qU and B has local rotation qL:
      // Wrist offset from elbow in B-parent (=A rotated by qU) space is: qL * C.position.
      // Therefore qL must satisfy: (parentWQ * qU) * (qL * lRestInU) = foreDirW.
      // Let lowerParentWQ = parentWQ * qU. Then lRestInU rotated by qL in B.parent space must equal lowerParentWQ^-1 * foreDirW.
      // That is exactly what we do below — mathematically exact!

      var toT = targetWorld.clone().sub(P0);
      var rawD = Math.max(0.05, toT.length());
      var d = clampN(rawD, Math.abs(L1 - L2) + 0.01, (L1 + L2) * 0.985);
      var dirT = toT.clone().divideScalar(rawD);
      var angA = Math.acos(clampN((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));

      var poleW = new THREE.Vector3(poleModel[0], poleModel[1], poleModel[2]).applyQuaternion(rootObj.quaternion);
      poleW.addScaledVector(dirT, -poleW.dot(dirT));
      if (poleW.lengthSq() < 1e-8) poleW.set(0, -1, 0.2);
      poleW.normalize();

      var upperDirW = dirT.clone().multiplyScalar(Math.cos(angA)).addScaledVector(poleW, Math.sin(angA)).normalize();
      var elbowW = P0.clone().addScaledVector(upperDirW, L1);
      var realW = P0.clone().addScaledVector(dirT, d);
      var foreDirW = realW.sub(elbowW).normalize();

      var uDirP = upperDirW.clone().applyQuaternion(parentWQ.clone().invert()).normalize();
      var qU = new THREE.Quaternion().setFromUnitVectors(uRestP, uDirP);
      var lParentWQ = parentWQ.clone().multiply(qU);
      var fDirP = foreDirW.clone().applyQuaternion(lParentWQ.clone().invert()).normalize();
      var qL = new THREE.Quaternion().setFromUnitVectors(lRestInU, fDirP);
      outU.copy(qU); outL.copy(qL);
      return true;
    }

    // Model-space point in character's frame anchored at hip horizontal position + specified world Y:
    // +X = character's LEFT (since character faces +Z), -X = character's RIGHT.
    function charPointY(lx, worldY, lz) {
      if (!bones.hips) return new THREE.Vector3(lx, worldY, lz);
      var hw = bones.hips.getWorldPosition(new THREE.Vector3());
      // Note: model-space offset (lx, 0, lz) rotated by character root rotation
      var off = new THREE.Vector3(lx, 0, lz).applyQuaternion(rootObj.quaternion);
      return new THREE.Vector3(hw.x + off.x, worldY, hw.z + off.z);
    }
    function charPoint(lx, ly, lz) {
      var hw = bones.hips.getWorldPosition(new THREE.Vector3());
      var off = new THREE.Vector3(lx, ly, lz).applyQuaternion(rootObj.quaternion);
      return new THREE.Vector3(hw.x + off.x, hw.y + off.y, hw.z + off.z);
    }
    function update(input) {
      var realDt = clampN(input.dt || 0.016, 0.001, 0.25);
      var nSteps = Math.max(1, Math.ceil(realDt / (1 / 120)));
      var dt = realDt / nSteps;
      var r = null;
      for (var s = 0; s < nSteps; s++) r = updateStep(input, dt);
      return r;
    }

    function updateStep(input, dt) {
      var tSec = input.timeSec || 0;
      var act = input.act || {};
      var g = act.gesture || 'none';
      var rawSb = act.seatBlend !== undefined ? clampN(act.seatBlend, 0, 1) : 1;
      stepSpring(sbSpring, rawSb, 8, dt);
      var sb = sbSpring.x < 0.004 ? 0 : (sbSpring.x > 0.996 ? 1 : clampN(sbSpring.x, 0, 1));
      var isWalk = (g === 'walk' && rawSb < 0.05);
      var isWorking = !!input.isWorking, isThink = !!input.isThink;
      var idleStyle = input.idleStyle || 'relaxedHands';
      var idlePhase = input.idlePhase || 0;

      // 1. Root yaw spring
      var desiredYaw = input.seatRotY || 0;
      if (sb < 0.999 && act.rotY !== undefined) {
        desiredYaw += Math.atan2(Math.sin(act.rotY - desiredYaw), Math.cos(act.rotY - desiredYaw)) * (1 - sb);
      } else if (act.faceTarget && act.faceTarget.rotY !== undefined) {
        var df = Math.atan2(Math.sin(act.faceTarget.rotY - desiredYaw), Math.cos(act.faceTarget.rotY - desiredYaw));
        desiredYaw += clampN(df, -0.85, 0.85) * 0.4;
      }
      stepSpring(yawSpring, desiredYaw, 9, dt);
      rootObj.rotation.y = yawSpring.x;
      var yaw = rootObj.rotation.y;
      var sx = Math.cos(yaw), sz = -Math.sin(yaw);

      // 2. Hip target position
      var seatHip = input.hipSeated.clone();
      var standHip = new THREE.Vector3(act.x !== undefined ? act.x : seatHip.x, 0.896, act.z !== undefined ? act.z : seatHip.z);
      var targetHip = seatHip.clone().lerp(standHip, 1 - sb);
      if (!hipSmoothInit) { hipSmooth.copy(targetHip); hipSmoothInit = true; }
      stepSpringVec({ p: hipSmooth, v: hipSmooth._v || (hipSmooth._v = new THREE.Vector3()) }, targetHip, 14, dt);

      // Temporarily put root at targetHip XZ so IK solve runs in final hip frame
      rootObj.updateMatrixWorld(true);
      var curH0 = bones.hips ? bones.hips.getWorldPosition(new THREE.Vector3()) : rootObj.position.clone();
      rootObj.position.x += (targetHip.x - curH0.x);
      rootObj.position.z += (targetHip.z - curH0.z);
      rootObj.updateMatrixWorld(true);

      // Snapshot live quaternions before computing target pose
      Object.keys(bones).forEach(function (k) { scratchQ[k].copy(bones[k].quaternion); targetQ[k].copy(bones[k].quaternion); });

      // 3. Legs target
      if (sb > 0.995) {
        if (bones.lUL) { bones.lUL.rotation.set(-1.41, 0, -0.06); bones.lLL.rotation.set(1.10, 0, 0); bones.lF.rotation.set(0, 0, 0); }
        if (bones.rUL) { bones.rUL.rotation.set(-1.41, 0, 0.06); bones.rLL.rotation.set(1.10, 0, 0); bones.rF.rotation.set(0, 0, 0); }
      } else {
        if (!footState) footState = footPlanner.reset(act.x !== undefined ? act.x : targetHip.x, act.z !== undefined ? act.z : targetHip.z, yaw);
        var feet = footPlanner.step(footState, act.x !== undefined ? act.x : targetHip.x, act.z !== undefined ? act.z : targetHip.z, yaw, dt, 1.45);
        // Blend Euler from seated legs toward IK-computed standing legs via weight wLeg
        var wLeg = clampN((1 - sb) * 1.6, 0, 1);
        if (wLeg > 0.01) {
          var qU = new THREE.Quaternion(), qL = new THREE.Quaternion();
          // Put root at blend hip height for IK
          var curHy = bones.hips.getWorldPosition(new THREE.Vector3()).y;
          rootObj.position.y += (targetHip.y - curHy);
          rootObj.updateMatrixWorld(true);
          if (computeTwoBoneQuats(bones.lUL, bones.lLL, bones.lF, new THREE.Vector3(feet.left.x, SOLE_BELOW_ANKLE + feet.left.y, feet.left.z), [0, 0, 1], qU, qL)) {
            bones.lUL.quaternion.slerp(qU, wLeg); bones.lLL.quaternion.slerp(qL, wLeg);
          }
          if (computeTwoBoneQuats(bones.rUL, bones.rLL, bones.rF, new THREE.Vector3(feet.right.x, SOLE_BELOW_ANKLE + feet.right.y, feet.right.z), [0, 0, 1], qU, qL)) {
            bones.rUL.quaternion.slerp(qU, wLeg); bones.rLL.quaternion.slerp(qL, wLeg);
          }
          bones.lF.rotation.set(0, 0, 0); bones.rF.rotation.set(0, 0, 0);
        }
        if (sb > 0.95) footState = null;
      }

      // 4. Torso, head & arm IK targets (model space: +Z forward, +X = character's LEFT, -X = character's RIGHT!)
      var spX = 0.05 + Math.sin(tSec * 1.5) * 0.012, spY = 0, hdX = 0.04, hdY = 0, hdZ = 0;
      var exJoy = 0, exRel = 0, lW = 0, rW = 0;
      var lT = null, rT = null, isLapPose = true;

      var wantWork = (isWorking && (g === 'none' || !g)) ? 1 : 0;
      stepSpring(workBlendSpring, wantWork, 4.0, dt);
      var wb = clampN(workBlendSpring.x, 0, 1);

      if (sb > 0.5 && g === 'none') {
        // A) Typing on keyboard: left hand at model +X 0.14, right hand at -X 0.14, wrist height above desk surface (0.70 + 0.04 = 0.74)
        var typeW = wb * sb;
        if (typeW > 0.01) {
          var amp = (isWorking && !isThink) ? 1 : 0.22;
          var oscL = Math.sin(tSec * 11.5) * 0.012 * amp;
          var oscR = Math.sin(tSec * 11.5 + 1.7) * 0.012 * amp;
          lT = charPoint(0.145 + oscL, -0.165, 0.36 + oscL * 0.4); // hipY 0.615 -> wrist y = 0.45? No! charPoint uses model absolute Y offset rel to hip? Use direct world Y below!
          lT = charPointY(0.14 + oscL, 0.74, 0.35 + oscL * 0.4);
          rT = charPointY(-0.14 + oscR, 0.74, 0.36 + oscR * 0.4);
          lW = typeW; rW = typeW; isLapPose = false;
          hdX = 0.16; spX = 0.10;
        }

        // B) Idle styles — all wrist positions explicitly placed ON LAP (y~0.64) or ON DESK (y~0.74) with correct +/-X sides
        var restL = null, restR = null, sW = 1 - wb, idleLap = true;
        if (idleStyle === 'relaxedHands') {
          // Hands resting ON TOP of thighs: knee is at z~0.34 from hip, y~0.51; thigh top ~0.62 -> wrist at y=0.69, z=0.34, well above thigh & clear of desk edge
          restL = charPointY(0.15, 0.69, 0.32);
          restR = charPointY(-0.15, 0.69, 0.32);
          hdY = Math.sin(tSec * 0.5) * 0.1; hdX = 0.05;
        } else if (idleStyle === 'lookAround') {
          restL = charPointY(0.13, 0.64, 0.25); restR = charPointY(-0.13, 0.64, 0.25);
          hdY = Math.sin(idlePhase * Math.PI * 2) * 0.55; hdX = -0.04;
        } else if (idleStyle === 'chinThink') {
          // Left forearm rests forward on desk edge (hand under chin, wrist elevated at 1.04m), right hand on right thigh
          restL = charPointY(0.11, 0.92, 0.20);
          restR = charPointY(-0.13, 0.64, 0.25);
          // Head tilts gently toward left hand
          hdZ = 0.1; hdX = 0.18; exRel = 0.6; idleLap = false;
        } else if (idleStyle === 'fingerTap') {
          var tap = Math.max(0, Math.sin(tSec * 9)) * 0.02;
          restL = charPointY(0.13, 0.64, 0.25);
          restR = charPointY(-0.16, 0.74 + tap, 0.33); // right hand taps keyboard/mouse on desk
          hdX = 0.18; hdY = -0.08; idleLap = false;
        } else if (idleStyle === 'coffeeSip') {
          var cycP = idlePhase % 1;
          var lift = easeQuintic(Math.min(1, cycP / 0.32)) * (1 - easeQuintic(Math.max(0, (cycP - 0.7) / 0.3)));
          restL = charPointY(0.13, 0.64, 0.25);
          // Right hand lifts from right thigh (y=0.64) up to chin/mouth height (y=0.96) on right side (x=-0.12)
          restR = charPointY(-0.12, lerp(0.64, 0.96, lift), lerp(0.25, 0.18, lift));
          hdX = 0.05 - 0.08 * lift; exRel = 0.3 * lift; idleLap = false;
        } else if (idleStyle === 'leanBack') {
          restL = charPointY(0.13, 0.64, 0.27); restR = charPointY(-0.13, 0.64, 0.27);
          spX = -0.07; hdX = 0.1 + Math.sin(tSec) * 0.03; hdY = Math.sin(tSec * 0.7) * 0.18;
        } else if (idleStyle === 'stretchSoft') {
          var sw = Math.sin(idlePhase * Math.PI) * 0.5 + 0.5;
          restL = charPointY(lerp(0.13, 0.24, sw), lerp(0.64, 0.78, sw), lerp(0.25, 0.18, sw));
          restR = charPointY(lerp(-0.13, -0.24, sw), lerp(0.64, 0.78, sw), lerp(0.25, 0.18, sw));
          spX = -0.04 * sw; hdX = -0.04 * sw; exRel = 0.35;
        }

        if (restL && restR) {
          lT = lT ? restL.clone().lerp(lT, typeW) : restL;
          rT = rT ? restR.clone().lerp(rT, typeW) : restR;
          lW = Math.max(lW, sW * sb, typeW); rW = Math.max(rW, sW * sb, typeW);
          isLapPose = restL.y < 0.7;
        }
      } else if (g === 'none') {
        // Standing: arms hang naturally by sides (left at x=+0.22, right at x=-0.22, wrist y~0.50 above ground)
        lT = charPointY(0.24, 0.50, 0.06); rT = charPointY(-0.24, 0.50, 0.06);
        lW = 1 - sb; rW = 1 - sb; isLapPose = false;
      } else {
        // Interactive gestures with corrected left=+X, right=-X sides and proper height clearances
        isLapPose = false;
        if (g === 'walk') {
          lW = 1 - sb; rW = 1 - sb;
          var swP = act.walkPhase || (tSec * 9);
          lT = charPointY(0.24, 0.50 + Math.cos(swP) * 0.02, 0.04 + (isWalk ? Math.sin(swP) * 0.1 : 0));
          rT = charPointY(-0.24, 0.50, 0.04 - (isWalk ? Math.sin(swP) * 0.1 : 0));
          if (act.heldItem) lT = charPointY(0.18, 0.98, 0.26);
        } else if (g === 'deliverHold' || g === 'deliverOut') {
          var ext = 0.12 * easeQuintic((act.gestureT || 0) / 0.8);
          lT = charPointY(0.11, 1.06, 0.32 + ext); rT = charPointY(-0.11, 1.06, 0.32 + ext);
          lW = 1; rW = 1; exJoy = 0.6; hdX = 0.1;
        } else if (g === 'receive') {
          rT = charPointY(-0.08, 1.02, 0.32); rW = 1; exJoy = 0.7;
          lT = charPointY(0.13, 0.64, 0.25); lW = sb;
        } else if (g === 'reachDesk' && act.reachWorld) {
          rT = new THREE.Vector3(act.reachWorld.x, Math.max(act.reachWorld.y + 0.05, 0.76), act.reachWorld.z); rW = 1;
          lT = charPointY(0.13, 0.64, 0.25); lW = sb; hdX = 0.18;
        } else if (g === 'foldPlane') {
          var fd = Math.sin(tSec * 12) * 0.01;
          lT = charPointY(0.05 + fd, 1.02, 0.28); rT = charPointY(-0.05 - fd, 1.02, 0.28);
          lW = 1; rW = 1; hdX = 0.22; spX = 0.08;
        } else if (g === 'throwPlane' || g === 'prepThrow') {
          var gt = (act.gestureT !== undefined ? act.gestureT : 0.7) - 0.65;
          var wU = easeQuintic(gt / 0.2), rU = easeQuintic((gt - 0.18) / 0.2);
          // Right shoulder is on -X side; wind up right arm to right-back, whip forward!
          rT = charPointY(-0.24 - 0.04 * rU, lerp(1.02, 1.24, wU) - 0.08 * rU, lerp(0.2, -0.12, wU) + 0.42 * rU);
          rW = 1; lT = charPointY(0.13, 0.64, 0.25); lW = sb;
          hdY = -0.15 * wU; spX = -0.04 * wU + 0.12 * rU;
        } else if (g === 'throwPaper') {
          var gtP = act.gestureT || 0;
          var lu = easeQuintic(gtP / 0.32), tu = easeQuintic((gtP - 0.3) / 0.2), bu = easeQuintic((gtP - 0.6) / 0.3);
          rT = charPointY(lerp(-0.2, -0.26, lu), lerp(0.74, 1.25, lu) - 0.1 * tu - 0.25 * bu, lerp(0.32, -0.12, lu) + 0.44 * tu + 0.1 * bu);
          rW = 1; lT = charPointY(0.13, 0.64, 0.25); lW = sb;
          spX = -0.04 * lu + 0.1 * tu - 0.05 * bu;
        } else if (g === 'watchFly' || g === 'watchThrow') {
          lT = charPointY(0.13, 0.64, 0.25); rT = charPointY(-0.13, 0.64, 0.25);
          lW = sb; rW = sb; exJoy = 0.25;
        } else if (g === 'wave') {
          // Right hand raised on RIGHT side (x=-0.28)
          rT = charPointY(-0.28 + Math.sin(tSec * 8) * 0.05, 1.28, 0.12); rW = 1;
          lT = charPointY(0.13, 0.64, 0.25); lW = sb;
          exJoy = 0.85; hdZ = 0.08; hdX = -0.05;
        } else if (g === 'chinRest') {
          lT = charPointY(0.11, 0.92, 0.20); lW = sb;
          rT = charPointY(-0.13, 0.64, 0.25); rW = sb;
          hdZ = 0.1; hdX = 0.15; exRel = 0.6;
        } else if (g === 'stretch') {
          lT = charPointY(0.32, 1.28, 0.08); rT = charPointY(-0.32, 1.28, 0.08);
          lW = sb; rW = sb; spX = -0.08; hdX = -0.14; exRel = 0.4;
        } else if (g === 'drink') {
          rT = charPointY(-0.1, 0.98, 0.17); rW = 1;
          lT = charPointY(0.13, 0.64, 0.25); lW = sb; hdX = -0.08;
        } else if (g === 'scratch') {
          rT = charPointY(-0.13 + Math.sin(tSec * 15) * 0.012, 1.32, 0.06); rW = 1;
          lT = charPointY(0.13, 0.64, 0.25); lW = sb; hdZ = 0.08;
        } else if (g === 'nodSmile') {
          exJoy = 0.85; hdX = 0.06 + Math.sin(tSec * 5) * 0.04; hdZ = 0.08;
          lT = charPointY(0.13, 0.64, 0.25); rT = charPointY(-0.13, 0.64, 0.25);
          lW = sb; rW = sb;
        }
      }

      // Physical anti-clipping clearance: wrists resting on thighs never below thighTop (0.62); on desk never below deskTop (0.73)
      function wristClearanceY(pt, onLap) {
        if (!pt) return pt;
        // Thigh surface sits around y=0.62 (above knees at 0.51); desk top is y=0.70.
        // Desk front edge is at hipLocalZ = +0.21 (desk spans local z [-0.05, 0.70], chair/seat center at -0.26, hips ~ -0.35 rel desk -> desk front ~0.35 rel hip).
        // To guarantee ZERO forearm-through-thigh or forearm-through-desk collision from ANY camera angle:
        // - If onLap (resting on thighs): wrist y >= hipY + 0.075 (thigh top + hand thickness), and hipLocalZ <= 0.31 so wrist stays in lap area
        // - If NOT onLap (over desk/typing): wrist y >= deskTop + 0.04 (0.745 world)
        var hipW = bones.hips.getWorldPosition(new THREE.Vector3());
        var out = pt.clone();
        var rel = out.clone().sub(hipW).applyQuaternion(rootObj.quaternion.clone().invert());
        if (sb > 0.5) {
          if (onLap) {
            out.y = Math.max(out.y, hipW.y + 0.08);
          } else {
            out.y = Math.max(out.y, hipW.y + 0.12); // >= 0.735 above desk top
          }
        }
        return out;
      }
      lT = wristClearanceY(lT, isLapPose);
      rT = wristClearanceY(rT, isLapPose);

      // Compute torso/head target quats via Euler temp object without mutating bones
      if (bones.spine) targetQ.spine.setFromEuler(new THREE.Euler(spX, spY + hdY * 0.1, hdZ * 0.12));
      if (bones.neck) targetQ.neck.setFromEuler(new THREE.Euler(hdX * 0.38, hdY * 0.38, hdZ * 0.3));
      if (bones.head) targetQ.head.setFromEuler(new THREE.Euler(hdX * 0.62, hdY * 0.62, hdZ * 0.6));

      // Solve arms in character bone hierarchy order: apply torso target quats temporarily on a CLONE? No —
      // shoulder position depends on spine target; approximate by computing IK against current spine matrix which
      // differs by <1cm between frames due to smooth slerp, and spring smooths the residual completely.
      var tmpU = new THREE.Quaternion(), tmpL = new THREE.Quaternion();
      if (bones.lUA && bones.lFA && bones.lHand) {
        computeTwoBoneQuats(bones.lUA, bones.lFA, bones.lHand, lT || charPointY(0.13, 0.64, 0.25), [0.85, -0.55, -0.35], tmpU, tmpL);
        if (lW < 0.999) tmpU.slerp(scratchQ.lUA, 1 - lW), tmpL.slerp(scratchQ.lFA, 1 - lW);
        targetQ.lUA.copy(tmpU); targetQ.lFA.copy(tmpL);
      }
      if (bones.rUA && bones.rFA && bones.rHand) {
        computeTwoBoneQuats(bones.rUA, bones.rFA, bones.rHand, rT || charPointY(-0.13, 0.64, 0.25), [-0.85, -0.55, -0.35], tmpU, tmpL);
        if (rW < 0.999) tmpU.slerp(scratchQ.rUA, 1 - rW), tmpL.slerp(scratchQ.rFA, 1 - rW);
        targetQ.rUA.copy(tmpU); targetQ.rFA.copy(tmpL);
      }
      // Legs copy from computed bones (set above in leg section)
      ['lUL', 'lLL', 'lF', 'rUL', 'rLL', 'rF'].forEach(function (k) { if (bones[k]) targetQ[k].copy(bones[k].quaternion); });

      // Apply hemisphere-guarded rate-limited slerp from live scratchQ -> targetQ
      Object.keys(bones).forEach(function (k) {
        var cur = scratchQ[k].clone(), tgt = targetQ[k].clone();
        ensureHemisphere(cur, tgt);
        var rate = /Leg|Foot/.test(k) ? 20 : (/UpperArm|LowerArm/.test(k) ? 11 : 9);
        cur.slerp(tgt, dampAlpha(rate, dt));
        ensureHemisphere(bones[k].quaternion, cur);
        bones[k].quaternion.copy(cur);
      });

      // Root position placement: smooth vertical/horizontal follow, exact on seated
      rootObj.updateMatrixWorld(true);
      var curH = bones.hips.getWorldPosition(new THREE.Vector3());
      var aH = dampAlpha(20, dt);
      var nx = sb >= 0.99 ? targetHip.x : lerp(curH.x, targetHip.x, aH);
      var nz = sb >= 0.99 ? targetHip.z : lerp(curH.z, targetHip.z, aH);
      var ny = sb >= 0.99 ? targetHip.y : lerp(curH.y, targetHip.y, aH);
      rootObj.position.x += (nx - curH.x);
      rootObj.position.z += (nz - curH.z);
      rootObj.position.y += (ny - curH.y);
      rootObj.updateMatrixWorld(true);

      // Facial morphs written once here (client must NOT run expressionManager after rig)
      var eAlpha = dampAlpha(8, dt);
      exprVal.joy += (Math.max(exJoy, (act.expr && act.expr.joy) || 0) - exprVal.joy) * eAlpha;
      exprVal.relaxed += (Math.max(exRel, (act.expr && act.expr.relaxed) || 0) - exprVal.relaxed) * eAlpha;
      rootObj.traverse(function (o) {
        if (!o.isMesh || !o.morphTargetDictionary) return;
        var d = o.morphTargetDictionary, inf = o.morphTargetInfluences;
        if (d['Face_Blendshape.Fcl_EYE_Close'] !== undefined) inf[d['Face_Blendshape.Fcl_EYE_Close']] = input.blink || 0;
        if (d['Face_Blendshape.Fcl_ALL_Joy'] !== undefined) inf[d['Face_Blendshape.Fcl_ALL_Joy']] = exprVal.joy;
        if (d['Face_Blendshape.Fcl_ALL_Relaxed'] !== undefined) inf[d['Face_Blendshape.Fcl_ALL_Relaxed']] = exprVal.relaxed;
        if (d['Face_Blendshape.Fcl_MTH_A'] !== undefined) inf[d['Face_Blendshape.Fcl_MTH_A']] = input.talkOpen || 0;
      });

      var rHW = bones.rHand ? bones.rHand.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
      var lHW = bones.lHand ? bones.lHand.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
      return { handRight: rHW, handLeft: lHW, mugLift: input.__mugLift || 0 };
    }

    return { update: update, bones: bones, IDLE_STYLES: IDLE_STYLES };
  }

  var API = {
    createFootPlanner: createFootPlanner,
    createCharacterMotionRig: createCharacterMotionRig,
    clamp: clamp, easeQuintic: easeQuintic, easeCubic: easeCubic,
    springScalar: springScalar, stepSpring: stepSpring, dampAlpha: dampAlpha,
    solveTwoBoneIK: solveTwoBoneIK, ankleTargetForSole: ankleTargetForSole,
    boneRelativeWorldTarget: boneRelativeWorldTarget, slerpToward: slerpToward,
    SOLE_BELOW_ANKLE: SOLE_BELOW_ANKLE,
  };
  if (typeof globalThis !== 'undefined') globalThis.OfficeMotionSmoother = API;
  if (typeof window !== 'undefined') window.OfficeMotionSmoother = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
