import { readFile } from 'node:fs/promises';
import { type Browser, expect, type Page, test } from '@playwright/test';

// ─── Helper ──────────────────────────────────────────────────────────────────

const VIEWS = { 1: 'Once', 5: '5 times', 10: '10 times', 0: 'No limit' };
const LIFETIMES = {
  '5m': '5 minutes',
  '1h': '1 hour',
  '24h': '24 hours',
  '7d': '7 days',
  '30d': '30 days',
};

interface SecretOptions {
  text: string;
  password?: string;
  maxViews?: keyof typeof VIEWS;
  expiresIn?: keyof typeof LIFETIMES;
}

const submitButton = (page: Page) =>
  page.getByRole('button', { name: 'Encrypt and get link' });
const openButton = (page: Page) =>
  page.getByRole('button', { name: /Open it/ });
const choice = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true });

async function fillSecret(page: Page, text: string) {
  await page.goto('/');
  // Text filled before React hydrates is ignored, so retry until it registers.
  await expect(async () => {
    await page.locator('#text').fill('');
    await page.locator('#text').fill(text);
    await expect(submitButton(page)).toBeEnabled({ timeout: 1000 });
  }).toPass();
}

/** Creates a secret through the form and returns its link. */
async function createSecretAndGetUrl(
  page: Page,
  opts: SecretOptions,
): Promise<string> {
  await fillSecret(page, opts.text);
  if (opts.expiresIn) await choice(page, LIFETIMES[opts.expiresIn]).click();
  if (opts.maxViews !== undefined)
    await choice(page, VIEWS[opts.maxViews]).click();
  if (opts.password)
    await page.getByLabel('Password', { exact: true }).fill(opts.password);

  await submitButton(page).click();
  await expect(heading(page, 'Your link is ready')).toBeVisible();

  const shareUrl = await page.getByTestId('share-url').textContent();
  return shareUrl?.trim() ?? '';
}

async function openSecret(page: Page, shareUrl: string) {
  await page.goto(shareUrl);
  await openButton(page).click();
}

/** Visits in a fresh context, as a different person would. */
async function expectGone(browser: Browser, shareUrl: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(shareUrl);
  await expect(heading(page, 'This secret is gone')).toBeVisible();
  await context.close();
}

// ─── Form: create page ────────────────────────────────────────────────────────

test.describe('Create secret form', () => {
  test('starts with opens once, 24 hours and no password', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('#text')).toBeVisible();
    await expect(choice(page, 'Once')).toHaveAttribute('aria-pressed', 'true');
    await expect(choice(page, '24 hours')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    await expect(submitButton(page)).toBeDisabled();
  });

  test('choosing an option deselects the others', async ({ page }) => {
    await page.goto('/');
    await expect(async () => {
      await choice(page, '5 times').click();
      await expect(choice(page, '5 times')).toHaveAttribute(
        'aria-pressed',
        'true',
        { timeout: 1000 },
      );
    }).toPass();
    await expect(choice(page, 'Once')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('--max-views 5')).toBeVisible();
  });

  test('Ctrl+Enter submits', async ({ page }) => {
    await fillSecret(page, 'keyboard');
    await page.locator('#text').press('Control+Enter');
    await expect(heading(page, 'Your link is ready')).toBeVisible();
  });
});

// ─── Happy path: plain secret ─────────────────────────────────────────────────

test.describe('Plain secret lifecycle', () => {
  test('create → open → read', async ({ page }) => {
    const text = `my-plain-secret-${Date.now()}\n  second line`;
    const shareUrl = await createSecretAndGetUrl(page, { text, maxViews: 0 });
    expect(shareUrl).toMatch(/\/s\/[\w-]+#/);

    await openSecret(page, shareUrl);
    await expect(page.getByText('The link still works.')).toBeVisible();
    await expect(page.getByTestId('secret-text')).toBeVisible();
    expect(await page.getByTestId('secret-text').textContent()).toBe(text);
  });

  test('copy puts the plaintext on the clipboard', async ({ page }) => {
    const text = `copy-test-${Date.now()}`;
    await openSecret(page, await createSecretAndGetUrl(page, { text }));
    await expect(page.getByTestId('secret-text')).toBeVisible();

    // Intercept clipboard.writeText to capture the value without needing clipboard permissions.
    // Works in all browsers (Chromium, Firefox, WebKit).
    await page.evaluate(() => {
      (window as unknown as Record<string, unknown>).__clipboardData = '';
      navigator.clipboard.writeText = async (text: string) => {
        (window as unknown as Record<string, unknown>).__clipboardData = text;
      };
    });

    await page.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();

    const copied = await page.evaluate(
      () => (window as unknown as Record<string, unknown>).__clipboardData,
    );
    expect(copied).toBe(text);
  });

  test('the reader can delete a secret that has views left', async ({
    page,
    browser,
  }) => {
    const shareUrl = await createSecretAndGetUrl(page, {
      text: 'reader deletes',
      maxViews: 0,
    });
    await openSecret(page, shareUrl);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page).toHaveURL('/');
    await expectGone(browser, shareUrl);
  });

  test('the sender can delete a secret they just made', async ({
    page,
    browser,
  }) => {
    const shareUrl = await createSecretAndGetUrl(page, {
      text: 'sender deletes',
    });
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.locator('#text')).toBeVisible();
    await expectGone(browser, shareUrl);
  });

  test('new secret starts with an empty form', async ({ page }) => {
    await createSecretAndGetUrl(page, { text: 'reset', password: 'abc' });
    await page.getByRole('button', { name: 'New secret' }).click();

    await expect(page.locator('#text')).toHaveValue('');
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  });
});

