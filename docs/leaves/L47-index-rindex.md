# L47-index-rindex

The builtins `index(x)` and `rindex(x)`. One file, `src/builtins/index-rindex.js`.

## The values

`index` and `rindex` are defined through `indices`, exactly as jq 1.8.2's
`builtin.jq` defines them:

```
def index($i):   indices($i) | .[0];       # TODO: optimize
def rindex($i):  indices($i) | .[-1:][0];  # TODO: optimize
```

`index(x)` is the first position of `x`, `rindex(x)` the last, or `null` when
`x` does not occur: `"abc" | index("b")` is `1`, `"aaa" | rindex("aa")` is `1`,
`[1, 2, 1] | index(1)` is `0`, `[1, 2] | index(3)` is `null`, and an empty
needle is never found (`"abc" | index("")` is `null`). Offsets are code points
(L46), so `"здравствуй мир!" | index("!")` is `14`, and a slice may take
`rindex`: `"正xyz" | .[:rindex("x")]` is `"正"`.

The `.[0]` and `.[-1:]` are L06-access's indexing, so the non-array results
of `indices` behave as indexing them behaves: `{} | index("a")` is `null`
(`indices` gives `null`, and `.[0]` of `null` is `null`), while
`{"a": 1} | index("a")` raises `Cannot index number with number (0)` and
`{"a": 1} | rindex("a")` raises
`Cannot index number with object ({"start":-1,"end":null})`.

## The form

`index/1` and `rindex/1` are `params` + `body` builtins (DESIGN.md
"Builtins"): jq source compiled once by L12-call with only builtins in scope,
`indices($i) | .[0]` and `indices($i) | .[-1:][0]`. The `$i` parameter binds
once per output of the argument, so `[1, 2, 1] | index(1, 2)` yields `0` then
`1`.
