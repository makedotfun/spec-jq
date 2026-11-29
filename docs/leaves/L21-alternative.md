# L21-alternative: `a // b`

The alternative operator, in `src/eval/alternative.js`: the infix `//` (binding power 30,
right-associative, read by the parser core) and the evaluator of the `Alternative` node
(`{kind, left, right}`).

## Semantics (jq 1.8.2, checked against the binary)

- `a // b` yields every output of `a` that is neither `false` nor `null`, in `a`'s order.
  `0`, `""`, `[]` and `{}` are kept: only `false` and `null` are dropped.
- Only when `a` yields no kept output at all — an empty stream, or `false`/`null` only — does
  `b` run, on the same input, and its outputs take the place of `a`'s.
- `b` is lazy: it is never evaluated while `a` can still produce, and never once `a` has
  produced a kept output. `(1, 2) // error` gives `1, 2` and no error.
- The left stream is lazy too: a consumer that stops early (`limit`, `first`) never pulls the
  rest of `a`, so an error waiting there is never raised.
- **Errors are not dropped.** An error raised by `a` propagates, after the outputs `a` already
  gave: `(1, error("x"), 2) // 99` gives `1` and then raises `"x"`, and `error // 42` raises.
  An error raised by `b` propagates the same way. Suppressing an error is `try`'s job, or the
  postfix `?`'s: `(error("x")? // 5)` gives `5`. (The dag's short title for this leaf says
  "errors in `a` suppressed"; the binary the cases are checked against does not suppress them,
  and this leaf follows the binary.)
- A `break` crosses the operator untouched: the evaluator catches nothing, so the `Break`
  signal reaches its `label` exactly as it does across `try`.

## Path mode

This leaf registers no path evaluator for `Alternative`. Until L27-paths-control lands one,
`path(a // b)` and the assignments follow core's identity rule for the node, as DESIGN.md's
"Path mode" describes.
