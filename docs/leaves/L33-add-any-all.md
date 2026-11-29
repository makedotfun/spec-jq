# L33-add-any-all — add, any, all

Leaf, weight 3. Parents: L12-call, L09-additive, L07-iterate.

## Builtins

- `add/0`, `add/1`, `any/0`, `any/1`, `any/2`, `all/0`, `all/1`, `all/2`
  (`src/builtins/add-any-all.js`).

## Semantics (jq 1.8.2, src/builtin.jq)

`add` is a reduce of `+` over `.[]` from null, so it sums numbers, joins strings and
arrays, and merges objects (a later key replaces an earlier one in place); an empty input
gives null, and a non-iterable input raises `Cannot iterate over <type> (<value>)`.
`add(f)` is the same reduce over f's outputs.

`any` and `all` are `isempty` over the generator's outputs with the condition `or`ed /
`and`ed with empty, which gives them their shape: `any` is true where some condition
output is truthy, `all` is false where some condition output is falsy, and every
condition output counts (`[1] | all(.; true, false)` is false). A condition that yields
nothing decides nothing (`[1] | all(.; empty)` is true). The scan stops at the first
deciding output, so a generator's later outputs never run
(`any(true, error; .)` is true, `all(false, error; .)` is false), while an error before
the decision propagates. `any/0` and `all/0` scan the input's values; `any/1` and `all/1`
scan the input's values under the condition; `any/2` and `all/2` scan the generator's
outputs under the condition.

## Note on the house examples

ex1–ex18 pass except ex2, which uses `=` assignment (L30-assign, a leaf whose parents
have not landed yet); `add(.arr[])` on the same input gives the same sum.