// ─── Asking before opening ────────────────────────────────────────────────────

test.describe('Asking before opening', () => {
  test('visiting a link uses up no view', async ({ page }) => {
    const text = `ask-first-${Date.now()}`;
    const shareUrl = await createSecretAndGetUrl(page, { text });

    await page.goto(shareUrl);
    await expect(page.getByText(/You can open it once/)).toBeVisible();

    await page.reload();
    await openButton(page).click();
    await expect(page.getByTestId('secret-text')).toHaveText(text);
  });

  test('a link without its key uses up no view', async ({ page }) => {
    const shareUrl = await createSecretAndGetUrl(page, { text: 'whole link' });
    for (const cut of [shareUrl.split('#')[0], shareUrl.slice(0, -6)]) {
      await page.goto('/');
      await page.goto(cut);
      await expect(heading(page, 'This link is incomplete')).toBeVisible();
    }

    await page.goto('/');
    await openSecret(page, shareUrl);
    await expect(page.getByTestId('secret-text')).toHaveText('whole link');
  });
});

// ─── Waiting ──────────────────────────────────────────────────────────────────

test.describe('Waiting', () => {
  test('shows progress while looking for and opening a secret', async ({
    page,
  }) => {
    const shareUrl = await createSecretAndGetUrl(page, { text: 'slow' });
    const hold = async (pattern: string | RegExp) => {
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(pattern, async (route) => {
        await released;
        await route.continue();
      });
      return release;
    };
    const releaseMeta = await hold('**/meta');
    const releaseSecret = await hold(/\/api\/secrets\/[\w-]+$/);

    await page.goto(shareUrl);
    await expect(heading(page, 'Looking for your secret')).toBeVisible();
    await expect(openButton(page)).toBeDisabled();
    releaseMeta();

    await openButton(page).click();
    await expect(page.getByRole('button', { name: 'Opening' })).toBeDisabled();
    await expect(page.getByRole('status')).toHaveText('Getting the secret');
    await expect(page.getByText('You can open it once.')).toBeVisible();
    releaseSecret();

    await expect(page.getByTestId('secret-text')).toHaveText('slow');
  });
});

// ─── Password-protected secrets ───────────────────────────────────────────────

test.describe('Password-protected secret lifecycle', () => {
  test('a wrong password can be corrected, even if it opens once', async ({
    page,
  }) => {
    const text = `password-secret-${Date.now()}`;
    const shareUrl = await createSecretAndGetUrl(page, {
      text,
      password: 'hunter2',
    });

    await page.goto(shareUrl);
    await expect(openButton(page)).toBeDisabled();

    await page.getByLabel('Password', { exact: true }).fill('wrong');
    await openButton(page).click();
    await expect(page.getByText(/Wrong password/)).toBeVisible();

    await page.getByLabel('Password', { exact: true }).fill('hunter2');
    await expect(page.getByText(/Wrong password/)).not.toBeVisible();
    await openButton(page).click();
    await expect(page.getByTestId('secret-text')).toHaveText(text);
  });

  test('reconnecting after a wrong password still allows another try', async ({
    page,
    context,
  }) => {
    const shareUrl = await createSecretAndGetUrl(page, {
      text: 'still here',
      password: 'hunter2',
    });
    await page.goto(shareUrl);
    await page.getByLabel('Password', { exact: true }).fill('wrong');
    await openButton(page).click();
    await expect(page.getByText(/Wrong password/)).toBeVisible();

    // The server copy is gone by now, so asking it again must not matter.
    await context.setOffline(true);
    await context.setOffline(false);
    await page.waitForTimeout(1000);

    await page.getByLabel('Password', { exact: true }).fill('hunter2');
    await openButton(page).click();
    await expect(page.getByTestId('secret-text')).toHaveText('still here');
  });
});

