# L71-capture-scan

`capture` gives, for each match of its regex, the object of the match's
named captures, so `"abc123def" | capture("(?<letters>[a-z]+)(?<digits>[0-9]+)")`
is `{"letters":"abc","digits":"123"}`. A group that does not take part is
`null` (`"b" | capture("(?<x>a)?b")` is `{"x":null}`), a regex with no named
groups gives `{}` (`"abc" | capture("a")` is `{}`), and no match gives no
output. `capture` honours the `g` flag: one object per match, so
`"a1b2" | capture("(?<d>[0-9])"; "g")` gives `{"d":"1"}` then `{"d":"2"}`.

`scan` gives each match's string, or the array of its groups' strings when
the regex has groups, so `"a1b2" | scan("[0-9]")` gives `"1"` then `"2"`,
while `"a1b2" | scan("([a-z])([0-9])")` gives `["a","1"]` then `["b","2"]`.
A group that does not take part is `null` in the array
(`"aXb" | scan("(a)|(b)")` gives `["a",null]` then `[null,"b"]`). Empty
matches are kept (`"aab" | [scan("a*")]` is `["aa","",""]`); the `n` flag
drops them.

Both are built on L70's `matches`, so flags, the Oniguruma subset, code
point offsets and the `l` longest match behave as `test` and `match` do.
Two asymmetries, both probed on jq 1.8.2: `capture`'s one-argument form
unpacks a `[regex, flags]` array as `test`/`match` do, while `scan`'s takes
no array form (`scan(["a"])` raises `array (["a"]) is not a string`);
`capture` evaluates its flags before its regex, `scan` its regex before its
flags. `scan` joins its flags as `"g" + flags` with jq's `+`, so a `null`
flags is just `"g"` and a non-string flags raises the `+` message
(`scan("a"; ["i"])` raises `string ("g") and array (["i"]) cannot be added`),
and that join runs before the input or the regex is checked. A non-string
input raises `<type> (<value>) cannot be matched, as it is not a string`,
a non-string regex `<type> (<value>) is not a string`, and bad flags
`<flags> is not a valid modifier string` (with the `g` joined for `scan`).
