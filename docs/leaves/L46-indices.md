# L46-indices

The builtin `indices(x)`. One file, `src/builtins/indices.js`.

## The values

`indices(x)` is jq 1.8.2's `builtin.jq` definition, with `_strindices` (src/jv.c
`jv_string_indexes`) done here:

```
def indices($i): if type == "array" and ($i|type) == "array" then .[$i]
  elif type == "array" then .[[$i]]
  elif type == "string" and ($i|type) == "string" then _strindices($i)
  else .[$i] end;
```

An array input searches for the argument as a contiguous subsequence
(`[0, 1, 2, 3, 1, 4, 2, 5, 1, 2, 6, 7] | indices([1, 2])` is `[1, 8]`), and a
single value searches for the element (`[1, 2, 1] | indices(1)` is `[0, 2]`),
both through L06-access's `indexValue`, which is `jv_array_indexes` with jq
equality. A string input searches for the argument as a substring, in **code
point** offsets (`"🇬🇧oo" | indices("o")` is `[2, 3]`; `"😀x😀" | indices("😀")`
is `[0, 2]`), as DESIGN.md "Values" requires. Anything else is the input
indexed by the argument (`{"a": 1} | indices("a")` is `1`, `{} | indices("a")`
is `null`, `null | indices(1)` is `null`), and anything that indexing refuses
raises what indexing raises (`1 | indices(1)` is `Cannot index number with
number (1)`).

A match may overlap the last: `"aaa" | indices("aa")` is `[0, 1]`, and
`[1, 1, 1] | indices([1, 1])` is `[0, 1]`. An empty needle matches nowhere:
`"abc" | indices("")` is `[]`, `[1, 2] | indices([])` is `[]`, and so
`index("")` and `rindex("")` are `null` (L47). (The local jq 1.7 binary returns
byte offsets on multibyte strings and no key in its "Cannot index" message;
jq 1.8.2's `jv_string_indexes` counts code points and `jv_aux.c`'s `jv_get`
carries the key, and the probe of the 1.8.2 source wins over the 1.7 binary.)

## The form

`indices/1` is a `fn` builtin: one call for each output of its argument (the
first argument varying fastest, as L12-call runs `fn` builtins), so
`[1, 2, 1] | indices(1, 2)` yields `[0, 2]` then `[1]`. The string search is a
plain scan over the code point arrays (`Array.from`), advancing one code point
after each match.
