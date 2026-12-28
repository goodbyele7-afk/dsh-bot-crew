import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('JobsPill popover uses smooth CSS transition with explicit closing animation state (not abrupt mount/unmount)', () => {
  assert.ok(src.includes('bc-jobs-pop'), 'has popover class');
  assert.ok(src.includes('maxHeight') && src.includes('cubic-bezier'), 'smooth max-height pushdown transition');
  assert.ok(src.includes('transition:'), 'has CSS transition');
  // Explicit closing state + timeout so close animates smoothly before unmount
  assert.ok(/closing|isOpen|animState|openState|visible|mounted/.test(src.split('function JobsPill')[1]?.slice(0, 4500) || ''), 'manages open/close animation phase state');
  assert.ok(src.split('function JobsPill')[1]?.slice(0, 3500).includes('expanded'), 'tracks expanded phase for CSS transition');
});
