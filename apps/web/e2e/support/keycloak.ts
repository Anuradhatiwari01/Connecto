import { randomBytes } from 'node:crypto';

export interface TestAccount {
  id: string;
  email: string;
  name: string;
  password: string;
}

function realm(): { origin: string; name: string } {
  const issuer = process.env.AUTH_ISSUER;
  if (!issuer) throw new Error('Set AUTH_ISSUER and the Keycloak admin values (see .env.example).');
  const url = new URL(issuer);
  // These tests create and delete users, so they must never point at a real identity provider.
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('The end-to-end tests run only against a local Keycloak.');
  }
  return { origin: url.origin, name: url.pathname.split('/').filter(Boolean).at(-1) ?? '' };
}

async function adminToken(origin: string): Promise<string> {
  const { KEYCLOAK_ADMIN: username, KEYCLOAK_ADMIN_PASSWORD: password } = process.env;
  if (!username || !password) throw new Error('Set KEYCLOAK_ADMIN and KEYCLOAK_ADMIN_PASSWORD.');
  const response = await fetch(`${origin}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username,
      password,
    }),
  });
  if (!response.ok) throw new Error(`Keycloak admin sign-in failed (${response.status}).`);
  return ((await response.json()) as { access_token: string }).access_token;
}

/** A verified user with a random password, so no credential is stored anywhere. */
export async function createTestAccount(): Promise<TestAccount> {
  const { origin, name: realmName } = realm();
  const token = await adminToken(origin);
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  const email = `e2e-${randomBytes(6).toString('hex')}@example.com`;
  const created = await fetch(`${origin}/admin/realms/${realmName}/users`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      username: email,
      email,
      firstName: 'Erin',
      lastName: 'Endtoend',
      enabled: true,
      emailVerified: true,
    }),
  });
  if (!created.ok) throw new Error(`Could not create the test user (${created.status}).`);
  const id = created.headers.get('location')?.split('/').pop();
  if (!id) throw new Error('Keycloak did not return the new user.');

  const password = randomBytes(18).toString('base64url');
  const reset = await fetch(`${origin}/admin/realms/${realmName}/users/${id}/reset-password`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ type: 'password', value: password, temporary: false }),
  });
  if (!reset.ok) throw new Error(`Could not set the test user's password (${reset.status}).`);

  return { id, email, name: 'Erin Endtoend', password };
}

export async function deleteTestAccount(id: string): Promise<void> {
  const { origin, name: realmName } = realm();
  const token = await adminToken(origin);
  await fetch(`${origin}/admin/realms/${realmName}/users/${id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token}` },
  });
}
