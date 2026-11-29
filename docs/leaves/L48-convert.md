# L48-convert — tostring, tojson, tonumber, toboolean

Leaf, weight 3. Parents: L12-call, L08-collections.

## Builtins

- `tostring/0`, `tojson/0`, `tonumber/0`, `toboolean/0` (`src/builtins/convert.js`).

## Semantics (jq 1.8.2)

- `tostring` is a string as it is, anything else as its JSON text (`dump`); `tojson` is the
  JSON text of anything, strings quoted. Both write numbers as `dump` does (DESIGN.md "Text
  of values").
- `tonumber` is a number as it is, and reads a string as a number where the string is a
  number's text: an optional sign, digits with an optional fraction, an optional exponent
  (`"+5.43"` and `".89"` read, `" 4"` and `"5 "` are refused, `"0x10"` and `"1_000"` are
  refused). Case-insensitively, `nan` reads as NaN (written `null`) and `inf` or `infinity`
  reads as an infinity (written as the largest double).
- `toboolean` is a boolean as it is, and reads exactly `"true"` or `"false"`; nothing else
  reads as a boolean.

## Errors

- `tonumber` where the value is not a number and does not read as one:
  `<type> (<value>) cannot be parsed as a number`, e.g. `" 4" | tonumber` raises
  `string (" 4") cannot be parsed as a number`.
- `toboolean` where the value is not a boolean and does not read as one:
  `<type> (<value>) cannot be parsed as a boolean`, e.g. `"tru" | toboolean` raises
  `string ("tru") cannot be parsed as a boolean`.

## Notes on the house examples

- ex1–ex5 pass. ex6 writes its transformation with `|=` (L29-update), ex7 with `any`
  (L33-add-any-all), and ex8 with `range` (L34-range) and `contains` (G04-contains), all
  leaves whose parents have not landed yet, so those three examples only pass once those
  leaves do.
- `tonumber` on strings like `"1e999"` or `"123456789012345678901234567890"` is wave 4
  (L84-literal-parse): jq-1.8.2 keeps the number's literal text, which this leaf does not
  (it reads a double). Those cases are outside waves 1–3.
