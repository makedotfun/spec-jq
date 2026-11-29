# L23-label-break

`label $name | Q` and `break $name`, in `src/eval/label.js`. After jq-1.8.2's `gen_label` / `gen_break`
(src/compile.c) and its `BREAK` opcode (src/execute.c).

## What it registers

- `statement label`: reads the `$name`, the `|`, and the whole query after it as the label's body, parsed
  under a scope with the label bound. Node `Label {name, body}`.
- `prefix break`: reads the `$name` and resolves it while parsing. Node `Break {name}`.
- The `Label` and `Break` node evaluators.

## Semantics

- The label evaluates its body in an environment where the name is bound to a fresh unique id, created on
  every entry of the label (each pipe step, each call of an enclosing def gets its own). Outputs pass through
  unchanged until a `Break` carrying that id reaches it; the label then ends, keeping the outputs already
  produced. A `Break` of any other id — an outer label's — is rethrown untouched, so
  `label $a | (label $b | break $a), 5` produces nothing: the break crosses the inner label and ends the
  outer one, `, 5` included.
- `break $name` throws core's `Break` with the id the runtime environment holds for the name. It is not a
  `JqError` and not an `Error` at all, so `try` never catches it (jq-1.8.2; the local jq-1.7 binary does
  catch it — that is the one known divergence of this leaf's differential battery, and DESIGN.md's Errors
  section settles it for 1.8.2). Ordinary errors raised inside a label body propagate as errors, after the
  outputs before them.
- Because the id travels in the environment, a break inside a `def` unwinds to the label that encloses the
  def's definition: `label $x | def f: (1, break $x, 2); f, 9` is `1`. A def body is parsed in L16's deferred
  scope, so the break may also name a label bound inside the body itself.
- Labels and variables are separate namespaces: `. as $x | label $x | ($x, break $x)` reads the variable and
  breaks the label independently.

## Name resolution

A `break $name` whose name no enclosing `label` binds is a compile error (jq: `$*label-x is not defined`;
here a `JqCompileError`, whose text is never compared). One exception, as in jq and as for unknown calls
(L12-call): inside a def body the unresolved name is pushed to the scope's `*unresolved` sink instead of
failing, and L16's reachability walk fails the compile only if some reached call chain enters that def.
So `def f: break $x; 1` is `1`, while `def f: break $x; label $x | f` does not compile — the label after the
def does not enclose the break inside it.

## Verification

- Public examples: 4/4 through `tools/run.mjs`, with the sibling leaves the cases name in `needs` overlaid
  (L08-collections, L10-multiplicative, L20-map-select, L22-foreach — all landed or pre-built on the same
  head); ex3 (the unbound break) passes with no overlay.
- Differential battery vs the system jq: 35 filters — nesting, shadowing, sibling branches, breaks across
  def calls and as filter arguments, breaks in `reduce`/`foreach` updates and sources, object construction,
  the deferred-def cases, unbound-label compile errors — 34 identical, plus the `try` divergence above.
- Regression: the L04/L07/L12/L15 example sets give identical records with this leaf and with the stub
  (44 pass, the same 2 pre-existing failures both ways: an L10 string-repeat limit and L15-try.ex26).
