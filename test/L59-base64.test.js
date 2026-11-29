// L59-base64: @base64, @base64d, and @base32/@base32d raising jq-1.8.2's unknown-format error. Every expected
// value is what jq-1.8.2 answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const gives = (filter, input, ...outputs) => assert.deepEqual(run(filter, input), outputs);
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);
const BAD = '\uFFFD';

test('@base64 encodes the UTF-8 bytes of the input', () => {
  gives('@base64', 'foo', 'Zm9v');
  gives('@base64', '', '');
  gives('@base64', 'foóbar\n', 'Zm/Ds2Jhcgo=');
  gives('@base64', '😀', '8J+YgA==');
  gives('@base64', 'a/b+c=', 'YS9iK2M9');
  gives('@base64', 'hello, world', 'aGVsbG8sIHdvcmxk');
  gives('@base64', 'f', 'Zg==');
  gives('@base64', 'fo', 'Zm8=');
  gives('@base64', '\0', 'AA==');
  gives('@base64', 'é', 'w6k=');
});

test('@base64 encodes tostring of a non-string first', () => {
  gives('@base64', 1, 'MQ==');
  gives('@base64', null, 'bnVsbA==');
  gives('@base64', true, 'dHJ1ZQ==');
  gives('@base64', [1, 'a'], 'WzEsImEiXQ==');
  gives('@base64', { a: 1 }, 'eyJhIjoxfQ==');
  // A literal keeps jq's literal text (wave 4, L81), so exponent forms are asserted on computed numbers, as
  // L57 does: (1e17)+0 is a fresh double, written by dump's jvp_dtoa_fmt.
  gives('(1e17)+0|@base64', null, 'MWUrMTc=');
  gives('(1e-5)+0|@base64', null, 'MWUtMDU=');
  gives('(1e21)+0|@base64', null, 'MWUrMjE=');
  gives('0*-1|@base64', null, 'LTA=');
  gives('@base64', 0.1, 'MC4x');
});

test('@base64d decodes, and round-trips @base64', () => {
  gives('@base64d', 'Zm9v', 'foo');
  gives('@base64d', '', '');
  gives('@base64d', 'Zm/Ds2Jhcgo=', 'foóbar\n');
  gives('@base64d', '8J+YgA==', '😀');
  gives('@base64d', 'AB==', '\0');
  gives('@base64 | @base64d', 'foóbar\n😀', 'foóbar\n😀');
  gives('@base64d | @base64', 'Zm9v', 'Zm9v');
});

test('@base64d reads up to the first =, accepts missing padding, ignores trailing bits', () => {
  gives('@base64d', 'Zm9vYg', 'foob');
  gives('@base64d', 'Zm9vYg=', 'foob');
  gives('@base64d', 'Zm9vYg==', 'foob');
  gives('@base64d', 'Zm9vYg====', 'foob');
  gives('@base64d', 'Zm9v=Zm9v', 'foo');
  gives('@base64d', 'Zm9vYg= extra', 'foob');
  gives('@base64d', 'Zm9vYg=!', 'foob');
  gives('@base64d', '=', '');
  gives('@base64d', '====', '');
  gives('@base64d', '=Zm9v', '');
  gives('@base64d', 'Zg', 'f');
  gives('@base64d', 'Zg=', 'f');
  gives('@base64d', 'Zg==', 'f');
  gives('@base64d', 'Zh', 'f');
  gives('@base64d', 'Zm9vYQ', 'fooa');
  gives('@base64d', 'YWJjZA', 'abcd');
  gives('@base64d', 'YWJjZA=', 'abcd');
  gives('@base64d', 'YWJjZA==', 'abcd');
  gives('@base64d', 'AAAB', '\0\0\u0001');
  gives('@base64d', 'AAAA', '\0\0\0');
  gives('@base64d', 'AAB=', '\0\0');
  gives('@base64d', 'AAA=', '\0\0');
});

