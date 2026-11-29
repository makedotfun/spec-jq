// L70-regex (arguments and errors): the inline flags, the escapes, the groups, the argument
// forms and the error messages. The t helper builds the filter from a regex string
// (JSON.stringify), so a regex escape is written once.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const t = (regex, flags) => (flags === undefined ? `test(${JSON.stringify(regex)})` : `test(${JSON.stringify(regex)}; ${JSON.stringify(flags)})`);
test('inline flags follow the Oniguruma letters and scope over groups', () => {
  assert.deepEqual(run(t('(?i)A'), 'a'), [true]);
  assert.deepEqual(run(t('(?i)A(?-i)a'), 'Aa'), [true]);
  assert.deepEqual(run(t('(?i)A(?-i)a'), 'aa'), [true]);
  assert.deepEqual(run(t('(?i)A(?-i)a'), 'AA'), [false]);
  assert.deepEqual(run(t('(?i:a)'), 'A'), [true]);
  assert.deepEqual(run(t('(?i)(?-i)a'), 'A'), [false]);
  assert.deepEqual(run(t('(?m)^b'), 'a\nb'), [true]);
  assert.deepEqual(run(t('(?m)a$'), 'a\nb'), [true]);
  assert.deepEqual(run(t('(?s)a.b'), 'a\nb'), [true]);
  assert.deepEqual(run(t('(?s)^b'), 'a\nb'), [false]);
  assert.deepEqual(run(t('(?x)a b'), 'ab'), [true]);
  assert.deepEqual(run(t('(?x)a\\ b'), 'a b'), [true]);
  assert.deepEqual(run(t('a b', 'x'), 'ab'), [true]);
  assert.deepEqual(run(t('a\\ b', 'x'), 'a b'), [true]);
  assert.deepEqual(run(t('a # comment\nb', 'x'), 'ab'), [true]);
  assert.deepEqual(run(t('a[ ]b', 'x'), 'a b'), [true]);
  assert.deepEqual(run(t('a$', 's'), 'a\n'), [true]);
});

test('escapes: \\a \\e \\f \\c \\x \\0 octal, \\Q...\\E, and the letters jq reads literally', () => {
  assert.deepEqual(run(t('\\a'), '\x07'), [true]);
  assert.deepEqual(run(t('\\e'), '\x1b'), [true]);
  assert.deepEqual(run(t('\\f'), '\x0c'), [true]);
  assert.deepEqual(run(t('\\n'), '\n'), [true]);
  assert.deepEqual(run(t('\\r'), '\r'), [true]);
  assert.deepEqual(run(t('\\t'), '\t'), [true]);
  assert.deepEqual(run(t('\\cA'), '\x01'), [true]);
  assert.deepEqual(run(t('\\c@'), '\x00'), [true]);
  assert.deepEqual(run(t('\\c['), '\x1b'), [true]);
  assert.deepEqual(run(t('\\x41'), 'A'), [true]);
  assert.deepEqual(run(t('\\x{41}'), 'A'), [true]);
  assert.deepEqual(run(t('\\101'), 'A'), [true]);
  assert.deepEqual(run(t('\\101'), 'a'), [false]);
  assert.deepEqual(run(t('\\01'), '\x01'), [true]);
  assert.deepEqual(run(t('\\010'), '\x08'), [true]);
  assert.deepEqual(run(t('\\100'), '@'), [true]);
  assert.deepEqual(run(t('\\0'), '\x00'), [true]);
  assert.deepEqual(run(t('\\Qa+b\\E'), 'a+b'), [true]);
  assert.deepEqual(run(t('\\Qa\\E+'), 'aa'), [true]);
  assert.deepEqual(run(t('\\h'), 'h'), [true]);
  assert.deepEqual(run(t('\\v'), 'v'), [true]);
  assert.deepEqual(run(t('\\C'), 'C'), [true]);
  assert.deepEqual(run(t('\\u0061'), 'u0061'), [true]);
  assert.deepEqual(run(t('\\u0061'), 'a'), [false]);
  assert.deepEqual(run(t('\\pL'), 'pL'), [true]);
  assert.deepEqual(run(t('\\pL'), 'a'), [false]);
});

