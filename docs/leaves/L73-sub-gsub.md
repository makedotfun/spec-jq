# L73-sub-gsub — sub and gsub

`sub/2`, `sub/3`, `gsub/2` and `gsub/3`, carried out as jq-1.8.2's own definitions (src/builtin.jq) on
L70's `matches`. Main file `src/builtins/sub-gsub.js`. Parent: L70-regex. Weight 5, layer builtins.

## The definitions, and what they imply

```jq
def sub($re; s; $flags):
   . as $in
   | (reduce match($re; $flags) as $edit
        ({result: [], previous: 0};
            $in[ .previous: ($edit | .offset) ] as $gap
            | [reduce ( $edit | .captures | .[] | select(.name != null) | { (.name) : .string } ) as $pair
                 ({}; . + $pair) | s ] as $inserts
            | reduce range(0; $inserts|length) as $ix (.; .result[$ix] += $gap + $inserts[$ix])
            | .previous = ($edit | .offset + .length ) )
          | .result[] + $in[.previous:] )
      // $in;
def sub($re; s): sub($re; s; "");
def gsub($re; s; flags): sub($re; s; flags + "g");
def gsub($re; s): sub($re; s; "g");
```

- **The replacement's input is the match's capture object**: the named captures only, in pattern order,
  a group that did not take part as `null`, a later duplicate name overwriting an earlier one. Unnamed
  groups never appear: `sub("(b)"; .)` on `"abc"` raises `string ("a") and object ({}) cannot be added`.
- **A replacement stream builds a frontier, not a cross product.** All outputs of `s` at one match are
  collected into `$inserts`; the state `.result` is an array of partial strings, and at each match the
  ix-th partial gains `$gap + $inserts[$ix]`. A partial past the end of a match's inserts is left
  untouched — it does not even gain the gap (`gsub("[ab]"; "x", "y")` on `"ab"` is `"xx"`, `"yy"`, never
  `"xy"`). A match with more inserts than partials starts the new partials from that match's gap
  (`... then "z" else ("x","y") end` on `"a1b2c"` gives `"azbxc"`, `"byc"` — the tail is appended to
  every partial). A match whose inserts are empty extends nothing, but `previous` still moves past it,
  so its gap and its text vanish from every partial; if the frontier ends empty — no match, or no insert
  anywhere — the definition's `// $in` yields the input unchanged (`gsub("b"; empty)` on `"ab"` is
  `"ab"`).
- Concatenation is jq's `+` (L09's `add`): a `null` insert contributes nothing, and a non-string insert
  raises against the gap, e.g. `string ("a") and number (5) cannot be added`. An error of `s` at any
  match aborts the whole call; `s` never runs for a match that does not occur.
- **The pattern and flags are value streams.** The body runs once per (pattern, flags) pair, the flags
  varying fastest, each stream pulled lazily — an error in a stream is raised only when that pair is
  reached, and before any check inside the pair. gsub's flags are the argument's outputs each with `"g"`
  appended by `+`, so `gsub("b"; "x"; 1)` raises `number (1) and string ("g") cannot be added` before
  matching. `sub` without a flags argument passes `""`; the `g` flag (given or appended) is what makes
  `sub` replace every match, and `p` does not imply it.

## Errors, in jq's order

Within one pair: a non-string input first (`number (123) cannot be matched, as it is not a string`),
then the pattern — an array pattern is always refused here (`array (["b"]) is not a string`), though
`match` itself accepts one when its flags argument is omitted, and any other non-string pattern is
`<type> (<value>) is not a string` — then the flags type and the pattern's validity, which are L70's
`matches` checks (an unknown flag character is `<flags> is not a valid modifier string`).

## Where this parts from jq

Only where L70 does: the `l` flag is accepted but the search keeps JavaScript's leftmost-first order,
and the three structural RegExp limits named in docs/leaves/L70-regex.md apply to the matches this leaf
consumes. Slices and offsets are in code points throughout, as L70 reports them.
