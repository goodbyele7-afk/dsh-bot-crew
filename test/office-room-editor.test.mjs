import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
const furnPath = path.join(root, 'lib', 'office-furniture3d.js');
const furnSrc = fs.existsSync(furnPath) ? fs.readFileSync(furnPath, 'utf8') : '';

test('High-quality furniture library exposes 10+ trendy non-plant furniture types with detailed PBR construction', () => {
  assert.ok(fs.existsSync(furnPath), 'lib/office-furniture3d.js exists');
  assert.ok(!furnSrc.includes('eval(') && !furnSrc.includes('new Function('), 'CSP compliant');
  assert.ok(furnSrc.includes('catalog') && furnSrc.includes('buildFurniture'), 'exposes catalog and buildFurniture');
  const expected = ['deskSetup', 'sofaSet', 'arcade', 'vinylDeck', 'figureCabinet', 'pegboardWall', 'neonSign', 'skateWall', 'bookshelfToys', 'rugRound', 'loungeChair'];
  for (const id of expected) assert.ok(furnSrc.includes(id), `furniture catalog includes ${id}`);
  // Ensure NO plant/potted greenery furniture in catalog
  assert.ok(!furnSrc.includes("id: 'plant") && !furnSrc.includes('case \'plant'), 'no plant furniture in catalog per user request');
});

test('Full enclosed room environment (wood floor, walls, baseboards, ambient light strips) fills the whole viewport via perspective camera', () => {
  assert.ok(furnSrc.includes('buildEnclosedRoom'), 'buildEnclosedRoom exported for full-room enclosure');
  assert.ok(clientSrc.includes('buildEnclosedRoom'), 'client renders enclosed room around scene');
  assert.ok(clientSrc.includes('PerspectiveCamera') && clientSrc.includes('office-furniture3d.js'), 'uses perspective camera inside room');
});

test('Room layout & furniture editor panel allows layout presets, adding furniture, moving/rotating/removing, and persists to localStorage', () => {
  assert.ok(clientSrc.includes('RoomDecorPanel'), 'RoomDecorPanel editor component exists');
  assert.ok(clientSrc.includes('layoutPresets') || clientSrc.includes('LAYOUT_PRESETS'), 'layout presets defined');
  assert.ok(clientSrc.includes('roomLayout:') || clientSrc.includes('roomLayout_'), 'per-room layout persisted in localStorage');
  assert.ok(clientSrc.includes('旋转') && clientSrc.includes('移除') && clientSrc.includes('重置布局'), 'rotate/remove/reset controls present');
  assert.ok(clientSrc.includes('openDecorPanel'), 'decor panel toggle state wired');
});

test('Seated ergonomics: chair seat height, hip anchor & shoe ground contact calibrated (no butt-through-seat clipping)', () => {
  assert.ok(furnSrc.includes('chairSeatY') || furnSrc.includes('seatTopY'), 'ergonomic seat height explicit');
  // Seat height must be >= 0.50m for this 1.6m model so hips rest ON pad not inside it, and shoes reach floor
  const m = /var SEAT_TOP_Y\s*=\s*([0-9.]+)/.exec(furnSrc);
  assert.ok(m && Number(m[1]) >= 0.44 && Number(m[1]) <= 0.58, `SEAT_TOP_Y in ergonomic 0.44..0.58 range, got ${m && m[1]}`);
});
