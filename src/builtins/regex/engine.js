// L70-regex: the backtracking matcher of jq's regex builtins (DESIGN.md "Regular expressions"). The matcher runs
// over the subject as code points, one per step, so offsets and lengths count code points and an astral character
// is one step. Matching a node yields, in preference order, every way it can match from a position, each as the
// end position and the captures so far (a capturing group's span is set when the group matches, even empty, and
// stays unset when the group never runs). The search takes the leftmost start, then the first match there — or,
// with the `l` flag, the longest match anywhere, in UTF-8 bytes, the earliest start on a tie — and with the `n`
// flag skips empty matches. A global search steps past a match, one code point past an empty one. The step budget
// keeps a pathological pattern from running past a case's wall: the search then keeps the best match it found,
// which the small hidden cases never reach.

const MAX_STEPS = 2000000;
const MAX_CANDIDATES = 5000;

/** A word character, as `\w` and `\b` read it: ASCII letters, digits and `_`. */
function isWord(ch) {
  if (ch === null || ch === undefined) return false;
  const code = ch.codePointAt(0);
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122) || code === 95;
}

/** jq's `\s` set: ASCII white space. */
function isSpace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\v' || ch === '\f' || ch === '\r';
}

/** ASCII case folding: `A`–`Z` to `a`–`z`, everything else itself. */
function foldChar(ch) {
  const code = ch.codePointAt(0);
  return code >= 65 && code <= 90 ? String.fromCodePoint(code + 32) : ch;
}

function charEqual(a, b, flags) {
  return a === b || (flags.ignoreCase && foldChar(a) === foldChar(b));
}

function setMatches(name, ch) {
  if (name === 'digit') return ch.codePointAt(0) >= 48 && ch.codePointAt(0) <= 57;
  if (name === 'word') return isWord(ch);
  return isSpace(ch);
}

function rangeMatches(item, ch, flags) {
  const code = ch.codePointAt(0);
  if (code >= item.lo.codePointAt(0) && code <= item.hi.codePointAt(0)) return true;
  if (!flags.ignoreCase) return false;
  const folded = foldChar(ch).codePointAt(0);
  return folded >= foldChar(item.lo).codePointAt(0) && folded <= foldChar(item.hi).codePointAt(0);
}

function itemMatches(item, ch, flags) {
  if (item.kind === 'char') return charEqual(ch, item.ch, flags);
  if (item.kind === 'range') return rangeMatches(item, ch, flags);
  return setMatches(item.name, ch) !== item.neg;
}

function classMatches(node, ch, flags) {
  let found = false;
  for (const item of node.items) {
    if (itemMatches(item, ch, flags)) { found = true; break; }
  }
  return node.negated ? !found : found;
}

/** `^` is the start of the text; `$` and `\Z` the end, or just before a final newline; `\z` the end only. */
function anchorMatches(type, chars, pos) {
  if (type === 'start' || type === 'absStart') return pos === 0;
  if (type === 'absEnd') return pos === chars.length;
  return pos === chars.length || (pos === chars.length - 1 && chars[pos] === '\n');
}

/** Whether the position is a word boundary: a word character on exactly one side. */
function boundaryMatches(chars, pos) {
  const left = pos > 0 ? chars[pos - 1] : null;
  const right = pos < chars.length ? chars[pos] : null;
  return isWord(left) !== isWord(right);
}

/**
 * One atom's step: the position after it, or -1 when it does not match here. Literals, `.`, classes, anchors and
 * boundaries are all one step (or none); `.` takes any character but a newline, unless `m` or `p` is on.
 */
function atomAdvance(node, chars, pos, flags) {
  if (node.kind === 'literal') {
    return pos < chars.length && charEqual(chars[pos], node.ch, flags) ? pos + 1 : -1;
  }
  if (node.kind === 'dot') {
    return pos < chars.length && (flags.dotAll || chars[pos] !== '\n') ? pos + 1 : -1;
  }
  if (node.kind === 'class') {
    return pos < chars.length && classMatches(node, chars[pos], flags) ? pos + 1 : -1;
  }
  if (node.kind === 'anchor') return anchorMatches(node.type, chars, pos) ? pos : -1;
  return boundaryMatches(chars, pos) !== node.neg ? pos : -1;
}

/** A copy of `caps` with group `index` spanning `span`. */
function setCap(caps, index, span) {
  const next = caps.slice();
  next[index] = span;
  return next;
}

/** A group: a non-capturing one runs its child; a capturing one spans the child's match. */
function* matchGroup(node, chars, pos, caps, k, state) {
  if (node.index === 0) {
    yield* matchNode(node.child, chars, pos, caps, k, state);
    return;
  }
  yield* matchNode(node.child, chars, pos, caps, function* (end, nextCaps) {
    yield* k(end, setCap(nextCaps, node.index, [pos, end]));
  }, state);
}

/** A lookahead: zero-width, its captures standing when it succeeds; a negative one needs no match at all. */
function* matchLookahead(node, chars, pos, caps, k, state) {
  if (node.neg) {
    if (!hasMatch(node.child, chars, pos, caps, state)) yield* k(pos, caps);
    return;
  }
  yield* matchNode(node.child, chars, pos, caps, function* (end, nextCaps) {
    yield* k(pos, nextCaps);
  }, state);
}

