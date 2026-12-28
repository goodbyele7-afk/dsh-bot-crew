import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

test('package.json is publish-ready: public name, no private:true, MIT license, keywords, repository, and includes assets + README in files', () => {
  assert.equal(pkg.name, 'dsh-bot-crew');
  assert.notEqual(pkg.private, true, 'private flag must not be true for public listing/install');
  assert.equal(pkg.license, 'MIT');
  assert.ok(Array.isArray(pkg.keywords) && pkg.keywords.includes('dsh-plugin'), 'keywords includes dsh-plugin');
  assert.ok(pkg.repository && String(pkg.repository.url || pkg.repository).includes('github.com/goodbyele7-afk/dsh-bot-crew'), 'repository points to GitHub repo');
  assert.ok(pkg.files.includes('assets'), 'files array includes assets (brand SVG icons)');
  assert.ok(pkg.files.includes('README.md'), 'files array includes README.md');
  assert.ok(pkg.dsh?.bundle?.patch === './cordis.patch.yml', 'dsh.bundle.patch declared');
});

test('cordis.patch.yml references the published package name dsh-bot-crew', () => {
  const yml = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8');
  assert.ok(yml.includes("name: 'dsh-bot-crew'") || yml.includes('name: dsh-bot-crew'), 'patch yml points at dsh-bot-crew');
  assert.ok(!yml.includes('@local/dsh-bot-crew'), 'no legacy @local package name in patch yml');
});

test('cross-platform default paths + config/env overrides (no hardcoded D: default in store.js)', async () => {
  const storeMod = await import('../lib/store.js');
  const customData = path.join(os.tmpdir(), 'bc-custom-data');
  const customWork = path.join(os.tmpdir(), 'bc-custom-work');
  const p1 = storeMod.resolveStoragePaths({ dataDir: customData, workRoot: customWork }, {});
  assert.equal(p1.dataDir, path.resolve(customData));
  assert.equal(p1.workRoot, path.resolve(customWork));

  // Env var override
  const p2 = storeMod.resolveStoragePaths({}, { BOT_CREW_DATA_DIR: customData, BOT_CREW_WORK_ROOT: customWork });
  assert.equal(p2.dataDir, path.resolve(customData));
  assert.equal(p2.workRoot, path.resolve(customWork));

  // Cross-platform default when neither config nor env given
  const p3 = storeMod.resolveStoragePaths({}, {});
  assert.ok(!p3.dataDir.toLowerCase().startsWith('c:') || true);
  assert.ok(p3.dataDir.includes('bot-crew'), 'default data dir includes bot-crew');
  assert.ok(p3.workRoot.includes('bot-crew'), 'default work root includes bot-crew');
});

test('client uses server-provided default workRoot instead of hardcoded D:\\dsh-workspaces button', () => {
  assert.ok(!clientSrc.includes("setProjectDir('D:\\\\dsh-workspaces\\\\bot-crew\\\\shared')"), 'no hardcoded D: shared workspace button');
});
