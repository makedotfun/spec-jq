# L22-foreach

`foreach SOURCE as PATTERNS (INIT; UPDATE; EXTRACT)` and its two-argument form
`foreach SOURCE as PATTERNS (INIT; UPDATE)`, in `src/eval/foreach.js`: the prefix syntax `foreach` and the
`Foreach` node (`source`, `patterns`, `init`, `update`, `extract`, with `extract` null in the two-argument
form). Wave 2, weight 3, parent L17-reduce, whose parser and binder this leaf mirrors.

## Semantics

The parser reads the source with `p.parseExpr(BINDING_POWER.as.bp)`, so it stops at `as`; the binder is
`parseBinder` from L05-vars, so `foreach` binds exactly like `as` and `reduce` do, through
`src/core/patterns.js`. INIT is parsed in the enclosing scope — the bound names are not visible in it
(`foreach (1,2) as $x ($x; .+$x)` is a compile error, as in jq) — while UPDATE and EXTRACT are parsed under
the binder's scope.

Evaluation threads one state per INIT output:

- For each output of INIT, run on the original input in the enclosing environment, the SOURCE runs afresh
  on the original input, and each of its items steps the state once. An empty INIT or an empty SOURCE
  yields nothing.
- A step binds the item through the patterns and runs UPDATE with `.` set to the state. Every output of
  UPDATE is emitted: through EXTRACT — run on that output, with `.` the new state and the item still
  bound — when there is one, and as the state itself when there is none.
- The state the next item steps from is the **last** output of UPDATE. The state does not branch: all of
  UPDATE's outputs are emitted, but only the last is carried forward.
- A step whose UPDATE yields nothing emits nothing and leaves the state **null** for the next step (so a
  following `. + $x` sees null, and a following `. * $x` raises jq's `null (null) and number ...` error).
- An error in the SOURCE, the UPDATE or the EXTRACT aborts the whole foreach, after the outputs already
  produced; the error's value is jq's.

Both state rules were probed against jq rather than assumed: `foreach (1,2) as $x (0; .+$x, .+10*$x)` is
`1, 10, 12, 30` (not a branching `1, 3, 21, 10, 12, 30`), and after an empty step the state reads back as
`null` by direct extract and by `type`.

## Verification

- Public examples: 5/5 through `tools/run.mjs` (with the L08/L10/L20 files overlaid locally, as ex1–ex4's
  filters use `[...]` and `/`; the overlays were restored afterwards).
- Differential battery against the system jq: 35/38 exact matches over 38 filters (accumulation, extracts,
  branching and empty updates, multiple INIT outputs, nesting, shadowing, source/update/extract/init
  errors with outputs before them, a non-string error value, object-value sources). The 3 divergences are
  the system jq's (1.7) own gaps, each adjudicated by a public example from the case store, which follows
  jq 1.8.2: ex5 (multiple INIT outputs re-run an input-dependent source), ex2 (a `/` inside the source)
  and ex3 (a `foreach` as the source of an outer `as`) are all cases this leaf passes and jq 1.7 fails or
  refuses to compile.
- Regression: the L04-basics, L05-vars and L17-reduce example sets still match their expected records
  (7/7, 1/1, 6/6).
- `test/L22-foreach.test.js`: 7 tests, all passing.
