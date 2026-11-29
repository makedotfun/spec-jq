# L25-destructure-alt

Destructuring alternatives `?//`: the next pattern on an error, every variable bound. One file,
`src/eval/pattern-alternatives.js`.

## The form

`E as P1 ?// P2 ?// ... | Q` tries its patterns in order. The `?//` syntax entry reads the patterns after
the first (L05-vars's `parseBinder` hands it the first) and returns the list; the `Alternatives` binder runs
them. A pattern is `$name`, `[...]` or `{...}` as L24 reads them, so `. as [$a] ?// $a | $a` and
`. as {a: $x} ?// $x | $x` both parse, while `. as [$a] ?// | $a` and `. as ?// $a | $a` are compile
errors, as jq-1.8.2 refuses them.

## The values

An error in the pattern match retries the next alternative: `. as [$a] ?// $a | $a` on `1` is `1`, and
`. as {a: $x} ?// $x | $x` on `1` is `1` (indexing a number fails, so the plain `$x` binds the whole
value). An error in the body does the same: `. as [$a] ?// $a | if $a == 1 then error("x") else $a end`
on `[1]` is `[1]`. Outputs an alternative already yielded stay — `. as [$a] ?// $a | ($a, error("x"))` on
`[1]` yields `1`, then `[1]`, then raises `"x"` — and the last alternative's error propagates
(`. as [$a] ?// $a | error("boom")` on `[1]` raises `"boom"`).

Every variable of every alternative is bound in the body, null where its alternative does not bind it:
`. as [$a] ?// {b: $b} | [$a, $b]` on `[1]` is `[1, null]`, on `{"b": 2}` is `[null, 2]`, and a missing
array element is null the same way (`. as [$a, $b] ?// $a | [$a, $b]` on `[1]` is `[1, null]`). A variable
an outer binder bound is nulled too, not kept: `5 as $a | [1] as [$b] ?// $a | [$a, $b]` is `[null, 1]`.

Two shapes retry nothing. A match that binds nothing is no error: `. as {(empty): $v} ?// $v | $v` on
`{"a": 1}` yields nothing, and `. as [$a] ?// $a | empty` on `[1]` yields nothing. And a body error
abandons the whole alternative, not just the one binding: `. as {("a","b"): $x} ?// $x | if $x == 1 then
error("e") else $x end` on `{"a": 1, "b": 2}` is the whole object, not `2`.

`reduce` and `foreach` bind through the same entry point (`core/patterns.js`), so their binders take
alternatives too: `reduce .[] as [$a] ?// $a (0; . + $a)` on `[[1], [2], 3]` is `6`.

## Out of scope

The design doc names four shapes jq-1.8.2 reaches further on that no hidden case holds: an error raised
downstream of a parenthesised binder, a `reduce` or `foreach` over a binder whose update raises under an
alternative that is not the last, a name bound twice in one alternative (jq keeps the last value), and a
`break` through a `?//` binder. This leaf guards only its own body.
