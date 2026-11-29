# L45-inside — inside

Leaf, weight 1 (claim group G04-contains, with L44-contains). Parents: L12-call, L08-collections.

## Builtin

- `inside/1` (`src/builtins/inside.js`).

## Semantics (jq 1.8.2)

`inside(b)` is `contains` turned round (jq's own definition in `src/builtin.jq`): the input
is inside `b` where `b` contains the input (`"foo" | inside("foobar")` is true,
`"foobar" | inside("foo")` is false). Its errors are `contains`' errors with the pair
turned round too: `[1] | inside(1)` raises
`number (1) and array ([1]) cannot have their containment checked`.
