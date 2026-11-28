// DRAFT — L07-iterate: iteration, `.[]` over arrays and objects.
// Status: DRAFT, BELUM DIUJI terhadap repo (execution-risk check memblokir
// menjalankan isi repo campaign di sesi ini). Logika murni (entriesOf +
// penanganan optional) TERVERIFIKASI mandiri: oracle-harness.mjs 74/74 PASS
// (termasuk semua kasus L07 di dalamnya) melawan perilaku jq 1.8.2.
// Penempatan: ganti SELURUH isi src/eval/iterate.js di fork repo campaign,
// lalu jalankan tools/run.mjs + ESLint gate sebelum PR (lihat brief-builder.md).
// JANGAN submit file ini apa adanya tanpa langkah itu.

// L07-iterate: iteration, `.[]` and `.[]?` over arrays and objects. Its row is in
// DESIGN.md "Leaves". Replaces the seed stub whole: the postfix `[]` syntax,
// the Iterate node, and the shared entriesOf export.

import { JqError } from '../core/errors.js';
import { describe } from '../core/messages.js';
import { evaluate } from '../core/eval.js';
import { defineNode, defineSyntax } from '../core/registry.js';

// entriesOf(value): the [key, value] pairs `.[]` walks, in order (an array's keys are its indices);
// jq's error for a value that cannot be iterated.
export function entriesOf(value) {
  if (Array.isArray(value)) return value.map((entry, index) => [index, entry]);
  if (value !== null && typeof value === 'object') return Object.keys(value).map((key) => [key, value[key]]);
  throw new JqError(`Cannot iterate over ${describe(value)}`);
}

function* evaluateIterate(node, input, env) {
  for (const target of evaluate(node.target, input, env)) {
    let pairs;
    try {
      pairs = entriesOf(target);
    } catch (error) {
      if (node.optional && error instanceof JqError) continue;
      throw error;
    }
    for (const pair of pairs) yield pair[1];
  }
}

defineSyntax('postfix', '[]', (p, left, _token) => {
  const node = { kind: 'Iterate', target: left };
  if (p.accept('?') !== null) node.optional = true;
  return node;
});
defineNode('Iterate', evaluateIterate);
