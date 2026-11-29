// L70-regex (resolve): the post-parse resolution: \g<name> subroutine calls are inlined (a
// clone of the named group's body, a recursive call is an error), and backrefs are resolved once
// the group count is known. A backref to a group that opens after it, or to one of its ancestors,
// can never match (jq fails it; js would match empty), so it becomes a fail node. A digit run is
// the longest valid backref, else the longest octal prefix, else an error; leftovers are literals.

import { invalidRegex } from './args.js';

/** Clone a subtree for a \g call, re-anchoring its backrefs at the call site. */
function cloneNode(node, ancestors, maxGroup) {
  const copy = { ...node };
  if (node.t === 'backref' || node.t === 'backrefName' || node.t === 'backrefNum') {
    copy.ancestors = ancestors;
    copy.maxGroup = maxGroup;
    return copy;
  }
  if (node.t === 'seq') copy.items = node.items.map((item) => cloneNode(item, ancestors, maxGroup));
  else if (node.t === 'alt') copy.branches = node.branches.map((branch) => cloneNode(branch, ancestors, maxGroup));
  else if (node.t === 'group' || node.t === 'atomic' || node.t === 'look') copy.body = cloneNode(node.body, ancestors, maxGroup);
  else if (node.t === 'rep') copy.atom = cloneNode(node.atom, ancestors, maxGroup);
  return copy;
}

/** Replace every \g<name> by a clone of the named group's body. Nodes are mutated in place so the
 * group table keeps pointing at the same group nodes the emitter numbers. */
function resolveSubcalls(p, node, inlining) {
  if (node.t === 'seq') {
    node.items = node.items.map((item) => resolveSubcalls(p, item, inlining));
    return node;
  }
  if (node.t === 'alt') {
    node.branches = node.branches.map((branch) => resolveSubcalls(p, branch, inlining));
    return node;
  }
  if (node.t === 'group' || node.t === 'atomic' || node.t === 'look') {
    node.body = resolveSubcalls(p, node.body, inlining);
    return node;
  }
  if (node.t === 'rep') {
    node.atom = resolveSubcalls(p, node.atom, inlining);
    return node;
  }
  if (node.t === 'subcall') {
    const target = node.num === null ? p.groups.find((g) => g.name === node.name) : p.groups[node.num - 1];
    if (target === undefined) invalidRegex(`undefined name <${node.num === null ? node.name : node.num}> reference`);
    if (inlining.has(target.id)) invalidRegex(`recursive subroutine call <${node.num === null ? node.name : node.num}>`);
    const next = new Set(inlining);
    next.add(target.id);
    return resolveSubcalls(p, cloneNode(target.node.body, node.ancestors, node.maxGroup), next);
  }
  return node;
}

/** A node followed by literal chars for leftover digits, or the node alone. */
function withLeftover(node, leftover, i) {
  if (leftover === '') return node;
  const items = [node, ...leftover.split('').map((ch) => ({ t: 'lit', ch, i }))];
  return { t: 'seq', items };
}

/** A backref to group `num`, with `leftover` digits as literals; forward or ancestor is a fail. */
function backrefTarget(p, node, num, leftover) {
  const target = p.groups[num - 1];
  if (node.ancestors.includes(target.id) || target.id >= node.maxGroup) return { t: 'fail' };
  const backref = { t: 'backref', num, targets: [target.node], id: node.id };
  return withLeftover(backref, leftover, node.i);
}

/** A backref by number: the longest valid form, else the longest octal prefix, else an error. */
function resolveBackref(p, node) {
  const digits = node.digits;
  const total = p.groups.length;
  if (digits.length === 1) {
    const num = Number.parseInt(digits, 10);
    if (num > total) invalidRegex('invalid backref number/name');
    return backrefTarget(p, node, num, '');
  }
  const two = Number.parseInt(digits.slice(0, 2), 10);
  if (two <= total) return backrefTarget(p, node, two, digits.slice(2));
  let octal = '';
  for (const ch of digits) {
    if (ch >= '0' && ch <= '7') octal += ch;
    else break;
  }
  if (octal.length >= 1) {
    const lit = { t: 'lit', ch: String.fromCodePoint(Number.parseInt(octal, 8)), i: node.i };
    return withLeftover(lit, digits.slice(octal.length), node.i);
  }
  invalidRegex('invalid backref number/name');
  return { t: 'fail' };
}

/** A \k<name>: a backref over its valid groups (duplicates match either); none valid is a fail. */
function resolveBackrefName(p, node) {
  const targets = p.groups.filter((g) => g.name === node.name);
  if (targets.length === 0) invalidRegex(`undefined name <${node.name}> reference`);
  const valid = targets.filter((g) => !node.ancestors.includes(g.id) && g.id < node.maxGroup);
  if (valid.length === 0) return { t: 'fail' };
  return { t: 'backref', num: null, targets: valid.map((g) => g.node), id: node.id };
}

/** A \k<1>: a backref by group number; a number with no group is an error. */
function resolveBackrefNum(p, node) {
  if (node.num < 1 || node.num > p.groups.length) invalidRegex('invalid backref number/name');
  return backrefTarget(p, node, node.num, '');
}

/** Replace every backref by its target (or a fail, or an octal), mutating nodes in place. */
function resolveBackrefs(p, node) {
  if (node.t === 'seq') {
    node.items = node.items.map((item) => resolveBackrefs(p, item));
    return node;
  }
  if (node.t === 'alt') {
    node.branches = node.branches.map((branch) => resolveBackrefs(p, branch));
    return node;
  }
  if (node.t === 'group' || node.t === 'atomic' || node.t === 'look') {
    node.body = resolveBackrefs(p, node.body);
    return node;
  }
  if (node.t === 'rep') {
    node.atom = resolveBackrefs(p, node.atom);
    return node;
  }
  if (node.t === 'backref') return resolveBackref(p, node);
  if (node.t === 'backrefName') return resolveBackrefName(p, node);
  if (node.t === 'backrefNum') return resolveBackrefNum(p, node);
  return node;
}

/** The pattern with its subroutine calls inlined and its backrefs resolved. */
export function resolvePattern(p, root) {
  return resolveBackrefs(p, resolveSubcalls(p, root, new Set()));
}
