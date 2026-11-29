# L08-collections

`[...]` and `{...}` with every key form jq takes (DESIGN.md "Leaves", weight 3, parents: L05-vars, L06-access).

## Files

- `src/eval/collections.js` — the whole leaf: the `[` and `{` prefix parse functions, the `ArrayCons`
  and `ObjectCons` evaluators, and the parse-time constant folding of `(query)` keys.
- `test/L08-collections.test.js` — unit tests in the style of `test/L07-iterate.test.js`.
- `docs/leaves/L08-collections.md` — this note.

## Semantics (jq-1.8.2, checked against the jq-1.8.2 binary)

Arrays:

- `[E]` gathers every output of `E` into one array, in order; `[]` is `[]`. The body is a whole query, so
  `[1 as $x | $x]` and `[def f: 1; f]` work, and `[1,2,]` does not compile.

Objects:

- `{...}` builds one object per combination of its entries: the first entry's outputs are outermost, and
  within an entry each key's outputs are outermost and each value's fastest, so `{("a","b"): (1,2)}` is
  `{"a":1},{"a":2},{"b":1},{"b":2}` and `{a: (1,2), b: (3,4)}` is `{"a":1,"b":3},{"a":1,"b":4},
  {"a":2,"b":3},{"a":2,"b":4}`. A later key replaces an earlier one in place (`{"b":1,"a":2,"b":3}` is
  `{"b":3,"a":2}`). A trailing comma is allowed (`{a: 1,}`); a missing comma is not.
- A value is an expression with `|` allowed (DESIGN.md "Grammar notes"): each side is read with
  `p.parseExpr(BINDING_POWER.as.bp)` and joined on `|`. So `{a: .a + 1}`, `{a: if . then 1 else 2 end}`
  and `{a: .a == 1}` work, while `{a: 1 as $x | $x}` and `{a: def f: 1; f}` do not compile, exactly as
  in jq-1.8.2.
- Key forms: a literal string `"k"`; an identifier `k` (keywords too: `{if: 1}`, `{true: 1}`, `{a::b: 1}`);
  a string with interpolation `"\(...)"`; a `(query)`; and the shorthands `{a}`, `{"a"}`, `{if}`, `{$a}`,
  each standing for `{key: .key}` (`{a}` is `{key: Literal "a", value: Index(Identity, Literal "a")}`).
  A `$name` with a colon takes the variable's value as its key (`"k" as $a | {$a: 2}` is `{"k":2}`).
  A `(query)` key requires its colon. `$__loc__` and `@format` are no key form. `$__loc__` is out of scope
  for every wave (DESIGN.md "Out of scope"), so `{$__loc__}` does not compile here.
- A key that is not a string raises `Cannot use <type> (<value>) as object key` when it runs, after the
  outputs before it (`{("a",1): 2}` yields `{"a":2}` first). The value is quoted as `dumpTrunc` writes it.

Constant keys are checked while parsing (DESIGN.md "Constant object keys"): a `(query)` key that folds to a
constant that is not a string does not compile (`{(1): 2}`, `{(1+1): 2}`, `{(null): 1}`, `{(true): 1}`,
`{([]): 1}`, `{({}): 1}`, `{([1, 2]): 3}`, `{({a: 1}): 2}`, `{(1 < 2): 3}`). A node folds when it is a
`Literal`, a `Template` without interpolation, a `.` piped into or out of a constant (`. | 1`, `1 | .`,
`1 | . | .`), a `Binary` of constants whose operator does not raise on them (`1+1` folds to `2`, `1/0`
does not fold), `[]` or an array of constants joined by a left-nested `,` (`[1, 2, 3]`, not `[1, (2, 3)]`),
or an object of constants with string keys. `1 | 2` does not fold (a pipe of two constants is not a `.`
pipe), nor do `,`, calls, `and`/`or`, `if` or `try` (`{(-1): 2}` and `{(1, 2): 3}` fail at run time, not at
compile time). The fold calls the operator the registry holds, so a `*`, `/` or `%` fold works once
L10-multiplicative lands; until then its operator is still a stub, the fold declines, and the case fails
at run time on the stub, as any use of those operators does in this tree.

No value is ever changed in place: every array and object is built new, on a null-prototype object.

## A note on the local binary

`/usr/bin/jq` is 1.7, and 1.7 is not 1.8.2 here: its object values are Term-only, so `{a: .a + 1}` and
`{a: if . then 1 else 2 end}` do not compile there, and its `Cannot index` messages lack the parenthesised
key (`Cannot index number with string "a"`, `Cannot index string with number`). The reference is 1.8.2,
which accepts full expressions as object values and writes the messages as DESIGN.md quotes them. The
differential harness below runs against the 1.8.2 binary for that reason.

## Known limits (not this leaf's)

- `{(-0): 1}` should raise `Cannot use number (-0) as object key`, but the landed L09's `negate` returns
  `+0` for `0` (`src/eval/additive.js`: `a === 0 ? 0 : -a`), so this tree raises it for `(0)`. That is a bug
  in a landed parent, outside this leaf's owned paths (DESIGN.md "A bug in a landed parent"); it is left
  for the house fix, and the case is not in this leaf's tests. (The literal `-0` is wave-4 territory
  anyway: DESIGN.md "Where a JavaScript clone parts from jq-1.8.2".)

## Verification

- `node tools/run.mjs --cases examples`: all 15 L08 examples match their canonical records, and every
  example whose `needs` are all landed (98 of them, L08 included) matches — no regression.
- A differential harness against the jq-1.8.2 binary (6,094 filter/input pairs: array and object
  construction in every key form, multi-output keys and values, shorthands, duplicate keys, the whole
  constant-fold matrix, compile errors, and every error message through `try (...) catch .`): zero
  differences, error strings compared letter for letter.
- `node --test test/L08-collections.test.js` passes (8 tests).
- ESLint gate on the leaf's two code files is clean.
