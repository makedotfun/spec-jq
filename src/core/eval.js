// The evaluator's calling convention (DESIGN.md "Evaluation"), the one place it lives:
//
//   evaluate(node, input, env)       the outputs of `node` on `input`: an iterable of jq values, produced lazily, in
//                                    jq's order; a runtime error is a thrown JqError after the outputs before it
//   evaluatePaths(node, pv, env)     path mode: `pv` is {path, value} (path an array of keys, or null for a value that
//                                    is no path of the input); the outputs are such pairs. A node kind with no
//                                    registered path evaluator follows jq's identity rule: each output keeps the
//                                    input's path when it is identical to the input's value, else it is no path
//   argCombos(args, input, env)      the argument tuples of a builtin that takes values (jq's C-coded builtins): every
//                                    combination of the arguments' outputs, the FIRST argument varying fastest
//
// and the one node kind every operator shares, Binary ({op, left, right}): the right side's outputs outermost, the
// left side's innermost, so [(1,2) + (10,20)] is [11,12,21,22], each pair handed to the operator's function.
//
// The guard of wave 4 (DESIGN.md "Wave 4: conformance"), inert until leaf L81 turns literals on (core/literal.js):
// from then, evaluate hands a node's evaluator plain input unless its kind is an input carrier, and yields plain
// outputs, except for a Carry node ({kind: 'Carry', body}, made by carried(node)), whose outputs come back as they are;
// evaluatePaths sees and yields plain values only. So a literal reaches the code of waves 1 to 3 only where a wave-4
// leaf named an input carrier or wrapped a child in Carry, and jq()'s outputs are always plain.

import { defineNode, definePaths, nodeOf, operatorOf, pathsOf } from './registry.js';
import { carriesInput, carrying, plain } from './literal.js';
import { identical } from './value.js';

function evaluatorOf(kind) {
  const run = nodeOf(kind);
  if (run === undefined) throw new Error(`spec-jq: no evaluator for ${kind}`);
  return run;
}

// The registry is frozen once the modules have loaded (every define/refine runs at load time,
// before the first evaluation), so the evaluator and the carrier flag of a kind can be resolved
// once and reused on every later evaluation instead of two registry lookups per call. The cache
// is keyed by kind (a few dozen entries), not by node: a compile-heavy run evaluates most node
// objects only once, so a per-node cache would pay its bookkeeping without ever being reused.
const kindInfoCache = new Map();

function nodeInfo(node) {
  let info = kindInfoCache.get(node.kind);
  if (info === undefined) {
    info = { run: evaluatorOf(node.kind), carries: carriesInput(node.kind) };
    kindInfoCache.set(node.kind, info);
  }
  return info;
}

// The outputs of `node` as its evaluator yields them, its input plain unless its kind is an input carrier.
function evaluateCarried(node, input, env) {
  if (node.kind === 'Carry') return evaluateCarried(node.body, input, env);
  const info = nodeInfo(node);
  return info.run(node, info.carries ? input : plain(input), env);
}

function* plainOutputs(outputs) {
  for (const value of outputs) yield plain(value);
}

/** The outputs of `node` on `input` in `env`. */
export function evaluate(node, input, env) {
  if (!carrying()) return evaluatorOf(node.kind)(node, input, env);
  if (node.kind === 'Carry') return evaluateCarried(node.body, input, env);
  return plainOutputs(evaluateCarried(node, input, env));
}

const carriedNodes = new WeakMap();

/** The Carry node of `node` (the same one each time): evaluate yields its outputs as they are, literals included. */
export function carried(node) {
  let out = carriedNodes.get(node);
  if (out === undefined) {
    out = { kind: 'Carry', body: node };
    carriedNodes.set(node, out);
  }
  return out;
}

function plainPair(pv) {
  const value = plain(pv.value);
  return value === pv.value ? pv : { path: pv.path, value };
}

function* identityRule(node, pv, env) {
  for (const value of evaluate(node, pv.value, env)) {
    yield { path: identical(value, pv.value) ? pv.path : null, value };
  }
}

/** The outputs of `node` in path mode on `pv`, {path, value}. */
export function* evaluatePaths(node, pv, env) {
  const run = pathsOf(node.kind);
  if (!carrying()) {
    yield* run === undefined ? identityRule(node, pv, env) : run(node, pv, env);
    return;
  }
  const outputs = run === undefined ? identityRule(node, plainPair(pv), env) : run(node, plainPair(pv), env);
  for (const out of outputs) yield plainPair(out);
}

/** Every tuple of the outputs of the nodes `args` on `input`, the first argument varying fastest. */
export function* argCombos(args, input, env) {
  if (args.length === 0) {
    yield [];
    return;
  }
  const last = args.length - 1;
  for (const value of evaluate(args[last], input, env)) {
    for (const head of argCombos(args.slice(0, last), input, env)) yield [...head, value];
  }
}

function* evaluateBinary(node, input, env) {
  const op = operatorOf(node.op);
  if (op === undefined) throw new Error(`spec-jq: no operator ${node.op}`);
  for (const right of evaluate(node.right, input, env)) {
    for (const left of evaluate(node.left, input, env)) yield op(left, right);
  }
}

defineNode('Binary', evaluateBinary);
defineNode('Carry', (node, input, env) => evaluateCarried(node.body, input, env));
definePaths('Carry', (node, pv, env) => evaluatePaths(node.body, pv, env));
