import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from '../src/compile.js';
import { jq, JqCompileError, JqError } from '../src/index.js';

function outputs(filter, input = null) {
  return JSON.parse(JSON.stringify([...jq(filter, input)]));
}

function runtime(message) {
  return (error) => error instanceof JqError && error.value === message;
}

test('@text writes a string as it is and anything else as its JSON text', () => {
  assert.deepEqual(outputs('@text', 'hello'), ['hello']);
  assert.deepEqual(outputs('@text', ''), ['']);
  assert.deepEqual(outputs('@text', 42), ['42']);
  assert.deepEqual(outputs('@text', 1.5), ['1.5']);
  assert.deepEqual(outputs('@text', true), ['true']);
  assert.deepEqual(outputs('@text', null), ['null']);
  assert.deepEqual(outputs('@text', [1, 'a']), ['[1,"a"]']);
  assert.deepEqual(outputs('@text', { b: 1, a: 2 }), ['{"b":1,"a":2}']);
  assert.deepEqual(outputs('@text', 'café 😀'), ['café 😀']);
});

test('@json writes every value as its JSON text', () => {
  assert.deepEqual(outputs('@json', 'hello'), ['"hello"']);
  assert.deepEqual(outputs('@json', ''), ['""']);
  assert.deepEqual(outputs('@json', 42), ['42']);
  assert.deepEqual(outputs('@json', true), ['true']);
  assert.deepEqual(outputs('@json', null), ['null']);
  assert.deepEqual(outputs('@json', [1, 'a']), ['[1,"a"]']);
  assert.deepEqual(outputs('@json', { b: 1, a: 2 }), ['{"b":1,"a":2}']);
  assert.deepEqual(outputs('@json', 'a\nb'), ['"a\\nb"']);
});

test('@html escapes the five characters, on the text of any value', () => {
  assert.deepEqual(outputs('@html', '&<>"\''), ['&amp;&lt;&gt;&quot;&apos;']);
  assert.deepEqual(outputs('@html', 'a&b'), ['a&amp;b']);
  assert.deepEqual(outputs('@html', 'café <tag>'), ['café &lt;tag&gt;']);
  assert.deepEqual(outputs('@html', '😀'), ['😀']);
  assert.deepEqual(outputs('@html', 42), ['42']);
  assert.deepEqual(outputs('@html', { a: 1 }), ['{&quot;a&quot;:1}']);
  assert.deepEqual(outputs('@html', [1, 2]), ['[1,2]']);
  assert.deepEqual(outputs('@html', ''), ['']);
});

test('@uri percent-encodes every byte but the unreserved ones', () => {
  assert.deepEqual(outputs('@uri', 'AZaz09-_.~'), ['AZaz09-_.~']);
  assert.deepEqual(outputs('@uri', 'a b/c?d=e&f'), ['a%20b%2Fc%3Fd%3De%26f']);
  assert.deepEqual(outputs('@uri', "!$'()*+,;=:/?#[]@"), ['%21%24%27%28%29%2A%2B%2C%3B%3D%3A%2F%3F%23%5B%5D%40']);
  assert.deepEqual(outputs('@uri', 'café'), ['caf%C3%A9']);
  assert.deepEqual(outputs('@uri', '😀'), ['%F0%9F%98%80']);
  assert.deepEqual(outputs('@uri', 'a\tb'), ['a%09b']);
  assert.deepEqual(outputs('@uri', 42), ['42']);
  assert.deepEqual(outputs('@uri', [1, 2]), ['%5B1%2C2%5D']);
  assert.deepEqual(outputs('@uri', ''), ['']);
});

