// L57-formats: `@name`, `@name "...\(e)..."`, format(f), and @text @json @html @uri @urid, against jq-1.8.2.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('@text and @json', () => {
  assert.deepEqual(run('@text', 'a<b'), ['a<b']);
  assert.deepEqual(run('@text', 1.5), ['1.5']);
  assert.deepEqual(run('@text', null), ['null']);
  assert.deepEqual(run('@text', [1, 'a']), ['[1,"a"]']);
  assert.deepEqual(run('@text', { a: 1 }), ['{"a":1}']);
  assert.deepEqual(run('@json', 'a<b'), ['"a<b"']);
  assert.deepEqual(run('@json', [1.5, 'x']), ['[1.5,"x"]']);
  assert.deepEqual(run('@json', null), ['null']);
});

test('@html escapes the text form', () => {
  assert.deepEqual(run('@html', 'a<b>&"q"\'s'), ['a&lt;b&gt;&amp;&quot;q&quot;&apos;s']);
  assert.deepEqual(run('@html', '&lt;'), ['&amp;lt;']);
  assert.deepEqual(run('@html', [1, '<']), ['[1,&quot;&lt;&quot;]']);
  assert.deepEqual(run('@html', 'a\tb\nc'), ['a\tb\nc']);
  assert.deepEqual(run('@html', 1), ['1']);
});

test('@uri percent-encodes the UTF-8 bytes of the text form', () => {
  assert.deepEqual(run('@uri', 'a b+c/d?e=f&g~h_i.j-k'), ['a%20b%2Bc%2Fd%3Fe%3Df%26g~h_i.j-k']);
  assert.deepEqual(run('@uri', 'μ'), ['%CE%BC']);
  assert.deepEqual(run('@uri', '😀'), ['%F0%9F%98%80']);
  assert.deepEqual(run('@uri', [1]), ['%5B1%5D']);
  assert.deepEqual(run('@uri', ''), ['']);
});

test('@urid decodes %XX bytes as strict UTF-8', () => {
  assert.deepEqual(run('@urid', '%CE%BC'), ['μ']);
  assert.deepEqual(run('@urid', 'a%2Fb'), ['a/b']);
  assert.deepEqual(run('@urid', 'a+b'), ['a+b']);
  assert.deepEqual(run('@urid', '%F0%9F%98%80'), ['😀']);
  assert.deepEqual(run('@urid', '%00'), ['\0']);
  assert.deepEqual(run('@urid', 1), ['1']);
  assert.deepEqual(run('@urid', [1]), ['[1]']);
  for (const bad of ['%zz', '%', '%C', 'x%', '%%41', '%C3%28', '%FF', '%ED%A0%80', '%C0%80', '%E2%82', '%80', '%u0041']) {
    fails('@urid', bad, `string (${JSON.stringify(bad)}) is not a valid uri encoding`);
  }
  fails('@urid', { '%zz': 1 }, 'string ("{\\"%zz\\":1}") is not a valid uri encoding');
});

test('format(f) takes the name as a value', () => {
  assert.deepEqual(run('format("html")', '<a>'), ['&lt;a&gt;']);
  assert.deepEqual(run('format(.)', 'uri'), ['uri']);
  assert.deepEqual(run('"html" as $f | format($f)', '<'), ['&lt;']);
  assert.deepEqual(run('format(("uri", "json"))', 'a b'), ['a%20b', '"a b"']);
  fails('format("foo")', 'x', 'foo is not a valid format');
  fails('format(1)', 'x', 'number (1) is not a valid format');
  fails('format(null)', 'x', 'null (null) is not a valid format');
  fails('format(["uri"])', 'x', 'array (["uri"]) is not a valid format');
});

test('an unknown @name fails when it runs, not when it compiles', () => {
  fails('@foo', 'x', 'foo is not a valid format');
  assert.deepEqual(run('empty | @foo', null), []);
  assert.deepEqual(run('try @foo catch .', 'x'), ['foo is not a valid format']);
  assert.deepEqual(run('@foo?', 'x'), []);
});

test('@name "..." escapes only the interpolations', () => {
  assert.deepEqual(run('@html "<b>\\(.)</b>"', '<script>hax</script>'), ['<b>&lt;script&gt;hax&lt;/script&gt;</b>']);
  assert.deepEqual(run('@uri "https://www.google.com/search?q=\\(.search)"', { search: 'what is jq?' }),
    ['https://www.google.com/search?q=what%20is%20jq%3F']);
  assert.deepEqual(run('@text "a\\(1,2)b"', null), ['a1b', 'a2b']);
  assert.deepEqual(run('@json "\\(.[])"', [1, 2]), ['1', '2']);
  assert.deepEqual(run('@text "no interp"', 'x'), ['no interp']);
});
