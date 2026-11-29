// L56-walk: walk(f) (DESIGN.md "Leaves"). jq 1.8.2 defines it in jq (`src/builtin.jq`) as
// `def walk(f): def w: if type == "object" then map_values(w) elif type == "array" then map(w)
// else . end | f; w;`, but that body cannot run on this tree as it stands: `map_values` is
// L29-update, still a stub, and the object branch is not the older `reduce` def either — the two
// differ where `f` yields more than one output. jq's `|=` takes the *first* output of an update
// (`.a |= (1,2)` is `{"a":1}`) and an empty update deletes the key, while `reduce` keeps the
// *last* output, so `[walk(.,1)]` on `{"x":0}` is `[{"x":0},1]` in jq and `[{"x":1},1]` under
// `reduce`. This leaf is therefore a `gen` builtin that follows the `map_values` reading
// directly: bottom-up; an object takes the first output of the walk on each value (an empty walk
// deletes the key), an array takes every output, and `f` then runs on the rebuilt node.

import { evaluate } from '../core/eval.js';
import { isObject } from '../core/value.js';
import { defineBuiltin } from '../core/registry.js';

/** The first output of `gen`, or undefined when it yields nothing. */
function firstOf(gen) {
  const step = gen.next();
  return step.done ? undefined : step.value;
}

/**
 * The walk of one node: its children first, then `f` on the rebuilt node. An object takes the
 * first output of the walk on each value, an array takes every output.
 */
function* walkValue(value, f) {
  let rebuilt = value;
  if (isObject(value)) {
    rebuilt = Object.create(null);
    for (const key of Object.keys(value)) {
      const walked = firstOf(walkValue(value[key], f));
      if (walked !== undefined) rebuilt[key] = walked;
    }
  } else if (Array.isArray(value)) {
    rebuilt = [];
    for (const item of value) {
      for (const walked of walkValue(item, f)) rebuilt.push(walked);
    }
  }
  yield* evaluate(f.node, rebuilt, f.env);
}

function* evalWalk(input, [f]) {
  yield* walkValue(input, f);
}

defineBuiltin({ name: 'walk', arity: 1, gen: evalWalk });
