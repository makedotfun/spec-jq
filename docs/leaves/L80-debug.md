# L80-debug

`debug`, `debug(msgs)` and `stderr`.

jq's public API here is `jq(filter, input)`, which returns an iterator of outputs and writes nothing anywhere: there is
no console, no stderr, no channel to a caller. So all three of these are the identity — each hands its input on
unchanged — and the outputs alone are what a caller sees. In the reference binary `debug` writes `["DEBUG:", <value>]`
to stderr, `debug(msgs)` writes each of msgs' outputs that way, and `stderr` writes the bare value; with nothing
written, the difference between them disappears and only the pass-through remains.

`debug(msgs)` still evaluates msgs on the input, every output of it, because that evaluation can do more than write:
an error it raises is the program's error and ends the program before the input is passed on. `debug(error("boom"))`
fails with `boom` and prints no output, in this tree as in the binary (which exits 5 there). `debug(empty)` passes the
input on, since msgs yielding nothing raises nothing.

`debug` and `stderr` take no argument; `debug(msgs)` takes one. Chaining is therefore ordinary:
`debug|debug` passes 4 on once, and `[debug]` gives `[5]`.

## Checking it

Against jq-1.8.2 itself: eight probes covering each form, the chained and collected cases, an empty msgs and an error
msgs agree with the binary through `tools/run.mjs`, and the leaf's own shipped case (`debug` on `1` giving `1`) passes.
