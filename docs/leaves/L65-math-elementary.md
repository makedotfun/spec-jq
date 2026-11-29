# L65-math-elementary

`exp`, `exp2`, `exp10`, `expm1`, `log`, `log2`, `log10`, `log1p`, `sin`, `cos`, `tan`, `asin`, `acos`,
`atan`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh` — all arity 0 — registered in
`src/builtins/math-elementary.js`. Each is jq-1.8.2's libm builtin, answered by JavaScript's `Math.*`
(`exp2` and `exp10` are `Math.pow(2, x)` and `Math.pow(10, x)`, which JavaScript does not provide as
builtins).

A non-number input raises `<type> (<value>) number required` (DESIGN.md "Math (G07, L64 to L69)"), the
same shape L64's rounding builtins use. A domain error is NaN, not an error: `log(-1)`, `asin(2)`,
`acosh(0.5)`, `atanh(2)` and `log1p(-2)` all give NaN (jq prints `null`); `log(0)` and `log1p(-1)` give
`-infinite`; `exp(1000)`, `exp10(400)` and `sinh(1000)` give `infinite`. Non-finite inputs follow libm:
`sin`/`cos`/`tan` of either infinity is NaN, `atan` of ±infinite is ±π/2, `exp` of -infinite is 0,
`expm1` of -infinite is -1, `tanh` of ±infinite is ±1. `-0` is kept where libm keeps it (`sin`, `tan`,
`atan`, `asinh`, `sinh`, `tanh`, `expm1`, `log1p` of -0 are -0); the runner canonicalizes -0 to 0.

Where V8's `Math.*` differs from glibc 2.39 in the last bit (for example `cos(0.1)`, `tan(7)`,
`atan(π)`, `log(3)`), the design posts no hidden case (DESIGN.md "Math beyond IEEE basics"), so the
implementation needs no correction there; the comparison battery against jq 1.8.2 records those
1-ulp differences explicitly.

Public examples: `L65-math-elementary.ex1`, `ex2` and `ex3` all pass (`range` (L34) landed upstream, so ex2/ex3 run on the real implementation).
