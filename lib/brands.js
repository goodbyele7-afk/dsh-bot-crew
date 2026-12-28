import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ICON_DIR = path.resolve(HERE, '..', 'assets', 'icons');

// Official brand SVGs sourced from @lobehub/icons-static-svg (MIT), verified <title> tags:
// gemini -> Gemini, grok -> Grok, chatgpt -> OpenAI (ChatGPT knot mark),
// claude -> Claude, deepseek -> DeepSeek, kimi -> Kimi, qwen -> Qwen.
const BRAND_DEFS = [
  { id: 'gemini', label: 'Gemini', color: '#3186FF', file: 'gemini.svg', match: ['gemini'] },
  { id: 'grok', label: 'Grok', color: '#111111', file: 'grok.svg', match: ['grok', 'xai'] },
  { id: 'chatgpt', label: 'ChatGPT', color: '#10A37F', file: 'chatgpt.svg', match: ['gpt', 'openai', 'chatgpt', 'codex', 'o1', 'o3', 'o4'] },
  { id: 'claude', label: 'Claude', color: '#D97757', file: 'claude.svg', match: ['claude', 'anthropic', 'sonnet', 'opus', 'haiku'] },
  { id: 'deepseek', label: 'DeepSeek', color: '#4D6BFE', file: 'deepseek.svg', match: ['deepseek', 'deepseek-chat', 'deepseek-reasoner'] },
  { id: 'kimi', label: 'Kimi', color: '#1783FF', file: 'kimi.svg', match: ['kimi', 'moonshot'] },
  { id: 'qwen', label: 'Qwen', color: '#082DFF', file: 'qwen.svg', match: ['qwen', 'qianwen', 'tongyi', 'qwq'] },
];

function readSvgClean(file) {
  try {
    const raw = fs.readFileSync(path.join(ICON_DIR, file), 'utf8');
    // Safety: strip scripts/event handlers even though these are bundled local files
    return raw.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
  } catch {
    return `<svg width="1em" height="1em" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="9" fill="#888"/></svg>`;
  }
}

export const BRANDS = Object.freeze(
  BRAND_DEFS.map((b) => Object.freeze({
    id: b.id,
    label: b.label,
    color: b.color,
    match: b.match,
    svg: readSvgClean(b.file),
  })),
);

export const BRAND_MAP = Object.freeze(Object.fromEntries(BRANDS.map((b) => [b.id, b])));

export function isBrandId(id) {
  return Object.prototype.hasOwnProperty.call(BRAND_MAP, String(id || ''));
}

/**
 * Infer a brand from a provider/model route string (for auto-icon on custom bots).
 * @returns brand id or '' if none matches
 */
export function inferBrandFromRoute(provider, model) {
  const text = `${provider || ''} ${model || ''}`.toLowerCase();
  // Specific brands checked before generic keywords to avoid false matches
  const order = ['gemini', 'grok', 'claude', 'deepseek', 'kimi', 'qwen', 'chatgpt'];
  for (const id of order) {
    const def = BRAND_MAP[id];
    if (def.match.some((m) => text.includes(m))) return id;
  }
  return '';
}
