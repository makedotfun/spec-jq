# L34-range

`range(n)`, `range(a; b)` and `range(a; b; step)`, the generator of a run of numbers.

`range(n)` is `range(0; n)` and `range(a; b)` is `range(a; b; 1)`. The series is `a`, `a + step`, `a + 2*step`, … while
the running value is still short of `b`: strictly below it for a step above 0, strictly above it for a step below 0,
both in jq's total order. So `range(0; 10; 3)` is 0, 3, 6, 9 and `range(10; 0; -1)` is 10, 9, …, 1, while
`range(0; 10; 0)` yields nothing at all — a zero step ends the series at once instead of running forever.

Each value comes from the one before it through jq's `+`, never from an index. That is why `range(0; 1; 0.1)` carries
`0.30000000000000004` in its fourth place and `0.7999999999999999` in its ninth, as jq-1.8.2 does: the floating-point
error accumulates exactly as the reference accumulates it.

The two-bound forms demand a number for each bound; a string, an array or null raises `Range bounds must be numeric`.
The three-bound form demands nothing of its bounds and refuses no type up front: the series yields its first value and
then `+` raises for the pair, so `range(0; 2; "a")` emits `0` and then fails with `number (0) and string ("a") cannot be
added`. A step of null is below 0 in the total order, so from 0 toward 10 it yields nothing.

Every argument is a filter, and each is evaluated on the call's input in the caller's env: several outputs give
several ranges, the last argument's varying outermost, as the call leaf's own tuples do —
`[range(0,1; 3,4)]` is `[0,1,2,0,1,2,3,1,2,1,2,3]`.

## Checking it

The behaviour above was derived against the jq-1.8.2 binary itself, not from memory: 67 probes and the leaf's 27 shipped
cases were run through both the binary and this tree, and the ten cases that need no other leaf agree with the binary
byte for byte. The cases that still differ are the ones needing a leaf this tree has not landed yet (`tostring`,
`foreach`, `setpath`, `delpaths`), and they fail the same way with the leaf stubbed out.
