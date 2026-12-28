import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('Sidebar title and group title are inline-editable and emoji-free in headers', () => {
  // Panel title inline edit with persistence key
  assert.ok(src.includes('bot-crew:panelTitle'), 'custom panel title persisted in localStorage');
  assert.ok(src.includes('function EditableTitle('), 'EditableTitle component exists');
  assert.ok(src.includes('panel-title-input') || src.includes('bc-title-input'), 'inline title input class rendered');
  // Group name inline edit posts group-update
  assert.ok(/EditableTitle, \{[^}]*kind: 'group'|group-update/.test(src), 'group title edits save via group-update');
  // Emojis removed from sidebar title & header chips & empty state
  assert.ok(!src.includes("h('span', null, '🤖')"), 'no 🤖 emoji in sidebar header');
  assert.ok(!src.includes('🤖👥'), 'no 🤖👥 big emoji in empty state');
  assert.ok(!src.includes('`⚙ 群设置`') && !src.includes("'⚙ 群设置'"), 'no ⚙ emoji prefix on 群设置 chip');
  assert.ok(!src.includes('💬 群聊'), 'no 💬 emoji prefix on 群聊 chip');
});
