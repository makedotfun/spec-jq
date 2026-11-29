// L49-fromjson: the builtin fromjson, jq's JSON text parser (nan and NaN accepted, jq's own error messages).
// Its row is in DESIGN.md "Leaves". The parser is src/builtins/fromjson/parser.js; the word, number and
// string pieces it uses are src/builtins/fromjson/helpers.js. It reproduces jq-1.8.2's jv_parse to the
// letter — see docs/leaves/L49-fromjson.md for the behaviour. Numbers are plain JS doubles (DESIGN.md
// "Values"); the literal text jq-1.8.2 keeps is not preserved.

import { JqError } from '../core/errors.js';
import { typeError } from '../core/messages.js';
import { defineBuiltin } from '../core/registry.js';
import { Parser } from './fromjson/parser.js';

// jq's JSON text parser: the value the text names, or the JqError jq raises on it. A second value is always
// parsed (any error parsing it is that error). After the second value, jq looks at most one token further,
// and only when the second value is a scalar word whose terminating character is not whitespace: that
// character starts the next token, and a closer, comma or colon there is that token's own error. A string
// or a container starting there, or any other continuation, is only "Unexpected extra JSON values" — the
// third value is never parsed, so an error inside it never surfaces.
function parseJsonText(text) {
  const parser = new Parser(text);
  const value = parser.parseValue(0);
  parser.skipWs();
  if (parser.peek() === null) return value;
  parser.parseValue(0);
  const la = parser.lookahead;
  if (la === '}') parser.fail("Unmatched '}'");
  if (la === ']') parser.fail("Unmatched ']'");
  if (la === ',') parser.fail("Expected value before ','");
  if (la === ':') parser.fail("Expected string key before ':'");
  throw new JqError(`Unexpected extra JSON values${parser.whileParsing()}`);
}

function fromjson(input) {
  if (typeof input !== 'string') throw typeError(input, 'only strings can be parsed');
  return parseJsonText(input);
}

defineBuiltin({ name: 'fromjson', arity: 0, fn: fromjson });
