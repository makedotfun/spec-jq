// An environment: what each name means at one point of a program (DESIGN.md "Environments"). Persistent: every
// with*() returns a new Env over its parent and changes nothing, so a closure keeps the Env it was made in. Four
// namespaces: variables (`$name` -> a jq value), variable paths (`$name` -> the path its value was taken at, an
// array of keys or null, bound only where a path-mode source bound it), functions (`name/arity` -> a definition)
// and labels (`$name` of a label -> its unique id). The parser keeps one to resolve names at compile time (the
// values there are only markers); the evaluator keeps one for each point of a run.

const NONE = Symbol('none');

export class Env {
  constructor(parent = null, space = null, key = null, value = undefined) {
    this.parent = parent;
    this.space = space;
    this.key = key;
    this.value = value;
  }

  /** The empty environment: nothing bound. */
  static empty() {
    return new Env();
  }

  /** This environment with `$name` bound to `value`. */
  withVar(name, value) {
    return new Env(this, 'var', name, value);
  }

  /** This environment with the path of `$name` bound to `path`: the path array its value was taken at, or null
   * for a value that is no path of the input. A variable bound from a path-mode source carries that path, so a
   * later `$name` in path mode yields the pair it was taken at; a plain `withVar` after it shadows the path. */
  withVarPath(name, path) {
    return new Env(this, 'varpath', name, path);
  }

  /** This environment with function `name` of `arity` parameters bound to `definition`. */
  withFunc(name, arity, definition) {
    return new Env(this, 'func', `${name}/${arity}`, definition);
  }

  /** This environment with label `name` bound to `id`. */
  withLabel(name, id) {
    return new Env(this, 'label', name, id);
  }

  lookup(space, key) {
    for (let env = this; env !== null; env = env.parent) {
      if (env.space === space && env.key === key) return env.value;
    }
    return NONE;
  }

  /** Whether `$name` is bound. */
  hasVar(name) {
    return this.lookup('var', name) !== NONE;
  }

  /** The value of `$name`; undefined when unbound. */
  getVar(name) {
    const value = this.lookup('var', name);
    return value === NONE ? undefined : value;
  }

  /** The path `$name` was bound at, or undefined when it was bound without one (or not at all): the nearest
   * `varpath` at or below the nearest `var` for the name. A `var` nearer than any `varpath` is a rebind that
   * carries no path, so the variable follows the identity rule instead. */
  getVarPath(name) {
    for (let env = this; env !== null; env = env.parent) {
      if (env.space === 'var' && env.key === name) return undefined;
      if (env.space === 'varpath' && env.key === name) return env.value;
    }
    return undefined;
  }

  /** The innermost definition of `name/arity`; undefined when there is none. */
  getFunc(name, arity) {
    const value = this.lookup('func', `${name}/${arity}`);
    return value === NONE ? undefined : value;
  }

  /** The id of label `name`; undefined when no such label encloses this point. */
  getLabel(name) {
    const value = this.lookup('label', name);
    return value === NONE ? undefined : value;
  }
}
