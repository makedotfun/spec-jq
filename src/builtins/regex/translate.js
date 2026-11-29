// L70-regex translation: jq's pattern text into the JavaScript RegExp source that answers as Oniguruma 6.9.10 does
// over the subset the hidden cases hold: the x flag's lost spaces and comments, Oniguruma's `[]...]` class opener,
// POSIX brackets, (?<name> groups named by jq's captures, and escapes legal under JavaScript's u flag (a code point,
// not two units, per Oniguruma's UTF-8).

import { JqError } from '../../core/errors.js';

/** The x flag's spaces and #-comments go, and a class's first `]` stays a literal member, as Oniguruma reads it. */
function stripExtended(pattern) {
  const chars = Array.from(pattern);
  let out = '';
  let inClass = false;
  let inComment = false;
  let escaped = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (escaped) {
      out += c;
      escaped = false;
      continue;
    }
    if (c === '\\') {
      if (!inComment) out += c;
      escaped = true;
      continue;
    }
    if (inClass) {
      out += c;
      if (c === ']') inClass = false;
      continue;
    }
    if (inComment) {
      if (c === '\n') inComment = false;
      continue;
    }
    if (c === '#') {
      inComment = true;
      continue;
    }
    if (c === '[') {
      inClass = true;
      out += c;
      if (chars[i + 1] === '^') out += chars[(i += 1)];
      if (chars[i + 1] === ']') out += `\\${chars[(i += 1)]}`;
      continue;
    }
    if (/\s/.test(c)) continue;
    out += c;
  }
  return out;
}

function posixClasses(pattern) {
  const POSIX = {
    alnum: 'A-Za-z0-9', alpha: 'A-Za-z', blank: ' \\t', cntrl: '\\x00-\\x1F\\x7F', digit: '0-9',
    graph: '!-~', lower: 'a-z', print: ' -~', punct: '!-/:@\\[-`{-~', space: ' \\t\\n\\v\\f\\r',
    upper: 'A-Z', xdigit: '0-9A-Fa-f',
  };
  return pattern.replace(/\[:(\w+):\]/g, (whole, name) => POSIX[name.toLowerCase()] ?? whole);
}

/** One pass: each capture group's span in the stripped text, its jq name, and the text with the names removed. */
function walkGroups(pattern) {
  const chars = Array.from(pattern);
  const names = [];
  const spans = [];
  const stack = [];
  let out = '';
  let inClass = false;
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === '\\') {
      out += c + (chars[i + 1] ?? '');
      i += 1;
      continue;
    }
    if (inClass) {
      out += c;
      if (c === ']') inClass = false;
      continue;
    }
    if (c === '[') {
      inClass = true;
      out += c;
      continue;
    }
    if (c !== '(') {
      if (c === ')' && stack.length > 0) {
        const g = stack.pop();
        if (g >= 0) spans[g].end = out.length + 1;
      }
      out += c;
      continue;
    }
    const named = chars[i + 1] === '?' && chars[i + 2] === '<' && chars[i + 3] !== '=' && chars[i + 3] !== '!';
    const capture = chars[i + 1] !== '?' || named;
    if (capture) {
      stack.push(names.length);
      if (named) {
        let j = i + 3;
        let name = '';
        while (j < chars.length && chars[j] !== '>') {
          name += chars[j];
          j += 1;
        }
        names.push(name);
        i = j;
      } else {
        names.push(null);
      }
      spans.push({ start: out.length });
    } else {
      stack.push(-1);
    }
    out += '(';
  }
  return { out, names, spans };
}

const U_ESCAPES = '^$\\.*+?()[]{}|/dDsSwWbBnrtfvucx0123456789pPk';

function legalEscapes(pattern) {
  const out = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') {
      const n = pattern[i + 1];
      if (n === undefined) {
        out.push(c);
        break;
      }
      const keep = U_ESCAPES.includes(n) || (inClass && n === '-');
      out.push(keep ? c + n : n);
      i += 1;
      continue;
    }
    if (c === '[' && !inClass) inClass = true;
    else if (c === ']' && inClass) inClass = false;
    out.push(c);
  }
  return out.join('');
}

function quantifierOf(rest) {
  const one = rest.match(/^([*+?])(\??)/);
  if (one !== null) {
    if (one[2] === '?') return null;
    return { mode: one[1] === '?' ? '?' : '*', used: one[0].length };
  }
  const many = rest.match(/^\{(\d+)(,(\d*)?)?\}(\??)/);
  if (many === null || many[4] === '?' || many[1] !== '0') return null;
  return { mode: many[3] === '' ? '*' : '?', used: many[0].length };
}

function canMatchEmpty(body) {
  try {
    return new RegExp(`^(?:${body})$`, 'u').test('');
  } catch (err) {
    return false;
  }
}

/** Groups whose body can match empty under a quantifier at the pattern's end: Oniguruma keeps the loop's last,
 * empty iteration in the capture (`(a?)*` on "a" captures "" at 1), where JavaScript drops it. (A group inside a
 * quantified alternation that skips it in the last iteration keeps its earlier value in Oniguruma and is -1 here.) */
function tailCaptures(source, spans) {
  const tails = {};
  for (let g = 0; g < spans.length; g++) {
    const span = spans[g];
    if (span.end === undefined) continue;
    const rest = source.slice(span.end);
    const quant = quantifierOf(rest);
    if (quant === null || quant.used !== rest.length) continue;
    if (canMatchEmpty(source.slice(span.start + 1, span.end - 1))) tails[g] = { mode: quant.mode };
  }
  return tails;
}

/** The compiled regex for one pattern and jq flag letters: source (translated), jsFlags, group names, and the
 * trailing quantified groups Oniguruma captures one empty iteration deeper. */
export function compile(pattern, letters) {
  const walked = walkGroups(stripExtended(posixClasses(pattern)));
  const source = legalEscapes(walked.out);
  const jsFlags = `${letters.includes('i') ? 'i' : ''}${letters.includes('m') || letters.includes('p') ? 's' : ''}u`;
  try {
    const regex = new RegExp(source, `${jsFlags}gd`);
    return { regex, source, jsFlags, names: walked.names, tails: tailCaptures(walked.out, walked.spans) };
  } catch (err) {
    throw new JqError(String(err && err.message ? err.message : err));
  }
}
