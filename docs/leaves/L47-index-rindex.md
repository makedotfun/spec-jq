# L47-index-rindex

The builtins `index/1` and `rindex/1` in `src/builtins/index-rindex.js` (claim group G05-indices, with
L46-indices).

jq 1.8.2 defines them in jq itself (src/builtin.jq) through `indices`, and this leaf keeps the definitions
literally, with L46's exported `indices` and L06's `indexValue` / `sliceValue` as the steps:

```
def index($i):  indices($i) | .[0];
def rindex($i): indices($i) | .[-1:][0];
```

Consequences worth noting:

- On the ordinary cases the result of `indices` is an array of positions, so `index` is its first element
  and `rindex` its last, each `null` when the array is empty — including the empty-needle cases
  (`"" | index("")` is `null`, as is `"abc" | index("")`).
- When `indices` falls through to a plain index, the extra step still runs, exactly as in jq: `null` stays
  `null` (`null | index(1)` is `null`); an object value is indexed on (`{"a":[1,2]} | rindex("a")` is `2`);
  and a number, string or object raises jv_get's error for the step that touches it —
  `{"a":1} | index("a")` raises `Cannot index number with number (0)`, `{"a":1} | rindex("a")` raises
  `Cannot index number with object ({"start":-1,"end":null})` (the slice is taken before the `[0]`).
- Neither builtin is a path expression in jq, so no `paths` form is registered.
