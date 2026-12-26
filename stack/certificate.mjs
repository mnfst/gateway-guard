import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The hostnames compose.yml gives to the fake services. */
function fakeHosts() {
  const compose = readFileSync(join(import.meta.dirname, 'compose.yml'), 'utf8');
  const [, aliases] = compose.match(/aliases:\n((?:\s+- .+\n)+)/);
  return aliases.match(/(?<=- ).+/g);
}

/** Creates a certificate the gateway trusts, so it calls the fake services over real HTTPS. */
export function createCertificate(dir) {
  const names = fakeHosts().map((host) => `DNS:${host}`);
  execFileSync(
    'openssl',
    [
      ...['req', '-x509', '-nodes', '-days', '2', '-subj', '/CN=gateway-guard'],
      ...['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1'],
      ...['-addext', `subjectAltName=${names.join(',')}`],
      ...['-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')],
    ],
    { stdio: 'pipe' },
  );
}