// ─── View limits ──────────────────────────────────────────────────────────────

test.describe('View limits', () => {
  test('a secret that opens once is gone afterwards', async ({
    page,
    browser,
  }) => {
    const shareUrl = await createSecretAndGetUrl(page, { text: 'once' });
    await openSecret(page, shareUrl);
    await expect(page.getByText('Deleted from the server.')).toBeVisible();
    await expectGone(browser, shareUrl);
  });

  test('a secret with five views counts them down', async ({ page }) => {
    const shareUrl = await createSecretAndGetUrl(page, {
      text: 'five',
      maxViews: 5,
    });
    await page.goto(shareUrl);
    await expect(page.getByText('5 times', { exact: true })).toBeVisible();
    await openButton(page).click();
    await expect(page.getByText('The link still works.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('4 times', { exact: true })).toBeVisible();
  });
});

// ─── Expiry ───────────────────────────────────────────────────────────────────

test.describe('Expiry options', () => {
  const shown = {
    '5m': /^(5|4) minutes$/,
    '1h': /^(1 hour|59 minutes)$/,
    '24h': /^(1 day|23 hours)$/,
    '7d': /^(7|6) days$/,
    '30d': /^(30|29) days$/,
  };
  for (const value of ['5m', '1h', '24h', '7d', '30d'] as const) {
    test(`a secret with expiry ${value} says when it expires`, async ({
      page,
    }) => {
      const shareUrl = await createSecretAndGetUrl(page, {
        text: value,
        expiresIn: value,
      });
      await page.goto(shareUrl);
      await expect(page.getByText(shown[value])).toBeVisible();
      await openButton(page).click();
      await expect(page.getByTestId('secret-text')).toHaveText(value);
    });
  }
});

test.describe('Custom limits', () => {
  test('a secret takes its own number of opens and expiry', async ({
    page,
  }) => {
    await fillSecret(page, 'custom');
    await choice(page, 'Custom opens').click();
    await page.getByLabel('Number of opens').fill('2');
    await choice(page, 'Custom expires').click();
    await page.getByLabel('Time until it expires').fill('90');
    await page.getByLabel('Unit of time').selectOption('min');
    await expect(
      page.getByText('whisper create --max-views 2 --expires 90m'),
    ).toBeVisible();
    await submitButton(page).click();
    await expect(heading(page, 'Your link is ready')).toBeVisible();
    await expect(page.getByText('90 minutes', { exact: true })).toBeVisible();

    const shareUrl = await page.getByTestId('share-url').textContent();
    await page.goto(shareUrl ?? '');
    await expect(page.getByText('2 times', { exact: true })).toBeVisible();
    await expect(page.getByText('1 hour', { exact: true })).toBeVisible();
  });

  test('one custom open means once', async ({ page }) => {
    await fillSecret(page, 'custom');
    await choice(page, 'Custom opens').click();
    await page.getByLabel('Number of opens').fill('1');
    await expect(page.getByText('Opens once, then')).toBeVisible();
    await submitButton(page).click();
    await expect(heading(page, 'Your link is ready')).toBeVisible();
  });

  test('limits the server would refuse are blocked', async ({ page }) => {
    await fillSecret(page, 'custom');
    await choice(page, 'Custom opens').click();
    for (const amount of ['', '0', '10001']) {
      await page.getByLabel('Number of opens').fill(amount);
      await expect(page.getByText('from 1 to 10,000 opens')).toBeVisible();
      await expect(submitButton(page)).toBeDisabled();
    }
    // Going back to a preset clears the problem.
    await choice(page, 'Once').click();
    await expect(submitButton(page)).toBeEnabled();

    await choice(page, 'Custom expires').click();
    await page.getByLabel('Time until it expires').fill('31');
    await expect(page.getByText('from 5 minutes to 30 days')).toBeVisible();
    await expect(submitButton(page)).toBeDisabled();
    await page.getByLabel('Unit of time').selectOption('hours');
    await expect(submitButton(page)).toBeEnabled();
  });
});

// ─── File secrets ─────────────────────────────────────────────────────────────

test.describe('File secrets', () => {
  async function chooseFile(page: Page, name: string, buffer: Buffer) {
    await page.goto('/');
    // A file chosen before React hydrates is ignored, so retry until it registers.
    await expect(async () => {
      await page
        .locator('#file-input')
        .setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
      await expect(
        page.getByText(name).or(page.getByText(/too big/)),
      ).toBeVisible({ timeout: 1000 });
    }).toPass();
  }

  test('text is kept while choosing a file', async ({ page }) => {
    await fillSecret(page, 'kept');
    await choice(page, 'File').click();
    await expect(submitButton(page)).toBeDisabled();
    await choice(page, 'Text').click();
    await expect(page.locator('#text')).toHaveValue('kept');
  });

  test('largest allowed file uploads and downloads unchanged', async ({
    page,
  }) => {
    const contents = Buffer.alloc(Math.floor(2.4 * 1024 * 1024), 'whisper');
    const request = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/api/secrets'),
    );
    await chooseFile(page, 'big.bin', contents);
    await submitButton(page).click();
    // Vercel rejects request bodies over 4.5 MB by default.
    const headers = await (await request).allHeaders();
    expect(Number(headers['content-length'])).toBeLessThan(4_500_000);
    await expect(heading(page, 'Your link is ready')).toBeVisible();

    const shareUrl = await page.getByTestId('share-url').textContent();
    await openSecret(page, shareUrl?.trim() ?? '');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download' }).click();
    expect((await download).suggestedFilename()).toBe('big.bin');
    const saved = await readFile(await (await download).path());
    expect(saved.equals(contents)).toBe(true);
  });

  test('file over the limit is rejected before upload', async ({ page }) => {
    await chooseFile(page, 'huge.bin', Buffer.alloc(2.5 * 1024 * 1024));
    await expect(page.getByText(/limit is 2.4 MB/)).toBeVisible();
    await expect(submitButton(page)).toBeDisabled();
  });
});

// ─── Payload size guard ───────────────────────────────────────────────────────

test('text over 700 KB is rejected before upload', async ({ page }) => {
  await fillSecret(page, 'a'.repeat(700 * 1024 + 1));
  await submitButton(page).click();

  await expect(page.getByText(/limit is 700 KB/)).toBeVisible();
  await expect(page.locator('#text')).toBeVisible();
});

// ─── Error states ─────────────────────────────────────────────────────────────

test.describe('Error states', () => {
  test('a secret that does not exist is shown as gone', async ({ page }) => {
    await page.goto('/s/this-id-does-not-exist#fakekeyfakekeyfakekey');
    await expect(heading(page, 'This secret is gone')).toBeVisible();

    await page.getByRole('link', { name: 'Write a secret' }).click();
    await expect(page).toHaveURL('/');
  });

  test('an unreachable server can be retried', async ({ page }) => {
    const shareUrl = await createSecretAndGetUrl(page, { text: 'retry' });
    await page.route('**/meta', (route) => route.abort());
    await page.goto(shareUrl);
    await expect(heading(page, "Couldn't reach Whisper")).toBeVisible();

    await page.unroute('**/meta');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(openButton(page)).toBeVisible();
  });

  test('the key of another secret does not decrypt', async ({ page }) => {
    const url1 = await createSecretAndGetUrl(page, { text: 'a' });
    const url2 = await createSecretAndGetUrl(page, { text: 'b' });

    await openSecret(page, `${url1.split('#')[0]}#${url2.split('#')[1]}`);
    await expect(heading(page, "Couldn't decrypt this secret")).toBeVisible();
  });
});

test('the password is hidden without looking like a login', async ({
  page,
}) => {
  await page.goto('/');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('hunter2');
  await expect(password).toHaveCSS('font-family', /dots/);

  // What iCloud Passwords looks for, see PasswordField.
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(password).toHaveCSS('-webkit-text-security', 'none');
  await expect(page.getByRole('button', { name: /show|hide/i })).toHaveCount(0);

  await page.getByRole('button', { name: 'Reveal password' }).click();
  await expect(password).not.toHaveCSS('font-family', /dots/);
});

test('an unknown address says so', async ({ page }) => {
  await page.goto('/nothing-here');
  await expect(heading(page, 'There’s nothing here')).toBeVisible();
});

test('How it works shows that the server never gets the key', async ({
  page,
}) => {
  await page.goto('/faq');
  await expect(page.getByText('Never sent')).toBeVisible();
  await expect(async () => {
    await choice(page, 'Them').click();
    await expect(page.getByText('Never sent')).toBeHidden({ timeout: 1000 });
  }).toPass();
});

test.describe('Background', () => {
  const wall = (page: Page) =>
    page
      .locator('canvas')
      .first()
      .evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

  test('the letters keep changing', async ({ page }) => {
    await page.goto('/');
    const before = await wall(page);
    await expect.poll(() => wall(page)).not.toBe(before);
  });

  test('the letters stay still with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    const before = await wall(page);
    await page.waitForTimeout(500);
    expect(await wall(page)).toBe(before);
  });
});

test.describe('Server status', () => {
  test('says how fast the server answers', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('footer')).toContainText(/Online\s*\d+ ms/);
  });

  test('says when the server is offline', async ({ page }) => {
    await page.route('**/api/health', (route) => route.abort());
    await page.goto('/');
    await expect(page.locator('footer')).toContainText('Offline');
  });
});
