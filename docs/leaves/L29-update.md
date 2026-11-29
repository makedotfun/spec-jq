# L29-update

Update-assignment `a |= f` and the builtin `map_values(f)`. Main file `src/eval/update.js`; it registers
the infix `|=`, the `Update` node evaluator, and `map_values/1`. Parents: L28-setpath-del, whose
`setPath`/`deletePaths` do the writing, over L26-paths, whose path mode finds the places and whose
`getPath` reads them back. Weight 5, layer eval.

## How an update runs

The left side is evaluated in path mode on the input (DESIGN.md "Path mode"), and the pairs are taken
one at a time, in the order path mode yields them — lazily, so an error the right side raises for an
early path surfaces before a later path is even computed. A pair whose path is `null` is no path of the
input and raises `Invalid path expression with result <value>`, the message `path(f)` raises; the
invalid-access and invalid-iteration messages of a left side that cannot be walked are path mode's own
(`try ((map(select(.a == 1))[].a) |= .+1) catch .` answers the iterate message, from L26/L27).

For each pair, in turn:

- The value the right side sees is the one **now** at the path, read back from the structure the
  updates so far have built with `getPath`. A path named twice is therefore updated twice:
  `(.[0], .[0]) |= .+1` on `[5]` is `[7]`, and in `(.a, .a.b) |= f` the `.a.b` update reads the `.a`
  the first update just wrote.
- The right side's **first** output replaces the value there, through `setPath` — with all of
  setpath's behaviour: missing structure is created (`null | .a[0] |= 5` is `{"a":[5]}`), arrays pad,
  a slice path splices its replacement in. The rest of the right side is never pulled, so
  `.a |= (1, error("x"))` is a quiet `{"a":1}`.
- A right side with **no** output deletes the path — but not yet. The path is set aside, and only when
  every pair has been read and every replacement made are the set-aside paths deleted together, with
  `deletePaths`, against the positions they named in the input. So `.[0,1] |= empty` on `[0,1,2,3]`
  is `[2,3]` (never a shifting one-at-a-time deletion), a replacement made under a path another pair
  deletes still lands first (`(.[0], .[1]) |= if . == 0 then empty else .+10 end` on `[0,1,2]` is
  `[11,2]`), and a path first replaced and later deleted is deleted (`(.[0], .[0]) |= if . == 0 then
  .+10 else empty end` on `[0,1,2]` is `[1,2]`).

An error anywhere — path mode's, the right side's, `getPath`'s, `setPath`'s — stops the update and
propagates; an update yields exactly one value, the whole rebuilt structure, or nothing but the error.
Nothing is mutated: `setPath` and `deletePaths` build new containers.

Deleting the root is deleting the one empty path: `. |= empty` is `null`. An empty left side
(`(empty) |= f`) names no path and yields the input unchanged. An optional step keeps its meaning:
`.a? |= 5` on `5` is `5`, the pair simply never comes.

## map_values

`map_values(f)` is jq's own definition, `.[] |= f`, carried out literally: the builtin is a `gen` that
evaluates a synthetic `Update` node — an `Iterate` over the identity on the left, the argument node on
the right, in the argument's own env. Its behaviour is therefore the update's behaviour, element by
element and key by key, deletions included (`map_values(empty)` empties the container), and its errors
are the update's: on a value that cannot be iterated, path mode's iteration step raises
`Cannot iterate over number (1)` and its kin.

## A note on one message's text

Reading the current value back goes through L26's `getPath`, and the errors a `|=` raises from that
read — or from a `getpath(...)` on its left side — carry L26's message form, which follows jq 1.7
(`Cannot index number with number`). jq-1.8.2, whose test file this leaf's public examples come from,
adds the key in parentheses (`Cannot index number with number (0)`); that difference is L26's, and it
is the whole of the difference on those cases — the errors are the same errors, at the same steps. The
errors an update raises from its own writing hand (`setPath`) and from path mode's steps already carry
the 1.8.2 text.
