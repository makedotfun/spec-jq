# L57-formats

`src/eval/formats.js` — `@name`, `@name "...\(e)..."`, the builtin `format/1`, and the formats `@text`, `@json`,
`@html`, `@uri` and `@urid`. Weight 3, layer eval; parents L12-call and L15-try, both landed.

## What it does

- **The prefix `format` parse** reads a `format` token and returns a `Format` node for the bare `@name`. When a
  string token follows, the string is read with L04's `parseTemplate`, each interpolation wrapped as
  `Pipe(e, Format)` — so the literal text of `@html "<b>\(.)</b>"` is never escaped, and every value the
  interpolations produce is. The wrapped nodes share the one `Format` node; nodes are never mutated.
- **The `Format` node** applies the function the registry holds under its name (`formatOf`) to its input. It is a
  generator: an unknown name raises jq's `<name> is not a valid format` as the node is iterated, where a
  surrounding `try` catches it — never as `evaluate()` is called. So `empty | @foo` is no error, and
  `try @foo catch .` gives the message, as in jq, where the check is a run-time one (there is no compile-time
  check of format names).
- **`format(f)`** is an `fn` builtin: the argument is a value, evaluated on the input like jq's C-coded
  builtins' arguments, so `format(.)` and `format(("uri", "json"))` work. A string names a format and goes
  through the same lookup as the node; anything else raises `describe(fmt) + " is not a valid format"`
  (`number (1) is not a valid format`). A string name is quoted raw in the message, never dumped.
- **The formats of this leaf** all start from the value's text form (L04's `renderText`: a string as it is,
  anything else as `core/dump.js` writes it), except `@json`, which is the dump itself:
  - `@text` is the text form, unchanged.
  - `@json` is `dump(value)` — strings quoted, everything in jq's compact JSON text.
  - `@html` replaces `&` `<` `>` `'` `"` in the text form by `&amp;` `&lt;` `&gt;` `&apos;` `&quot;`, in one
    pass, so an already-escaped `&lt;` becomes `&amp;lt;`. Nothing else is touched: tabs, newlines and
    non-ASCII go through as they are.
  - `@uri` percent-encodes the text form byte by byte over its UTF-8: the unreserved bytes
    `A–Z a–z 0–9 - _ . ~` as they are, every other byte as `%XX` with upper-case hex. The UTF-8 encoding is
    written out by hand (this leaf may not use `Buffer`).
  - `@urid` is the inverse: each `%XX` becomes one byte, every other character contributes its UTF-8 bytes,
    and the byte string is then decoded as UTF-8 **strictly** — a `%` not followed by two hex digits, a lead
    byte in `C0..C1`, a stray continuation byte, a truncated or overlong sequence, a surrogate
    (e.g. `%ED%A0%80`) or a point past U+10FFFF all raise `string (<text>) is not a valid uri encoding`, the
    text being the value's text form quoted as `dumpTrunc` writes it, exactly as jq words it. `+` is a literal
    plus, never a space. `%00` decodes to the NUL character, as in jq.

The rest of the family is not this leaf's: `@csv`, `@tsv`, `@sh` are L58's and `@base64`, `@base64d`, `@base32`,
`@base32d` are L59's, each registered by its own leaf in the same `format` table, so `@csv` and
`format("csv")` answer through this leaf's machinery as soon as those leaves land.

Path mode needs nothing extra: a format's output is a fresh string, never identical to a container input, so
the identity rule of DESIGN.md "Path mode" covers the `Format` node.

## Verification

- The leaf's public examples (`examples/L57-formats.json`): 3/3 through `tools/run.mjs`.
- A differential battery of 155 filters against jq 1.8.2 (and jq 1.7 where the format exists there): every
  case byte-identical in outputs and error values, except `@csv`/`@sh`/`@base64`, which are the not-yet-landed
  L58/L59 stubs in this tree and answer with their leaves' not-implemented errors. The battery covers every
  format over strings (specials, unicode, astral), numbers, booleans, null, arrays and objects; the full
  reserved-character range for `@uri`; twenty-four valid and invalid `@urid` inputs; `format/1` with literal,
  computed and multiple names and with non-string names; unknown formats bare, under `try` and after `empty`;
  and `@name "..."` templates with zero, one and several interpolations. A further 8 cases check the
  30-byte truncation of the values quoted in both error messages.
- Regression: the examples of L04, L12, L18 and L19 (20 cases) still match with this leaf in the tree.
- One divergence by design, shared with all of waves 1–3: a number's text is `formatNumber`'s, not the
  literal text jq 1.8.2 keeps (`1e100 | @text` is `1e+100` here, `1E+100` in jq 1.8.2). DESIGN.md places that
  difference in wave 4 (L81 refines this leaf's `text` and `json` formats), and waves 1–3 cases never let it
  show.
