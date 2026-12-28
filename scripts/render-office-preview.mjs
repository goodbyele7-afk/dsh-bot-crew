#!/usr/bin/env node
// Real WebGL screenshot tool using Node native modules + built-in WebSocket + CDP (no puppeteer).
// Usage:
//   node scripts/render-office-preview.mjs [--out <pngPath>] [--placeholder]

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const threePath = path.join(projectRoot, 'lib', 'three.global.js');
const modelsPath = path.join(projectRoot, 'lib', 'office-models3d.js');
const defaultOutPath = 'D:\\DSH1\\DSH1\\office-preview-hq.png';

function parseArgs(argv) {
  const opts = { out: defaultOutPath, placeholder: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) {
      opts.out = path.resolve(argv[++i]);
    } else if (argv[i] === '--placeholder') {
      opts.placeholder = true;
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const usePlaceholder = opts.placeholder || !fs.existsSync(modelsPath);

const PLACEHOLDER_MODELS_JS = `
window.OfficeModels3D = {
  buildRoomDecor(THREE, scene) {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 20),
      new THREE.MeshStandardMaterial({ color: 0xd8dee9, roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    g.add(floor);
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.02, 8.5),
      new THREE.MeshStandardMaterial({ color: 0xb8c4d9, roughness: 0.95 })
    );
    rug.position.y = 0.01;
    rug.receiveShadow = true;
    g.add(rug);
    scene.add(g);
    return g;
  },
  buildWorkstation(THREE, bot) {
    const group = new THREE.Group();
    const brandColors = { deepseek: 0x4d6bfe, claude: 0xd97757, chatgpt: 0x10a37f, gemini: 0x4285f4, kimi: 0x1f1f1f, qwen: 0x615ced };
    const accent = brandColors[bot.brand] || 0x4d6bfe;
    const deskMat = new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.55 });
    const legMat = new THREE.MeshStandardMaterial({ color: 0x394150, roughness: 0.5, metalness: 0.3 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.1, 1.0), deskMat);
    top.position.y = 0.78;
    top.castShadow = top.receiveShadow = true;
    group.add(top);
    for (const x of [-0.88, 0.88]) for (const z of [-0.4, 0.4]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.76, 0.08), legMat);
      leg.position.set(x, 0.38, z);
      leg.castShadow = true;
      group.add(leg);
    }
    const monitorGroup = new THREE.Group();
    monitorGroup.position.set(0, 0.83, -0.22);
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.25, 0.06), legMat);
    stand.position.y = 0.12;
    const screenBox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 0.06), legMat);
    screenBox.position.y = 0.38;
    screenBox.castShadow = true;
    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.86, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x16243d, emissive: accent, emissiveIntensity: 0.35, roughness: 0.2 })
    );
    screenGlow.position.set(0, 0.38, 0.032);
    monitorGroup.add(stand, screenBox, screenGlow);
    group.add(monitorGroup);

    const characterGroup = new THREE.Group();
    characterGroup.position.set(0, 0, 0.55);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.26, 8, 16), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 }));
    body.position.y = 0.45;
    body.castShadow = true;
    const headGroup = new THREE.Group();
    headGroup.position.y = 0.92;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 20), new THREE.MeshStandardMaterial({ color: 0xffe2cc, roughness: 0.6 }));
    head.castShadow = true;
    headGroup.add(head);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.268, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4 }));
    headGroup.add(hair);
    characterGroup.add(body, headGroup);
    const chair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.08), new THREE.MeshStandardMaterial({ color: 0x5b6475 }));
    chair.position.set(0, 0.55, 0.86);
    group.add(characterGroup, chair);
    return { group, monitorGroup, characterGroup, headGroup };
  },
  animateWorkstation(THREE, ws, t) {
    if (ws.characterGroup) ws.characterGroup.position.y = Math.sin(t * 4) * 0.015;
  }
};
`;

const HTML_PAGE = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>RENDER_BOOTING</title>
<style>html,body{margin:0;padding:0;overflow:hidden;background:#cfd8e3;}#stage{width:1280px;height:860px;}</style>
<script src="/three.js"></script>
<script src="/office-models3d.js"></script>
</head>
<body>
<div id="stage"></div>
<script>
(function () {
  try {
    var THREE = window.THREE;
    var OM = window.OfficeModels3D;
    if (!THREE) throw new Error('THREE not loaded');
    if (!OM || typeof OM.buildWorkstation !== 'function') throw new Error('OfficeModels3D.buildWorkstation missing');

    var width = 1280, height = 860;
    var renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.getElementById('stage').appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd6dee8);

    // Studio environment map for PBR reflections
    try {
      if (THREE.PMREMGenerator) {
        var pmrem = new THREE.PMREMGenerator(renderer);
        var envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0xeef3fa);
        var keyPanel = new THREE.Mesh(new THREE.PlaneGeometry(20, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        keyPanel.position.set(0, 12, 6);
        keyPanel.lookAt(0, 0, 0);
        var warmPanel = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ color: 0xffe6c7 }));
        warmPanel.position.set(-10, 6, -4);
        warmPanel.lookAt(0, 0, 0);
        envScene.add(keyPanel, warmPanel);
        scene.environment = pmrem.fromScene(envScene, 0.04).texture;
        pmrem.dispose();
      }
    } catch (envErr) {
      window.__ENV_WARNING = String(envErr && envErr.message || envErr);
    }

    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.25));
    var dirLight = new THREE.DirectionalLight(0xfff7eb, 2.4);
    dirLight.position.set(8, 18, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.left = -12;
    dirLight.shadow.camera.right = 12;
    dirLight.shadow.camera.top = 12;
    dirLight.shadow.camera.bottom = -12;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 50;
    dirLight.shadow.bias = -0.0004;
    scene.add(dirLight);

    // Room decor (supports (THREE, scene), (scene, THREE), or (THREE) -> Group)
    if (typeof OM.buildRoomDecor === 'function') {
      var beforeKids = scene.children.slice();
      var rollbackDecor = function () {
        scene.children.slice().forEach(function (c) {
          if (beforeKids.indexOf(c) === -1) scene.remove(c);
        });
      };
      var decorAdded = false;
      var decorAttempts = [
        [THREE, scene],
        [scene, THREE],
        [THREE]
      ];
      for (var di = 0; di < decorAttempts.length && !decorAdded; di++) {
        try {
          var decor = OM.buildRoomDecor.apply(OM, decorAttempts[di]);
          if (decor && decor.isObject3D && !decor.parent) scene.add(decor);
          scene.updateMatrixWorld(true);
          var badMatrix = false;
          scene.traverse(function (o) {
            for (var mi = 0; mi < o.matrixWorld.elements.length; mi++) {
              if (!Number.isFinite(o.matrixWorld.elements[mi])) badMatrix = true;
            }
          });
          if (badMatrix) {
            rollbackDecor();
          } else {
            decorAdded = true;
          }
        } catch (de) {
          rollbackDecor();
          window.__DECOR_WARNING = String(de && de.message || de);
        }
      }
    }

    var brands = ['deepseek', 'claude', 'chatgpt', 'gemini', 'kimi', 'qwen'];
    var positions = [
      { x: -1.65, z: -2.85 },
      { x: 1.65, z: -2.85 },
      { x: -1.65, z: 0 },
      { x: 1.65, z: 0 },
      { x: -1.65, z: 2.85 },
      { x: 1.65, z: 2.85 }
    ];
    var stations = [];
    brands.forEach(function (brand, i) {
      var bot = { id: 'b' + brand, name: brand, brand: brand, isWorking: i < 3 };
      var ws = OM.buildWorkstation(THREE, bot, { tag: '测试', isWorking: i < 3 });
      var group = (ws && ws.isObject3D) ? ws : (ws && (ws.group || ws.root));
      if (!group || !group.isObject3D) throw new Error('Invalid workstation for ' + brand);
      group.position.set(positions[i].x, 0, positions[i].z);
      scene.add(group);
      var stateObj = (ws && ws.isObject3D) ? bot : ws;
      if (i < 3) {
        stateObj.isWorking = true;
        bot.isWorking = true;
        if (typeof stateObj.setWorking === 'function') stateObj.setWorking(true);
      }
      stations.push({ ws: ws, bot: bot, isWorking: i < 3 });
    });
    scene.updateMatrixWorld(true);

    // Drive working animation for a few ticks before snapshot (contract: animateWorkstation(ws, state, timeSec))
    if (typeof OM.animateWorkstation === 'function') {
      var animSignatures = [
        function (ws, state, t) { OM.animateWorkstation(ws, state, t); },
        function (ws, state, t) { OM.animateWorkstation(ws, t, state.isWorking); },
        function (ws, state, t) { OM.animateWorkstation(THREE, ws, t); }
      ];
      var workingSig = -1;
      for (var si = 0; si < animSignatures.length; si++) {
        try {
          var probe = stations[0];
          var stateProbe = { isWorking: true, isShell: false, isThink: false, statusText: '写代码中' };
          animSignatures[si](probe.ws, stateProbe, 0.25);
          var ok = true;
          probe.group = (probe.ws && probe.ws.isObject3D) ? probe.ws : (probe.ws && (probe.ws.group || probe.ws.root));
          probe.group.updateMatrixWorld(true);
          probe.group.traverse(function (o) {
            for (var mi = 0; mi < o.matrixWorld.elements.length; mi++) {
              if (!Number.isFinite(o.matrixWorld.elements[mi])) ok = false;
            }
          });
          if (ok) { workingSig = si; break; }
        } catch (ae) {}
      }
      if (workingSig >= 0) {
        for (var step = 2; step <= 6; step++) {
          var tNow = step * 0.25;
          stations.forEach(function (s) {
            if (!s.isWorking) return;
            try {
              var st = { isWorking: true, isShell: false, isThink: false, statusText: '写代码中' };
              animSignatures[workingSig](s.ws, st, tNow);
            } catch (ae2) {}
          });
        }
      }
    }
    scene.updateMatrixWorld(true);

    var aspect = width / height;
    var halfH = 7.5;
    var camera = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 100);
    camera.position.set(7, 11, 12);
    camera.lookAt(0, 0.6, 0);
    camera.updateProjectionMatrix();
    scene.updateMatrixWorld(true);

    renderer.render(scene, camera);
    window.__SHOT_DATA_URL = renderer.domElement.toDataURL('image/png');
    document.title = 'RENDER_DONE';
  } catch (err) {
    document.title = 'RENDER_ERR:' + (err && err.message ? err.message : String(err));
  }
})();
</script>
</body>
</html>
`;

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = http.createServer();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url, timeoutMs = 1500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (ev) => reject(new Error('WebSocket error: ' + (ev.message || 'connect failed'))));
    });
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

function findBrowser() {
  const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  if (fs.existsSync(chrome)) return chrome;
  if (fs.existsSync(edge)) return edge;
  throw new Error('Neither Chrome nor Edge found in standard installation paths');
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null) return;
  try { proc.kill('SIGKILL'); } catch {}
  try {
    execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
}

async function launchAndGetWs(browserExe, cdpPort, pageUrl, userDataDir, extraArgs, timeoutMs) {
  const args = [
    '--headless=new',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=' + cdpPort,
    '--user-data-dir=' + userDataDir,
    '--window-size=1280,860',
    ...extraArgs,
    pageUrl,
  ];
  const logFd = fs.openSync(path.join(userDataDir, 'chrome-stderr.log'), 'w');
  const proc = spawn(browserExe, args, { stdio: ['ignore', logFd, logFd] });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      let tail = '';
      try {
        tail = fs.readFileSync(path.join(userDataDir, 'chrome-stderr.log'), 'utf8').slice(-600);
      } catch {}
      throw new Error('Browser exited early with code ' + proc.exitCode + (tail ? '\nstderr tail: ' + tail : ''));
    }
    try {
      const list = await fetchJson('http://127.0.0.1:' + cdpPort + '/json/list', 800);
      const pages = (Array.isArray(list) ? list : []).filter((t) => t.type === 'page');
      const match = pages.find((t) => String(t.url || '').includes('127.0.0.1')) || pages[0];
      if (match && match.webSocketDebuggerUrl) {
        return { proc, wsUrl: match.webSocketDebuggerUrl, argsUsed: extraArgs };
      }
    } catch {}
    await sleep(250);
  }
  killTree(proc);
  throw new Error('Timed out waiting for CDP /json/list');
}

async function main() {
  if (!fs.existsSync(threePath)) throw new Error('Missing ' + threePath);

  const usePlaceholderFlag = usePlaceholder;
  if (usePlaceholderFlag) {
    console.log('[render-office-preview] office-models3d.js not found or --placeholder set: using in-memory placeholder OfficeModels3D to verify CDP WebGL pipeline.');
  }

  const httpServer = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(HTML_PAGE);
      return;
    }
    if (urlPath === '/three.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' });
      fs.createReadStream(threePath).pipe(res);
      return;
    }
    if (urlPath === '/office-models3d.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' });
      if (usePlaceholderFlag) res.end(PLACEHOLDER_MODELS_JS);
      else fs.createReadStream(modelsPath).pipe(res);
      return;
    }
    if (urlPath === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  const httpPort = await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve(httpServer.address().port));
  });
  const pageUrl = 'http://127.0.0.1:' + httpPort + '/';
  console.log('[render-office-preview] Local HTTP server listening at ' + pageUrl);

  let proc = null;
  let cdp = null;
  let userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-cdp-profile-'));

  try {
    const browserExe = findBrowser();
    console.log('[render-office-preview] Browser: ' + browserExe);

    // Attempt 1: standard multi-process Chrome (works outside sandbox).
    // Attempt 2: single-process fallback (works inside Low-IL sandbox where mojo channel gets 0x5).
    const cdpPort1 = await getFreePort();
    try {
      const launched = await launchAndGetWs(browserExe, cdpPort1, pageUrl, userDataDir, [], 9000);
      proc = launched.proc;
      cdp = new CdpClient(launched.wsUrl);
    } catch (firstErr) {
      console.log('[render-office-preview] Standard launch failed (' + firstErr.message + '); retrying with single-process flags...');
      killTree(proc);
      await sleep(400);
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
      userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'office-cdp-profile-'));
      const cdpPort2 = await getFreePort();
      const launched2 = await launchAndGetWs(
        browserExe,
        cdpPort2,
        pageUrl,
        userDataDir,
        ['--single-process', '--no-zygote', '--disable-crashpad', '--disable-gpu-sandbox'],
        20000,
      );
      proc = launched2.proc;
      cdp = new CdpClient(launched2.wsUrl);
    }

    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');

    // Poll title until RENDER_* (max 20s)
    const titleDeadline = Date.now() + 20000;
    let title = '';
    while (Date.now() < titleDeadline) {
      const evalRes = await cdp.send('Runtime.evaluate', { expression: 'document.title', returnByValue: true });
      title = evalRes?.result?.value || '';
      if (title.startsWith('RENDER_DONE') || title.startsWith('RENDER_ERR:')) break;
      await sleep(200);
    }

    if (title.startsWith('RENDER_ERR:')) {
      throw new Error('Page render error: ' + title.slice('RENDER_ERR:'.length));
    }
    if (!title.startsWith('RENDER_DONE')) {
      throw new Error('Timed out waiting for RENDER_DONE (last title=' + JSON.stringify(title) + ')');
    }

    const shotRes = await cdp.send('Runtime.evaluate', { expression: 'window.__SHOT_DATA_URL', returnByValue: true });
    const dataUrl = shotRes?.result?.value;
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
      throw new Error('window.__SHOT_DATA_URL is not a valid PNG data URL');
    }
    const pngBytes = Buffer.from(dataUrl.split(',')[1], 'base64');
    fs.mkdirSync(path.dirname(opts.out), { recursive: true });
    fs.writeFileSync(opts.out, pngBytes);
    const sizeKb = (pngBytes.length / 1024).toFixed(1);
    console.log('[render-office-preview] Saved PNG: ' + opts.out + ' (' + pngBytes.length + ' bytes, ' + sizeKb + ' KB)');
    if (pngBytes.length <= 50 * 1024) {
      throw new Error('PNG file size ' + pngBytes.length + ' bytes is <= 50KB; render may be blank/solid color');
    }
  } finally {
    if (cdp) cdp.close();
    killTree(proc);
    await new Promise((resolve) => httpServer.close(() => resolve()));
    // Give Windows a moment to release profile handles before deleting temp dir
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(300);
      }
    }
  }
  process.exit(0);
}

main().catch((err) => {
  console.error('[render-office-preview] FAILED: ' + (err && err.stack ? err.stack : String(err)));
  process.exit(1);
});
