/**
 * office-furniture3d.js — High-detail trendy furniture & enclosed room builder for Bot Crew 3D Office.
 * Non-plant young studio aesthetic: walnut/oak wood, anodized metal, matte acrylic, neon accents, glossy collectibles.
 * CSP-safe IIFE (no eval / new Function). Exposes window.OfficeFurniture3D.
 */
(function () {
  'use strict';

  // Calibrated seat height for the 1.6m VRM avatar: hip joint sits at seatY + 0.02, lowest buttocks vertex at seatY + 0.01 (never clips into cushion)
  var SEAT_TOP_Y = 0.47;

  function matPBR(THREE, color, roughness, metalness, extra) {
    var opts = Object.assign({
      color: color,
      roughness: roughness === undefined ? 0.5 : roughness,
      metalness: metalness === undefined ? 0.05 : metalness,
    }, extra || {});
    return new THREE.MeshStandardMaterial(opts);
  }
  function matWood(THREE, baseHex, grainHex) {
    // Procedural wood grain canvas texture -> realistic high-end oak/walnut grain
    if (typeof document === 'undefined') return matPBR(THREE, baseHex, 0.48, 0.02);
    var can = document.createElement('canvas');
    can.width = 512; can.height = 512;
    var ctx = can.getContext('2d');
    ctx.fillStyle = '#' + baseHex.toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#' + grainHex.toString(16).padStart(6, '0');
    for (var i = 0; i < 90; i++) {
      ctx.lineWidth = 0.6 + (i % 3) * 0.6;
      ctx.globalAlpha = 0.14 + (i % 5) * 0.03;
      ctx.beginPath();
      var y0 = i * 5.8 + Math.sin(i * 1.7) * 3;
      ctx.moveTo(0, y0);
      for (var x = 0; x <= 512; x += 32) ctx.lineTo(x, y0 + Math.sin(x * 0.015 + i) * 2.5);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    var tex = new THREE.CanvasTexture(can);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.46, metalness: 0.03 });
  }

  function rbox(THREE, w, h, d, radius, mat) {
    // Rounded box via extruded rounded rect for smooth furniture edges (premium furniture silhouette)
    var r = Math.min(radius || 0.02, w * 0.45, h * 0.45);
    var sh = new THREE.Shape();
    var hw = w / 2 - r, hh = h / 2 - r;
    sh.moveTo(-hw, -h / 2);
    sh.lineTo(hw, -h / 2); sh.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
    sh.lineTo(w / 2, hh); sh.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
    sh.lineTo(-hw, h / 2); sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh);
    sh.lineTo(-w / 2, -hh); sh.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);
    var geo = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.004, d - r * 0.5), bevelEnabled: true, bevelThickness: r * 0.35, bevelSize: r * 0.25, bevelSegments: 3, curveSegments: 8 });
    geo.translate(0, 0, -d / 2);
    geo.computeVertexNormals();
    var m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function box(THREE, w, h, d, mat) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.castShadow = true; m.receiveShadow = true; return m;
  }
  function cyl(THREE, rt, rb, h, mat, seg) {
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 28), mat);
    m.castShadow = true; m.receiveShadow = true; return m;
  }
  function sph(THREE, r, mat) {
    var m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 20), mat);
    m.castShadow = true; m.receiveShadow = true; return m;
  }
  function torus(THREE, r, t, mat, arc) {
    var m = new THREE.Mesh(new THREE.TorusGeometry(r, t, 14, 40, arc || Math.PI * 2), mat);
    m.castShadow = true; return m;
  }

  // ---------- Individual high-detail furniture builders ----------

  function buildErgonomicDeskChair(THREE, accentHex, tag) {
    var g = new THREE.Group();
    var wood = matWood(THREE, 0xe6c896, 0xa67c4b);
    var darkWood = matPBR(THREE, 0x4a3525, 0.5, 0.05);
    var metal = matPBR(THREE, 0xcbd5e1, 0.25, 0.85);
    var darkMetal = matPBR(THREE, 0x1e293b, 0.38, 0.7);
    var cushion = matPBR(THREE, 0x2d3748, 0.72, 0.02);
    var accent = matPBR(THREE, accentHex || 0x3b82f6, 0.35, 0.2);

    // Desk top: ergonomic 0.70m height (23cm above 0.47m chair seat), spanning z in [-0.05, 0.68]
    var deskY = 0.70;
    var top = rbox(THREE, 1.48, 0.045, 0.76, 0.03, wood);
    top.position.set(0, deskY - 0.0225, 0.32);
    g.add(top);
    // Slim A-frame metal legs (open underneath so character legs and shoes are clearly visible!)
    for (var sx = -1; sx <= 1; sx += 2) {
      for (var fz = -1; fz <= 1; fz += 2) {
        var leg = box(THREE, 0.045, deskY - 0.05, 0.045, darkMetal);
        leg.position.set(sx * 0.68, (deskY - 0.05) / 2, 0.32 + fz * 0.28);
        g.add(leg);
      }
      // Horizontal floor crossbar at bottom (thin, clean)
      var footBar = box(THREE, 0.035, 0.03, 0.60, darkMetal);
      footBar.position.set(sx * 0.68, 0.05, 0.32); g.add(footBar);
    }
    // Slim cable management bar tucked at back underside of desk (out of leg/shoe sightline)
    var tray = box(THREE, 1.2, 0.03, 0.06, darkMetal); tray.position.set(0, deskY - 0.06, 0.62); g.add(tray);

    // Chair behind desk: seat top EXACTLY SEAT_TOP_Y (0.52), center at (0, SEAT_TOP_Y, -0.26)
    var seat = rbox(THREE, 0.54, 0.07, 0.52, 0.03, cushion);
    seat.position.set(0, SEAT_TOP_Y - 0.035, -0.26); g.add(seat);
    // Seat piping trim (accent stripe)
    var pipe = rbox(THREE, 0.548, 0.012, 0.528, 0.02, accent);
    pipe.position.set(0, SEAT_TOP_Y - 0.058, -0.26); g.add(pipe);
    // Ergonomic curved backrest (behind hips at z ~ -0.52, never poking through avatar back at -0.22)
    var back = rbox(THREE, 0.50, 0.50, 0.055, 0.035, cushion);
    back.position.set(0, SEAT_TOP_Y + 0.27, -0.52); back.rotation.x = 0.08; g.add(back);
    var backTrim = rbox(THREE, 0.43, 0.035, 0.06, 0.012, accent);
    backTrim.position.set(0, SEAT_TOP_Y + 0.50, -0.52); g.add(backTrim);
    // Armrests outside avatar thighs (|x| = 0.30, avatar hips half width ~0.17)
    for (var ax = -1; ax <= 1; ax += 2) {
      var arPost = box(THREE, 0.025, 0.18, 0.04, darkMetal); arPost.position.set(ax * 0.30, SEAT_TOP_Y + 0.08, -0.30); g.add(arPost);
      var arTop = rbox(THREE, 0.055, 0.025, 0.24, 0.012, darkMetal); arTop.position.set(ax * 0.30, SEAT_TOP_Y + 0.18, -0.26); g.add(arTop);
    }
    // Gas lift & 5-star caster base touching floor y=0
    var post = cyl(THREE, 0.032, 0.032, SEAT_TOP_Y - 0.09, metal); post.position.set(0, (SEAT_TOP_Y - 0.06) / 2, -0.26); g.add(post);
    for (var i = 0; i < 5; i++) {
      var a = (i / 5) * Math.PI * 2;
      var arm = box(THREE, 0.30, 0.028, 0.035, darkMetal);
      arm.position.set(Math.cos(a) * 0.15, 0.055, -0.26 + Math.sin(a) * 0.15); arm.rotation.y = -a; g.add(arm);
      var wheel = cyl(THREE, 0.028, 0.028, 0.026, darkMetal, 16);
      wheel.rotation.z = Math.PI / 2; wheel.position.set(Math.cos(a) * 0.29, 0.028, -0.26 + Math.sin(a) * 0.29); g.add(wheel);
    }

    // Dual curved/gaming monitor on right/left side at angle so character face & hands stay visible
    var monG = new THREE.Group();
    var bez = rbox(THREE, 0.64, 0.39, 0.03, 0.012, darkMetal); bez.position.y = 0.22; monG.add(bez);
    // Glowing code screen facing character (-Z)
    var scrCan = document.createElement('canvas'); scrCan.width = 512; scrCan.height = 300;
    var sctx = scrCan.getContext('2d');
    sctx.fillStyle = '#0b1222'; sctx.fillRect(0, 0, 512, 300);
    sctx.fillStyle = accentHex ? '#' + accentHex.toString(16).padStart(6, '0') : '#3b82f6';
    sctx.fillRect(0, 0, 512, 28);
    var pal = ['#60a5fa', '#34d399', '#f472b6', '#fbbf24', '#a78bfa'];
    for (var ln = 0; ln < 11; ln++) {
      sctx.fillStyle = pal[ln % pal.length];
      sctx.fillRect(32 + (ln % 4) * 18, 48 + ln * 21, 120 + ((ln * 47) % 240), 10);
    }
    var scrTex = new THREE.CanvasTexture(scrCan); if (THREE.SRGBColorSpace) scrTex.colorSpace = THREE.SRGBColorSpace;
    var scr = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.35), new THREE.MeshBasicMaterial({ map: scrTex }));
    scr.position.set(0, 0.22, -0.017); scr.rotation.y = Math.PI; monG.add(scr);
    // Brand logo on monitor back
    var logo = new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), new THREE.MeshBasicMaterial({ color: accentHex || 0x3b82f6 }));
    logo.position.set(0, 0.22, 0.018); monG.add(logo);
    var neck = rbox(THREE, 0.05, 0.10, 0.03, 0.01, metal); neck.position.y = 0.04; monG.add(neck);
    var foot = rbox(THREE, 0.24, 0.016, 0.18, 0.01, darkMetal); foot.position.y = 0.008; monG.add(foot);
    monG.position.set(-0.42, deskY, 0.44); monG.rotation.y = -0.38;
    monG.name = 'monitorGroup';
    g.add(monG);

    // Mechanical keyboard with keycap grid + mouse on desk mat
    var matPad = rbox(THREE, 0.62, 0.008, 0.28, 0.012, matPBR(THREE, 0x1f2937, 0.85)); matPad.position.set(0, deskY + 0.004, 0.22); g.add(matPad);
    var kb = rbox(THREE, 0.36, 0.022, 0.13, 0.01, darkMetal); kb.position.set(0, deskY + 0.018, 0.22); g.add(kb);
    for (var r = 0; r < 4; r++) for (var c = 0; c < 12; c++) {
      var key = box(THREE, 0.021, 0.008, 0.02, matPBR(THREE, (r + c) % 11 === 0 ? (accentHex || 0x3b82f6) : 0xf8fafc, 0.45));
      key.position.set(-0.15 + c * 0.027, deskY + 0.032, 0.175 + r * 0.028);
      g.add(key);
    }
    var mouse = sph(THREE, 0.032, matPBR(THREE, 0xf8fafc, 0.4)); mouse.scale.set(1, 0.55, 1.55); mouse.position.set(0.24, deskY + 0.016, 0.22); g.add(mouse);

    // Headphone stand + figurine on desk corner (young studio vibe)
    var hsBase = cyl(THREE, 0.055, 0.06, 0.015, darkMetal); hsBase.position.set(0.56, deskY + 0.008, 0.46); g.add(hsBase);
    var hsPole = cyl(THREE, 0.008, 0.008, 0.22, metal); hsPole.position.set(0.56, deskY + 0.12, 0.46); g.add(hsPole);
    var arc = torus(THREE, 0.055, 0.009, accent); arc.position.set(0.56, deskY + 0.23, 0.46); g.add(arc);

    // Small desk nameplate on front right
    var npCan = document.createElement('canvas'); npCan.width = 256; npCan.height = 64;
    var nx = npCan.getContext('2d'); nx.fillStyle = '#111827'; nx.fillRect(0, 0, 256, 64);
    nx.fillStyle = '#ffffff'; nx.font = 'bold 30px sans-serif'; nx.textAlign = 'center'; nx.textBaseline = 'middle';
    nx.fillText(String(tag || '').slice(0, 10), 128, 34, 236);
    var npT = new THREE.CanvasTexture(npCan); if (THREE.SRGBColorSpace) npT.colorSpace = THREE.SRGBColorSpace;
    var plate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.012), new THREE.MeshStandardMaterial({ map: npT, roughness: 0.4 }));
    plate.position.set(0.52, deskY + 0.04, 0.64); plate.rotation.x = -0.2; g.add(plate);

    return { group: g, monitorGroup: monG, seatTopY: SEAT_TOP_Y, seatZ: -0.26 };
  }

  function buildSofaSet(THREE, accent) {
    var g = new THREE.Group();
    var fabric = matPBR(THREE, 0xf59e0b, 0.88, 0.0); // Warm mustard boucle
    var darkFab = matPBR(THREE, 0x1e293b, 0.75, 0.05);
    var legM = matPBR(THREE, 0x111827, 0.35, 0.8);
    // Main 2.2m modular sofa
    var base = rbox(THREE, 2.2, 0.26, 0.88, 0.06, fabric); base.position.set(0, 0.25, 0); g.add(base);
    for (var i = -1; i <= 1; i++) {
      var seatCush = rbox(THREE, 0.68, 0.16, 0.80, 0.05, fabric); seatCush.position.set(i * 0.70, 0.44, 0.03); g.add(seatCush);
      var backCush = rbox(THREE, 0.67, 0.42, 0.20, 0.06, fabric); backCush.position.set(i * 0.70, 0.68, -0.32); backCush.rotation.x = -0.12; g.add(backCush);
    }
    for (var s = -1; s <= 1; s += 2) {
      var arm = rbox(THREE, 0.18, 0.46, 0.88, 0.06, fabric); arm.position.set(s * 1.06, 0.45, 0); g.add(arm);
    }
    // Throw pillows (contrasting colors, plump)
    var p1 = rbox(THREE, 0.36, 0.36, 0.12, 0.05, darkFab); p1.position.set(-0.75, 0.66, -0.14); p1.rotation.set(-0.25, 0.2, 0.22); g.add(p1);
    var p2 = rbox(THREE, 0.34, 0.34, 0.12, 0.05, matPBR(THREE, accent || 0x3b82f6, 0.8)); p2.position.set(0.78, 0.65, -0.12); p2.rotation.set(-0.2, -0.3, -0.25); g.add(p2);
    // Metal legs
    for (var lx = -1; lx <= 1; lx += 2) for (var lz = -1; lz <= 1; lz += 2) {
      var l = cyl(THREE, 0.02, 0.016, 0.14, legM); l.position.set(lx * 1.0, 0.07, lz * 0.36); g.add(l);
    }
    // Low coffee table in front (rounded pebble glass + walnut)
    var cTop = cyl(THREE, 0.48, 0.48, 0.035, matPBR(THREE, 0x9c6644, 0.35, 0.1)); cTop.scale.set(1.45, 1, 0.85); cTop.position.set(0, 0.36, 0.95); g.add(cTop);
    for (var lx2 = -1; lx2 <= 1; lx2 += 2) {
      var cl = cyl(THREE, 0.025, 0.02, 0.34, legM); cl.position.set(lx2 * 0.45, 0.17, 0.95); cl.rotation.z = lx2 * 0.18; g.add(cl);
    }
    // Coffee table decor: stack of art books + vinyl sleeve + designer mug
    var bk1 = box(THREE, 0.28, 0.035, 0.22, matPBR(THREE, 0xf8fafc, 0.6)); bk1.position.set(-0.15, 0.40, 0.92); bk1.rotation.y = 0.2; g.add(bk1);
    var bk2 = box(THREE, 0.25, 0.03, 0.20, matPBR(THREE, 0x3b82f6, 0.5)); bk2.position.set(-0.15, 0.432, 0.92); bk2.rotation.y = 0.05; g.add(bk2);
    var mug = cyl(THREE, 0.045, 0.04, 0.095, matPBR(THREE, 0xffffff, 0.3)); mug.position.set(0.32, 0.42, 0.90); g.add(mug);
    return { group: g };
  }

  function buildArcadeCabinet(THREE, accent) {
    var g = new THREE.Group();
    var body = matPBR(THREE, 0x1a1b2e, 0.35, 0.15);
    var accM = matPBR(THREE, accent || 0xec4899, 0.3, 0.2, { emissive: accent || 0xec4899, emissiveIntensity: 0.25 });
    var cab = rbox(THREE, 0.76, 1.78, 0.82, 0.04, body); cab.position.set(0, 0.89, 0); g.add(cab);
    // Angled control deck & screen bezel
    var deck = rbox(THREE, 0.78, 0.10, 0.34, 0.02, body); deck.position.set(0, 0.96, 0.48); deck.rotation.x = -0.15; g.add(deck);
    var screenFrame = rbox(THREE, 0.66, 0.56, 0.08, 0.02, accM); screenFrame.position.set(0, 1.34, 0.36); screenFrame.rotation.x = -0.22; g.add(screenFrame);
    var scr = rbox(THREE, 0.58, 0.48, 0.03, 0.015, new THREE.MeshBasicMaterial({ color: 0x38bdf8 })); scr.position.set(0, 1.34, 0.405); scr.rotation.x = -0.22; g.add(scr);
    // Marquee light box on top
    var marq = rbox(THREE, 0.78, 0.26, 0.12, 0.02, matPBR(THREE, 0xffffff, 0.3, 0.0, { emissive: accent || 0xec4899, emissiveIntensity: 0.5 }));
    marq.position.set(0, 1.88, 0.40); g.add(marq);
    // Joystick ball + buttons on control deck
    var stick = cyl(THREE, 0.01, 0.01, 0.07, matPBR(THREE, 0xcbd5e1, 0.2, 0.8)); stick.position.set(-0.18, 1.04, 0.53); g.add(stick);
    var ball = sph(THREE, 0.028, matPBR(THREE, 0xef4444, 0.25)); ball.position.set(-0.18, 1.08, 0.53); g.add(ball);
    for (var b = 0; b < 4; b++) {
      var btn = cyl(THREE, 0.018, 0.018, 0.012, matPBR(THREE, [0xfacc15, 0x22c55e, 0x3b82f6, 0xef4444][b], 0.3));
      btn.position.set(0.05 + (b % 2) * 0.055, 1.02, 0.52 + Math.floor(b / 2) * 0.05); g.add(btn);
    }
    return { group: g };
  }

  function buildVinylDeck(THREE, accent) {
    var g = new THREE.Group();
    var walnut = matWood(THREE, 0x9c6644, 0x5c3a1e);
    var dark = matPBR(THREE, 0x1e293b, 0.4, 0.5);
    // Credenza cabinet
    var body = rbox(THREE, 1.7, 0.62, 0.48, 0.02, walnut); body.position.set(0, 0.42, 0); g.add(body);
    for (var lx = -0.72; lx <= 0.72; lx += 1.44) {
      var l = box(THREE, 0.04, 0.12, 0.04, dark); l.position.set(lx, 0.06, 0); g.add(l);
    }
    // Sliding slatted doors (vertical flutes)
    for (var f = 0; f < 26; f++) {
      var flute = box(THREE, 0.022, 0.52, 0.015, dark);
      flute.position.set(-0.8 + f * 0.064, 0.42, 0.245); g.add(flute);
    }
    // Turntable platter + vinyl disc + tonearm
    var plinth = rbox(THREE, 0.48, 0.08, 0.38, 0.015, matPBR(THREE, 0xf8fafc, 0.5)); plinth.position.set(-0.42, 0.77, 0.02); g.add(plinth);
    var platter = cyl(THREE, 0.16, 0.16, 0.02, dark); platter.position.set(-0.44, 0.82, 0.02); g.add(platter);
    var vinyl = cyl(THREE, 0.15, 0.15, 0.006, matPBR(THREE, 0x09090b, 0.2, 0.3)); vinyl.position.set(-0.44, 0.833, 0.02); g.add(vinyl);
    var label = cyl(THREE, 0.052, 0.052, 0.008, matPBR(THREE, accent || 0xf43f5e, 0.4)); label.position.set(-0.44, 0.834, 0.02); g.add(label);
    var arm = box(THREE, 0.012, 0.012, 0.24, matPBR(THREE, 0xe2e8f0, 0.2, 0.9)); arm.position.set(-0.25, 0.85, -0.04); arm.rotation.y = -0.5; g.add(arm);
    // Vinyl record crate with colorful sleeves leaning
    var crate = rbox(THREE, 0.42, 0.30, 0.36, 0.01, dark); crate.position.set(0.36, 0.88, 0); g.add(crate);
    var sleeveCols = [0x3b82f6, 0xf59e0b, 0x10b981, 0xec4899, 0x8b5cf6];
    for (var s = 0; s < 5; s++) {
      var sl = box(THREE, 0.014, 0.30, 0.30, matPBR(THREE, sleeveCols[s], 0.4));
      sl.position.set(0.20 + s * 0.045, 0.90, 0); sl.rotation.z = -0.12; g.add(sl);
    }
    // Two studio bookshelf speakers
    for (var sp = -1; sp <= 1; sp += 2) {
      var spk = rbox(THREE, 0.24, 0.36, 0.22, 0.02, matPBR(THREE, 0x1f2937, 0.5)); spk.position.set(sp * 0.72, 0.92, 0); g.add(spk);
      var cone = cyl(THREE, 0.075, 0.075, 0.02, dark); cone.rotation.x = Math.PI / 2; cone.position.set(sp * 0.72, 0.88, 0.115); g.add(cone);
      var tweeter = cyl(THREE, 0.03, 0.03, 0.02, matPBR(THREE, accent || 0xf43f5e, 0.3)); tweeter.rotation.x = Math.PI / 2; tweeter.position.set(sp * 0.72, 1.03, 0.115); g.add(tweeter);
    }
    return { group: g };
  }

  function buildFigureCabinet(THREE, accent) {
    var g = new THREE.Group();
    var frame = matPBR(THREE, 0x1e293b, 0.35, 0.6);
    var glass = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.22, roughness: 0.08, metalness: 0.1 });
    var shelfM = matPBR(THREE, 0x334155, 0.5, 0.3);
    // Glass display cabinet with 3 shelves and anime collectible statues inside
    for (var px = -1; px <= 1; px += 2) for (var pz = -1; pz <= 1; pz += 2) {
      var post = box(THREE, 0.035, 1.95, 0.035, frame); post.position.set(px * 0.42, 0.975, pz * 0.20); g.add(post);
    }
    for (var sh = 0; sh <= 4; sh++) {
      var board = box(THREE, 0.86, 0.028, 0.42, shelfM); board.position.set(0, 0.08 + sh * 0.45, 0); g.add(board);
    }
    // Glass side/back panels
    var backGlass = box(THREE, 0.82, 1.88, 0.008, glass); backGlass.position.set(0, 0.98, -0.2); g.add(backGlass);
    var frontGlass = box(THREE, 0.82, 1.88, 0.008, glass); frontGlass.position.set(0, 0.98, 0.2); g.add(frontGlass);
    // LED strip under top
    var led = box(THREE, 0.8, 0.02, 0.03, new THREE.MeshBasicMaterial({ color: accent || 0x60a5fa })); led.position.set(0, 1.91, 0.15); g.add(led);

    // Mini collectible figurines (distinct silhouettes: mecha, mage hat, bunny, bear) in brand-pastel colors
    var cols = [0x60a5fa, 0xf472b6, 0xa78bfa, 0x34d399, 0xfbbf24, 0xf87171];
    for (var lv = 0; lv < 3; lv++) {
      for (var k = -1; k <= 1; k++) {
        var col = cols[(lv * 3 + k + 1) % cols.length];
        var mMat = matPBR(THREE, col, 0.28, 0.12);
        var fig = new THREE.Group();
        var base = cyl(THREE, 0.075, 0.08, 0.02, shelfM); base.position.y = 0.01; fig.add(base);
        var body = cyl(THREE, 0.035, 0.05, 0.12, mMat); body.position.y = 0.08; fig.add(body);
        var hd = sph(THREE, 0.048, matPBR(THREE, 0xffe4d6, 0.4)); hd.position.y = 0.18; fig.add(hd);
        var hair = sph(THREE, 0.051, mMat); hair.scale.set(1.05, 0.8, 1.05); hair.position.set(0, 0.20, -0.008); fig.add(hair);
        if (lv === 0) { // bunny ears
          for (var e = -1; e <= 1; e += 2) { var ear = cyl(THREE, 0.012, 0.016, 0.07, mMat); ear.position.set(e * 0.024, 0.27, 0); fig.add(ear); }
        } else if (lv === 1) { // witch hat
          var hat = cyl(THREE, 0.002, 0.065, 0.10, mMat); hat.position.y = 0.265; fig.add(hat);
        } else { // cat ears
          for (var e2 = -1; e2 <= 1; e2 += 2) { var ce = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.045, 4), mMat); ce.position.set(e2 * 0.03, 0.25, 0); fig.add(ce); }
        }
        fig.position.set(k * 0.25, 0.1 + lv * 0.45, 0);
        fig.rotation.y = (k * 0.2);
        g.add(fig);
      }
    }
    return { group: g };
  }

  function buildNeonSign(THREE, accent) {
    var g = new THREE.Group();
    // Backing acrylic board + neon tubes spelling stylized lightning/bolt & ring art (abstract neon so fonts never missing)
    var board = rbox(THREE, 1.3, 0.62, 0.03, 0.04, matPBR(THREE, 0x111827, 0.4, 0.3, { transparent: true, opacity: 0.88 }));
    g.add(board);
    var neonM = new THREE.MeshBasicMaterial({ color: accent || 0xf472b6 });
    var neon2 = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    // Neon lightning bolt shape via tube geometry along curve
    var pts = [new THREE.Vector3(0.05, 0.24, 0.03), new THREE.Vector3(-0.12, 0.02, 0.03), new THREE.Vector3(0.02, 0.02, 0.03), new THREE.Vector3(-0.06, -0.24, 0.03)];
    var tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), 32, 0.018, 10, false), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    g.add(tube);
    var ring1 = torus(THREE, 0.20, 0.016, neonM); ring1.position.set(-0.34, 0, 0.03); g.add(ring1);
    var ring2 = torus(THREE, 0.14, 0.014, neon2); ring2.position.set(0.36, 0.05, 0.03); g.add(ring2);
    var bar = box(THREE, 0.24, 0.03, 0.03, neon2); bar.position.set(0.36, -0.14, 0.03); g.add(bar);
    return { group: g };
  }

  function buildSkateWall(THREE, accent) {
    var g = new THREE.Group();
    // Two skateboard decks mounted as wall art (curved maple decks + colored graphic tail + trucks)
    for (var i = 0; i < 2; i++) {
      var deckG = new THREE.Group();
      var deckMat = matPBR(THREE, i === 0 ? (accent || 0x3b82f6) : 0xf59e0b, 0.35, 0.1);
      deckMat.side = THREE.DoubleSide;
      // Flattened skateboard deck facing viewer (+Z): trucks & wheels mount on visible back face (+Z)
      var board = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.016, 24), deckMat);
      // Build capsule-like deck from box + 2 cylinder ends
      var mid = box(THREE, 0.21, 0.62, 0.016, deckMat); deckG.add(mid);
      var topCap = cyl(THREE, 0.105, 0.105, 0.016, deckMat); topCap.rotation.x = Math.PI / 2; topCap.position.set(0, 0.31, 0); deckG.add(topCap);
      var botCap = cyl(THREE, 0.105, 0.105, 0.016, deckMat); botCap.rotation.x = Math.PI / 2; botCap.position.set(0, -0.31, 0); deckG.add(botCap);
      var emblem = cyl(THREE, 0.062, 0.062, 0.018, matPBR(THREE, i === 0 ? 0xfacc15 : 0x1e293b, 0.35)); emblem.rotation.x = Math.PI / 2; emblem.position.set(0, 0.06, 0.001); deckG.add(emblem);
      var barG = box(THREE, 0.03, 0.24, 0.018, matPBR(THREE, 0xffffff, 0.3)); barG.position.set(0, -0.14, 0.001); deckG.add(barG);
      for (var ty = -1; ty <= 1; ty += 2) {
        var truck = box(THREE, 0.11, 0.03, 0.03, matPBR(THREE, 0x94a3b8, 0.25, 0.85)); truck.position.set(0, ty * 0.25, -0.025); deckG.add(truck);
        for (var wx = -1; wx <= 1; wx += 2) {
          var wh = cyl(THREE, 0.024, 0.024, 0.025, matPBR(THREE, 0xfef08a, 0.5)); wh.rotation.z = Math.PI / 2; wh.position.set(wx * 0.06, ty * 0.25, -0.035); deckG.add(wh);
        }
      }
      deckG.position.set((i - 0.5) * 0.36, 0.6, 0);
      deckG.rotation.z = (i === 0 ? 0.12 : -0.12);
      g.add(deckG);
    }
    return { group: g };
  }

  function buildBookshelfToys(THREE, accent) {
    var g = new THREE.Group();
    var wood = matWood(THREE, 0xf3e5d0, 0xc8ad8c);
    // Open-back cube bookcase: 2 side panels + bottom/top + 4 shelves + warm wood back panel (books sit IN FRONT, never enclosed inside a solid block!)
    var leftSide = rbox(THREE, 0.04, 1.84, 0.34, 0.01, wood); leftSide.position.set(-0.53, 0.92, 0); g.add(leftSide);
    var rightSide = rbox(THREE, 0.04, 1.84, 0.34, 0.01, wood); rightSide.position.set(0.53, 0.92, 0); g.add(rightSide);
    var backP = box(THREE, 1.06, 1.80, 0.018, matPBR(THREE, 0xd9c2a3, 0.75)); backP.position.set(0, 0.92, -0.155); g.add(backP);
    var inner = matPBR(THREE, 0xfef3c7, 0.8);
    for (var s = 0; s <= 4; s++) {
      var sh = rbox(THREE, 1.04, 0.03, 0.32, 0.008, inner); sh.position.set(0, 0.05 + s * 0.36, 0.01); g.add(sh);
    }
    // Legs
    var legM = matPBR(THREE, 0x1e293b, 0.4, 0.6);
    for (var lx = -1; lx <= 1; lx += 2) for (var lz = -1; lz <= 1; lz += 2) {
      var lg = cyl(THREE, 0.02, 0.015, 0.05, legM); lg.position.set(lx * 0.48, 0.025, lz * 0.13); g.add(lg);
    }
    var cols = [0xef4444, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0x14b8a6, 0xf43f5e];
    for (var row = 0; row < 4; row++) {
      for (var b = 0; b < 9; b++) {
        var h = 0.22 + ((row * 7 + b * 3) % 5) * 0.018;
        var bk = rbox(THREE, 0.052, h, 0.22, 0.005, matPBR(THREE, cols[(row + b) % cols.length], 0.55));
        bk.position.set(-0.42 + b * 0.075 + (row === 2 ? 0.18 : 0), 0.065 + row * 0.36 + h / 2, 0.045);
        g.add(bk);
      }
    }
    // Top shelf trophy, camera & retro game cartridges
    var trophy = cyl(THREE, 0.07, 0.04, 0.14, matPBR(THREE, 0xfacc15, 0.2, 0.8)); trophy.position.set(0.28, 1.53, 0.03); g.add(trophy);
    var cup = new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), matPBR(THREE, 0xfacc15, 0.2, 0.85)); cup.rotation.x = Math.PI; cup.position.set(0.28, 1.68, 0.03); g.add(cup);
    var cam = rbox(THREE, 0.22, 0.14, 0.12, 0.02, matPBR(THREE, 0x111827, 0.4)); cam.position.set(-0.28, 1.53, 0.03); g.add(cam);
    var lens = cyl(THREE, 0.045, 0.045, 0.07, matPBR(THREE, 0x334155, 0.2, 0.8)); lens.rotation.x = Math.PI / 2; lens.position.set(-0.28, 1.53, 0.11); g.add(lens);
    return { group: g };
  }

  function buildRugRound(THREE, accent) {
    var g = new THREE.Group();
    // Layered geometric terrazzo/circle rug (textile look with ring pattern)
    var can = document.createElement('canvas'); can.width = 512; can.height = 512;
    var c = can.getContext('2d');
    c.fillStyle = '#f8fafc'; c.fillRect(0, 0, 512, 512);
    var rings = ['#e0f2fe', '#bae6fd', '#fed7aa', '#e0e7ff'];
    for (var i = 0; i < 6; i++) {
      c.fillStyle = i % 2 === 0 ? '#eef2ff' : '#f8fafc';
      c.beginPath(); c.arc(256, 256, 240 - i * 34, 0, Math.PI * 2); c.fill();
      c.lineWidth = 8; c.strokeStyle = '#' + (accent || 0x6366f1).toString(16).padStart(6, '0'); c.globalAlpha = 0.35; c.stroke(); c.globalAlpha = 1;
    }
    var tex = new THREE.CanvasTexture(can); if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    var disc = cyl(THREE, 1.35, 1.35, 0.014, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
    disc.position.y = 0.008; disc.receiveShadow = true; g.add(disc);
    return { group: g };
  }

  function buildPegboardWall(THREE, accent) {
    var g = new THREE.Group();
    var boardM = matPBR(THREE, 0xf3d5a5, 0.6);
    var board = rbox(THREE, 1.5, 0.95, 0.025, 0.015, boardM); board.position.y = 0.6; g.add(board);
    // Holes pattern (dark dots via canvas texture overlay or small circles -> canvas texture is crisp)
    var can = document.createElement('canvas'); can.width = 512; can.height = 320;
    var c = can.getContext('2d'); c.fillStyle = '#f3d5a5'; c.fillRect(0, 0, 512, 320);
    c.fillStyle = '#c9a06a';
    for (var x = 16; x < 512; x += 24) for (var y = 16; y < 320; y += 24) { c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fill(); }
    var tex = new THREE.CanvasTexture(can); if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    var face = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.93), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    face.position.set(0, 0.6, 0.014); g.add(face);
    // Hanging tools, headphones, gamepad, mini shelves on pegboard
    var hpBand = torus(THREE, 0.10, 0.012, matPBR(THREE, 0x111827, 0.4), Math.PI); hpBand.position.set(-0.45, 0.78, 0.06); g.add(hpBand);
    var gpBody = rbox(THREE, 0.20, 0.12, 0.05, 0.03, matPBR(THREE, accent || 0x6366f1, 0.3)); gpBody.position.set(0.0, 0.72, 0.06); g.add(gpBody);
    var shelf = rbox(THREE, 0.42, 0.025, 0.14, 0.008, matPBR(THREE, 0xffffff, 0.5)); shelf.position.set(0.45, 0.48, 0.08); g.add(shelf);
    for (var i = 0; i < 3; i++) {
      var b = box(THREE, 0.06, 0.16, 0.12, matPBR(THREE, [0xef4444, 0x3b82f6, 0x10b981][i], 0.5)); b.position.set(0.36 + i * 0.08, 0.58, 0.08); g.add(b);
    }
    return { group: g };
  }

  function buildLoungeChair(THREE, accent) {
    var g = new THREE.Group();
    // Designer shell accent chair (bean/capsule egg chair) + matching ottoman
    var shell = matPBR(THREE, accent || 0x6366f1, 0.55, 0.05);
    var cream = matPBR(THREE, 0xf8fafc, 0.85);
    var seat = rbox(THREE, 0.72, 0.22, 0.68, 0.1, shell); seat.position.set(0, 0.38, 0); g.add(seat);
    var back = rbox(THREE, 0.72, 0.66, 0.20, 0.1, shell); back.position.set(0, 0.72, -0.28); back.rotation.x = -0.22; g.add(back);
    for (var s = -1; s <= 1; s += 2) {
      var arm = rbox(THREE, 0.14, 0.34, 0.64, 0.06, shell); arm.position.set(s * 0.34, 0.54, 0.0); g.add(arm);
    }
    var cushion = rbox(THREE, 0.50, 0.12, 0.50, 0.05, cream); cushion.position.set(0, 0.50, 0.04); g.add(cushion);
    var footP = cyl(THREE, 0.26, 0.30, 0.06, matPBR(THREE, 0x1e293b, 0.3, 0.7)); footP.position.set(0, 0.03, 0); g.add(footP);
    var otto = rbox(THREE, 0.54, 0.22, 0.44, 0.08, cream); otto.position.set(0, 0.25, 0.75); g.add(otto);
    var ottoBase = cyl(THREE, 0.20, 0.22, 0.14, matPBR(THREE, 0x1e293b, 0.3, 0.7)); ottoBase.position.set(0, 0.07, 0.75); g.add(ottoBase);
    return { group: g };
  }

  // ---------- Furniture catalog (10 types, ZERO plants!) ----------
  var catalog = [
    { id: 'deskSetup', label: '工位桌椅套装', size: [1.5, 0.8] },
    { id: 'sofaSet', label: '焦糖模块沙发+茶几', size: [2.4, 1.8] },
    { id: 'arcade', label: '霓虹街机厅游戏机', size: [0.85, 0.85] },
    { id: 'vinylDeck', label: '黑胶唱机+原木边柜', size: [1.75, 0.55] },
    { id: 'figureCabinet', label: '玻璃手办展示柜', size: [0.9, 0.5] },
    { id: 'bookshelfToys', label: '潮玩书架', size: [1.15, 0.4] },
    { id: 'pegboardWall', label: '洞洞板工具墙饰', size: [1.5, 0.12] },
    { id: 'neonSign', label: '赛博霓虹灯牌', size: [1.3, 0.1] },
    { id: 'skateWall', label: '双滑板墙饰', size: [0.75, 0.12] },
    { id: 'rugRound', label: '几何圆毯', size: [2.7, 2.7] },
    { id: 'loungeChair', label: '蛋壳休闲单椅+脚凳', size: [0.85, 1.35] },
  ];

  function buildFurniture(THREE, typeId, opts) {
    opts = opts || {};
    var accent = opts.accent;
    switch (typeId) {
      case 'deskSetup': return buildErgonomicDeskChair(THREE, accent || 0x3b82f6, opts.tag || 'Bot');
      case 'sofaSet': return buildSofaSet(THREE, accent);
      case 'arcade': return buildArcadeCabinet(THREE, accent);
      case 'vinylDeck': return buildVinylDeck(THREE, accent);
      case 'figureCabinet': return buildFigureCabinet(THREE, accent);
      case 'pegboardWall': return buildPegboardWall(THREE, accent);
      case 'neonSign': return buildNeonSign(THREE, accent);
      case 'skateWall': return buildSkateWall(THREE, accent);
      case 'bookshelfToys': return buildBookshelfToys(THREE, accent);
      case 'rugRound': return buildRugRound(THREE, accent);
      case 'loungeChair': return buildLoungeChair(THREE, accent);
      default: return buildLoungeChair(THREE, accent);
    }
  }

  // Build a full-viewport enclosed room (warm oak floorboards with seams, 3 walls + baseboards, acoustic wall panels & neon light strip)
  // Dimensions: width 24m, depth 20m, height 6m. Floor at y=0 covering entire camera view (camera at y~3 inside room, never sees void).
  function buildEnclosedRoom(THREE, roomTitle) {
    var g = new THREE.Group();
    // Floor with warm oak plank texture
    var floorCan = document.createElement('canvas'); floorCan.width = 1024; floorCan.height = 1024;
    var fc = floorCan.getContext('2d');
    fc.fillStyle = '#cfa677'; fc.fillRect(0, 0, 1024, 1024);
    for (var r = 0; r < 16; r++) {
      for (var c = -1; c < 5; c++) {
        var shade = 196 + ((r * 13 + c * 7) % 24) - 12;
        fc.fillStyle = 'rgb(' + shade + ',' + Math.round(shade * 0.79) + ',' + Math.round(shade * 0.57) + ')';
        var px = c * 256 + (r % 2) * 128, py = r * 64;
        fc.fillRect(px + 1, py + 1, 254, 62);
      }
    }
    fc.strokeStyle = 'rgba(95,60,28,0.38)'; fc.lineWidth = 2;
    for (var r2 = 0; r2 <= 16; r2++) { fc.beginPath(); fc.moveTo(0, r2 * 64); fc.lineTo(1024, r2 * 64); fc.stroke(); }
    var ftex = new THREE.CanvasTexture(floorCan);
    if (THREE.SRGBColorSpace) ftex.colorSpace = THREE.SRGBColorSpace;
    ftex.wrapS = ftex.wrapT = THREE.RepeatWrapping; ftex.repeat.set(4, 4);
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 20), new THREE.MeshStandardMaterial({ map: ftex, roughness: 0.58 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    g.add(floor);

    // Compact trendy studio shell: 15m wide (x -7.5..7.5), z -5.4..9.5, ceiling 4.8m
    var sideWallMat = matPBR(THREE, 0xece5da, 0.92);
    var darkWallMat = matPBR(THREE, 0x252b38, 0.88); // Deep slate accent feature wall (young studio vibe)
    var wainMat = matPBR(THREE, 0xdccbb2, 0.75);
    var darkWain = matPBR(THREE, 0x1a1f2b, 0.8);
    var trimMat = matPBR(THREE, 0xffffff, 0.4);
    var ledCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    var ledPink = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    function makeWall(w, isBack) {
      var wg = new THREE.Group();
      var wm = isBack ? darkWallMat : sideWallMat;
      var plane = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 5.0, 0.2), wm);
      plane.position.set(0, 2.45, -0.09); plane.receiveShadow = true; wg.add(plane);
      var wain = box(THREE, w + 0.24, 1.05, 0.04, isBack ? darkWain : wainMat); wain.position.set(0, 0.525, 0.02); wg.add(wain);
      var chairRail = box(THREE, w + 0.24, 0.045, 0.05, isBack ? darkWallMat : trimMat); chairRail.position.set(0, 1.06, 0.03); wg.add(chairRail);
      var skirt = box(THREE, w + 0.24, 0.10, 0.04, isBack ? darkWain : trimMat); skirt.position.set(0, 0.05, 0.03); wg.add(skirt);
      // Vertical acoustic wood slats on lower panel + feature slats on back wall
      var slatMat = isBack ? matPBR(THREE, 0x3b2d24, 0.65) : matPBR(THREE, 0xd2c1a8, 0.7);
      var step = isBack ? 0.16 : 0.8;
      for (var sx = -w / 2 + 0.4; sx < w / 2; sx += step) {
        var sh = isBack ? 3.9 : 0.96;
        var slat = box(THREE, isBack ? 0.035 : 0.025, sh, 0.022, slatMat); slat.position.set(sx, isBack ? 2.1 : 0.52, 0.04); wg.add(slat);
      }
      // Ambient LED strips: pink-cyan neon wash along top of back wall & cyan along side walls
      var ledStrip = box(THREE, w - 0.2, 0.03, 0.025, isBack ? ledPink : ledCyan); ledStrip.position.set(0, isBack ? 4.15 : 1.12, 0.05); wg.add(ledStrip);
      if (isBack) {
        var led2 = box(THREE, w - 0.2, 0.02, 0.025, ledCyan); led2.position.set(0, 4.22, 0.05); wg.add(led2);
      }
      return wg;
    }

    var backW = makeWall(15, true); backW.position.set(0, 0, -5.4); g.add(backW);
    var leftW = makeWall(14.9, false); leftW.rotation.y = Math.PI / 2; leftW.position.set(-7.5, 0, 2.05); g.add(leftW);
    var rightW = makeWall(14.9, false); rightW.rotation.y = -Math.PI / 2; rightW.position.set(7.5, 0, 2.05); g.add(rightW);
    var frontW = makeWall(15, false); frontW.rotation.y = Math.PI; frontW.position.set(0, 0, 9.5); g.add(frontW);

    var ceiling = new THREE.Mesh(new THREE.PlaneGeometry(22, 20), matPBR(THREE, 0x2a2f3a, 0.9));
    ceiling.rotation.x = Math.PI / 2; ceiling.position.y = 4.85; g.add(ceiling);
    // Hanging ring pendant lamps at y = 3.4 (warm glowing rings visible in frame)
    for (var lx = -5.6; lx <= 5.6; lx += 11.2) {
      var cord = cyl(THREE, 0.008, 0.008, 1.4, matPBR(THREE, 0x111827)); cord.position.set(lx, 4.15, -2.2); g.add(cord);
      var ring = torus(THREE, 0.58, 0.028, new THREE.MeshBasicMaterial({ color: 0xfff7d6 })); ring.rotation.x = Math.PI / 2; ring.position.set(lx, 3.45, -2.2); g.add(ring);
    }

    // Studio neon-framed title sign centered high on back feature wall
    if (roomTitle) {
      var bCan = document.createElement('canvas'); bCan.width = 1024; bCan.height = 260;
      var bctx = bCan.getContext('2d');
      bctx.fillStyle = '#0f1522'; bctx.fillRect(0, 0, 1024, 260);
      bctx.strokeStyle = '#38bdf8'; bctx.lineWidth = 6; bctx.strokeRect(14, 14, 996, 232);
      bctx.fillStyle = '#ffffff'; bctx.font = 'bold 68px "Microsoft YaHei", sans-serif'; bctx.textAlign = 'center'; bctx.textBaseline = 'middle';
      bctx.fillText(String(roomTitle).slice(0, 14), 512, 108);
      bctx.fillStyle = '#f472b6'; bctx.font = 'bold 30px sans-serif'; bctx.fillText('BOT CREW · ANIME STUDIO', 512, 192);
      var bTex = new THREE.CanvasTexture(bCan); if (THREE.SRGBColorSpace) bTex.colorSpace = THREE.SRGBColorSpace;
      var banner = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.86), new THREE.MeshBasicMaterial({ map: bTex }));
      banner.position.set(0, 3.15, -5.31); g.add(banner);
      var glowFrame = box(THREE, 3.52, 0.98, 0.03, matPBR(THREE, 0x0f1522, 0.4, 0.4)); glowFrame.position.set(0, 3.15, -5.33); g.add(glowFrame);
    }
    return g;
  }

  // Preset layouts: positions [x, z, rotY] for decorative furniture items (workstation positions managed separately per layout mode)
  var layoutPresets = {
    studio: { label: '潮酷工作室（默认）', items: [
      { type: 'rugRound', x: 0, z: 0.4, rotY: 0, accent: 0x6366f1 },
      { type: 'sofaSet', x: -4.3, z: -2.6, rotY: 0.42, accent: 0xf59e0b },
      { type: 'vinylDeck', x: -4.5, z: -4.95, rotY: 0, accent: 0xf43f5e },
      { type: 'arcade', x: 3.7, z: -4.7, rotY: -0.22, accent: 0xec4899 },
      { type: 'arcade', x: 4.85, z: -4.7, rotY: -0.22, accent: 0x38bdf8 },
      { type: 'figureCabinet', x: 2.1, z: -5.05, rotY: 0, accent: 0x60a5fa },
      { type: 'bookshelfToys', x: -2.5, z: -5.08, rotY: 0, accent: 0x3b82f6 },
      { type: 'neonSign', x: -4.3, z: -5.3, y: 2.45, rotY: 0, accent: 0xf472b6 },
      { type: 'neonSign', x: 3.8, z: -5.3, y: 2.85, rotY: 0, accent: 0x38bdf8 },
      { type: 'skateWall', x: 0.95, z: -5.32, y: 1.75, rotY: 0, accent: 0x3b82f6 },
      { type: 'loungeChair', x: -5.5, z: 0.6, rotY: 0.95, accent: 0x8b5cf6 },
      { type: 'pegboardWall', x: -7.36, z: -1.2, y: 1.25, rotY: Math.PI / 2, accent: 0x6366f1 },
      { type: 'pegboardWall', x: 7.36, z: -1.0, y: 1.25, rotY: -Math.PI / 2, accent: 0xec4899 },
    ] },
    lounge: { label: '围合派对厅', items: [
      { type: 'rugRound', x: 0, z: 0.6, rotY: 0, accent: 0xec4899 },
      { type: 'sofaSet', x: -3.6, z: -3.6, rotY: 0.35, accent: 0xec4899 },
      { type: 'sofaSet', x: 3.6, z: -3.4, rotY: -0.35, accent: 0x6366f1 },
      { type: 'vinylDeck', x: 0, z: -5.0, rotY: 0, accent: 0xf43f5e },
      { type: 'arcade', x: 5.6, z: -3.8, rotY: -0.6, accent: 0x8b5cf6 },
      { type: 'figureCabinet', x: -5.6, z: -4.8, rotY: 0.3, accent: 0x10b981 },
      { type: 'neonSign', x: 0, z: -5.3, y: 2.3, rotY: 0, accent: 0xf472b6 },
      { type: 'skateWall', x: -4.5, z: -5.32, y: 1.5, rotY: 0, accent: 0x10b981 },
      { type: 'skateWall', x: 4.5, z: -5.32, y: 1.5, rotY: 0, accent: 0xf59e0b },
      { type: 'loungeChair', x: -5.4, z: 1.2, rotY: 0.9, accent: 0xec4899 },
    ] },
    cyber: { label: '赛博电玩舱', items: [
      { type: 'arcade', x: -4.9, z: -4.8, rotY: 0.15, accent: 0xec4899 },
      { type: 'arcade', x: -3.75, z: -4.8, rotY: 0.15, accent: 0x38bdf8 },
      { type: 'arcade', x: 3.75, z: -4.8, rotY: -0.15, accent: 0x22c55e },
      { type: 'arcade', x: 4.9, z: -4.8, rotY: -0.15, accent: 0xf59e0b },
      { type: 'figureCabinet', x: -1.9, z: -5.05, rotY: 0, accent: 0x60a5fa },
      { type: 'bookshelfToys', x: 1.9, z: -5.08, rotY: 0, accent: 0xec4899 },
      { type: 'neonSign', x: 0, z: -5.3, y: 2.35, rotY: 0, accent: 0x38bdf8 },
      { type: 'skateWall', x: -6.1, z: -5.32, y: 1.45, rotY: 0, accent: 0xf59e0b },
      { type: 'skateWall', x: 6.1, z: -5.32, y: 1.45, rotY: 0, accent: 0xec4899 },
      { type: 'rugRound', x: 0, z: 0.5, rotY: 0, accent: 0x38bdf8 },
      { type: 'loungeChair', x: -5.5, z: 1.0, rotY: 1.1, accent: 0xec4899 },
      { type: 'loungeChair', x: 5.5, z: 1.0, rotY: -1.1, accent: 0x38bdf8 },
    ] },
  };

  // Seat anchor for avatar given a workstation item: hips sit on seatTopY + small compression offset at seatZ
  function getSeatAnchorForDesk() {
    return { seatY: SEAT_TOP_Y, seatZ: -0.26, hipOffsetY: 0.085 };
  }

  window.OfficeFurniture3D = {
    SEAT_TOP_Y: SEAT_TOP_Y,
    catalog: catalog,
    layoutPresets: layoutPresets,
    buildFurniture: buildFurniture,
    buildEnclosedRoom: buildEnclosedRoom,
    getSeatAnchorForDesk: getSeatAnchorForDesk,
  };
})();
