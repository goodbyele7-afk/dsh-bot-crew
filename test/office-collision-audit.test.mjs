import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const modelPath = path.join(root, 'lib', 'office-models3d.js');
const threePath = path.join(root, 'lib', 'three.global.js');
const modelExists = fs.existsSync(modelPath);
const skipOpts = { skip: !modelExists };

function loadThree() {
  assert.ok(fs.existsSync(threePath), 'lib/three.global.js must exist');
  const code = fs.readFileSync(threePath, 'utf8');
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'three.global.js' });
  const THREE = sandbox.window.THREE || sandbox.THREE;
  assert.ok(THREE && typeof THREE.Group === 'function', 'real THREE loaded from lib/three.global.js');
  return THREE;
}

function loadOfficeModels(THREE) {
  const code = fs.readFileSync(modelPath, 'utf8');
  const win = { THREE };
  const sandbox = {
    window: win,
    self: win,
    THREE,
    console,
    document: {
      createElement(tag) {
        return {
          tagName: String(tag || '').toUpperCase(),
          width: 256,
          height: 256,
          style: {},
          getContext() {
            // Minimal 2D context stub in case procedural canvas textures are generated in Node
            return new Proxy({}, {
              get(target, prop) {
                if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
                  return () => ({ addColorStop() {} });
                }
                if (prop === 'measureText') return () => ({ width: 10 });
                if (prop === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
                return () => {};
              },
              set() { return true; },
            });
          },
        };
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'office-models3d.js' });
  const api = win.OfficeModels3D || sandbox.OfficeModels3D;
  assert.ok(api, 'window.OfficeModels3D must be mounted');
  return api;
}

function resolveWorkstation(ret) {
  assert.ok(ret && (typeof ret === 'object'), 'buildWorkstation must return an object or THREE.Group');
  const group = ret.isObject3D ? ret : ret.group || ret.root;
  assert.ok(group && group.isObject3D, 'workstation must expose a THREE.Object3D group');
  let monitor = ret.monitorGroup || ret.monitor || group.getObjectByName('monitorGroup');
  if (!monitor && ret.deskGroup) monitor = ret.deskGroup.getObjectByName('monitorGroup');
  assert.ok(monitor && monitor.isObject3D, 'workstation must expose monitorGroup');
  return { ...ret, group, monitorGroup: monitor };
}

function findHeadObject(ws) {
  const candidates = [
    ws.headGroup,
    ws.headMesh,
    ws.head,
    ws.characterHead,
    ws.chibi?.head,
    ws.chibi,
    ws.character?.head,
    ws.avatar?.head,
    ws.characterGroup,
    ws.avatarGroup,
    ws.character,
    ws.botGroup,
    ws.avatar,
  ].filter(Boolean);
  for (const c of candidates) {
    if (c && c.isObject3D) return c;
  }
  let namedHead = null;
  ws.group.traverse((obj) => {
    if (namedHead) return;
    if (/head|skull|face|头/i.test(obj.name || '') && obj !== ws.monitorGroup) {
      namedHead = obj;
    }
  });
  if (namedHead) return namedHead;

  // Fallback: the character's bounding region sits opposite the monitor across the desk.
  // Derive a head box from the non-monitor bounding box top region (above 55% of its height).
  return null;
}

function computeHeadBox(THREE, ws) {
  const headObj = findHeadObject(ws);
  if (headObj) {
    const box = new THREE.Box3().setFromObject(headObj);
    if (!box.isEmpty()) return { box, label: headObj.name || 'headGroup' };
  }
  // Geometry fallback: character occupies the opposite side of the desk from the monitor.
  const groupBox = new THREE.Box3().setFromObject(ws.group);
  const monBox = new THREE.Box3().setFromObject(ws.monitorGroup);
  const gCenter = groupBox.getCenter(new THREE.Vector3());
  const mCenter = monBox.getCenter(new THREE.Vector3());
  // Vector pointing from monitor toward character torso/head (in world XZ)
  let dx = gCenter.x - mCenter.x;
  let dz = gCenter.z - mCenter.z;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  const size = groupBox.getSize(new THREE.Vector3());
  const radius = Math.max(0.22, Math.min(size.x, size.z) * 0.2);
  const headCenter = new THREE.Vector3(
    mCenter.x + dx * 0.85,
    groupBox.min.y + size.y * 0.62,
    mCenter.z + dz * 0.85,
  );
  const fallbackBox = new THREE.Box3(
    new THREE.Vector3(headCenter.x - radius, headCenter.y - radius, headCenter.z - radius),
    new THREE.Vector3(headCenter.x + radius, headCenter.y + radius, headCenter.z + radius),
  );
  return { box: fallbackBox, label: 'derived-head-region' };
}

test('office-models3d.js CSP compliance & window.OfficeModels3D export', skipOpts, () => {
  const code = fs.readFileSync(modelPath, 'utf8');
  assert.ok(!code.includes('new Function('), 'office-models3d.js must not use new Function( (CSP))');
  assert.ok(!code.includes('eval('), 'office-models3d.js must not use eval( (CSP))');
  const THREE = loadThree();
  const OfficeModels3D = loadOfficeModels(THREE);
  assert.equal(typeof OfficeModels3D.buildWorkstation, 'function', 'OfficeModels3D.buildWorkstation is a function');
});

test('all 7 brand monitors are square on desk and never intersect character head', skipOpts, () => {
  const THREE = loadThree();
  const OfficeModels3D = loadOfficeModels(THREE);
  const brands = ['deepseek', 'claude', 'chatgpt', 'gemini', 'kimi', 'qwen', 'grok'];

  const scene = new THREE.Scene();
  // Three-row layout: [3, 2, 2] -> x spacing 3.3, z spacing 2.85
  const rows = [[0, 1, 2], [3, 4], [5, 6]];
  const placements = new Array(brands.length);
  rows.forEach((indices, rowIdx) => {
    indices.forEach((brandIdx, colIdx) => {
      const x = (colIdx - (indices.length - 1) / 2) * 3.3;
      const z = (rowIdx - 1) * 2.85;
      placements[brandIdx] = { x, z, rowIdx, colIdx };
    });
  });

  const workstations = brands.map((brand) => {
    const ret = OfficeModels3D.buildWorkstation(THREE, { id: 'b' + brand, name: brand, brand }, { tag: '测试' });
    const ws = resolveWorkstation(ret);
    const pos = placements[brands.indexOf(brand)];
    ws.group.position.set(pos.x, 0, pos.z);
    scene.add(ws.group);
    return { brand, ws };
  });
  scene.updateMatrixWorld(true);

  for (const { brand, ws } of workstations) {
    const ry = ws.monitorGroup.rotation.y;
    const aligned = Math.abs(ry) < 1e-6 || Math.abs(Math.abs(ry) - Math.PI) < 1e-6;
    assert.ok(aligned, `brand ${brand}: monitorGroup.rotation.y (${ry}) must be parallel to desk (0 or PI)`);

    const boxMonitor = new THREE.Box3().setFromObject(ws.monitorGroup);
    const { box: boxHead, label } = computeHeadBox(THREE, ws);
    assert.ok(!boxMonitor.isEmpty(), `brand ${brand}: monitor bounding box non-empty`);
    assert.ok(!boxHead.isEmpty(), `brand ${brand}: head bounding box non-empty (${label})`);
    assert.equal(
      boxMonitor.intersectsBox(boxHead),
      false,
      `brand ${brand}: monitor box ${JSON.stringify(boxMonitor)} must not intersect head box (${label}) ${JSON.stringify(boxHead)}`,
    );
  }
});

test('workstation groups do not overlap pairwise across 3 rows (spacing 3.3 x 2.85)', skipOpts, () => {
  const THREE = loadThree();
  const OfficeModels3D = loadOfficeModels(THREE);
  const brands = ['deepseek', 'claude', 'chatgpt', 'gemini', 'kimi', 'qwen', 'grok'];
  const rows = [[0, 1, 2], [3, 4], [5, 6]];
  const scene = new THREE.Scene();
  const boxes = [];

  brands.forEach((brand, idx) => {
    const ret = OfficeModels3D.buildWorkstation(THREE, { id: 'b' + idx + '_' + brand, name: brand, brand }, { tag: '测试' });
    const ws = resolveWorkstation(ret);
    let pos;
    rows.forEach((rowBrands, rowIdx) => {
      const colIdx = rowBrands.indexOf(idx);
      if (colIdx !== -1) {
        pos = { x: (colIdx - (rowBrands.length - 1) / 2) * 3.3, z: (rowIdx - 1) * 2.85 };
      }
    });
    ws.group.position.set(pos.x, 0, pos.z);
    scene.add(ws.group);
  });
  scene.updateMatrixWorld(true);

  let i = 0;
  for (const child of scene.children) {
    const box = new THREE.Box3().setFromObject(child);
    assert.ok(!box.isEmpty(), `workstation #${i} bounding box must be non-empty`);
    boxes.push({ index: i, box });
    i++;
  }
  for (let a = 0; a < boxes.length; a++) {
    for (let b = a + 1; b < boxes.length; b++) {
      assert.equal(
        boxes[a].box.intersectsBox(boxes[b].box),
        false,
        `workstation #${a} (${JSON.stringify(boxes[a].box)}) must not intersect workstation #${b} (${JSON.stringify(boxes[b].box)})`,
      );
    }
  }
});
