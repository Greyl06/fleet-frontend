import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Smoke tests for the journeys the business depends on. Accounts default to the local seed
 * (fleet-backend `npm run db:seed`); override them with E2E_* variables elsewhere.
 */
const accounts = {
  requester: {
    email: process.env.E2E_REQUESTER_EMAIL ?? 'ana.santos@hulma.com',
    password: process.env.E2E_REQUESTER_PASSWORD ?? 'request123',
  },
  procurement: {
    email: process.env.E2E_PROCUREMENT_EMAIL ?? 'jose.lim@hulma.com',
    password: process.env.E2E_PROCUREMENT_PASSWORD ?? 'procure123',
  },
  finance: {
    email: process.env.E2E_FINANCE_EMAIL ?? 'sandra.cruz@hulma.com',
    password: process.env.E2E_FINANCE_PASSWORD ?? 'finance123',
  },
};

async function signIn(page: Page, account: { email: string; password: string }) {
  await page.goto('/');
  await page.getByLabel('Email Address').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByLabel('Email Address')).toBeHidden();
}

async function signedInPage(browser: Browser, account: { email: string; password: string }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, account);
  return page;
}

test('requester opens a new transport request and is told why it cannot go yet', async ({
  page,
}) => {
  await signIn(page, accounts.requester);

  await page.goto('/tsrf/new');
  // The dev server compiles a lazy route on first visit, so the first page gets longer.
  await expect(
    page.getByRole('heading', { name: 'Create New Transportation Service Request' }),
  ).toBeVisible({ timeout: 60_000 });

  // The published form may be a wizard or a single page, and which fields a requester may
  // edit depends on its workflow. Whatever the setup, an attempt without the required answers
  // must be refused visibly: problems on the fields, or the reason in the summary.
  const next = page.getByRole('button', { name: /^Next:/ });
  if (await next.isVisible()) await next.click();
  else await page.getByRole('button', { name: /Submit Request/ }).click();

  await expect(
    page
      .locator('[aria-invalid="true"]')
      .or(page.getByText(/needs? attention|Request not submitted/))
      .first(),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/tsrf\/new$/);

  await page.goto('/tsrf');
  await expect(page.getByRole('button', { name: /Awaiting my action/ })).toBeVisible();
});

test('procurement drafts a PR and finance approves the spend', async ({ browser }) => {
  const purpose = `E2E smoke ${Date.now()}`;

  const procurement = await signedInPage(browser, accounts.procurement);
  await procurement.goto('/procurement');
  await procurement.getByRole('button', { name: 'Draft PR' }).click();
  await procurement.getByLabel('Department', { exact: true }).fill('Fleet Operations');
  await procurement.getByLabel('Purpose', { exact: true }).fill(purpose);
  await procurement.getByLabel('Amount in whole pesos').fill('1500');
  await procurement.getByRole('button', { name: 'Submit for Finance Review' }).click();
  await expect(procurement.getByRole('row').filter({ hasText: purpose })).toBeVisible();
  await procurement.context().close();

  const finance = await signedInPage(browser, accounts.finance);
  await finance.goto('/procurement');
  await finance.getByPlaceholder(/Search PR #/).fill(purpose);
  const row = finance.getByRole('row').filter({ hasText: purpose });
  await row.getByRole('button', { name: /Approve Spend/ }).click();
  await finance.getByRole('dialog').getByRole('button', { name: 'Approve spend' }).click();
  await expect(row).toContainText(/Approved/i);
  await finance.context().close();
});
