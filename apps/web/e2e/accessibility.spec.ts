import { expect, test } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';
import { createInstantConsultation, endConsultation, joinCall, openChat } from './support/steps';

// One consultation walks through every core screen, so the checks run where a person would be.
test('the core screens have no WCAG A or AA violations', async ({ page }) => {
  const title = `E2E accessibility ${Date.now()}`;

  await test.step('home', async () => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Upcoming consultations' })).toBeVisible();
    await expectNoAccessibilityViolations(page, 'Home');
  });

  await test.step('the new consultation dialog', async () => {
    await page.getByRole('button', { name: 'Start now' }).click();
    await expect(page.getByRole('dialog', { name: 'New consultation' })).toBeVisible();
    await expectNoAccessibilityViolations(page, 'New consultation dialog');
    await page.keyboard.press('Escape');
  });

  await test.step('pre-join', async () => {
    await createInstantConsultation(page, title);
    await expectNoAccessibilityViolations(page, 'Pre-join');
  });

  await test.step('the call, with chat open', async () => {
    await joinCall(page);
    await expectNoAccessibilityViolations(page, 'Call');
    await openChat(page);
    await expectNoAccessibilityViolations(page, 'Call with chat open');
  });

  await test.step('the leave dialog', async () => {
    await page.getByRole('button', { name: 'Leave the call' }).click();
    await expect(page.getByRole('dialog', { name: 'Leave this consultation?' })).toBeVisible();
    await expectNoAccessibilityViolations(page, 'Leave dialog');
    await page.getByRole('button', { name: 'Stay' }).click();
    await endConsultation(page);
  });

  await test.step('history and a meeting in it', async () => {
    await page.goto('/history');
    await expect(page.getByRole('link', { name: title })).toBeVisible();
    await expectNoAccessibilityViolations(page, 'History');

    await page.getByRole('link', { name: title }).click();
    // The list has the same title, so wait for the meeting's own page before checking it.
    await expect(page).toHaveURL(/\/history\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('region', { name: title })).toBeVisible();
    await expectNoAccessibilityViolations(page, 'Meeting detail');
  });
});
