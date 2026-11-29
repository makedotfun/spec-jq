# L49-fromjson — fromjson

Parents: L12-call, L15-try.

## Builtins

- `fromjson/0` (`src/builtins/fromjson.js`).

## Semantics (jq 1.8.2)

`fromjson` is jq's own JSON text parser (`jv_parse.c` at tag `jq-1.8.2`), re-implemented
as a hand-rolled recursive-descent parser: one character of lookahead, token pushback,
and the error reported at the current (line, column) after the offending token is scanned.
Columns count UTF-8 bytes on the line; a line feed starts a new line at column 0.

- The input must name exactly one JSON value; surrounding whitespace is allowed.
  A second value is always parsed (any error parsing it is that error). After the second
  value, jq looks at most one token further, and only when the second value is a scalar
  word whose terminating character is not whitespace: that character starts the next
  token, and a closer, comma or colon there is that token's own error. A string or a
  container starting there, or any other continuation, is only
  `Unexpected extra JSON values` — the third value is never parsed, so an error inside
  it never surfaces (e.g. `1 2123{1 2Infinity1.5a` is `Unexpected extra JSON values`,
  while `1 2}` is `Unmatched '}'`).
- Numbers are lenient, as decNumber accepts them: `01` is 1, `1.` is 1, `.5` is 0.5,
  `+1` is 1, `1.e5` is 1E+5. The words `nan`, `inf` and `infinity` are case-insensitive
  and take an optional sign (`NaN`, `+inf`, `-INFINITY`).
- A word token is a maximal run of characters that are not whitespace (space, tab, line
  feed, carriage return only — vertical tab and form feed are word characters), not
  structural (`{}[],:`), and not `"`. A word starting in `t`, `f`, or `nu` (a botched
  `true`, `false` or `null`) is `Invalid literal`; any other bad word is
  `Invalid numeric literal`. The error says `at EOF` when the run ends at the end of
  the input, and is reported past the character that ended the run.
- A word starting in a single quote is a string literal jq refuses:
  `Invalid string literal; expected ", but got '` — the quote is a word character, so
  the word runs on to the next whitespace, structural character, double quote, or the
  end of the input.
- Strings are scanned raw first (a backslash and the character after it are taken
  together, so an escaped quote never ends the string) and decoded after the closing
  quote, so every string-content error is reported at the closing quote: a raw control
  character, an `Invalid escape`, an `Invalid \uXXXX escape` (fewer than 4 hex digits),
  `Invalid characters in \uXXXX escape` (a non-hex digit), and an
  `Invalid \uXXXX\uXXXX surrogate pair escape` (a high surrogate not followed at once
  by a low-surrogate escape — any failure in the low part gives this error, not the
  `\uXXXX` errors). A lone low surrogate reads as U+FFFD. The first content error in
  order wins. An end of input inside a string, or just after a backslash, is
  `Unfinished string at EOF`.
- Duplicate object keys: the last one wins. Numbers are plain JS doubles (DESIGN.md
  "Values"); the literal text jq 1.8.2 keeps is not preserved.
- A NUL byte is a word character for token scanning, but a word's value is cut at its
  first NUL (C-string semantics), and the `(while parsing ...)` display is cut there
  too. Inside a string a NUL is a control character (U+0000).
- The `(while parsing '<input>')` suffix shows the input raw, wrapped in single quotes:
  no escaping at all (the backslashes and `\t`, `\n`, `\u007f` forms seen in jq's own
  output are that output's JSON encoding of the message, not the message's own escaping).

## Errors

- Input that is not a string: `<type> (<value>) only strings can be parsed`
  (`typeError`), e.g. `42 | fromjson` raises `number (42) only strings can be parsed`.
- Empty or whitespace-only input: `Expected JSON value (while parsing '<input>')`
  (no position).
- `Unfinished JSON term at EOF`, `Unfinished string at EOF` — an end of input inside a
  container or a string.
- `Expected another array element`, `Expected another key-value pair` — a closer after
  a comma.
- `Object keys must be strings` — a non-string key followed by `:` (reported at the
  `:`); `Objects must consist of key:value pairs` — `}` or `,` after a key, or `}` after
  an array element.
- `Expected separator between values` — a value where a separator was expected. It is
  `at EOF` when the offending value is a word (a number or a literal) that runs to the
  end of the input, and `at line, column` otherwise — a string or a container ends on
  its closing delimiter, never at the end of the input.
- `Expected value before ','`, `Expected string key before ':'`,
  `':' not as part of an object`, `Unmatched '}'`, `Unmatched ']'` — a closer, comma
  or colon where a value was expected.
