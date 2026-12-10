import { chmodSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { createRamp } from './app.ts';
import type { AuthConfig } from './auth.ts';
import { BitikaProvider } from './providers/bitika.ts';
import { VukiaProvider } from './providers/vukia.ts';
import { BuyRouter } from './router.ts';
import { RampStore } from './store.ts';
import type { BuyProvider } from './types.ts';

process.umask(0o077);
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error('Missing configuration: ' + name);
  return value;
}
/**
 * systemd's LoadCredential files are root:root 0440 in a root:root 0550 directory; the unit's own user reads
 * them through an ACL. Those are accepted when root owns them and "other" has no access.
 */
const credentials = process.env.CREDENTIALS_DIRECTORY ? resolve(process.env.CREDENTIALS_DIRECTORY) + sep : null;
const rootOnly = (path: string) => { const s = statSync(path); return s.uid === 0 && (s.mode & 0o007) === 0; };
function secretFile(name: string): string {
  const path = resolve(required(name));
  const fromSystemd = credentials !== null && path.startsWith(credentials) && rootOnly(credentials) && rootOnly(path);
  if (!fromSystemd && (statSync(path).mode & 0o077) !== 0) throw new Error('Secret file permissions must exclude group and other: ' + name);
  return readFileSync(path, 'utf8').trim();
}
/** A webhook secret is optional: without one the provider's webhooks are refused and the reconciler polls instead. */
function optionalSecretFile(name: string): string {
  return process.env[name] ? secretFile(name) : '';
}

const publicOrigin = required('RAMP_ORIGIN');
if (new URL(publicOrigin).protocol !== 'https:' || new URL(publicOrigin).origin !== publicOrigin) throw new Error('RAMP_ORIGIN must be an exact HTTPS origin');
const identityPepper = secretFile('RAMP_IDENTITY_PEPPER_FILE');
if (Buffer.byteLength(identityPepper) < 32) throw new Error('Identity pepper must contain at least 32 bytes');
const config: AuthConfig = { publicOrigin, identityPepper };

/** A provider is switched on by giving it a base URL; its key (and webhook secret, if any) then come from 0600 files. */
const providers: BuyProvider[] = [];
if (process.env.RAMP_VUKIA_BASE_URL) {
  providers.push(new VukiaProvider({ baseUrl: process.env.RAMP_VUKIA_BASE_URL, apiKey: secretFile('RAMP_VUKIA_API_KEY_FILE'), webhookSecret: optionalSecretFile('RAMP_VUKIA_WEBHOOK_SECRET_FILE') }));
}
if (process.env.RAMP_BITIKA_BASE_URL) {
  providers.push(new BitikaProvider({ baseUrl: process.env.RAMP_BITIKA_BASE_URL, apiKey: secretFile('RAMP_BITIKA_API_KEY_FILE'), webhookSecret: optionalSecretFile('RAMP_BITIKA_WEBHOOK_SECRET_FILE') }));
}
if (providers.length === 0) throw new Error('Configure at least one buy provider');

const stateFile = required('RAMP_STATE_FILE');
mkdirSync(dirname(stateFile), { recursive: true, mode: 0o700 });
if ((statSync(dirname(stateFile)).mode & 0o077) !== 0) throw new Error('Ramp state directory must be private (0700)');
const store = new RampStore(stateFile);
chmodSync(stateFile, 0o600);

const log = (record: Record<string, string | number | boolean>) => process.stdout.write(JSON.stringify({ time: new Date().toISOString(), ...record }) + '\n');
const { server, reconcile } = createRamp({ config, store, router: new BuyRouter(providers, { onProviderError: (e) => log({ event: 'ramp_provider_error', ...e }) }), log });
let reconciling = false;
const timer = setInterval(() => {
  if (reconciling) return;
  reconciling = true;
  reconcile().catch(() => log({ event: 'ramp_reconcile_failed' })).finally(() => { reconciling = false; });
}, 30_000);

const port = Number(process.env.RAMP_PORT ?? 8791);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid listen port');
server.listen(port, '127.0.0.1', () => log({ event: 'ramp_ready', providers: providers.map((p) => p.id).join(',') }));
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { clearInterval(timer); server.close(() => { store.close(); process.exit(0); }); });
