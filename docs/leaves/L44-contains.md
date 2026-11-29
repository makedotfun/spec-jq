# L44-contains

The builtin `contains/1`, in `src/builtins/contains.js`. Parents: L12-call (the `fn` builtin convention) and
L08-collections (the constructions in the cases). It is a port of jq-1.8.2's pair: the wrapper
`f_contains` (src/builtin.c) over the recursion `jvp_contains` (src/jv.c), and the two halves behave
differently enough to keep apart.

## The wrapper: which pairs are refused

`contains(b)` first asks whether the pair may be checked at all:

- Kinds that differ are refused: `1 | contains("a")` raises
  `number (1) and string ("a") cannot have their containment checked` — core/messages.js `typeError2`, the
  input naming first. There is no cross-kind containment, not even `null` against a value.
- Two booleans are refused unless they are equal: `true | contains(false)` raises the same message, while
  `true | contains(true)` is `true`. This is jq 1.8.2 **as released**; the `jq-1.8.2` tag's source reads as
  if unequal booleans answered `false`, so the tag and the binary part here, and this leaf follows the
  binary (checked against it directly, both directions).

## The recursion: what containment is

Once the wrapper lets a pair through, kinds match, and:

- **Strings:** a substring test, on the string as it stands; the empty needle is always contained.
- **Arrays:** every element of the needle must be contained in **some** element of the haystack — the same
  haystack element may serve twice, so `[1]` contains `[1, 1]`, and the match is containment, not equality,
  so `[[1, 2, 3]]` contains `[[1, 2]]`.
- **Objects:** every key of the needle must be present in the haystack with a contained value, tried in the
  needle's key order. A key the haystack lacks is not contained, whatever value the needle gives it —
  `{"a": 1}` does not contain `{"b": null}`.
- **null, booleans, numbers:** jq's equality. NaN contains nothing, not even NaN; `-0` and `0` contain
  each other.

Inside a container nothing is refused: a pair whose kinds differ there simply does not contain, so
`[1] | contains(["a"])` and `{"a": 1} | contains({"a": "x"})` are `false`, never the wrapper's error. The
boolean refusal likewise stops at the wrapper: `[true] | contains([false])` is `false`.

## The depth limit

The recursion carries jq's `MAX_CONTAINS_DEPTH`: a call deeper than 10000 — counted one per nesting level,
the depth checked before the kinds, exactly as in C — ends the whole check with the error
`Containment check too deep`. The descent is only as deep as the needle forces it: a haystack nested 10001
deep still contains `[[]]`, while the same value containing **itself** is too deep (examples ex9/ex10,
from jq's own tests). The loops live in the one recursive function so each level costs one stack frame;
the check's worker stack holds the full depth, as it holds L11-compare's.

## Boundaries

- Numbers are doubles, as everywhere in waves 1 to 3: `1` contains `1.0`. Wave 4 keeps it so — DESIGN.md
  names `contains` among the builtins that go on comparing doubles when literals arrive.
- `contains` is not a path expression in jq, so it registers no path mode; the call leaf's identity rule
  covers it.
- The shared entry, `containsValue(a, b)`, is exported for L45-inside, which is this same call turned
  round; nothing else in the group imports it.
