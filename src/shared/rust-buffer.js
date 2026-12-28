import { checkinRules } from '../../output/rust/checkin-rules.js';

export function withRustU32(values, execute) {
  const rules = checkinRules();
  const pointer = rules.rules_alloc_u32(values.length);
  try {
    new Uint32Array(rules.memory.buffer, pointer, values.length).set(values);
    return execute(rules, pointer, values.length);
  } finally {
    rules.rules_free_u32(pointer, values.length);
  }
}

export function withRustF64(values, execute) {
  const rules = checkinRules();
  const pointer = rules.rules_alloc_f64(values.length);
  try {
    new Float64Array(rules.memory.buffer, pointer, values.length).set(values);
    return execute(rules, pointer, values.length);
  } finally {
    rules.rules_free_f64(pointer, values.length);
  }
}
