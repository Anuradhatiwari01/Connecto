import { expect, type Page } from '@playwright/test';

/** Home, then the dialog: starts an instant consultation and lands on its pre-join screen. */
export async function createInstantConsultation(page: Page, title: string): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start now' }).click();

  // The dialog's name changes once the meeting exists, so it is found by role alone.
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill(title);
  await dialog.getByRole('button', { name: 'Start consultation' }).click();

  await expect(dialog.getByRole('heading', { name: 'Your consultation is ready' })).toBeVisible();
  await dialog.getByRole('link', { name: 'Join now' }).click();
  await expect(page.getByRole('button', { name: 'Join now' })).toBeEnabled();
}

/** Pre-join to inside the call, with the fake camera and microphone. */
export async function joinCall(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Join now' }).click();
  await expect(page).toHaveURL(/\/call\//);
  await expect(page.getByLabel('Call controls')).toBeVisible();
}

export async function openChat(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Chat' }).click();
  await expect(page.getByRole('heading', { name: 'Chat' })).toBeVisible();
  // The composer works once the history has loaded.
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible();
}

/** The host ends the consultation for everyone, which also takes them back to Home. */
export async function endConsultation(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Leave the call' }).click();
  await page.getByRole('button', { name: 'End for everyone' }).click();
  await expect(page).toHaveURL('/');
}
