// The parser core: a Pratt loop over core/syntax.js's binding powers, statements,
// postfix suffixes, Binary nodes and the compile-time scope. Every construct's
// own parse function comes from the registry, so this file never names a leaf.
// A program jq refuses is a JqCompileError.
import { JqCompileError } from '../core/errors.js';
import { BINARY_OPERATORS, BINDING_POWER, POSTFIX_POWER, STATEMENT_POWER, tokenKey } from '../core/syntax.js';
import { syntaxOf } from '../core/registry.js';

class Parser {
  constructor(tokens, scope) {
    this.tokens = tokens;
    this.pos = 0;
    this.scope = scope;
  }

  peek(offset) {
    const index = Math.min(this.pos + (offset ?? 0), this.tokens.length - 1);
    return this.tokens[index];
  }

  next() {
    const token = this.tokens[this.pos];
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return token;
  }

  at(key) {
    return tokenKey(this.peek(0)) === key;
  }

  accept(key) {
    if (this.at(key)) return this.next();
    return null;
  }

  expect(key) {
    const token = this.accept(key);
    if (token === null) this.fail(`expected ${key}`);
    return token;
  }

  fail(message) {
    throw new JqCompileError(message);
  }

  withScope(env, fn) {
    const old = this.scope;
    this.scope = env;
    try {
      return fn();
    } finally {
      this.scope = old;
    }
  }

  parseQuery() {
    return this.parseExpr(0);
  }

  parsePostfix() {
    return this.parseExpr(POSTFIX_POWER);
  }

  parseRight(token) {
    const power = BINDING_POWER[tokenKey(token)];
    if (power === undefined) this.fail(`unexpected operator ${tokenKey(token)}`);
    if (power.assoc === 'right') return this.parseExpr(power.bp - 1);
    return this.parseExpr(power.bp);
  }

  parseTokens(tokens) {
    const sub = new Parser(tokens, this.scope);
    const node = sub.parseQuery();
    sub.expect('eof');
    return node;
  }

  parseExpr(minBp) {
    const token = this.peek(0);
    const statement = syntaxOf('statement', tokenKey(token));
    if (statement !== undefined && minBp <= STATEMENT_POWER) {
      return statement(this, this.next());
    }
    const prefix = syntaxOf('prefix', tokenKey(token));
    if (prefix === undefined) this.fail(`unexpected ${tokenKey(token)}`);
    let left = prefix(this, this.next());
    left = this.parseSuffixes(left);
    let prevNoneBp = -1;
    for (;;) {
      const key = tokenKey(this.peek(0));
      const power = BINDING_POWER[key];
      if (power === undefined || power.bp <= minBp) break;
      if (prevNoneBp === power.bp) this.fail('operator of the same precedence follows a non-associative operator');
      const op = this.next();
      if (BINARY_OPERATORS.has(key)) {
        const right = this.parseRight(op);
        left = { kind: 'Binary', op: key, left, right };
      } else {
        const infix = syntaxOf('infix', key);
        if (infix === undefined) this.fail(`unexpected infix ${key}`);
        left = infix(this, left, op);
      }
      prevNoneBp = power.assoc === 'none' ? power.bp : -1;
    }
    return left;
  }

  parseSuffixes(left) {
    for (;;) {
      const token = this.peek(0);
      if (token.type === 'punct' && token.value === '.') {
        const after = this.peek(1);
        if (after.type === 'punct' && after.value === '[') {
          this.next();
          continue;
        }
        if (after.type === 'string') {
          this.next();
          const stringToken = this.next();
          const dotstring = syntaxOf('postfix', 'dotstring');
          if (dotstring === undefined) this.fail('string after . is not supported yet');
          left = dotstring(this, left, stringToken);
          continue;
        }
        break;
      }
      if (token.type === 'field') {
        const field = syntaxOf('postfix', 'field');
        if (field === undefined) this.fail('fields are not supported yet');
        left = field(this, this.next());
        continue;
      }
      if (token.type === 'punct' && token.value === '[') {
        const after = this.peek(1);
        if (after.type === 'punct' && after.value === ']') {
          const brackets = syntaxOf('postfix', '[]');
          if (brackets === undefined) this.fail('[] is not supported yet');
          const open = this.next();
          this.next();
          left = brackets(this, left, open);
          continue;
        }
        const index = syntaxOf('postfix', '[');
        if (index === undefined) this.fail('indexing is not supported yet');
        left = index(this, this.next());
        continue;
      }
      if (token.type === 'punct' && token.value === '?') {
        const optional = syntaxOf('postfix', '?');
        if (optional === undefined) this.fail('? is not supported yet');
        left = optional(this, this.next());
        continue;
      }
      break;
    }
    return left;
  }
}

export function parseProgram(tokens, scope) {
  const parser = new Parser(tokens, scope);
  if (parser.at('eof')) parser.fail('Top-level program not given (try ".")');
  const node = parser.parseQuery();
  parser.expect('eof');
  return node;
}
