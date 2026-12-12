import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/cg.ts', async (orig) => ({
  ...(await orig<typeof import('../lib/cg.ts')>()),
  fiatRates: vi.fn(async () => ({ rates: { usd: 1, eur: 0.92 }, updatedAt: 1765000000 })),
}))

const { createBill } = await import('../lib/bills.ts')
const { parseTransferRequest } = await import('../lib/solanapay.ts')
const { fiatRates } = await import('../lib/cg.ts')
const R = 'n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh'

describe('Charge bills', () => {
  it('puts a given label in the request, so each share of a split names itself', async () => {
    const bill = await createBill({ amount: '10', currency: 'eur', recipient: R, cluster: 'mainnet', label: 'Dinner · share 2 of 3' })
    expect(parseTransferRequest(bill.link)).toMatchObject({ recipient: R, amount: bill.usdc, label: 'Dinner · share 2 of 3', message: '10.00 EUR' })
  })

  it('rounds to the nearest cent, so a USD bill stays the same number of USDC when USDC trades a hair under 1 USD', async () => {
    vi.mocked(fiatRates).mockResolvedValueOnce({ rates: { usd: 0.9998 }, updatedAt: 1765000000 })
    const bill = await createBill({ amount: '2', currency: 'usd', recipient: R, cluster: 'mainnet' })
    expect(bill.usdc).toBe('2.00')
    expect(parseTransferRequest(bill.link).label).toBe('Exact bill')
    const eur = await createBill({ amount: '3.33', currency: 'eur', recipient: R, cluster: 'mainnet' })
    expect(eur.usdc).toBe('3.62')
  })
})
