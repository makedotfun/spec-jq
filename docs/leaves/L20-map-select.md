# L20-map-select: map, select and the type selectors

`map(f)`, `select(f)`, and the nine arity-0 type selectors `arrays`, `objects`, `iterables`, `booleans`,
`numbers`, `strings`, `nulls`, `values`, `scalars`.

## Semantics (jq 1.8.2)

- `map(f)` runs `f` on each element of the input — an array's elements, an object's values — and gathers
  every output into one fresh array, in order. A filter that yields no output for an element contributes
  nothing; one that yields several contributes all of them. A value that cannot be iterated raises
  `Cannot iterate over <type> (<value>)`, the same message `.[]` raises, and an error raised while a filter
  runs propagates with no output at all.
- `select(f)` runs `f` on the input and passes the input on once for each output of `f` that is truthy —
  jq's `if f then . else empty end`, one branch per output of the condition. So `select(.a, .b)` on an
  object with both fields true yields the input twice, and `select(0)` yields it once: only `false` and
  `null` are falsy.
- Each type selector yields the input when its type matches, else nothing: `arrays` arrays, `objects`
  objects, `iterables` arrays or objects, `booleans` booleans, `numbers` numbers, `strings` strings,
  `nulls` null, `values` everything except null, `scalars` everything except arrays and objects.

## Form

`map` and `select` are `gen` builtins, not jq source. jq defines them in `builtin.jq` as `[.[] | f]` and
`if f then . else empty end`, but the array construction in `map`'s body is `ArrayCons`
(L08-collections), which has not landed in this tree — a body form would answer every `map` with L08's
not-implemented error. The `gen` form evaluates the filter closure directly (`evaluate` from
`src/core/eval.js`) and builds the result itself, which keeps the leaf on its stated parents (L12, L11)
alone. `map` iterates through `entriesOf` from `src/eval/iterate.js` (L07), so its error on a
non-iterable input is `.[]`'s message, letter for letter. The type selectors are `gen` too: `fn` cannot
yield zero outputs.

In path mode the builtins need nothing extra: `select` and the type selectors pass the input on unchanged
(or yield nothing), so the identity rule covers them, and `map` yields a fresh array, so it becomes a
non-path, exactly as jq's `Invalid path expression with result ...` cases expect.
