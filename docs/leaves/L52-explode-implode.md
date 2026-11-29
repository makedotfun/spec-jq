# L52-explode-implode

`src/builtins/explode-implode.js` — the builtins `explode/0` and `implode/0`. Weight 2, layer builtins;
parents L12-call and L15-try, both landed. Claim group G06-codepoints, with L53-ascii-case.

## What it does

jq's own behaviour (`src/builtin.c` at tag jq-1.8.2), carried out directly:

- **explode** reads a string as the array of its Unicode code points. The walk is by code point, never by
  UTF-16 unit, so an astral character is one entry. Strings in this tree are well-formed — no lone
  surrogate ever reaches a builtin (DESIGN.md "Values": the input import reads one as U+FFFD) — so explode
  has no invalid-input case of its own. A non-string input raises jq's plain message string
  `explode input must be a string` (not the type-error shape).
- **implode** writes an array of numbers back as a string. Each number is truncated toward zero to an
  integer first (`1.9` names U+0001, `-0.5` names U+0000). A number that names no code point — negative,
  past U+10FFFF, or a surrogate U+D800..U+DFFF — is written as U+FFFD, never an error; this is the
  behaviour jq's own test suite pins (`tests/jq.test:2403`, the public example ex1 here). A non-array
  input raises `implode input must be an array`; a non-numeric element raises the type-error shape,
  `<type> (<value>) can't be imploded, unicode codepoint needs to be numeric`.

Both functions are exported: L53-ascii-case's maps are defined through them, as jq defines them in
`src/builtin.jq`.

## Verification

- Public examples (`examples/L52-explode-implode.json`, 2 cases): 2/2 through `tools/run.mjs` in this
  tree, no overlays needed.
- Differential battery against `/usr/bin/jq`: 56 filters shared with L53 (explode/implode over BMP and
  astral strings, control characters, every invalid-codepoint class, truncation, round trips
  `explode|implode` and `implode|explode`, and every error shape, outputs and error values compared) —
  56/56 byte-identical. The local binary is jq 1.7 while the reference is 1.8.2; the one behaviour where
  that could matter, implode's U+FFFD substitution, is confirmed for 1.8.2 by the in-tree example taken
  from its own test suite.
- Regression: the example sets of L04, L12, L15, L18 and L19 (49 cases) give byte-identical pass/fail
  sets with this leaf in place and with its stub restored (27/49 both ways; every failure is another
  unlanded leaf's stub in this checkout). Zero regressions from this leaf.
