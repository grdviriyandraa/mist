import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function confirm(page: Page, openName: string) {
  await page.getByRole('button', { name: openName, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Konfirmasi simulasi' }).click()
  await expect(dialog).toBeHidden()
}

test('Raka approves, funds, pays and updates room progress after settlement', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/app/plan/raka', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Rancang alokasi bulanan' })).toBeVisible()
  await confirm(page, 'Tinjau persetujuan')
  await expect(page.getByRole('heading', { name: 'Isi dana simulasi' })).toBeVisible()
  await confirm(page, 'Tinjau pengisian dana')

  const navigation = page.getByRole('navigation', { name: 'Menu finansial' })
  await navigation.getByRole('button', { name: 'Ringkasan' }).click()
  await expect(page.getByText('Rp2.600.000', { exact: true })).toBeVisible()
  await navigation.getByRole('button', { name: 'Bayar', exact: true }).click()
  for (const label of ['Sewa kamar', 'Kebutuhan harian']) {
    const bill = page.getByRole('group', { name: label })
    await bill.getByRole('button', { name: 'Bayar', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: 'Konfirmasi simulasi' }).click()
    await expect(dialog).toBeHidden()
    await expect(bill.getByText('Lunas')).toBeVisible()
  }

  await navigation.getByRole('button', { name: 'Tujuan', exact: true }).click()
  const progress = page.getByRole('progressbar', { name: 'Progres tujuan' })
  await expect(progress).toHaveAttribute('value', '0')
  await page.getByLabel('Skenario simulasi').selectOption('pending')
  await confirm(page, 'Tinjau setoran')
  await expect(progress).toHaveAttribute('value', '0')
  await page.getByRole('button', { name: /Setoran tujuan.*Tertunda/ }).click()
  await confirm(page, 'Simulasikan berhasil')
  await expect(progress).toHaveAttribute('value', '0.05')
  await page.getByText('Pilihan tabungan ilustratif', { exact: true }).click()
  const housing = page.getByRole('button', { name: /Persiapan hunian/ })
  await expect(housing).toBeDisabled()
  await page.getByLabel('Jangka waktu tujuan').selectOption('24')
  await housing.click()
  await confirm(page, 'Tinjau pilihan tabungan')
  await expect(page.getByText('Pilihan tersimpan', { exact: false })).toContainText('Persiapan hunian')
  await expect(progress).toHaveAttribute('value', '0.05')

  await navigation.getByRole('button', { name: 'Ringkasan' }).click()
  await expect(page.getByText('Rp600.000', { exact: true })).toBeVisible()
  await page.getByText('Kembali ke kamar', { exact: true }).click()
  await expect(page).toHaveURL(/\/lab\/build\//)
  await expect(page.getByRole('progressbar', { name: 'Progres tabungan' })).toHaveAttribute('value', '5')
})

test('concurrent retries affect only one server ledger', async ({ request, browser, baseURL }) => {
  const endpoint = '/api/finance?persona=raka'
  const original = await request.get(endpoint)
  expect(original.ok()).toBeTruthy()
  const initial = await original.json()
  const approved = await request.post(endpoint, {
    data: { key: 'concurrent-test-approve', type: 'approve', expectedVersion: initial.plan.version, plan: initial.plan },
  })
  expect(approved.ok()).toBeTruthy()

  const funding = { key: 'concurrent-test-funding', type: 'fund', amount: 2_000_000, source: 'external', outcome: 'settled' }
  const concurrent = await Promise.all([request.post(endpoint, { data: funding }), request.post(endpoint, { data: funding })])
  for (const result of concurrent) {
    expect(result.ok()).toBeTruthy()
    expect(await result.json()).toMatchObject({ financials: { balance: 2_600_000, funded: 2_000_000 }, events: [{ kind: 'fund', status: 'settled' }] })
  }

  const otherVisitor = await browser.newContext({ baseURL })
  try {
    expect(await (await otherVisitor.request.get(endpoint)).json()).toMatchObject({ financials: { balance: 600_000, funded: 0 }, events: [] })
  } finally {
    await otherVisitor.close()
  }
})