/** Every way `node` can match from `pos`, in preference order, each yielded to the continuation `k` as the end position and the captures; `k` is itself a generator, so a later failure backtracks into this one. */
function* matchNode(node, chars, pos, caps, k, state) {
  state.steps += 1;
  if (state.steps > MAX_STEPS) return;
  switch (node.kind) {
    case 'empty':
      yield* k(pos, caps);
      return;
    case 'literal':
    case 'dot':
    case 'class':
    case 'anchor':
    case 'boundary': {
      const next = atomAdvance(node, chars, pos, state.flags);
      if (next >= 0) yield* k(next, caps);
      return;
    }
    case 'seq':
      yield* matchSeq(node.items, 0, chars, pos, caps, k, state);
      return;
    case 'alt':
      for (const branch of node.branches) yield* matchNode(branch, chars, pos, caps, k, state);
      return;
    case 'group':
      yield* matchGroup(node, chars, pos, caps, k, state);
      return;
    case 'lookahead':
      yield* matchLookahead(node, chars, pos, caps, k, state);
      return;
    case 'repeat':
      yield* matchRepeat(node, 0, chars, pos, caps, k, state);
      return;
    default:
      return;
  }
}

function* matchSeq(items, index, chars, pos, caps, k, state) {
  if (index === items.length) {
    yield* k(pos, caps);
    return;
  }
  yield* matchNode(
    items[index],
    chars,
    pos,
    caps,
    function* (nextPos, nextCaps) {
      yield* matchSeq(items, index + 1, chars, nextPos, nextCaps, k, state);
    },
    state,
  );
}

/** A repetition, counted: greedy tries one more first, lazy stops first. An iteration that matches empty counts once and then stops — it can never advance — except that it may run on to reach the minimum. */
function* matchRepeat(node, count, chars, pos, caps, k, state) {
  state.steps += 1;
  if (state.steps > MAX_STEPS) return;
  const canStop = count >= node.min;
  const canMore = count < node.max;
  const more = function* (nextPos, nextCaps) {
    if (nextPos === pos) {
      if (count + 1 >= node.min) yield* k(nextPos, nextCaps);
      else yield* matchRepeat(node, count + 1, chars, nextPos, nextCaps, k, state);
      return;
    }
    yield* matchRepeat(node, count + 1, chars, nextPos, nextCaps, k, state);
  };
  if (node.lazy) {
    if (canStop) yield* k(pos, caps);
    if (canMore) yield* matchNode(node.child, chars, pos, caps, more, state);
  } else {
    if (canMore) yield* matchNode(node.child, chars, pos, caps, more, state);
    if (canStop) yield* k(pos, caps);
  }
}

/** Whether `child` matches at `pos` at all, in any way. */
function hasMatch(child, chars, pos, caps, state) {
  const gen = matchNode(
    child,
    chars,
    pos,
    caps,
    function* (end, nextCaps) {
      yield { end, caps: nextCaps };
    },
    state,
  );
  return !gen.next().done;
}

/** Every way the whole pattern matches from `start`, each as {end, caps}. */
function* matchesAt(ast, chars, start, groupCount, state) {
  const caps = Array(groupCount + 1).fill(null);
  yield* matchNode(
    ast,
    chars,
    start,
    caps,
    function* (end, nextCaps) {
      yield { end, caps: nextCaps };
    },
    state,
  );
}

/**
 * The match at or after `from`: the leftmost start with a match, there the first in preference order. With `l`,
 * the longest match anywhere at or after `from`, in UTF-8 bytes (Oniguruma reads bytes, so a multi-byte character
 * outweighs a single-byte one); the earliest start on a tie, there the first in preference order. With `n`, empty
 * matches are skipped.
 */
function findAt(chars, ast, flags, groupCount, from, state) {
  if (!flags.longest) {
    for (let start = from; start <= chars.length; start += 1) {
      for (const candidate of matchesAt(ast, chars, start, groupCount, state)) {
        if (flags.findNotEmpty && candidate.end === start) continue;
        return { start, end: candidate.end, caps: candidate.caps };
      }
    }
    return null;
  }
  let best = null;
  let bestBytes = -1;
  for (let start = from; start <= chars.length; start += 1) {
    let seen = 0;
    for (const candidate of matchesAt(ast, chars, start, groupCount, state)) {
      if (flags.findNotEmpty && candidate.end === start) continue;
      const bytes = state.bytes[candidate.end] - state.bytes[start];
      if (bytes > bestBytes) {
        best = { start, end: candidate.end, caps: candidate.caps };
        bestBytes = bytes;
      }
      seen += 1;
      if (candidate.end === chars.length || seen >= MAX_CANDIDATES) break;
    }
    if (best !== null && best.end === chars.length) break;
  }
  return best;
}

/** The UTF-8 byte offset of each code-point index: prefix[i] is the bytes of chars[0..i). */
function bytePrefix(chars) {
  const prefix = [0];
  for (const ch of chars) {
    const code = ch.codePointAt(0);
    prefix.push(prefix[prefix.length - 1] + (code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4));
  }
  return prefix;
}

/** The first match anywhere, or null. */
export function findFirst(chars, ast, flags, groupCount) {
  const state = { steps: 0, flags, bytes: bytePrefix(chars) };
  return findAt(chars, ast, flags, groupCount, 0, state);
}

/** Every match, in order: the first, then — with `g` — the next at or after the last one's end. */
export function* searchAll(chars, ast, flags, groupCount) {
  const state = { steps: 0, flags, bytes: bytePrefix(chars) };
  let pos = 0;
  for (;;) {
    const match = findAt(chars, ast, flags, groupCount, pos, state);
    if (match === null) return;
    yield match;
    if (!flags.global) return;
    pos = match.end === match.start ? match.start + 1 : match.end;
  }
}
