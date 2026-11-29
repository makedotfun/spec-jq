# L72-split-regex

`split/2`, `splits/1` and `splits/2` are generator builtins, registered in `src/builtins/split-regex.js`.
They reuse L70's regex engine (`matches` over the Oniguruma subset) and only cut the input between the
separator matches: the piece before each match, then the rest, keeping every empty piece, at both ends
included. A capture group in the separator is dropped, never kept.

An empty match cuts at its position and the search resumes one byte past it, so a multi-byte code point is
cut again at each of its remaining bytes (each of those cuts lands on the next code point, an empty piece):
`"aéb" | split("")` is `["", "a", "é", "", "b", ""]` and `"a😀b" | split("")` has three empty pieces
after the emoji. A non-empty match resumes at its end. With the `n` flag the empty matches are skipped
instead. The `g` flag is accepted and changes nothing, split is global already, and `l` takes the longest
match, as L70 does.

Two of jq's behaviours need a translation before L70's engine sees the pattern. jq's `$` matches at the
end of the string and before a trailing newline, while JavaScript's `$` matches at the end only, and jq's
line anchors match after a newline only, never before `\r` or at the end after a trailing newline, while
JavaScript's `(?m:^)` and `(?m:$)` match there too. So a bare `$` becomes `(?=\n?(?-m:$))` where it is
not a line anchor and `(?:(?=\n)|(?-m:$))` where it is, and a bare `^` where it is a line anchor becomes
`(?:(?-m:^)|(?<=\n)(?=[\s\S]))`; whether an anchor is a line anchor follows the inline `(?m...)`
modifiers alone, never the flags. The translation skips character classes, escapes and `(?#...)`
comments. jq appends `g` to the flags before it checks them, so a non-string flags value fails with
`X and string ("g") cannot be added` and a bad flag fails with `<flags>g is not a valid modifier
string`, both before the pattern is compiled. The arguments run regex first, then flags, as jq does for
split (match runs them the other way round).

Known limits, all inherited from L70 and shared with `match` and `test`: a quantified anchor is a
compile error in Oniguruma but JavaScript accepts some of them, an invalid pattern's message is
JavaScript's wording rather than Oniguruma's, and `\b` is ASCII-only in JavaScript while Oniguruma's is
Unicode-aware, so `split("\\b")` on a non-ASCII word character differs.
