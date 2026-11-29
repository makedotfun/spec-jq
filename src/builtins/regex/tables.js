// L70-regex (tables): the character tables the pattern translator stands on: the Unicode word class,
// the POSIX and \p{...} property sets, and the case-fold equivalence classes the `i` flag expands by.
//
// A class member is {k:'char', ch} | {k:'range', from, to} | {k:'esc', text, fold} |
// {k:'comp', sets, fold} | {k:'any'} | {k:'none'}. `char` and `range` members always fold under `i`;
// an `esc` or `comp` folds only when it came from a [[:...:]] bracket (a plain \p{...} never does:
// "a" | test("\\p{Lu}"; "i") is false, while "a" | test("[[:upper:]]"; "i") is true).

/** The \w class: jq's \w is Unicode, [\p{L}\p{M}\p{N}\p{Pc}]. */
export const WORD = '[\\p{L}\\p{M}\\p{N}\\p{Pc}]';

/** A lone high surrogate, appended to the input while matching so $ and \z have an end to look at. */
export const SENTINEL = '\uD800';

/** The sentinel as a regex escape. */
export const SENTINEL_ESC = '\\uD800';

/** One char as \xHH or \uHHHH when it is a control or a lone surrogate, else itself. */
export function hexEscape(ch) {
  const cp = ch.codePointAt(0);
  if (cp < 0x20 || cp === 0x7f) return `\\x${cp.toString(16).padStart(2, '0')}`;
  if (cp >= 0xd800 && cp <= 0xdfff) return `\\u${cp.toString(16).padStart(4, '0')}`;
  return ch;
}

/** Escape one char for use as a regex literal outside a class. */
export function litOut(ch) {
  if ('\\^$.*+?()[]{}|'.includes(ch)) return `\\${ch}`;
  return hexEscape(ch);
}

/** Escape one char for use inside a [...] class. */
export function litIn(ch) {
  if ('\\]^-'.includes(ch)) return `\\${ch}`;
  return hexEscape(ch);
}

export const charMember = (ch) => ({ k: 'char', ch });
export const rangeMember = (from, to) => ({ k: 'range', from, to });
export const escMember = (text, fold = false) => ({ k: 'esc', text, fold });
export const compMember = (sets, fold = false) => ({ k: 'comp', sets, fold });
export const anyMember = { k: 'any' };
export const noneMember = { k: 'none' };

const L = (name) => escMember(`\\p{${name}}`);
const WS = escMember('\\p{White_Space}');

/**
 * The named sets, by lowercase name: the fourteen POSIX bracket names, plus `any` (an Oniguruma
 * property, not a bracket name). A set's `esc` and `comp` members carry fold false here; the bracket
 * entry point marks them foldable.
 */
const SETS = {
  alnum: [L('L'), L('N')],
  alpha: [L('L')],
  ascii: [rangeMember('\x00', '\x7f')],
  blank: [charMember(' '), charMember('\t')],
  cntrl: [L('Cc')],
  digit: [L('Nd')],
  graph: [compMember([[L('Cc')], [WS]])],
  lower: [L('Ll')],
  print: [compMember([[L('Cc')]])],
  punct: [L('P')],
  space: [WS],
  upper: [L('Lu')],
  word: [L('L'), L('M'), L('N'), escMember('\\p{Pc}')],
  xdigit: [rangeMember('0', '9'), rangeMember('A', 'F'), rangeMember('a', 'f')],
  any: [anyMember],
};

/** The members with their `esc` and `comp` members marked foldable, for a [[:...:]] bracket. */
function markFoldable(members) {
  return members.map((m) => (m.k === 'esc' || m.k === 'comp' ? { ...m, fold: true } : m));
}

/** The complement of a member list: a single comp member unwraps to its inner sets. */
function negateMembers(members, fold) {
  if (members.length === 1 && members[0].k === 'comp') return members[0].sets.flat();
  if (members.length === 1 && members[0].k === 'any') return [noneMember];
  if (members.length === 1 && members[0].k === 'none') return [anyMember];
  return [compMember([members], fold)];
}

function negateOrNot(members, negated, fold) {
  return negated ? negateMembers(members, fold) : members;
}

