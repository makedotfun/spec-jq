// L70-regex (run): compiling a pattern to js regexes and running them. The input gets a sentinel
// appended so $ and \z have an end to look at; a match that eats the sentinel is re-run on the
// plain variant. Offsets and lengths are in code points. A backref to a group that did not
// participate is verified by re-running with that backref forced to fail (or to its participating
// groups), and the match counts only if the same spans come back.

import { Parser } from './parse.js';
import { prepare, emit } from './emit.js';
import { SENTINEL, SENTINEL_ESC } from './tables.js';
import { invalidRegex, parseFlags, normalizeRegexArg, normalizeRegexArgWithFlags, checkInput } from './args.js';

/** The UTF-16 offset of each code point, and the code point of each UTF-16 offset. */
function buildMaps(S) {
  const utf16 = [];
  const cpOf = [];
  let u = 0;
  let c = 0;
  for (const ch of S) {
    utf16[c] = u;
    cpOf[u] = c;
    if (ch.length === 2) cpOf[u + 1] = c;
    u += ch.length;
    c += 1;
  }
  utf16[c] = u;
  cpOf[u] = c;
  return { utf16, cpOf, n: c };
}

const compileCache = new Map();

/** A compiled pattern: its regexes (sentinel, plain, anchored), its groups, its backrefs. */
function compile(pattern, flagsText) {
  const key = `${flagsText ?? ''}\n${pattern}`;
  const cached = compileCache.get(key);
  if (cached !== undefined) return cached;
  const flags = parseFlags(flagsText);
  const parser = new Parser(pattern, flags);
  const { root, groups } = parser.parse();
  const backrefs = prepare(root);
  const source = emit(root, { sentinel: true, restrictions: null });
  const plainSource = emit(root, { sentinel: false, restrictions: null });
  let re;
  let rePlain;
  let reAnchored;
  try {
    re = new RegExp(source, 'duy');
    rePlain = new RegExp(plainSource, 'duy');
    reAnchored = new RegExp(`(?:${source})(?=${SENTINEL_ESC})`, 'duy');
  } catch {
    invalidRegex('invalid regular expression');
  }
  const compiled = { re, rePlain, reAnchored, root, groups, backrefs, variants: new Map() };
  compileCache.set(key, compiled);
  return compiled;
}

/** The regex for a mode, or its restricted variant (backrefs forced to fail or to a subset). */
function getRegex(compiled, mode, restrictions) {
  if (restrictions === null) {
    if (mode === 'plain') return compiled.rePlain;
    if (mode === 'anchored') return compiled.reAnchored;
    return compiled.re;
  }
  const key = `${mode}:${JSON.stringify([...restrictions.entries()])}`;
  let variant = compiled.variants.get(key);
  if (variant === undefined) {
    const source = emit(compiled.root, { sentinel: mode !== 'plain', restrictions });
    const text = mode === 'anchored' ? `(?:${source})(?=${SENTINEL_ESC})` : source;
    variant = new RegExp(text, 'duy');
    compiled.variants.set(key, variant);
  }
  return variant;
}

/** One sticky attempt at code point `startCp`: a match, or null. */
function attempt(compiled, mode, restrictions, str, maps, realLen, startCp) {
  const re = getRegex(compiled, mode, restrictions);
  re.lastIndex = maps.utf16[startCp];
  const m = re.exec(str);
  if (m === null) return null;
  const startUtf16 = m.index;
  const endUtf16 = startUtf16 + m[0].length;
  const endCp = endUtf16 > realLen ? maps.n + 1 : maps.cpOf[endUtf16];
  return { startCp, endCp, startUtf16, endUtf16, indices: m.indices };
}

function spansEqual(a, b) {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  return a[0] === b[0] && a[1] === b[1];
}

/**
 * Whether a match stands: every backref whose target did not participate is restricted to its
 * participating groups (or to fail), and the pattern must reproduce the same end and group spans.
 */
function verifyMatch(compiled, mode, str, maps, realLen, match) {
  const restrictions = new Map();
  let needsCheck = false;
  for (const b of compiled.backrefs) {
    const allowed = [];
    for (const target of b.targets) {
      const span = match.indices[target.js];
      if (span !== null && span !== undefined) allowed.push(target.js);
    }
    if (allowed.length !== b.targets.length) {
      needsCheck = true;
      restrictions.set(b.id, allowed);
    }
  }
  if (!needsCheck) return true;
  const again = attempt(compiled, mode, restrictions, str, maps, realLen, match.startCp);
  if (again === null || again.endCp !== match.endCp) return false;
  for (const g of compiled.groups) {
    if (!spansEqual(again.indices[g.node.js], match.indices[g.node.js])) return false;
  }
  return true;
}

