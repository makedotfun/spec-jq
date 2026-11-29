// L27-paths-control: path mode through `if`, `//`, `try` and `?`, `reduce`, `foreach`, `label` and `break`.
// Every expectation below was probed on real jq 1.8.2 first (see the build log); the differential run
// re-checks them all against jq 1.8.2.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
/** The outputs before the error, and the error's value: what tools/run.mjs records as {o, e}. */
const record = (filter, input) => {
  const out = [];
  try {
    for (const value of jq(filter, input)) out.push(value);
    return { o: out };
  } catch (e) {
    return { o: out, e: e.value };
  }
};

test('if: condition in value mode, branches in path mode', () => {
  assert.deepEqual(run('path(if .a then .b else .c end)', { a: 1 }), [['b']]);
  assert.deepEqual(run('path(if .a then .b else .c end)', { a: false }), [['c']]);
  assert.deepEqual(run('path(if . then .a else .b end)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(if false then .a end)', { a: 1 }), [[]]);
  assert.deepEqual(run('path(if (.a, .b) then .c else .d end)', { a: 1 }), [['c'], ['d']]);
  assert.deepEqual(run('path(if .[0] == 1 then .[1] else .[0] end)', [1, 2]), [[1]]);
  assert.deepEqual(run('path(if .x then .a else .b end)', { a: 1 }), [['b']]);
  assert.deepEqual(run('path(if .a then . else .b end)', { a: 1 }), [[]]);
  assert.deepEqual(run('path(if . then . else . end)', 5), [[]]);
  fails('path(if .a then 1 else 2 end)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(if . then .a else .b end)', 1, 'Cannot index number with string ("a")');
  fails('path(if error("e") then .a else .b end)', { a: 1 }, 'e');
});

test('alternative: fall through on false and null, errors propagate', () => {
  assert.deepEqual(run('path(.a // .b)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.a // .b)', {}), [['b']]);
  assert.deepEqual(run('path(.a // .b)', { a: null }), [['b']]);
  assert.deepEqual(run('path(.a // .b)', { a: false }), [['b']]);
  assert.deepEqual(run('path(.a // 1)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path((.a, .b) // .c)', { a: 1, b: 2 }), [['a'], ['b']]);
  assert.deepEqual(run('path((.a, .b) // .c)', { a: null }), [['c']]);
  assert.deepEqual(run('path(.a // .)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path((.a, .b) // (.c, .d))', {}), [['c'], ['d']]);
  assert.deepEqual(run('path((false, null) // .b)', {}), [['b']]);
  assert.deepEqual(run('path(if .a then .b else .c end // .d)', { a: 1 }), [['d']]);
  assert.deepEqual(run('path(if .a then .b else .c end // .d)', {}), [['d']]);
  fails('path(.a // 1)', {}, 'Invalid path expression with result 1');
  fails('path((1, .a) // .b)', {}, 'Invalid path expression with result 1');
  fails('path(error("x") // 1)', 1, 'x');
  assert.deepEqual(
    record('path((.[] | if . == 2 then error("x") else . end) // 99)', [1, 2, 3]),
    { o: [[0]], e: 'x' },
  );
});

test('try: body in path mode, handler on the error value with no path', () => {
  assert.deepEqual(run('path(try .a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(try .a)', 1), []);
  assert.deepEqual(run('path(try .a catch .b)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(try error("x"))', { a: 1 }), []);
  assert.deepEqual(run('path(try (.a, error("y")))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(try .[])', [1, 2]), [[0], [1]]);
  assert.deepEqual(run('path(try .[5])', [1, 2]), [[5]]);
  assert.deepEqual(run('path(.a?)', 1), []);
  assert.deepEqual(run('path(.[]?)', 1), []);
  assert.deepEqual(run('path(try (.a?) catch .)', 1), []);
  assert.deepEqual(run('path(try .a?)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(try .a catch (error("z")))', { a: 1 }), [['a']]);
  assert.deepEqual(
    record('path(try (.a, error("y")) catch .)', { a: 1 }),
    { o: [['a']], e: 'Invalid path expression with result "y"' },
  );
  fails('path(try .a catch .)', 1, 'Invalid path expression with result "Cannot index number with..."');
  // `path(try (1 | .a) catch .)` is NOT asserted here: the literal `1` keeps the path `[]` in this design
  // (numbers identical by value, DESIGN.md "Out of scope"), while jq 1.8.2 treats it as no path and the
  // handler sees the invalid-path error instead. It is covered in the differential as that known divergence.
  fails('path(try .a catch .b)', 1, 'Invalid path expression near attempt to access element "b" of "Cannot index number with..."');
  fails('path(try error("x") catch .)', { a: 1 }, 'Invalid path expression with result "x"');
  fails('path(1 | .a?)', null, 'Invalid path expression near attempt to access element "a" of 1');
  fails('path(try (.a | .b) catch (.c))', 1, 'Invalid path expression near attempt to access element "c" of "Cannot index number with..."');
  fails('path((try .a) | .b)', { a: 1 }, 'Cannot index number with string ("b")');
  fails('path(try .a catch .a)', 1, 'Invalid path expression near attempt to access element "a" of "Cannot index number with..."');
  fails('path(try (.a | .b) catch .)', { a: 1 }, 'Invalid path expression with result "Cannot index number with..."');
  fails('path(try (error("x") | .a) catch .)', 1, 'Invalid path expression with result "x"');
});

