// Zero-dependency tool compiler producing a DSH register-compatible definition
// (avoids importing '@deepseek-ai/dsh-tools' from link-mounted plugin paths).

function compileProp(prop, name) {
  if (!prop || typeof prop !== 'object') throw new Error(`Invalid parameter spec for "${name}"`);
  const out = { type: prop.type };
  if (prop.description) out.description = String(prop.description);
  if (prop.type === 'array' && prop.items) out.items = compileProp(prop.items, `${name}[]`);
  return out;
}

function validatePropType(prop, val, name) {
  const t = prop.type;
  if (t === 'string' && typeof val !== 'string') return `"${name}" must be a string`;
  if ((t === 'number' || t === 'integer') && (typeof val !== 'number' || !Number.isFinite(val))) return `"${name}" must be a number`;
  if (t === 'boolean' && typeof val !== 'boolean') return `"${name}" must be a boolean`;
  if (t === 'array') {
    if (!Array.isArray(val)) return `"${name}" must be an array`;
    if (prop.items) {
      for (let i = 0; i < val.length; i++) {
        const subErr = validatePropType(prop.items, val[i], `${name}[${i}]`);
        if (subErr) return subErr;
      }
    }
  }
  return null;
}

export function compileCollabTool(rawDef) {
  const properties = {};
  const required = [];
  for (const [k, spec] of Object.entries(rawDef.parameters || {})) {
    properties[k] = compileProp(spec, k);
    if (spec.required === true) required.push(k);
  }
  const parameters = { type: 'object', properties, ...(required.length ? { required } : {}) };

  return {
    name: rawDef.name,
    description: rawDef.description || '',
    parameters,
    isConcurrencySafe: () => false,
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value ?? {}, null, 2) }],
    },
    async execute(args, exec) {
      const input = args && typeof args === 'object' ? args : {};
      for (const k of required) {
        if (input[k] === undefined || input[k] === null || (typeof input[k] === 'string' && input[k].trim() === '')) {
          throw new Error(`Invalid arguments for ${rawDef.name}: missing required parameter "${k}"`);
        }
      }
      for (const [k, spec] of Object.entries(rawDef.parameters || {})) {
        if (input[k] !== undefined && input[k] !== null) {
          const err = validatePropType(spec, input[k], k);
          if (err) throw new Error(`Invalid arguments for ${rawDef.name}: ${err}`);
        }
      }
      return rawDef.execute(input, exec);
    },
  };
}
