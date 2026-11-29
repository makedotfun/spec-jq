# L48-convert — tostring, tojson, tonumber, toboolean

Parents: L12-call, L08-collections.

## Builtins

- `tostring/0`, `tojson/0`, `tonumber/0`, `toboolean/0` (`src/builtins/convert.js`).

## Semantics (jq 1.8.2)

jq defines these in `src/builtin.c` at tag `jq-1.8.2`:

- `tostring` answers a string itself, and any other value by its compact JSON
  text (`dump`, the same text `jq -c` prints): `1 | tostring` is `"1"`,
  `[1, "a"] | tostring` is `"[1,\"a\"]"`, `{"a": 1} | tostring` is `"{\"a\":1}"`.
- `tojson` answers the compact JSON text of the input, as a string — so a
  string answers quoted and escaped: `"abc" | tojson` is `"\"abc\""`,
  while `1 | tojson` is `"1"` and `{"a": 1} | tojson` is `"{\"a\":1}"`.
- `tonumber` answers a number itself. A string is read as a number and must be
  one whole number text: an optional sign, then digits with an optional
  fraction (`"1."`, `"00"`, `"01"` all read), or a leading dot with digits
  (`".89"`), then an optional exponent (`"1e3"`, `"1E+17"`, `"5e-2"`). The
  words `nan`, `inf` and `infinity` read in any case, with an optional sign
  (`"NaN"` is NaN, `"Infinity"` and `"inf"` are Infinity, `"-inf"` is
  -Infinity). Anything else — whitespace before or after (`" 4"`, `"5 "`),
  trailing junk (`"2a"`), hex (`"0x10"`), underscores (`"1_000"`), a lone
  sign or dot, an exponent with no digits (`"1e"`) — is not a number text.
- `toboolean` answers a boolean itself, and the strings `"true"` and `"false"`
  answer their boolean, exactly and case-sensitively (`"True"`, `" true"` and
  `"true "` are not booleans).

A number here is a double (DESIGN.md "Waves 1 to 3"): `tonumber` reads the
text into a double, so `"1e400"` is Infinity and `"1.50"` is 1.5. The literal
text jq 1.8.2 keeps for such numbers is wave 4's (L84), and no wave-2 case
looks at it. Likewise `-0 | tostring` is `"-0"` here, as `dump` writes a
double -0; the program-literal `-0` reading `"0"` is wave 4's `-0` quirk.

## Errors

- `tonumber` on anything that is not a number or a number text:
  `<type> (<value>) cannot be parsed as a number` (`typeError`), e.g.
  `"123\u0000456" | tonumber` raises
  `string ("123\u0000456") cannot be parsed as a number`, and
  `true | tonumber` raises `boolean (true) cannot be parsed as a number`.
- `toboolean` on anything that is not a boolean or `"true"`/`"false"`:
  `<type> (<value>) cannot be parsed as a boolean` (`typeError`), e.g.
  `null | toboolean` raises `null (null) cannot be parsed as a boolean`, and
  `0 | toboolean` raises `number (0) cannot be parsed as a boolean`.
- `tostring` and `tojson` never raise: every value has a JSON text.
