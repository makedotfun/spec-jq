// L70-regex (emit): the AST to a js RegExp source. Group numbers are assigned in one walk, in
// emission order, so a backref's \N and a capture's index agree; possessive quantifiers and atomic
// groups get a wrapper group each, emitted as (?=(X))\N, which holds X's match without backtracking.
// Anchors name the sentinel (an appended lone surrogate) in the sentinel variant and js's $ in the
// plain one. A class folds under `i` by expanding each member to its case-fold equivalents.

import { SENTINEL_ESC, WORD, litOut, litIn, foldClass, FOLD_ALPHABET } from './tables.js';

/** Assign js numbers to every group (and wrapper) in emission order; return the backref nodes. */
export function prepare(root) {
  let next = 1;
  const backrefs = [];
  const walk = (node) => {
    if (node.t === 'seq') {
      for (const item of node.items) walk(item);
    } else if (node.t === 'alt') {
      for (const branch of node.branches) walk(branch);
    } else if (node.t === 'group') {
      node.js = next;
      next += 1;
      walk(node.body);
    } else if (node.t === 'atomic') {
      node.wrapper = next;
      next += 1;
      walk(node.body);
    } else if (node.t === 'look') {
      walk(node.body);
    } else if (node.t === 'rep') {
      if (node.greedy === 'poss') {
        node.wrapper = next;
        next += 1;
      }
      walk(node.atom);
    } else if (node.t === 'backref') {
      backrefs.push(node);
    }
  };
  walk(root);
  return backrefs;
}

/** A literal char, expanded to its fold class when `i` is on. */
function emitLit(ch, i) {
  if (!i) return litOut(ch);
  const folded = foldClass(ch);
  if (folded.size === 1) return litOut(ch);
  return `[${[...folded].map((c) => litIn(c)).join('')}]`;
}

/** An anchor: `line` is whether ^ and $ are line anchors at this point. */
function emitAnchor(node, ctx) {
  const S = SENTINEL_ESC;
  switch (node.kind) {
    case 'bol': return node.line ? '(?:^|(?<=\\n))' : '^';
    case 'eol': return node.line ? (ctx.sentinel ? `(?=\\n|${S})` : '(?=\\n|$)') : (ctx.sentinel ? `(?=\\n?${S})` : '(?=\\n?$)');
    case 'boa': return '^';
    case 'eoa': return ctx.sentinel ? `(?=${S})` : '(?=$)';
    case 'eoz': return ctx.sentinel ? `(?=\\n?${S})` : '(?=\\n?$)';
    case 'gstart': return '^';
    case 'word': return `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`;
    case 'nword': return `(?:(?<=${WORD})(?=${WORD})|(?<!${WORD})(?!${WORD}))`;
    case 'grapheme': return `(?:^|(?![\\p{M}\\u200D])(?<!\\u200D(?=\\p{Extended_Pictographic})))`;
    case 'ngrapheme': return `(?!^)(?:(?=[\\p{M}\\u200D])|(?<=\\u200D(?=\\p{Extended_Pictographic})))`;
    default: return '';
  }
}

/** A lookaround. */
function emitLook(node, ctx) {
  const body = emit(node.body, ctx);
  if (node.kind === 'pos') return `(?=${body})`;
  if (node.kind === 'neg') return `(?!${body})`;
  if (node.kind === 'behindPos') return `(?<=${body})`;
  return `(?<!${body})`;
}

/** {n}, {n,} or {n,m} as a quantifier suffix. */
function quantSuffix(min, max) {
  if (min === 0 && max === null) return '*';
  if (min === 1 && max === null) return '+';
  if (min === 0 && max === 1) return '?';
  if (max === null) return `{${min},}`;
  if (min === max) return `{${min}}`;
  return `{${min},${max}}`;
}

/** The atom types a quantifier may follow directly in js: a group, a backref, a char, a class. */
const DIRECT_QUANT = new Set(['lit', 'dot', 'class', 'frag', 'prop', 'group', 'atomic', 'backref']);

/** A quantified atom: possessive runs through a wrapper group, lazy adds a ?. A nested rep, an
 * alternation, a sequence, an empty group or a fail node is wrapped in (?:...) first, since js
 * cannot quantify a quantifier or an assertion. */
function emitRep(node, ctx) {
  const suffix = quantSuffix(node.min, node.max);
  const inner = DIRECT_QUANT.has(node.atom.t) ? emit(node.atom, ctx) : `(?:${emit(node.atom, ctx)})`;
  if (node.greedy === 'poss') return `(?=(${inner}${suffix}))\\${node.wrapper}`;
  if (node.greedy === 'lazy') return `${inner}${suffix}?`;
  return `${inner}${suffix}`;
}

/** A backref: one \N, or an alternation over its groups; a restriction overrides it. */
function emitBackref(node, ctx) {
  const restricted = ctx.restrictions === null ? undefined : ctx.restrictions.get(node.id);
  if (restricted !== undefined) {
    if (restricted.length === 0) return '(?!)';
    if (restricted.length === 1) return `\\${restricted[0]}`;
    return `(?:${restricted.map((n) => `\\${n}`).join('|')})`;
  }
  if (node.targets.length === 1) return `\\${node.targets[0].js}`;
  return `(?:${node.targets.map((t) => `\\${t.js}`).join('|')})`;
}

