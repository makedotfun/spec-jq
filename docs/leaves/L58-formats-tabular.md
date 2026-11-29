# L58-formats-tabular

The formats `@csv`, `@tsv` and `@sh`. All of it is in `src/builtins/formats-tabular.js`, checked against the
`jq-1.8.2` binary. They are registered with `defineFormat`, so `format("csv")`, `format("tsv")` and `format("sh")`
and the `@name "...\(e)..."` template form reach them through L57's `applyFormat`.

## Shape

- `@csv` and `@tsv` take an array and write one row, fields joined by `,` and by a tab. Anything else raises.
- `@sh` takes one value: a string quoted, or an array whose elements are each quoted and joined by a space. An array
  or object where a word belongs raises.
- A field that is not a string is written bare: a number in tabular style, `true`/`false` as themselves, `null` and
  `NaN` empty in a row and `null` under `@sh`. Only a string is quoted.

## Quoting

| format | a string is written |
|---|---|
| `@csv` | wrapped in `"`, a `"` inside doubled, NUL as the two characters `\0`; anything else, control bytes included, as it is |
| `@tsv` | `\` `\t` `\n` `\r` and NUL as `\\` `\t` `\n` `\r` `\0` (the backslash first, so an introduced `\` is not escaped again); anything else as it is |
| `@sh` | wrapped in `'`, a `'` inside as `'\''`, NUL as `\0`; anything else as it is |

## Numbers

A number is written as jq writes a literal number, from the shortest digits `formatNumber` gives: plain while the
decimal point sits in range (an adjusted exponent of -6 or above, and the point at most 15 past the last digit), else
`d[.ddd]E±XX` with an upper-case E and no zero padding (`1e17` as `1E+17`, `1e-5` as `0.00001`, `1e-7` as `1E-7`).
A computed infinity keeps `formatNumber`'s largest-double text (`1.7976931348623157e+308`); `NaN` is caught by the
null rule above, so it never reaches the number text.

## Errors

- A row that is not an array: `<type> (<value>) cannot be csv-formatted, only array` (`tsv` for `@tsv`).
- An array or object where a field belongs: `<type> (<value>) is not valid in a csv row` — the message says "csv row"
  for `@tsv` too, as jq does.
- An array or object where a shell word belongs: `<type> (<value>) can not be escaped for shell`.

## Left to other leaves

- A number's own literal text (`100000000000000000` written out in full, `1e16` written as `1e16`) is wave 4's
  (L81): the tree holds a double, so `tabularNumber` can only match jq's literal style for the common cases. A
  hidden case naming a full-decimal 17- or 18-digit literal would diverge; `1E+16` is written where jq writes the
  literal out.
- `@base32` and `@base32d` are L59's.
