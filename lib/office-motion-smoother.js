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

      // 4. Torso, head & arm IK targets
      var spX = 0.04 + Math.sin(tSec * 1.5) * 0.012, spY = 0, hdX = 0.04, hdY = 0, hdZ = 0;
      var exJoy = 0, exRel = 0, lW = 0, rW = 0;
      var lT = null, rT = null;

      // Desired typing blend weight: smoothly springs between working typing and idle poses
      var wantWork = (isWorking && (g === 'none' || !g)) ? 1 : 0;
      stepSpring(workBlendSpring, wantWork, 4.5, dt);
      var wb = clampN(workBlendSpring.x, 0, 1);

      if (sb > 0.5 && g === 'none') {
        // A) Typing on keyboard: left hand on LEFT side of keyboard, right hand on RIGHT side (never cross!)
        var typeW = wb * sb;
        if (typeW > 0.01) {
          var amp = (isWorking && !isThink) ? 1 : 0.25;
          var oscL = Math.sin(tSec * 12.5) * 0.014 * amp;
          var oscR = Math.sin(tSec * 12.5 + 1.6) * 0.014 * amp;
          // Left shoulder is around model X=-0.17; put wrist at offset (-0.04, -0.27, 0.29) => world X ~ -0.21
          lT = localOffsetWorld(bones.lUA, 0.03 + oscL, -0.27, 0.285 + oscL * 0.5);
          rT = localOffsetWorld(bones.rUA, -0.03 + oscR, -0.27, 0.285 + oscR * 0.5);
          lW = typeW; rW = typeW;
          hdX = 0.14 + (isWorking ? Math.sin(tSec * 6) * 0.015 : 0); spX = 0.08;
        }

        // B) Dedicated idle styles when not typing (and blended by (1-wb) when coming out of typing)
        var restL = null, restR = null, sW = 1 - wb;
        if (idleStyle === 'relaxedHands') {
          var br = Math.sin(tSec * 1.4) * 0.01;
          restL = localOffsetWorld(bones.lUA, -0.045, -0.275, 0.21 + br);
          restR = localOffsetWorld(bones.rUA, 0.045, -0.275, 0.21 - br);
          hdY = Math.sin(tSec * 0.5) * 0.12; hdX = 0.04;
        } else if (idleStyle === 'lookAround') {
          restL = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2);
          restR = localOffsetWorld(bones.rUA, 0.05, -0.275, 0.2);
          hdY = Math.sin(idlePhase * Math.PI * 2) * 0.65;
          hdX = -0.05 + Math.cos(idlePhase * Math.PI * 2) * 0.06;
        } else if (idleStyle === 'chinThink') {
          restL = localOffsetWorld(bones.head, -0.035, -0.155, 0.085);
          restR = localOffsetWorld(bones.rUA, 0.055, -0.275, 0.2);
          hdZ = -0.12; hdX = 0.12; hdY = -0.1; exRel = 0.65;
        } else if (idleStyle === 'fingerTap') {
          var tap = Math.max(0, Math.sin(tSec * 11)) * 0.018;
          restL = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2);
          restR = localOffsetWorld(bones.rUA, 0.03, -0.22 + tap, 0.31);
          hdX = 0.18; hdY = 0.1;
        } else if (idleStyle === 'coffeeSip') {
          var cycP = idlePhase % 1;
          var lift = easeQuintic(Math.min(1, cycP / 0.32)) * (1 - easeQuintic(Math.max(0, (cycP - 0.7) / 0.3)));
          restL = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2);
          restR = localOffsetWorld(bones.rUA, 0.04 - 0.05 * lift, -0.275 + 0.30 * lift, 0.2 - 0.02 * lift);
          hdX = 0.04 - 0.12 * lift; exRel = 0.3 * lift;
          input.__mugLift = lift;
        } else if (idleStyle === 'leanBack') {
          restL = localOffsetWorld(bones.lUA, -0.05, -0.255, 0.235);
          restR = localOffsetWorld(bones.rUA, 0.05, -0.255, 0.235);
          spX = -0.1; hdX = 0.1 + Math.sin(tSec) * 0.03; hdY = Math.sin(tSec * 0.7) * 0.2;
        } else if (idleStyle === 'stretchSoft') {
          var sw = Math.sin(idlePhase * Math.PI) * 0.5 + 0.5;
          restL = localOffsetWorld(bones.lUA, -0.15 - 0.06 * sw, -0.26 + 0.1 * sw, 0.2);
          restR = localOffsetWorld(bones.rUA, 0.15 + 0.06 * sw, -0.26 + 0.1 * sw, 0.2);
          spX = -0.05 * sw; hdX = -0.06 * sw; exRel = 0.35;
        }

        // Blend idle targets with typing targets by weight (both defined for every idle style!)
        if (restL && restR) {
          if (lT && typeW > 0.01) lT = restL.clone().lerp(lT, typeW);
          else lT = restL;
          if (rT && typeW > 0.01) rT = restR.clone().lerp(rT, typeW);
          else rT = restR;
          lW = Math.max(lW, sW * sb, typeW); rW = Math.max(rW, sW * sb, typeW);
        }
      } else if (g === 'none') {
        // Standing idle arms relaxed by sides
        lT = localOffsetWorld(bones.lUA, -0.05, -0.37, 0.06); rT = localOffsetWorld(bones.rUA, 0.05, -0.37, 0.06);
        lW = 1 - sb; rW = 1 - sb;
      } else {
        // Interactive action gestures — continuous world-space hand targets solved via IK
        if (g === 'walk') {
          lW = 1 - sb; rW = 1 - sb;
          var swP = act.walkPhase || (tSec * 9);
          lT = localOffsetWorld(bones.lUA, -0.05 + (isWalk ? Math.sin(swP) * 0.06 : 0), -0.36, 0.06);
          rT = localOffsetWorld(bones.rUA, 0.05 - (isWalk ? Math.sin(swP) * 0.06 : 0), -0.36, 0.06);
          if (act.heldItem) lT = localOffsetWorld(bones.spine, -0.13, 0.09, 0.23);
        } else if (g === 'deliverHold' || g === 'deliverOut') {
          var ext = 0.1 * easeQuintic((act.gestureT || 0) / 0.8);
          lT = localOffsetWorld(bones.spine, -0.1, 0.1, 0.26 + ext);
          rT = localOffsetWorld(bones.spine, 0.1, 0.1, 0.26 + ext);
          lW = 1; rW = 1; exJoy = 0.6; hdX = 0.08;
        } else if (g === 'receive') {
          rT = localOffsetWorld(bones.spine, 0.05, 0.08, 0.3); rW = 1; exJoy = 0.7;
          lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); lW = sb;
        } else if (g === 'reachDesk' && act.reachWorld) {
          rT = new THREE.Vector3(act.reachWorld.x, act.reachWorld.y, act.reachWorld.z); rW = 1;
          lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); lW = sb; hdX = 0.15;
        } else if (g === 'foldPlane') {
          var fd = Math.sin(tSec * 13) * 0.012;
          lT = localOffsetWorld(bones.spine, -0.04 + fd, 0.16, 0.27);
          rT = localOffsetWorld(bones.spine, 0.04 - fd, 0.16, 0.27);
          lW = 1; rW = 1; hdX = 0.2; spX = 0.08;
        } else if (g === 'throwPlane' || g === 'prepThrow') {
          var gt = (act.gestureT !== undefined ? act.gestureT : 0.7) - 0.65;
          var wU = easeQuintic(gt / 0.2), rU = easeQuintic((gt - 0.18) / 0.2);
          rT = localOffsetWorld(bones.rUA, -0.02 - 0.06 * rU, -0.02 + 0.2 * wU - 0.1 * rU, -0.02 + 0.03 * wU + 0.3 * rU);
          rW = 1; lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); lW = sb;
          hdY = -0.2 * wU; spX = -0.04 * wU + 0.12 * rU;
        } else if (g === 'throwPaper') {
          var gtP = act.gestureT || 0;
          var lu = easeQuintic(gtP / 0.32), tu = easeQuintic((gtP - 0.3) / 0.2), bu = easeQuintic((gtP - 0.6) / 0.3);
          rT = localOffsetWorld(bones.rUA, -0.02 - 0.04 * tu, lerp(-0.3, 0.16, lu) - 0.1 * tu - 0.18 * bu, lerp(0.1, -0.14, lu) + 0.42 * tu + 0.1 * bu);
          rW = 1; lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); lW = sb;
          spX = -0.05 * lu + 0.12 * tu - 0.06 * bu;
        } else if (g === 'watchFly' || g === 'watchThrow') {
          lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); rT = localOffsetWorld(bones.rUA, 0.05, -0.275, 0.2);
          lW = sb; rW = sb; exJoy = 0.25;
        } else if (g === 'wave') {
          rT = localOffsetWorld(bones.rUA, 0.09 + Math.sin(tSec * 8) * 0.045, 0.3, 0.11); rW = 1;
          lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); lW = sb;
          exJoy = 0.85; hdZ = 0.08; hdX = -0.05;
        } else if (g === 'chinRest') {
          lT = localOffsetWorld(bones.head, -0.04, -0.11, 0.08); lW = sb;
          rT = localOffsetWorld(bones.rUA, 0.05, -0.275, 0.2); rW = sb;
          hdZ = -0.12; hdX = 0.12; exRel = 0.6;
        } else if (g === 'stretch') {
          lT = localOffsetWorld(bones.rUA, -0.26, 0.3, 0.04); rT = localOffsetWorld(bones.rUA, 0.26, 0.3, 0.04);
          lW = sb; rW = sb; spX = -0.1; hdX = -0.16; exRel = 0.4;
        } else if (g === 'drink') {
          rT = localOffsetWorld(bones.head, 0.07, -0.14, 0.13); rW = 1;
          lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); lW = sb; hdX = -0.12;
        } else if (g === 'scratch') {
          rT = localOffsetWorld(bones.head, 0.07 + Math.sin(tSec * 16) * 0.012, 0.08, 0.03); rW = 1;
          lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); lW = sb; hdZ = 0.1;
        } else if (g === 'nodSmile') {
          exJoy = 0.85; hdX = 0.06 + Math.sin(tSec * 5) * 0.05; hdZ = 0.08;
          lT = localOffsetWorld(bones.lUA, -0.05, -0.275, 0.2); rT = localOffsetWorld(bones.rUA, 0.05, -0.275, 0.2);
          lW = sb; rW = sb;
        }
      }

      // Real-time gaze tracking overrides head pitch/yaw smoothly
      if (act.lookAtWorld) {
        var hw = bones.head.getWorldPosition(new THREE.Vector3());
        var dx = act.lookAtWorld.x - hw.x, dy = act.lookAtWorld.y - hw.y, dz = act.lookAtWorld.z - hw.z;
        var distXZ = Math.max(0.01, Math.hypot(dx, dz));
        var targetYawW = Math.atan2(dx, dz);
        hdY = clampN(Math.atan2(Math.sin(targetYawW - yaw), Math.cos(targetYawW - yaw)), -1.2, 1.2);
        hdX = clampN(-Math.atan2(dy, distXZ), -0.48, 0.5);
      }

      // Compute torso/head target quats via Euler temp object without mutating bones
      if (bones.spine) targetQ.spine.setFromEuler(new THREE.Euler(spX, spY + hdY * 0.1, hdZ * 0.12));
      if (bones.neck) targetQ.neck.setFromEuler(new THREE.Euler(hdX * 0.38, hdY * 0.38, hdZ * 0.3));
      if (bones.head) targetQ.head.setFromEuler(new THREE.Euler(hdX * 0.62, hdY * 0.62, hdZ * 0.6));

      // Solve arms in character bone hierarchy order: apply torso target quats temporarily on a CLONE? No —
      // shoulder position depends on spine target; approximate by computing IK against current spine matrix which
      // differs by <1cm between frames due to smooth slerp, and spring smooths the residual completely.
      var tmpU = new THREE.Quaternion(), tmpL = new THREE.Quaternion();
      if (bones.lUA && bones.lFA && bones.lHand) {
        computeTwoBoneQuats(bones.lUA, bones.lFA, bones.lHand, lT || localOffsetWorld(bones.lUA, -0.05, -0.27, 0.2), [-0.7, -0.7, -0.25], tmpU, tmpL);
        if (lW < 0.999) tmpU.slerp(scratchQ.lUA, 1 - lW), tmpL.slerp(scratchQ.lFA, 1 - lW);
        targetQ.lUA.copy(tmpU); targetQ.lFA.copy(tmpL);
      }
      if (bones.rUA && bones.rFA && bones.rHand) {
        computeTwoBoneQuats(bones.rUA, bones.rFA, bones.rHand, rT || localOffsetWorld(bones.rUA, 0.05, -0.27, 0.2), [0.7, -0.7, -0.25], tmpU, tmpL);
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
