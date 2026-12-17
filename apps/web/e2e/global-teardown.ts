import { deleteTestAccount } from './support/keycloak';

export default async function globalTeardown(): Promise<void> {
  const id = process.env.E2E_USER_ID;
  if (id) await deleteTestAccount(id);
}
