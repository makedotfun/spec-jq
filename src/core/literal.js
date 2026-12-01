// Number literals (DESIGN.md "Wave 4: conformance"). jq-1.8.2 keeps every number literal of the program and every
// number of the input as the decimal it was written as, and writes it back by that text. Waves 1 to 3 never see one:
// until leaf L81 calls enableLiterals() nothing here makes or meets a LiteralNumber, and core answers exactly as if
// this file were not there. Once literals are on:
//
//   LiteralNumber     a frozen {value, text}: `value` the double arithmetic sees, `text` the text jq writes
//   importNumber(x)   the value of an input number (core/value.js fromJS), by the importer L81 enabled
//   noteContainer(c)  marks an array or object one of whose members is a literal or a marked container, so the
//                     invariant holds: every container holding a literal, at any depth, is marked
//   plain(v)          a literal's double; for a marked container a copy with every literal replaced (made once per
//                     container); anything else, itself
//   carryInput(kind)  names an AST kind whose evaluator is handed its input as it is (core/eval.js hands every other
//                     kind plain input)
//
// This file imports nothing, so every core module may import it.

/** A number literal: `value` its double, `text` its text (decNumber's to-scientific-string of its decimal). */
export class LiteralNumber {
  constructor(value, text) {
    this.value = value;
    this.text = text;
    Object.freeze(this);
  }
}

let importer = null;
const marked = new WeakSet();
const copies = new WeakMap();
const origins = new WeakMap();
const inputCarriers = new Set();

/** Whether literals are on (L81 has landed and loaded). */
export function carrying() {
  return importer !== null;
}

/** Turns literals on: `importNumber(x)` is the value of the input number `x` from then on. Called once, by L81. */
export function enableLiterals(importNumber) {
  if (typeof importNumber !== 'function') throw new TypeError('spec-jq: enableLiterals needs an importer');
  if (importer !== null) throw new Error('spec-jq: literals are already on');
  importer = importNumber;
}

/** The value of the input number `x`: `x` itself until literals are on. */
export function importNumber(x) {
  return importer === null ? x : importer(x);
}

/** Whether `value` is a LiteralNumber. */
export function isLiteral(value) {
  return value instanceof LiteralNumber;
}

/** The double of a number value, literal or not. */
export function numberValue(value) {
  return value instanceof LiteralNumber ? value.value : value;
}

function holdsLiteral(v) {
  return v instanceof LiteralNumber || (v !== null && typeof v === 'object' && marked.has(v));
}

/** Marks `container` if a member is a literal or a marked container; returns it. A no-op until literals are on. */
export function noteContainer(container) {
  if (importer === null || container === null || typeof container !== 'object') return container;
  if (container instanceof LiteralNumber) return container;
  const members = Array.isArray(container) ? container : Object.values(container);
  if (members.some(holdsLiteral)) marked.add(container);
  return container;
}

/** Whether `container` is marked as holding a literal. */
export function holdsLiterals(container) {
  return container !== null && typeof container === 'object' && marked.has(container);
}

function plainMember(member) {
  if (member === null || typeof member !== 'object') return member;
  if (member instanceof LiteralNumber) return member.value;
  if (!marked.has(member)) return member;
  return copies.get(member);
}

function plainCopy(container) {
  if (Array.isArray(container)) return container.map(plainMember);
  const out = Object.create(null);
  for (const key of Object.keys(container)) out[key] = plainMember(container[key]);
  return out;
}

/** `value` with each literal replaced by its double: a literal's double, a marked container's copy, else itself. */
export function plain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof LiteralNumber) return value.value;
  if (!marked.has(value)) return value;
  let copy = copies.get(value);
  if (copy !== undefined) return copy;
  // Every marked container reachable from `value`, parents before children; a parse may nest 10000 deep, far past
  // what a recursive walk's stack holds, so the copies are built deepest-first with an explicit order.
  const order = [value];
  const seen = new Set([value]);
  for (let i = 0; i < order.length; i += 1) {
    const current = order[i];
    for (const member of Array.isArray(current) ? current : Object.values(current)) {
      const unbuilt = member !== null && typeof member === 'object' && !(member instanceof LiteralNumber);
      if (unbuilt && marked.has(member) && copies.get(member) === undefined && !seen.has(member)) {
        seen.add(member);
        order.push(member);
      }
    }
  }
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const current = order[i];
    if (copies.get(current) !== undefined) continue;
    copy = plainCopy(current);
    copies.set(current, copy);
    origins.set(copy, current);
  }
  return copies.get(value);
}

/** What `value` is the same as, for path mode's identity: a literal's double, a plain copy's original, else itself. */
export function identityOf(value) {
  if (value instanceof LiteralNumber) return value.value;
  if (value === null || typeof value !== 'object') return value;
  return origins.get(value) ?? value;
}

/** Names `kind` an input carrier: core/eval.js hands its evaluator the input as it is. */
export function carryInput(kind) {
  inputCarriers.add(kind);
}

/** Whether `kind` is an input carrier. */
export function carriesInput(kind) {
  return inputCarriers.has(kind);
}