/**
 * The members of [[:name:]] (negated false) or [[:^name:]] (negated true), or null when jq rejects
 * the name: `any` is a property, not a bracket name, and anything outside the fourteen is unknown.
 * Bracket names are case-sensitive: [[:Alpha:]] is an error in jq.
 */
export function resolveBracket(name, negated) {
  if (name === 'any' || SETS[name] === undefined) return null;
  return negateOrNot(markFoldable(SETS[name]), negated, true);
}

/** Whether js accepts \p{name}: the engine's own check, so the set stays the engine's. */
function isJsProperty(name) {
  try {
    new RegExp(`\\p{${name}}`, 'u');
    return true;
  } catch {
    return false;
  }
}

/** Whether js accepts \p{Script=name}: js needs the Script= form for a bare script name. */
function isJsScript(name) {
  try {
    new RegExp(`\\p{Script=${name}}`, 'u');
    return true;
  } catch {
    return false;
  }
}

const JS_PROPERTY_ALIASES = { white_space: 'White_Space', general_category: 'General_Category' };

/** The js spelling of a property name, trying the name itself, an alias, then a titlecased form. */
function jsPropertyName(name) {
  const alias = JS_PROPERTY_ALIASES[name.toLowerCase()];
  if (alias !== undefined) return alias;
  if (isJsProperty(name)) return name;
  const titled = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  if (titled !== name && isJsProperty(titled)) return titled;
  return null;
}

/** The js spelling of a script name, trying the name itself then a titlecased form. */
function jsScriptName(name) {
  if (isJsScript(name)) return name;
  const titled = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  if (titled !== name && isJsScript(titled)) return titled;
  return null;
}

/**
 * The members of \p{name} (negated false) or \P{name} (negated true), or null when jq rejects the
 * name: an `=` form, a name outside [A-Za-z0-9_], or one no engine knows. A plain \p{...} never
 * folds under `i`, so its members keep fold false. Script names are case-insensitive in jq
 * (\p{greek} and \p{GREEK} both work) and translate to js's \p{Script=...} form.
 */
export function resolveProperty(name, negated) {
  if (name.includes('=') || !/^[A-Za-z0-9_]+$/.test(name)) return null;
  const members = SETS[name.toLowerCase()];
  if (members !== undefined) return negateOrNot(members, negated, false);
  const jsName = jsPropertyName(name);
  if (jsName !== null) return negated ? [escMember(`\\P{${jsName}}`)] : [escMember(`\\p{${jsName}}`)];
  const scriptName = jsScriptName(name);
  if (scriptName === null) return null;
  return negated ? [escMember(`\\P{Script=${scriptName}}`)] : [escMember(`\\p{Script=${scriptName}}`)];
}

/** The code-point ranges the `i` flag's fold expansion scans: the cased scripts and their neighbours. */
const FOLD_RANGES = [[0x00, 0x2ff], [0x370, 0x3ff], [0x400, 0x4ff], [0x500, 0x52f], [0x530, 0x58f], [0x1e00, 0x1eff], [0x2c00, 0x2c5f], [0x2100, 0x214f], [0xff00, 0xff5e]];

/** Every char of the fold alphabet, built once. */
export const FOLD_ALPHABET = FOLD_RANGES.flatMap(([from, to]) => {
  const out = [];
  for (let cp = from; cp <= to; cp += 1) out.push(String.fromCodePoint(cp));
  return out;
});

const foldCache = new Map();

/**
 * The chars that fold to the same as `ch` under Unicode simple case folding (jq's `i` flag): the
 * chars of the alphabet the case-insensitive regex /ch/iu matches. js's `iu` folds ſ to s and K to
 * k (probed against jq 1.8.2), and a multi-char fold (İ) folds to nothing, so it stays alone.
 */
export function foldClass(ch) {
  const cached = foldCache.get(ch);
  if (cached !== undefined) return cached;
  const found = new Set([ch]);
  const re = new RegExp(litOut(ch), 'iu');
  for (const d of FOLD_ALPHABET) if (d !== ch && re.test(d)) found.add(d);
  foldCache.set(ch, found);
  return found;
}
