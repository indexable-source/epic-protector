// Lets this process open connections to one address only: the model in the policy.
// This stops mistakes and simple leaks. A hard guarantee needs a network rule outside the
// process, which docker-compose.yml adds.
import net from 'node:net';
import dgram from 'node:dgram';

// Node gives each address 250 ms by default. Slow networks need more, or every call fails.
net.setDefaultAutoSelectFamilyAttemptTimeout(3000);

export function lockEgress(target) {
  const real = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    let o = args[0];
    if (Array.isArray(o)) o = o[0];
    if (typeof o !== 'object' || o === null) o = /^\d+$/.test(String(o)) ? { port: o, host: typeof args[1] === 'string' ? args[1] : 'localhost' } : { path: o };
    const host = String(o.host || 'localhost').replace(/^\[|\]$/g, '');
    if (o.path || !target || host !== target.host || Number(o.port) !== target.port) throw new Error('blocked: address not in policy');
    return real.apply(this, args);
  };
  const refuse = () => { throw new Error('blocked: address not in policy'); };
  dgram.Socket.prototype.send = refuse;
  dgram.Socket.prototype.connect = refuse;
}
