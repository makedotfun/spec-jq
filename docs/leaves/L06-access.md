# L06-access — field access, `.[e]` and slices

`.foo`, `."foo"`, `.[e]` and `.[a:b]`, each optional with a `?` straight after it.
The semantics are jq 1.8.2's `jv_get` (`src/jv_aux.c`).

## Order

An index runs its key on the input before the term, so the key's outputs are
outermost and the term's fastest: `(.a, .b)[(0, 1)]` gives `1, 3, 2, 4` for
`{"a": [1, 2], "b": [3, 4]}`. A slice runs its start bound outermost, its end
bound next, the term fastest.

## Indexing

- `null` takes any string, number or object key and gives `null`; any other
  key on `null` is `Cannot index null with <type> (<key>)`.
- An object takes a string key, or `null` when the key is absent.
- An array takes a number key: a fractional index truncates toward zero, a
  negative one counts from the end, one out of range gives `null`, `NaN`
  gives `null`. A string key is `Cannot index array with string ("...")`.
- A string takes no number key: `"a" | .[0]` is
  `Cannot index string with number (0)`.
- An array key on an array gives the starts at which that sub-array occurs
  (`jv_array_indexes`): `.[[20, 30]]` on `[10, 20, 30]` is `[1]`, and an
  empty key occurs nowhere.

## Slices

A slice is an index whose key is the object `{"start": ..., "end": ...}`, an
open end read as `null`, so `.[a:b]`, `.[a:]` and `.[:b]` share one path with
an object key written out (`.[{"start": 0, "end": 1}]` slices too). A bound
that is missing from such an object, or is there but is no number, is
`Array/string slice indices must be integers`; a bound that is there as
`null` reads as its open end. `.[ : ]` is a compile error.

The bounds follow `parse_slice`: the start rounds down, the end rounds up,
each clamped into the value, a negative bound counting from the end, a bound
past the end clamped to it. Slices count code points on strings, never UTF-16
units. Slicing a number, boolean or object is
`Cannot index <type> with object ({"start": ..., "end": ...})`, quoting the
slice's object as built.

## Optional `?`

A `?` straight after an index or slice swallows the errors of that index or
slice alone: `1 | .a?` gives nothing, `1 | .[0:1]?` gives nothing, but the
errors of the key, the bounds or the term still raise (`1 | .a[0]?` raises,
`.foo.bar?` on `1` raises `Cannot index number with string ("foo")`).

## Shared exports

- `indexValue(value, key)`: jq's `.[key]` on one value.
- `sliceValue(value, from, to)`: jq's `.[from:to]` on one value, `null` for
  an open end.
