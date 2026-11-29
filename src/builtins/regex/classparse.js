// L70-regex (class): the [...] character class: members, ranges, POSIX brackets, and the `i` flag's
// fold state recorded on the node for the emitter. A `[` inside a class is literal (no nesting, no
// `&&` intersection); the first `]` is a literal member; a reversed range is an invalid regex.

import { charMember, rangeMember, resolveBracket } from './tables.js';
import { invalidRegex } from './args.js';
import { parseClassEscape } from './escape.js';

/** A POSIX bracket [:name:] / [:^name:] after '[', or null when the text is not one. */
function readPosix(p) {
  let name = '';
  let i = 2;
  for (;;) {
    const ch = p.peekAt(i);
    if (ch === '') return null;
    if (ch === ':' && p.peekAt(i + 1) === ']') break;
    if (ch === ']') return null;
    name += ch;
    i += 1;
  }
  let negated = false;
  if (name.startsWith('^')) {
    negated = true;
    name = name.slice(1);
  }
  const members = resolveBracket(name, negated);
  if (members === null) invalidRegex('invalid POSIX bracket type');
  for (let j = 0; j <= i + 1; j += 1) p.next();
  return { members, single: null };
}

/** One member: {members, single}, where `single` is the char when the member is one char. */
function readMember(p, first) {
  if (p.peek() === '[' && p.peekAt(1) === ':') {
    const posix = readPosix(p);
    if (posix !== null) return posix;
  }
  if (p.peek() === '\\') {
    p.next();
    return parseClassEscape(p);
  }
  if (p.peek() === ']' && first) {
    p.next();
    return { members: [charMember(']')], single: ']' };
  }
  const ch = p.next();
  return { members: [charMember(ch)], single: ch };
}

/** A [...] class, the '[' already consumed by the caller: a class node. An unterminated class
 * whose first member is a bare ] (the []... form) is an empty char-class in jq; any other
 * unterminated class is a premature end of char-class. */
export function parseClass(p) {
  let neg = false;
  if (p.peek() === '^') {
    neg = true;
    p.next();
  }
  const members = [];
  let first = true;
  let firstIsBracket = false;
  for (;;) {
    if (p.atEnd()) invalidRegex(firstIsBracket ? 'empty char-class' : 'premature end of char-class');
    if (p.peek() === ']' && !first) {
      p.next();
      break;
    }
    if (first && p.peek() === ']') firstIsBracket = true;
    const member = readMember(p, first);
    first = false;
    if (member.single !== null && p.peek() === '-' && p.peekAt(1) !== ']' && !p.atEnd()) {
      p.next();
      const end = readMember(p, false);
      if (end.single !== null) {
        if (member.single.codePointAt(0) > end.single.codePointAt(0)) invalidRegex('empty range in char class');
        member.members.pop();
        member.members.push(rangeMember(member.single, end.single));
      } else {
        member.members.push(charMember('-'));
        member.members.push(...end.members);
      }
    }
    members.push(...member.members);
  }
  return { t: 'class', neg, members, i: p.flags.i };
}