test('@base64d writes U+FFFD for invalid UTF-8, one per sequence jq reads', () => {
  gives('@base64d', '/w==', BAD);
  gives('@base64d', '//79', BAD + BAD + BAD);
  gives('@base64d', '+/+/+/', BAD + BAD + BAD + BAD);
  gives('@base64d', 'wIA=', BAD + BAD);
  gives('@base64d', '4ICA', BAD);
  gives('@base64d', '7aCA', BAD);
  gives('@base64d', '9JCAgA==', BAD);
  gives('@base64d', 'wyg=', BAD + '(');
  gives('@base64d', 'ww==', BAD);
  gives('@base64d', '4IA=', BAD);
  gives('@base64d', '4IAo', BAD + '(');
  gives('@base64d', '8J+Y', BAD);
  gives('@base64d', '8A==', BAD);
  gives('@base64d', 'gA==', BAD);
  gives('@base64d', '4EB=', BAD);
  gives('@base64d', '4IBB', BAD + 'A');
  gives('@base64d', 'wkE=', BAD + 'A');
  gives('@base64d', '8J9B', BAD);
  gives('@base64d', '8J+YgA==', '😀');
  gives('@base64d', 'zqDq', 'Π' + BAD);
  gives('@base64d', 'ZZ=', 'e');
  gives('@base64d', 'ZZZ=', 'e' + BAD);
  gives('@base64d', 'ZZZZ=', 'e' + BAD + 'Y');
});

test('@base64d repairs at creation: the result holds U+FFFD, not the raw bytes', () => {
  gives('"//79" | @base64d | length', null, 3);
  gives('"wIA=" | @base64d | length', null, 2);
  gives('"4ICA" | @base64d | length', null, 1);
  gives('"/w==" | @base64d | @base64', null, '77+9');
  gives('"//79" | @base64d | @base64', null, '77+977+977+9');
  gives('"//79" | @base64d | explode', null, [65533, 65533, 65533]);
  gives('"wIA=" | @base64d | explode', null, [65533, 65533]);
  gives('"8J+YgA==" | @base64d | explode', null, [128512]);
});

test('@base64d on a non-string decodes tostring of it first', () => {
  gives('@base64d', null, BAD + BAD);
});

test('@base64d refuses a character outside the alphabet', () => {
  fails('@base64d', '!', 'string ("!") is not valid base64 data');
  fails('@base64d', 'Zm9v!', 'string ("Zm9v!") is not valid base64 data');
  fails('@base64d', 'Zm9vY!', 'string ("Zm9vY!") is not valid base64 data');
  fails('@base64d', 'Zm9v Zm9v', 'string ("Zm9v Zm9v") is not valid base64 data');
  fails('@base64d', 'Zm9v\n', 'string ("Zm9v\\n") is not valid base64 data');
  fails('@base64d', 'AB CD', 'string ("AB CD") is not valid base64 data');
  fails('@base64d', 'AB\tCD', 'string ("AB\\tCD") is not valid base64 data');
  fails('@base64d', '!=== ', 'string ("!=== ") is not valid base64 data');
  fails('@base64d', [1], 'string ("[1]") is not valid base64 data');
  fails('@base64d', 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUV!', 'string ("abcdefghijklmnopqrstuvwx...") is not valid base64 data');
});

test('@base64d refuses one leftover character', () => {
  fails('@base64d', 'Z', 'string ("Z") trailing base64 byte found');
  fails('@base64d', 'Z=', 'string ("Z=") trailing base64 byte found');
  fails('@base64d', 'Zm9vY', 'string ("Zm9vY") trailing base64 byte found');
  fails('@base64d', 1, 'string ("1") trailing base64 byte found');
  fails('@base64d', 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVW', 'string ("abcdefghijklmnopqrstuvwx...") trailing base64 byte found');
});

test('@base64d errors are caught by try, like jq errors', () => {
  gives('try @base64d catch .', '!', 'string ("!") is not valid base64 data');
  gives('try @base64d catch .', 'Z', 'string ("Z") trailing base64 byte found');
  gives('1, (@base64d? // "bad")', '!', 1, 'bad');
});

test('@base32 and @base32d raise jq-1.8.2\'s unknown-format error', () => {
  fails('@base32', 'foo', 'base32 is not a valid format');
  fails('@base32d', 'foo', 'base32d is not a valid format');
  fails('@base32', 1, 'base32 is not a valid format');
  fails('@base32d', null, 'base32d is not a valid format');
  fails('format("base32")', 'foo', 'base32 is not a valid format');
  fails('format("base32d")', 'foo', 'base32d is not a valid format');
  gives('try @base32 catch .', 'foo', 'base32 is not a valid format');
  gives('try @base32d catch .', 'foo', 'base32d is not a valid format');
  gives('format("base64")', 'foo', 'Zm9v');
  gives('format("base64d")', 'Zm9v', 'foo');
  // A format before a string formats its interpolations alone, so a literal is untouched.
  gives('@base32 "x"', 'foo', 'x');
  gives('@base64 "x"', 'foo', 'x');
});
