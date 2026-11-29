# L45-inside

The builtin `inside/1`, in `src/builtins/inside.js`. Parents: L12-call (the `fn` builtin convention) and
L08-collections. It is the smaller half of claim group G04-contains and owns no machinery of its own.

## What inside is

jq does not code `inside` in C; src/builtin.jq defines it:

```jq
def inside(xs): . as $x | xs | contains($x);
```

So `inside(b)` asks whether the **argument** contains the input: `"foo" | inside("foobar")` is
`"foobar" | contains("foo")`. This leaf is that definition carried out directly — it calls L44's exported
`containsValue(container, input)` — rather than as a jq-source body, so the two builtins of the group share
one implementation and cannot drift apart.

## What follows from the definition

- The wrapper's refusal names the **argument first**, as the container it is in the turned-round call:
  `1 | inside([1, 2])` raises `array ([1,2]) and number (1) cannot have their containment checked`, and
  `false | inside(true)` raises `boolean (true) and boolean (false) cannot have their containment checked`.
- Everything else is contains' own: the depth limit (`Containment check too deep`), the substring and
  recursive rules, and the equality of the scalar kinds. `[1, 1] | inside([1, 2])` is `true`, the haystack
  element `1` serving both needle elements.
- Argument multiplicity is the `fn` convention's: one answer per output of the argument, as the definition's
  pipe gives one run of `contains` per output of `xs`.

## Boundaries

- Like contains, `inside` is not a path expression in jq and registers no path mode.
- The import runs one way, `inside.js` to `contains.js`; L44 never imports this file.
