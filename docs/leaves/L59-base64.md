# L59-base64

`@base64`, `@base64d`, and `@base32` / `@base32d`, which raise jq-1.8.2's unknown-format error. All of it is in
`src/builtins/base64.js`, checked against the `jq-1.8.2` binary and, for the invalid-UTF-8 rule, against jq's own
`jvp_utf8_next` (`src/jv_unicode.c`).

## Shape

- The formats are registered with `defineFormat` (L57's `formatOf`): `@base64` is `format("base64")`, so a program's
  own `def format(f)` is what `@name` calls, as for every format.
- A value that is no string is first its JSON text (`renderText`), as for the other formats.

## Formats

| format | does |
|---|---|
| `@base64` | the UTF-8 bytes of the input as standard base64, with padding |
| `@base64d` | the bytes the base64 text names, as a string |
| `@base32`, `@base32d` | raise `base32 is not a valid format` / `base32d is not a valid format` |

`@base64d` reads up to the first `=`: anything after it is ignored, padding may be missing, and trailing bits are
ignored (`Zg` decodes to `f`, `Zm9v=Yg==` to `foo`). It raises `string (<text>) trailing base64 byte found` for one
leftover character and `string (<text>) is not valid base64 data` for a character outside the alphabet, where
`<text>` is the whole input as `dumpTrunc` quotes it. The character check runs before the length check, so `!`
is invalid data, not a trailing byte.

## Invalid UTF-8 in the decoded bytes

Each invalid sequence is written as one U+FFFD, following jq's `jvp_utf8_next`:

- a lead byte plus every continuation byte that follows it, up to the sequence's length, is one replacement —
  whether the sequence is overlong (`E0 80 80`), a surrogate (`ED A0 80`), or past U+10FFFF (`F4 90 80 80`);
- a sequence the string ends on is one replacement over every byte left of it (`E3 28` at the end is one U+FFFD,
  while `E3 28 61` is one U+FFFD and then `(` and `a`);
- a stray continuation byte, and a lead byte that starts no sequence (`C0`, `C1`, `F5`-`FF`), is one replacement
  each.

## Errors

- `@base32` / `@base32d` (and `format("base32")` / `format("base32d")`): `<name> is not a valid format`, exactly
  as for any unknown format.

## Left to other leaves

- A number input keeps its literal text in jq (`100000000000000000` tostrings to itself, not `1e+17`); that is
  wave 4's (L81), so `@base64` of such a number answers with the tree's `formatNumber` text here, as `@text` does.
- `@csv`, `@tsv` and `@sh` in the same combined example (`L59-base64.ex1`) are L58's, still a stub on this head.
