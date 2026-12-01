const timeoutMs = 2500;

function circuitBreaker(clock = Date.now, threshold = 3, cooldownMs = 3000) {
  let failures = 0, openedUntil = 0, generation = 0, probing = false;
  return (method) => {
    if (openedUntil && (clock() < openedUntil || probing || !['GET', 'HEAD'].includes(method))) return null;
    if (openedUntil) probing = true;
    const attempt = generation;
    let finished = false;
    return (ok) => {
      if (finished || attempt !== generation) return;
      finished = true;
      if (!probing) {
        failures = ok ? 0 : failures + 1;
        if (failures < threshold) return;
      }
      openedUntil = ok ? 0 : clock() + cooldownMs;
      failures = 0;
      probing = false;
      generation++;
    };
  };
}

module.exports = { circuitBreaker, timeoutMs };
