import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BOT_SPECS, OFFICIAL_PERSONAS } from '../lib/presets.js';
import { CrewStore } from '../lib/store.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('all 7 bots have rich, distinct official-flavor personas matching their real brand style', () => {
  assert.equal(Object.keys(OFFICIAL_PERSONAS).length, 7);
  const gem = OFFICIAL_PERSONAS.gemini;
  const grok = OFFICIAL_PERSONAS.grok;
  const gpt = OFFICIAL_PERSONAS.chatgpt;
  const claude = OFFICIAL_PERSONAS.claude;
  const ds = OFFICIAL_PERSONAS.deepseek;
  const kimi = OFFICIAL_PERSONAS.kimi;
  const qwen = OFFICIAL_PERSONAS.qwen;

  // Each persona must have meaningful length and brand-specific signature style instructions (not 1-liner generic fluff)
  for (const [k, p] of Object.entries(OFFICIAL_PERSONAS)) {
    assert.ok(p.length >= 160, `${k} official persona has rich detail (got ${p.length})`);
  }
  // Signature traits
  assert.ok(/Google|Gemini/.test(gem) && /简洁|结构|清晰|直接/.test(gem));
  assert.ok(/xAI|Grok/.test(grok) && /幽默|吐槽|直率|不端着|犀利/.test(grok));
  assert.ok(/OpenAI|ChatGPT/.test(gpt) && /友好|温暖|步骤|鼓励|条理/.test(gpt));
  assert.ok(/Anthropic|Claude/.test(claude) && /诚实|分寸|细腻|不确定|严谨/.test(claude));
  assert.ok(/深度求索|DeepSeek/.test(ds) && /推理|逻辑|第一性|极客|直率/.test(ds));
  assert.ok(/月之暗面|Kimi|Moonshot/.test(kimi) && /长文|轻快|抓重点|亲切|网感/.test(kimi));
  assert.ok(/通义千问|Qwen|阿里/.test(qwen) && /中文|务实|全能|稳健|接地气/.test(qwen));

  // All 7 persona strings must be distinct
  const set = new Set(DEFAULT_BOT_SPECS.map((s) => s.persona));
  assert.equal(set.size, 7);
});

test('store seeding marks officialPersonaApplied and migration upgrades only bots still using legacy template personas (preserves user-customized)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-offp-'));
  const store = new CrewStore({ dataDir: dir });
  store.seedDefaultBots([{ provider: 'google', id: 'gemini-4-hydrogen' }]);
  const gem = store.getBot('bot-gemini');
  assert.equal(gem.persona, OFFICIAL_PERSONAS.gemini, 'seeded bot gets official persona');
  assert.equal(gem.officialPersonaApplied, true);

  // Simulate user customizing Claude persona + legacy Grok/Gemini left on old short template
  store.updateBot('bot-claude', { persona: '用户自己写的专属人设，绝不能覆盖！' });
  store.updateBot('bot-qwen', { officialPersonaApplied: false, persona: '你是 Qwen（通义千问，阿里云）。能力全面均衡，精通中文语境、代码编写、多语言翻译与工具调用。性格务实稳健，接活干脆，产出质量稳定，在群里既能出主意也能踏踏实实干具体活。' });

  const changed = store.migrateLegacyPersonas();
  assert.ok(changed.includes('bot-qwen'), 'legacy unedited bot upgraded');
  assert.ok(!changed.includes('bot-claude'), 'user-customized bot untouched');
  assert.equal(store.getBot('bot-qwen').persona, OFFICIAL_PERSONAS.qwen);
  assert.equal(store.getBot('bot-claude').persona, '用户自己写的专属人设，绝不能覆盖！');
});

