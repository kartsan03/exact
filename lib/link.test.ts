import { describe, expect, it } from 'vitest'
import { findLink } from './link'
import sample from '@/test/fixtures/samples_devnet.json'
import { redirectSystemPath } from '@/app/+native-intent'
const link = sample.response.samples[0].link

describe('payment links', () => {
  it('finds the first link in text or QR data', () => {
    expect(findLink(`Please pay "${link}" or ${sample.response.samples[1].link}`)).toBe(link)
    expect(findLink(link)).toBe(link)
    expect(findLink(`Please pay (${link}).`)).toBe(link)
  })
  it('rejects plain text, broken encoding and invalid addresses', () => {
    for (const input of ['hello', 'solana:%zz', 'solana:invalid']) expect(() => findLink(input)).toThrow()
  })
  it('rejects encoded and unencoded transaction requests', () => {
    for (const input of ['solana:https://example.com/pay', 'SOLANA:https%3A%2F%2Fexample.com%2Fpay'])
      expect(() => findLink(input)).toThrow('transaction request')
  })
  it('routes native Solana links and passes other paths through', () => {
    expect(redirectSystemPath({ path: link, initial: true })).toBe(`/review?link=${encodeURIComponent(link)}`)
    expect(redirectSystemPath({ path: 'seekerapp://wallet', initial: false })).toBe('seekerapp://wallet')
  })
})
