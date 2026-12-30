// Starts the relay and the private node as two separate processes.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makePolicy, ConfigError } from './policy.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
// Your own .env wins. Without one, the shared demo settings are used.
const file = ['.env', 'demo.env'].find(f => existsSync(root + f));
if (file) process.loadEnvFile(root + file);
const pick = names => Object.fromEntries(['SystemRoot', 'PATH', 'Path', ...names].filter(n => process.env[n]).map(n => [n, process.env[n]]));

let policy;
try { policy = (await makePolicy(process.env)).shown; }
catch (e) { console.error(e instanceof ConfigError ? e.message : e); process.exit(1); }

// The node may read the code folders and nothing else. It cannot write files or start programs.
const lock = ['--permission', `--allow-fs-read=${root}src`, `--allow-fs-read=${root}web`];
if (process.allowedNodeEnvironmentFlags.has('--allow-net')) lock.push('--allow-net');
const kids = [
  spawn(process.execPath, [...lock, root + 'src/node.mjs'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], env: pick(['LLM_URL', 'LLM_MODEL', 'LLM_API_KEY', 'LLM_INSIDE_HOSTS', 'ALLOW_REMOTE', 'NODE_PORT', 'RATE_PER_MINUTE', 'RATE_PER_DAY', 'COOLDOWN_SECONDS', 'MAX_CHARS']) }),
  // The relay never receives the model key or address.
  spawn(process.execPath, [root + 'src/relay.mjs'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], env: pick(['RELAY_PORT', 'NODE_PORT']) })
];
let ending = false;
const end = code => { if (ending) return; ending = true; kids.forEach(k => k.kill()); process.exitCode = code; };
kids.forEach(k => k.on('exit', c => end(c ?? 0)));
process.on('SIGINT', () => end(0)); process.on('SIGTERM', () => end(0));

console.log(`Epic Protector: http://127.0.0.1:${process.env.RELAY_PORT || 8787}`);
console.log(policy.mode === 'stand-in' ? 'Model: built-in stand-in. No language model is connected.'
  : policy.mode === 'local' ? `Model: ${policy.model} at ${policy.host}. This tool sends your data nowhere else.`
  : `CAUTION: ${policy.model} at ${policy.host} is an outside service. Its provider can read what you send.`);
