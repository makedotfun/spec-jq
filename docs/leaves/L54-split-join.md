# L54-split-join

The builtins `split/1` and `join/1`, in `src/builtins/split-join.js`. Parents: L12-call (the `fn` builtin
convention) and L15-try (the errors below are ordinary `JqError`s, caught by `try` as jq catches them).

## split(s)

jq's plain string split. The separator is a **literal string, never a pattern**: `split(".")` splits on a full
stop and `split("[0-9]")` on those five characters. The pattern-based splits are another leaf's (L72-split-regex
registers `split/2` and `splits/1/2` over the Oniguruma subset), so this file uses no regular expressions at
all and there is no JS-RegExp-versus-Oniguruma gap to document.

- A non-string input or separator raises the one message jq raises for both faults:
  `split input and separator must be strings`.
- An empty input answers `[]`, whatever the separator (jq's answer; a naive string split would give `[""]`).
- An empty separator splits the input into its characters, one a code point: an astral character stays whole.
  (JS's own `split('')` cuts by UTF-16 code unit and would halve a surrogate pair, so the leaf walks the
  string's code points itself.)
- Any other separator cuts at each non-overlapping occurrence, left to right, keeping every piece, the empty
  ones at the edges included: `"a,"` on `","` is `["a", ""]`, `"aaa"` on `"aa"` is `["", "a"]`.

## join(s)

A fold over the input's values, walked as `.[]` walks them (L07-iterate's `entriesOf`): an array's elements, an
object's values, and jq's `Cannot iterate over <type> (<value>)` for anything else. The first value starts the
text; each later value is preceded by the separator, added as jq's `+` adds it to a string — a string separator
concatenates, a null separator leaves the text alone, and any other separator raises
`<text> and <separator> cannot be added` in jq's type-error shape (core/messages.js `typeError2`).

Each element is written as jq writes it before it is added:

- a string as it is;
- a number by `formatNumber` (core/dump.js), the one text of a double every leaf shares — integers without a
  decimal point, the shortest digits that read back, `1e+21` in exponent form past jq's plain range;
- a boolean as `true` or `false`;
- null as the empty string (`[null, null]` joined on `","` is `","`);
- an array or an object is not written at all: adding it raises jq's error naming the text accumulated so far,
  separator included — `["1", "2", {}]` on `","` fails with
  `string ("1,2,") and object ({}) cannot be added`.

## Boundaries

- Numbers here are plain doubles, as everywhere in waves 1 to 3: a number that entered as the literal `1e3`
  joins as `1000`, its double's text. Writing a literal by its own text is wave 4 (L86-literal-formats refines
  `join/1` for that), and core keeps literals away until then.
- A number's text is core's, never this leaf's own: small magnitudes take the exponent form `formatNumber`
  writes (so `0.000025` joins as `2.5e-05`), exactly as `tostring` and `tojson` write them — join adds no
  formatting of its own.
- Neither builtin is a path expression in jq, so neither registers a path mode; the call leaf's identity rule
  covers them.
