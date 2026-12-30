// Protects the model quota of this running copy. The counts are in memory, so a restart clears them.
const PAUSE = 10 * 60_000, STRIKES = 5;
export function makeLimits(env = {}) {
  const n = (v, d, min = 1) => { const x = Number(v); return v !== undefined && v !== '' && Number.isInteger(x) && x >= min ? x : d; };
  return { perMinute: n(env.RATE_PER_MINUTE, 5), perDay: n(env.RATE_PER_DAY, 50), gapSeconds: n(env.COOLDOWN_SECONDS, 3, 0), maxChars: Math.min(200_000, n(env.MAX_CHARS, 20_000)) };
}
export function makeLimiter({ perMinute, perDay, gapSeconds = 0 }) {
  let calls = [], strikes = [], until = 0;
  const secondsLeft = now => {
    calls = calls.filter(t => now - t < 86_400_000);
    const minute = calls.filter(t => now - t < 60_000);
    return Math.max(0, ...[
      until, calls.length ? calls.at(-1) + gapSeconds * 1000 : 0,
      minute.length >= perMinute ? minute[minute.length - perMinute] + 60_000 : 0,
      calls.length >= perDay ? calls[calls.length - perDay] + 86_400_000 : 0
    ].map(t => Math.ceil((t - now) / 1000)));
  };
  return {
    // Returns 0 and counts the call, or returns the seconds to wait. Five refusals in ten minutes cause a pause.
    take(now = Date.now()) {
      const left = secondsLeft(now);
      if (!left) { calls.push(now); return 0; }
      strikes = [...strikes.filter(t => now - t < PAUSE), now];
      if (strikes.length >= STRIKES) { until = Math.max(until, now + PAUSE); strikes = []; }
      return secondsLeft(now);
    },
    // The provider said "too many requests", so stop asking it for a while.
    backOff(now = Date.now(), ms = 60_000) { until = Math.max(until, now + ms); }
  };
}
