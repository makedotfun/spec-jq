// L28-setpath-del: setpath, delpaths, del and pick — against jq 1.8.2's outputs and messages.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => JSON.parse(JSON.stringify([...jq(filter, input)]));
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('the public examples', () => {
  assert.deepEqual(run('del(.[2:4],.[0],.[-2:])', [0, 1, 2, 3, 4, 5, 6, 7]), [[1, 4, 5]]);
  assert.deepEqual(
    run('["foo",1] as $p | getpath($p), setpath($p; 20), delpaths([$p])', { bar: 42, foo: ['a', 'b', 'c', 'd'] }),
    ['b', { bar: 42, foo: ['a', 20, 'c', 'd'] }, { bar: 42, foo: ['a', 'c', 'd'] }],
  );
  assert.deepEqual(
    run('map(getpath([2])), map(setpath([2]; 42)), map(delpaths([[2]]))', [[0], [0, 1], [0, 1, 2]]),
    [
      [null, null, 2],
      [[0, null, 42], [0, 1, 42], [0, 1, 42]],
      [[0], [0, 1], [0, 1]],
    ],
  );
  assert.deepEqual(
    run('map(delpaths([[0,"foo"]]))', [[{ foo: 2, x: 1 }], [{ bar: 2 }]]),
    [[[{ x: 1 }], [{ bar: 2 }]]],
  );
  assert.deepEqual(
    run('["foo",1] as $p | getpath($p), setpath($p; 20), delpaths([$p])', { bar: false }),
    [null, { bar: false, foo: [null, 20] }, { bar: false }],
  );
  assert.deepEqual(run('delpaths([[-200]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('try delpaths(0) catch .', {}), ['Paths must be specified as an array']);
  assert.deepEqual(
    run('del(.), del(empty), del((.foo,.bar,.baz) | .[2,3,0]), del(.foo[0], .bar[0], .foo, .baz.bar[0].x)', {
      foo: [0, 1, 2, 3, 4],
      bar: [0, 1],
    }),
    [null, { foo: [0, 1, 2, 3, 4], bar: [0, 1] }, { foo: [1, 4], bar: [1] }, { bar: [1] }],
  );
  assert.deepEqual(run('del(.[1], .[-6], .[2], .[-3:9])', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), [[0, 3, 5, 6, 9]]);
  assert.deepEqual(run('setpath([-1]; 1)', [0]), [[1]]);
  assert.deepEqual(run('pick(.a.b.c)', null), [{ a: { b: { c: null } } }]);
  assert.deepEqual(run('try ["ok", setpath([1]; 1)] catch ["ko", .]', { hi: 'hello' }), [['ko', 'Cannot index object with number (1)']]);
  assert.deepEqual(run('try ["OK", setpath([[1]]; 1)] catch ["KO", .]', []), [['KO', 'Cannot update field at array index of array']]);
});

test('setpath builds containers and extends arrays', () => {
  assert.deepEqual(run('setpath(["a"]; 2)', { a: 1 }), [{ a: 2 }]);
  assert.deepEqual(run('setpath(["a"]; 1)', null), [{ a: 1 }]);
  assert.deepEqual(run('setpath([0]; 1)', null), [[1]]);
  assert.deepEqual(run('setpath([3]; 1)', [0]), [[0, null, null, 1]]);
  assert.deepEqual(run('setpath(["a",0]; 1)', null), [{ a: [1] }]);
  assert.deepEqual(run('setpath([0,"a"]; 1)', null), [[{ a: 1 }]]);
  assert.deepEqual(run('setpath(["a","b"]; 2)', {}), [{ a: { b: 2 } }]);
  assert.deepEqual(run('setpath(["a","b"]; 2)', { a: null }), [{ a: { b: 2 } }]);
  assert.deepEqual(run('setpath([0,"x"]; 9)', null), [[{ x: 9 }]]);
  assert.deepEqual(run('setpath([]; 5)', null), [5]);
  assert.deepEqual(run('setpath([1,2]; 9)', [0]), [[0, [null, null, 9]]]);
  assert.deepEqual(run('setpath([0.5]; 9)', [1, 2]), [[9, 2]]);
  assert.deepEqual(run('setpath([1.9]; 9)', [1, 2, 3]), [[1, 9, 3]]);
  assert.deepEqual(run('setpath(["a"]; 1, 2)', { a: 1 }), [{ a: 1 }, { a: 2 }]);
  assert.deepEqual(run('setpath([0.0]; 1)', null), [[1]]);
});

test('setpath errors', () => {
  fails('setpath([-5]; 1)', [0], 'Out of bounds negative array index');
  fails('setpath([-1]; 1)', null, 'Out of bounds negative array index');
  fails('setpath([-1]; 1)', [], 'Out of bounds negative array index');
  fails('setpath(["a"]; 1)', [], 'Cannot index array with string ("a")');
  fails('setpath(["a","b"]; 2)', { a: 1 }, 'Cannot index number with string ("b")');
  fails('setpath(["a",0]; 2)', { a: 1 }, 'Cannot index number with number (0)');
  fails('setpath([1.5]; 1)', { a: 1 }, 'Cannot index object with number (1.5)');
  fails('setpath([null]; 1)', { a: 1 }, 'Cannot index object with null (null)');
  fails('setpath([true]; 1)', { a: 1 }, 'Cannot index object with boolean (true)');
  fails('setpath([{"start":0,"end":1}]; 5)', { a: 1 }, 'Cannot index object with object ({"start":0,"end":1})');
  fails('setpath([[0]]; 1)', { a: 1 }, 'Cannot index object with array ([0])');
  fails('setpath([[0]]; 1)', null, 'Cannot index null with array ([0])');
  fails('setpath([[1]]; 9)', [1, 2, 3], 'Cannot update field at array index of array');
  fails('setpath([0]; 1)', 'str', 'Cannot index string with number (0)');
  fails('setpath(["a"]; 1)', 5, 'Cannot index number with string ("a")');
  fails('setpath(["a"]; 1)', true, 'Cannot index boolean with string ("a")');
  fails('setpath([null]; 9)', [1, 2], 'Cannot index array with null (null)');
  fails('setpath([true]; 9)', [1, 2], 'Cannot index array with boolean (true)');
  fails('setpath(0; 1)', { a: 1 }, 'Path must be specified as an array');
  fails('setpath("a"; 1)', { a: 1 }, 'Path must be specified as an array');
  fails('setpath([(1e400 - 1e400)]; 9)', [1, 2], 'Cannot set array element at NaN index');
  fails('setpath([(1e400 - 1e400)]; 1)', null, 'Cannot set array element at NaN index');
  fails('setpath([1e400]; 9)', [1, 2], 'Array index too large');
  fails('setpath([1e300]; 9)', [0], 'Array index too large');
  fails('setpath([(-1e400)]; 9)', [1, 2], 'Out of bounds negative array index');
  fails('setpath([(1e400 - 1e400)]; 1)', { a: 1 }, 'Cannot index object with number (null)');
});

test('setpath slices', () => {
  assert.deepEqual(run('setpath([{"start":1,"end":3}]; [9,9])', [0, 1, 2, 3, 4]), [[0, 9, 9, 3, 4]]);
  assert.deepEqual(run('setpath([{"start":1,"end":null}]; [9])', [0, 1, 2, 3, 4]), [[0, 9]]);
  assert.deepEqual(run('setpath([{"start":null,"end":2}]; [9,8,7])', [0, 1, 2, 3, 4]), [[9, 8, 7, 2, 3, 4]]);
  assert.deepEqual(run('setpath([{"start":0,"end":1}]; [9])', null), [[9]]);
  assert.deepEqual(run('setpath([{"start":0,"end":0}]; [9])', [1, 2, 3]), [[9, 1, 2, 3]]);
  assert.deepEqual(run('setpath([{"start":1,"end":1}]; [9,9])', [0, 1, 2]), [[0, 9, 9, 1, 2]]);
  assert.deepEqual(run('setpath([{"start":2,"end":1}]; [9])', [0, 1, 2]), [[0, 1, 9, 2]]);
  assert.deepEqual(run('setpath([{"start":5,"end":9}]; [9])', [0, 1]), [[0, 1, 9]]);
  assert.deepEqual(run('setpath([{"start":0.5,"end":2.5}]; [9])', [0, 1, 2, 3, 4]), [[9, 3, 4]]);
  assert.deepEqual(run('setpath([{"start":0,"end":0}]; [])', null), [[]]);
  assert.deepEqual(run('setpath([{"start":1,"end":3},0]; 9)', [0, 1, 2, 3]), [[0, 9, 2, 3]]);
  assert.deepEqual(run('setpath([{"start":0,"end":2},0]; [9])', [0, 1, 2]), [[[9], 1, 2]]);
  assert.deepEqual(run('setpath([{"start":0,"end":1},0]; 9)', null), [[9]]);
  assert.deepEqual(run('setpath([{"start":0,"end":1},0]; [9])', null), [[[9]]]);
  fails('setpath([{"start":1,"end":3}]; 9)', [0, 1, 2, 3, 4], 'A slice of an array can only be assigned another array');
  fails('setpath([{"start":0,"end":1}]; 5)', null, 'A slice of an array can only be assigned another array');
  fails('setpath([{"start":0,"end":1}]; "X")', 'abc', 'Cannot update string slices');
  fails('setpath([{"start":0,"end":2}]; "XY")', 'abc', 'Cannot update string slices');
  fails('setpath([{"start":0,"end":1}]; [9])', 5, 'Cannot index number with object ({"start":0,"end":1})');
  fails('setpath([{"start":0,"end":1}]; [9])', true, 'Cannot index boolean with object ({"start":0,"end":1})');
  fails('setpath([{"start":"a","end":1}]; [9])', [0, 1, 2], 'Array/string slice indices must be integers');
  fails('setpath([{"start":1}]; [9])', [0, 1, 2], 'Array/string slice indices must be integers');
  fails('setpath(["a",{"start":0,"end":1},"x"]; 9)', { a: [1, 2, 3] }, 'Cannot index array with string ("x")');
  fails('setpath([{"start":0,"end":1},"x"]; [9])', null, 'A slice of an array can only be assigned another array');
});

test('delpaths basics and validation', () => {
  assert.deepEqual(run('delpaths([["a"]])', { a: 1, b: 2 }), [{ b: 2 }]);
  assert.deepEqual(run('delpaths([["a","b"]])', { a: { b: 1, c: 2 } }), [{ a: { c: 2 } }]);
  assert.deepEqual(run('delpaths([[]])', { a: 1 }), [null]);
  assert.deepEqual(run('delpaths([])', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('delpaths([])', 5), [5]);
  assert.deepEqual(run('delpaths([["b"]])', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('delpaths([["b","c"]])', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('delpaths([["a","b"]])', { a: null }), [{ a: null }]);
  assert.deepEqual(run('delpaths([["a"]])', null), [null]);
  assert.deepEqual(run('delpaths([["a","b"]])', null), [null]);
  assert.deepEqual(run('delpaths([[-1]])', [1, 2, 3]), [[1, 2]]);
  assert.deepEqual(run('delpaths([[0.5]])', [1, 2, 3]), [[2, 3]]);
  assert.deepEqual(run('delpaths([[1.9]])', [1, 2, 3]), [[1, 3]]);
  assert.deepEqual(run('delpaths([[-1.9]])', [1, 2, 3]), [[1, 2]]);
  assert.deepEqual(run('delpaths([[-200]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([[5]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([[(1e400 - 1e400)]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([[1e400]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([[(-1e400)]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([[-0.5]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([[-0.9]])', [1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([["a",5]])', { a: [0, 1, 2] }), [{ a: [0, 1, 2] }]);
  assert.deepEqual(run('delpaths([["a",-5]])', { a: [0, 1] }), [{ a: [0, 1] }]);
  assert.deepEqual(run('delpaths([[0],[0]])', [0, 1, 2, 3]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([["a"],["a"]])', { a: 1 }), [{}]);
  fails('delpaths(0)', [1, 2, 3], 'Paths must be specified as an array');
  fails('delpaths("a")', [1, 2, 3], 'Paths must be specified as an array');
  fails('delpaths([0])', [1, 2, 3], 'Path must be specified as array, not number');
  fails('delpaths(["a"])', [1, 2, 3], 'Path must be specified as array, not string');
  fails('delpaths([null])', [1, 2, 3], 'Path must be specified as array, not null');
  fails('delpaths([[], 0])', { a: 1 }, 'Path must be specified as array, not number');
  assert.deepEqual(run('delpaths([[0], []])', { a: 1 }), [null]);
});

test('delpaths deletes several indices of one array at once', () => {
  assert.deepEqual(run('delpaths([["a",1],["a",3]])', { a: [0, 1, 2, 3, 4] }), [{ a: [0, 2, 4] }]);
  assert.deepEqual(run('delpaths([["a",3],["a",1]])', { a: [0, 1, 2, 3, 4] }), [{ a: [0, 2, 4] }]);
  assert.deepEqual(run('delpaths([["a",1],["a",0],["a",2]])', { a: [0, 1, 2, 3] }), [{ a: [3] }]);
  assert.deepEqual(run('delpaths([["a","b",0],["a","b",2],["a","c"]])', { a: { b: [0, 1, 2], c: 3 } }), [{ a: { b: [1] } }]);
  assert.deepEqual(run('delpaths([[{"start":1,"end":3}],[2]])', [0, 1, 2, 3, 4]), [[0, 3, 4]]);
  assert.deepEqual(run('delpaths([[2],[{"start":1,"end":3}]])', [0, 1, 2, 3, 4]), [[0, 3, 4]]);
  assert.deepEqual(run('delpaths([[{"start":1,"end":4}],[1]])', [0, 1, 2, 3, 4, 5]), [[0, 4, 5]]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":3}],[{"start":2,"end":5}]])', [0, 1, 2, 3, 4, 5]), [[5]]);
  assert.deepEqual(run('delpaths([[0],[{"start":1,"end":3}]])', [1, 2, 3]), [[]]);
  assert.deepEqual(run('delpaths([[{"start":1,"end":3}],[0]])', [1, 2, 3]), [[]]);
  assert.deepEqual(run('delpaths([["a",{"start":0,"end":2}],["a",1]])', { a: [0, 1, 2] }), [{ a: [2] }]);
});

test('delpaths longest first, and a leaf discards the paths below it', () => {
  assert.deepEqual(run('delpaths([[0],[0,0]])', [[1, 2], [3, 4]]), [[[3, 4]]]);
  assert.deepEqual(run('delpaths([[0,0],[0]])', [[1, 2], [3, 4]]), [[[3, 4]]]);
  assert.deepEqual(run('delpaths([[1,0],[0]])', [[1, 2], [3, 4]]), [[[4]]]);
  assert.deepEqual(run('delpaths([[0],[1,0]])', [[1, 2], [3, 4]]), [[[4]]]);
  assert.deepEqual(run('delpaths([[2,0],[0]])', [[1, 2], [3, 4], [5, 6]]), [[[3, 4], [6]]]);
  assert.deepEqual(run('delpaths([["a"],["a",0]])', { a: 's' }), [{}]);
  assert.deepEqual(run('delpaths([["a",0],["a"]])', { a: 's' }), [{}]);
  assert.deepEqual(run('delpaths([["a","b"],["a","b",0]])', { a: { b: 's' } }), [{ a: {} }]);
  assert.deepEqual(run('delpaths([["a",0],["a",0,0]])', { a: [1, 2, 3] }), [{ a: [2, 3] }]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":2}],[{"start":0,"end":2},0]])', [0, 1, 2, 3]), [[2, 3]]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":2},0],[3]])', [0, 1, 2, 3, 4]), [[1, 2, 3]]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":3},0],[{"start":1,"end":4},1]])', [0, 1, 2, 3, 4]), [[1, 2, 4]]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":2},0],[3,0]])', [[1, 2], [3, 4], [5, 6], [7, 8]]), [[[3, 4], [5, 6], [8]]]);
  assert.deepEqual(run('delpaths([["a",5,"x"]])', { a: [0, 1] }), [{ a: [0, 1] }]);
  assert.deepEqual(run('delpaths([[5,0]])', [[1, 2]]), [[[1, 2]]]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":2},5]])', [0, 1, 2, 3, 4]), [[0, 1, 2, 3, 4]]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":2},5],[3]])', [0, 1, 2, 3, 4]), [[0, 1, 2, 4]]);
});

test('delpaths slices', () => {
  assert.deepEqual(run('delpaths([[{"start":1,"end":3}]])', [0, 1, 2, 3, 4]), [[0, 3, 4]]);
  assert.deepEqual(run('delpaths([[{"start":2,"end":null}]])', [0, 1, 2, 3, 4]), [[0, 1]]);
  assert.deepEqual(run('delpaths([[{"start":null,"end":2}]])', [0, 1, 2, 3, 4]), [[2, 3, 4]]);
  assert.deepEqual(run('delpaths([[{"start":-2,"end":null}]])', [0, 1, 2, 3, 4]), [[0, 1, 2]]);
  assert.deepEqual(run('delpaths([[{"start":0.5,"end":2.5}]])', [0, 1, 2, 3, 4]), [[3, 4]]);
  assert.deepEqual(run('delpaths([[{"start":5,"end":9}]])', [0, 1, 2]), [[0, 1, 2]]);
  assert.deepEqual(run('delpaths([[{"start":2,"end":1}]])', [0, 1, 2]), [[0, 1, 2]]);
  assert.deepEqual(run('delpaths([["a",{"start":0,"end":2}]])', { a: [1, 2, 3] }), [{ a: [3] }]);
  assert.deepEqual(run('delpaths([[{"start":1,"end":2},{"start":0,"end":1}]])', [1, 2, 3]), [[1, 3]]);
  assert.deepEqual(run('delpaths([[{"start":0,"end":3},0]])', [1, 2, 3]), [[2, 3]]);
  fails('delpaths([[{"x":1}]])', [1, 2, 3], 'Array/string slice indices must be integers');
  fails('delpaths([[{"end":2}]])', [1, 2, 3], 'Array/string slice indices must be integers');
  fails('delpaths([[{"start":1}]])', [0, 1, 2], 'Array/string slice indices must be integers');
});

test('delpaths errors', () => {
  fails('delpaths([[0]])', { a: 1 }, 'Cannot delete number field of object');
  fails('delpaths([[[0]]])', { a: 1 }, 'Cannot delete array field of object');
  fails('delpaths([[{"start":0,"end":1}]])', { a: 1 }, 'Cannot delete object field of object');
  fails('delpaths([[null]])', { a: 1 }, 'Cannot delete null field of object');
  fails('delpaths([[true]])', { a: 1 }, 'Cannot delete boolean field of object');
  fails('delpaths([["a"]])', [1, 2, 3], 'Cannot delete string element of array');
  fails('delpaths([[[0]]])', [1, 2, 3], 'Cannot delete array element of array');
  fails('delpaths([[null]])', [1, 2, 3], 'Cannot delete null element of array');
  fails('delpaths([[true]])', [1, 2, 3], 'Cannot delete boolean element of array');
  fails('delpaths([[0]])', 'abc', 'Cannot delete fields from string');
  fails('delpaths([[{"start":0,"end":1}]])', 'abc', 'Cannot delete fields from string');
  fails('delpaths([[0]])', 5, 'Cannot delete fields from number');
  fails('delpaths([[0]])', true, 'Cannot delete fields from boolean');
  fails('delpaths([["a","b"]])', { a: 1 }, 'Cannot delete fields from number');
  fails('delpaths([["a","b","c"]])', { a: { b: 1 } }, 'Cannot delete fields from number');
  fails('delpaths([["a",0,"x"]])', { a: [1, 2] }, 'Cannot delete fields from number');
  fails('delpaths([["a",0],["a","b"]])', { a: { b: 1 } }, 'Cannot delete number field of object');
  fails('delpaths([["a",0],["a",3]])', { a: 's' }, 'Cannot delete fields from string');
  fails('delpaths([[{"start":0,"end":1},"x"]])', [{ x: 1, y: 2 }, { x: 3, y: 4 }], 'Cannot delete string element of array');
  fails('delpaths([["a",{"start":0,"end":1}]])', { a: 1 }, 'Cannot delete fields from number');
});

test('del takes path expressions', () => {
  assert.deepEqual(run('del(.)', { a: 1 }), [null]);
  assert.deepEqual(run('del(empty)', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('del(.b.c)', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('del(.b)', { a: 1 }), [{ a: 1 }]);
  assert.deepEqual(run('del(.[1:3])', [0, 1, 2, 3, 4]), [[0, 3, 4]]);
  assert.deepEqual(run('del(.a | .b)', { a: { b: 1, c: 2 } }), [{ a: { c: 2 } }]);
  assert.deepEqual(run('del(.a, .b)', { a: 1, b: 2, c: 3 }), [{ c: 3 }]);
  fails('del(1)', { a: 1 }, 'Invalid path expression with result 1');
  fails('del(.a[0:1])', { a: 1 }, 'Cannot index number with object ({"start":0,"end":1})');
  fails('del(.[1:3])', 'hello', 'Cannot delete fields from string');
});

test('pick keeps only the picked paths', () => {
  assert.deepEqual(run('pick(.a, .c)', { a: { b: 1 }, c: 2 }), [{ a: { b: 1 }, c: 2 }]);
  assert.deepEqual(run('pick(empty)', { a: 1 }), [null]);
  assert.deepEqual(run('pick(.b.c)', { a: 1 }), [{ b: { c: null } }]);
  assert.deepEqual(run('pick(.a, .a.b)', { a: { b: 1 } }), [{ a: { b: 1 } }]);
  assert.deepEqual(run('pick(.[0:2])', [1, 2, 3]), [[1, 2]]);
  assert.deepEqual(run('pick(.[0:2], .[1])', [1, 2, 3]), [[1, 2]]);
  fails('pick(.a.b)', { a: 1 }, 'Cannot index number with string ("b")');
  fails('pick(.[1:3])', 'hello', 'A slice of an array can only be assigned another array');
});

test('setpath and delpaths are no path of the input', () => {
  fails('path(del(.a))', { a: 1, b: 2 }, 'Invalid path expression with result {"b":2}');
  fails('path(pick(.a))', { a: 1, b: 2 }, 'Invalid path expression with result {"a":1}');
  fails('path(setpath(["a"]; 1))', { a: 1 }, 'Invalid path expression with result {"a":1}');
  fails('path(delpaths([["a"]]))', { a: 1 }, 'Invalid path expression with result {}');
  fails('path(delpaths([["b"]]))', { a: 1 }, 'Invalid path expression with result {"a":1}');
  fails('path(del(.b))', { a: 1 }, 'Invalid path expression with result {"a":1}');
  fails('path(setpath(["a"]; 1) | .a)', { a: 1 }, 'Invalid path expression near attempt to access element "a" of {"a":1}');
});
