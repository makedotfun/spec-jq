// L77-streams: the builtins tostream, fromstream(f) and truncate_stream(f). Its row is in DESIGN.md "Leaves".
// jq 1.8.2's own definitions (src/builtin.jq) are the spec:
//
//   def truncate_stream(stream):
//     . as $n | null | stream | . as $input
//     | if (.[0]|length) > $n then setpath([0]; $input[0][$n:]) else empty end;
//
//   def fromstream(i): {x: null, e: false} as $init |
//     foreach i as $i ($init
//     ; if .e then $init else . end
//     | if $i|length == 2
//       then setpath(["e"]; $i[0]|length==0) | setpath(["x"]+$i[0]; $i[1])
//       else setpath(["e"]; $i[0]|length==1) end
//     ; if .e then .x else empty end);
//
//   def tostream:
//     path(def r: (.[]?|r), .; r) as $p |
//     getpath($p) |
//     reduce path(.[]?) as $q ([$p, .]; [$p+$q]);
//
// tostream's reduce yields one item per path: the pair itself for a leaf or an empty container, and the path
// of the container's last child for a container (reduce keeps only the final accumulator). The paths come in
// post-order, leaves first, so the items are the leaves in depth-first order, then one marker per container,
// innermost first. fromstream's setpath is this leaf's own: L28-setpath-del has not landed, so no shared
// setpath exists yet. This file replaces the seed's stub whole.

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { typeError } from '../core/messages.js';
import { evaluate } from '../core/eval.js';
import { compare } from '../eval/compare.js';
import { add } from '../eval/additive.js';
import { defineBuiltin } from '../core/registry.js';
import { hasKey, isObject, newObject, typeOf } from '../core/value.js';
import { entriesOf } from '../eval/iterate.js';
import { indexValue } from '../eval/access.js';

/** jq 1.8.2's length: null is 0, a number its absolute value, a string its code points; a boolean raises. */
function jqLength(value) {
  switch (typeOf(value)) {
    case 'null':
      return 0;
    case 'number':
      return Math.abs(value);
    case 'string': {
      let count = 0;
      for (let offset = 0; offset < value.length;) {
        offset += value.codePointAt(offset) > 0xffff ? 2 : 1;
        count += 1;
      }
      return count;
    }
    case 'array':
      return value.length;
    case 'object':
      return Object.keys(value).length;
    default:
      throw typeError(value, 'has no length');
  }
}

/** jq's "Cannot index ..." error, as access.js builds it. */
function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
}

/** The {start, end} object of a `.[from:to]` step, as jq builds it (open ends are null). */
function sliceKey(from, to) {
  const slice = newObject();
  slice.start = from;
  slice.end = to;
  return slice;
}

/** The [start, end) bounds of `slice` on a value of length `len`, as jq's slice does (a missing bound is
 * open; a fractional bound is truncated, the end rounded up while it stays inside). */
function sliceBounds(len, slice) {
  let from = hasKey(slice, 'start') ? slice.start : null;
  let to = hasKey(slice, 'end') ? slice.end : null;
  if (from === null) from = 0;
  if (to === null) to = len;
  if (typeof from !== 'number' || typeof to !== 'number') {
    throw new JqError('Array/string slice indices must be integers');
  }
  if (Number.isNaN(from)) from = 0;
  if (from < 0) from += len;
  if (from < 0) from = 0;
  if (from > len) from = len;
  const start = Math.trunc(from);
  if (Number.isNaN(to)) to = len;
  if (to < 0) to += len;
  if (to < 0) to = start;
  let end = Math.min(Math.trunc(Math.min(to, Number.MAX_SAFE_INTEGER)), len);
  if (end < len && end < to) end += 1;
  return [start, Math.max(end, start)];
}

/** The array a slice key reads from `value`, or jq's error for a value that is no array. */
function sliceRead(value, slice) {
  if (value === null) return [];
  if (Array.isArray(value)) return indexValue(value, slice);
  if (typeof value === 'string') throw new JqError('Cannot update string slices');
  throw cannotIndex(value, slice);
}

