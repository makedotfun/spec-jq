# L48-convert

`tostring`, `tojson`, `tonumber` and `toboolean`. Main file `src/builtins/convert.js`; it registers the
four builtins in the `fn` form, as the other value builtins do (L18, L19). Parents: L12-call (landed),
L08-collections. Weight 3, layer builtins.

## tostring and tojson

Both are core's one dump (`src/core/dump.js`), the text `jq -c` prints. `tojson` answers the dump of any
value. `tostring` answers the input itself when it is a string, and the dump otherwise — jq's own
definitions, so `tostring` of a number, boolean, null, array or object is exactly `tojson` of it: numbers
by `formatNumber` (NaN as `null`, an infinity as the largest double's text, `-0` as `-0`), strings quoted
with jq's escapes (control characters and DEL as `\u00XX`), object keys in the object's own order.

Two edges belong to other leaves, not this one. A literal's own text (a wave-4 concern: `1.50 | tojson`
answering `"1.50"`) arrives with L81/L84; until literals are on, every number here is a double and writes
as a double. And jq's dump writes `<skipped: too deep>` past its depth guard; core's dump has no such
guard at this head, and DESIGN.md bounds the cases to a few hundred levels of nesting.

## tonumber

A number is itself, unchanged (NaN, the infinities and `-0` included). A string is read whole, as
jq-1.8.2 reads a number literal (`jv_number_with_literal`, over decNumber) — **not** as JSON text: jq 1.7
parsed the string as JSON and answered parse errors; 1.8.2 accepts a different set of strings and raises
the one message below for every failure. The accepted text is:

- an optional `+` or `-` sign;
- then a special, case-insensitive: `inf`, `infinity`, `nan` or `snan` (no `qNaN`, no NaN payload digits);
- or a decimal: digits with an optional fraction and exponent (`1`, `1.`, `1.5`, `01`, `00.50`, `5.e3`,
  `0.e1`, `1e+3`), or a fraction with no integer part (`.5`, `-.5`).

No whitespace anywhere — `" 4"` and `"5 "` both fail — and nothing may follow the number. The value is
`Number()`'s nearest double to the text: the case records compare a bare number as `JSON.parse` reads
jq's literal text (tools/canon.mjs), which is that direct rounding. (jq's literal also has its own
double — the decimal rounded to 17 significant digits first — which surfaces only once arithmetic drops
the literal; making `tonumber` produce literals is L84's wave-4 refinement.) Overflow is the infinities (`"1e999"` is `Infinity`), underflow a signed zero
(`"-1e-999"` is `-0`), a special is its value (`"Infinity"` is `Infinity`, `"NaN"` is NaN).

Any other input — a boolean, null, an array, an object, or a string the grammar refuses — raises
`<type> (<value>) cannot be parsed as a number`, worded by core's `typeError` (so a long string is quoted
as `dumpTrunc` truncates it, exactly as jq quotes it).

## toboolean

A boolean is itself. The string `"true"` is `true` and `"false"` is `false` — the whole string, exactly:
`"tru"`, `"truee"`, `" true"` and `"true\0x"` all fail. Everything else raises
`<type> (<value>) cannot be parsed as a boolean`, again core's `typeError`. (`toboolean` is new in
jq 1.8; 1.7 does not have it.)
