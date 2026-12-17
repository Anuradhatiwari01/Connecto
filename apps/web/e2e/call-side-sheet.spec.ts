import { expect, test } from '@playwright/test';

import { expectNoAccessibilityViolations } from './support/a11y';
import { createInstantConsultation, endConsultation, joinCall } from './support/steps';

const TOOLS = ['Note pad', 'Share screen', 'Transcriptions', 'Goal tracker', 'Tools'];

test('the side sheet opens over the video, never shifts it, and keeps the controls in reach', async ({
  page,
}) => {
  await createInstantConsultation(page, `E2E side sheet ${Date.now()}`);
  await joinCall(page);
  const grid = page.getByRole('list', { name: 'Participants' });
  const controls = page.getByLabel('Call controls');

  await test.step('the five quick tools sit under the video, and the unbuilt ones say why', async () => {
    const row = page.getByRole('region', { name: 'Quick tools' });
    for (const name of TOOLS) await expect(row.getByRole('button', { name })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Goal tracker Coming soon' })).toBeVisible();
    await expectNoAccessibilityViolations(page, 'Call with the quick tools row');
  });

  await test.step('chat opens beside the video without moving it', async () => {
    const before = await grid.boundingBox();
    await page.getByRole('button', { name: 'Chat' }).click();
    const sheet = page.getByRole('dialog', { name: 'Chat' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('heading', { name: 'Chat' })).toBeVisible();

    expect(await grid.boundingBox()).toEqual(before);
    // The sheet stops above the control bar, so Leave and the rest stay reachable.
    const [sheetBox, controlsBox] = [await sheet.boundingBox(), await controls.boundingBox()];
    expect(sheetBox!.y + sheetBox!.height).toBeLessThanOrEqual(controlsBox!.y);
    await expectNoAccessibilityViolations(page, 'Call with the side sheet open');
  });

  await test.step('Escape closes it and focus goes back to the Chat button', async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Chat' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Chat' })).toBeFocused();
  });

  await test.step('one panel at a time: Participants replaces Chat', async () => {
    await page.getByRole('button', { name: 'Chat' }).click();
    await page.getByRole('button', { name: 'Participants' }).click();
    await expect(page.getByRole('dialog', { name: 'Participants' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Chat' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Close panel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Participants' })).toBeFocused();
  });

  await endConsultation(page);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the sheet is a full screen with a close button, and the tools row scrolls sideways', async ({
    page,
  }) => {
    await createInstantConsultation(page, `E2E phone sheet ${Date.now()}`);
    await joinCall(page);

    await test.step('the tools row scrolls instead of squeezing the tiles', async () => {
      const row = page.getByRole('region', { name: 'Quick tools' }).getByRole('list');
      const scrolls = await row.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(scrolls).toBe(true);
    });

    await test.step('chat fills the screen and closes from its button', async () => {
      await page.getByRole('button', { name: 'Chat' }).click();
      const sheet = page.getByRole('dialog', { name: 'Chat' });
      await expect(sheet).toBeVisible();
      const box = (await sheet.boundingBox())!;
      expect(Math.round(box.width)).toBe(390);
      expect(Math.round(box.height)).toBe(844);
      expect(Math.round(box.y)).toBe(0);
      await expectNoAccessibilityViolations(page, 'Full-screen chat on a phone');

      await page.getByRole('button', { name: 'Close panel' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Chat' })).toBeFocused();
    });

    await endConsultation(page);
  });
});
