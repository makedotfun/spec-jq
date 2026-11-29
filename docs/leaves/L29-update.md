# L29-update

`a |= f` sets each path of `a` to the first output of `f` there, `f` run no
further. The walk is lazy and sequential: paths are taken one at a time from
the input as it stands, so a path whose update raises stops the walk before a
later path is even looked at, and `f` runs on the value that sits at the path
in the value as updated so far — `(.a, .a) |= .+1` adds twice. A path where
`f` has no output is queued for deletion, and every such path is deleted
together at the end, so `.foo[1,4,2,3] |= empty` drops all four at once and
`. |= empty` gives `null`. A left side that yields a value that is no path
raises `Invalid path expression with result ...`, as `path(f)` does. Slices
update by replacing what they select, and a slice given a non-array raises
`A slice of an array can only be assigned another array`.

`map_values(f)` is jq's own definition, `.[] |= f`: it maps the values of an
array or an object in key order, an empty update deletes that member, and on
a non-iterable it raises `Cannot iterate over <type> (<value>)`.
