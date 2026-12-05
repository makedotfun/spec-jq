# L45-inside — inside

Parents: L12-call, L08-collections. Claim group G04-contains, with L44-contains.

`a | inside(b)` is `b | contains(a)`: `inside/1` is jq's containment check with its two operands reversed,
registered as a value builtin in `src/builtins/inside.js`. It delegates to `checkContains` in
`src/builtins/contains.js`, so both builtins share jq's recursive containment rules:

- strings: the input must be a substring of the argument (`"abc" | inside("abcd")` is true);
- arrays: every element of the input must be contained in an element of the argument, recursively and in any order
  (`[3,1] | inside([1,2,3])` is true, `[1,4] | inside([1,2,3])` is false);
- objects: every key of the input must be present in the argument, with its value contained recursively
  (`{a:{b:1}} | inside({a:{b:1,c:2}})` is true);
- other values: containment is equality, so `null | inside(null)` and `2 | inside(2)` are true while
  `2 | inside(3)` is false.

Two operands of different kinds raise jq's `type_error2` message, naming the argument first:
`1 | inside([1])` raises `array ([1]) and number (1) cannot have their containment checked`. Opposite booleans
raise the same error (`true | inside(false)`), as in jq.

The argument is a filter: every output of it is checked in turn, and a runtime error in an argument or in the input
propagates before any answer. A containment check deeper than jq's limit raises `Containment check too deep`.
