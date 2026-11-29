# L38-entries — to_entries, from_entries

Leaf, weight 3 (claim group G02-entries, with L39-with-entries). Parents: L12-call, L15-try.

## Builtins

- `to_entries/0`, `from_entries/0` (`src/builtins/entries.js`).

## Semantics (jq 1.8.2)

- `to_entries` gives the `{key, value}` pairs of an object in the object's own key order
  (`{"b": 1, "a": 2} | to_entries` gives `[{"key": "b", "value": 1}, {"key": "a", "value": 2}]`),
  or of an array with numeric keys (`[1, 2] | to_entries` gives `[{"key": 0, "value": 1},
  {"key": 1, "value": 2}]`). Integer-like keys come out in JavaScript's own order, not jq's
  insertion order (DESIGN.md "Values").
- `from_entries` builds the object an array of entries describes, a later key replacing an
  earlier one. Its key is read from `key`, `Key`, `name` or `Name`, each falling back where
  it is null or false (jq's `//`); where every spelling is null or false the key is the
  last spelling's value, so `[{"Name": false}] | from_entries` raises
  `Cannot use boolean (false) as object key`. Its value is read from `value` where the
  entry has one at all — even a null or false one — and from `Value` only where it has not.
  Extra fields are ignored, and a missing value reads as null.

## Errors

- `to_entries` on anything but an object or array: `<type> (<value>) has no keys`, e.g.
  `1 | to_entries` raises `number (1) has no keys`.
- `from_entries` on a non-iterable input: `Cannot iterate over <type> (<value>)` (L07-iterate).
- `from_entries` where an entry's key is not a string: `Cannot use <type> (<value>) as object key`.
- `from_entries` where an entry is not an object: the indexing error of `.key` on it, e.g.
  `[1] | from_entries` raises `Cannot index number with string ("key")`.
