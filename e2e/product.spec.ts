import { test, expect } from '@playwright/test';

test('first run setup, upload, run details and responsive history', async ({ page }) => {
  page.on('pageerror', error => console.log('browser pageerror', error.message));
  await page.goto('/');
  await expect(page.getByText('Add a workspace token')).toBeVisible();
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.locator('#setupStatus')).toContainText('Workspace name must be 1 to 100 characters');
  await page.getByLabel('Workspace name').fill('e2e workspace');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  const setup = page.locator('#setupStatus');
  await expect(setup).toContainText('Workspace created');
  const workspaceToken = (await setup.textContent() || '').split(': ').at(-1)!;
  await page.getByLabel('Bearer token').fill(workspaceToken);
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('No runs yet')).toBeVisible();
  await page.getByLabel('Project name').fill('web');
  await page.getByRole('button', { name: 'Create project' }).click();
  const projectStatus = page.locator('#projectStatus');
  await expect(projectStatus).toContainText('Project created');
  const projectToken = (await projectStatus.textContent() || '').split(': ').at(-1)!;
  await page.evaluate(token => localStorage.setItem('testsignal-token', token), projectToken);
  await page.reload();
  await page.locator('#report').setInputFiles({ name: 'report.xml', mimeType: 'application/xml', buffer: Buffer.from('<testsuite><testcase classname="app" name="stable" time="0.2"/><testcase classname="app" name="broken"><failure message="expected"/></testcase></testsuite>') });
  await page.getByRole('button', { name: 'Upload report' }).click();
  await expect(page.getByText(/Uploaded run/)).toBeVisible();
  await page.getByLabel('Project filter').selectOption({ label: 'web' });
  await expect(page.locator('#tests')).toContainText('web');
  const historyHref = await page.locator('#tests a').first().getAttribute('href');
  expect(historyHref).toContain('/api/test-history?');
  const historyResponse = await page.request.get('http://127.0.0.1:4173' + historyHref, { headers: { authorization: 'Bearer ' + projectToken } });
  expect(historyResponse.ok()).toBeTruthy();
  await page.locator('#report').setInputFiles({ name: 'large.xml', mimeType: 'application/xml', buffer: Buffer.alloc(2 * 1024 * 1024 + 1, ' ') });
  await page.getByRole('button', { name: 'Upload report' }).click();
  await expect(page.locator('#uploadStatus')).toContainText('File exceeds the 2 MiB limit');
  await page.locator('#report').setInputFiles({ name: 'broken.xml', mimeType: 'application/xml', buffer: Buffer.from('<invalid>') });
  await page.getByRole('button', { name: 'Upload report' }).click();
  await expect(page.locator('#uploadStatus')).toContainText('Malformed JUnit XML');
  await expect(page.locator('#runs tr')).toContainText('web');
  await page.locator('#runs a').click();
  await expect(page.getByRole('heading', { name: 'Run details' })).toBeVisible();
  await expect(page.locator('#cases')).toContainText('expected');
  await page.goto('/runs/999999');
  await expect(page.locator('#status')).toContainText('Run not found');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Recent test runs' })).toBeVisible();
  await expect(page.locator('#runs')).toBeVisible();
});

test('invalid tokens produce an accessible authorization state', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('testsignal-token', 'invalid'));
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Add a workspace token');
  await expect(page.getByLabel('XML file')).toBeHidden();
});

test('server failures and inaccessible run details are explained', async ({ page }) => {
  await page.route('**/api/runs**', route => route.fulfill({ status: 500, body: '{"error":"Internal server error"}', contentType: 'application/json' }));
  await page.route('**/api/tests**', route => route.fulfill({ status: 500, body: '{"error":"Internal server error"}', contentType: 'application/json' }));
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('testsignal-token', 'session-token'));
  await page.reload();
  await expect(page.locator('#status')).toContainText('Could not load results');
  await page.unrouteAll();
  await page.goto('/runs/999999');
  await expect(page.getByRole('status')).toContainText('Authentication required');
});
