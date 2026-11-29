# L33-add-any-all — add, any, all

Claim group G01-pipeline. Parents: L04-basics, L12-call.

## Builtins

- `add/0`, `add/1`, `any/0`, `any/1`, `any/2`, `all/0`, `all/1`, `all/2`
  (`src/builtins/add-any-all.js`).

## Semantics (jq 1.8.2)

jq defines them in `src/builtin.jq` at tag `jq-1.8.2`:

- `add(f): reduce f as $x (null; . + $x)` and `add: add(.[])`. `add` folds the
  input's elements under `+` (L09-additive), starting from `null`, so `[] | add`
  is `null` and `[null, 1] | add` is `1`. `add(f)` folds the outputs of `f` on the
  input the same way, so `add(.[], 10)` on `[1, 2, 3]` is `16` and `add(empty)`
  is `null`.
- `any(generator; condition): isempty(generator|condition or empty)|not` and
  `all(generator; condition): isempty(generator|condition and empty)`. `any`
  is true when some generator output's condition yields a truthy output, `all`
  is false when some generator output's condition yields a falsy one. A condition
  may yield several outputs: `any` takes the first truthy one, `all` the first
  falsy one, so `[1] | any(.[0]; (. == 2, true))` is `true` and
  `[1] | all(.[0]; (. == 1, false))` is `false`.
- `any(condition): any(.[]; condition)`, `all(condition): all(.[]; condition)`,
  `any: any(.[]; .)`, `all: all(.[]; .)`. The one- and zero-argument forms iterate
  the input's elements (an array's items, an object's values), so `[] | any` is
  `false` and `[] | all` is `true`. Only `false` and `null` are falsy.
- Both stop as soon as the answer is known: `any(true, error; .)` is `true` and
  `all(false, error; .)` is `false`, the `error` never reached. An error met
  before the answer is known propagates: `any(.[0]; (false, error("boom")))`
  raises `boom`.

## Errors

- An input that is not an array or an object: `Cannot iterate over <type> (<value>)`,
  the error of `.[]`, e.g. `1 | add` raises `Cannot iterate over number (1)` and
  `null | any` raises `Cannot iterate over null (null)`.
- Adding two values `+` cannot add: `<type> (<a>) and <type> (<b>) cannot be added`
  (`typeError2` from L09-additive), e.g. `[1, "a"] | add` raises
  `number (1) and string ("a") cannot be added`.