test('groups, backrefs, \\k, \\g, possessive and atomic groups, lookarounds, lazy quantifiers', () => {
  assert.deepEqual(run(t('(a)(b)\\2'), 'abb'), [true]);
  assert.deepEqual(run(t('(a)(b)\\2'), 'ab'), [false]);
  assert.deepEqual(run(t('(a)\\10'), 'a\x08'), [true]);
  assert.deepEqual(run(t('(a)\\100'), 'a@'), [true]);
  assert.deepEqual(run(t('(a)\\18'), 'a\x018'), [true]);
  assert.deepEqual(run(t('(a)\\18'), 'a8'), [false]);
  assert.deepEqual(run(t('(a)?b\\1'), 'b'), [false]);
  assert.deepEqual(run(t('(a)\\2(b)'), 'abb'), [false]);
  assert.deepEqual(run(t('(?<x>a)(?<x>b)\\k<x>'), 'aba'), [true]);
  assert.deepEqual(run(t('(?<x>a)(?<x>b)\\k<x>'), 'abb'), [true]);
  assert.deepEqual(run(t('(?<x>a)\\k<x>'), 'aa'), [true]);
  assert.deepEqual(run(t('(?<x>a)\\k<1>'), 'aa'), [true]);
  assert.deepEqual(run(t('(a)\\g<1>'), 'aa'), [true]);
  assert.deepEqual(run(t('(a)\\g<1>'), 'ab'), [false]);
  assert.deepEqual(run(t('(?<x>a)\\g<x>'), 'aa'), [true]);
  assert.deepEqual(run(t('(?>a+)a'), 'aaa'), [false]);
  assert.deepEqual(run(t('a*+a'), 'aaa'), [false]);
  assert.deepEqual(run(t('a++a'), 'aa'), [false]);
  assert.deepEqual(run(t('a(?=b)b'), 'ab'), [true]);
  assert.deepEqual(run(t('a(?=b)b'), 'ac'), [false]);
  assert.deepEqual(run(t('a(?!b)b'), 'ab'), [false]);
  assert.deepEqual(run(t('(?<=c)ab'), 'cab'), [true]);
  assert.deepEqual(run(t('(?<!c)ab'), 'ab'), [true]);
  assert.deepEqual(run(t('a+?b'), 'aab'), [true]);
  assert.deepEqual(run(t('a??'), 'a'), [true]);
  assert.deepEqual(run(t('a{2}?'), 'aaa'), [true]);
});

test('a quantifier may stack on a quantified atom, but not on an anchor or a lookaround', () => {
  assert.deepEqual(run(t('a**'), 'a'), [true]);
  assert.deepEqual(run(t('a+*'), 'a'), [true]);
  assert.deepEqual(run(t('a{2}{3}'), 'aaaaaa'), [true]);
  assert.deepEqual(run(t('a{2}{3}'), 'a'), [false]);
  assert.deepEqual(run(t('a*?*'), 'a'), [true]);
  assert.deepEqual(run(t('a*??'), 'a'), [true]);
  assert.deepEqual(run(t('a???'), 'a'), [true]);
  assert.deepEqual(run(t('a?*'), 'a'), [true]);
  assert.deepEqual(run(t('(a*)*'), 'aaa'), [true]);
  assert.deepEqual(run(t('()*'), 'a'), [true]);
  assert.deepEqual(run(t('()*a'), 'a'), [true]);
  fails(t('^*'), 'a', 'Regex failure: target of repeat operator is invalid');
  fails(t('$*'), 'a', 'Regex failure: target of repeat operator is invalid');
  fails(t('\\b*'), 'a', 'Regex failure: target of repeat operator is invalid');
  fails(t('(?=a)*'), 'a', 'Regex failure: target of repeat operator is invalid');
  fails(t('^{2}'), 'a', 'Regex failure: target of repeat operator is invalid');
  assert.deepEqual(run(t('^{,2}'), 'a'), [false]);
  assert.deepEqual(run(t('^{,2}'), '{,2}'), [true]);
});

