// L79-introspection: the builtins builtins (the registry's own list), have_decnum and have_literal_numbers. Its row
// is in DESIGN.md "Leaves".

import { builtinKeys, defineBuiltin } from '../core/registry.js';

// jq's builtins answers the names of its function table in the table's own order; this engine's table is the
// registry, and builtinKeys() is its 'name/arity' list in registration order.
defineBuiltin({ name: 'builtins', arity: 0, fn: () => builtinKeys() });

// In jq-1.8.2's src/builtin.c the two names are one C function, f_have_decnum: both answer whether the build has
// the decnum backend, the literal-number-preserving one, and the standard build has it (configure's option is
// --disable-decnum). So both answer true.
defineBuiltin({ name: 'have_decnum', arity: 0, fn: () => true });
defineBuiltin({ name: 'have_literal_numbers', arity: 0, fn: () => true });
