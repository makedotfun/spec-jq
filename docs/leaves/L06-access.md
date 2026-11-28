# L06-access

`.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null, as jq 1.8.2 does them.
Weight 5, parent L04-basics. Files: `src/eval/access.js`, `test/L06-access.test.js`, this note.

## What it registers

- prefix `field` (`.foo` at the start of a term) and postfix `field` (`.foo` after a term):
  an `Index` of the term by the literal field name.
- postfix `dotstring` (`."foo"`, also `."a\(...)"`): an `Index` by the string template, so an
  interpolation inside the quotes is evaluated as the key.
- postfix `[`: `.[e]` is an `Index`; `.[a:b]` is a `Slice`. Either end of a slice may be open
  (`.[1:]`, `.[:2]`), but not both (`.[:]` is a compile error, as in jq).
- nodes `Index` (`target`, `key`, optional `optional`) and `Slice` (`target`, `from`, `to`, optional
  `optional`). A `?` straight after an index, a slice or a dotstring sets `optional: true` and drops
  only that step's own error.

## Evaluation order

An index runs its key on the term's input before the term, so the key's outputs are outermost and
the term's fastest. A slice runs its bounds the same way, the start outermost. Errors of the key,
the bounds or the term still propagate through an optional step; only the step's own error is dropped.

## `indexValue(value, key)`

- `null` gives `null` for a string, number or object key, and the `Cannot index null with ...` error
  for any other key.
- An object gives the key's value, or `null` when the key is missing; any other key is an error.
- An array by a number truncates the number toward zero, wraps a negative index, and gives `null`
  out of range. An array by an array gives the starts at which the key occurs as a contiguous
  sub-array (`.[[20, 30]]` on `[10, 20, 30]` is `[1]`, `.[[]]` is `[]`). An array by an object
  `{start, end}` (both keys present, each null or a number) is a slice; any other object key raises
  `Array/string slice indices must be integers`.
- A string by an object key is a slice the same way; any other key is an error, including a number:
  `"abc" | .[0]` raises `Cannot index string with number (0)`.
- A number or a boolean raises `Cannot index <type> with <type> (<key>)` for every key.

All messages quote the key as `dumpTrunc` writes it, to the letter of jq's `jv_get`.

## `sliceValue(value, from, to)`

- `null` gives `null` whatever the bounds. Any other value that is neither an array nor a string
  raises `Cannot index <type> with object ({"start":<from>,"end":<to>})`.
- On an array or a string, a bound that is neither null nor a number raises
  `Array/string slice indices must be integers`. A null or NaN bound is the open end, an infinite
  bound the far end, a negative bound counts back from the end; the start is floored, the end
  ceiled, then both are clamped to the value's length. Strings are sliced by code point, so
  `"a😀b" | .[1:2]` is `"😀"`.

## Notes

- Number keys keep jq's literal text in jq 1.8.2's own messages (`2.0`, `1E+10`); waves 1 to 3
  hold numbers as doubles, so a message here writes the double's text instead. The design says
  no wave-1 case turns on that difference (wave 4, L85, is where it is cased).
