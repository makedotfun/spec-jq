# L10-multiplicative

The operators `*`, `/` and `%`, in `src/eval/multiplicative.js`. The leaf exports `multiply`, `divide` and
`modulo` for the leaves below it (L31-update-ops, L62-ieee, L63-finites, L85-literal-messages) and registers the
three operators with the core.

Behaviour, from jq 1.8.2's `src/builtin.c` and `src/jv.c`:

- **Numbers.** `a * b` and `a / b` are the double operations. Division by zero (a divisor of `0` or `-0`) is a
  runtime error: `<a> and <b> cannot be divided because the divisor is zero`. `a % b` is jq's integer modulo:
  both values are truncated toward zero to integers and the C remainder is taken, so `-7 % 3` is `-1` and
  `5.5 % 2` is `1`. A divisor that truncates to zero (`0`, `0.5`, `-0.5`) raises
  `cannot be divided (remainder) because the divisor is zero`; a non-number pair raises
  `cannot be divided (remainder)`.
- **Strings.** `s * n` (or `n * s`) repeats `s`: a negative or NaN count gives `null`, the count is clamped to
  INT_MAX and truncated toward zero (`"abc" * 2.5` is `"abcabc"`, `"abc" * 0` is `""`), and the empty string
  stays empty at any count. A result of INT_MAX − sizeof(jvp_string)/2 bytes or more (2,147,483,639 bytes with
  the 16-byte header of jq 1.8.2's `src/jv.c`) is refused with the error `Repeat string result too long`.
  `s / sep` splits: an empty separator splits into code points, an empty text gives an empty array, and a
  trailing separator leaves a trailing empty piece.
- **Objects.** `a * b` merges recursively: a key whose two values are both objects merges by the same rule,
  every other key of `b` wins. Neither input is changed, and the result is a fresh null-prototype object.
- Every other pair of types raises jq's `cannot be multiplied` / `cannot be divided` type error, built with the
  shared `typeError2` so the wording matches jq letter for letter.
