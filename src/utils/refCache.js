/** In-memory cache: normalized ref text hash → last successful conversion */

const store = new Map();

export function getRefCache(key) {
  return store.get(key) ?? null;
}

export function setRefCache(key, value) {
  store.set(key, value);
}

export function clearRefCache() {
  store.clear();
}
