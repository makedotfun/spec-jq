# L51-trim

`trim/0`, `ltrim/0` and `rtrim/0` are value builtins, registered in `src/builtins/trim.js`. They strip the Unicode White_Space property (25 code points) from both ends, the left end, or the right end of a string, walking by code point so an astral character is never split. JavaScript's `\s` is the wrong set (it trims U+FEFF, which jq keeps, and it does not trim U+0085, which jq strips), so the set is written out by hand. A non-string input raises jq's error value `trim input must be a string`.
