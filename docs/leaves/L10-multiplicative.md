# L10-multiplicative

`*`, `/` and `%`, with string repetition, string division and object deep merge. Its row is in DESIGN.md
"Leaves"; its parents are L06-access, and it registers the three operators through `defineOperator` and
exports `multiply`, `divide` and `modulo` for the leaves below it.

The value rules are jq-1.8.2's `binop_multiply`, `binop_divide` and `binop_mod` (`src/builtin.c`) and
`jv_string_repeat`, `jv_string_split` and `jvp_object_merge_recursive` (`src/jv.c`), ported from jq (MIT
licence). Every message below was checked against the reference behaviour, not guessed.

## `*`

- Number times number is the IEEE product: `0 * -5` is `-0`, `1e308 * 10` is infinite (printed as
  `1.7976931348623157e+308`, as `dump.js` writes it).
- String times number, either way round, repeats the string. The count is the number truncated toward zero:
  `"ab" * 2.5` is `"abab"`, `1.5 * "ab"` is `"ab"`. A negative count, or NaN, gives `null`, never an error:
  `"ab" * -1` is `null`. A count past `INT_MAX` is clamped to it, and a result of `INT_MAX - 8` bytes or more
  raises `Repeat string result too long`. An empty string repeats to `""` at any count.
- Object times object is a deep merge, recursive: for each key of the right object, where both sides hold
  objects the merge recurses, otherwise the right side's value replaces the left's. Arrays under a shared key
  are replaced, never joined; a scalar clash takes the right side; `{"a": 1} * {"a": null}` is `{"a": null}`.
  A merge deeper than 10000 raises `Object merge too deep`. Nothing is changed in place: every object the
  merge writes into is a fresh one, so `. * .` and `(.a) * (.a)` leave their inputs alone.
- `null` is not neutral here: `null * 5` raises `null (null) and number (5) cannot be multiplied`. Anything
  else raises `typeError2` with `cannot be multiplied`.

## `/`

- Number divided by number is the IEEE quotient. A zero divisor, `0` or `-0`, raises
  `number (a) and number (b) cannot be divided because the divisor is zero`.
- String divided by string splits it, as `jv_string_split` does: each separator found cuts the string, a
  separator at the very end adds a final empty part, and a separator never found leaves one part. An empty
  separator splits into code points (`"éü" / ""` is `["é", "ü"]`); an empty string splits into no parts
  (`"" / ","` is `[]`, `"" / ""` is `[]`).
- Anything else raises `typeError2` with `cannot be divided`.

## `%`

jq's modulo is integer modulo: both sides are truncated toward zero to `intmax` first (`dtoi` of jq-1.8.2,
clamping past the range, so `1e20 % 7` is `0` and `-1e20 % 7` is `-1`), then the C remainder, whose sign
follows the dividend (`-5 % 3` is `-2`, `5 % -3` is `2`). A divisor that truncates to zero raises
`number (a) and number (b) cannot be divided (remainder) because the divisor is zero` — so `5 % 0.5` and
`5 % 1e-17` raise it, quoting the divisor as written. A divisor of `-1` gives `0`. Either side NaN gives
NaN. Anything else raises `typeError2` with `cannot be divided (remainder)`.

## Notes on the local binary

The machine's `/usr/bin/jq` is jq 1.7, while the reference is jq 1.8.2, and the two differ in three places
this leaf touches. The implementation follows 1.8.2 in each:

- `dtoi` at exactly 2^63: 1.7 reads it as `INTMAX_MIN` (its cast is undefined there), 1.8.2 as `INTMAX_MAX`.
  So `9223372036854775807 % 7` is `-1` on the local binary and `0` here.
- `x % -1` for negative `x`: 1.7 answers `-0`, 1.8.2 answers `0`. This leaf answers `0`.
- The repeat limit: 1.7 (as patched by Debian) allows a result up to `INT_MAX` bytes, 1.8.2 stops at
  `INT_MAX - 8` bytes. This leaf stops at `INT_MAX - 8`.
- The local binary also truncates a value quoted in a type error to 11 bytes plus `...` with no closer,
  while 1.8.2 uses the 30-byte `dumpTrunc` with its closer, which is what `src/core/dump.js` already does.
  The differential harness normalises that skew on the comparison side only; `src/` is untouched.

## Checks

- `node --test test/L10-multiplicative.test.js`
- `node tools/run.mjs --cases examples --out /tmp/l10-result.json` — the L10 examples whose `needs` have
  landed in this tree (ex4, ex5, ex6, ex10) match; the rest need L08-collections or L09-additive.
- A differential harness in `/tmp` compares `jq(filter, input)` against the local binary over hundreds of
  filter/input pairs for `*`, `/` and `%` — every pair of types, deep merges to three levels with arrays
  inside, repetitions of 0, 1, fractional and negative counts, splits with empty, absent and multi-character
  separators, precedence and left associativity, and every error message through `try (...) catch .`.
