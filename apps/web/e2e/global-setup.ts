import { createTestAccount } from './support/keycloak';

/**
 * One throwaway person for the whole run. Values set here reach the tests through the environment.
 * The account is removed again in global-teardown.
 */
export default async function globalSetup(): Promise<void> {
  const account = await createTestAccount();
  process.env.E2E_USER_ID = account.id;
  process.env.E2E_EMAIL = account.email;
  process.env.E2E_PASSWORD = account.password;
}
