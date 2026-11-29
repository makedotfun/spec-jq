# L34-range

`range(n)`, `range(a; b)` and `range(a; b; step)`. Main file `src/builtins/range.js`; it registers the
three `range` builtins in `gen` form. Parents: L12-call (landed), L08-collections (landed). Weight 2,
layer builtins.

## Argument tuples

`range/1` is `range(0; n; 1)` and `range/2` is `range(a; b; 1)`. The arguments are filters: every tuple
of their outputs gives one sequence, the **first argument varying slowest** (so `[range(0,1; 3,4)]` runs
the bounds `(0,3)`, `(0,4)`, `(1,3)`, `(1,4)` in that order — not the `argCombos` order of `fn` builtins).
Each argument is evaluated in its own closure environment, and inner arguments are re-evaluated for every
outer tuple, exactly as jq's backtracking re-enters them. An argument with no output gives no tuples.

## The bounds check

Only the two bounds are checked: a bound that is not a number raises the JqError
`Range bounds must be numeric`. The check runs **per tuple, after all three arguments of that tuple have
been evaluated** — an error raised while evaluating the step argument (or a later bound) surfaces before
the check, and a bad bound in a later tuple raises only after the earlier tuples' sequences are done.
NaN and the infinities are numbers and pass the check.

## The step: direction and arithmetic

The step is never checked. Its direction is its place in jq's total order against `0`
(L11-compare's `compare`):

- greater than `0` — every positive number, and every string, array or object: ascending;
- less than `0` — every negative number, `null`, the booleans, and NaN (NaN orders below every number):
  descending;
- equal to `0` — `0` and `-0`: no direction, the sequence is empty.

A sequence yields its bound, then repeatedly the jq `+` of the previous value and the step
(L09-additive's `add`), while the value is still strictly on the bound's side of the other bound in the
total order. Consequences, all as in jq:

- fractional steps accumulate by repeated addition, so `[range(0; 1; 0.1)]` ends at
  `0.9999999999999999` (eleven values) and `[range(0; 0.3; 0.1)]` is `[0, 0.1, 0.2]`;
- a step jq's `+` rejects raises only after the values before it: `range(0; 10; "c")` yields `0`, then
  `number (0) and string ("c") cannot be added`;
- a null step is the identity of `+`, so `range(10; 0; null)` repeats `10` forever;
- NaN as a bound or step follows the order: `[range(5; 0; nan)]` is `[5]`, `range(nan; 5)` never ends.

## Laziness

Everything is generators end to end: tuples are produced on demand and each sequence yields one value
at a time, so `limit(3; range(0; 1e9))` and consumers that stop early never materialise a span, and an
unbounded sequence (a null step, a NaN bound) simply never finishes rather than exhausting memory first.

One known divergence from jq 1.7 (not from jq 1.8.2's order, which this follows): 1.7's C loop stops on
a raw `>=` test that NaN never satisfies, so its `range(0; nan)` ascends forever; under the total order
of DESIGN.md, `0` is already past `nan`, and the sequence here is empty.
