/**
 * office-models3d.js
 * Standalone, zero-dependency Three.js chibi & office workstation builder.
 * Classic script tag compatible (CSP script-src 'self'; IIFE wrapper, THREE passed per call).
 * Exposes window.OfficeModels3D. All THREE classes are taken from the `THREE` function argument.
 */
(function () {
  'use strict';

  var FACE_CENTER_Y = 1.12;
  var FACE_RX = 0.5;
  var FACE_RY = 0.47;
  var FACE_RZ = 0.47;

  // Internal non-enumerable bookkeeping (keeps public return objects clean).
  var chibiRigs = new WeakMap();
  var wsRigs = new WeakMap();

  // ---------------------------------------------------------------------------
  // Small geometry / material helpers
  // ---------------------------------------------------------------------------

  function matStd(THREE, color, roughness, metalness, extra) {
    var opts = {
      color: color,
      roughness: roughness === undefined ? 0.55 : roughness,
      metalness: metalness === undefined ? 0.02 : metalness
    };
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) opts[k] = extra[k];
      }
    }
    return new THREE.MeshStandardMaterial(opts);
  }

  function matPhys(THREE, color, roughness, clearcoat) {
    return new THREE.MeshPhysicalMaterial({
      color: color,
      roughness: roughness === undefined ? 0.4 : roughness,
      metalness: 0.02,
      clearcoat: clearcoat === undefined ? 0.45 : clearcoat,
      clearcoatRoughness: 0.25
    });
  }

  function roundedRectShape(THREE, w, h, r) {
    var s = new THREE.Shape();
    var hw = w / 2;
    var hh = h / 2;
    var rr = Math.max(0.001, Math.min(r, hw - 0.001, hh - 0.001));
    s.moveTo(-hw + rr, -hh);
    s.lineTo(hw - rr, -hh);
    s.quadraticCurveTo(hw, -hh, hw, -hh + rr);
    s.lineTo(hw, hh - rr);
    s.quadraticCurveTo(hw, hh, hw - rr, hh);
    s.lineTo(-hw + rr, hh);
    s.quadraticCurveTo(-hw, hh, -hw, hh - rr);
    s.lineTo(-hw, -hh + rr);
    s.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
    return s;
  }

  /**
   * Rounded box whose dimensions are exact along X (w), Y (h), Z (d).
   * Rotation is baked into the geometry so mesh.rotation stays (0,0,0) -> axis aligned.
   */
  function rbox(THREE, w, h, d, r, mat) {
    var bevel = Math.max(0.001, Math.min(0.012, h * 0.22, r * 0.35));
    var shape = roundedRectShape(THREE, w, d, r);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.002, h - bevel * 2),
      bevelEnabled: bevel > 0.0015,
      bevelThickness: bevel,
      bevelSize: 0,
      bevelSegments: 2,
      curveSegments: 6
    });
    geo.center();
    geo.rotateX(-Math.PI / 2);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function sphere(THREE, radius, mat, wSeg, hSeg) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(radius, wSeg || 24, hSeg || 18), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  // Tapered curved hair strand pointing along local -Y from y=0 (root) down to y=-length (sharp tip)
  function buildHairStrand(THREE, halfWidth, length, thickness, mat) {
    var profile = [];
    var steps = 12;
    for (var i = 0; i <= steps; i++) {
      var t = i / steps; // 0 root -> 1 tip
      var w = halfWidth * Math.sin(Math.PI * Math.min(1, 0.35 + t * 0.65)) * (1 - Math.pow(t, 1.8) * 0.98) + 0.0015;
      profile.push(new THREE.Vector2(Math.max(0.0015, w), -t * length));
    }
    // Lathe around Y axis then flatten along Z to create a flat, volumetric hair ribbon
    var geo = new THREE.LatheGeometry(profile, 16);
    geo.scale(1, 1, thickness / halfWidth);
    var mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function box(THREE, w, h, d, mat) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function cyl(THREE, rt, rb, h, mat, seg) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 20), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  /** Orient a Y-up mesh so its local +Y axis points from a to b; returns length. */
  function spanBetween(THREE, mesh, ax, ay, az, bx, by, bz) {
    var dx = bx - ax;
    var dy = by - ay;
    var dz = bz - az;
    var len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.0001;
    mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(dx / len, dy / len, dz / len)
    );
    return len;
  }

  /** Capsule connecting points a and b (radius r). */
  function limbCapsule(THREE, r, a, b, mat) {
    var dist = Math.sqrt(
      (b[0] - a[0]) * (b[0] - a[0]) +
      (b[1] - a[1]) * (b[1] - a[1]) +
      (b[2] - a[2]) * (b[2] - a[2])
    );
    var geo = new THREE.CapsuleGeometry(r, Math.max(0.01, dist - r * 0.6), 8, 16);
    var m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    spanBetween(THREE, m, a[0], a[1], a[2], b[0], b[1], b[2]);
    return m;
  }

  /** Point on ellipsoid ((x/rx)^2+(y/ry)^2+(z/rz)^2=1) front (+Z) surface + outward normal. */
  function ellipsoidSurface(x, y) {
    var inner = 1 - (x * x) / (FACE_RX * FACE_RX) - (y * y) / (FACE_RY * FACE_RY);
    var z = FACE_RZ * Math.sqrt(Math.max(0.0001, inner));
    var nx = x / (FACE_RX * FACE_RX);
    var ny = y / (FACE_RY * FACE_RY);
    var nz = z / (FACE_RZ * FACE_RZ);
    var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    return {
      p: [x, y, z],
      n: [nx / nl, ny / nl, nz / nl]
    };
  }

  /** Place a facial feature on ellipsoid surface pushed out along normal by `offset` (0.008..0.025). */
  function placeOnFace(THREE, mesh, x, y, offset) {
    var s = ellipsoidSurface(x, y);
    mesh.position.set(
      s.p[0] + s.n[0] * offset,
      s.p[1] + s.n[1] * offset,
      s.p[2] + s.n[2] * offset
    );
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(s.n[0], s.n[1], s.n[2])
    );
    return mesh;
  }

  function makeCanvas(w, h) {
    var canvas = null;
    if (typeof document !== 'undefined' && document.createElement) {
      canvas = document.createElement('canvas');
    } else if (typeof globalThis !== 'undefined' && globalThis.document && globalThis.document.createElement) {
      canvas = globalThis.document.createElement('canvas');
    }
    if (!canvas) canvas = { width: w, height: h };
    canvas.width = w;
    canvas.height = h;
    var ctx = null;
    try {
      ctx = canvas.getContext ? canvas.getContext('2d') : null;
    } catch (e) {
      ctx = null;
    }
    return { canvas: canvas, ctx: ctx };
  }

  function makeCanvasTexture(THREE, canvas) {
    var tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function drawRoundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ---------------------------------------------------------------------------
  // Brand palettes & style descriptors
  // ---------------------------------------------------------------------------

  function getBrandSpec(brand) {
    var specs = {
      deepseek: {
        brand: 'deepseek', label: 'DeepSeek',
        hair: 0x2d6cdf, hairDark: 0x1e4fa8, body: 0x1e40af, trim: 0xffffff,
        style: 'twinTails', accessory: 'maidWhale'
      },
      claude: {
        brand: 'claude', label: 'Claude',
        hair: 0xd97a43, hairDark: 0xb85a2b, body: 0xf4e7d3, trim: 0xc26a3a,
        style: 'bob', accessory: 'whiteBow'
      },
      chatgpt: {
        brand: 'chatgpt', label: 'ChatGPT',
        hair: 0x1fa97a, hairDark: 0x14845e, body: 0x14a396, trim: 0xffffff,
        style: 'bob', accessory: 'greenLeaf'
      },
      gemini: {
        brand: 'gemini', label: 'Gemini',
        hair: 0x4c8df6, hairDark: 0x2f66c9, body: 0x2563eb, trim: 0xfde047,
        style: 'buns', accessory: 'goldStars'
      },
      kimi: {
        brand: 'kimi', label: 'Kimi',
        hair: 0x1b2347, hairDark: 0x11162e, body: 0x3730a3, trim: 0xfacc15,
        style: 'long', accessory: 'goldMoon'
      },
      qwen: {
        brand: 'qwen', label: 'Qwen',
        hair: 0x9257e8, hairDark: 0x6f3cc7, body: 0x7c3aed, trim: 0xffffff,
        style: 'ponytail', accessory: 'cloudClip'
      },
      grok: {
        brand: 'grok', label: 'Grok',
        hair: 0x1b1d24, hairDark: 0x111218, body: 0x3f4652, trim: 0x4ade80,
        style: 'short', accessory: 'headset'
      },
      custom: {
        brand: 'custom', label: 'Bot',
        hair: 0x6b86a8, hairDark: 0x4d6685, body: 0x64748b, trim: 0xe2e8f0,
        style: 'short', accessory: 'simpleClip'
      }
    };
    return specs[brand] || specs.custom;
  }

  // ---------------------------------------------------------------------------
  // Accessories (all stay below root y = 1.95 and clear of face features)
  // ---------------------------------------------------------------------------

  function makeStarMesh(THREE, outerR, innerR, thickness, mat) {
    var s = new THREE.Shape();
    for (var i = 0; i < 10; i++) {
      var r = i % 2 === 0 ? outerR : innerR;
      var a = (Math.PI / 5) * i + Math.PI / 2;
      var px = Math.cos(a) * r;
      var py = Math.sin(a) * r;
      if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
    }
    s.closePath();
    var geo = new THREE.ExtrudeGeometry(s, {
      depth: thickness, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 4
    });
    geo.center();
    var m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  }

  function buildBow(THREE, color, scale) {
    var g = new THREE.Group();
    var m = matPhys(THREE, color, 0.35, 0.5);
    for (var side = -1; side <= 1; side += 2) {
      var loop = sphere(THREE, 0.085, m, 20, 14);
      loop.scale.set(1.25, 0.85, 0.42);
      loop.position.set(side * 0.085, 0.015, 0);
      loop.rotation.z = side * 0.32;
      g.add(loop);
    }
    var knot = sphere(THREE, 0.042, m, 16, 12);
    knot.scale.set(1, 1, 0.8);
    g.add(knot);
    g.scale.setScalar(scale || 1);
    return g;
  }

  function buildWhale(THREE) {
    var g = new THREE.Group();
    var blue = matPhys(THREE, 0x3b82f6, 0.35, 0.5);
    var belly = matPhys(THREE, 0xe0f2fe, 0.4, 0.3);
    var body = sphere(THREE, 0.075, blue, 20, 14);
    body.scale.set(1.35, 0.9, 0.85);
    g.add(body);
    var b = sphere(THREE, 0.06, belly, 16, 12);
    b.scale.set(1.3, 0.6, 0.8);
    b.position.set(0.01, -0.028, 0.01);
    g.add(b);
    for (var s = -1; s <= 1; s += 2) {
      var tail = sphere(THREE, 0.032, blue, 12, 10);
      tail.scale.set(1.1, 0.55, 0.5);
      tail.position.set(-0.1, 0.022 * s, 0);
      tail.rotation.z = 0.55 * s;
      g.add(tail);
      var eye = sphere(THREE, 0.009, matStd(THREE, 0x0f172a, 0.2), 8, 8);
      eye.position.set(0.055, 0.012, 0.055 * s);
      eye.castShadow = false;
      g.add(eye);
    }
    var spout = sphere(THREE, 0.018, matStd(THREE, 0xbae6fd, 0.4), 10, 8);
    spout.position.set(0.02, 0.072, 0);
    spout.scale.set(1, 1.4, 1);
    g.add(spout);
    return g;
  }

  function buildMoon(THREE, mat) {
    var s = new THREE.Shape();
    s.absarc(0, 0, 0.085, -Math.PI * 0.62, Math.PI * 0.62, false);
    s.absarc(0.038, 0, 0.072, Math.PI * 0.56, -Math.PI * 0.56, true);
    s.closePath();
    var geo = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false, curveSegments: 20 });
    geo.center();
    var m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  }

  function buildCloudClip(THREE) {
    var g = new THREE.Group();
    var m = matPhys(THREE, 0xffffff, 0.42, 0.35);
    var parts = [
      [0, 0.025, 0.058],
      [-0.052, 0, 0.044],
      [0.052, 0, 0.044],
      [0, -0.02, 0.048]
    ];
    for (var i = 0; i < parts.length; i++) {
      var p = sphere(THREE, parts[i][2], m, 16, 12);
      p.position.set(parts[i][0], parts[i][1], 0);
      p.scale.set(1.05, 0.95, 0.48);
      g.add(p);
    }
    return g;
  }

  function buildHeadset(THREE) {
    var g = new THREE.Group();
    var black = matPhys(THREE, 0x181c24, 0.3, 0.7);
    var green = matStd(THREE, 0x22c55e, 0.25, 0.2, { emissive: 0x16a34a, emissiveIntensity: 0.7 });
    // Earcups centered near x = +/-0.56 -> max |x| = 0.65.
    for (var s = -1; s <= 1; s += 2) {
      var cup = cyl(THREE, 0.095, 0.095, 0.075, black, 24);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(s * 0.56, -0.02, 0.0);
      g.add(cup);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.011, 8, 24), green);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(s * 0.60, -0.02, 0.0);
      ring.castShadow = true;
      g.add(ring);
      var arm = limbCapsule(THREE, 0.014, [s * 0.58, -0.06, 0.04], [s * 0.36, -0.12, 0.33], black);
      g.add(arm);
    }
    // Headband arc over crown: stays <= root y ~ 1.80.
    var band = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.028, 10, 36, Math.PI), black);
    band.position.set(0, 0.05, -0.02);
    band.rotation.x = -0.18;
    band.castShadow = true;
    g.add(band);
    var bandGlow = new THREE.Mesh(new THREE.TorusGeometry(0.555, 0.009, 8, 36, Math.PI * 0.7), green);
    bandGlow.position.set(0, 0.05, -0.02);
    bandGlow.rotation.set(-0.18, 0, Math.PI * 0.15);
    bandGlow.castShadow = true;
    g.add(bandGlow);
    return g;
  }

  // ---------------------------------------------------------------------------
  // 1. buildChibi(THREE, brand)
  // ---------------------------------------------------------------------------

  function buildChibi(THREE, brand) {
    var spec = getBrandSpec(brand);
    var root = new THREE.Group();
    root.name = 'chibi-' + spec.brand;

    // Warm soft matte skin (low clearcoat avoids chalky white glare under studio lights)
    var skinMat = matPhys(THREE, 0xfad7bd, 0.62, 0.08);
    skinMat.sheen = 0.35; skinMat.sheenColor = new THREE.Color(0xffb8a0); skinMat.sheenRoughness = 0.6;
    var hairMat = matPhys(THREE, spec.hair, 0.34, 0.55);
    var hairDarkMat = matPhys(THREE, spec.hairDark, 0.38, 0.45);
    var bodyMat = matPhys(THREE, spec.body, 0.62, 0.12);
    var trimMat = matPhys(THREE, spec.trim, 0.42, 0.25);
    var pantsMat = matStd(THREE, 0x334155, 0.68);
    var shoeMat = matPhys(THREE, 0x272a36, 0.35, 0.4);
    var innerSoleMat = matPhys(THREE, 0xffffff, 0.55, 0.1);

    // ---- Lower body: seated hip at y ~ 0.42, shoe soles exactly at y = 0 ----
    var hip = sphere(THREE, 0.28, pantsMat, 24, 16);
    hip.position.set(0, 0.43, 0.02);
    hip.scale.set(1.12, 0.62, 1.0);
    root.add(hip);

    for (var ls = -1; ls <= 1; ls += 2) {
      // Thigh forward from hip (+Z), calf down to ankle, cute shoe resting on floor.
      var thigh = limbCapsule(THREE, 0.095, [ls * 0.17, 0.42, 0.04], [ls * 0.17, 0.33, 0.28], pantsMat);
      root.add(thigh);
      var calf = limbCapsule(THREE, 0.082, [ls * 0.17, 0.33, 0.28], [ls * 0.17, 0.11, 0.32], skinMat);
      root.add(calf);
      var shoe = sphere(THREE, 0.105, shoeMat, 24, 16);
      // center y = 0.0625 with y scale 0.595 -> half-height = 0.0625 -> bottom at y = 0.0
      shoe.scale.set(0.98, 0.595, 1.45);
      shoe.position.set(ls * 0.17, 0.0625, 0.36);
      root.add(shoe);
      // Crisp white sneaker sole rim so shoes read as sneakers not dark blobs
      var sole = sphere(THREE, 0.108, innerSoleMat, 24, 12);
      sole.scale.set(1.02, 0.30, 1.5);
      sole.position.set(ls * 0.17, 0.024, 0.365);
      root.add(sole);
      var sock = cyl(THREE, 0.078, 0.075, 0.07, trimMat, 14);
      sock.position.set(ls * 0.17, 0.13, 0.32);
      root.add(sock);
    }

    // ---- Layered hoodie jacket torso with inner tee, collar lapel, zipper & brand badge ----
    var torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.285, 0.20, 12, 28), bodyMat);
    torso.position.set(0, 0.62, -0.01);
    torso.scale.set(1.08, 1.0, 0.88);
    torso.castShadow = true;
    torso.receiveShadow = true;
    root.add(torso);

    // Inner cream crew-neck tee visible at collar V
    var innerTeeMat = matPhys(THREE, 0xf8fafc, 0.72, 0.05);
    var innerTee = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 14), innerTeeMat);
    innerTee.position.set(0, 0.78, 0.175);
    innerTee.scale.set(1.05, 0.68, 0.42);
    root.add(innerTee);
    // Two lapel collar folds framing the inner tee
    for (var lap = -1; lap <= 1; lap += 2) {
      var lapel = rbox(THREE, 0.075, 0.15, 0.05, 0.02, bodyMat);
      lapel.position.set(lap * 0.105, 0.79, 0.235);
      lapel.rotation.z = lap * 0.42;
      root.add(lapel);
    }
    // Subtle center placket line + tiny brand crest badge on left chest
    var placket = rbox(THREE, 0.016, 0.22, 0.02, 0.005, trimMat);
    placket.position.set(0, 0.60, 0.256);
    root.add(placket);
    var crestRing = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.016, 24), trimMat);
    crestRing.rotation.x = Math.PI / 2;
    crestRing.position.set(-0.14, 0.65, 0.252);
    root.add(crestRing);
    var crestCore = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 20), innerTeeMat);
    crestCore.rotation.x = Math.PI / 2;
    crestCore.position.set(-0.14, 0.65, 0.256);
    root.add(crestCore);

    var pocket = rbox(THREE, 0.30, 0.14, 0.06, 0.02, bodyMat);
    pocket.position.set(0, 0.48, 0.245);
    root.add(pocket);
    for (var cs = -1; cs <= 1; cs += 2) {
      var cord = cyl(THREE, 0.01, 0.01, 0.13, trimMat, 8);
      cord.position.set(cs * 0.065, 0.72, 0.255);
      cord.rotation.x = 0.12;
      root.add(cord);
      var tip = sphere(THREE, 0.016, trimMat, 10, 8);
      tip.position.set(cs * 0.065, 0.655, 0.263);
      root.add(tip);
    }
    var hoodCollar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.048, 10, 24), bodyMat);
    hoodCollar.rotation.x = Math.PI / 2 + 0.15;
    hoodCollar.position.set(0, 0.86, -0.02);
    hoodCollar.castShadow = true;
    root.add(hoodCollar);

    var neck = cyl(THREE, 0.11, 0.12, 0.18, skinMat, 16);
    neck.position.set(0, 0.88, 0);
    root.add(neck);

    // ---- Head group: local origin at face ellipsoid center (0, 1.12, 0) in root space ----
    var head = new THREE.Group();
    head.position.set(0, FACE_CENTER_Y, 0);
    root.add(head);

    var face = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 36), skinMat);
    face.scale.set(FACE_RX, FACE_RY, FACE_RZ);
    face.castShadow = true;
    face.receiveShadow = true;
    head.add(face);

    for (var es = -1; es <= 1; es += 2) {
      var ear = sphere(THREE, 0.082, skinMat, 16, 12);
      ear.position.set(es * 0.49, -0.03, -0.02);
      head.add(ear);
      var innerEar = sphere(THREE, 0.045, matPhys(THREE, 0xf6bfa4, 0.5), 12, 10);
      innerEar.position.set(es * 0.535, -0.03, -0.01);
      innerEar.scale.set(0.45, 0.9, 0.8);
      innerEar.castShadow = false;
      head.add(innerEar);
    }

    // ---- Facial features: ellipsoid surface + outward normal * offset in [0.008, 0.025] ----
    var eyeMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b2233, roughness: 0.12, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.05
    });
    var irisMat = new THREE.MeshPhysicalMaterial({
      color: spec.hair === 0x1b1d24 ? 0x4ade80 : spec.hair, roughness: 0.2, clearcoat: 0.8
    });
    var hlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    var blushMat = new THREE.MeshStandardMaterial({
      color: 0xff8fa3, roughness: 0.6, transparent: true, opacity: 0.72
    });

    var scleraMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.0 });
    var browMat = matStd(THREE, spec.hairDark, 0.55);
    var lashWingMat = eyeMat;
    for (var side = -1; side <= 1; side += 2) {
      var ex = side * 0.185;
      var ey = -0.045;

      // 1) Sclera white base (almond oval sitting flush on face surface)
      var sclera = new THREE.Mesh(new THREE.SphereGeometry(0.098, 32, 24), scleraMat);
      sclera.scale.set(0.95, 1.16, 0.12);
      placeOnFace(THREE, sclera, ex, ey, 0.008);
      sclera.userData.part = 'sclera';
      sclera.castShadow = false;
      head.add(sclera);

      // 2) Large glossy dark iris ring / pupil body (fills most of eye for anime look)
      var irisOuter = new THREE.Mesh(new THREE.SphereGeometry(0.068, 28, 20), eyeMat);
      irisOuter.scale.set(0.96, 1.2, 0.13);
      placeOnFace(THREE, irisOuter, ex, ey - 0.006, 0.014);
      irisOuter.userData.part = 'irisOuter';
      irisOuter.castShadow = false;
      head.add(irisOuter);

      // 3) Colored lower iris crescent (brand-colored jewel gradient feel)
      var irisColor = (brand === 'deepseek') ? 0x3b82f6 : (brand === 'claude' ? 0xd97757 : (brand === 'kimi' ? 0x6366f1 : (brand === 'gemini' ? 0x3b82f6 : spec.hair)));
      var irisGemMat = new THREE.MeshPhysicalMaterial({ color: irisColor, roughness: 0.18, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.05 });
      var irisGem = new THREE.Mesh(new THREE.SphereGeometry(0.047, 24, 16), irisGemMat);
      irisGem.scale.set(1.05, 0.82, 0.11);
      placeOnFace(THREE, irisGem, ex, ey - 0.028, 0.019);
      irisGem.userData.part = 'iris';
      irisGem.castShadow = false;
      head.add(irisGem);

      // 4) Deep pupil core + three-tier specular catchlights (lively, moist anime eyes)
      var pupil = new THREE.Mesh(new THREE.SphereGeometry(0.028, 16, 12), eyeMat);
      pupil.scale.set(1, 1.15, 0.12);
      placeOnFace(THREE, pupil, ex, ey - 0.006, 0.02);
      pupil.userData.part = 'pupil';
      pupil.castShadow = false;
      head.add(pupil);

      var hl1 = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 10), hlMat);
      hl1.scale.set(1, 1, 0.25);
      placeOnFace(THREE, hl1, ex - 0.026, ey + 0.034, 0.024);
      hl1.castShadow = false; head.add(hl1);

      var hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 8), hlMat);
      hl2.scale.set(1, 1, 0.25);
      placeOnFace(THREE, hl2, ex + 0.026, ey - 0.032, 0.024);
      hl2.castShadow = false; head.add(hl2);

      var hl3 = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), hlMat);
      placeOnFace(THREE, hl3, ex + 0.022, ey + 0.026, 0.024);
      hl3.castShadow = false; head.add(hl3);

      // 5) Thick upper lash line following almond contour + outer corner flick
      var lashPts = [];
      for (var li = -4; li <= 4; li++) {
        var lx = ex + li * 0.021;
        var arch = Math.max(0, 1 - (li / 4.6) * (li / 4.6));
        var ly = ey + 0.046 + arch * 0.048;
        var ls = ellipsoidSurface(lx, ly);
        lashPts.push(new THREE.Vector3(ls.p[0] + ls.n[0] * 0.015, ls.p[1] + ls.n[1] * 0.015, ls.p[2] + ls.n[2] * 0.015));
      }
      var lashLine = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lashPts), 24, 0.0105, 8, false), lashWingMat);
      lashLine.userData.part = 'lashes';
      head.add(lashLine);
      // Outer wing flick projected onto face ellipsoid surface
      var f0 = ellipsoidSurface(ex + side * 0.078, ey + 0.072);
      var f1 = ellipsoidSurface(ex + side * 0.108, ey + 0.096);
      var flick = limbCapsule(THREE, 0.009,
        [f0.p[0] + f0.n[0] * 0.014, f0.p[1] + f0.n[1] * 0.014, f0.p[2] + f0.n[2] * 0.014],
        [f1.p[0] + f1.n[0] * 0.014, f1.p[1] + f1.n[1] * 0.014, f1.p[2] + f1.n[2] * 0.014], lashWingMat);
      flick.userData.part = 'lashWing';
      head.add(flick);

      // 6) Soft lower waterline + eyelid crease + curved eyebrow
      var lowerPts = [];
      for (var lj = -2; lj <= 2; lj++) {
        var lwx = ex + lj * 0.028;
        var lwy = ey - 0.072 + (lj * lj) * 0.004;
        var lws = ellipsoidSurface(lwx, lwy);
        lowerPts.push(new THREE.Vector3(lws.p[0] + lws.n[0] * 0.01, lws.p[1] + lws.n[1] * 0.01, lws.p[2] + lws.n[2] * 0.01));
      }
      var lowerLine = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lowerPts), 12, 0.004, 6, false), matStd(THREE, 0xc98a78, 0.6));
      lowerLine.castShadow = false; head.add(lowerLine);

      var brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.095, 6, 12), browMat);
      brow.scale.set(1.1, 1.0, 0.5);
      placeOnFace(THREE, brow, ex + side * 0.008, ey + 0.142, 0.012);
      brow.rotation.z = side * (-Math.PI / 2 + 0.08); // gentle relaxed arch (not angry/worried)
      brow.userData.part = 'brow';
      brow.castShadow = false;
      head.add(brow);

      // Soft blush below outer eye corner
      var blush = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 14), blushMat);
      blush.scale.set(1.3, 0.72, 0.1);
      placeOnFace(THREE, blush, side * 0.31, -0.138, 0.009);
      blush.castShadow = false;
      head.add(blush);
    }
    // Tiny cute nose dot (adds 3D facial structure without protruding)
    var nose = sphere(THREE, 0.016, matStd(THREE, 0xe8ae90, 0.6), 12, 10);
    nose.position.set(0, -0.132, 0.472);
    nose.scale.set(1, 0.85, 0.7);
    nose.castShadow = false;
    head.add(nose);

    // Smile mouth: TubeGeometry whose curve control points lie on surface + normal*0.012
    var mouthPts = [];
    for (var mi = -3; mi <= 3; mi++) {
      var mx = mi * 0.021;
      var my = -0.215 + 0.016 * (mi * mi) / 9; // gentle upward curve at corners
      var ms = ellipsoidSurface(mx, my);
      mouthPts.push(new THREE.Vector3(
        ms.p[0] + ms.n[0] * 0.012,
        ms.p[1] + ms.n[1] * 0.012,
        ms.p[2] + ms.n[2] * 0.012
      ));
    }
    var mouthCurve = new THREE.CatmullRomCurve3(mouthPts);
    var mouth = new THREE.Mesh(
      new THREE.TubeGeometry(mouthCurve, 24, 0.0075, 8, false),
      matStd(THREE, 0xb45454, 0.4)
    );
    mouth.castShadow = true;
    head.add(mouth);

    // ---- Hair cap: thetaLength = 0.40*PI (<= 0.43*PI), tilted back to expose forehead ----
    var hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.545, 40, 26, 0, Math.PI * 2, 0, Math.PI * 0.40),
      hairMat
    );
    hairCap.position.set(0, 0.035, -0.035);
    hairCap.rotation.x = -0.20;
    hairCap.castShadow = true;
    hairCap.receiveShadow = true;
    head.add(hairCap);

    // Sculpted tapered hair strands (pointed cones/teardrops fanning across forehead in staggered layers)
    // Built from custom pointed-strand lathe-like geometry -> natural sharp tips instead of round discs.
    var bangSpecs = [
      { x: -0.30, tipX: -0.37, tipY: 0.22, z: 0.335, w: 0.062, rotZ: -0.42 },
      { x: -0.19, tipX: -0.22, tipY: 0.20, z: 0.395, w: 0.068, rotZ: -0.20 },
      { x: -0.06, tipX: -0.07, tipY: 0.235, z: 0.425, w: 0.065, rotZ: -0.05 },
      { x: 0.07, tipX: 0.10, tipY: 0.21, z: 0.422, w: 0.066, rotZ: 0.12 },
      { x: 0.20, tipX: 0.24, tipY: 0.205, z: 0.388, w: 0.066, rotZ: 0.24 },
      { x: 0.31, tipX: 0.38, tipY: 0.225, z: 0.328, w: 0.060, rotZ: 0.44 },
      // Under-layer fine accent strand at side for hair-separation depth
      { x: -0.12, tipX: -0.145, tipY: 0.175, z: 0.405, w: 0.042, rotZ: -0.14, dark: true },
      { x: 0.135, tipX: 0.165, tipY: 0.18, z: 0.400, w: 0.042, rotZ: 0.16, dark: true },
    ];
    for (var bi = 0; bi < bangSpecs.length; bi++) {
      var bs2 = bangSpecs[bi];
      var strand = buildHairStrand(THREE, bs2.w, 0.27, 0.045, bs2.dark ? hairDarkMat : hairMat);
      // Position strand root near crown hairline, orient toward tip on forehead
      var rx = bs2.x * 1.1, ry = 0.43, rz = bs2.z * 0.88;
      strand.position.set(rx, ry, rz);
      var tipOffset = new THREE.Vector3(bs2.tipX - rx, bs2.tipY - ry, (bs2.z + 0.035) - rz);
      strand.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), tipOffset.normalize());
      strand.rotateY(bs2.rotZ);
      head.add(strand);
    }
    // Crown hairline volume ribbon blending cap into bangs seamlessly
    var hairlineBand = new THREE.Mesh(new THREE.TorusGeometry(0.455, 0.055, 12, 36, Math.PI * 0.95), hairMat);
    hairlineBand.position.set(0, 0.31, 0.01);
    hairlineBand.rotation.set(1.02, 0, Math.PI * 0.025);
    hairlineBand.castShadow = true;
    head.add(hairlineBand);

    // Side locks framing face well outside eye x (|x| ~ 0.49) and |z| < 0.2
    for (var ss = -1; ss <= 1; ss += 2) {
      var lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.22, 8, 14), hairMat);
      lock.position.set(ss * 0.49, -0.02, 0.06);
      lock.rotation.z = -ss * 0.06;
      lock.castShadow = true;
      head.add(lock);
    }

    // ---- Back hair group `hairBack` (child of root at head pivot so `chibi.head` stays compact) ----
    var hairBack = new THREE.Group();
    hairBack.position.set(0, FACE_CENTER_Y, 0);
    root.add(hairBack);

    var backBase = sphere(THREE, 0.49, hairMat, 32, 22);
    backBase.position.set(0, -0.01, -0.19);
    backBase.scale.set(1.1, 1.04, 0.52); // local z in [-0.445, +0.065]
    hairBack.add(backBase);

    if (spec.style === 'twinTails') {
      for (var ts = -1; ts <= 1; ts += 2) {
        var tailTop = limbCapsule(THREE, 0.135, [ts * 0.52, 0.12, -0.16], [ts * 0.66, -0.24, -0.22], hairMat);
        var tailBot = limbCapsule(THREE, 0.105, [ts * 0.66, -0.24, -0.22], [ts * 0.62, -0.62, -0.24], hairMat);
        hairBack.add(tailTop);
        hairBack.add(tailBot);
        var tailTip = sphere(THREE, 0.09, hairDarkMat, 16, 12);
        tailTip.position.set(ts * 0.62, -0.64, -0.24);
        tailTip.scale.set(1, 1.2, 0.95);
        hairBack.add(tailTip);
        var tie = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.032, 10, 20), trimMat);
        tie.position.set(ts * 0.54, 0.08, -0.16);
        tie.rotation.y = Math.PI / 2.4;
        tie.rotation.x = 0.4;
        tie.castShadow = true;
        hairBack.add(tie);
        // Cute small ribbon bow near tie
        var rb = buildBow(THREE, spec.trim, 0.75);
        rb.position.set(ts * 0.6, 0.12, -0.06);
        rb.rotation.y = ts * 0.5;
        hairBack.add(rb);
      }
    } else if (spec.style === 'ponytail') {
      // High ponytail on back-top; highest point root y ~ 1.86 (< 2.0).
      var pSeg1 = limbCapsule(THREE, 0.13, [0, 0.34, -0.30], [0, 0.68, -0.36], hairMat);
      var pSeg2 = limbCapsule(THREE, 0.115, [0, 0.68, -0.36], [0, 0.26, -0.47], hairMat);
      var pSeg3 = limbCapsule(THREE, 0.085, [0, 0.26, -0.47], [0, -0.22, -0.44], hairMat);
      hairBack.add(pSeg1, pSeg2, pSeg3);
      var pTie = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.03, 10, 20), trimMat);
      pTie.position.set(0, 0.36, -0.30);
      pTie.rotation.x = Math.PI / 3;
      pTie.castShadow = true;
      hairBack.add(pTie);
    } else if (spec.style === 'long') {
      // Long flowing hair behind shoulders (all z < -0.12 in head local -> behind torso).
      var longSheet = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.48, 10, 28), hairMat);
      longSheet.position.set(0, -0.32, -0.24);
      longSheet.scale.set(1.14, 1.0, 0.44);
      longSheet.castShadow = true;
      hairBack.add(longSheet);
      for (var ls2 = -1; ls2 <= 1; ls2 += 2) {
        var strand = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.44, 8, 12), hairDarkMat);
        strand.position.set(ls2 * 0.42, -0.28, -0.12);
        strand.rotation.z = -ls2 * 0.06;
        strand.castShadow = true;
        hairBack.add(strand);
      }
    } else if (spec.style === 'bob') {
      var bobVol = sphere(THREE, 0.51, hairMat, 32, 22);
      bobVol.position.set(0, -0.07, -0.17);
      bobVol.scale.set(1.12, 0.96, 0.54); // z in [-0.445, +0.105]
      hairBack.add(bobVol);
      // Inward bob curl rim
      for (var bs = -1; bs <= 1; bs += 2) {
        var curl = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.065, 10, 28, Math.PI * 0.65), hairDarkMat);
        curl.position.set(0, -0.3, -0.22);
        curl.rotation.set(0, bs * 0.35, bs > 0 ? -0.1 : Math.PI - Math.PI * 0.55);
        curl.scale.set(1, 1, 1);
        curl.castShadow = true;
        hairBack.add(curl);
      }
    } else if (spec.style === 'buns') {
      for (var bunS = -1; bunS <= 1; bunS += 2) {
        var bun = sphere(THREE, 0.20, hairMat, 24, 18);
        bun.position.set(bunS * 0.38, 0.42, -0.18);
        hairBack.add(bun);
        var bunBand = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 20), trimMat);
        bunBand.position.set(bunS * 0.33, 0.32, -0.16);
        bunBand.rotation.x = 0.7;
        bunBand.castShadow = true;
        hairBack.add(bunBand);
      }
    }

    // ---- Brand-specific head accessories (all root y <= 1.88, clear of face) ----
    if (spec.accessory === 'maidWhale') {
      // White maid headband arc + frills over hair crown
      var bandM = matPhys(THREE, 0xffffff, 0.4, 0.4);
      var hb = new THREE.Mesh(new THREE.TorusGeometry(0.50, 0.026, 10, 36, Math.PI * 0.78), bandM);
      hb.position.set(0, 0.12, -0.03);
      hb.rotation.set(-0.22, 0, Math.PI * 0.11);
      hb.castShadow = true;
      head.add(hb);
      for (var fi = 0; fi < 9; fi++) {
        var fa = Math.PI * 0.16 + (Math.PI * 0.68) * (fi / 8);
        var frill = sphere(THREE, 0.028, bandM, 10, 8);
        frill.position.set(Math.cos(fa) * 0.50, 0.12 + Math.sin(fa) * 0.50 * Math.cos(0.22), -0.03 - Math.sin(fa) * 0.50 * Math.sin(0.22));
        head.add(frill);
      }
      var whale = buildWhale(THREE);
      whale.position.set(-0.35, 0.37, 0.22);
      whale.rotation.set(0.1, -0.2, 0.15);
      head.add(whale);
    } else if (spec.accessory === 'whiteBow') {
      var bow = buildBow(THREE, 0xffffff, 1.05);
      bow.position.set(0.35, 0.36, 0.24);
      bow.rotation.set(-0.35, 0.2, -0.25);
      head.add(bow);
    } else if (spec.accessory === 'greenLeaf') {
      var leafMat = matPhys(THREE, 0x4ade80, 0.35, 0.5);
      var leafGroup = new THREE.Group();
      for (var lf = -1; lf <= 1; lf += 2) {
        var leaf = sphere(THREE, 0.075, leafMat, 18, 12);
        leaf.scale.set(1.5, 0.62, 0.24);
        leaf.position.set(lf * 0.075, 0.02 * lf, 0);
        leaf.rotation.z = lf * 0.45;
        leafGroup.add(leaf);
      }
      leafGroup.position.set(-0.33, 0.38, 0.25);
      leafGroup.rotation.set(-0.35, 0, 0.2);
      head.add(leafGroup);
    } else if (spec.accessory === 'goldStars') {
      var goldMat = matPhys(THREE, 0xfbbf24, 0.25, 0.85);
      goldMat.metalness = 0.55;
      for (var gs = -1; gs <= 1; gs += 2) {
        var st = makeStarMesh(THREE, 0.085, 0.038, 0.028, goldMat);
        st.position.set(gs * 0.32, 0.39, 0.25);
        st.rotation.set(-0.25, gs * 0.2, gs * 0.18);
        head.add(st);
      }
    } else if (spec.accessory === 'goldMoon') {
      var mGold = matPhys(THREE, 0xfacc15, 0.28, 0.8);
      mGold.metalness = 0.5;
      var moon = buildMoon(THREE, mGold);
      moon.position.set(-0.34, 0.39, 0.25);
      moon.rotation.set(-0.25, -0.15, -0.35);
      head.add(moon);
      var moonStar = makeStarMesh(THREE, 0.036, 0.016, 0.016, mGold);
      moonStar.position.set(-0.23, 0.45, 0.25);
      head.add(moonStar);
    } else if (spec.accessory === 'cloudClip') {
      var cloud = buildCloudClip(THREE);
      cloud.position.set(-0.35, 0.41, 0.22);
      cloud.rotation.set(-0.35, -0.2, -0.1);
      head.add(cloud);
    } else if (spec.accessory === 'headset') {
      head.add(buildHeadset(THREE));
    } else {
      var clipMat = matPhys(THREE, spec.trim, 0.35, 0.4);
      var clip = rbox(THREE, 0.13, 0.035, 0.025, 0.01, clipMat);
      clip.position.set(0.33, 0.37, 0.26);
      clip.rotation.z = 0.35;
      head.add(clip);
    }

    // ---- Articulated arms: shoulder pivots at (+/-0.33, 0.75, 0.05) ----
    // Built in comfortable typing rest pose reaching +Z & slightly up over desk:
    // hand center relative to shoulder = (-sx*0.08, +0.20, +0.55) -> root (sx*0.25, 0.95, 0.60).
    function buildArm(sx) {
      var arm = new THREE.Group();
      arm.position.set(sx * 0.33, 0.75, 0.05);
      var elbow = [sx * 0.03, 0.17, 0.20];
      var wrist = [-sx * 0.07, 0.20, 0.50];
      var handPos = [-sx * 0.08, 0.20, 0.55];

      var upper = limbCapsule(THREE, 0.092, [0, 0, 0], elbow, bodyMat);
      arm.add(upper);
      var shoulderCap = sphere(THREE, 0.105, bodyMat, 18, 14);
      shoulderCap.position.set(0, 0, 0);
      arm.add(shoulderCap);

      var fore = limbCapsule(THREE, 0.082, elbow, wrist, bodyMat);
      arm.add(fore);
      // White sleeve cuff near wrist
      var cuffEnd = [wrist[0] * 0.96 + elbow[0] * 0.04, wrist[1] * 0.96 + elbow[1] * 0.04, wrist[2] * 0.96 + elbow[2] * 0.04];
      var cuff = limbCapsule(THREE, 0.076, wrist, cuffEnd, trimMat);
      arm.add(cuff);

      var hand = sphere(THREE, 0.076, skinMat, 20, 14);
      hand.position.set(handPos[0], handPos[1], handPos[2]);
      hand.scale.set(1.0, 0.78, 1.12);
      arm.add(hand);
      // Thumb
      var thumb = sphere(THREE, 0.028, skinMat, 12, 10);
      thumb.position.set(handPos[0] - sx * 0.05, handPos[1] + 0.02, handPos[2] - 0.045);
      arm.add(thumb);
      return arm;
    }

    var armL = buildArm(-1);
    var armR = buildArm(1);
    root.add(armL, armR);

    var meta = {
      brand: spec.brand,
      label: spec.label,
      style: spec.style,
      hairColor: spec.hair,
      bodyColor: spec.body,
      faceCenter: [0, FACE_CENTER_Y, 0],
      faceRadii: [FACE_RX, FACE_RY, FACE_RZ],
      seatY: 0.42,
      shoulderL: [-0.33, 0.75, 0.05],
      shoulderR: [0.33, 0.75, 0.05],
      restHandLocal: [0.25, 0.95, 0.60]
    };

    chibiRigs.set(root, {
      torso: torso,
      hoodCollar: hoodCollar,
      baseHeadY: FACE_CENTER_Y,
      baseHairBackY: FACE_CENTER_Y,
      baseTorsoScaleY: 1.0
    });

    return { root: root, head: head, armL: armL, armR: armR, hairBack: hairBack, meta: meta };
  }

  // ---------------------------------------------------------------------------
  // Screen canvas (glowing code editor look)
  // ---------------------------------------------------------------------------

  function drawScreenCanvas(ctx, w, h, brandLabel, accentColor) {
    if (!ctx) return;
    ctx.fillStyle = '#0b1222';
    ctx.fillRect(0, 0, w, h);
    // Top window bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, w, 38);
    var dots = ['#f87171', '#fbbf24', '#34d399'];
    for (var i = 0; i < 3; i++) {
      ctx.fillStyle = dots[i];
      ctx.beginPath();
      ctx.arc(22 + i * 22, 19, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('app.js  —  ' + brandLabel + ' workspace', 100, 20);

    // Sidebar
    ctx.fillStyle = '#111a2e';
    ctx.fillRect(0, 38, 56, h - 38);
    ctx.fillStyle = accentColor;
    ctx.fillRect(12, 62, 32, 6);
    ctx.fillRect(12, 80, 26, 6);
    ctx.fillRect(12, 98, 30, 6);

    // Fake syntax-highlighted code lines
    var colors = ['#93c5fd', '#c4b5fd', '#6ee7b7', '#fcd34d', '#f9a8d4', '#e2e8f0'];
    for (var r = 0; r < 13; r++) {
      var y = 66 + r * 26;
      ctx.fillStyle = '#475569';
      ctx.font = '13px monospace';
      ctx.fillText(String(r + 1).padStart(2, '0'), 68, y);
      var segs = 2 + ((r * 7) % 4);
      var x = 104 + (r % 3) * 22;
      for (var s = 0; s < segs; s++) {
        var len = 36 + ((r * 31 + s * 53) % 120);
        ctx.fillStyle = colors[(r + s) % colors.length];
        drawRoundRectPath(ctx, x, y - 6, len, 11, 4);
        ctx.fill();
        x += len + 14;
        if (x > w - 160) break;
      }
    }
    // Terminal strip at bottom
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(56, h - 76, w - 56, 76);
    ctx.fillStyle = accentColor;
    ctx.font = 'bold 14px monospace';
    ctx.fillText('$ pnpm dev  ✓ ready  |  ' + brandLabel + ' online', 76, h - 48);
    ctx.fillStyle = '#34d399';
    ctx.fillRect(76, h - 30, 14, 12);
  }

  // ---------------------------------------------------------------------------
  // 2. buildWorkstation(THREE, member, opts)
  // ---------------------------------------------------------------------------

  function buildWorkstation(THREE, member, opts) {
    member = member || {};
    opts = opts || {};
    var name = String(member.name || member.id || 'Bot');
    var tag = opts.tag !== undefined ? String(opts.tag) : '';
    var brand = member.brand || 'custom';

    var group = new THREE.Group();
    group.name = 'workstation-' + (member.id || name);

    var deskTopY = 0.82; // top surface of desk slab
    var deskCenterZ = 0.55;
    var deskW = 2.4;
    var deskD = 1.2;
    var deskH = 0.1;

    // Desk slab: strict axis-aligned rounded box 2.4 x 0.1 x 1.2 centered at (0, deskTopY - 0.05, 0.55)
    // so its top surface sits exactly at y = deskTopY = 0.82, spanning z in [-0.05, 1.15], x in [-1.2, 1.2].
    var woodMat = matPhys(THREE, 0xe4b77e, 0.42, 0.3);
    var woodDark = matPhys(THREE, 0x9a6538, 0.5, 0.2);
    var deskTop = rbox(THREE, deskW, deskH, deskD, 0.06, woodMat);
    deskTop.position.set(0, deskTopY - deskH / 2, deskCenterZ);
    deskTop.rotation.set(0, 0, 0);
    group.add(deskTop);

    // Four desk legs outside main work area
    for (var lx = -1; lx <= 1; lx += 2) {
      for (var lz = 0; lz < 2; lz++) {
        var leg = rbox(THREE, 0.09, deskTopY - deskH, 0.09, 0.02, woodDark);
        leg.position.set(lx * 1.08, (deskTopY - deskH) / 2, lz === 0 ? deskCenterZ - 0.5 : deskCenterZ + 0.5);
        group.add(leg);
      }
    }
    // Under-desk cross bar (back side)
    var crossBar = rbox(THREE, 2.1, 0.05, 0.05, 0.015, woodDark);
    crossBar.position.set(0, 0.3, deskCenterZ - 0.48);
    group.add(crossBar);

    // Desk mat under keyboard & hands (thin, top at deskTopY + 0.008)
    var matDesk = rbox(THREE, 1.12, 0.008, 0.46, 0.06, matStd(THREE, 0x2b3648, 0.85));
    matDesk.position.set(0.48, deskTopY + 0.004, 0.28);
    group.add(matDesk);

    // Office chair under chibi: hip sits at y = 0.42, behind desk (z < desk back edge -0.05).
    var chairMat = matPhys(THREE, 0x475569, 0.55, 0.25);
    var metalMat = matStd(THREE, 0x94a3b8, 0.32, 0.6);
    var seat = rbox(THREE, 0.86, 0.10, 0.76, 0.05, chairMat);
    seat.position.set(0.48, 0.37, -0.45); // top = 0.42 = seat height
    group.add(seat);
    var backrest = rbox(THREE, 0.82, 0.84, 0.08, 0.05, chairMat);
    backrest.position.set(0.48, 0.78, -0.89); // behind back hair (hair min z ~ -0.81)
    group.add(backrest);
    var chairPost = cyl(THREE, 0.045, 0.045, 0.32, metalMat, 12);
    chairPost.position.set(0.48, 0.16, -0.45);
    group.add(chairPost);
    for (var si = 0; si < 5; si++) {
      var sa = (si / 5) * Math.PI * 2;
      var starLeg = limbCapsule(THREE, 0.028, [0.48, 0.07, -0.45], [0.48 + Math.cos(sa) * 0.32, 0.04, -0.45 + Math.sin(sa) * 0.32], metalMat);
      group.add(starLeg);
    }

    // ---- Monitor: rotation.y === 0 strictly parallel to desk X axis. ----
    // Screen front face is on local +Z side (normal +Z, facing camera/front), bezel/backplate/base
    // all share exact local x = 0 (coaxial symmetric). Base bottom y = 0 local -> world deskTopY + 0.01.
    var monitorGroup = new THREE.Group();
    monitorGroup.position.set(-0.80, deskTopY + 0.01, 0.24);
    monitorGroup.rotation.set(0, 0, 0); // NEVER tilted / skewed
    var bezelMat = matPhys(THREE, 0x1e293b, 0.3, 0.35);
    var standMat = matStd(THREE, 0x64748b, 0.35, 0.55);

    var mBase = rbox(THREE, 0.36, 0.03, 0.28, 0.035, standMat);
    mBase.position.set(0, 0.015, 0); // bottom = 0.015 - 0.015 = 0 -> deskTopY + 0.01 exactly
    monitorGroup.add(mBase);

    var mNeck = rbox(THREE, 0.08, 0.22, 0.05, 0.015, standMat);
    mNeck.position.set(0, 0.13, -0.01);
    monitorGroup.add(mNeck);

    var mBezel = rbox(THREE, 0.80, 0.56, 0.06, 0.03, bezelMat);
    mBezel.position.set(0, 0.48, 0); // x in [-0.40, +0.40] local, coaxial with neck & base
    monitorGroup.add(mBezel);

    var screenTex = makeCanvasTexture(THREE, null);
    // Replace placeholder canvas with real 512x320 screen canvas
    var scrCan = makeCanvas(512, 320);
    screenTex.dispose();
    screenTex = makeCanvasTexture(THREE, scrCan.canvas);
    drawScreenCanvas(scrCan.ctx, 512, 320, getBrandSpec(brand).label, '#' + ('000000' + getBrandSpec(brand).hair.toString(16)).slice(-6));

    var screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissive: 0xffffff,
      emissiveMap: screenTex,
      emissiveIntensity: 0.62,
      roughness: 0.22,
      metalness: 0.05
    });
    var screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.50), screenMat);
    screenMesh.position.set(0, 0.48, 0.031); // +Z side of bezel (front face)
    screenMesh.castShadow = false;
    monitorGroup.add(screenMesh);

    // Subtle brand LED indicator centered on bottom bezel
    var led = sphere(THREE, 0.01, matStd(THREE, 0x38bdf8, 0.2, 0, { emissive: 0x38bdf8, emissiveIntensity: 1 }), 8, 8);
    led.position.set(0, 0.22, 0.031);
    led.castShadow = false;
    monitorGroup.add(led);
    group.add(monitorGroup);

    // ---- Keyboard directly below chibi's hands (chibi root at (0.48, 0, -0.36)) ----
    var kbBase = rbox(THREE, 0.88, 0.022, 0.28, 0.025, matStd(THREE, 0xe2e8f0, 0.4));
    kbBase.position.set(0.48, deskTopY + 0.019, 0.25); // bottom = 0.82 + 0.008 (on desk mat)
    group.add(kbBase);
    var keyDark = matStd(THREE, 0x334155, 0.45);
    var keyAccent = matStd(THREE, getBrandSpec(brand).hair, 0.4);
    for (var kr = 0; kr < 3; kr++) {
      for (var kc = 0; kc < 11; kc++) {
        var isSpace = kr === 0 && kc >= 3 && kc <= 7;
        if (isSpace && kc !== 5) continue;
        var kw = isSpace ? 0.24 : 0.06;
        var key = rbox(THREE, kw, 0.014, 0.064, 0.008, (kc === 0 || (kr === 0 && kc === 10)) ? keyAccent : keyDark);
        var kx = 0.48 - 0.375 + kc * 0.075 + (isSpace ? -0.15 : 0);
        key.position.set(kx, deskTopY + 0.037, 0.165 + kr * 0.085);
        key.castShadow = false;
        group.add(key);
      }
    }
    // Keyboard top keys at y = deskTopY + 0.044 = 0.864; hands rest bottom ~0.89 above them.

    var mouse = sphere(THREE, 0.065, matStd(THREE, 0xf8fafc, 0.3), 18, 14);
    mouse.position.set(1.02, deskTopY + 0.03, 0.30);
    mouse.scale.set(0.85, 0.5, 1.3);
    group.add(mouse);

    // Small mug on front-left corner (away from face & monitor)
    var mugMat = matPhys(THREE, 0xfef3c7, 0.25, 0.6);
    var mug = cyl(THREE, 0.075, 0.065, 0.15, mugMat, 20);
    mug.position.set(-0.96, deskTopY + 0.075, 0.94);
    group.add(mug);
    var mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.012, 8, 16), mugMat);
    mugHandle.position.set(-0.89, deskTopY + 0.075, 0.94);
    mugHandle.castShadow = true;
    group.add(mugHandle);

    // ---- Chibi worker seated behind keyboard facing +Z (camera side) ----
    var chibi = buildChibi(THREE, brand);
    chibi.root.position.set(0.48, 0, -0.36);
    chibi.root.rotation.set(0, 0, 0);
    group.add(chibi.root);

    // ---- Standing 3D desk nameplate at desk right-front corner (low, never blocks face) ----
    var plateCan = makeCanvas(384, 128);
    var pctx = plateCan.ctx;
    if (pctx) {
      pctx.fillStyle = '#1e293b';
      pctx.fillRect(0, 0, 384, 128);
      pctx.fillStyle = '#' + ('000000' + getBrandSpec(brand).hair.toString(16)).slice(-6);
      pctx.fillRect(0, 0, 384, 14);
      pctx.strokeStyle = '#64748b';
      pctx.lineWidth = 4;
      pctx.strokeRect(4, 4, 376, 120);
      pctx.fillStyle = '#f8fafc';
      pctx.font = 'bold 44px "PingFang SC", "Microsoft YaHei", sans-serif';
      pctx.textAlign = 'center';
      pctx.textBaseline = 'middle';
      pctx.fillText(name.slice(0, 10), 192, 70, 340);
    }
    var plateTex = makeCanvasTexture(THREE, plateCan.canvas);
    var plateGroup = new THREE.Group();
    plateGroup.position.set(0.95, deskTopY, 1.02);
    var plateBody = rbox(THREE, 0.44, 0.17, 0.035, 0.015, bezelMat);
    plateBody.position.set(0, 0.11, 0);
    plateBody.rotation.x = -0.18;
    plateGroup.add(plateBody);
    var plateFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.145),
      new THREE.MeshBasicMaterial({ map: plateTex })
    );
    plateFace.position.set(0, 0.111, 0.019);
    plateFace.rotation.x = -0.18;
    plateGroup.add(plateFace);
    var plateFoot = rbox(THREE, 0.46, 0.02, 0.12, 0.015, standMat);
    plateFoot.position.set(0, 0.01, 0);
    plateGroup.add(plateFoot);
    group.add(plateGroup);

    // ---- Floating rounded Sprite nameplate high above head (y = 2.45 >= 2.25, never blocks head) ----
    var badgeCan = makeCanvas(512, 156);
    var badgeTex = makeCanvasTexture(THREE, badgeCan.canvas);
    var badgeSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: badgeTex,
      transparent: true,
      depthTest: true,
      depthWrite: false
    }));
    badgeSprite.scale.set(1.7, 0.52, 1);
    badgeSprite.position.set(0, 2.18, -0.2);

    var brandAccentCss = '#' + ('000000' + getBrandSpec(brand).hair.toString(16)).slice(-6);

    function drawBadge(nm, tg, statusText, active) {
      var ctx = badgeCan.ctx;
      var st = statusText === undefined || statusText === null || statusText === ''
        ? (active ? '工作中…' : '空闲待命')
        : String(statusText);
      if (ctx) {
        var w = badgeCan.canvas.width;
        var h = badgeCan.canvas.height;
        ctx.clearRect(0, 0, w, h);
        // Light frosted card instead of heavy black block (clean & doesn't cover rear desks)
        drawRoundRectPath(ctx, 14, 12, w - 28, h - 26, 34);
        ctx.fillStyle = active ? 'rgba(239, 246, 255, 0.95)' : 'rgba(255, 255, 255, 0.90)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = active ? brandAccentCss : 'rgba(148, 163, 184, 0.55)';
        ctx.stroke();

        // Status dot
        ctx.beginPath();
        ctx.arc(48, 56, 11, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#10b981' : '#94a3b8';
        ctx.fill();

        // Name
        ctx.fillStyle = active ? '#1e3a8a' : '#1e293b';
        ctx.font = 'bold 38px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(nm || name), 74, 54, tg ? 240 : 380);

        // Tag chip
        if (tg) {
          ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", sans-serif';
          var tw = Math.min(140, Math.max(60, String(tg).length * 24 + 24));
          drawRoundRectPath(ctx, w - tw - 32, 33, tw, 38, 12);
          ctx.fillStyle = brandAccentCss;
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.textAlign = 'center';
          ctx.fillText(String(tg), w - tw / 2 - 32, 53, tw - 14);
          ctx.textAlign = 'left';
        }

        // Divider line
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(36, 86, w - 72, 2);

        // Status text
        ctx.fillStyle = active ? '#047857' : '#64748b';
        ctx.font = 'bold 28px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText(st, 44, 117, w - 88);
      }
      badgeTex.needsUpdate = true;
    }

    drawBadge(name, tag, '空闲待命', false);
    group.add(badgeSprite);

    // Compute local boundsInfo (group is at origin with identity rotation during measurement).
    group.updateMatrixWorld(true);
    function boxInfo(obj) {
      var b = new THREE.Box3().setFromObject(obj);
      return {
        center: [ (b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2 ],
        half: [ (b.max.x - b.min.x) / 2, (b.max.y - b.min.y) / 2, (b.max.z - b.min.z) / 2 ]
      };
    }
    var boundsInfo = {
      head: boxInfo(chibi.head),
      monitor: boxInfo(monitorGroup),
      deskTop: boxInfo(deskTop)
    };

    wsRigs.set(group, {
      name: name,
      tag: tag,
      lastStatus: '空闲待命',
      lastActive: false,
      baseChibiY: 0,
      baseHeadY: FACE_CENTER_Y,
      baseHairBackY: FACE_CENTER_Y,
      screenCanvas: scrCan.canvas,
      screenCtx: scrCan.ctx,
      lastScreenMode: ''
    });

    return {
      group: group,
      chibi: chibi,
      screenMat: screenMat,
      screenTex: screenTex,
      badgeSprite: badgeSprite,
      drawBadge: drawBadge,
      monitorGroup: monitorGroup,
      deskTopY: deskTopY,
      boundsInfo: boundsInfo
    };
  }

  // ---------------------------------------------------------------------------
  // 4. animateWorkstation(ws, state, timeSec)
  // ---------------------------------------------------------------------------

  function animateWorkstation(ws, state, timeSec) {
    if (!ws || !ws.chibi) return;
    state = state || {};
    var t = typeof timeSec === 'number' ? timeSec : 0;
    var isWorking = Boolean(state.isWorking);
    var isShell = Boolean(state.isShell);
    var isThink = Boolean(state.isThink);

    var chibi = ws.chibi;
    var rig = wsRigs.get(ws.group) || {
      name: 'Bot', tag: '', lastStatus: null, lastActive: null
    };

    // Typing / idle target angles on shoulder pivot (base built pose = hands above keys).
    // Positive rotation.x swings +Z hand downward; we oscillate gently around 0 with tiny downward bias
    // so hands never dip into keyboard (max drop < 0.024m) or desk.
    var speed = isShell ? 25 : 17;
    var lTarget = 0;
    var rTarget = 0;
    var lZ = 0;
    var rZ = 0;
    if (isWorking && !isThink) {
      var waveL = Math.sin(t * speed);
      var waveR = Math.sin(t * speed + Math.PI); // alternating left / right
      lTarget = waveL * 0.028 - 0.008;
      rTarget = waveR * 0.028 - 0.008;
      lZ = -0.025 + Math.sin(t * speed * 0.5) * 0.012;
      rZ = 0.025 - Math.sin(t * speed * 0.5) * 0.012;
    } else if (isThink) {
      // Hands resting calmly while thinking (slightly tucked together)
      lTarget = -0.03;
      rTarget = -0.03;
      lZ = -0.04;
      rZ = 0.04;
    }

    var armAlpha = isWorking ? 0.32 : 0.10; // idle smoothly resets to rest on desk/keyboard
    chibi.armL.rotation.x += (lTarget - chibi.armL.rotation.x) * armAlpha;
    chibi.armR.rotation.x += (rTarget - chibi.armR.rotation.x) * armAlpha;
    chibi.armL.rotation.z += (lZ - chibi.armL.rotation.z) * armAlpha;
    chibi.armR.rotation.z += (rZ - chibi.armR.rotation.z) * armAlpha;

    // Breathing (gentle torso & head bob; feet stay planted on floor)
    var breath = Math.sin(t * 2.4);
    chibi.head.position.y = FACE_CENTER_Y + breath * 0.008;
    chibi.hairBack.position.y = chibi.head.position.y;
    var cRig = chibiRigs.get(chibi.root);
    if (cRig && cRig.torso) {
      cRig.torso.scale.y = 1.0 + breath * 0.012;
    }

    // Head pose: think -> curious sway; work -> focus nod; idle -> gentle relaxed sway
    var hX = 0;
    var hY = 0;
    var hZ = 0;
    if (isThink) {
      hX = -0.10 + Math.sin(t * 2.2) * 0.05; // chin slightly up in thought
      hY = Math.sin(t * 1.6) * 0.22;
      hZ = Math.sin(t * 1.9) * 0.13;
    } else if (isWorking) {
      hX = 0.07 + Math.sin(t * 6.5) * 0.025; // small focused nod toward keyboard
      hY = Math.sin(t * 1.3) * 0.05;
      hZ = Math.sin(t * 3.2) * 0.025;
    } else {
      hX = Math.sin(t * 1.2) * 0.02;
      hY = Math.sin(t * 0.7) * 0.06;
      hZ = Math.sin(t * 0.9) * 0.02;
    }
    chibi.head.rotation.x += (hX - chibi.head.rotation.x) * 0.16;
    chibi.head.rotation.y += (hY - chibi.head.rotation.y) * 0.16;
    chibi.head.rotation.z += (hZ - chibi.head.rotation.z) * 0.16;

    // Hair back follows head gently (lagged sway feels natural)
    chibi.hairBack.rotation.x = chibi.head.rotation.x * 0.7;
    chibi.hairBack.rotation.z = chibi.head.rotation.z * 0.85;
    chibi.hairBack.rotation.y = chibi.head.rotation.y * 0.6;

    // Badge: only redraw Canvas when statusText or active state actually changes!
    var statusText = state.statusText !== undefined && state.statusText !== null && state.statusText !== ''
      ? String(state.statusText)
      : (isThink ? '思考中…' : (isShell ? '执行命令…' : (isWorking ? '编码中…' : '空闲待命')));
    var active = Boolean(isWorking);
    if (typeof ws.drawBadge === 'function' && (rig.lastStatus !== statusText || rig.lastActive !== active)) {
      ws.drawBadge(rig.name || (ws.chibi.meta && ws.chibi.meta.label) || 'Bot', rig.tag || '', statusText, active);
      rig.lastStatus = statusText;
      rig.lastActive = active;
      if (!wsRigs.get(ws.group)) wsRigs.set(ws.group, rig);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. buildRoomDecor(THREE, scene, roomTitle, layoutMeta)
  // ---------------------------------------------------------------------------

  function makeWoodFloorTexture(THREE) {
    var c = makeCanvas(1024, 1024);
    var ctx = c.ctx;
    if (ctx) {
      ctx.fillStyle = '#c8945e';
      ctx.fillRect(0, 0, 1024, 1024);
      // Deterministic pseudo-random for repeatable warm wood planks
      var seed = 1337;
      function rnd() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      var rows = 12;
      var plankH = 1024 / rows;
      for (var r = 0; r < rows; r++) {
        var y0 = r * plankH;
        var offset = Math.floor(rnd() * 360);
        var x = -offset;
        while (x < 1024) {
          var pw = 260 + Math.floor(rnd() * 180);
          var tone = Math.floor(rnd() * 34) - 17;
          var rr = Math.max(120, Math.min(235, 198 + tone));
          var gg = Math.max(90, Math.min(200, 146 + tone * 0.85));
          var bb = Math.max(50, Math.min(150, 94 + tone * 0.7));
          ctx.fillStyle = 'rgb(' + rr + ',' + Math.round(gg) + ',' + Math.round(bb) + ')';
          ctx.fillRect(x + 2, y0 + 2, pw - 4, plankH - 4);

          // Fine wood grain streaks
          for (var g = 0; g < 14; g++) {
            var gy = y0 + 4 + rnd() * (plankH - 8);
            ctx.strokeStyle = rnd() > 0.5 ? 'rgba(120, 72, 32, 0.14)' : 'rgba(255, 228, 185, 0.14)';
            ctx.lineWidth = 1 + rnd() * 1.6;
            ctx.beginPath();
            ctx.moveTo(x + 4, gy);
            ctx.bezierCurveTo(x + pw * 0.33, gy + (rnd() - 0.5) * 7, x + pw * 0.66, gy + (rnd() - 0.5) * 7, x + pw - 4, gy);
            ctx.stroke();
          }
          // Knot occasionally
          if (rnd() > 0.72) {
            var kx = x + 40 + rnd() * (pw - 80);
            var ky = y0 + plankH * (0.3 + rnd() * 0.4);
            ctx.strokeStyle = 'rgba(110, 64, 26, 0.25)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.ellipse(kx, ky, 12, 4, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
          // Plank seam line
          ctx.fillStyle = 'rgba(92, 55, 25, 0.42)';
          ctx.fillRect(x, y0, 2, plankH);
          x += pw;
        }
        ctx.fillStyle = 'rgba(92, 55, 25, 0.48)';
        ctx.fillRect(0, y0, 1024, 2);
      }
    }
    var tex = makeCanvasTexture(THREE, c.canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function makePlant(THREE, scale) {
    var g = new THREE.Group();
    var potMat = matPhys(THREE, 0xd97745, 0.65, 0.1);
    var pot = cyl(THREE, 0.26, 0.19, 0.38, potMat, 20);
    pot.position.y = 0.19;
    g.add(pot);
    var rim = cyl(THREE, 0.28, 0.28, 0.06, potMat, 20);
    rim.position.y = 0.37;
    g.add(rim);
    var soil = cyl(THREE, 0.245, 0.245, 0.02, matStd(THREE, 0x4a3222, 0.95), 16);
    soil.position.y = 0.39;
    g.add(soil);

    var greens = [0x22c55e, 0x16a34a, 0x4ade80, 0x15803d, 0x34d399, 0x22c55e, 0x16a34a];
    for (var i = 0; i < 9; i++) {
      var a = (i / 9) * Math.PI * 2;
      var tilt = 0.35 + (i % 3) * 0.22;
      var leaf = sphere(THREE, 0.17, matStd(THREE, greens[i % greens.length], 0.55), 14, 10);
      leaf.scale.set(0.42, 1.65, 0.16);
      var stemLen = 0.34 + (i % 3) * 0.08;
      leaf.position.set(Math.cos(a) * 0.16, 0.40 + stemLen, Math.sin(a) * 0.16);
      leaf.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
      g.add(leaf);
    }
    g.scale.setScalar(scale || 1);
    return g;
  }

  function buildBookshelf(THREE, width, height, depth) {
    var shelf = new THREE.Group();
    var wood = matPhys(THREE, 0xb98352, 0.52, 0.15);
    var woodIn = matStd(THREE, 0x8c5e34, 0.7);
    // Side panels
    for (var s = -1; s <= 1; s += 2) {
      var side = box(THREE, 0.05, height, depth, wood);
      side.position.set(s * (width / 2 - 0.025), height / 2, 0);
      shelf.add(side);
    }
    var back = box(THREE, width - 0.1, height, 0.03, woodIn);
    back.position.set(0, height / 2, -depth / 2 + 0.02);
    shelf.add(back);

    var levels = 4;
    var step = (height - 0.08) / levels;
    var palette = [0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0xec4899, 0x14b8a6, 0xf97316, 0x6366f1];
    var seed = 42;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

    for (var lv = 0; lv <= levels; lv++) {
      var board = box(THREE, width, 0.04, depth, wood);
      board.position.set(0, 0.04 + lv * step, 0);
      shelf.add(board);
      if (lv < levels) {
        // Fill shelf with colorful books
        var bx = -width / 2 + 0.09;
        while (bx < width / 2 - 0.14) {
          var bw = 0.045 + rnd() * 0.04;
          var bh = step * (0.56 + rnd() * 0.28);
          var bd = depth * (0.66 + rnd() * 0.16);
          var book = box(THREE, bw, bh, bd, matPhys(THREE, palette[Math.floor(rnd() * palette.length)], 0.55, 0.1));
          book.position.set(bx + bw / 2, 0.06 + lv * step + bh / 2, 0.02);
          if (rnd() > 0.88) book.rotation.z = -0.12;
          shelf.add(book);
          // Book spine label stripe
          var label = box(THREE, bw * 0.6, 0.025, 0.005, matStd(THREE, 0xf8fafc, 0.6));
          label.position.set(0, bh * 0.28, bd / 2 + 0.002);
          book.add(label);
          bx += bw + 0.006 + (rnd() > 0.85 ? 0.07 : 0);
        }
      }
    }
    return shelf;
  }

  function buildRoomDecor(THREE, scene, roomTitle, layoutMeta) {
    layoutMeta = layoutMeta || {};
    var g = new THREE.Group();
    g.name = 'room-decor';

    // --- Derive compact floor dimensions from layout metadata (handles multiple common shapes) ---
    var spacingX = Number(layoutMeta.groupSpacingX || layoutMeta.spacingX || 3.3);
    var spacingZ = Number(layoutMeta.rowSpacingZ || layoutMeta.spacingZ || 2.85);
    var roomW = 0;
    var roomD = 0;

    if (Array.isArray(layoutMeta.positions) && layoutMeta.positions.length) {
      var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (var pi = 0; pi < layoutMeta.positions.length; pi++) {
        var p = layoutMeta.positions[pi];
        if (p && typeof p.x === 'number' && typeof p.z === 'number') {
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
          minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
        }
      }
      if (isFinite(minX)) {
        roomW = (maxX - minX) + 4.4;
        roomD = (maxZ - minZ) + 4.2;
      }
    } else if (Array.isArray(layoutMeta.rowCounts) && layoutMeta.rowCounts.length) {
      var maxCnt = 1;
      for (var rc = 0; rc < layoutMeta.rowCounts.length; rc++) maxCnt = Math.max(maxCnt, Number(layoutMeta.rowCounts[rc]) || 1);
      roomW = (maxCnt - 1) * spacingX + 5.2;
      roomD = (layoutMeta.rowCounts.length - 1) * spacingZ + 5.2;
    } else if (layoutMeta.totalWidth || layoutMeta.width) {
      roomW = Number(layoutMeta.totalWidth || layoutMeta.width);
      roomD = Number(layoutMeta.totalDepth || layoutMeta.depth || 11.0);
    } else if (layoutMeta.cols) {
      var rowsN = Number(layoutMeta.rows || 3);
      roomW = (Number(layoutMeta.cols) - 1) * spacingX + 5.2;
      roomD = (rowsN - 1) * spacingZ + 5.2;
    }

    // Fallback: 3-row compact office footprint (~7 workstations wide -> W=14.6, D=10.9)
    if (!(roomW > 4)) roomW = 2 * spacingX + 5.2 + spacingX * 0.45; // ~14.1
    if (!(roomD > 4)) roomD = 2 * spacingZ + 5.0; // ~10.7
    // Keep close to 3-row proportion, avoid sprawling empty floor
    roomW = Math.round(Math.min(26, Math.max(9, roomW)) * 10) / 10;
    roomD = Math.round(Math.min(20, Math.max(8, roomD)) * 10) / 10;

    var wallH = 2.4;
    var wallT = 0.16;

    // --- Wood plank floor (1024x1024 CanvasTexture), top surface at y = 0 ---
    var woodTex = makeWoodFloorTexture(THREE);
    woodTex.repeat.set(roomW / 8.5, roomD / 8.5);
    var floorMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.68, metalness: 0.02 });
    var floor = new THREE.Mesh(new THREE.BoxGeometry(roomW, 0.2, roomD), floorMat);
    floor.position.set(0, -0.1, 0);
    floor.receiveShadow = true;
    floor.castShadow = false;
    g.add(floor);

    // Diorama base trim slab (slightly larger dark plinth for toy-like cut edges)
    var plinth = rbox(THREE, roomW + 0.22, 0.14, roomD + 0.22, 0.08, matStd(THREE, 0x334155, 0.6));
    plinth.position.set(0, -0.16, 0);
    plinth.receiveShadow = true;
    g.add(plinth);

    // --- Rounded carpet in center ---
    var carpetBorder = rbox(THREE, roomW * 0.80, 0.018, roomD * 0.80, 0.28, matStd(THREE, 0x64748b, 0.95));
    carpetBorder.position.set(0, 0.009, 0.4);
    carpetBorder.castShadow = false;
    g.add(carpetBorder);
    var carpet = rbox(THREE, roomW * 0.78, 0.024, roomD * 0.78, 0.26, matStd(THREE, 0x94a3b8, 0.98));
    carpet.position.set(0, 0.012, 0.4);
    carpet.castShadow = false;
    carpet.receiveShadow = true;
    g.add(carpet);

    // --- Back wall (-Z) and left wall (-X), height 2.4, do not block +Z camera view ---
    var wallMat = matStd(THREE, 0xf4efe6, 0.88);
    var trimMat = matStd(THREE, 0xd6c7b2, 0.7);
    var backWallZ = -roomD / 2 + wallT / 2;
    var leftWallX = -roomW / 2 + wallT / 2;

    var backWall = rbox(THREE, roomW, wallH, wallT, 0.03, wallMat);
    backWall.position.set(0, wallH / 2, backWallZ);
    backWall.castShadow = false;
    g.add(backWall);

    var leftWall = rbox(THREE, wallT, wallH, roomD - wallT, 0.03, wallMat);
    leftWall.position.set(leftWallX, wallH / 2, wallT / 2);
    leftWall.castShadow = false;
    g.add(leftWall);

    // Baseboards & top cornice strips
    var baseB = box(THREE, roomW - 0.05, 0.12, 0.03, trimMat);
    baseB.position.set(0, 0.06, backWallZ + wallT / 2 + 0.015);
    g.add(baseB);
    var baseL = box(THREE, 0.03, 0.12, roomD - wallT - 0.05, trimMat);
    baseL.position.set(leftWallX + wallT / 2 + 0.015, 0.06, wallT / 2);
    g.add(baseL);

    // --- Whiteboard on back wall with Canvas roomTitle ---
    var wbW = Math.min(4.8, roomW * 0.40);
    var wbH = 1.28;
    var wbX = 0;
    var wbY = 1.46;
    var wbZ = backWallZ + wallT / 2 + 0.04;
    var wbFrame = rbox(THREE, wbW + 0.14, wbH + 0.14, 0.06, 0.03, matStd(THREE, 0x94a3b8, 0.35, 0.6));
    wbFrame.position.set(wbX, wbY, wbZ);
    g.add(wbFrame);

    var wbCan = makeCanvas(1024, 320);
    var wbTex = makeCanvasTexture(THREE, wbCan.canvas);
    function drawWhiteboardText(title) {
      var ctx = wbCan.ctx;
      if (ctx) {
        var w = wbCan.canvas.width;
        var h = wbCan.canvas.height;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        // Soft grid lines
        ctx.strokeStyle = '#f1f5f9';
        ctx.lineWidth = 2;
        for (var gx = 0; gx < w; gx += 48) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke(); }
        for (var gy = 0; gy < h; gy += 48) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke(); }
        // Header accent bar
        ctx.fillStyle = '#3b82f6';
        drawRoundRectPath(ctx, 40, 32, 150, 34, 12);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('BOT CREW', 115, 50);

        // Room title (auto-fit font size)
        var titleStr = String(title || 'AI 协作办公室');
        var fontSize = 72;
        ctx.font = 'bold ' + fontSize + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
        while (ctx.measureText && ctx.measureText(titleStr).width > w - 120 && fontSize > 32) {
          fontSize -= 4;
          ctx.font = 'bold ' + fontSize + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
        }
        ctx.fillStyle = '#1e293b';
        ctx.textAlign = 'center';
        ctx.fillText(titleStr, w / 2, h / 2 + 10, w - 100);

        // Decorative marker underline + little chart doodles
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(w / 2 - 220, h / 2 + 68);
        ctx.quadraticCurveTo(w / 2, h / 2 + 52, w / 2 + 220, h / 2 + 68);
        ctx.stroke();
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(w - 150, h - 88, 22, 56);
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(w - 116, h - 116, 22, 84);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(w - 82, h - 72, 22, 40);
      }
      wbTex.needsUpdate = true;
    }
    drawWhiteboardText(roomTitle);

    var wbFace = new THREE.Mesh(new THREE.PlaneGeometry(wbW, wbH), new THREE.MeshStandardMaterial({ map: wbTex, roughness: 0.25 }));
    wbFace.position.set(wbX, wbY, wbZ + 0.033);
    wbFace.receiveShadow = true;
    g.add(wbFace);

    var tray = rbox(THREE, wbW * 0.55, 0.035, 0.11, 0.015, matStd(THREE, 0xcbd5e1, 0.4, 0.4));
    tray.position.set(wbX, wbY - wbH / 2 - 0.085, wbZ + 0.04);
    g.add(tray);
    var markerColors = [0xef4444, 0x2563eb, 0x16a34a];
    for (var mi = 0; mi < 3; mi++) {
      var marker = cyl(THREE, 0.016, 0.016, 0.14, matStd(THREE, markerColors[mi], 0.4), 10);
      marker.rotation.z = Math.PI / 2;
      marker.position.set(wbX - 0.4 + mi * 0.2, wbY - wbH / 2 - 0.055, wbZ + 0.05);
      g.add(marker);
    }

    function updateWhiteboard(newTitle) {
      drawWhiteboardText(newTitle);
    }

    // --- Corkboard with colorful sticky notes (back wall left of whiteboard) ---
    var corkX = -wbW / 2 - 1.55;
    if (corkX - 1.2 < -roomW / 2 + 0.4) corkX = wbW / 2 + 1.55;
    var corkY = 1.48;
    var corkZ = backWallZ + wallT / 2 + 0.035;
    var corkFrame = rbox(THREE, 2.35, 1.36, 0.05, 0.03, matPhys(THREE, 0x92400e, 0.6));
    corkFrame.position.set(corkX, corkY, corkZ);
    g.add(corkFrame);
    var corkBoard = rbox(THREE, 2.22, 1.23, 0.055, 0.02, matStd(THREE, 0xd29a66, 0.95));
    corkBoard.position.set(corkX, corkY, corkZ + 0.005);
    g.add(corkBoard);

    var noteColors = [0xfef08a, 0xfbcfe8, 0xbbf7d0, 0xbfdbfe, 0xfed7aa, 0xe9d5ff, 0xfef08a, 0xbbf7d0, 0xbfdbfe];
    for (var ni = 0; ni < 9; ni++) {
      var col = ni % 3;
      var row = Math.floor(ni / 3);
      var note = box(THREE, 0.50, 0.50, 0.008, matStd(THREE, noteColors[ni], 0.85));
      note.position.set(corkX - 0.68 + col * 0.68, corkY + 0.36 - row * 0.36, corkZ + 0.038);
      note.rotation.z = ((ni * 37) % 13 - 6) * 0.025;
      g.add(note);
      var pin = sphere(THREE, 0.022, matPhys(THREE, markerColors[ni % 3], 0.25, 0.5), 10, 8);
      pin.position.set(note.position.x, note.position.y + 0.2, corkZ + 0.048);
      g.add(pin);
    }

    // --- Wall clock on back wall right of whiteboard (`clockHand` rotatable pivot) ---
    var ckX = wbW / 2 + 1.45;
    if (ckX + 0.7 > roomW / 2 - 0.3) ckX = -wbW / 2 - 1.45;
    var ckY = 1.66;
    var ckZ = backWallZ + wallT / 2 + 0.04;
    var ckBody = cyl(THREE, 0.44, 0.44, 0.05, matStd(THREE, 0xffffff, 0.35), 36);
    ckBody.rotation.x = Math.PI / 2;
    ckBody.position.set(ckX, ckY, ckZ);
    g.add(ckBody);
    var ckRim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.035, 12, 36), matStd(THREE, 0x334155, 0.4));
    ckRim.position.set(ckX, ckY, ckZ + 0.025);
    ckRim.castShadow = true;
    g.add(ckRim);
    for (var hi = 0; hi < 12; hi++) {
      var ha = (hi / 12) * Math.PI * 2;
      var tick = box(THREE, 0.018, hi % 3 === 0 ? 0.065 : 0.04, 0.01, matStd(THREE, 0x334155, 0.5));
      tick.position.set(ckX + Math.sin(ha) * 0.37, ckY + Math.cos(ha) * 0.37, ckZ + 0.03);
      tick.rotation.z = -ha;
      tick.castShadow = false;
      g.add(tick);
    }
    var hourHand = box(THREE, 0.035, 0.23, 0.012, matStd(THREE, 0x1e293b, 0.4));
    hourHand.geometry.translate(0, 0.095, 0);
    hourHand.position.set(ckX, ckY, ckZ + 0.035);
    hourHand.rotation.z = -1.1;
    g.add(hourHand);

    var clockHand = new THREE.Group();
    clockHand.position.set(ckX, ckY, ckZ + 0.045);
    var minMesh = box(THREE, 0.026, 0.33, 0.012, matStd(THREE, 0xef4444, 0.4));
    minMesh.geometry.translate(0, 0.135, 0);
    minMesh.castShadow = false;
    clockHand.add(minMesh);
    var hub = sphere(THREE, 0.03, matStd(THREE, 0x1e293b, 0.4), 12, 10);
    hub.castShadow = false;
    clockHand.add(hub);
    g.add(clockHand);

    // --- Bookshelves: one on left wall (facing +X into room), one on back wall far right ---
    var shelfLeft = buildBookshelf(THREE, 2.2, 2.05, 0.44);
    shelfLeft.rotation.y = Math.PI / 2; // front faces +X
    shelfLeft.position.set(leftWallX + wallT / 2 + 0.24, 0, -roomD * 0.18);
    g.add(shelfLeft);

    var shelfBack = buildBookshelf(THREE, 2.0, 2.05, 0.44);
    shelfBack.position.set(roomW / 2 - 1.45, 0, backWallZ + wallT / 2 + 0.24);
    g.add(shelfBack);

    // --- Potted green plants in corners & wall gaps (compact, no blocking workstations) ---
    var plantPositions = [
      [-roomW / 2 + 0.75, -roomD / 2 + 0.85, 1.25],
      [roomW / 2 - 0.75, -roomD / 2 + 0.85, 1.15],
      [-roomW / 2 + 0.78, roomD / 2 - 1.05, 1.05],
      [ckX - 1.05, backWallZ + wallT / 2 + 0.38, 0.82]
    ];
    for (var pi2 = 0; pi2 < plantPositions.length; pi2++) {
      var pp = plantPositions[pi2];
      var pl = makePlant(THREE, pp[2]);
      pl.position.set(pp[0], 0, pp[1]);
      g.add(pl);
    }

    if (scene && scene.add) scene.add(g);

    return {
      updateWhiteboard: updateWhiteboard,
      clockHand: clockHand
    };
  }

  var api = {
    buildChibi: buildChibi,
    buildWorkstation: buildWorkstation,
    buildRoomDecor: buildRoomDecor,
    animateWorkstation: animateWorkstation
  };

  if (typeof window !== 'undefined') {
    window.OfficeModels3D = api;
  } else if (typeof globalThis !== 'undefined') {
    globalThis.OfficeModels3D = api;
  }
})();
