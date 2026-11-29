# L30-assign

`a = b` sets each path of `a` to one whole new value for each output of `b`,
run on the input: one output per output of `b`, every path taking the same
value in each output. So `.[1,2] = (10, 20)` gives `[0,10,10]` then
`[0,20,20]`, and `.[0] = (.[1], .[2])` reads the original input.

The right side drives: its first output is read before any path is gathered,
so `.[{}] = empty` yields nothing and raises nothing, and `.[{}] = error`
raises the right side's error rather than the path's. A path that is no path
of the input raises jq's `Invalid path expression with result <value>`; a
slice of a string raises `Cannot update string slices`.
