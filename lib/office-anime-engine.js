/**
 * High-quality anime character customizer built on the VRoid official VRM model.
 * - Preserves original 12.8k-vertex sculpted hair geometry & strand textures via Canvas hue-recolor.
 * - Vertex-space style sculpting for 7 distinct hairstyles (long, bob, ponytail, twinTails, spikyShort, buns, wavyLong).
 * - Pure MeshToonMaterial conversion for r170 compatibility + brand outfit colors.
 * - Seated pose on chair + real two-bone IK hands typing on keyboard + facial expressions & blinking.
 */
(function () {
  'use strict';

  var LOOKS = {
    deepseek: { style: 'long',      hair: '#3b82f6', hairShade: '#1e40af', top: 0x2563eb, shortMorph: 0.0, acc: 'headset', expr: 'happy' },
    kimi:     { style: 'bob',       hair: '#312e81', hairShade: '#1e1b4b', top: 0x4338ca, shortMorph: 0.85, acc: 'ribbon', expr: 'calm' },
    claude:   { style: 'wavyLong',  hair: '#d97757', hairShade: '#9a3412', top: 0xf5efe6, shortMorph: 0.0, acc: 'clip', expr: 'warm' },
    gemini:   { style: 'twinTails', hair: '#60a5fa', hairShade: '#1d4ed8', top: 0xe0f2fe, shortMorph: 0.25, acc: 'star', expr: 'happy' },
    grok:     { style: 'spikyShort',hair: '#1f2937', hairShade: '#0f172a', top: 0x1f2937, shortMorph: 1.0, acc: 'none', expr: 'cool' },
    chatgpt:  { style: 'ponytail',  hair: '#10b981', hairShade: '#065f46', top: 0x10a37f, shortMorph: 0.15, acc: 'pony', expr: 'happy' },
    qwen:     { style: 'buns',      hair: '#8b5cf6', hairShade: '#5b21b6', top: 0xf3e8ff, shortMorph: 0.65, acc: 'buns', expr: 'warm' },
    custom:   { style: 'long',      hair: '#64748b', hairShade: '#334155', top: 0x64748b, shortMorph: 0.0, acc: 'none', expr: 'calm' },
  };

  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    var r, g, b;
    if (s === 0) { r = g = b = l; } else {
      var hue2rgb = function (p, q, t) {
        if (t < 0) t += 1; if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      var p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3); g = hue2rgb(p, q, h); b = hue2rgb(p, q, h - 1 / 3);
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  // Recolor hair texture image preserving strand shading detail (keeps alpha channel intact)
  function makeRecoloredHairTexture(THREE, baseTex, targetHex, shadeHex) {
    var img = baseTex && (baseTex.image || baseTex.source?.data);
    var outCol = new THREE.Color(targetHex);
    if (!img || !img.width) return new THREE.CanvasTexture(null); // fallback pure toon
    try {
      var w = img.width, h = img.height;
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      var id = ctx.getImageData(0, 0, w, h);
      var data = id.data;
      var th = rgbToHsl(...hexToRgb(targetHex))[0];
      var ts = rgbToHsl(...hexToRgb(targetHex))[1];
      var tl = rgbToHsl(...hexToRgb(targetHex))[2];
      for (var i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 8) continue;
        var r = data[i], g = data[i + 1], b = data[i + 2];
        var hsl = rgbToHsl(r, g, b);
        // Preserve relative luminance curve (strands highlights & shadows) mapped into target hue's lightness band
        var lum = hsl[2];
        var newL = tl * (0.42 + lum * 1.05);
        newL = Math.max(0.04, Math.min(0.94, newL));
        var newS = Math.max(ts * (0.65 + hsl[1] * 0.35), hsl[1] * 0.2);
        var rgb = hslToRgb(th, newS, newL);
        data[i] = rgb[0]; data[i + 1] = rgb[1]; data[i + 2] = rgb[2];
      }
      ctx.putImageData(id, 0, 0);
      var tex = new THREE.CanvasTexture(c);
      tex.flipY = baseTex.flipY !== undefined ? baseTex.flipY : true;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    } catch (e) {
      return null;
    }
  }

  function toToonMaterials(root) {
    var cache = new Map();
    function conv(m) {
      if (!m) return m;
      if (cache.has(m)) return cache.get(m);
      if (!m.isShaderMaterial) { m.roughness = 0.65; cache.set(m, m); return m; }
      var map = m.map || (m.uniforms && m.uniforms.map && m.uniforms.map.value) || null;
      var col = m.color ? m.color.clone() : new THREE.Color(0xffffff);
      var isHair = m.name && /Hair/i.test(m.name);
      var isCloth = m.name && /CLOTH/i.test(m.name);
      var opts = {
        name: (m.name || 'mat') + '_t',
        map: isHair ? null : map,
        color: col,
        transparent: false,
        alphaTest: 0,
        side: isHair ? THREE.DoubleSide : THREE.FrontSide,
      };
      var out = new THREE.MeshToonMaterial(opts);
      cache.set(m, out);
      return out;
    }
    // Replace Outline materials with transparent non-rendering material, or filter geometry groups to drop outline pass cleanly
    root.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      if (Array.isArray(o.material)) {
        var newMats = [];
        var remap = new Map();
        var newGroups = [];
        for (var g = 0; g < o.geometry.groups.length; g++) {
          var grp = o.geometry.groups[g];
          var origM = o.material[grp.materialIndex];
          if (origM && /Outline/i.test(origM.name || '')) continue; // SKIP outline groups entirely!
          var cm = conv(origM);
          if (!cm) continue;
          var idx = newMats.indexOf(cm);
          if (idx < 0) { idx = newMats.length; newMats.push(cm); }
          newGroups.push({ start: grp.start, count: grp.count, materialIndex: idx });
        }
        o.material = newMats.length ? newMats : [conv(o.material[0])];
        o.geometry.clearGroups();
        for (var ng of newGroups) o.geometry.addGroup(ng.start, ng.count, ng.materialIndex);
      } else {
        o.material = conv(o.material);
      }
      o.castShadow = true;
      o.receiveShadow = true;
    });
  }

  // Safe hair customization: never displace vertices far from their skinning hair-bones.
  // Instead use subtle strand-preserving shaping (width volume & gentle wave) while HA_Short / HA_ShortUp native morphs do clean length cuts.
  function sculptHair(THREE, hairMesh, style) {
    if (!hairMesh || !hairMesh.geometry) return;
    // Always clone fresh from the original geometry cached on userData so instances never compound deformations
    if (!hairMesh.userData.__origGeo) hairMesh.userData.__origGeo = hairMesh.geometry;
    hairMesh.geometry = hairMesh.userData.__origGeo.clone();
    // Gentle styles via native morphs on this hair mesh (apply AFTER cloning):
    var d = hairMesh.morphTargetDictionary;
    var inf = hairMesh.morphTargetInfluences;
    if (d && inf) {
      function setM(k, v) { if (d[k] !== undefined) inf[d[k]] = v; }
      setM('Face_Blendshape.Fcl_HA_Short', style === 'spikyShort' ? 0.95 : (style === 'bob' || style === 'buns' ? 0.72 : 0));
      setM('Face_Blendshape.Fcl_HA_ShortUp', style === 'spikyShort' ? 0.85 : (style === 'twinTails' ? 0.35 : 0));
    }
  }

  // Freeze hair spring-bone local rotations to initial rest orientation so strands never fling outward
  function lockHairSprings(vrmScene) {
    var hairBones = [];
    vrmScene.traverse(function (o) {
      if (o.isBone && /J_Sec_Hair/.test(o.name || '')) {
        if (!o.userData.__restQuat) o.userData.__restQuat = o.quaternion.clone();
        hairBones.push(o);
      }
    });
    return function () {
      for (var i = 0; i < hairBones.length; i++) {
        var b = hairBones[i];
        if (b.userData.__restQuat) b.quaternion.copy(b.userData.__restQuat);
      }
    };
  }

  function buildBrandAccessory(THREE, styleAcc, look) {
    var g = new THREE.Group();
    var M = function (c, r) { return new THREE.MeshStandardMaterial({ color: c, roughness: r || 0.45 }); };
    var hairMat = new THREE.MeshToonMaterial({ color: new THREE.Color(look.hair) });

    if (styleAcc === 'headset') {
      // Sleek anime over-ear headphones with glowing band accent
      var band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.011, 12, 36, Math.PI), M(0x1e293b, 0.35));
      band.position.set(0, -0.01, 0.015); g.add(band);
      var bandInner = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.005, 8, 36, Math.PI), M(0x60a5fa, 0.2));
      bandInner.position.set(0, -0.006, 0.019); g.add(bandInner);
      for (var s = -1; s <= 1; s += 2) {
        var cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.032, 28), M(0x1e293b, 0.3));
        cup.rotation.z = Math.PI / 2; cup.position.set(s * 0.128, -0.03, 0.015); g.add(cup);
        var ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 8, 24), M(0x3b82f6, 0.2));
        ring.rotation.y = Math.PI / 2; ring.position.set(s * 0.145, -0.03, 0.015); g.add(ring);
      }
    } else if (styleAcc === 'ribbon') {
      var bowM = M(0x818cf8, 0.4);
      for (var b = -1; b <= 1; b += 2) {
        var loop = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), bowM);
        loop.scale.set(1.5, 0.75, 0.5);
        loop.rotation.z = b * 0.45;
        loop.position.set(b * 0.024, 0, 0); g.add(loop);
      }
      var knot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), bowM);
      g.add(knot);
    } else if (styleAcc === 'star') {
      var star = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), M(0xfacc15, 0.25));
      star.scale.set(1, 1.2, 0.35); g.add(star);
      var halo = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.003, 6, 24), M(0x60a5fa, 0.3));
      g.add(halo);
    } else if (styleAcc === 'clip') {
      var c1 = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.011, 0.012), M(0xd97757, 0.35)); c1.rotation.z = 0.32; g.add(c1);
      var c2 = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.011, 0.012), M(0x2563eb, 0.35)); c2.rotation.z = -0.25; c2.position.set(0.012, -0.016, 0.003); g.add(c2);
    } else if (styleAcc === 'buns') {
      // Sculpted spiral hair buns (torus coil + sphere core for real anime odango look)
      for (var u = -1; u <= 1; u += 2) {
        var bunG = new THREE.Group();
        var core = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 18), hairMat);
        core.scale.set(1, 0.92, 0.95); bunG.add(core);
        for (var ti = 0; ti < 3; ti++) {
          var coil = new THREE.Mesh(new THREE.TorusGeometry(0.036 - ti * 0.008, 0.011, 10, 28), hairMat);
          coil.rotation.y = Math.PI / 2.2 + ti * 0.45;
          coil.position.x = u * (0.012 * ti);
          bunG.add(coil);
        }
        var tie = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 24), M(0xc4b5fd));
        tie.rotation.y = Math.PI / 2; tie.position.x = -u * 0.032; bunG.add(tie);
        bunG.position.set(u * 0.105, 0.11, -0.02);
        g.add(bunG);
      }
    } else if (styleAcc === 'pony') {
      var tieR = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.008, 10, 24), M(0x10b981));
      tieR.rotation.x = 1.1; g.add(tieR);
    }
    return g;
  }

  // Analytic 2-bone IK for VRM humanoid using normalized bone quaternions (so vrm.update() drives skin properly)
  function solveArmIKForVRM(THREE, vrm, side, targetWorld, poleDirWorld, weight = 1) {
    var H = vrm.humanoid;
    var pfx = side === 'left' ? 'left' : 'right';
    var upN = H.getNormalizedBoneNode(pfx + 'UpperArm');
    var loN = H.getNormalizedBoneNode(pfx + 'LowerArm');
    var hdN = H.getNormalizedBoneNode(pfx + 'Hand');
    if (!upN || !loN || !hdN) return;

    // First reset arm rotations cleanly to a baseline rest before solving
    var rootW = vrm.scene;
    rootW.updateMatrixWorld(true);

    var sp = new THREE.Vector3(); upN.getWorldPosition(sp);
    var wr0 = new THREE.Vector3(); hdN.getWorldPosition(wr0);
    var L1 = sp.distanceTo(loN.getWorldPosition(new THREE.Vector3()));
    var L2 = loN.getWorldPosition(new THREE.Vector3()).distanceTo(wr0);
    if (L1 < 0.01) { L1 = 0.23; L2 = 0.22; }

    var delta = targetWorld.clone().sub(sp);
    var d = Math.max(0.1, Math.min(delta.length(), (L1 + L2) * 0.99));
    var dir = delta.clone().normalize();
    var wristGoal = sp.clone().addScaledVector(dir, d);
    var cosA = Math.max(-1, Math.min(1, (L1*L1 + d*d - L2*L2) / (2*L1*d)));
    var angleA = Math.acos(cosA);

    // Build pole direction perpendicular to shoulder->wrist
    var poleDir = poleDirWorld.clone().normalize();
    var perp = poleDir.clone().addScaledVector(dir, -poleDir.dot(dir));
    if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0);
    perp.normalize();
    var elbowGoal = sp.clone().addScaledVector(dir, L1 * Math.cos(angleA)).addScaledVector(perp, L1 * Math.sin(angleA));

    // 1) Rotate upper normalized bone so child (loN) moves to elbowGoal direction
    upN.parent.updateMatrixWorld(true);
    var loNow = new THREE.Vector3(); loN.getWorldPosition(loNow);
    var qU = new THREE.Quaternion().setFromUnitVectors(loNow.sub(sp).normalize(), elbowGoal.clone().sub(sp).normalize());
    // Apply in parent local space
    var qUParentW = upN.parent.getWorldQuaternion(new THREE.Quaternion());
    var qULocalDelta = qUParentW.clone().invert().multiply(qU).multiply(qUParentW);
    upN.quaternion.premultiply(qULocalDelta);
    // Interpolate toward computed rotation if weight < 1 (smoother)
    upN.parent.updateMatrixWorld(true);

    // 2) Rotate lower normalized bone so hand moves to wristGoal
    var loPos2 = new THREE.Vector3(); loN.getWorldPosition(loPos2);
    var hdNow = new THREE.Vector3(); hdN.getWorldPosition(hdNow);
    var qL = new THREE.Quaternion().setFromUnitVectors(hdNow.sub(loPos2).normalize(), wristGoal.clone().sub(loPos2).normalize());
    var qLParentW = loN.parent.getWorldQuaternion(new THREE.Quaternion());
    var qLLocalDelta = qLParentW.clone().invert().multiply(qL).multiply(qLParentW);
    loN.quaternion.premultiply(qLLocalDelta);
    rootW.updateMatrixWorld(true);
  }



  // Fit loose T-shirt sleeves into fitted anime sleeves directly in T-pose geometry space (arms horizontal along X at y~1.21)
  function slimSleeves(vrmScene) {
    vrmScene.traverse(function (o) {
      if (!o.isMesh || o.name !== 'Body_4') return;
      var geo = o.geometry;
      if (geo.userData.__fittedV3) return;
      geo.userData.__fittedV3 = true;
      // Work on a clone so base shared geometry is never mutated across instances
      o.geometry = geo.clone();
      var pos = o.geometry.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        var ax = Math.abs(x);
        if (ax > 0.19 && y > 1.06 && y < 1.32) {
          // Centerline of arm in T-pose: (ax, 1.215, -0.025)
          var dy = y - 1.215, dz = z - (-0.025);
          var r = Math.sqrt(dy * dy + dz * dz);
          var maxR = ax < 0.26 ? 0.052 : 0.044;
          if (r > maxR) {
            var k = maxR / r;
            dy *= k; dz *= k;
          }
          pos.setXYZ(i, x, 1.215 + dy, -0.025 + dz);
        }
      }
      pos.needsUpdate = true;
      o.geometry.computeVertexNormals();
    });
  }


  // Attach fitted long-sleeve tubes parented directly to arm bones (follows arm rotation naturally, fitted radius 5cm)
  function attachFittedSleeves(THREE, vrm, hexColor) {
    var mat = new THREE.MeshToonMaterial({ color: hexColor, side: THREE.DoubleSide });
    var trim = new THREE.MeshToonMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    var H = vrm.humanoid;
    for (var side of ['left', 'right']) {
      var pfx = side === 'left' ? 'J_Bip_L_' : 'J_Bip_R_';
      var upB = vrm.scene.getObjectByName(pfx + 'UpperArm');
      var loB = vrm.scene.getObjectByName(pfx + 'LowerArm');
      var handB = vrm.scene.getObjectByName(pfx + 'Hand');
      [[upB, loB, 0.058], [loB, handB, 0.048]].forEach(function (pair, idx) {
        var bone = pair[0], child = pair[1], r = pair[2];
        if (!bone || !child) return;
        var target = child.position.clone();
        var L = target.length() || 0.2;
        var axis = target.clone().normalize();
        var geo = new THREE.CylinderGeometry(r, r * 0.86, L * 1.04, 24, 1, true);
        // Shift geometry so it spans from 0 to L along +Y
        geo.translate(0, L * 0.5, 0);
        var mesh = new THREE.Mesh(geo, idx === 1 ? mat : mat);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
        mesh.castShadow = true; mesh.receiveShadow = true;
        bone.add(mesh);
      });
    }
  }


  // Paint Body_1 inner camisole region with brand top color + white crew neckline so fitted torso looks like clean knitwear
  function paintInnerTorso(THREE, vrm, topHex) {
    var body1 = vrm.scene.getObjectByName('Body_1');
    if (!body1) return;
    body1.geometry = body1.geometry.clone();
    var pos = body1.geometry.attributes.position;
    var colors = new Float32Array(pos.count * 3);
    var cTop = new THREE.Color(topHex), cWhite = new THREE.Color(0xf8fafc), cSkin = new THREE.Color(0xffffff);
    for (var k = 0; k < pos.count; k++) {
      var y = pos.getY(k), x = pos.getX(k);
      var col = cWhite;
      if (y > 0.86 && y < 1.30 && Math.abs(x) < 0.22) {
        var w = Math.min(1, Math.min((y - 0.86) / 0.04, (1.30 - y) / 0.04));
        // Neck scoop above y=1.25 keep white/skin
        if (y > 1.25 && Math.abs(x) < 0.07) w *= 0.2;
        col = cWhite.clone().lerp(cTop, Math.max(0, w) * 0.92);
      } else if (y > 0.71 && y <= 0.86) {
        col = new THREE.Color(0x334155); // shorts tone match
      }
      colors[k*3] = col.r; colors[k*3+1] = col.g; colors[k*3+2] = col.b;
    }
    body1.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    body1.material = new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true });
  }

  // Create floating name badge sprite with crisp typography & live status update support
  function createNameBadge(THREE, name, colorHex, tag) {
    var can = document.createElement('canvas'); can.width = 512; can.height = 136;
    var tex = new THREE.CanvasTexture(can); tex.colorSpace = THREE.SRGBColorSpace;
    var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
    var sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.78, 0.205, 1);
    function redraw(statusText, active, stateColor) {
      var ctx = can.getContext('2d');
      ctx.clearRect(0, 0, 512, 136);
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.beginPath(); ctx.roundRect(4, 4, 504, 128, 26); ctx.fill();
      ctx.strokeStyle = stateColor || colorHex; ctx.lineWidth = (active || stateColor) ? 6 : 4; ctx.stroke();
      ctx.beginPath(); ctx.arc(44, 50, 13, 0, Math.PI * 2);
      ctx.fillStyle = stateColor || (active ? '#10b981' : '#94a3b8'); ctx.fill();
      ctx.fillStyle = '#0f172a'; ctx.font = 'bold 40px "Microsoft YaHei", "PingFang SC", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(name || 'Bot').slice(0, 14), 70, 52, tag ? 290 : 410);
      if (tag) {
        ctx.fillStyle = colorHex; ctx.beginPath(); ctx.roundRect(396, 26, 90, 46, 12); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 24px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(String(tag).slice(0, 4), 441, 50); ctx.textAlign = 'left';
      }
      ctx.fillStyle = stateColor || (active ? '#047857' : '#64748b'); ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
      ctx.fillText(String(statusText || '空闲待命').slice(0, 18), 44, 102);
      tex.needsUpdate = true;
    }
    redraw('空闲待命', false);
    return { sprite: sprite, redraw: redraw };
  }


  // Build a clean modern anime office workstation sized for 1.6m human-proportion characters
  function buildAnimeWorkstation(THREE, look, brandName, tag) {
    var g = new THREE.Group();
    var wood = new THREE.MeshStandardMaterial({ color: 0xe6c28e, roughness: 0.55 });
    var legM = new THREE.MeshStandardMaterial({ color: 0x9a6538, roughness: 0.6 });
    var top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.035, 0.64), wood);
    top.position.set(0, 0.6625, 0.26); top.castShadow = true; top.receiveShadow = true; g.add(top);
    var apron = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.15, 0.02), legM); apron.position.set(0, 0.565, 0.52); g.add(apron);
    for (var li = 0; li < 4; li++) {
      var lx = (li < 2 ? -0.6 : 0.6), lz = (li % 2 === 0 ? 0.0 : 0.52);
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.645, 0.042), legM);
      leg.position.set(lx, 0.3225, lz); leg.castShadow = true; g.add(leg);
    }
    // Chair
    var chM = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 });
    var mtM = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.35 });
    var seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.44), chM); seat.position.set(0, 0.405, -0.22); seat.castShadow = true; g.add(seat);
    var back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.40, 0.04), chM); back.position.set(0, 0.60, -0.46); g.add(back);
    var post = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.36, 12), mtM); post.position.set(0, 0.18, -0.22); g.add(post);

    // Monitor on right side (-X), screen faces character (-Z); screen code glow visible from angled view via slightly translucent back or angled bezel
    var monG = new THREE.Group();
    var bz = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.30, 0.022), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35 })); bz.position.y = 0.17; monG.add(bz);
    var logo = new THREE.Mesh(new THREE.CircleGeometry(0.036, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(look.hair) })); logo.position.set(0, 0.17, 0.012); monG.add(logo);
    var nk = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.02), new THREE.MeshStandardMaterial({ color: 0x64748b })); nk.position.y = 0.03; monG.add(nk);
    var ft = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.01, 0.14), new THREE.MeshStandardMaterial({ color: 0x64748b })); ft.position.y = 0.005; monG.add(ft);
    monG.position.set(-0.40, 0.68, 0.33); monG.rotation.y = -0.55;
    monG.name = 'monitorGroup'; // for collision audit compatibility
    g.add(monG);

    // Keyboard & mouse
    var kbM = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.012, 0.12), new THREE.MeshStandardMaterial({ color: 0x1e293b }));
    kbM.position.set(0, 0.686, 0.21); kbM.receiveShadow = true; g.add(kbM);
    var mug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.033, 0.085, 18), new THREE.MeshStandardMaterial({ color: 0xfef3c7 }));
    mug.position.set(-0.54, 0.722, 0.12); g.add(mug);
    // Desk nameplate (small standing nameplate on right front edge of desk)
    var npCan = document.createElement('canvas'); npCan.width = 256; npCan.height = 64;
    var nx = npCan.getContext('2d');
    nx.fillStyle = '#1e293b'; nx.beginPath(); nx.roundRect(0, 0, 256, 64, 10); nx.fill();
    nx.fillStyle = '#ffffff'; nx.font = 'bold 28px sans-serif'; nx.textAlign = 'center'; nx.textBaseline = 'middle';
    nx.fillText(String(brandName || 'Bot').slice(0, 14), 128, 34, 236);
    var npT = new THREE.CanvasTexture(npCan); npT.colorSpace = THREE.SRGBColorSpace;
    var plate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.012), new THREE.MeshBasicMaterial({ map: npT }));
    plate.position.set(0.46, 0.715, 0.53); g.add(plate);
    return { group: g, monitorGroup: monG };
  }

  // Compute optimal natural typing pose angles ONCE for a loaded VRM (cached per left/right)
  var cachedArmAngles = null;
  function computeTypingArmAngles(THREE, vrm) {
    if (cachedArmAngles) return cachedArmAngles;
    function solveFor(side) {
      var H = vrm.humanoid;
      var nb = function (n) { return H.getNormalizedBoneNode(n); };
      nb('leftUpperLeg').rotation.set(-1.22, 0, -0.07);
      nb('rightUpperLeg').rotation.set(-1.22, 0, 0.07);
      nb('leftLowerLeg').rotation.set(1.24, 0, 0);
      nb('rightLowerLeg').rotation.set(1.24, 0, 0);
      nb('spine').rotation.set(0.05, 0, 0);
      vrm.update(0.016); vrm.scene.updateMatrixWorld(true);
      var pfx = side === 'left' ? 'left' : 'right';
      var sh = new THREE.Vector3(); nb(pfx + 'UpperArm').getWorldPosition(sh);
      var hip = new THREE.Vector3(); nb('hips').getWorldPosition(hip);
      var seatedShY = sh.y - (hip.y - 0.45);
      var goal = new THREE.Vector3(side === 'left' ? -0.065 : 0.065, 0.695 - seatedShY, 0.30);
      function score(a) {
        nb(pfx + 'UpperArm').rotation.set(a[0], a[1], a[2]);
        nb(pfx + 'LowerArm').rotation.set(a[3], a[4], a[5]);
        vrm.update(0.016); vrm.scene.updateMatrixWorld(true);
        var el = new THREE.Vector3(); nb(pfx + 'LowerArm').getWorldPosition(el);
        var wr = new THREE.Vector3(); nb(pfx + 'Hand').getWorldPosition(wr);
        var wR = wr.sub(sh), eR = el.sub(sh);
        var s = wR.distanceTo(goal) * 3;
        s += Math.max(0, (eR.y - (wR.y - 0.035))) * 10;
        s += Math.max(0, (eR.z + 0.14) - wR.z) * 8;
        var outward = side === 'left' ? eR.x : -eR.x;
        s += Math.max(0, outward - 0.19) * 6 + Math.max(0, 0.04 - outward) * 6;
        return s;
      }
      var bestA = [-0.5, 0, -1.1, -0.3, 0, -0.4], bestS = score(bestA), stp = 0.55;
      for (var pass = 0; pass < 6; pass++) {
        for (var it = 0; it < 120; it++) {
          var c = bestA.map(function (v) { return v + (Math.random() * 2 - 1) * stp; });
          var s = score(c); if (s < bestS) { bestS = s; bestA = c; }
        }
        stp *= 0.5;
      }
      return bestA;
    }
    var left = solveFor('left');
    var right = solveFor('right');
    // Reset arm rotations before returning cached angles
    var H2 = vrm.humanoid;
    H2.getNormalizedBoneNode('leftUpperArm').rotation.set(0, 0, 0);
    H2.getNormalizedBoneNode('leftLowerArm').rotation.set(0, 0, 0);
    H2.getNormalizedBoneNode('rightUpperArm').rotation.set(0, 0, 0);
    H2.getNormalizedBoneNode('rightLowerArm').rotation.set(0, 0, 0);
    vrm.update(0.016);
    cachedArmAngles = { left: left, right: right };
    return cachedArmAngles;
  }

  function applyTypingPose(THREE, vrm, angles, timeSec, isWorking, isThink, blink, talkOpen, exprMode) {
    var H = vrm.humanoid;
    if (!H) return;
    var nb = function (n) { return H.getNormalizedBoneNode(n); };
    var t = timeSec || 0;
    // Legs seated
    nb('leftUpperLeg').rotation.set(-1.41, 0, -0.06);
    nb('rightUpperLeg').rotation.set(-1.41, 0, 0.06);
    nb('leftLowerLeg').rotation.set(1.10, 0, 0);
    nb('rightLowerLeg').rotation.set(1.10, 0, 0);

    // Spine breathing + slight lean when working
    var breath = Math.sin(t * 2.0) * 0.015;
    nb('spine').rotation.set(0.05 + (isWorking ? 0.03 : 0) + breath, 0, 0);

    // Arms from pre-solved typing pose + gentle typing oscillation or thinking rest
    var L = angles.left, R = angles.right;
    var typeAmp = isWorking && !isThink ? 0.035 : 0;
    nb('leftUpperArm').rotation.set(L[0], L[1], L[2] + Math.sin(t * 15) * typeAmp * 0.6);
    nb('leftLowerArm').rotation.set(L[3] + Math.sin(t * 15) * typeAmp, L[4], L[5]);
    nb('rightUpperArm').rotation.set(R[0], R[1], R[2] - Math.sin(t * 15 + 2) * typeAmp * 0.6);
    nb('rightLowerArm').rotation.set(R[3] - Math.sin(t * 15 + 2) * typeAmp, R[4], R[5]);

    // Head pose: curious tilt when thinking, focused nod when working, relaxed sway when idle
    var hx = 0, hy = 0, hz = 0;
    if (isThink) { hx = -0.12; hy = Math.sin(t * 1.4) * 0.2; hz = 0.12 + Math.sin(t * 1.1) * 0.06; }
    else if (isWorking) { hx = 0.12 + Math.sin(t * 6) * 0.02; hy = Math.sin(t * 1.2) * 0.04; hz = Math.sin(t * 2.5) * 0.02; }
    else { hx = Math.sin(t * 0.9) * 0.03; hy = Math.sin(t * 0.6) * 0.1; hz = Math.sin(t * 0.7) * 0.03; }
    nb('neck').rotation.set(hx * 0.35, hy * 0.4, hz * 0.3);
    nb('head').rotation.set(hx * 0.65, hy * 0.6, hz * 0.7);

    // Facial expression & natural periodic blinking
    var blinkVal = blink !== undefined ? blink : 0;
    if (vrm.expressionManager) {
      try { vrm.expressionManager.setValue('blink', blinkVal); vrm.expressionManager.update(); } catch { }
    }
    vrm.scene.traverse(function (o) {
      if (!o.isMesh || !o.morphTargetDictionary) return;
      var d = o.morphTargetDictionary, inf = o.morphTargetInfluences;
      if (d['Face_Blendshape.Fcl_EYE_Close'] !== undefined) inf[d['Face_Blendshape.Fcl_EYE_Close']] = blinkVal;
      if (d['Face_Blendshape.Fcl_MTH_A'] !== undefined) inf[d['Face_Blendshape.Fcl_MTH_A']] = talkOpen || 0;
    });
  }

  // ---------------- Full-body action pose driver (quaternion arm aiming, zero wrist twist) ----------------
  var __armRestCache = new WeakMap();
  function getArmRest(THREE, vrm) {
    if (__armRestCache.has(vrm)) return __armRestCache.get(vrm);
    var H = vrm.humanoid;
    var nb = function (n) { return H.getNormalizedBoneNode(n); };
    var saved = {};
    ['leftUpperArm', 'leftLowerArm', 'rightUpperArm', 'rightLowerArm'].forEach(function (k) { saved[k] = nb(k).rotation.clone(); nb(k).rotation.set(0, 0, 0); });
    vrm.scene.updateMatrixWorld(true);
    var res = {};
    ['left', 'right'].forEach(function (p) {
      var u = nb(p + 'UpperArm'), l = nb(p + 'LowerArm'), h = nb(p + 'Hand');
      var pw = new THREE.Vector3(); u.getWorldPosition(pw);
      var lw = new THREE.Vector3(); l.getWorldPosition(lw);
      var hw = new THREE.Vector3(); h.getWorldPosition(hw);
      var parentQ = u.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      var lparentQ = l.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      res[p] = {
        uDirP: lw.sub(pw).applyQuaternion(parentQ).normalize(),
        fDirP: hw.sub(lw).applyQuaternion(lparentQ).normalize(),
      };
    });
    Object.keys(saved).forEach(function (k) { nb(k).rotation.copy(saved[k]); });
    vrm.update(0.016);
    __armRestCache.set(vrm, res);
    return res;
  }

  function aimArmSide(THREE, vrm, side, uWorld, fWorld, alpha) {
    if (alpha <= 0) return;
    var H = vrm.humanoid;
    var u = H.getNormalizedBoneNode(side + 'UpperArm'), l = H.getNormalizedBoneNode(side + 'LowerArm');
    if (!u || !l) return;
    var rest = getArmRest(THREE, vrm)[side];
    // Character faces +Z in model space: convert model-local direction into each bone's parent space
    var sceneInvQ = vrm.scene.getWorldQuaternion(new THREE.Quaternion()).invert();
    var uParentLocalQ = u.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(vrm.scene.getWorldQuaternion(new THREE.Quaternion()));
    var uTarget = new THREE.Vector3(uWorld[0], uWorld[1], uWorld[2]).normalize().applyQuaternion(uParentLocalQ);
    var qU = new THREE.Quaternion().setFromUnitVectors(rest.uDirP, uTarget);
    u.quaternion.slerp(qU, alpha);
    u.updateMatrixWorld(true);
    if (fWorld) {
      var lParentLocalQ = l.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(vrm.scene.getWorldQuaternion(new THREE.Quaternion()));
      var fTarget = new THREE.Vector3(fWorld[0], fWorld[1], fWorld[2]).normalize().applyQuaternion(lParentLocalQ);
      var qF = new THREE.Quaternion().setFromUnitVectors(rest.fDirP, fTarget);
      l.quaternion.slerp(qF, alpha);
      l.updateMatrixWorld(true);
    }
  }

  function applyActionPose(THREE, vrm, spec, timeSec, blinkVal) {
    spec = spec || {};
    var H = vrm.humanoid;
    if (!H) return { hipHeightAboveGround: 0.905, isStanding: false };
    var nb = function (n) { return H.getNormalizedBoneNode(n); };
    var t = timeSec || 0;
    var sb = spec.seatBlend !== undefined ? Math.max(0, Math.min(1, spec.seatBlend)) : 1; // 1 = seated, 0 = standing
    var g = spec.gesture || 'none';

    // Legs: blend between calibrated seated angles (-1.41/1.10 -> hipDrop 0.615 above floor when seat=0.47)
    // and standing/walking angles (hipDrop 0.905 above floor). Client positions hip bone to match.
    var phase = spec.walkPhase || (t * 8.5);
    var wAmp = spec.walkAmp !== undefined ? spec.walkAmp : 0;
    var sinP = Math.sin(phase), cosP = Math.cos(phase);
    // Standing neutral: (0, 0, ±0.025), knee 0.08, foot -0.08 (measured hipDrop = 0.9047)
    var stULx = -0.46 * sinP * wAmp, stURx = 0.46 * sinP * wAmp;
    var stLLx = 0.08 + Math.max(0, cosP) * 0.62 * wAmp, stLRx = 0.08 + Math.max(0, -cosP) * 0.62 * wAmp;
    var stFLx = -0.08 - stLLx * 0.35, stFRx = -0.08 - stLRx * 0.35;
    var L = function (a, b) { return a + (b - a) * sb; };
    nb('leftUpperLeg').rotation.set(L(stULx, -1.41), 0, L(-0.025, -0.06));
    nb('rightUpperLeg').rotation.set(L(stURx, -1.41), 0, L(0.025, 0.06));
    nb('leftLowerLeg').rotation.set(L(stLLx, 1.10), 0, 0);
    nb('rightLowerLeg').rotation.set(L(stLRx, 1.10), 0, 0);
    nb('leftFoot').rotation.set(L(stFLx, 0), 0, 0);
    nb('rightFoot').rotation.set(L(stFRx, 0), 0, 0);

    // Spine + head baseline
    var breath = Math.sin(t * 2.0) * 0.012;
    var spineX = 0.04 * sb + breath, headX = 0, headY = 0, headZ = 0, headRoll = 0;
    // Default arms: in model space character faces +Z; LEFT arm sits on -X side so outward X is negative!
    var lU = [-0.22, -0.96, 0.04], lF = [-0.06, -0.78, 0.62];
    var rU = [0.22, -0.96, 0.04], rF = [0.06, -0.78, 0.62];
    var lAlpha = 1, rAlpha = 1;
    var expr = { joy: 0, relaxed: 0, surprised: 0 };

    if (g === 'none' && sb > 0.98) {
      // Pure seated relaxed / typing when idle: let caller's typing pose handle if spec.useTyping !== false
      lAlpha = 0; rAlpha = 0;
    } else if (g === 'none' && sb <= 0.98) {
      // Neutral standing arms blended with seated arms
      lU = [-0.22, -0.95, 0.12]; lF = [-0.06, -0.72, 0.66];
      rU = [0.22, -0.95, 0.12]; rF = [0.06, -0.72, 0.66];
    }

    if (g === 'walk') {
      var swing = 0.34 * wAmp;
      lU = [-0.2, -0.95, swing * cosP]; lF = [0.05, -0.7, 0.68 + Math.max(0, -cosP) * 0.18];
      rU = [0.2, -0.95, -swing * cosP]; rF = [-0.05, -0.7, 0.68 + Math.max(0, cosP) * 0.18];
      // Holding folder in left hand while walking slightly raises left forearm
      if (spec.holdingProp) { lU = [-0.2, -0.88, 0.35]; lF = [-0.1, -0.42, 0.88]; }
      spineX = 0.06 + breath; headX = -0.03;
    } else if (g === 'deliverHold' || g === 'deliverOut') {
      var ext = g === 'deliverOut' ? 0.12 : 0;
      lU = [-0.2, -0.45, 0.85 + ext]; lF = [0.35, 0.15, 0.9];
      rU = [0.2, -0.45, 0.85 + ext]; rF = [-0.35, 0.15, 0.9];
      headX = 0.08; spineX = 0.08 + ext;
      expr.joy = 0.65;
    } else if (g === 'receive') {
      rU = [0.16, -0.38, 0.92]; rF = [-0.2, 0.2, 0.95];
      lAlpha = sb > 0.5 ? 0 : 1; // seated left hand stays on desk
      headX = 0.12; expr.joy = 0.85;
    } else if (g === 'foldPlane') {
      lU = [-0.24, -0.3, 0.92]; lF = [0.45, 0.35, 0.78];
      rU = [0.24, -0.3, 0.92]; rF = [-0.45, 0.35, 0.78];
      headX = 0.24; spineX = 0.12;
    } else if (g === 'prepThrow' || g === 'throwPlane') {
      rU = [0.45, 0.55, -0.65]; rF = [-0.2, 0.75, 0.6];
      headY = -0.2; spineX = -0.06;
      lAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'throwRelease') {
      rU = [0.22, 0.35, 0.9]; rF = [0.05, 0.25, 0.96];
      headX = -0.06; spineX = 0.16;
      lAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'throwPaper') {
      rU = [0.3, 0.2, 0.92]; rF = [-0.05, 0.35, 0.93];
      headX = 0.05; headY = -0.12; spineX = 0.12;
      lAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'watchThrow') {
      headY = Math.sin(t * 2) * 0.08; headX = -0.06;
      lAlpha = sb > 0.5 ? 0 : 1; rAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'wave') {
      rU = [0.48, 0.84, 0.22]; rF = [0.2 + 0.3 * Math.sin(t * 13), 0.94, 0.12];
      headZ = 0.1; headX = -0.08; expr.joy = 0.9;
      lAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'chinRest') {
      lU = [-0.18, -0.78, 0.6]; lF = [0.36, 0.86, 0.34];
      headZ = -0.14; headX = 0.12; headY = -0.12;
      expr.relaxed = 0.65;
      rAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'stretch') {
      lU = [-0.52, 0.84, -0.1]; lF = [-0.28, 0.95, -0.08];
      rU = [0.52, 0.84, -0.1]; rF = [0.28, 0.95, -0.08];
      spineX = -0.16; headX = -0.22; headZ = 0.06;
      expr.relaxed = 0.5; expr.joy = 0.4;
    } else if (g === 'drink') {
      rU = [0.2, -0.56, 0.8]; rF = [-0.5, 0.8, 0.3];
      headX = -0.16 + Math.sin(t * 5) * 0.04;
      lAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'scratch') {
      rU = [0.36, 0.52, 0.78]; rF = [-0.15 - Math.sin(t * 22) * 0.16, 0.88, -0.42];
      headZ = 0.1; headX = -0.1;
      lAlpha = sb > 0.5 ? 0 : 1;
    } else if (g === 'look') {
      headY = Math.sin(t * 2.2) * 0.32; headZ = 0.06 * Math.sin(t * 3);
      lAlpha = sb > 0.5 ? 0 : 1; rAlpha = sb > 0.5 ? 0 : 1;
    }

    // Spine / head / neck application
    var sp = nb('spine'), nk = nb('neck'), hd = nb('head');
    if (sp) sp.rotation.set(spineX, sp.rotation.y * 0.5, sp.rotation.z * 0.5);
    if (nk) nk.rotation.set(headX * 0.35, headY * 0.4, headZ * 0.35);
    if (hd) hd.rotation.set(headX * 0.65, headY * 0.6, (headZ + headRoll) * 0.65);

    aimArmSide(THREE, vrm, 'left', lU, lF, lAlpha);
    aimArmSide(THREE, vrm, 'right', rU, rF, rAlpha);

    // Expressions via VRoid morph targets (consistent with applyTypingPose direct morph binding)
    var exprDef = Object.assign(expr, spec.expr || {});
    vrm.scene.traverse(function (o) {
      if (!o.isMesh || !o.morphTargetDictionary) return;
      var d = o.morphTargetDictionary, inf = o.morphTargetInfluences;
      var closeIdx = d['Face_Blendshape.Fcl_EYE_Close'];
      if (closeIdx !== undefined) inf[closeIdx] = Math.max(closeIdx in inf ? inf[closeIdx] : 0, blinkVal || 0);
      if (exprDef.joy > 0.01 && d['Face_Blendshape.Fcl_ALL_Joy'] !== undefined) inf[d['Face_Blendshape.Fcl_ALL_Joy']] = Math.max(inf[d['Face_Blendshape.Fcl_ALL_Joy']] || 0, exprDef.joy);
      if (exprDef.relaxed > 0.01 && d['Face_Blendshape.Fcl_ALL_Relaxed'] !== undefined) inf[d['Face_Blendshape.Fcl_ALL_Relaxed']] = Math.max(inf[d['Face_Blendshape.Fcl_ALL_Relaxed']] || 0, exprDef.relaxed);
      if (exprDef.surprised > 0.01 && d['Face_Blendshape.Fcl_ALL_Surprised'] !== undefined) inf[d['Face_Blendshape.Fcl_ALL_Surprised']] = Math.max(inf[d['Face_Blendshape.Fcl_ALL_Surprised']] || 0, exprDef.surprised);
    });
    // Trigger morph update cleanly if expressionManager exists
    if (vrm.expressionManager && typeof vrm.expressionManager.update === 'function') {
      try {
        if (exprDef.joy > 0.01) vrm.expressionManager.setValue('joy', Math.min(1, exprDef.joy));
        if (exprDef.relaxed > 0.01) vrm.expressionManager.setValue('relaxed', Math.min(1, exprDef.relaxed));
      } catch { }
    }

    // Standing hip drop above ground is ~0.905 (standing straight) with slight bob during walk
    var standDrop = 0.903 - Math.abs(Math.sin(phase)) * 0.022 * wAmp;
    var sitDropFromFloor = spec.seatDrop !== undefined ? spec.seatDrop : 0.47 + 0.145; // calibrated seated hip height above floor
    return { hipHeightAboveFloor: L(standDrop, sitDropFromFloor) };
  }

  window.OfficeAnimeEngine = {
    applyActionPose: applyActionPose,
    solveArmIKForVRM: solveArmIKForVRM,
    slimSleeves: slimSleeves,
    attachFittedSleeves: attachFittedSleeves,
    paintInnerTorso: paintInnerTorso,
    createNameBadge: createNameBadge,
    buildAnimeWorkstation: buildAnimeWorkstation,
    computeTypingArmAngles: computeTypingArmAngles,
    applyTypingPose: applyTypingPose,
    slimSleeves: slimSleeves,
    looks: LOOKS,
    getLook: function (brand) { return LOOKS[brand] || LOOKS.custom; },
    recolorHairTexture: makeRecoloredHairTexture,
    toToonMaterials: toToonMaterials,
    sculptHair: sculptHair,
    lockHairSprings: lockHairSprings,
    buildAccessory: buildBrandAccessory,
  };
})();
