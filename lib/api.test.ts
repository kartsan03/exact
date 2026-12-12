import { afterEach, describe, expect, it, vi } from 'vitest'
import * as api from './api'
import { AppConfig } from '@/constants/app-config'
import analyze from '@/test/fixtures/analyze_devnet_no_wallet.json'
import build from '@/test/fixtures/build_devnet_tskr.json'
import send from '@/test/fixtures/send.json'
import verify from '@/test/fixtures/verify_confirmed.json'
import faucet from '@/test/fixtures/faucet.json'
import charge from '@/test/fixtures/charge_devnet_eur.json'
import samples from '@/test/fixtures/samples_devnet.json'
import mainnetAnalysis from '@/test/fixtures/analyze_mainnet_example.json'
import mainnetBill from '@/test/fixtures/charge_mainnet_usd.json'
import mainnetSamples from '@/test/fixtures/samples_mainnet.json'
import badLink from '@/test/fixtures/analyze_bad_link.json'
import sgtHolder from '@/test/fixtures/sgt_holder.json'
import sgtNone from '@/test/fixtures/sgt_none.json'
import sampleScan from '@/test/fixtures/scan_sample.json'
import badScan from '@/test/fixtures/scan_bad.json'
function response(data: unknown, status = 200) {
  return { ok: status < 400, status, json: async () => data }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
describe('API client', () => {
  it.each([sgtHolder, sgtNone])('reads the SGT fixture for $response.holds without sending a body', async (fixture) => {
    const fetch = vi.fn().mockResolvedValue(response(fixture.response))
    vi.stubGlobal('fetch', fetch)
    await expect(api.sgt(fixture.response.wallet)).resolves.toEqual(fixture.response)
    expect(fetch).toHaveBeenCalledWith(
      `${AppConfig.apiBase}${fixture.request.path}`,
      expect.objectContaining({ method: 'GET' }),
    )
    expect(fetch.mock.calls[0][1].body).toBeUndefined()
  })
  it.each([
    { holds: 'true' },
    { memberNumber: null },
    { memberNumber: '-1' },
    { memberNumber: 20 },
    { mint: null },
    { mint: 'bad-mint' },
    { group: null },
    { checkedAt: 'bad-date' },
    { holds: false },
    { wallet: sgtNone.response.wallet },
  ])('rejects a malformed or mismatched SGT check: %j', async (change) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...sgtHolder.response, ...change })))
    await expect(api.sgt(sgtHolder.response.wallet)).rejects.toMatchObject({ code: 'invalid-response' })
  })
  it('keeps SGT upstream errors separate from a non-holder result', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: 'Solana RPC is slow.', code: 'upstream' }, 502)))
    await expect(api.sgt(sgtHolder.response.wallet)).rejects.toMatchObject({ status: 502, code: 'upstream' })
  })
  it('sends the exact endpoint request shapes and decodes fixture responses', async () => {
    const fixtures = [analyze, build, send, verify, faucet, charge, samples]
    const fetch = vi.fn()
    fixtures.forEach((f) => fetch.mockResolvedValueOnce(response(f.response)))
    vi.stubGlobal('fetch', fetch)
    await expect(api.analyze({ ...analyze.request.body, cluster: 'devnet' })).resolves.toEqual(analyze.response)
    await expect(api.build({ ...build.request.body, cluster: 'devnet' })).resolves.toEqual(build.response)
    await expect(api.send({ ...send.request.body, cluster: 'devnet' })).resolves.toEqual(send.response)
    await expect(api.verify({ ...verify.request.body, cluster: 'devnet' })).resolves.toEqual(verify.response)
    await expect(api.faucet(faucet.request.body.wallet)).resolves.toEqual(faucet.response)
    await expect(api.charge({ ...charge.request.body, cluster: 'devnet' })).resolves.toEqual(charge.response)
    await expect(api.samples('devnet')).resolves.toEqual(samples.response)
    fixtures.forEach((f, index) => {
      const [url, options] = fetch.mock.calls[index]
      expect(url).toBe(`${AppConfig.apiBase}/api/${f.request.path}`)
      expect(options.method).toBe(f.request.body === null ? 'GET' : 'POST')
      expect(options.body === undefined ? null : JSON.parse(options.body)).toEqual(f.request.body)
      expect(options.signal).toBeInstanceOf(AbortSignal)
    })
  })
  it('preserves server messages and error codes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(badLink.response, badLink.status)))
    await expect(api.analyze({ ...badLink.request.body, cluster: 'mainnet' })).rejects.toMatchObject({
      status: badLink.status,
      code: badLink.response.code,
      message: badLink.response.error,
    })
  })
  it('accepts mainnet fixtures and preserves the receiving wallet in charge requests', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response(mainnetAnalysis.response))
      .mockResolvedValueOnce(response(mainnetBill.response))
      .mockResolvedValueOnce(response(mainnetSamples.response))
    vi.stubGlobal('fetch', fetch)
    await expect(api.analyze({ ...mainnetAnalysis.request.body, cluster: 'mainnet' })).resolves.toEqual(
      mainnetAnalysis.response,
    )
    await expect(api.charge({ ...mainnetBill.request.body, cluster: 'mainnet' })).resolves.toEqual(mainnetBill.response)
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual(mainnetBill.request.body)
    await expect(api.samples('mainnet')).resolves.toEqual(mainnetSamples.response)
  })
  it('maps rate limits and connection failures to plain messages', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(response({ error: 'cap' }, 429))
      .mockRejectedValueOnce(new TypeError('offline'))
    vi.stubGlobal('fetch', fetch)
    await expect(api.samples('devnet')).rejects.toThrow('Too many requests right now. Try again in a minute.')
    await expect(api.samples('devnet')).rejects.toThrow("Can't reach the server. Check your connection.")
  })
  it('posts the bill photo and phone currency and decodes the live scan fixture', async () => {
    const fetch = vi.fn().mockResolvedValue(response(sampleScan))
    vi.stubGlobal('fetch', fetch)
    const input = { image: 'encoded-photo', currency: 'eur' }
    await expect(api.scanBill(input)).resolves.toEqual(sampleScan)
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      `${AppConfig.apiBase}/api/scan-bill`,
      expect.objectContaining({ method: 'POST', body: JSON.stringify(input) }),
    )
  })
  it.each([
    { total: 17.4 },
    { source: 'subtotal' },
    { line: [] },
    { currency: 'euro' },
    { candidates: [{ amount: 'eight', line: '8.00' }] },
    { confidence: '94' },
    { ms: null },
    { text: null },
  ])('rejects a malformed bill scan: %j', async (change) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ ...sampleScan, ...change })))
    await expect(api.scanBill({ image: 'encoded-photo' })).rejects.toMatchObject({ code: 'invalid-response' })
  })
  it('preserves the server error for a rejected photo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(badScan, 400)))
    await expect(api.scanBill({ image: 'encoded-photo' })).rejects.toMatchObject({
      code: 'bad_request',
      status: 400,
      message: badScan.error,
    })
  })
  it.each([
    ['samples', () => api.samples('devnet'), 15_000],
    ['scan-bill', () => api.scanBill({ image: 'encoded-photo' }), 30_000],
  ] as const)('aborts %s at its timeout and clears the timer', async (_endpoint, call, timeout) => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(new Error('aborted')))
          }),
      ),
    )
    const promise = expect(call()).rejects.toMatchObject({ code: 'timeout', status: 0 })
    await vi.advanceTimersByTimeAsync(timeout - 1)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    await promise
    expect(vi.getTimerCount()).toBe(0)
  })
  it('rejects malformed analysis and unproven confirmed responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response({ ...analyze.response, guard: { status: 'unknown' } }))
        .mockResolvedValueOnce(response({ ...verify.response, payeeReceivedRaw: null })),
    )
    await expect(api.analyze({ link: '', cluster: 'devnet' })).rejects.toMatchObject({ code: 'invalid-response' })
    await expect(api.verify({ link: '', cluster: 'devnet' })).rejects.toMatchObject({ code: 'invalid-response' })
  })
})
