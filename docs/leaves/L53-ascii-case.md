# L53-ascii-case

`src/builtins/ascii-case.js` — the builtins `ascii_downcase/0` and `ascii_upcase/0`. Weight 1, layer
builtins; parents L12-call and L15-try, both landed. Claim group G06-codepoints, with L52-explode-implode.

## What it does

jq defines both maps through explode and implode (`src/builtin.jq` at tag jq-1.8.2): `ascii_downcase` is
explode, add 32 to every code point from A (65) to Z (90), implode; `ascii_upcase` is explode, take 32
from every code point from a (97) to z (122), implode. This leaf carries out those definitions literally,
over L52's exported `explodeString` and `implodeArray`. Two consequences fall out of the definition
rather than being special-cased here:

- Only the ASCII letters ever move. A non-ASCII letter — `À`, `é`, `ß`, `İ`, `Σ`, `ſ` — keeps its case,
  and an astral character passes through whole.
- A non-string input raises explode's own error, `explode input must be a string`, exactly as in jq,
  where the definition routes the input through explode first.

## Verification

- Public examples (`examples/L53-ascii-case.json`, 1 case): 1/1 through `tools/run.mjs` in this tree, no
  overlays needed.
- Differential battery against `/usr/bin/jq`: 56 filters shared with L52 (both maps over the full ASCII
  alphabet, mixed text, non-ASCII letters that must not move, astral characters, the empty string,
  compositions of the two maps, and every error shape, outputs and error values compared) — 56/56
  byte-identical. The local binary is jq 1.7 while the reference is 1.8.2; nothing in these two maps is
  known to differ between them.
- Regression: the example sets of L04, L12, L15, L18 and L19 (49 cases) give byte-identical pass/fail
  sets with this group in place and with its stubs restored (27/49 both ways; every failure is another
  unlanded leaf's stub in this checkout). Zero regressions from this leaf.
