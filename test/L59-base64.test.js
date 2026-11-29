// L59-base64: the formats @base64, @base64d, @base32 and @base32d. Every expected value is what jq-1.8.2 answers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];
const gives = (filter, input, ...outputs) => assert.deepEqual(run(filter, input), outputs);
const fails = (filter, input, value) => assert.throws(() => run(filter, input), (e) => e.name === 'JqError' && e.value === value);

test('@base64 encodes the UTF-8 bytes, padded', () => {
  gives('@base64', 'foóbar\n', 'Zm/Ds2Jhcgo=');
  gives('.[]|@base64', ['', 'f', 'fo', 'foo', 'fooo'], '', 'Zg==', 'Zm8=', 'Zm9v', 'Zm9vbw==');
  gives('@base64', 'é', 'w6k=');
  gives('@base64', '😀', '8J+YgA==');
  gives('@base64', 'a+b/c', 'YStiL2M=');
  gives('@base64', 'hello world', 'aGVsbG8gd29ybGQ=');
  gives('@base64', '\0', 'AA==');
  gives('@base64', 'x'.repeat(100), 'eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eA==');
});

test('@base64 tostring\'s a non-string input first', () => {
  gives('.[]|@base64', [null, true, 1, [1, 2], { a: 1 }], 'bnVsbA==', 'dHJ1ZQ==', 'MQ==', 'WzEsMl0=', 'eyJhIjoxfQ==');
  gives('format("base64")', 'foóbar\n', 'Zm/Ds2Jhcgo=');
});

test('@base64d decodes, with or without padding, up to the first =', () => {
  gives('@base64d', 'Zm/Ds2Jhcgo=', 'foóbar\n');
  gives('.[]|@base64d', ['Zg==', 'Zg', 'Zm8=', 'Zm8', 'Zm9v', 'Zm9vYg==', 'Zm9vYg'], 'f', 'f', 'fo', 'fo', 'foo', 'foob', 'foob');
  gives('@base64d', 'Zm9v=Yg==', 'foo');
  gives('@base64d', 'Zm9v=garbage', 'foo');
  gives('.[]|@base64d', ['', '=', '====', 'AB=C'], '', '', '', '\0');
  gives('@base64d', 'AAE=', '\0\u0001');
  gives('format("base64d")', 'Zm9v', 'foo');
  gives('@base64|@base64d', 'foóbar\n', 'foóbar\n');
  gives('@base64d|@base64', 'Zm9v', 'Zm9v');
});

test('@base64d tostring\'s a non-string input first', () => {
  gives('@base64d', 123, '�m');
  gives('@base64d', null, '��');
  gives('@base64d', true, '���');
});

test('@base64d raises jq\'s errors for a leftover byte and for a bad character', () => {
  fails('@base64d', 'Z', 'string ("Z") trailing base64 byte found');
  fails('@base64d', 'Z=!', 'string ("Z=!") trailing base64 byte found');
  fails('@base64d', '!', 'string ("!") is not valid base64 data');
  fails('@base64d', 'Z!', 'string ("Z!") is not valid base64 data');
  fails('@base64d', 'Zm9v!', 'string ("Zm9v!") is not valid base64 data');
  fails('@base64d', 'Zm9v ', 'string ("Zm9v ") is not valid base64 data');
  fails('@base64d', '__--', 'string ("__--") is not valid base64 data');
  fails('@base64d', 'Zm9vZm9vZm9vZm9vZm9vZm9vZm9vZm9vZm9vZ!', 'string ("Zm9vZm9vZm9vZm9vZm9vZm9v...") is not valid base64 data');
  fails('@base64d', 'Zm9vZm9vZm9vZm9vZm9vZm9vZm9vZm9vZm9vZ', 'string ("Zm9vZm9vZm9vZm9vZm9vZm9v...") trailing base64 byte found');
  gives('try @base64d catch .', 'Z!', 'string ("Z!") is not valid base64 data');
  gives('1, @base64d?', 'Zg==', 1, 'f');
});

test('@base64d writes U+FFFD for invalid UTF-8, one per sequence', () => {
  gives('.[]|@base64d', ['wyg=', '4ICA', '7aCA', '9JCAgA==', '8CiMKA==', 'wICA', 'gMMo', '//79'], '�(', '�', '�', '�', '�(�(', '���', '��(', '���');
  gives('@base64d', 'gA==', '�');
  gives('@base64d', 'gAB', '�\0');
  gives('@base64d', 'Yf9i', 'a�b');
  gives('@base64d', '8CiMKA==', '�(�(');
  gives('@base64d|@base64', '//79', '77+977+977+9');
  // A valid multi-byte sequence survives, and a cut one is one replacement over all bytes left.
  gives('@base64d', '4KCA', 'ࠀ');
  gives('@base64d', '8JCAgA==', '𐀀');
  gives('@base64d', '8J+S', '�');
});

test('@base32 and @base32d raise jq\'s unknown-format error', () => {
  fails('@base32', 'abc', 'base32 is not a valid format');
  fails('@base32d', 'abc', 'base32d is not a valid format');
  fails('format("base32")', 'abc', 'base32 is not a valid format');
  fails('format("base32d")', 'abc', 'base32d is not a valid format');
  gives('try @base32 catch .', 'abc', 'base32 is not a valid format');
  gives('try @base32d catch .', 'abc', 'base32d is not a valid format');
  gives('1, @base32?', 'abc', 1);
  fails('@base32 "a\\(1)"', 'x', 'base32 is not a valid format');
});