/** `value` with its slice replaced by `replacement` (an array), or jq's error. */
function sliceWrite(value, slice, replacement) {
  const base = sliceRead(value, slice);
  const [start, end] = sliceBounds(base.length, slice);
  return [...base.slice(0, start), ...replacement, ...base.slice(end)];
}

/** jq's setpath of one path array on one value (jv_setpath). Clones along the path, creates containers
 * from null by the next key's kind, extends arrays with nulls, and splices slice keys. */
function setPath(value, path, x) {
  if (path.length === 0) return x;
  const [key, ...rest] = path;
  if (isObject(key)) {
    if (rest.length === 0) {
      if (!Array.isArray(x)) throw new JqError('A slice of an array can only be assigned another array');
      return sliceWrite(value, key, x);
    }
    return sliceWrite(value, key, setPath(sliceRead(value, key), rest, x));
  }
  let current = value;
  if (current === null) {
    if (typeof key === 'string') current = newObject();
    else if (typeof key === 'number') current = [];
    else throw cannotIndex(value, key);
  }
  if (Array.isArray(current)) {
    if (typeof key !== 'number') throw cannotIndex(current, key);
    let index = Math.trunc(key);
    if (index < 0) index += current.length;
    if (index < 0) throw new JqError('Out of bounds negative array index');
    const next = index < current.length ? current[index] : null;
    const out = [...current];
    while (out.length <= index) out.push(null);
    out[index] = setPath(next, rest, x);
    return out;
  }
  if (isObject(current)) {
    if (typeof key !== 'string') throw cannotIndex(current, key);
    const out = newObject();
    for (const k of Object.keys(current)) out[k] = current[k];
    out[key] = setPath(hasKey(current, key) ? current[key] : null, rest, x);
    return out;
  }
  throw cannotIndex(current, key);
}

// --- tostream -----------------------------------------------------------------------------------------------------------------

/** The tostream items of `value` at `path`: each leaf (and each empty container) as [path, value], then one
 * marker per container, the path of its last child, innermost first. */
function* tostreamItems(value, path) {
  if (Array.isArray(value) || isObject(value)) {
    const entries = entriesOf(value);
    if (entries.length === 0) {
      yield [path, value];
      return;
    }
    for (const [key, child] of entries) yield* tostreamItems(child, [...path, key]);
    yield [[...path, entries[entries.length - 1][0]]];
    return;
  }
  yield [path, value];
}

defineBuiltin({
  name: 'tostream',
  arity: 0,
  gen: function* tostreamGen(input) {
    yield* tostreamItems(input, []);
  },
});

// --- fromstream ---------------------------------------------------------------------------------------------------------------

defineBuiltin({
  name: 'fromstream',
  arity: 1,
  gen: function* fromstreamGen(input, [f]) {
    let state = { x: null, e: false };
    for (const item of evaluate(f.node, input, f.env)) {
      if (state.e) state = { x: null, e: false };
      if (jqLength(item) === 2) {
        const p = indexValue(item, 0);
        state.e = jqLength(p) === 0;
        // jq's setpath(["x"]+$i[0]; $i[1]) on the state itself: the ["x"] prefix selects .x, and the
        // addition raises for a $i[0] that is no array and not null.
        state = setPath(state, add(['x'], p), indexValue(item, 1));
      } else {
        state.e = jqLength(indexValue(item, 0)) === 1;
      }
      if (state.e) yield state.x;
    }
  },
});

// --- truncate_stream ----------------------------------------------------------------------------------------------------------

defineBuiltin({
  name: 'truncate_stream',
  arity: 1,
  gen: function* truncateGen(input, [f]) {
    const n = input;
    for (const item of evaluate(f.node, null, f.env)) {
      const path = indexValue(item, 0);
      if (compare(jqLength(path), n) > 0) {
        // setpath([0]; path[n:]) on the item: the item is an array here (a null item reaches this only
        // through null[0], whose length is 0, so only when 0 > $n).
        const sliced = indexValue(path, sliceKey(n, null));
        if (item === null) yield [sliced];
        else {
          const out = [...item];
          out[0] = sliced;
          yield out;
        }
      }
    }
  },
});
