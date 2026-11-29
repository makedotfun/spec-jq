# L70-regex

`test` and `match` over jq's regex subset (Oniguruma 6.9.10 under jq's Perl-NG syntax): literals, `.`, classes,
`\d \w \s \b` and their negations, groups (capturing, non-capturing, named, lookahead), alternation, greedy and
lazy quantifiers, `^` and `$`. Flags `g i x n` as jq documents them, `m` and `p` both letting `.` match a newline,
`s` changing nothing, `l` taking the longest match anywhere in the searched text — longest in UTF-8 bytes, the
earliest start on a tie. Offsets and lengths count code points.

The one-argument forms take a string regex, or an array `[regex, flags]`; the two-argument forms take a string
regex and a string-or-null flags. The checks run in jq's order — the one-argument forms check the regex's shape
before the input, the two-argument forms the input first — so the errors are jq's: `<type> not a string or array`,
`<type> (<value>) cannot be matched, as it is not a string`, `<type> (<value>) is not a string`, and
`<flags> is not a valid modifier string`.

A match is `{offset, length, string, captures}`, each capture `{offset, length, string, name}`; a group that does
not take part is `{"offset": -1, "length": 0, "string": null, "name": <its name or null>}`, while a group that
matches empty takes part with its span. With `g` the search steps past each match, one code point past an empty
one; with `n` empty matches are skipped, taking the first non-empty at each start.

`matches(input, regex, flags, testOnly)` is the shared helper L71 to L73 build on: jq's `_match_impl`, the match
objects, or one boolean when `testOnly`.

The engine is an original backtracking matcher over code points (`src/builtins/regex/engine.js`), fed by a
recursive-descent parser (`src/builtins/regex/parse.js`). A pattern jq refuses to compile raises
`Regex failure: <message>`.
