# L73-sub-gsub

`sub/2`, `sub/3`, `gsub/2` and `gsub/3` are generator builtins, registered in `src/builtins/sub-gsub.js`.
They run on L70's `matches()`: the regex is the first argument, the replacement a filter, the flags the third
argument of the three-argument forms (`sub/2` carries no flags, `gsub/2` carries `"g"`). `gsub` appends `"g"` to
its flags with `+`, so a flags value that is no string raises the `+` operator's message there, before any
matching; `sub` hands its flags to `matches()` unchanged, where a value that is no string raises
`<type> (<value>) is not a string` and an unknown flag raises `<flags> is not a valid modifier string`. A
non-string input raises `<type> (<value>) cannot be matched, as it is not a string`, and a non-string regex
raises `<type> (<value>) is not a string`, both from `matches()`.

The value arguments bind as jq's `def sub($re; s; $flags)` does: the regex outermost, the flags innermost, so
`sub(("a", "b"); "X"; ("", "i"))` answers in the order `("a", "")`, `("a", "i")`, `("b", "")`, `("b", "i")`. An
argument that yields nothing yields no output at all.

The substitution follows builtin.jq's `sub` exactly: over the matches in order, each match's gap (the input
between the previous match's end and this match's start, sliced by code points) plus each output of the
replacement, run on the object of that match's named captures, extends result index `ix`; the result of index `i`
replaces every match by that match's output `i`, not the outputs multiplied over the matches. A match whose
replacement yields nothing extends nothing, so its gap and text are swallowed. With no result at all — no match,
or every replacement empty — the input comes back unchanged. The captures object maps each named group to its
string (`null` when the group did not take part; a later group of a repeated name wins), and no unnamed group
appears in it. The gap and the replacement output are joined by `+`, so a replacement output that is no string
raises the `+` operator's message (`string ("a") and object ({}) cannot be added`).

`$` anchors the whole text and also before a final newline, as jq's Oniguruma `\Z` does; L70's engine leaves `$`
as end-of-text only, so this leaf rewrites an unescaped `$` outside a character class to `(?=\n?(?-m:$))`
before matching, leaving escapes, character classes and `(?#...)` comments alone. `^` anchors the whole text
already. Offsets and lengths count code points, as `matches()` reports them.
