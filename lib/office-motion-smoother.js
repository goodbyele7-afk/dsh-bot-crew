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

  // ---------------- CharacterMotionRig: per-avatar smooth IK rig driven every frame ----------------

  function createCharacterMotionRig(THREE, vrm, config) {
    config = config || {};
    var H = vrm.humanoid;
    var nb = function (n) { return H.getNormalizedBoneNode(n); };
    var bones = {
      hips: nb('hips'), spine: nb('spine'), chest: nb('chest'), neck: nb('neck'), head: nb('head'),
      lUL: nb('leftUpperLeg'), lLL: nb('leftLowerLeg'), lF: nb('leftFoot'),
      rUL: nb('rightUpperLeg'), rLL: nb('rightLowerLeg'), rF: nb('rightFoot'),
      lUA: nb('leftUpperArm'), lFA: nb('leftLowerArm'), lHand: nb('leftHand'),
      rUA: nb('rightUpperArm'), rFA: nb('rightLowerArm'), rHand: nb('rightHand'),
    };
    var hipPosSmooth = null;
    var exprVal = { joy: 0, relaxed: 0 };
    var sitYawSpring = springScalar(config.homeRotY || 0);
    var sbSpring = springScalar(1); // critically damped seatBlend spring (smooth sit-down/stand-up transitions)
    var walkClock = { phase: 0 };
    var footPlanner = createFootPlanner({ stepLength: 0.48, stepDuration: 0.27, stanceHalfW: 0.088 });
    var footState = null;
    var footStateInit = false;
    // World-space critically damped spring targets for each hand (true 2nd-order trajectory continuity!)
    var handSpringR = null, handSpringL = null; // { p: Vector3, v: Vector3 }
    function stepSpringVec(s, target, omega, dt) {
      var sub = Math.max(1, Math.ceil(omega * dt / 0.5)), h = dt / sub;
      for (var i = 0; i < sub; i++) {
        var ax = omega * omega * (target.x - s.p.x) - 2 * omega * s.v.x;
        var ay = omega * omega * (target.y - s.p.y) - 2 * omega * s.v.y;
        var az = omega * omega * (target.z - s.p.z) - 2 * omega * s.v.z;
        s.v.x += ax * h; s.v.y += ay * h; s.v.z += az * h;
        s.p.x += s.v.x * h; s.p.y += s.v.y * h; s.p.z += s.v.z * h;
      }
      return s.p;
    }

    function lerpNum(a, b, t) { return a + (b - a) * t; }
    function localToWorldOffset(bone, ox, oy, oz) {
      var p = new THREE.Vector3(); bone.getWorldPosition(p);
      var q = rootObj.getWorldQuaternion(new THREE.Quaternion());
      return p.add(new THREE.Vector3(ox, oy, oz).applyQuaternion(q));
    }
    var rootObj = vrm.scene;

    function update(input) {
      var realDt = clamp(input.dt || 0.016, 0.001, 0.25);
      // Sub-step at fixed max 1/120s physical integration steps so spring/IK behavior is framerate-independent!
      var nSteps = Math.max(1, Math.ceil(realDt / (1 / 120)));
      var dt = realDt / nSteps;
      var act = input.act || {};
      var result = null;
      for (var stepI = 0; stepI < nSteps; stepI++) {
        result = updateStep(input, dt);
      }
      return result;
    }

    function updateStep(input, dt) {
      var tSec = (input.timeSec || 0) + 0; // real wall-clock seconds
      var act = input.act || {};
      var g = act.gesture || 'none';
      var rawSb = act.seatBlend !== undefined ? clamp(act.seatBlend, 0, 1) : 1;
      // Extra smoothness: treat near-zero or near-one as exact endpoint so we settle cleanly without micro-residual
      stepSpring(sbSpring, rawSb, 10, dt);
      var sb = sbSpring.x < 0.006 ? 0 : (sbSpring.x > 0.994 ? 1 : clamp(sbSpring.x, 0, 1));
      var isWalk = (g === 'walk' && rawSb < 0.05 && sb < 0.2);

      // 1. Root yaw smoothed via critically damped spring (organic torso turning inertia)
      var desiredYaw = input.seatRotY || 0;
      if (sb < 0.999 && act.rotY !== undefined) {
        var dAng = Math.atan2(Math.sin(act.rotY - desiredYaw), Math.cos(act.rotY - desiredYaw));
        desiredYaw = desiredYaw + dAng * (1 - sb);
      } else if (act.faceTarget && act.faceTarget.rotY !== undefined) {
        var rawDiff = Math.atan2(Math.sin(act.faceTarget.rotY - desiredYaw), Math.cos(act.faceTarget.rotY - desiredYaw));
        desiredYaw = desiredYaw + clamp(rawDiff, -1.05, 1.05) * 0.62;
      }
      stepSpring(sitYawSpring, desiredYaw, 11, dt);
      rootObj.rotation.y = sitYawSpring.x;
      var yaw = rootObj.rotation.y;
      var fx = Math.sin(yaw), fz = Math.cos(yaw), sx = Math.cos(yaw), sz = -Math.sin(yaw);

      // 2. Hip target position & height (calibrated standing hip 0.906 above floor, seated exact from caller)
      if (isWalk) walkClock.phase += dt * 10.5;
      var phase = walkClock.phase;
      var standHipY = 0.898 - Math.cos(phase * 2) * 0.011 * (isWalk ? 1 : 0);
      var seatHip = input.hipSeated.clone();
      var standHip = new THREE.Vector3(act.x !== undefined ? act.x : seatHip.x, standHipY, act.z !== undefined ? act.z : seatHip.z);
      var targetHipPos = seatHip.clone().lerp(standHip, 1 - sb);
      if (!hipPosSmooth) hipPosSmooth = targetHipPos.clone();

      // 3. Snapshot live pose, build exact target pose (legs IK + spine/head + arms IK), restore, damped-slerp toward target
      var names = Object.keys(bones);
      var savedQ = {};
      names.forEach(function (k) { if (bones[k] && bones[k].quaternion) savedQ[k] = bones[k].quaternion.clone(); });

      // Legs
      if (sb > 0.985) {
        bones.lUL.rotation.set(-1.41, 0, -0.06); bones.rUL.rotation.set(-1.41, 0, 0.06);
        bones.lLL.rotation.set(1.10, 0, 0); bones.rLL.rotation.set(1.10, 0, 0);
        bones.lF.rotation.set(0, 0, 0); bones.rF.rotation.set(0, 0, 0);
      } else {
        var wStand = 1 - sb;
        // Non-slip world-space stepping via FootPlanner
        if (!footStateInit || !footState) {
          footState = footPlanner.reset(act.x !== undefined ? act.x : targetHipPos.x, act.z !== undefined ? act.z : targetHipPos.z, yaw);
          footStateInit = true;
        }
        var feet = footPlanner.step(footState, act.x !== undefined ? act.x : targetHipPos.x, act.z !== undefined ? act.z : targetHipPos.z, yaw, dt, 1.45);

        bones.lUL.rotation.set(-1.41 * sb, 0, -0.06); bones.rUL.rotation.set(-1.41 * sb, 0, 0.06);
        bones.lLL.rotation.set(1.10 * sb, 0, 0); bones.rLL.rotation.set(1.10 * sb, 0, 0);
        bones.lF.rotation.set(0, 0, 0); bones.rF.rotation.set(0, 0, 0);
        rootObj.updateMatrixWorld(true);
        var tmpH = new THREE.Vector3(); bones.hips.getWorldPosition(tmpH);
        rootObj.position.y += (targetHipPos.y - tmpH.y);
        rootObj.updateMatrixWorld(true);

        var ikW = clamp((1 - sb) * 1.5, 0, 1);
        var lt = new THREE.Vector3(feet.left.x, SOLE_BELOW_ANKLE + feet.left.y, feet.left.z);
        var rt = new THREE.Vector3(feet.right.x, SOLE_BELOW_ANKLE + feet.right.y, feet.right.z);
        var poleL = new THREE.Vector3(fx, 0.2, fz).normalize();
        solveTwoBoneIK(THREE, bones.lUL, bones.lLL, bones.lF, lt, poleL, ikW);
        solveTwoBoneIK(THREE, bones.rUL, bones.rLL, bones.rF, rt, poleL, ikW);
        if (sb > 0.9) footStateInit = false; // re-seed on next stand-up so feet start under hips
      }

      // Spine & head targets
      var spX = 0.05 + Math.sin(tSec * 1.8) * 0.012 + (isWalk ? 0.035 : 0);
      var spY = isWalk ? -Math.sin(phase) * 0.05 : 0;
      var hdX = 0.02, hdY = 0, hdZ = 0;
      // Continuous lookAtWorld gaze target (tracks flying object or camera directly!)
      var pitchTarget = 0, yawTarget = 0;
      if (act.lookAtWorld) {
        var headW = new THREE.Vector3(); bones.head.getWorldPosition(headW);
        var dxL = act.lookAtWorld.x - headW.x, dyL = act.lookAtWorld.y - headW.y, dzL = act.lookAtWorld.z - headW.z;
        var distL = Math.hypot(dxL, dzL) || 0.001;
        // Convert world target into character heading frame: yaw = signed angle from forward to target
        var targetYawW = Math.atan2(dxL, dzL);
        yawTarget = clamp(Math.atan2(Math.sin(targetYawW - yaw), Math.cos(targetYawW - yaw)), -1.25, 1.25);
        pitchTarget = clamp(-Math.atan2(dyL, distL), -0.5, 0.55); // negative pitch looks up in VRM convention
      } else if (act.faceTarget && act.faceTarget.rotY !== undefined) {
        var hdDiff = Math.atan2(Math.sin(act.faceTarget.rotY - yaw), Math.cos(act.faceTarget.rotY - yaw));
        yawTarget = clamp(hdDiff, -1.1, 1.1) * 0.78;
        pitchTarget = 0.05;
      }
      // Gaze targets stored to blend at end (override base headX/headY only if lookAtWorld active)
      var gazeActive = !!act.lookAtWorld;

      // Arms IK targets (all relative to upper arm's current shoulder or spine position in character local frame)
      var rTarget = localToWorldOffset(bones.rUA, 0.07, -0.38, 0.07);
      var lTarget = localToWorldOffset(bones.lUA, -0.07, -0.38, 0.07);
      var rPole = new THREE.Vector3(sx, -0.75, -sz * 0.2 - fz * 0.4).normalize();
      var lPole = new THREE.Vector3(-sx, -0.75, sz * 0.2 - fz * 0.4).normalize();
      var rWeight = 0, lWeight = 0;

      if (sb < 0.97) {
        var standW = 1 - sb;
        rWeight = standW; lWeight = standW;
        var swingA = isWalk ? Math.sin(phase) * 0.15 : 0;
        rTarget = localToWorldOffset(bones.rUA, 0.04 - swingA, -0.38, 0.05);
        lTarget = localToWorldOffset(bones.lUA, -0.04 + swingA, -0.38, 0.05);
      }

      if (g === 'deliverHold' || g === 'deliverOut') {
        var dgt = act.gestureT || 0;
        var ext = 0.12 * easeQuintic(dgt / 0.8) + (g === 'deliverOut' ? 0.02 : 0);
        rTarget = localToWorldOffset(bones.spine, 0.11, 0.12, 0.28 + ext);
        lTarget = localToWorldOffset(bones.spine, -0.11, 0.12, 0.28 + ext);
        rWeight = 1; lWeight = 1; hdX = 0.1; spX += 0.04;
      } else if (g === 'receive') {
        rTarget = localToWorldOffset(bones.spine, 0.05, 0.08, 0.31);
        rWeight = 1; hdX = 0.1;
      } else if (g === 'foldPlane') {
        var fold = Math.sin(tSec * 14) * 0.016;
        rTarget = localToWorldOffset(bones.spine, 0.04 - fold, 0.18, 0.29);
        lTarget = localToWorldOffset(bones.spine, -0.04 + fold, 0.18, 0.29);
        rWeight = 1; lWeight = 1; hdX = 0.22; spX = 0.1;
      } else if (g === 'throwPlane' || g === 'prepThrow') {
        // Continuous throwing arc using gestureT: 0..0.25s smooth windup -> 0.25..0.40s whip release -> 0.40..0.6s follow-through
        rWeight = sb > 0.5 ? 0.85 : 1;
        var gt = act.gestureT !== undefined ? act.gestureT - 0.65 : 0;
        var wU = easeQuintic(gt / 0.25);
        var rU2 = easeQuintic((gt - 0.25) / 0.22);
        var yW = -0.02 + 0.23 * wU - 0.12 * rU2;
        var zW = -0.02 + 0.02 * wU + 0.36 * rU2 - 0.06 * easeCubic((gt - 0.45) / 0.2);
        rTarget = localToWorldOffset(bones.rUA, -0.04 - 0.06 * rU2, yW, zW);
        spX = -0.05 * wU + 0.19 * rU2; hdY = -0.22 * wU; hdX = -0.05 * rU2;
      } else if (g === 'throwPaper') {
        rWeight = 1;
        // Continuous overhand toss curve over 0..0.95s
        var gtP = act.gestureT || 0;
        var liftU = easeQuintic(gtP / 0.4);
        var throwU = easeQuintic((gtP - 0.36) / 0.22);
        var backU = easeQuintic((gtP - 0.68) / 0.3);
        var pY = lerpNum(-0.36, 0.16, liftU) - 0.12 * throwU + (-0.2) * backU;
        var pZ = lerpNum(0.1, -0.16, liftU) + 0.5 * throwU + 0.12 * backU;
        rTarget = localToWorldOffset(bones.rUA, -0.02 - 0.05 * throwU, pY, pZ);
        spX = -0.06 * liftU + 0.16 * throwU - 0.1 * backU;
        hdX = 0.05 - 0.08 * liftU; hdY = -0.1 * throwU;
      } else if (g === 'watchThrow') {
        rWeight = sb > 0.5 ? 0 : 0.8;
        rTarget = localToWorldOffset(bones.rUA, 0.06, -0.3, 0.16);
        hdX = -0.05;
      } else if (g === 'wave') {
        rWeight = 1;
        rTarget = localToWorldOffset(bones.rUA, 0.09 + Math.sin(tSec * 9) * 0.05, 0.33, 0.11);
        hdZ = 0.1; hdX = -0.06;
      } else if (g === 'chinRest') {
        lWeight = 1;
        lTarget = localToWorldOffset(bones.head, -0.02, -0.11, 0.09);
        hdZ = -0.12; hdX = 0.13; hdY = -0.08;
      } else if (g === 'stretch') {
        lWeight = 1; rWeight = 1;
        lTarget = localToWorldOffset(bones.rUA, -0.28, 0.34, 0.05);
        rTarget = localToWorldOffset(bones.rUA, 0.28, 0.34, 0.05);
        spX = -0.14; hdX = -0.2;
      } else if (g === 'drink') {
        rWeight = 1;
        rTarget = localToWorldOffset(bones.head, 0.08, -0.15, 0.14);
        hdX = -0.12;
      } else if (g === 'scratch') {
        rWeight = 1;
        rTarget = localToWorldOffset(bones.head, 0.07 + Math.sin(tSec * 18) * 0.014, 0.08, 0.03);
        hdZ = 0.12; hdX = -0.1;
      }

      if (gazeActive) { hdX = pitchTarget; hdY = yawTarget; hdZ = hdZ * 0.3; }
      else { hdX += pitchTarget * 0.5; hdY += yawTarget * 0.4; }
      bones.spine.rotation.set(spX, spY + hdY * 0.12, hdZ * 0.15);
      bones.neck.rotation.set(hdX * 0.38, hdY * 0.38, hdZ * 0.3);
      bones.head.rotation.set(hdX * 0.62, hdY * 0.62, hdZ * 0.6);

      if (g === 'reachDesk' && act.reachWorld) {
        // Reach right hand directly toward the projectile's actual landing point on the desk!
        rWeight = 1;
        var rw = act.reachWorld;
        rTarget = new THREE.Vector3(rw.x, rw.y, rw.z);
        rPole = new THREE.Vector3(sx, -0.9, -fz * 0.3).normalize();
      } else if (g === 'watchFly') {
        // Watching object approach: hands rest calmly on desk lap, eyes doing the work
        rWeight = sb > 0.5 ? 0 : 0.8;
        lWeight = sb > 0.5 ? 0 : 0.8;
        rTarget = localToWorldOffset(bones.rUA, 0.07, -0.36, 0.14);
        lTarget = localToWorldOffset(bones.lUA, -0.07, -0.36, 0.14);
      } else if (g === 'nodSmile') {
        rWeight = 0; lWeight = 0;
        hdX = Math.sin(tSec * 5) * 0.06 + 0.06; hdZ = 0.08;
      }

      // Pass hand targets through world-space critically damped springs so wrist trajectories are C2 continuous
      if (rWeight > 0.01) {
        if (!handSpringR) handSpringR = { p: rTarget.clone(), v: new THREE.Vector3() };
        // Reset spring state when hand transitions from non-IK seated typing pose into IK control so it starts from actual hand
        if (!bones.__rHandSpringWasActive) { bones.rHand.getWorldPosition(handSpringR.p); handSpringR.v.set(0,0,0); bones.__rHandSpringWasActive = true; }
        stepSpringVec(handSpringR, rTarget, 13, dt);
        solveTwoBoneIK(THREE, bones.rUA, bones.rFA, bones.rHand, handSpringR.p, rPole, rWeight);
      } else { bones.__rHandSpringWasActive = false; }
      if (lWeight > 0.01) {
        if (!handSpringL) handSpringL = { p: lTarget.clone(), v: new THREE.Vector3() };
        if (!bones.__lHandSpringWasActive) { bones.lHand.getWorldPosition(handSpringL.p); handSpringL.v.set(0,0,0); bones.__lHandSpringWasActive = true; }
        stepSpringVec(handSpringL, lTarget, 13, dt);
        solveTwoBoneIK(THREE, bones.lUA, bones.lFA, bones.lHand, handSpringL.p, lPole, lWeight);
      } else { bones.__lHandSpringWasActive = false; }

      // Snapshot targets & restore live pose, then damped slerp
      var targetQ = {};
      names.forEach(function (k) { if (bones[k] && bones[k].quaternion) targetQ[k] = bones[k].quaternion.clone(); });
      names.forEach(function (k) { if (bones[k] && savedQ[k]) bones[k].quaternion.copy(savedQ[k]); });

      for (var i = 0; i < names.length; i++) {
        var k = names[i], b = bones[k];
        if (!b || !b.quaternion || !targetQ[k]) continue;
        var rate = /Leg|Foot/.test(k) ? 26 : (/UpperArm|LowerArm/.test(k) ? 15 : 12);
        b.quaternion.slerp(targetQ[k], dampAlpha(rate, dt));
      }

      // Place hips smoothly at exact spring-smoothed target position after all bone adjustments
      vrm.update(dt);
      rootObj.updateMatrixWorld(true);
      var curH = new THREE.Vector3(); bones.hips.getWorldPosition(curH);
      // Smooth hip X/Z/Y with critically damped follow (fast enough no foot slip during walk, soft on transitions)
      var alpha = dampAlpha(isWalk ? 30 : 18, dt);
      var newHip = curH.clone().lerp(targetHipPos, alpha);
      if (sb >= 0.995) { newHip.x = targetHipPos.x; newHip.z = targetHipPos.z; } // zero seated XZ drift (exact seat contact)
      rootObj.position.add(new THREE.Vector3(newHip.x - curH.x, newHip.y - curH.y, newHip.z - curH.z));
      vrm.update(dt);
      rootObj.updateMatrixWorld(true);

      // Smooth facial expressions
      var eAlpha = dampAlpha(10, dt);
      exprVal.joy += (Math.max(g === 'wave' || g === 'deliverHold' || g === 'receive' ? 0.85 : 0, (act.expr && act.expr.joy) || 0) - exprVal.joy) * eAlpha;
      exprVal.relaxed += (Math.max(g === 'chinRest' ? 0.7 : (g === 'stretch' ? 0.4 : 0), (act.expr && act.expr.relaxed) || 0) - exprVal.relaxed) * eAlpha;
      rootObj.traverse(function (o) {
        if (!o.isMesh || !o.morphTargetDictionary) return;
        var d = o.morphTargetDictionary, inf = o.morphTargetInfluences;
        if (d['Face_Blendshape.Fcl_EYE_Close'] !== undefined) inf[d['Face_Blendshape.Fcl_EYE_Close']] = input.blink || 0;
        if (d['Face_Blendshape.Fcl_ALL_Joy'] !== undefined) inf[d['Face_Blendshape.Fcl_ALL_Joy']] = exprVal.joy;
        if (d['Face_Blendshape.Fcl_ALL_Relaxed'] !== undefined) inf[d['Face_Blendshape.Fcl_ALL_Relaxed']] = exprVal.relaxed;
      });
      if (vrm.expressionManager) {
        try { vrm.expressionManager.setValue('joy', exprVal.joy); vrm.expressionManager.setValue('relaxed', exprVal.relaxed); } catch {}
      }

      var rHW = new THREE.Vector3(), lHW = new THREE.Vector3();
      bones.rHand.getWorldPosition(rHW); bones.lHand.getWorldPosition(lHW);
      return { handRight: rHW, handLeft: lHW, hipsWorld: new THREE.Vector3().setFromMatrixPosition(bones.hips.matrixWorld) };
    }

    return { update: update, bones: bones };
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
