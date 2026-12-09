function cached(load, ttl = 10_000) {
  const entries = new Map();
  return (key) => {
    if (key !== null && typeof key === 'object') throw new TypeError('Snapshot keys must be scalar');
    const previous = entries.get(key);
    if (previous && Date.now() < previous.expires) return previous.promise;
    const entry = { expires: Infinity };
    entry.promise = Promise.resolve().then(() => load(key)).then((value) => {
      entry.expires = Date.now() + ttl;
      return value;
    }, (error) => {
      entries.delete(key);
      throw error;
    });
    entries.set(key, entry);
    return entry.promise;
  };
}

module.exports = { cached };
