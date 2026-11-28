# L07-iterate — `.[]` and `.[]?` over arrays and objects

## What was built

- `src/eval/iterate.js` (whole file, replaces the seed stub): the postfix
  `[]` syntax, the `Iterate` node (`target`, `optional` for `.[]?`), and the
  shared `entriesOf` export.
- `test/L07-iterate.test.js`: the public example plus oracle cases for this
  leaf — arrays, objects in insertion order, empty inputs, every
  non-iterable type and its jq 1.8.2 error message, the optional form, and
  the `entriesOf` pairs.
- This file: notes only.

## Semantics

- An array yields its elements in order; an object yields its values in key
  insertion order. Empty arrays and objects yield nothing, without error.
- Any other value raises `Cannot iterate over <type> (<value>)` — the jq
  1.8.2 wording, with the value in parentheses.
- `.[]?` swallows only the iteration error itself: a non-iterable value
  yields nothing. An error from the target before the iteration still rises,
  and outputs already produced stay produced.
- `entriesOf(value)` returns the `[key, value]` pairs `.[]` walks, in the
  same order (an array's keys are its indices), and raises the same error
  for values that cannot be iterated.

## How to check

From the repository root, with Node 22 or later:

```sh
node tools/run.mjs --cases examples --out /tmp/spec-jq-result.json
```

then compare every case's record against the canonical expectation with the
script in the README ("Checking on your own machine"). The leaf's own
public case is `L07-iterate.ex1` in `examples/L07-iterate.json`.

Lint the files the leaf sends:

```sh
(cd tools/gate && npm ci)
tools/gate/node_modules/.bin/eslint -c tools/gate/eslint.config.mjs --max-warnings 0 src/eval/iterate.js test/L07-iterate.test.js
```

Run the leaf's tests:

```sh
node --test test/L07-iterate.test.js
```
