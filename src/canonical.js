// Deterministic JSON serialisation: object keys are sorted recursively, so that
// the same data always produces the same bytes before hashing or signing.
// Only plain JSON values are accepted. Numbers must be safe integers: amounts are
// carried as decimal strings or BigInt converted to strings, never as floats.

export function canonicalize(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new TypeError('Only safe integers are allowed; use strings for amounts');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
  }
  throw new TypeError(`Unsupported type: ${typeof value}`);
}
