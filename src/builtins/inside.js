// L45-inside (claim group G04-contains): the builtin inside(b). Its row is in DESIGN.md "Leaves". jq defines
// inside in src/builtin.jq, not in C: `def inside(xs): . as $x | xs | contains($x)` — it is L44's contains
// with the two sides turned round, so the pair inside is refused, and named, exactly as contains refuses it:
// the argument stands first in the message, as the container.

import { defineBuiltin } from '../core/registry.js';
import { containsValue } from './contains.js';

defineBuiltin({ name: 'inside', arity: 1, fn: (input, container) => containsValue(container, input) });
