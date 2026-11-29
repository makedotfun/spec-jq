# L54 split and join

`split/1` matches a literal substring and preserves empty fields. An empty
separator walks Unicode code points. L54 explicitly requires `[""]` for an
empty input, with either kind of separator. Both local `/usr/bin/jq` (jq 1.7)
and the [jq 1.8.2 split routine](https://github.com/jqlang/jq/blob/jq-1.8.2/src/jv.c)
produce `[]` for those inputs.

The [jq 1.8 manual](https://jqlang.org/manual/v1.8/#joinstr) and public examples
require `join/1` to iterate arrays and object values, stringify numbers and
booleans, and treat null elements as empty fields. The
[jq 1.8.2 reduction](https://github.com/jqlang/jq/blob/jq-1.8.2/src/builtin.jq)
adds the separator only between fields. A null separator therefore acts like
an empty string, and an unused separator can have any type.

The following probes used local jq 1.7. The values column shows what
`/usr/bin/jq -nc 'try (EXPRESSION) catch .'` emitted as JSON. The split type
check and the join reduction were also checked against the jq 1.8.2 source.

| Expression | Value |
| --- | --- |
| `"x" \| split(1)` | `"split input and separator must be strings"` |
| `1 \| split(",")` | `"split input and separator must be strings"` |
| `1 \| join(",")` | `"Cannot iterate over number (1)"` |
| `[{},"a"] \| join(",")` | `"string (\\"\\") and object ({}) cannot be added"` |
| `[[]] \| join(",")` | `"string (\\"\\") and array ([]) cannot be added"` |
| `["a",{}] \| join(1)` | `"string (\\"a\\") and number (1) cannot be added"` |
| `[2,null,true] \| join(",")` | `"2,,true"` |
| `["a","b"] \| join(null)` | `"ab"` |
