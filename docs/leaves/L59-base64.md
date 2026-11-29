# L59-base64

`@base64`, `@base64d`, and `@base32` / `@base32d` raising jq-1.8.2's unknown-format error. All of it is in
`src/builtins/base64.js`, checked against the `jq-1.8.2` binary.

## Shape

- Each format is a plain function on the value (`defineFormat`), so `format("base64")` and `format("base64d")`
  work through L57's `applyFormat`, and `@name "..."` formats interpolations alone, as for every format.
- A value that is no string is first its JSON text (`renderText`): `@base64` of `1` is the base64 of `"1"`, of
  `null` the base64 of `"null"`.

## Formats

| format | does |
|---|---|
| `@base64` | base64 of the UTF-8 bytes of the text, `=` padding included |
| `@base64d` | the bytes the text reads as base64, as a string |
| `@base32`, `@base32d` | raise `base32 is not a valid format` / `base32d is not a valid format` |

`@base64d` reads up to the first `=`, accepts missing padding, and ignores trailing bits, so `Zm9vYg`,
`Zm9vYg=` and `Zm9vYg==` are all `foob`, and `Zm9v=Zm9v` is `foo`. A character outside the alphabet raises
`string (<text>) is not valid base64 data` — whitespace and newlines included — and one leftover character
raises `string (<text>) trailing base64 byte found`; the bad character wins over the leftover count (`!` is
invalid data, not trailing). Both messages quote the whole input text, truncated as `dumpTrunc` writes it.

## Invalid UTF-8

`@base64d` writes U+FFFD for invalid UTF-8 in the result, one per sequence as jq's `jvp_utf8_next` reads it
(`src/jv_unicode.c`): a bad lead or stray continuation byte takes one byte; a run cut short by the end takes
the bytes that are left; a run cut short by a byte that is no continuation takes the bytes read so far (so
`E0 80` is one U+FFFD, but `C2 41` is U+FFFD plus `A`); an overlong form, a surrogate, or a code point past
U+10FFFF takes the whole sequence. The repair happens when the string is made: `@base64d | @base64` of `/w==`
is `77+9`, the base64 of U+FFFD, and `length` counts the replacements.

## Errors

- `@base32` / `@base32d`: `<name> is not a valid format`, exactly as an unknown format (L57).
- `@base64d`, bad character: `string (<text>) is not valid base64 data`.
- `@base64d`, one leftover character: `string (<text>) trailing base64 byte found`.

## Left to other leaves

- A number literal keeps jq's literal text (`1e17` reads `1E+17`, wave 4, L81), so `@base64` of one is the
  base64 of the literal text in jq, but of `dump`'s text here; computed numbers agree (`(1e17)+0 | @base64`
  is `MWUrMTc=` in both). The tests assert exponent forms on computed numbers only.
