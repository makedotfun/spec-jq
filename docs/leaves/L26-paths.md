# L26-paths

Path expressions: the builtins `path(f)`, `getpath(p)`, `paths` and `paths(f)`, and path mode for `.`, `|`,
`,`, access, slices, iteration, calls, `as` and `def`. Main file `src/eval/paths.js`; it registers the path
evaluators (`definePaths`) of Identity, Pipe, Comma, Index, Slice, Iterate, Call, FuncDef and Bind, and exports
`getPath(value, path)` and `pathsOf(node, value, env)` for the leaves that build on it (L28-setpath-del among
them). Parents: L06-access, L07-iterate, L16-def (landed), L08-collections. Weight 5, layer eval.

## Path mode

In path mode (DESIGN.md "Path mode") each output is a pair `pv = {path, value}`: the path of the input the
output sits at — an array of keys, a slice step being its `{start, end}` object — or `null` when the output is
no path of the input, and the value there (`null` when the path is absent). `core/eval.js`'s `evaluatePaths`
dispatches to the evaluators registered here; a kind with none follows jq's identity rule there.

- **Identity** yields the pair unchanged; **Pipe** threads the pairs of the left side into the right; **Comma**
  runs both sides on the same pair.
- **Index and Slice** share one step. The key (or the slice's bounds, the start outermost) runs in value mode
  on the pair's value before the term, as in L06's evaluators, so the key's outputs are outermost and the
  term's fastest: `path(.a[path(.b)[0]])` on `{"a": {"b": 0}}` is `["a", "b"]`. A pair whose path is `null`
  raises `Invalid path expression near attempt to access element <key> of <value>` before the step runs —
  optional or not, as jq's `INDEX_OPT` checks the path before it indexes (`null | path(1 | .a?)` raises it).
  Otherwise the step is L06's `indexValue`: its own error propagates, or an `optional` step drops it and gives
  no pair (`1 | path(.a?)` is empty). A slice step's key is the `{start, end}` object jq's `gen_slice_index`
  builds, open ends `null`: `path(.[1:])` is `[{"start": 1, "end": null}]`.
- **Iterate** likewise checks the path first (`Invalid path expression near attempt to iterate through
  <value>`), then walks L07's `entriesOf`, one pair per `[key, value]`; an optional `.[]?` over a value that
  cannot be iterated gives no pairs.
- **Call** resolves as the value evaluator does. A user def, a filter-parameter closure, or a jq-source
  builtin is called through L12's `callDefinition` with a path-mode run, so the body is evaluated in path mode
  on the pair at the call site (`def f: .a; path(f)` is `["a"]`; a `$x` parameter still binds values, evaluated
  in value mode). A builtin with a `paths` generator on its definition (only `getpath` here) uses it. Any other
  native builtin follows the identity rule, applied here: it runs in value mode on the pair's value, and each
  output keeps the pair's path when `identical` to the pair's value, else is no path — which is what makes
  `path(.[] | select(.>3))` keep the surviving elements' paths, while `path(.a | map(f))` ends in
  `Invalid path expression with result ...`, map's output being a new array.
- **FuncDef** mirrors L16's evaluator with the rest in path mode; **Bind** runs its source in value mode on the
  pair's value and its body in path mode on the same pair under each binding `core/patterns.js` gives, so a
  variable binds a value and the body's paths stay relative to the binder's input.

`path(f)` itself is `pathsOf` over a fresh `{path: [], value: input}` pair: each pair with a path yields it,
and a pair with none raises `Invalid path expression with result <value>` — after the paths before it, so
`path(.a, 1)` yields `["a"]` and then raises.

## getpath

`getPath(value, path)` is jq's `jv_getpath`. A path that is not an array raises `Path must be specified as an
array`. Each step walks as plain indexing does (an object by a string, an array by a number — truncated, a
negative one from the end — an array or string by a `{start, end}` slice, an array by an array giving the
indices where it occurs, `null` by a string, number or object giving `null`), reusing L06's `indexValue` for
exactly those walks. Every other combination raises the same message as plain indexing in jq 1.8.2:
`Cannot index <value type> with <key type> (<key>)`, the key's truncated dump in parentheses for every key
type — `Cannot index number with number (0)`, `Cannot index number with string ("b")`, `Cannot index null
with boolean (true)`, `Cannot index object with array (["a"])` — exactly L06's `indexError` form, produced
here by `getStep`. (This leaf first wrote the un-parenthesised text, `Cannot index number with string "b"`
and bare type names otherwise: that is jq 1.7's form, and 1.8.2 has no separate getpath message — `f_getpath`
in builtin.c walks with `jv_getpath`, whose steps raise indexing's error. The 1.7 text cost L29-update's
ex5 three of its eight outputs; corrected 2026-11-29 and re-verified: L26 examples 9/9, L29 examples 12/12,
a 38-case differential against the 1.8.2 binary clean but for the known literal-text number class — core's
number dump writes `1e+20` where jq keeps `100000000000000000000`, the same divergence landed L06 shows,
closed by L81.) A scalar met mid-path raises at that step. A path longer than 10000 components is refused
before any walking with `Path too deep` — jv_getpath's own check, the same one L28's `setpath`/`delpaths`
carry: it beats every step error and every bad path element, and only the not-an-array refusal precedes it
(probed against the 1.8.2 binary: a 10001-component path over a number, over a null, and one whose first
element is a boolean all answer `Path too deep`; exactly 10000 walks).

As a builtin, `getpath` is a `gen` whose argument is a value: each of its outputs is one path to walk, so
`getpath(["a"], ["b"])` answers both. In path mode its `paths` generator appends the argument's path to the
pair's path and walks the pair's value; the walk runs even when the pair is no path, so its errors still raise
(`path(1 | getpath(["a"]))` is the indexing error above), and a successful walk of a non-path stays a non-path.

## paths and paths(f)

`paths` enumerates every path of the input but the root, depth-first, a path before the paths inside it:
`[paths]` on `[1, [[], {"a": 2}]]` is `[[0], [1], [1, 0], [1, 1], [1, 1, "a"]]`. `paths(f)` yields a path once
for each output of `f` on the value there that is true in jq's sense (all but `false` and `null`) — the
multiplicity is jq's own: `paths(1, 2)` on `{"a": 1}` yields `["a"]` twice. The root is never a candidate, so
`paths(.)` on `{"a": 1}` is just `[["a"]]`.

## Where this parts from jq, deliberately

DESIGN.md's "Where a JavaScript clone parts from jq-1.8.2, and the cases never look" names one point that
shows here: `identical` compares strings by content and numbers by their double, where jq compares by
reference — so a step that recomputes the very same scalar (`.a | . + 0`) keeps its path in this tree, where
jq would call it no path. That is the core identity rule's documented reading, not a choice of this leaf; the
step messages a plain index or iteration raises are likewise L06/L07's own, propagated unchanged.
