import { expect, test } from '@playwright/test';

test('the app can be installed: manifest and icons', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', 'manifest.webmanifest');
  await expect(page.locator('link[rel=apple-touch-icon]')).toHaveAttribute(
    'href',
    'apple-touch-icon.png',
  );

  const response = await request.get('manifest.webmanifest');
  expect(response.ok()).toBeTruthy();
  const manifest = (await response.json()) as {
    name: string;
    start_url: string;
    display: string;
    theme_color: string;
    icons: { src: string; sizes: string; purpose: string }[];
  };
  expect(manifest).toMatchObject({
    name: 'Squirl',
    start_url: './',
    display: 'standalone',
    theme_color: '#2E7D4F',
  });
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: '192x192', purpose: 'any' }),
      expect.objectContaining({ sizes: '512x512', purpose: 'any' }),
      expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
    ]),
  );
  for (const src of [...manifest.icons.map((i) => i.src), 'apple-touch-icon.png']) {
    const icon = await request.get(src);
    expect(icon.ok(), src).toBeTruthy();
    expect(icon.headers()['content-type'], src).toMatch(/^image\//);
  }
});

test('the fonts come with the app, not from another site', async ({ page, baseURL }) => {
  const fonts: string[] = [];
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (request.resourceType() === 'font') fonts.push(url);
    if (/^https?:\/\/fonts\./.test(url)) elsewhere.push(url);
  });
  await page.goto('/');
  await expect(page.getByRole('heading').first()).toBeVisible();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
  });
  expect(loaded.map((family) => family.replace(/"/g, ''))).toEqual(
    expect.arrayContaining(['Bricolage Grotesque', 'Hanken Grotesk']),
  );
  expect(fonts.filter((url) => !url.startsWith(baseURL!))).toEqual([]);
  expect(elsewhere).toEqual([]);
});
