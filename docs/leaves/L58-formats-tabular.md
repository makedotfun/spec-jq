# L58-formats-tabular

`@csv`, `@tsv` and `@sh`. All of it is in `src/builtins/formats-tabular.js`, checked against the `jq-1.8.2`
binary.

## Shape

- Each is a format registered with `defineFormat`, so a bare `@csv` is L57's `Format` node, `@csv "..."` formats
  only its interpolations, and `format("csv")` calls the same function.
- `@csv` and `@tsv` take an array and join one field per element; `@sh` takes one value, or an array whose words
  it joins with a space.

## Formats

| format | does |
|---|---|
| `@csv` | fields joined with `,`; a string is wrapped in `"` with `"` doubled; a number is its JSON text; a boolean is bare; null and NaN are an empty field |
| `@tsv` | fields joined with a tab; a string is written bare with tab, newline, carriage return, backslash and NUL escaped as `\t` `\n` `\r` `\\` `\0`; other scalars as for `@csv` |
| `@sh` | a string is wrapped in `'` with `'` escaped as `'\''`; a number, boolean or null is its JSON text; an array's words are joined with a space |

In all three, U+0000 is written `\0` (two characters). Every other control character is written as it is: `@csv`
and `@sh` leave a newline, tab or carriage return inside a string literal, and `@tsv` leaves every control
character but the five it escapes literal.

Numbers are `formatNumber`'s text, so the infinities print as the largest double (`1.7976931348623157e+308`)
and `-0` as `-0`; NaN prints as an empty field for `@csv` and `@tsv`, and as `null` for `@sh`.

## Errors

- `@csv` on anything but an array: `<type> (<value>) cannot be csv-formatted, only array` (`tsv-formatted` for
  `@tsv`).
- An array or object in a `@csv` or `@tsv` row: `<type> (<value>) is not valid in a csv row` — the message says
  "csv row" for `@tsv` too, as jq-1.8.2 does.
- An array or object as an `@sh` word, or as the `@sh` input itself: `<type> (<value>) can not be escaped for
  shell`.

Values quoted in these messages go through `dumpTrunc`, as every jq error message does.

## Left to other leaves

- A number literal's own text (`1e17` as `1E+17`) is wave 4's (L81, L86): until then a literal is computed to a
  double and written by `formatNumber`.