test('reduce: accumulator has no path; the yield takes the state path back', () => {
  assert.deepEqual(run('path(reduce .a as $x (.; .))', { a: 1 }), [[]]);
  assert.deepEqual(run('path(reduce .[] as $x (.; .))', { a: 1, b: 2 }), [[]]);
  assert.deepEqual(run('path(reduce .[] as $x (. ; .))', [1, 2]), [[]]);
  assert.deepEqual(run('path(reduce empty as $x (.; .))', { a: 1 }), [[]]);
  assert.deepEqual(run('path(reduce .a[] as $x (.; .))', { a: [10, 20] }), [[]]);
  assert.deepEqual(run('path(reduce (1,2) as $x (.; .))', 5), [[]]);
  assert.deepEqual(run('path(reduce .[] as $x (.; if $x == 1 then . else . end))', [1, 2]), [[]]);
  assert.deepEqual(run('path(reduce .a as $x (.; . | .))', { a: 1 }), [[]]);
  fails('path(reduce .[] as $x (.; $x))', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(reduce .[] as $x (.; $x))', [5, 6], 'Invalid path expression with result 6');
  fails('path(reduce .[] as $x (0; . + $x))', [1, 2, 3], 'Invalid path expression with result 6');
  fails('path(reduce .[] as $x (.; .a))', [1], 'Invalid path expression near attempt to access element "a" of [1]');
  fails('path(reduce .a as $x (.; .b))', { a: { b: 1 } }, 'Invalid path expression near attempt to access element "b" of {"a":{"b":1}}');
  fails('path(reduce .[] as $x ((0, 10); . + $x))', [1, 2], 'Invalid path expression with result 3');
  fails('path(reduce .[] as $x (0; ., .+1))', [1], 'Invalid path expression with result 1');
  fails('path(reduce .[] as $x (.; .+1))', [1, 2], 'array ([1,2]) and number (1) cannot be added');
  fails('path(reduce .[] as $x (.; .[0]))', [1, 2], 'Invalid path expression near attempt to access element 0 of [1,2]');
  fails('path(reduce .[] as $x (0; $x))', [5, 6], 'Invalid path expression with result 6');
  fails('path(reduce .[] as $x (0; .+1))', [1, 2], 'Invalid path expression with result 2');
  fails('path(reduce .a as $x (.a; .))', { a: 5 }, 'Invalid path expression near attempt to access element "a" of {"a":5}');
  fails('path(reduce .[] as $x (0; .))', [1, 2, 3], 'Invalid path expression with result 0');
  fails('path(reduce empty as $x (0; .))', { a: 1 }, 'Invalid path expression with result 0');
  fails('path(reduce .a as $x (0; .))', { a: 1 }, 'Invalid path expression with result 0');
  fails('path(reduce .a as $x (.; 0))', { a: 1 }, 'Invalid path expression with result 0');
  fails('path(reduce (1,2) as $x (0; .))', 5, 'Invalid path expression with result 0');
  fails('path(reduce .a[] as $x (0; .))', { a: [10, 20] }, 'Invalid path expression with result 0');
  fails('path(reduce .a as $x (.; $x))', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(reduce .a as $x (0; $x | .))', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(reduce .a as $x (.; try .b catch .))', { a: 1 }, 'Invalid path expression with result "Invalid path expression ..."');
});

test('foreach: the item pair travels with $x; emits carry no path back', () => {
  assert.deepEqual(run('[path(foreach .[] as $x (0; 1; $x))]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach .[] as $x (0; .; $x))]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach .[] as $x (.; .; $x))]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach .[] as $x (0; 1; $x))]', { a: 1, b: 2 }), [[['a'], ['b']]]);
  assert.deepEqual(run('path(foreach .[] as $x (0; empty))', [1, 2]), []);
  assert.deepEqual(run('path(foreach .[] as $x (0; 1; $x))', [1, 2]), [[0], [1]]);
  assert.deepEqual(run('[path(foreach .[] as $x (0; 1; $x | .))]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach .a as $x (0; 1; $x.b))]', { a: { b: 1 } }), [[['a', 'b']]]);
  assert.deepEqual(run('path(foreach .a as $x (0; .; $x))', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(foreach .[] as $x (0; empty; $x))', [1, 2]), []);
  assert.deepEqual(run('[path(foreach .[] as $x ((0, 10); 1; $x))]', [1, 2]), [[[0], [1], [0], [1]]]);
  assert.deepEqual(run('[path(foreach .[] as $x (0; 1; $x) | .)]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach .a[] as $x (0; 1; $x))]', { a: [10, 20] }), [[['a', 0], ['a', 1]]]);
  assert.deepEqual(run('[path(foreach .[] as $x (0; $x))]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach .[] as $x (0; $x; .))]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach . as $x (0; 1; $x))]', [5, 6]), [[[]]]);
  assert.deepEqual(run('[path(foreach .a as $x (0; 1; $x))]', { a: [10, 20] }), [[['a']]]);
  assert.deepEqual(run('[path(foreach .[] as $x (0; $x; $x))]', [5, 6]), [[[0], [1]]]);
  assert.deepEqual(run('[path(foreach .a as $x (.; .; $x))]', { a: 1 }), [[['a']]]);
  fails('path(foreach .[] as $x (0; .+1))', [1, 2], 'Invalid path expression with result 1');
  fails('path(foreach .[] as $x (0; ., .+10))', [1, 2], 'Invalid path expression with result 0');
  fails('[path(foreach .[] as $x (0; 1; .))]', [1, 2], 'Invalid path expression with result 1');
  fails('path(foreach .[] as $x (0; 1))', [1, 2], 'Invalid path expression with result 1');
  fails('[path(foreach .[] as $x (0; .; .))]', [1, 2], 'Invalid path expression with result 0');
  fails('path(foreach .[] as $x (0; 1; $x + 10))', [5, 6], 'Invalid path expression with result 15');
  fails('path(foreach .a as $x ({"b":2}; .b))', { a: 1 }, 'Invalid path expression near attempt to access element "b" of {"b":2}');
  fails('path(foreach .a as $x (.a; .b))', { a: 1 }, 'Invalid path expression near attempt to access element "a" of {"a":1}');
  fails('[path(foreach .[] as $x (0; 1; [$x]))]', [5, 6], 'Invalid path expression with result [5]');
  fails('[path(foreach .[] as $x (0; 1; $x.a))]', [5, 6], 'Cannot index number with string ("a")');
  fails('path(foreach .[] as $x (0; 1; $x) | .[0])', [1, 2], 'Cannot index number with number (0)');
  fails('path(foreach (1,2) as $x (0; 1; $x))', [5, 6], 'Invalid path expression with result 1');
  fails('path(foreach .a as $x (.; .))', { a: 1 }, 'Invalid path expression with result {"a":1}');
  fails('[path(foreach .a as $x (.; .; .))]', { a: 1 }, 'Invalid path expression with result {"a":1}');
  fails('path(foreach .a[] as $x (.; .; .))', { a: [10, 20] }, 'Invalid path expression with result {"a":[10,20]}');
  fails('path(foreach .a as $x (0; .; .))', { a: 1 }, 'Invalid path expression with result 0');
});

test('label: break ends the label, keeping the outputs before it', () => {
  assert.deepEqual(run('path(label $x | .a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(label $x | .[] | if . == 2 then break $x else . end)', [1, 2, 3]), [[0]]);
  assert.deepEqual(run('path(label $x | if .a then break $x else .b end)', { a: 1 }), []);
  assert.deepEqual(run('path(label $x | .[] | break $x)', [1, 2]), []);
  assert.deepEqual(run('path(label $x | .[] | (., break $x))', [1, 2, 3]), [[0]]);
  assert.deepEqual(run('path(label $x | label $y | .a)', { a: 1 }), [['a']]);
  assert.deepEqual(run('path(.[] | label $x | if . == 2 then break $x else . end)', [1, 2, 3]), [[0], [2]]);
  assert.deepEqual(run('path(try (label $x | .[] | break $x) catch .)', [1, 2, 3]), []);
  assert.deepEqual(run('path(label $x | (.[] | if . == 2 then break $x else . end) | .)', [1, 2, 3]), [[0]]);
  assert.deepEqual(run('path(label $x | .[] | if . == 1 then . else break $x end)', [1, 2]), [[0]]);
});

test('a $name bound by `as` carries no path; a plain rebind shadows a carried one', () => {
  fails('[path(.[] as $x | $x)]', [5, 6], 'Invalid path expression with result 5');
  fails('path(.a as $x | $x)', { a: 1 }, 'Invalid path expression with result 1');
  fails('path(.a as $x | $x.b)', { a: { b: 1 } }, 'Invalid path expression near attempt to access element "b" of {"b":1}');
  fails('[path(foreach .[] as $x (0; 1; (. as $x | $x)))]', [5, 6], 'Invalid path expression with result 1');
});
