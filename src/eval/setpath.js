// L28-setpath-del: setpath/2, delpaths/1, del/1, pick/1 (DESIGN.md "Leaves"); the shared exports are
// setPath(value, path, x) and deletePaths(value, paths) ("Layers and imports"). Semantics are jq-1.8.2's
// jv_setpath/jv_delpaths, probed against the jq 1.8.2 binary; del/pick take their path expression in path mode
// through L26's pathsOf and carry no `paths` generator of their own (identity rule in path mode).

import { JqError } from '../core/errors.js';
import { dumpTrunc } from '../core/dump.js';
import { hasKey, isObject, newObject, typeOf } from '../core/value.js';
import { indexValue } from './access.js';
import { getPath, pathsOf } from './paths.js';
import { defineBuiltin } from '../core/registry.js';

const INT_MAX = 2147483647;
const INT_MIN = -2147483648;

function cannotIndex(value, key) {
  return new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)} (${dumpTrunc(key)})`);
}

// One bound of a {start, end} slice, as jq's parse_slice leaves it: a missing bound raises, null is the open end,
// NaN is the open end too, a negative bound counts from the end; `def` is the open end's value.
function sliceEdge(bound, len, def) {
  if (bound === null || Number.isNaN(bound)) return def;
  if (bound === undefined || typeof bound !== 'number') {
    throw new JqError('Array/string slice indices must be integers');
  }
  return bound < 0 ? bound + len : bound;
}

// The [start, end] of a {start, end} slice over a length `len`: the start truncates down, the end truncates up
// when it is fractional and still inside the value.
function sliceBounds(len, slice) {
  const from = sliceEdge(hasKey(slice, 'start') ? slice.start : undefined, len, 0);
  const to = sliceEdge(hasKey(slice, 'end') ? slice.end : undefined, len, len);
  const start = Math.max(0, Math.min(Math.trunc(from), len));
  let end = Math.min(Math.trunc(Math.min(to, INT_MAX)), len);
  if (end < 0) end = start;
  if (end < len && end < to) end += 1;
  return [start, Math.max(end, start)];
}

function withObjectKey(value, key, child) {
  const out = Object.assign(newObject(), value);
  out[key] = child;
  return out;
}
export function setPath(value, path, x) {
  if (path.length === 0) return x;
  const [key, ...rest] = path;
  const kt = typeOf(key);
  if (kt === 'object') return setPathSlice(value, key, rest, x);
  if (kt === 'array') {
    if (Array.isArray(value)) throw new JqError('Cannot update field at array index of array');
    throw cannotIndex(value, key);
  }
  if (kt === 'string') return setPathKey(value, key, rest, x);
  if (kt === 'number') return setPathIndex(value, key, rest, x);
  // A null or boolean path element indexes nothing.
  throw cannotIndex(value, key);
}

// A slice element: indexValue takes the slice (an array's, a string's in code points, null's null) and raises the
// jv_get error for anything else, then the rest of the path runs on it and the result is spliced back.
function setPathSlice(value, key, rest, x) {
  const sliced = indexValue(value, key);
  const newval = setPath(sliced, rest, x);
  const vt = typeOf(value);
  if (vt === 'array') {
    if (!Array.isArray(newval)) throw new JqError('A slice of an array can only be assigned another array');
    const [start, end] = sliceBounds(value.length, key);
    return [...value.slice(0, start), ...newval, ...value.slice(end)];
  }
  if (vt === 'string') throw new JqError('Cannot update string slices');
  // null: the slice of null is null, and the splice goes into an empty array, so the result is the new value.
  if (!Array.isArray(newval)) throw new JqError('A slice of an array can only be assigned another array');
  return newval;
}

// A string key: on an object (a missing key grows a null intermediate), on null a fresh object.
function setPathKey(value, key, rest, x) {
  if (typeOf(value) === 'object') {
    const child = hasKey(value, key) ? value[key] : null;
    return withObjectKey(value, key, setPath(child, rest, x));
  }
  if (value === null) {
    const out = newObject();
    out[key] = setPath(null, rest, x);
    return out;
  }
  throw cannotIndex(value, key);
}

// A number key: on an array (truncated, a negative one counted from the end, extended with nulls), on null
// a fresh array.
function setPathIndex(value, key, rest, x) {
  if (typeOf(value) !== 'array' && value !== null) throw cannotIndex(value, key);
  if (Number.isNaN(key)) throw new JqError('Cannot set array element at NaN index');
  if (key >= INT_MAX) throw new JqError('Array index too large');
  const len = Array.isArray(value) ? value.length : 0;
  let idx = Math.trunc(key);
  if (idx < 0) {
    idx += len;
    if (idx < 0) throw new JqError('Out of bounds negative array index');
  }
  const child = idx < len ? value[idx] : null;
  const out = Array.isArray(value) ? value.slice() : [];
  while (out.length < idx) out.push(null);
  out[idx] = setPath(child, rest, x);
  return out;
}

function typeRank(v) {
  if (v === null) return 0;
  if (typeof v === 'boolean') return v ? 2 : 1;
  if (typeof v === 'number') return 3;
  if (typeof v === 'string') return 4;
  return Array.isArray(v) ? 5 : 6;
}
/** jq's jv_cmp: null < false < true < number < string < array < object; arrays element-wise, objects by their
 * sorted keys then their values. */
function jvCmp(a, b) {
  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra !== rb) return ra - rb;
  if (a === null) return 0;
  if (typeof a === 'boolean' || typeof a === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (Array.isArray(a)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = jvCmp(a[i], b[i]);
      if (c !== 0) return c;
    }
    return a.length - b.length;
  }
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  for (let i = 0; i < Math.min(ka.length, kb.length); i++) {
    if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    const c = jvCmp(a[ka[i]], b[kb[i]]);
    if (c !== 0) return c;
  }
  return ka.length - kb.length;
}

function comparePaths(pa, pb) {
  if (pa.length !== pb.length) return pb.length - pa.length;
  for (let i = 0; i < pa.length; i++) {
    const c = jvCmp(pa[i], pb[i]);
    if (c !== 0) return c;
  }
  return 0;
}

function canonKey(key) {
  if (key === null) return 'null';
  if (typeof key === 'number') return `n:${key}`;
  if (typeof key === 'string') return `s:${JSON.stringify(key)}`;
  if (typeof key === 'boolean') return `b:${key}`;
  if (Array.isArray(key)) return `a:[${key.map(canonKey).join(',')}]`;
  const keys = Object.keys(key).sort();
  return `o:{${keys.map((k) => `${JSON.stringify(k)}:${canonKey(key[k])}`).join(',')}}`;
}

// The array index a `delpaths` step takes, or null when it deletes nothing: truncated, a negative one counted
// from the end. A leaf tests the key itself (`key < 0`), so a key in (-1, 0) is a no-op; a descent tests the
// truncated index, so the same key walks to index 0; a non-finite key is always a no-op.
function arrayIndex(key, len, leaf) {
  if (!Number.isFinite(key)) return null;
  const idx0 = Math.trunc(leaf ? key : Math.min(Math.max(key, INT_MIN), INT_MAX));
  const idx = (leaf ? key < 0 : idx0 < 0) ? idx0 + len : idx0;
  if (idx < 0 || idx >= len) return null;
  return idx;
}

/** The groups of `paths` by first element, in jq's order: groups that descend first (longest path first), then
 * groups that delete here, each class by jv_cmp of the first element. A group is a leaf group when any of its
 * paths ends here: its leaf deletes the whole subtree, and its deeper paths are never evaluated. */
function groupPaths(paths) {
  const groups = new Map();
  for (const p of paths) {
    const c = canonKey(p[0]);
    let g = groups.get(c);
    if (g === undefined) {
      g = { key: p[0], tails: [] };
      groups.set(c, g);
    }
    g.tails.push(p.slice(1));
  }
  const leafOf = (g) => g.tails.some((t) => t.length === 0);
  const maxOf = (g) => Math.max(...g.tails.map((t) => t.length));
  return [...groups.values()].sort((ga, gb) => {
    if (leafOf(ga) !== leafOf(gb)) return leafOf(ga) ? 1 : -1;
    if (maxOf(ga) !== maxOf(gb)) return maxOf(gb) - maxOf(ga);
    return jvCmp(ga.key, gb.key);
  });
}

/** jq's delpaths of `paths` below `value`: the groups of one node are settled together, so several indices of one
 * array vanish at once and a path covered by another never shifts what the other deletes. */
function delFrom(value, paths) {
  if (value === null) return null;
  if (isObject(value)) return delFromObject(value, paths);
  if (Array.isArray(value)) return delFromArray(value, paths);
  throw new JqError(`Cannot delete fields from ${typeOf(value)}`);
}
function delFromObject(obj, paths) {
  const out = Object.assign(newObject(), obj);
  for (const g of groupPaths(paths)) {
    const kt = typeOf(g.key);
    if (kt !== 'string') throw new JqError(`Cannot delete ${kt} field of object`);
    if (g.tails.some((t) => t.length === 0)) {
      delete out[g.key];
      continue;
    }
    if (!hasKey(out, g.key)) continue;
    out[g.key] = delFrom(out[g.key], [...g.tails].sort(comparePaths));
  }
  return out;
}

function delFromArray(arr, paths) {
  let working = arr.slice();
  const toDelete = new Set();
  for (const g of groupPaths(paths)) {
    const kt = typeOf(g.key);
    const hasLeaf = g.tails.some((t) => t.length === 0);
    if (kt === 'number') {
      if (hasLeaf) {
        const idx = arrayIndex(g.key, working.length, true);
        if (idx !== null) toDelete.add(idx);
        continue;
      }
      const idx = arrayIndex(g.key, working.length, false);
      if (idx === null) continue;
      working[idx] = delFrom(working[idx], [...g.tails].sort(comparePaths));
      continue;
    }
    if (kt !== 'object') {
      throw new JqError(kt === 'array' ? 'Cannot delete array element of array' : `Cannot delete ${kt} element of array`);
    }
    const [start, end] = sliceBounds(working.length, g.key);
    if (hasLeaf) {
      for (let i = start; i < end; i++) toDelete.add(i);
      continue;
    }
    const sliced = working.slice(start, end);
    const replaced = delFrom(sliced, [...g.tails].sort(comparePaths));
    working = [...working.slice(0, start), ...replaced, ...working.slice(end)];
  }
  if (toDelete.size === 0) return working;
  return working.filter((_, i) => !toDelete.has(i));
}

/** jq's delpaths: every path deleted from the longest down, an empty path deleting the whole value. */
export function deletePaths(value, paths) {
  if (!Array.isArray(paths)) throw new JqError('Paths must be specified as an array');
  for (const p of paths) if (!Array.isArray(p)) throw new JqError(`Path must be specified as array, not ${typeOf(p)}`);
  if (paths.some((p) => p.length === 0)) return null;
  if (paths.length === 0) return value;
  return delFrom(value, [...paths].sort(comparePaths));
}
/** A path argument of setpath, or jq's error for one that is no array. */
function checkPath(p) {
  if (!Array.isArray(p)) throw new JqError('Path must be specified as an array');
  return p;
}
defineBuiltin({
  name: 'setpath',
  arity: 2,
  fn: (input, path, value) => setPath(input, checkPath(path), value),
});

defineBuiltin({
  name: 'delpaths',
  arity: 1,
  fn: (input, paths) => deletePaths(input, paths),
});

defineBuiltin({
  name: 'del',
  arity: 1,
  gen: function* delGen(input, args, _env) {
    yield deletePaths(input, [...pathsOf(args[0].node, input, args[0].env)]);
  },
});

defineBuiltin({
  name: 'pick',
  arity: 1,
  gen: function* pickGen(input, args, _env) {
    let acc = null;
    for (const p of pathsOf(args[0].node, input, args[0].env)) acc = setPath(acc, p, getPath(input, p));
    yield acc;
  },
});