test('@urid decodes %XX sequences, the inverse of @uri', () => {
  assert.deepEqual(outputs('@urid', 'a%20b%2Fc'), ['a b/c']);
  assert.deepEqual(outputs('@urid', 'caf%C3%A9'), ['café']);
  assert.deepEqual(outputs('@urid', '%F0%9F%98%80'), ['😀']);
  assert.deepEqual(outputs('@urid', 'plain'), ['plain']);
  assert.deepEqual(outputs('@urid', ''), ['']);
  assert.deepEqual(outputs('@urid', 'a+b'), ['a+b']);
  assert.deepEqual(outputs('@urid', '%2b%2B'), ['++']);
  assert.deepEqual(outputs('@uri | @urid', 'a b/c?d=e&f'), ['a b/c?d=e&f']);
  assert.deepEqual(outputs('@uri | @urid', 'café 😀'), ['café 😀']);
  assert.deepEqual(outputs('@urid', 42), ['42']);
});

test('@urid rejects a % that is not two hex digits, and a byte sequence that is not valid UTF-8', () => {
  assert.throws(() => outputs('@urid', '%zz'), runtime('string ("%zz") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', 'abc%'), runtime('string ("abc%") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%2'), runtime('string ("%2") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%2g'), runtime('string ("%2g") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%ff'), runtime('string ("%ff") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%c3%28'), runtime('string ("%c3%28") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%e2%82'), runtime('string ("%e2%82") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%C0%80'), runtime('string ("%C0%80") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%ED%A0%80'), runtime('string ("%ED%A0%80") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', '%F5%80%80%80'), runtime('string ("%F5%80%80%80") is not a valid uri encoding'));
  assert.throws(() => outputs('@urid', ['%zz']), runtime('string ("[\\"%zz\\"]") is not a valid uri encoding'));
  assert.throws(
    () => outputs('@urid', 'a'.repeat(40) + '%zz'),
    runtime('string ("aaaaaaaaaaaaaaaaaaaaaaaa...") is not a valid uri encoding'),
  );
});

test('a format before a string wraps each interpolation in Pipe(e, Format)', () => {
  assert.deepEqual(outputs('@text "hi \\(.name)!"', { name: 'bob' }), ['hi bob!']);
  assert.deepEqual(outputs('@json "hi \\(.name)!"', { name: 'bob' }), ['hi "bob"!']);
  assert.deepEqual(outputs('@html "<b>\\(.x)</b>"', { x: 'a&b' }), ['<b>a&amp;b</b>']);
  assert.deepEqual(outputs('@uri "q=\\(.x)"', { x: 'a b' }), ['q=a%20b']);
  assert.deepEqual(outputs('@urid "q=\\(.x)"', { x: 'a%20b' }), ['q=a b']);
  assert.deepEqual(outputs('@text "a \\(1+2) b"'), ['a 3 b']);
  assert.deepEqual(outputs('@text "x"'), ['x']);
  assert.deepEqual(outputs('@text"y"'), ['y']);
  assert.deepEqual(outputs('@text "\\(., .)"', 'x'), ['x', 'x']);
  assert.deepEqual(outputs('@json "\\(., .)"', 'x'), ['"x"', '"x"']);
  assert.deepEqual(outputs('@text "\\(1,2)"'), ['1', '2']);
  assert.deepEqual(outputs('@text "\\(.[])"', [1, 2]), ['1', '2']);
  assert.deepEqual(outputs('@text "\\(.a) and \\(.b)"', { a: 1, b: 2 }), ['1 and 2']);
  assert.deepEqual(outputs('@text "\\(empty)"'), []);
  assert.deepEqual(outputs('@text "\\(.)"', [1, { k: 'v' }]), ['[1,{"k":"v"}]']);
  assert.deepEqual(outputs('@json "\\(.)"', [1, { k: 'v' }]), ['[1,{"k":"v"}]']);
  assert.deepEqual(outputs('@text "\\(.)"', 'line1\nline2'), ['line1\nline2']);
});

test('an interpolation error stops the template after the outputs already made', () => {
  assert.throws(() => outputs('@text "\\(1/0)"'), runtime('number (1) and number (0) cannot be divided because the divisor is zero'));
  const it = jq('0, @text "\\(1/0)"', null);
  assert.equal(it.next().value, 0);
  assert.throws(() => it.next(), runtime('number (1) and number (0) cannot be divided because the divisor is zero'));
});

