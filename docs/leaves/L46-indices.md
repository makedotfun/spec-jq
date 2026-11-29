# L46-indices

The builtin `indices/1` in `src/builtins/indices.js` (claim group G05-indices, with L47-index-rindex).

jq 1.8.2 defines `indices` in jq itself (src/builtin.jq), over `jv_get` and the C `_strindices`:

```
def indices($i): if type == "array" and ($i|type) == "array" then .[$i]
  elif type == "array" then .[[$i]]
  elif type == "string" and ($i|type) == "string" then _strindices($i)
  else .[$i] end;
```

This leaf is that definition, step for step:

- **Array input, array needle** — L06's `indexValue` by the needle: `jv_array_indexes`. Every start index
  where a window of the needle's length equals the needle element by element (`jv_equal`). Overlapping
  occurrences count (`[1,1,1] | indices([1,1])` is `[0,1]`); the window must lie whole inside the array
  (`[1] | indices([1,null])` is `[]`); an empty needle occurs nowhere (`indices([])` is `[]`).
- **Array input, any other needle** — `indexValue` by the needle wrapped in a one-element array: the
  positions of the elements equal to the needle, whatever its type (`[null,1] | indices(null)` is `[0]`,
  `[1,2] | indices("a")` is `[]`).
- **String input, string needle** — `jv_string_indexes` (src/jv.c): every offset where the needle occurs,
  counted in **code points**, never UTF-16 units (`"🇬🇧oo" | indices("o")` is `[2,3]`). Overlaps count
  (`"aaa" | indices("aa")` is `[0,1]`); an empty needle occurs nowhere (`"abc" | indices("")` is `[]`).
  Implemented by exploding both strings to code points and running the same window scan; jq's byte-wise
  `memmem` scan finds the same starts, as a well-formed needle can only match at a code point boundary.
- **Anything else** — the plain index of the input by the needle, `indexValue` unmodified: an object by a
  string gives the value or `null` (`{"a":1} | indices("a")` is `1`, not `[1]`), `null` by a string, number
  or object gives `null`, a string by an object slices, and the rest raise jv_get's error verbatim
  (`Cannot index string with number (1)`, `Cannot index null with array ([1])`, …).

The exported `indices(input, needle)` is the one function L47's `index` and `rindex` are defined through.