test('the regex may be a string or a [pattern, flags?] array; a second argument forbids an array', () => {
  assert.deepEqual(run('test(["a"])', 'a'), [true]);
  assert.deepEqual(run('test(["a", null])', 'a'), [true]);
  assert.deepEqual(run('test(["a","i","z"])', 'A'), [true]);
  assert.deepEqual(run('test("a"; "i")', 'A'), [true]);
  assert.deepEqual(run('test("a"; null)', 'a'), [true]);
  assert.deepEqual(run('test("a"; "")', 'a'), [true]);
  assert.deepEqual(run('test("a"; "ii")', 'a'), [true]);
  assert.deepEqual(run('match(["a","i"])', 'A'), [{ offset: 0, length: 1, string: 'A', captures: [] }]);
  fails('test(["a","i"]; "g")', 'A', 'array (["a","i"]) is not a string');
  fails('test(["a"]; "i")', 'a', 'array (["a"]) is not a string');
  fails('test(["a","i"]; null)', 'A', 'array (["a","i"]) is not a string');
  fails('test("a"; ["i"])', 'a', 'array (["i"]) is not a string');
  fails('test("a"; 1)', 'a', 'number (1) is not a string');
  fails('test(["a"]; 1)', 'a', 'array (["a"]) is not a string');
});

test('argument errors name the bad value the way jq does, in regex, flags, then input order', () => {
  fails(t(1), 'a', 'number not a string or array');
  fails(t([]), 'a', 'array not a string or array');
  fails(t([1]), 'a', 'number (1) is not a string');
  fails(t(['a', 'b']), 'a', 'b is not a valid modifier string');
  fails(t('a', 'z'), 'a', 'z is not a valid modifier string');
  fails(t('a', 'D'), 'a', 'D is not a valid modifier string');
  fails(t('a'), 1, 'number (1) cannot be matched, as it is not a string');
  fails(t('a'), true, 'boolean (true) cannot be matched, as it is not a string');
  fails(t('a'), null, 'null (null) cannot be matched, as it is not a string');
  fails(t('a'), [1], 'array ([1]) cannot be matched, as it is not a string');
  fails(t('a'), { a: 1 }, 'object ({"a":1}) cannot be matched, as it is not a string');
  fails(t('('), 1, 'number (1) cannot be matched, as it is not a string');
  fails(t('a', 'gz'), 'a', 'gz is not a valid modifier string');
});

test('an invalid pattern is a Regex failure', () => {
  fails(t('('), 'a', 'Regex failure: unmatched parenthesis');
  fails(t('a{2,1}'), 'a', 'Regex failure: upper is smaller than lower in repeat range');
  fails(t('[z-a]'), 'a', 'Regex failure: empty range in char class');
  fails(t('[]'), 'a', 'Regex failure: empty char-class');
  fails(t('[[:foo:]]'), 'a', 'Regex failure: invalid POSIX bracket type');
  fails(t('[[:Alpha:]]'), 'a', 'Regex failure: invalid POSIX bracket type');
  fails(t('\\p{Foo}'), 'a', 'Regex failure: invalid character property name');
  fails(t('\\p{Script=Greek}'), 'a', 'Regex failure: invalid character property name');
  fails(t('(a)\\2'), 'a', 'Regex failure: invalid backref number/name');
  fails(t('(?P<x>a)'), 'a', 'Regex failure: undefined group option');
  fails(t('(?D)\\d'), 'a', 'Regex failure: undefined group option');
  fails(t('(?<1a>a)'), 'a', 'Regex failure: invalid group name <1a>');
  fails(t('(?<>a)'), 'a', 'Regex failure: group name is empty');
  fails(t('(?<x>a)\\k<y>'), 'a', 'Regex failure: undefined name <y> reference');
  fails(t('\\k<1>'), 'a', 'Regex failure: invalid backref number/name');
  fails(t('*a'), 'a', 'Regex failure: target of repeat operator is not specified');
  fails(t('a|*'), 'a', 'Regex failure: target of repeat operator is not specified');
});
