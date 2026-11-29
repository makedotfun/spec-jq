# L57-formats

Formats: `@name`, `@name "...\(e)..."`, the builtin `format(f)`, and the formats
`@text`, `@json`, `@html`, `@uri`, `@urid`. Implemented in `src/eval/formats.js`.

## Syntax

A `format` token (`@name`) is a prefix term. A bare `@name` is a `Format` node
holding the name. Before a string token it is a `Template` whose interpolations
are wrapped as `Pipe(e, Format)`, so each interpolation is formatted before the
template renders it. A second `@name`, or any other term, after a bare `@name`
is a compile error, as jq refuses it.

## Evaluation

A `Format` node looks its name up in the registry at run time. A name no leaf
registered is a runtime error, `<name> is not a valid format`; a name another
leaf registered but has not built yet raises that leaf's not-implemented error.
`format(f)` evaluates `f` and, for each of its outputs, applies the format it
names to the input: a string names the format, anything else raises
`<type> (<value>) is not a valid format`. No output of `f` means no output.

## The formats

Each takes the text of its input — a string as it is, anything else as its
JSON text (`renderText`) — except `@json`, which takes the JSON text itself.

- `@text`: the text.
- `@json`: the JSON text (`dump`).
- `@html`: the text with `&`, `<`, `>`, `"`, `'` escaped to `&amp;`, `&lt;`,
  `&gt;`, `&quot;`, `&apos;`.
- `@uri`: the text with every UTF-8 byte but RFC 3986's unreserved
  (`A-Z a-z 0-9 - _ . ~`) as `%XX` in upper-case hex.
- `@urid`: the inverse of `@uri`. Each `%XX` is its byte and the bytes are
  read as UTF-8. A `%` that is not two hex digits, and a byte sequence that
  is not valid UTF-8, raise
  `string (<the text, truncated>) is not a valid uri encoding`.
