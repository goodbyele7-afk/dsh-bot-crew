import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildRosterTable, canonicalBotAlias, resolveMemberTarget, estimateRemainingSeconds } from '../lib/member-names.js';

const members = [
  { id: 'b1', name: 'DeepSeek', brand: 'deepseek', model: 'deepseek-v4.1-flash' },
  { id: 'b2', name: 'Kimi', brand: 'kimi', model: 'kimi-k3.2-flash' },
  { id: 'b3', name: 'Claude', brand: 'claude', model: 'claude-sonnet-5-5' },
  { id: 'b4', name: '小克', brand: 'custom', model: 'gpt-6' },
];

test('buildRosterTable lists exact nickname, canonical call-sign, brand and model so bots know exact names', () => {
  const table = buildRosterTable(members);
  for (const m of members) assert.ok(table.includes(m.name), `includes name ${m.name}`);
  assert.ok(table.includes('准确称呼') || table.includes('规范称呼'), 'instructs exact address rule');
});

test('resolveMemberTarget resolves aliases, brand/model nicknames, suffixes like @Kimi_前端, never mismatches Claude vs Claude-Code', () => {
  assert.equal(resolveMemberTarget('kimi', members)?.id, 'b2');
  assert.equal(resolveMemberTarget('@Kimi（前端）', members)?.id, 'b2');
  assert.equal(resolveMemberTarget('claude-sonnet-5-5', members)?.id, 'b3');
  assert.equal(resolveMemberTarget('小克', members)?.id, 'b4');
  // Ambiguous short prefix with 2 Claudes -> null (never wrong person)
  const twoClaudes = [...members, { id: 'b5', name: 'Claude-Code', brand: 'claude', model: 'claude' }];
  assert.equal(resolveMemberTarget('Claude', twoClaudes)?.id, 'b3', 'exact name wins over substring');
  assert.equal(resolveMemberTarget('Clau', twoClaudes), null, 'ambiguous prefix returns null rather than wrong bot');
});

test('estimateRemainingSeconds estimates time left for write streaming based on generated chars and elapsed ms', () => {
  // 60 chars/sec typical write speed, target file ~3000 chars, 1800 chars generated in 30s -> ~20s left
  const est = estimateRemainingSeconds({ writtenChars: 1800, expectedChars: 3000, elapsedMs: 30000 });
  assert.ok(est >= 8 && est <= 40, `reasonable remaining seconds estimate: ${est}`);
});
