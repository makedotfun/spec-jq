// L81-literal-text: turns LiteralNumber on, carries literals through L81's carriers, and writes them by text in
// tojson, tostring, string interpolation, @text, and @json.

import { dump } from '../core/dump.js';
import { JqError } from '../core/errors.js';
import { carried, evaluate } from '../core/eval.js';
import { LiteralNumber, carryInput, enableLiterals, noteContainer, plain } from '../core/literal.js';
import { bindPatterns } from '../core/patterns.js';
import { builtinOf, keysOf, refine } from '../core/registry.js';
import { isObject } from '../core/value.js';
import { indexIdentityString, indexValue } from '../eval/access.js';
import { renderText } from '../eval/basics.js';
import { callDefinition } from '../eval/call.js';
import { decimalText, literalFromText, literalOf, parseDecimal } from './literal-text/decimal.js';

export { parseDecimal, decimalText, literalOf };

function importInputNumber(x) {
  if (!Number.isFinite(x)) return x;
  // A safe integer's decimal text is exactly String(x): its double is exact, its digits need no
  // rounding to 17 significant figures, and decNumber's to-scientific-string of a plain integer
  // text is that same text. So build the literal directly and skip the serialize/parse/format
  // round trip the general path pays for every input number.
  if (Number.isSafeInteger(x)) {
    return new LiteralNumber(x, Object.is(x, -0) ? '-0' : String(x));
  }
  const text = Object.is(x, -0) ? '-0' : JSON.stringify(x);
  return literalOf(parseDecimal(text));
}

enableLiterals(importInputNumber);

const nodeCache = new WeakMap();
function wrapCached(node, build) {
  let out = nodeCache.get(node);
  if (out === undefined) {
    out = build(node);
    nodeCache.set(node, out);
  }
  return out;
}

refine('prefix', 'number', (orig) => (p, token) => {
  const node = orig(p, token);
  return { ...node, value: literalFromText(token.text) };
});

for (const kind of [
  'Identity', 'Literal', 'Pipe', 'Comma', 'Template', 'Var', 'Bind', 'Index', 'Iterate',
  'ArrayCons', 'ObjectCons', 'If', 'Alternative', 'Try', 'Reduce', 'Foreach', 'Label',
  'FuncDef', 'Call', 'Format',
]) {
  carryInput(kind);
}

refine('node', 'Pipe', (orig) => (node, input, env) => (
  orig(wrapCached(node, (n) => ({ ...n, left: carried(n.left), right: carried(n.right) })), input, env)
));

refine('node', 'Comma', (orig) => (node, input, env) => (
  orig(wrapCached(node, (n) => ({ ...n, left: carried(n.left), right: carried(n.right) })), input, env)
));

refine('node', 'Template', (orig) => (node, input, env) => (
  orig(
    wrapCached(node, (n) => ({
      ...n,
      parts: n.parts.map((part) => (typeof part === 'string' ? part : carried(part))),
    })),
    input,
    env,
  )
));

refine('node', 'Bind', () => function* bindCarried(node, input, env) {
  const singleVar = node.patterns.length === 1 && node.patterns[0].kind === 'VarPattern';
  const srcNode = singleVar ? carried(node.source) : node.source;
  const bodyNode = carried(node.body);
  for (const val of evaluate(srcNode, input, env)) {
    if (singleVar) {
      yield* evaluate(bodyNode, input, env.withVar(node.patterns[0].name, val));
    } else {
      yield* bindPatterns(node.patterns, val, env, (bound) => evaluate(bodyNode, input, bound));
    }
  }
});

refine('node', 'Index', () => function* indexCarried(node, input, env) {
  // Fast path for `.name` and `."name"`: the key is one literal string and the target is the
  // identity, so the key evaluation yields exactly that string once and the target evaluation
  // yields the input itself once. Go straight to indexValue on the input, with the same
  // optional-error handling as the general path below.
  if (node.target.kind === 'Identity' && node.key.kind === 'Literal' && typeof node.key.value === 'string') {
    yield* indexIdentityString(node, input);
    return;
  }
  const targetNode = carried(node.target);
  for (const key of evaluate(node.key, input, env)) {
    for (const target of evaluate(targetNode, input, env)) {
      const usePlain = Array.isArray(key) || isObject(key);
      let out;
      try {
        out = indexValue(usePlain ? plain(target) : target, key);
      } catch (err) {
        if (node.optional && err instanceof JqError) continue;
        throw err;
      }
      yield out;
    }
  }
});

