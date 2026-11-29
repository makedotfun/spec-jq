# L70-regex

`test` and `match` over the Oniguruma subset jq 1.8.2 uses, translated to a js
`RegExp` with the `u` and `d` flags. The regex argument is a string or a
`[pattern, flags?]` array (a second argument forbids an array there), the
flags are jq's letters (`g` global, `i` ignore case, `m` dot matches newline,
`n` ignore empty matches, `p` both `s` and `m`, `s` single-line mode, `l`
longest matches, `x` extended), and the errors name the bad value the way jq
does, in regex, flags, then input order. A bad pattern is a `Regex failure:`.

`match` returns objects with code-point `offset`, `length`, `string` and
`captures`; a non-participating capture is `{offset: -1, string: null, length:
0, name: null}`. The `g` flag yields every match, advancing one code point
over an empty match; `n` skips empty matches; `l` takes the globally longest
match in the remaining string. Inline flags use the Oniguruma letters, not
jq's (`(?m)` is multiline, `(?s)` is dot-matches-newline), and scope over
groups.

Case folding under `i` expands each literal and class member to its
fold-equivalents (js `iu` matching over a cased alphabet), so `ſ` folds to `s`
and `K` to `k`; `\p{...}`, `\d`, `\w` and `\s` are never folded. A negated
POSIX bracket folds the way Oniguruma does: `[[:^upper:]]` with `i` matches
everything, since every uppercase letter has a lowercase twin outside the
set. `\d`, `\w` and `\s` are the Unicode classes (`\p{Nd}`, `[\p{L}\p{M}
\p{N}\p{Pc}]`, `\p{White_Space}`); `\b` is a Unicode word boundary; `\R` is
one line break; `\X` is one grapheme cluster, approximated as a base plus its
marks. POSIX bracket names are case-sensitive; `\p` names are
case-insensitive, bare script names translate to `\p{Script=...}`, and `=`
forms are rejected. `\u` is not a jq escape (it is the literal letter `u`);
`\c` takes any char (`\c@` is NUL); `\h`, `\v` and `\C` are literal letters.
A quantifier may stack on a quantified atom (`a**`, `a{2}{3}`), but not on an
anchor or a lookaround. `\k<1>` and `\g<1>` take a group number; a backref to
a group that has not captured fails, the way jq fails it.

Known approximations: `\G` matches only at the search start (it does not
track a global position across `g` matches); a recursive `\g` is an error; a
multi-char case fold (İ, ligatures) is not matched; a backref to a
non-participating group is verified by re-running with restricted backrefs,
which is exact for the common shapes; `\y` and `\X` are approximations of
grapheme-cluster boundaries; duplicate-name `\k` matches any group of that
name; a `\g` inlined group does not appear in the captures; the fold alphabet
covers the cased scripts and their neighbours, so a rare cased letter outside
it does not fold.