test('format(f) applies the format its argument names to the input', () => {
  assert.deepEqual(outputs('format("text")', 'hello'), ['hello']);
  assert.deepEqual(outputs('format("text")', 42), ['42']);
  assert.deepEqual(outputs('format("json")', 'hello'), ['"hello"']);
  assert.deepEqual(outputs('format("html")', '<a>'), ['&lt;a&gt;']);
  assert.deepEqual(outputs('format("uri")', 'a b'), ['a%20b']);
  assert.deepEqual(outputs('format("urid")', 'a%20b'), ['a b']);
  assert.deepEqual(outputs('format("text")', { a: 1 }), ['{"a":1}']);
  assert.deepEqual(outputs('format(("text","json"))', 'x'), ['x', '"x"']);
  assert.deepEqual(outputs('format(if . then "text" else "json" end)', 'x'), ['x']);
  assert.deepEqual(outputs('format(if . then "text" else "json" end)', 42), ['42']);
  assert.deepEqual(outputs('format(empty)', 42), []);
  assert.deepEqual(outputs('format(.)', 'text'), ['text']);
});

test('format(f) reports an unknown name and a non-string name', () => {
  assert.throws(() => outputs('format("foo")', 'a'), runtime('foo is not a valid format'));
  assert.throws(() => outputs('format(.)', 42), runtime('number (42) is not a valid format'));
  assert.throws(() => outputs('format(.)', [1]), runtime('array ([1]) is not a valid format'));
  assert.throws(() => outputs('format(.)', null), runtime('null (null) is not a valid format'));
  assert.throws(() => jq('format("text"; "json")', 42), JqCompileError);
});

test('a bare format of an unknown name is a runtime error, not a compile error', () => {
  assert.throws(() => outputs('@foo', 'x'), runtime('foo is not a valid format'));
  const it = jq('0, @foo', 'x');
  assert.equal(it.next().value, 0);
  assert.throws(() => it.next(), runtime('foo is not a valid format'));
});

test('a format composes with pipes, commas and definitions', () => {
  assert.deepEqual(outputs('@text | @json', 'x'), ['"x"']);
  assert.deepEqual(outputs('@text, @json', 'x'), ['x', '"x"']);
  assert.deepEqual(outputs('[.[] | @text]', ['a', 'b']), [['a', 'b']]);
  assert.deepEqual(outputs('def f: @text; f', 'x'), ['x']);
  assert.deepEqual(outputs('@text as $t | $t', 'x'), ['x']);
  assert.deepEqual(outputs('@text[0:1]', 'ab'), ['a']);
  assert.throws(() => outputs('@text[0]', 'ab'), runtime('Cannot index string with number (0)'));
  assert.throws(() => jq('@text @json', 'x'), JqCompileError);
  assert.throws(() => jq('@text .', 'x'), JqCompileError);
  assert.throws(() => jq('@text @text', 42), JqCompileError);
});

test('the parser builds a Format node, and a Pipe(e, Format) inside a template', () => {
  assert.deepEqual(compile('@text'), { kind: 'Format', name: 'text' });
  assert.deepEqual(compile('@json'), { kind: 'Format', name: 'json' });
  assert.deepEqual(compile('@urid'), { kind: 'Format', name: 'urid' });
  const inner = { kind: 'Index', target: { kind: 'Identity' }, key: { kind: 'Literal', value: 'name' } };
  assert.deepEqual(compile('@text "hi \\(.name)!"'), {
    kind: 'Template',
    parts: ['hi ', { kind: 'Pipe', left: inner, right: { kind: 'Format', name: 'text' } }, '!'],
  });
  assert.deepEqual(compile('@json "a"'), { kind: 'Template', parts: ['a'] });
});
