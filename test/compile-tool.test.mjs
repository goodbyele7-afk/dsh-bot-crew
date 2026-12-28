import test from 'node:test';
import assert from 'node:assert/strict';
import { compileCollabTool } from '../lib/compile-tool.js';

test('compileCollabTool produces native DSH register-compatible tool with JSON Schema params and validation', async () => {
  const raw = {
    name: 'crew_handoff',
    description: 'handoff task',
    parameters: {
      to: { type: 'string', required: true, description: 'Teammate name' },
      files: { type: 'array', items: { type: 'string' }, description: 'Files' },
    },
    execute: async (args) => ({ ok: true, echo: args.to }),
  };
  const tool = compileCollabTool(raw);
  assert.equal(tool.name, 'crew_handoff');
  assert.equal(typeof tool.execute, 'function');
  assert.equal(typeof tool.output.render, 'function');
  assert.deepEqual(tool.output.schema, { type: 'object' });
  assert.equal(tool.parameters.type, 'object');
  assert.deepEqual(tool.parameters.required, ['to']);
  assert.equal(tool.parameters.properties.files.items.type, 'string');

  const okRes = await tool.execute({ to: 'Kimi' }, {});
  assert.deepEqual(okRes, { ok: true, echo: 'Kimi' });
  const rendered = tool.output.render({ to: 'Kimi' }, okRes);
  assert.ok(Array.isArray(rendered) && rendered[0].type === 'text');

  // Invalid args (missing required) reject with error instead of calling user execute
  await assert.rejects(() => tool.execute({}, {}), /invalid|required|Invalid/i);
  await assert.rejects(() => tool.execute({ to: 123 }, {}), /invalid|type|string/i);
});
