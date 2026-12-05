# L79-introspection

`builtins` yields jq-1.8.2's own list of builtin names with their arities,
each as `"name/arity"` (226 strings): every builtin jq's library defines that
does not start with an underscore, in jq's order, `builtins/0` last. The list
includes builtins this design leaves out of scope (`input/0`, `env/0`, `now/0`,
`modulemeta/0`, ...), because jq prints them too, and it does not include
user-defined functions. It is not sorted: `jq -n 'builtins[]'` on the reference
binary prints `have_literal_numbers/0` first and `inside/1` at index 207.

`have_decnum` and `have_literal_numbers` are jq's one compile-time answer to
"was this build made with decNumber". The jq-1.8.2 reference binary is, so both
are `true`; this tree keeps number literals as text (wave 4), the same
behaviour, so both are `true` here as well.
