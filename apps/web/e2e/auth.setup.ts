import { expect, test as setup } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import { AUTH_FILE } from '../playwright.config';

/**
 * Signs in through the real Keycloak page and creates the person's organization, then keeps the
 * session for the specs. It is a test of its own too: it is the sign-in flow.
 */
setup('sign in and create an organization', async ({ page }) => {
  const { E2E_EMAIL: email, E2E_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('Global setup did not create the test account.');

  await page.goto('/');
  // Not signed in: the app sends the browser to Keycloak.
  await expect(page).toHaveURL(/\/protocol\/openid-connect\/auth/);
  await expect(page.getByRole('heading', { name: 'Sign in to your account' })).toBeVisible();

  await page.locator('#username').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();

  // A new person has no organization yet.
  await expect(page.getByRole('heading', { name: 'Welcome to Connecto' })).toBeVisible();
  await page.getByLabel('Organization name').fill('End to end clinic');
  await page.getByRole('button', { name: 'Create organization' }).click();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Upcoming consultations' })).toBeVisible();

  mkdirSync(dirname(AUTH_FILE), { recursive: true });
  await page.context().storageState({ path: AUTH_FILE });
});