/** A match object: offset, length, string, captures, in jq's key order. */
function buildMatch(S, maps, compiled, m) {
  const obj = {};
  obj.offset = m.startCp;
  obj.length = m.endCp - m.startCp;
  obj.string = S.slice(m.startUtf16, m.endUtf16);
  obj.captures = compiled.groups.map((g) => {
    const span = m.indices[g.node.js];
    const cap = {};
    if (span === null || span === undefined) {
      cap.offset = -1;
      cap.string = null;
      cap.length = 0;
      cap.name = g.name;
    } else {
      cap.offset = maps.cpOf[span[0]];
      cap.length = maps.cpOf[span[1]] - maps.cpOf[span[0]];
      cap.string = S.slice(span[0], span[1]);
      cap.name = g.name;
    }
    return cap;
  });
  return obj;
}

/** The leftmost match: one sticky attempt per start, an empty match advancing one code point. */
function searchNormal(compiled, S, maps, flagsObj, testOnly) {
  const S2 = S + SENTINEL;
  const results = [];
  let s = 0;
  while (s <= maps.n) {
    let m = attempt(compiled, 'sentinel', null, S2, maps, S.length, s);
    let mode = 'sentinel';
    let str = S2;
    if (m !== null && m.endCp > maps.n) {
      const plain = attempt(compiled, 'plain', null, S, maps, S.length, s);
      if (plain === null) {
        s += 1;
        continue;
      }
      m = plain;
      mode = 'plain';
      str = S;
    }
    if (m === null) {
      s += 1;
      continue;
    }
    if (!verifyMatch(compiled, mode, str, maps, S.length, m)) {
      s += 1;
      continue;
    }
    const isEmpty = m.endCp === m.startCp;
    if (flagsObj.notEmpty && isEmpty) {
      s += 1;
      continue;
    }
    if (testOnly) return true;
    results.push(buildMatch(S, maps, compiled, m));
    if (!flagsObj.global) break;
    s = isEmpty ? s + 1 : m.endCp;
  }
  return testOnly ? false : results;
}

/** The longest match from `p`: the longest over all starts, leftmost on ties. */
function longestFrom(compiled, S, S2, maps, p, prefixes) {
  const n = maps.n;
  let best = null;
  for (let s = p; s <= n; s += 1) {
    if (attempt(compiled, 'sentinel', null, S2, maps, S.length, s) === null) continue;
    for (let e = n; e >= s; e -= 1) {
      if (prefixes[e] === undefined) prefixes[e] = S.slice(0, maps.utf16[e]) + SENTINEL;
      const m = attempt(compiled, 'anchored', null, prefixes[e], maps, maps.utf16[e], s);
      if (m === null) continue;
      if (!verifyMatch(compiled, 'anchored', prefixes[e], maps, maps.utf16[e], m)) continue;
      if (best === null || (e - s) > (best.endCp - best.startCp)) best = m;
      break;
    }
    if (best !== null && best.endCp - best.startCp === n - p) break;
  }
  return best;
}

/** The `l` flag's search: the longest match in the remaining string, then the next. */
function searchLongest(compiled, S, maps, flagsObj, testOnly) {
  const S2 = S + SENTINEL;
  const prefixes = [];
  const results = [];
  let p = 0;
  while (p <= maps.n) {
    const best = longestFrom(compiled, S, S2, maps, p, prefixes);
    if (best === null) break;
    const isEmpty = best.endCp === best.startCp;
    if (flagsObj.notEmpty && isEmpty) {
      p = best.startCp + 1;
      continue;
    }
    if (testOnly) return true;
    results.push(buildMatch(S, maps, compiled, best));
    if (!flagsObj.global) break;
    p = isEmpty ? best.endCp + 1 : best.endCp;
  }
  return testOnly ? false : results;
}

/**
 * matches(input, regex, flags, testOnly): jq's `_match_impl`. `flags` is a string or null; a null
 * flags lets the regex be a string or an array [pattern, flags?], a string flags requires a plain
 * string regex. Returns one boolean when testOnly, else the match objects.
 */
export function matches(input, regex, flags, testOnly) {
  const normalized = flags === null ? normalizeRegexArg(regex) : normalizeRegexArgWithFlags(regex, flags);
  checkInput(input);
  const compiled = compile(normalized.pattern, normalized.flags);
  const maps = buildMaps(input);
  const flagsObj = parseFlags(normalized.flags);
  if (flagsObj.longest) return searchLongest(compiled, input, maps, flagsObj, testOnly);
  return searchNormal(compiled, input, maps, flagsObj, testOnly);
}
