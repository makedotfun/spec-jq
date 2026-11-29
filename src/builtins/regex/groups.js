// L70-regex (groups): the parenthesised forms: capturing and named groups, non-capturing,
// scoped and directive inline flags, atomic groups, lookarounds, and (?#...) comments. A group's
// body runs under a copy of the flags, so a directive inside it never leaks out; a directive at
// the top level sets the flags for the rest of the pattern.

import { invalidRegex } from './args.js';

const FLAG_LETTERS = new Set(['i', 'm', 's', 'x']);

/** The flag state after applying `on` (set) and `off` (cleared) inline letters. */
function applyFlags(flags, on, off) {
  const next = { ...flags };
  for (const ch of on) {
    if (ch === 'i') next.i = true;
    else if (ch === 'm') next.multiline = true;
    else if (ch === 's') { next.dotall = true; next.absolute = true; }
    else if (ch === 'x') next.x = true;
  }
  for (const ch of off) {
    if (ch === 'i') next.i = false;
    else if (ch === 'm') next.multiline = false;
    else if (ch === 's') { next.dotall = false; next.absolute = false; }
    else if (ch === 'x') next.x = false;
  }
  return next;
}

/** A group name up to `end`, validated as Oniguruma validates it. */
function readGroupName(p, end) {
  let name = '';
  while (!p.atEnd() && p.peek() !== end) name += p.next();
  if (p.atEnd()) invalidRegex('unterminated group name');
  p.next();
  if (name === '') invalidRegex('group name is empty');
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) invalidRegex(`invalid group name <${name}>`);
  return name;
}

/** The body of a group under `flags`, restoring the caller's flags after. */
function parseScopedBody(p, flags) {
  const saved = p.flags;
  p.flags = { ...flags };
  const body = p.parseAlt();
  p.flags = saved;
  p.expect(')');
  return body;
}

/** A capturing (optionally named) group. */
function capturingGroup(p, name) {
  const id = p.groups.length;
  const node = { t: 'group', id, name, body: null };
  p.groups.push({ id, name, node });
  p.ancestors.push(id);
  node.body = parseScopedBody(p, p.flags);
  p.ancestors.pop();
  return node;
}

/** The (?flags) / (?flags-flags) / (?flags:...) spec after '(?', and whether it is scoped. */
function parseFlagSpec(p) {
  let on = '';
  let off = '';
  let negating = false;
  for (;;) {
    const ch = p.peek();
    if (ch === '-') {
      negating = true;
      p.next();
      continue;
    }
    if (FLAG_LETTERS.has(ch)) {
      if (negating) off += ch;
      else on += ch;
      p.next();
      continue;
    }
    break;
  }
  const next = p.peek();
  if (next !== ')' && next !== ':') invalidRegex('undefined group option');
  return { on, off, scoped: next === ':' };
}

/** A group, the '(' already consumed. */
export function parseGroup(p) {
  if (p.peek() === '?') {
    p.next();
    const ch = p.peek();
    if (ch === '=') {
      p.next();
      return { t: 'look', kind: 'pos', body: parseScopedBody(p, p.flags) };
    }
    if (ch === '!') {
      p.next();
      return { t: 'look', kind: 'neg', body: parseScopedBody(p, p.flags) };
    }
    if (ch === '<') {
      p.next();
      const next = p.peek();
      if (next === '=') {
        p.next();
        return { t: 'look', kind: 'behindPos', body: parseScopedBody(p, p.flags) };
      }
      if (next === '!') {
        p.next();
        return { t: 'look', kind: 'behindNeg', body: parseScopedBody(p, p.flags) };
      }
      return capturingGroup(p, readGroupName(p, '>'));
    }
    if (ch === "'") {
      p.next();
      return capturingGroup(p, readGroupName(p, "'"));
    }
    if (ch === ':') {
      p.next();
      return parseScopedBody(p, p.flags);
    }
    if (ch === '>') {
      p.next();
      return { t: 'atomic', body: parseScopedBody(p, p.flags) };
    }
    if (ch === '#') {
      p.next();
      while (!p.atEnd() && p.peek() !== ')') p.next();
      p.expect(')');
      return { t: 'empty' };
    }
    if (FLAG_LETTERS.has(ch) || ch === '-') {
      const spec = parseFlagSpec(p);
      if (spec.scoped) {
        p.next();
        return parseScopedBody(p, applyFlags(p.flags, spec.on, spec.off));
      }
      p.next();
      p.flags = applyFlags(p.flags, spec.on, spec.off);
      return { t: 'empty' };
    }
    invalidRegex('undefined group option');
  }
  return capturingGroup(p, null);
}
