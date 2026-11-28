# L06-access

Access: `.foo`, `."foo"`, `.[e]` and slices `.[a:b]` on arrays, strings and null, each optional
with a `?` straight after it (`.foo?`).

## Forms

- `.foo` is an index on the identity with the literal key `"foo"`. `expr.foo` indexes the
  value `expr` gives with the same key.
- `."s"` indexes with the string `s`; an interpolation in it is evaluated like any string's,
  so `."a\(e)b"` indexes with the key the interpolation builds.
- `.[e]` indexes with whatever `e` evaluates to, on the node's input. The key runs before the
  target, so the key's outputs are outermost and the target's fastest.
- `.[a:b]` slices. Either bound may be absent for an open end; both absent is a compile error.
  The start bound runs first and outermost, the end bound next, the target fastest.

## Indexing

- Null takes a string, a number or an object key and gives null; a null, boolean or array key on null
  raises `Cannot index null with <type> (<key>)` instead.
- An object takes a string key; a missing key gives null.
- An array takes a number key, truncated toward zero, a negative one counted from the end;
  out of range gives null.
- An array key on an array gives the indices where the key occurs as a contiguous sub-array,
  overlapping starts included, an empty key giving `[]` — jq's `indices` of the key in the value.
- An object key on an array or a string is a slice by its `start` and `end`, a missing bound raising
  `Array/string slice indices must be integers`.
- Anything else raises `Cannot index <type> with <type> (<key>)`, the key quoted as
  `dumpTrunc` writes it.

## Slicing

- Null takes any slice and gives null.
- An array or a string is sliced by code points: a string's length and indices count code
  points, never UTF-16 units.
- A bound must be a number or null (an open end); anything else raises
  `Array/string slice indices must be integers`.
- The start is floored and the end is ceiled, then a negative bound is counted from the end and
  the whole is clamped into `[0, length]`; a start at or past the end gives an empty array or
  an empty string.
- Any other value raises `Cannot index <type> with object ({"start":<from>,"end":<to>})`, the
  bounds as given, `null` for an open end.

## Optional

A `?` straight after the access makes the access itself optional: an error of the index or
the slice is swallowed for that pair, and the next pair still runs. Errors of the key, the
bounds or the target are not swallowed.
