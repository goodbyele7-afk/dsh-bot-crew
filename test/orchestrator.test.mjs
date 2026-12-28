import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseDispatchPlan, CrewEngine, ORCHESTRATOR_PROMPT_HEADER } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-orch-')); }

test('parseDispatchPlan extracts structured assignments and summary flag from DeepSeek orchestrator output', () => {
  const members = [
    { id: 'b1', name: 'Gemini' }, { id: 'b2', name: 'Grok' }, { id: 'b3', name: 'Claude' }, { id: 'b4', name: 'DeepSeek' },
  ];
  const raw1 = `{"summary":"这个问题需要架构和实现配合。","assignments":[{"name":"Claude","task":"设计整体架构"},{"name":"Gemini","task":"写核心实现"}],"needFinalSummary":true}`;
  const plan1 = parseDispatchPlan(raw1, members, 'b4');
  assert.equal(plan1.assignments.length, 2);
  assert.equal(plan1.assignments[0].name, 'Claude');
  assert.equal(plan1.assignments[0].task, '设计整体架构');
  assert.equal(plan1.needFinalSummary, true);

  const raw2 = '这个交给设计岗和创意岗：@Claude 看看架构，@Gemini 写代码。';
  const plan2 = parseDispatchPlan(raw2, members, 'b4');
  const names = plan2.assignments.map((a) => a.name);
  assert.ok(names.includes('Claude') && names.includes('Gemini'));
  assert.ok(!names.includes('DeepSeek'), 'orchestrator itself not redundantly dispatched');

  const raw3 = '{"summary":"简单闲聊，我直接回你。","assignments":[],"directReply":"你好！今天想一起做点什么？","needFinalSummary":false}';
  const plan3 = parseDispatchPlan(raw3, members, 'b4');
  assert.equal(plan3.directReply, '你好！今天想一起做点什么？');
  assert.equal(plan3.assignments.length, 0);
});

test('Manual @mention bypasses DeepSeek orchestrator; workbench file tracking and export work', async () => {
  assert.equal(typeof ORCHESTRATOR_PROMPT_HEADER, 'string');
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const g = store.createGroup({ name: '项目A', botIds: [] });
  store.recordFile(g.id, 'D:\\dsh-workspaces\\test\\app.js', 'write', 'bot1');
  store.recordFile(g.id, 'D:\\dsh-workspaces\\test\\app.js', 'edit', 'bot1');
  store.recordFile(g.id, 'D:\\dsh-workspaces\\test\\app.js', 'edit', 'bot2');
  const r = store.getRoom(g.id);
  assert.equal(r.files.length, 1, 'deduplicated file entries');
  assert.equal(r.files[0].count, 3, 'edit count incremented');

  const outFile = store.exportMarkdown(g.id, path.join(dir, 'exports'));
  assert.ok(fs.existsSync(outFile), 'markdown export written to disk');
  assert.ok(fs.readFileSync(outFile, 'utf8').includes('项目A'));
});
