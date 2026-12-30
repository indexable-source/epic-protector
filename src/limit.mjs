// Counts model calls for this running copy. The counts are in memory, so a restart clears them.
export function makeLimits(env = {}) {
  const n = (v, d) => { const x = Number(v); return Number.isInteger(x) && x > 0 ? x : d; };
  return { perMinute: n(env.RATE_PER_MINUTE, 10), perDay: n(env.RATE_PER_DAY, 200), maxChars: Math.min(200_000, n(env.MAX_CHARS, 200_000)) };
}
export function makeLimiter({ perMinute, perDay }) {
  let calls = [];
  // Returns 0 and counts the call, or returns the seconds to wait.
  return (now = Date.now()) => {
    calls = calls.filter(t => now - t < 86_400_000);
    const minute = calls.filter(t => now - t < 60_000);
    if (calls.length >= perDay) return Math.ceil((calls[calls.length - perDay] + 86_400_000 - now) / 1000);
    if (minute.length >= perMinute) return Math.ceil((minute[minute.length - perMinute] + 60_000 - now) / 1000);
    calls.push(now); return 0;
  };
}