/** One node to its js source. */
export function emit(node, ctx) {
  switch (node.t) {
    case 'lit': return emitLit(node.ch, node.i);
    case 'dot': return node.dotall ? '[\\s\\S]' : '[^\\n]';
    case 'anchor': return emitAnchor(node, ctx);
    case 'class': return emitClass(node.members, node.neg, node.i);
    case 'frag': return node.frag;
    case 'prop': return emitClass(node.members, false, false);
    case 'group': return `(${emit(node.body, ctx)})`;
    case 'atomic': return `(?=(${emit(node.body, ctx)}))\\${node.wrapper}`;
    case 'look': return emitLook(node, ctx);
    case 'seq': return node.items.map((item) => emit(item, ctx)).join('');
    case 'alt': return `(?:${node.branches.map((branch) => emit(branch, ctx)).join('|')})`;
    case 'rep': return emitRep(node, ctx);
    case 'backref': return emitBackref(node, ctx);
    case 'empty': return '';
    case 'fail': return '(?!)';
    default: return '';
  }
}

/** The alphabet chars whose fold class meets [from, to]. */
function expandRange(from, to) {
  const lo = from.codePointAt(0);
  const hi = to.codePointAt(0);
  const out = [];
  for (const d of FOLD_ALPHABET) {
    for (const e of foldClass(d)) {
      const cp = e.codePointAt(0);
      if (cp >= lo && cp <= hi) {
        out.push(d);
        break;
      }
    }
  }
  return out;
}

/** The alphabet chars whose fold class meets the \p set `text`. */
function expandEsc(text) {
  const re = new RegExp(`^[${text}]$`, 'u');
  const out = [];
  for (const d of FOLD_ALPHABET) {
    for (const e of foldClass(d)) {
      if (re.test(e)) {
        out.push(d);
        break;
      }
    }
  }
  return out;
}

const expandCache = new Map();

/** Whether a char is in the union T of a complement member's inner sets. */
function innerTest(sets) {
  const frag = emitClass(sets.flat(), false, false);
  const re = new RegExp(`^(?:${frag})$`, 'u');
  return (ch) => re.test(ch);
}

/**
 * The chars of T whose fold class is not a subset of T: folding a complement does not give the
 * complement of the fold (jq folds [[:^upper:]] with `i` to everything, since every uppercase
 * letter has a lowercase fold twin outside T). The folded complement is the complement itself
 * plus exactly these chars.
 */
function extraCompChars(sets) {
  const test = innerTest(sets);
  const out = [];
  for (const d of FOLD_ALPHABET) {
    if (!test(d)) continue;
    for (const e of foldClass(d)) {
      if (!test(e)) {
        out.push(d);
        break;
      }
    }
  }
  return out;
}

/** The fold expansion of one member, as char members (a comp folds its inner set). */
function foldMember(m) {
  if (m.k === 'char') return [...foldClass(m.ch)].map((ch) => ({ k: 'char', ch }));
  if (m.k === 'range') {
    const key = `range:${m.from}-${m.to}`;
    let expanded = expandCache.get(key);
    if (expanded === undefined) {
      expanded = expandRange(m.from, m.to);
      expandCache.set(key, expanded);
    }
    return expanded.map((ch) => ({ k: 'char', ch }));
  }
  if (m.k === 'esc' && m.fold) {
    const key = `esc:${m.text}`;
    let expanded = expandCache.get(key);
    if (expanded === undefined) {
      expanded = expandEsc(m.text);
      expandCache.set(key, expanded);
    }
    return expanded.map((ch) => ({ k: 'char', ch }));
  }
  if (m.k === 'comp' && m.fold) {
    return [{ ...m, fold: false }, ...extraCompChars(m.sets).map((ch) => ({ k: 'char', ch }))];
  }
  return [m];
}

/** A member list with each member folded under `i`. */
function foldMembers(members) {
  const out = [];
  for (const m of members) out.push(...foldMember(m));
  return out;
}

/** One member as class text: a char, a range, or a \p escape. */
function emitMember(m) {
  if (m.k === 'char') return litIn(m.ch);
  if (m.k === 'range') return `${litIn(m.from)}-${litIn(m.to)}`;
  if (m.k === 'esc') return m.text;
  return '';
}

/**
 * A member list as a class fragment. A complement member turns the class into an alternation:
 * P ∪ complement(S), or, negated, complement(P) ∩ S as a lookahead plus a class.
 */
export function emitClass(members, neg, i) {
  const folded = i ? foldMembers(members) : members;
  if (folded.some((m) => m.k === 'any')) return neg ? '[^\\s\\S]' : '[\\s\\S]';
  const live = folded.filter((m) => m.k !== 'none');
  const comps = live.filter((m) => m.k === 'comp');
  const positives = live.filter((m) => m.k !== 'comp');
  if (comps.length === 0) {
    if (positives.length === 0) return neg ? '[\\s\\S]' : '[^\\s\\S]';
    const inner = positives.map((m) => emitMember(m)).join('');
    return neg ? `[^${inner}]` : `[${inner}]`;
  }
  const pText = positives.map((m) => emitMember(m)).join('');
  const sText = comps.flatMap((c) => c.sets).flat().map((m) => emitMember(m)).join('');
  if (!neg) {
    if (pText === '') return `[^${sText}]`;
    return `(?:[${pText}]|[^${sText}])`;
  }
  if (pText === '') return `[${sText}]`;
  return `(?![${pText}])[${sText}]`;
}
