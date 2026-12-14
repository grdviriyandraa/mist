import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function confirm(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Konfirmasi simulasi', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test('Dimas keeps savings and revises a variable-income plan after project income falls', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/discover/creator', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Mulai sebagai Dimas' })).toBeVisible()
  await page.getByRole('link', { name: 'Mulai skenario' }).click()
  await page.getByRole('navigation', { name: 'Navigasi utama' }).getByRole('link', { name: 'Ruang saya' }).click()
  await page.getByRole('button', { name: /Atur rencana tabungan/ }).click()
  await expect(page).toHaveURL(/\/app\/plan\/utama\?from=room$/)
  await page.getByRole('navigation', { name: 'Menu finansial' }).getByRole('button', { name: 'Financial Blend' }).click()
  await page.getByRole('button', { name: /Wirausaha/ }).click()
  await page.getByRole('button', { name: /Gunakan pilihan/ }).click()
  await expect(page.getByText('Playbook pendapatan tidak tetap')).toBeVisible()
  await expect(page.getByText('Estimasi furnitur sekali beli', { exact: true }).locator('..')).toContainText('Rp2.990.000')
  await expect(page.getByLabel('Proyeksi pendapatan bulanan')).toHaveValue('4800000')
  await confirm(page, 'Tinjau persetujuan')

  await expect(page.getByLabel('Jenis penerimaan')).toHaveValue('project')
  await expect(page.getByText('Rp4.800.000', { exact: true })).toBeVisible()
  await page.getByLabel('Skenario simulasi').selectOption('pending')
  await confirm(page, 'Tinjau pengisian dana')
  await expect(page.getByText('Rp0', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Dana masuk.*Tertunda/ }).click()
  await confirm(page, 'Simulasikan berhasil')

  const nav = page.getByRole('navigation', { name: 'Menu finansial' })
  await nav.getByRole('button', { name: 'Tujuan', exact: true }).click()
  await confirm(page, 'Tinjau setoran')
  const getState = async () => (await page.request.get('/api/finance?persona=dimas')).json()
  const before = await getState()
  expect(before).toMatchObject({
    owner: 'dimas',
    approvedPlan: { income: 4_800_000, contribution: 400_000 },
    financials: { saved: 400_000, confirmedProjectReceipts: 1_900_000, balance: 2_000_000 },
  })

  await nav.getByRole('button', { name: 'Rencana', exact: true }).click()
  await page.getByRole('button', { name: 'Uji proyeksi turun ke Rp4.200.000' }).click()
  await expect(page.getByText('Perkiraan kontribusi layak', { exact: true }).locator('..')).toContainText('Rp200.000')
  await page.getByLabel('Kontribusi yang diinginkan').fill('200000')
  await confirm(page, 'Tinjau persetujuan')
  const after = await getState()
  expect(after).toMatchObject({
    goalId: before.goalId,
    accountId: before.accountId,
    events: before.events,
    approvedPlan: { income: 4_200_000, contribution: 200_000 },
    financials: before.financials,
  })

  await page.getByRole('link', { name: /Rekap perjalanan/ }).click()
  await expect(page.getByRole('heading', { name: 'Rekap perjalanan' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Progres tujuan' })).toHaveAttribute('value', '7')
})