refine('node', 'Iterate', (orig) => (node, input, env) => (
  orig(wrapCached(node, (n) => ({ ...n, target: carried(n.target) })), input, env)
));

refine('node', 'ArrayCons', () => function* arrayCarried(node, input, env) {
  if (node.body === null) {
    yield [];
    return;
  }
  yield noteContainer(Array.from(evaluate(carried(node.body), input, env)));
});

refine('node', 'ObjectCons', (orig) => function* objectCarried(node, input, env) {
  const wrapped = wrapCached(node, (n) => ({
    ...n,
    entries: n.entries.map((entry) => {
      const shorthand = entry.value.kind === 'Index' && entry.value.key === entry.key;
      return shorthand ? entry : { key: entry.key, value: carried(entry.value) };
    }),
  }));
  for (const obj of orig(wrapped, input, env)) yield noteContainer(obj);
});

refine('node', 'If', (orig) => (node, input, env) => (
  orig(
    wrapCached(node, (n) => ({
      ...n,
      then: carried(n.then),
      else: n.else === null ? null : carried(n.else),
    })),
    input,
    env,
  )
));

refine('node', 'Alternative', (orig) => (node, input, env) => (
  orig(wrapCached(node, (n) => ({ ...n, left: carried(n.left), right: carried(n.right) })), input, env)
));

refine('node', 'Try', (orig) => (node, input, env) => (
  orig(
    wrapCached(node, (n) => ({
      ...n,
      body: carried(n.body),
      handler: n.handler === null ? null : carried(n.handler),
    })),
    input,
    env,
  )
));

function wrapLoopNode(n) {
  const singleVar = n.patterns.length === 1 && n.patterns[0].kind === 'VarPattern';
  const out = {
    ...n,
    source: singleVar ? carried(n.source) : n.source,
    init: carried(n.init),
    update: carried(n.update),
  };
  if (n.kind === 'Foreach' && n.extract !== null) out.extract = carried(n.extract);
  return out;
}

refine('node', 'Reduce', (orig) => (node, input, env) => orig(wrapCached(node, wrapLoopNode), input, env));
refine('node', 'Foreach', (orig) => (node, input, env) => orig(wrapCached(node, wrapLoopNode), input, env));
refine('node', 'Label', (orig) => (node, input, env) => (
  orig(wrapCached(node, (n) => ({ ...n, body: carried(n.body) })), input, env)
));
refine('node', 'FuncDef', (orig) => (node, input, env) => (
  orig(wrapCached(node, (n) => ({ ...n, rest: carried(n.rest) })), input, env)
));

refine('node', 'Call', (orig) => function* callCarried(node, input, env) {
  const def = env.getFunc(node.name, node.args.length);
  if (def !== undefined) {
    yield* callDefinition(def, node.args, input, env, (bEnv) => evaluate(carried(def.body), input, bEnv));
    return;
  }
  const builtin = builtinOf(node.name, node.args.length);
  if (builtin !== undefined && builtin.body !== undefined) {
    yield* orig(node, plain(input), env);
    return;
  }
  yield* orig(node, input, env);
});

const UNSHIMMED_BUILTINS = new Set(['tojson/0', 'tostring/0', 'format/1']);
for (const key of keysOf('builtin')) {
  if (UNSHIMMED_BUILTINS.has(key)) continue;
  refine('builtin', key, (orig) => {
    if (orig.fn !== undefined) {
      return { ...orig, fn: (v, ...args) => orig.fn(plain(v), ...args) };
    }
    if (orig.gen !== undefined) {
      return { ...orig, gen: (v, args, env) => orig.gen(plain(v), args, env) };
    }
    return orig;
  });
}

refine('builtin', 'tojson/0', () => ({ name: 'tojson', arity: 0, fn: dump }));
refine('builtin', 'tostring/0', () => ({ name: 'tostring', arity: 0, fn: renderText }));

const UNSHIMMED_FORMATS = new Set(['text', 'json']);
for (const key of keysOf('format')) {
  if (UNSHIMMED_FORMATS.has(key)) continue;
  refine('format', key, (orig) => (v) => orig(plain(v)));
}

refine('format', 'text', () => renderText);
refine('format', 'json', () => dump);

// Constant-folding in L08-collections calls operatorOf() directly on Literal nodes; shield operators with plain().
for (const op of keysOf('operator')) {
  refine('operator', op, (orig) => (a, b) => orig(plain(a), plain(b)));
}
