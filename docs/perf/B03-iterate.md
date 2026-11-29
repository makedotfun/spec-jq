# B03-iterate: remove repeated work from the iteration hot path

Claim: a speed-up on family **B03-iterate** (iteration, `select` and `map` over a big array).
No answer changes: every change below only removes work whose result was already determined,
and the family's records on the changed tree are byte for byte the head's.

## What changed

- `src/conformance/literal-text.js` — importing an input number no longer pays a
  serialize / decimal-parse / re-format round trip for a safe integer: its decimal text is
  exactly `String(x)`, its double is exact, and decNumber's scientific form of a plain integer
  text is that same text, so the literal is built directly. Other numbers keep the general path.
- `src/conformance/literal-text.js` and `src/conformance/literal-messages.js`, with the shared
  case factored into `indexIdentityString` in `src/eval/access.js` — `.name` and `."name"`
  index straight into the input when the target is the identity and the key is a literal
  string, instead of evaluating the key, rebuilding the node and walking two extra generator
  layers. Optional (`?`) error handling and the "Cannot index" message are the same.
- `src/conformance/literal-compare.js` — the decimal facts a comparison derives from a
  literal's text (sign, zero, adjusted exponent, normalised digits) are cached per literal
  object in a `WeakMap`. A literal is frozen, so the cached facts cannot go stale; a
  `select(.price > 100)` over a thousand records no longer re-parses the same texts per record.
- `src/eval/iterate.js` — `.[]` over an object walks `Object.values` directly instead of
  building a `[key, value]` pair array whose keys are then all dropped. `entriesOf` is
  unchanged for the callers that need the keys.
- `src/core/literal.js` — `noteContainer` scans members in place and stops at the first one
  holding a literal, instead of allocating an `Object.values` array (plus a `.some` callback
  chain) for every container the program constructs.
- `src/core/value.js` — `fromJS` imports an array with a plain loop instead of
  `Array.from(x, fromJS)`, whose mapping-callback form is slower per element on the one path
  every run takes.
- `src/core/eval.js` — the evaluator and carrier flag of a node kind are resolved once and
  cached by kind (the registry is frozen after load), instead of two registry lookups on
  every evaluation.

## Why it is faster on B03

B03's programs run `.[]`, `select` with comparisons, `map`, field access and slices over a
thousand records, so the per-record costs above — number import, decimal re-parsing, key
evaluation, pair allocation, container marking and registry lookup — are paid thousands of
times per instance. Each change removes one of those repeated costs without touching any
value, error or output.

## Verification done locally

- The repository's 444 example cases produce a result file identical to the head's.
- The B03 benchmark records (`tools/bench.mjs --records`) are identical to the head's on the
  seeds tried, and the other families' records checked (B01, B02, B05) are identical too.
- Repeated interleaved local runs of the house benchmark on B03 measure the changed tree
  roughly 1.2x the head's net CPU time; the house's own two-heat measurement decides.
