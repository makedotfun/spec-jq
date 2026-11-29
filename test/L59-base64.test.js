import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jq } from '../src/index.js';

const run = (filter, input) => [...jq(filter, input)];

test('base64 encodes UTF-8, padding and jq text for non-strings', () => {
  assert.deepEqual(run('@base64', ''), ['']);
  assert.deepEqual(run('@base64', 'a'), ['YQ==']);
  assert.deepEqual(run('@base64', 'ab'), ['YWI=']);
  assert.deepEqual(run('@base64', '猫🦊\0'), ['54yr8J+migA=']);
  assert.deepEqual(run('@base64', { a: true }), ['eyJhIjp0cnVlfQ==']);
});

test('base64d accepts unpadded tails and stops at padding', () => {
  assert.deepEqual(run('@base64d', 'YQ'), ['a']);
  assert.deepEqual(run('@base64d', 'YWI'), ['ab']);
  assert.deepEqual(run('@base64d', 'YQ=ignored!'), ['a']);
  assert.deepEqual(run('@base64d', '54yr8J+migA='), ['猫🦊\0']);
  assert.deepEqual(run('@base64d', '77u/'), ['\ufeff']);
  assert.deepEqual(run('@base64d', '7aCA'), ['�']);
  assert.deepEqual(run('@base64d', '4oJB'), ['�A']);
  assert.deepEqual(run('@base64d', '4kE='), ['�']);
});

test('reports bad symbols, single-symbol tails and unknown base32 formats', () => {
  assert.deepEqual(run('try @base64d catch .', 'Y Q='), ['string ("Y Q=") is not valid base64 data']);
  assert.deepEqual(run('try @base64d catch .', 'Y===='), ['string ("Y====") trailing base64 byte found']);
  assert.deepEqual(run('try @base32 catch .', 'a'), ['base32 is not a valid format']);
  assert.deepEqual(run('try @base32d catch .', 'MY======'), ['base32d is not a valid format']);
});
