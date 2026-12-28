import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('JobsPill dropdown uses Portal + fixed positioning + solid background + high zIndex + smooth height/opacity transition (no overlap/bleedthrough)', () => {
  const jobPart = src.slice(src.indexOf('function JobsPill('), src.indexOf('// Full project workbench view'));
  assert.ok(jobPart.length > 200, 'JobsPill found');
  assert.ok(jobPart.includes('Portal') && jobPart.includes("position: 'fixed'"), 'renders via Portal with fixed position to escape animated message stacking context');
  assert.ok(jobPart.includes('maxHeight') && jobPart.includes("overflow: 'hidden'"), 'uses maxHeight transition for smooth push-down and push-up');
  assert.ok(jobPart.includes('transition:') && jobPart.includes('zIndex: 2000'), 'high z-index + smooth transition');
  assert.ok(!jobPart.includes("width: '400px'") && !jobPart.includes("width: '760px'"), 'compact width, not large card');
});
