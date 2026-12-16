import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openShareablePreview } from './preview'

async function confirm(page: Page, openName: string) {
  await page.getByRole('button', { name: openName, exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Konfirmasi simulasi' }).click()
  await expect(dialog).toBeHidden()
}

test('keyboard cancellation restores focus and approval focuses the funding view', async ({ page }) => {
  await page.goto('/app/plan/raka', { waitUntil: 'domcontentloaded' })
  const review = page.getByRole('button', { name: 'Tinjau persetujuan', exact: true })
  const dialog = page.getByRole('dialog')
  await review.focus()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Batal', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(review).toBeFocused()
  const state = async () => (await page.request.get('/api/finance?persona=raka')).json()
  expect(await state()).toMatchObject({ approvedPlan: null, events: [] })

  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Batal', exact: true })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(dialog.getByRole('button', { name: 'Konfirmasi simulasi' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  const fundingHeading = page.getByRole('heading', { name: 'Isi dana simulasi' })
  await expect(fundingHeading).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  expect(await state()).toMatchObject({ approvedPlan: { version: 2 }, events: [] })
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Jenis penerimaan')).toBeFocused()
})

test('Raka starts the plan in the studio and returns with settled goal progress', async ({ page, context, baseURL }) => {
  test.setTimeout(120_000)
  await openShareablePreview(context, baseURL)
  await page.goto('/lab/build/workspace', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Atur rencana tabungan' }).click()
  await expect(page.getByRole('heading', { name: 'Rancang alokasi bulanan' })).toBeVisible()
  await expect(page.getByText('Dari tata letak Studio Kreator', { exact: true })).toBeVisible()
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
  await expect(page).toHaveURL(/\/lab\/build\/workspace\?from=bank$/)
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

  const split = { key: 'concurrent-test-split', type: 'pay', billId: 'split', outcome: 'settled' }
  const paid = await Promise.all([request.post(endpoint, { data: split }), request.post(endpoint, { data: split })])
  for (const result of paid) {
    expect(result.ok()).toBeTruthy()
    expect(await result.json()).toMatchObject({
      financials: { balance: 2_200_000, outstanding: 1_500_000, paidBills: ['split'] },
      events: [{ kind: 'fund' }, { kind: 'pay', billId: 'split', status: 'settled', amount: 400_000 }],
    })
  }

  const otherVisitor = await browser.newContext({ baseURL })
  try {
    expect(await (await otherVisitor.request.get(endpoint)).json()).toMatchObject({ financials: { balance: 600_000, funded: 0 }, events: [] })
  } finally {
    await otherVisitor.close()
  }
})

test('a housing forecast can be imported explicitly and caps the two-goal preview', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/lab/explore', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Hunian Nusa' }).click()
  await page.getByRole('radio', { name: /Apartemen Nusa/ }).check()
  await page.getByRole('button', { name: 'Simpan skenario' }).click()
  await expect(page.getByRole('button', { name: 'Skenario tersimpan' })).toBeVisible()
  await page.goto('/app/plan/raka', { waitUntil: 'domcontentloaded' })

  const expenses = page.getByLabel('Kebutuhan dan tagihan')
  await expect(expenses).toHaveValue('4200000')
  const housing = page.getByRole('region', { name: 'Estimasi hunian dari Lab' })
  const forecastRent = housing.getByLabel('Estimasi sewa per bulan')
  const recurring = housing.getByText('Estimasi kebutuhan bulanan', { exact: true }).locator('..')
  await expect(recurring).toContainText('Rp5.250.000')
  await forecastRent.fill('2000000')
  await expect(recurring).toContainText('Rp5.000.000')
  await expect(expenses).toHaveValue('4200000')
  await expect(housing.getByText('Estimasi pengeluaran bulan pertama')).toHaveCount(0)

  await page.goto('/lab/build/workspace', { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: 'Atur rencana tabungan' }).click()
  await expect(page).toHaveURL(/\/app\/plan\/utama\?from=room$/)
  const setup = housing.getByText('Estimasi furnitur sekali beli', { exact: true }).locator('..')
  const firstMonth = housing.getByText('Estimasi pengeluaran bulan pertama', { exact: true }).locator('..')
  await expect(setup).toContainText('Rp2.990.000')
  await expect(firstMonth).toContainText('Rp8.240.000')
  await expect(expenses).toHaveValue('4200000')
  const preview = page.getByRole('region', { name: 'Pratinjau alokasi dua tujuan' })
  const primary = preview.getByText('Alokasi tujuan utama', { exact: true }).locator('..')
  const secondary = preview.getByText('Alokasi tujuan kedua', { exact: true }).locator('..')
  await preview.getByLabel('Setoran yang diinginkan untuk tujuan utama').fill('400000')
  await preview.getByLabel('Setoran yang diinginkan untuk tujuan kedua').fill('450000')
  await expect(primary).toContainText('Rp400.000')
  await expect(secondary).toContainText('Rp100.000')

  await preview.getByLabel('Dahulukan tujuan').selectOption('secondary')
  await expect(primary).toContainText('Rp50.000')
  await expect(secondary).toContainText('Rp450.000')
  const useEstimate = page.getByRole('button', { name: 'Gunakan estimasi hunian' })
  await useEstimate.click()
  await useEstimate.click()
  await expect(expenses).toHaveValue('5250000')
  await expect(page.getByLabel('Biaya setelah pindah')).toHaveValue('5250000')
  await expect(primary).toContainText('Rp0')
  await expect(secondary).toContainText('Rp150.000')
  const income = page.getByLabel('Estimasi penghasilan bulanan')
  await income.fill('5500000')
  await expect(preview.getByText('Kapasitas kontribusi saat ini Rp0.')).toBeVisible()
  await expect(secondary).toContainText('Rp0')
  await income.fill('6000000')

  const snapshot = async () => (await page.request.get('/api/finance?persona=raka')).json()
  expect(await snapshot()).toMatchObject({ plan: { expenses: 4_200_000 }, approvedPlan: null, events: [] })
  await confirm(page, 'Tinjau persetujuan')
  expect(await snapshot()).toMatchObject({ approvedPlan: { expenses: 5_250_000, contribution: 500_000 }, events: [] })
  await page.getByRole('navigation', { name: 'Menu finansial' }).getByRole('button', { name: 'Bayar', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Sewa kamar' })).toContainText('Rp1.200.000')
})
