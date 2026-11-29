# L31-update-ops

`a OP= b` for `+=` `-=` `*=` `/=` `%=` `//=` sets each path of `a` to its value combined with the
right side — but it is not `a |= . OP b`: the right side drives, outermost, on the original input.
For each output `v` of `b` the whole walk runs once and yields one output; a right side with no
output yields nothing at all (`.a += empty` is no output, not a deletion). The right side's first
pull comes before any path is looked at, so `(1) += error("x")` raises "x", not the invalid-path
error. The walk itself is sequential, on the value as updated so far: `(.a, .a) += 1` adds twice,
and `(.a, .b) += .a` on `{"a":1,"b":10}` is `{"a":2,"b":11}` because `b`'s right side is the
original `.a`. A left side that yields a value that is no path raises
`Invalid path expression with result ...`, as `path(f)` does.

The combined value is the operator itself: `+=` is `add`, `-=` is `subtract`, `*=` is `multiply`, `/=` is `divide`, `%=` is `modulo` — the same functions the Binary node uses, so their errors are
the operator's own. `//=` is the alternative on the two values: a current value that is neither
false nor null stays, a false or null one takes `v` — but `v` is still drawn for every output, so
`.a //= (1, 2)` on `{"a":1}` yields `{"a":1}` twice and `.a //= error("x")` raises even when
`.a` is already set.
