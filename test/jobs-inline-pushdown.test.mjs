import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('JobsPill dropdown renders INLINE right below capsule (no fixed floating overlay, no Portal) with height/pushdown transition', () => {
  const jobPart = src.slice(src.indexOf('function JobsPill('), src.indexOf('// Full project workbench view'));
  assert.ok(jobPart.length > 200, 'JobsPill found');
  assert.ok(!jobPart.includes('position: \'fixed\'') && !jobPart.includes("position: 'fixed'") && !jobPart.includes('h(Portal, null, popNode)'), 'JobsPill no longer uses fixed floating Portal card');
  // Uses maxHeight or height transition for smooth pushdown
  assert.ok(jobPart.includes('maxHeight') && jobPart.includes('overflow: \'hidden\'') || jobPart.includes('height:'), 'uses height/maxHeight transition for pushdown');
  assert.ok(jobPart.includes('transition:') || jobPart.includes('max-height'), 'smooth transition on dropdown container');
  // Compact width (around 260-300px, not 400px)
  assert.ok(!jobPart.includes("width: '400px'") && !jobPart.includes("width: '760px'"), 'compact width, not large card');
});
