# L19-keys-has

`keys`, `keys_unsorted`, `has(k)` and `in(xs)` (DESIGN.md "Leaves", weight 2, parent L12-call).

- `keys`: an array's indices, an object's keys sorted by Unicode code point (jq's UTF-8 byte
  order, so an astral character sorts after U+FFFF); anything else raises
  `<type> (<value>) has no keys`.
- `keys_unsorted`: the same keys in the object's own order (an array's indices likewise).
  Integer-like keys keep JavaScript's own order in this tree (DESIGN.md "Values"); the hidden
  cases never let that order show.
- `has(k)`: an object takes a string key, an array a number key (truncated toward zero, then
  in range, so `has(1.9)` and `has(-0.5)` on a two-element array are both true), null has
  no key of any kind. Anything else raises jq's message naming both types:
  `Cannot check whether <container type> has a <key type> key`.
- `in(xs)`: the same question with the roles swapped — `k | in(xs)` is `xs | has(k)` — so
  its errors are `has`'s errors on the argument.

No path mode: none of the four is a path expression (DESIGN.md "Builtins"), so the identity
rule covers them.
