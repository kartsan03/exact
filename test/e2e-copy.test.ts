import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { allPaidLabel, copy, payLabel, shareLabel, splitLabel } from '@/constants/copy'
describe('product emulator script', () => {
  it('only uses app strings present in constants/copy.ts', () => {
    const script = readFileSync(new URL('../e2e/pay.sh', import.meta.url), 'utf8')
    const strings = [...script.matchAll(/^TEXT_\w+='([^']+)'$/gm)].map((match) => match[1])
    expect(strings.length).toBe(35)
    for (const text of strings) expect(Object.values(copy)).toContain(text)
    expect(payLabel('4.20', copy.testToken)).toBe(copy.demoPay)
    expect(splitLabel(2)).toBe(copy.splitTwo)
    expect(shareLabel(1, 2)).toBe(copy.shareOneOfTwo)
    expect(shareLabel(2, 2)).toBe(copy.shareTwoOfTwo)
    expect(allPaidLabel(2)).toBe(copy.allTwoPaid)
  })
  it('demo walkthrough only uses app strings present in constants/copy.ts', () => {
    const script = readFileSync(new URL('../e2e/demo.sh', import.meta.url), 'utf8')
    const strings = [...script.matchAll(/^TEXT_\w+='([^']+)'$/gm)].map((match) => match[1])
    expect(strings.length).toBe(35)
    for (const text of strings) expect(Object.values(copy)).toContain(text)
    expect(script).toContain('source e2e/lib.sh')
  })
  it('loads the shared fakewallet helpers', () => {
    const script = readFileSync(new URL('../e2e/fakewallet.sh', import.meta.url), 'utf8')
    expect(script).toContain('source e2e/lib.sh')
    const shared = readFileSync(new URL('../e2e/lib.sh', import.meta.url), 'utf8')
    for (const name of ['snap', 'hasg', 'wait_for', 'tap', 'app_front', 'drive', 'ok', 'bad'])
      expect(shared).toContain(`${name}()`)
  })
})
