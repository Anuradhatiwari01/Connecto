// Local development only. Creates (or resets) a verified user in the local Keycloak realm and
// prints an access token for it, so you can call the API without a browser:
//
//   node --env-file=.env infra/docker/keycloak/dev-token.mjs alice@example.com "Alice Example"
//   curl -H "Authorization: Bearer $(node --env-file=.env infra/docker/keycloak/dev-token.mjs alice@example.com)" http://localhost:4000/me
//
// The password is random on every run and never printed, so no credential is stored anywhere.
// The token goes to stdout and everything else to stderr, which keeps `$(...)` usable.
import { randomBytes } from 'node:crypto';

const BASE = process.env.KEYCLOAK_URL ?? 'http://localhost:8080';
const REALM = 'connecto';
const CLIENT = 'connecto-dev-cli';

const [email, displayName] = process.argv.slice(2);
const { KEYCLOAK_ADMIN: adminUser, KEYCLOAK_ADMIN_PASSWORD: adminPassword } = process.env;

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!email || !email.includes('@')) fail('Usage: dev-token.mjs <email> [display name]');
if (!adminUser || !adminPassword) {
  fail('Set KEYCLOAK_ADMIN and KEYCLOAK_ADMIN_PASSWORD (run with node --env-file=.env).');
}
if (new URL(BASE).hostname !== 'localhost' && new URL(BASE).hostname !== '127.0.0.1') {
  fail('This script is for the local development Keycloak only.');
}

async function call(path, { token, form, json, method } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (json) headers['content-type'] = 'application/json';
  if (form) headers['content-type'] = 'application/x-www-form-urlencoded';
  const response = await fetch(`${BASE}${path}`, {
    method: method ?? (form || json ? 'POST' : 'GET'),
    headers,
    body: form ? new URLSearchParams(form) : json ? JSON.stringify(json) : undefined,
  });
  if (!response.ok) {
    fail(`${path} answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  return response;
}

const { access_token: adminToken } = await (
  await call('/realms/master/protocol/openid-connect/token', {
    form: {
      grant_type: 'password',
      client_id: 'admin-cli',
      username: adminUser,
      password: adminPassword,
    },
  })
).json();

const [firstName, ...rest] = (displayName ?? email.split('@')[0]).split(' ');
const lastName = rest.join(' ') || '-';
const normalizedEmail = email.toLowerCase();

const found = await (
  await call(
    `/admin/realms/${REALM}/users?email=${encodeURIComponent(normalizedEmail)}&exact=true`,
    {
      token: adminToken,
    },
  )
).json();

let userId = found[0]?.id;
if (!userId) {
  const created = await call(`/admin/realms/${REALM}/users`, {
    token: adminToken,
    json: {
      username: normalizedEmail,
      email: normalizedEmail,
      firstName,
      lastName,
      enabled: true,
      emailVerified: true,
    },
  });
  userId = created.headers.get('location')?.split('/').pop();
  console.error(`Created ${normalizedEmail}`);
}

const password = randomBytes(24).toString('base64url');
await call(`/admin/realms/${REALM}/users/${userId}/reset-password`, {
  token: adminToken,
  method: 'PUT',
  json: { type: 'password', value: password, temporary: false },
});

const { access_token: accessToken } = await (
  await call(`/realms/${REALM}/protocol/openid-connect/token`, {
    form: {
      grant_type: 'password',
      client_id: CLIENT,
      username: normalizedEmail,
      password,
      scope: 'openid profile email',
    },
  })
).json();

process.stdout.write(`${accessToken}\n`);
