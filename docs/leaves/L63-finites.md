# L63-finites — isfinite, finites, normals

Claim group G07-ieee. Parents: L10-multiplicative, L12-call.

## Builtins

- `isfinite/0`, `finites/0`, `normals/0` (`src/builtins/finites.js`).

## Semantics (jq 1.8.2)

jq's `src/builtin.jq` at tag `jq-1.8.2` defines all three through the L62 predicates:

- `def isfinite: type == "number" and (isinfinite | not);`
- `def finites: select(isfinite);`
- `def normals: select(isnormal);`

So `isfinite(nan)` is true (NaN is a number and not infinite), and `finites` and
`normals` pass their input through when the predicate holds and otherwise yield
nothing: they **select** a value, they do not map over an array. `1 | finites` is
`1`, `nan | finites` is `nan`, `infinite | finites` has no output, and an array,
object, string, boolean or null has no output from either. The implementation
reuses L62's `isInfinite` and `isNormal` by import rather than duplicating them.

## Errors

None of the three raises, on any input.
