# L54-split-join — split, join

Leaf, weight 3. Parents: L12-call, L15-try.

## Builtins

- `split/1`, `join/1` (`src/builtins/split-join.js`).

## Semantics (jq 1.8.2)

`split` is jq's own C builtin (`src/builtin.c` at tag `jq-1.8.2`); `join` is jq's own
definition in `src/builtin.jq`:

- `split(s)` splits the input string on the plain string `s`, non-overlapping, in code
  points (`"aaa" | split("aa")` gives `["", "a"]`, `"aaaa" | split("aa")` gives
  `["", "", ""]`). An empty separator splits into the input's code points, and an empty
  input splits into `[]` whatever the separator is. Leading and trailing empty pieces are
  kept (`"a,b," | split(",")` gives `["a", "b", ""]`).
- `join(s)` is `reduce .[] as $i (null; (if .==null then "" else .+$x end) + ($i | if
  type=="boolean" or type=="number" then tostring else .//"" end)) // ""`. The input is
  iterated as `.[]` is, so an object joins its values in insertion order and anything
  else raises `Cannot iterate over ...`. Numbers and booleans are written with `tostring`
  (`[0, -0] | join(",")` gives `"0,-0"`), nulls as empty (`[null, "a"] | join(",")`
  gives `",a"`), and arrays and objects are added with `+`, so they raise its error
  (`[["a"], "b"] | join(",")` raises `string ("") and array (["a"]) cannot be added`).
  The separator is never used for one element, so `["a"] | join(1)` gives `"a"`.

## Errors

- `split` on anything but two strings: `split input and separator must be strings`, e.g.
  `1 | split(",")` and `"abc" | split(1)` both raise it.
- `join` on a non-iterable input: `Cannot iterate over <type> (<value>)` (L07-iterate),
  e.g. `"abc" | join(",")` raises `Cannot iterate over string ("abc")`.
- `join` where an element or the separator cannot be added: `<type> (<value>) and
  <type> (<value>) cannot be added` (L09-additive's `+`), e.g. `["a", "b"] | join(1)`
  raises `string ("a") and number (1) cannot be added`.
