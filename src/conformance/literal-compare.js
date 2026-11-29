// L83-literal-compare: `==`, `!=`, `<`, `<=`, `>`, `>=` compare two literals as decimals,
// at any depth inside arrays and objects, while any other pair compares as before.

import { carried, evaluate } from '../core/eval.js';
import { carryInput, holdsLiterals, isLiteral, plain } from '../core/literal.js';
import { refine } from '../core/registry.js';
import { hasKey, isObject } from '../core/value.js';
import { compare, compareStrings, equals } from '../eval/compare.js';
import { parseDecimal } from './literal-text.js';

function hasAnyLiteral(val) {
  return isLiteral(val) || holdsLiterals(val);
}

// A LiteralNumber is frozen, so everything compareLiterals derives from its text is fixed for
// the life of the object. Cache that derivation per object instead of re-parsing both operands'
// decimal text on every comparison (a `select(.price > 100)` over a thousand records otherwise
// re-parses the same two texts a thousand times).
const decimalInfoCache = new WeakMap();

function decimalInfo(literal) {
  let info = decimalInfoCache.get(literal);
  if (info === undefined) {
    const parsed = parseDecimal(literal.text);
    info = {
      sign: parsed.sign,
      zero: parsed.digits === '0',
      adj: parsed.exponent + parsed.digits.length - 1,
      norm: parsed.digits.replace(/0+$/, ''),
    };
    decimalInfoCache.set(literal, info);
  }
  return info;
}

function compareLiterals(left, right) {
  const da = decimalInfo(left);
  const db = decimalInfo(right);
  if (da.zero && db.zero) return 0;
  if (da.zero) return -db.sign;
  if (db.zero) return da.sign;
  if (da.sign !== db.sign) return da.sign;
  if (da.adj !== db.adj) return da.adj < db.adj ? -da.sign : da.sign;
  if (da.norm === db.norm) return 0;
  return da.norm < db.norm ? -da.sign : da.sign;
}

function literalEqual(a, b) {
  if (isLiteral(a) && isLiteral(b)) return compareLiterals(a, b) === 0;
  if (!hasAnyLiteral(a) || !hasAnyLiteral(b)) return equals(plain(a), plain(b));
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => literalEqual(item, b[i]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length
      && keys.every((k) => hasKey(b, k) && literalEqual(a[k], b[k]));
  }
  return equals(plain(a), plain(b));
}

function literalOrder(a, b) {
  if (isLiteral(a) && isLiteral(b)) return compareLiterals(a, b);
  if (!hasAnyLiteral(a) || !hasAnyLiteral(b)) return compare(plain(a), plain(b));
  if (Array.isArray(a) && Array.isArray(b)) {
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i += 1) {
      const diff = literalOrder(a[i], b[i]);
      if (diff !== 0) return diff;
    }
    return a.length - b.length;
  }
  if (isObject(a) && isObject(b)) {
    const keysA = Object.keys(a).sort(compareStrings);
    const keysB = Object.keys(b).sort(compareStrings);
    const keyDiff = compare(keysA, keysB);
    if (keyDiff !== 0) return keyDiff;
    for (const k of keysA) {
      const valDiff = literalOrder(a[k], b[k]);
      if (valDiff !== 0) return valDiff;
    }
    return 0;
  }
  return compare(plain(a), plain(b));
}

const COMPARE_FNS = new Map([
  ['==', (a, b) => literalEqual(a, b)],
  ['!=', (a, b) => !literalEqual(a, b)],
  ['<', (a, b) => literalOrder(a, b) < 0],
  ['<=', (a, b) => literalOrder(a, b) <= 0],
  ['>', (a, b) => literalOrder(a, b) > 0],
  ['>=', (a, b) => literalOrder(a, b) >= 0],
]);

carryInput('Binary');
refine('node', 'Binary', (prev) => function* evalCompareBinary(node, input, env) {
  const cmp = COMPARE_FNS.get(node.op);
  if (cmp === undefined) {
    yield* prev(node, input, env);
    return;
  }
  const leftNode = carried(node.left);
  const rightNode = carried(node.right);
  for (const right of evaluate(rightNode, input, env)) {
    for (const left of evaluate(leftNode, input, env)) yield cmp(left, right);
  }
});
