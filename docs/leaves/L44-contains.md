# L44-contains — contains

Leaf, weight 2 (claim group G04-contains, with L45-inside). Parents: L12-call, L08-collections.

## Builtin

- `contains/1` (`src/builtins/contains.js`).

## Semantics (jq 1.8.2)

`contains(b)` checks containment by kind:

- Two strings: the first holds the second as a substring (`"foobar" | contains("foo")`).
- Two arrays: every element of the second is held by some element of the first, in any order
  (`[1, 2, 3] | contains([3, 1])` is true, `[1, 2, 3] | contains([1, 4])` is false).
- Two objects: every key of the second is present in the first with a held value
  (`{"a": [1, 2]} | contains({"a": [2]})` is true).
- Anything else: it holds where it is equal (`1 | contains(1)` is true), except two unequal
  numbers, which do not hold (`1 | contains(2)` is false).

A mismatch inside the recursion counts as not contained, not an error:
`[[1]] | contains([["a"]])` is false, `{"a": 1} | contains({"a": "x"})` is false. Only a
mismatch at the outermost pair raises an error.

## Errors

- A pair of other kinds at the outermost pair:
  `<type> (<value>) and <type> (<value>) cannot have their containment checked`, e.g.
  `1 | contains("1")` raises `number (1) and string ("1") cannot have their containment checked`.
- A check past 10,000 levels deep: `Containment check too deep` (a value nested 10,001 deep
  containing itself raises it; 10,000 deep does not). The check runs on an explicit stack, so
  it reaches that depth without overflowing the call stack.

## Note on the house examples

ex1–ex8 pass. ex9 and ex10 build their deep values with `range` (L34-range), a leaf whose
parents have not landed yet, so those two examples only pass once L34 does; the depth limit
itself is covered by the tests here, calling the leaf directly.
