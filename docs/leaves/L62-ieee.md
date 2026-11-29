# L62-ieee — infinite, nan, isinfinite, isnan, isnormal

Claim group G07-ieee. Parents: L10-multiplicative, L12-call.

## Builtins

- `infinite/0`, `nan/0`, `isinfinite/0`, `isnan/0`, `isnormal/0` (`src/builtins/ieee.js`).

## Semantics (jq 1.8.2)

jq's `src/builtin.c` at tag `jq-1.8.2` implements the three predicates in C over the
number value, each giving false on a value that is not a number:

- `isinfinite` is true only for +infinite and -infinite (C `isinf`).
- `isnan` is true only for NaN (C `isnan`).
- `isnormal` is true only for a normal double (C `isnormal`): finite, nonzero, and
  no smaller in magnitude than the smallest normal double
  (2.2250738585072014e-308). So -0, subnormals such as 5e-324,
  infinities and NaN are all not normal. JS has no native check for this; the bound
  above is the implementation. (Number.MIN_VALUE is 5e-324, the smallest subnormal,
  not the smallest normal.)
- `infinite` is +infinite, `nan` is NaN; `-infinite` and `-nan` are their negations.

## Errors

None of the five raises, on any input.
