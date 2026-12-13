import { readFileSync } from 'node:fs'
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PACKET_DATA_SIZE,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type RpcResponseAndContext,
  type SimulatedTransactionResponse,
  type SimulateTransactionConfig,
  type TransactionInstruction,
} from '@solana/web3.js'
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  decodeTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearCache } from '../lib/cache.ts'
import { toError } from '../lib/http.ts'
import type { Ix, JupQuote, SwapInstructions } from '../lib/jup.ts'
import { assembleMainnetTx, buildPayment, verifyPayment } from '../lib/pay.ts'
import { USDC } from '../lib/tokens.ts'

type Capture = {
  payer: string
  payee: string
  payeeAta: string
  quote: JupQuote
  swapInstructions: SwapInstructions & { blockhashWithMetadata: { blockhash: number[] } }
  alts: Record<string, string>
}

const captures = [
  { symbol: 'SKR', size: 648 },
  { symbol: 'JUP', size: 747 },
  { symbol: 'BONK', size: 1029 },
  { symbol: 'WIF', size: 917 },
].map((row) => {
  const file = new URL(`./fixtures/jup_${row.symbol.toLowerCase()}_usdc_4_20.json`, import.meta.url)
  return { ...row, capture: JSON.parse(readFileSync(file, 'utf8')) as Capture }
})

const reference = ['9aXecY89uSUkXnx2UgW95S9fFARF5mXHHTuzrpEnoaKu', 'GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te']
const billRaw = 4_200_000n
const billDecimals = 6
const skr = captures[0].capture

function fixtureParams(c: Capture) {
  return {
    payer: new PublicKey(c.payer),
    recipient: new PublicKey(c.payee),
    billMint: new PublicKey(USDC),
    tokenProgram: TOKEN_PROGRAM_ID,
    billRaw,
    billDecimals,
    reference,
    swap: c.swapInstructions,
    alts: c.swapInstructions.addressLookupTableAddresses.map((key) => new AddressLookupTableAccount({
      key: new PublicKey(key),
      state: AddressLookupTableAccount.deserialize(Buffer.from(c.alts[key], 'base64')),
    })),
    blockhash: new PublicKey(c.swapInstructions.blockhashWithMetadata.blockhash).toBase58(),
  }
}

function instructionContents(ix: TransactionInstruction) {
  return { programId: ix.programId.toBase58(), accounts: ix.keys.map((key) => key.pubkey.toBase58()), data: ix.data.toString('base64') }
}

function expectSameInstruction(ix: TransactionInstruction, captured: Ix) {
  expect(instructionContents(ix)).toEqual({
    programId: captured.programId,
    accounts: captured.accounts.map((key) => key.pubkey),
    data: captured.data,
  })
}

function expectReferences(ix: TransactionInstruction) {
  expect(ix.keys.slice(-reference.length)).toEqual(reference.map((key) => ({
    pubkey: new PublicKey(key), isSigner: false, isWritable: false,
  })))
}

function expectPayeeAta(ix: TransactionInstruction, c: Capture) {
  expect(ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID)).toBe(true)
  expect([...ix.data]).toEqual([1]) // CreateIdempotent
  expect(ix.keys[0]).toEqual({ pubkey: new PublicKey(c.payer), isSigner: true, isWritable: true })
  expect(ix.keys.slice(1, 4).map(({ pubkey }) => pubkey.toBase58())).toEqual([c.payeeAta, c.payee, USDC])
}

describe('assembleMainnetTx', () => {
  it.each(captures)('preserves the $symbol capture in a $size-byte transaction with one signer', ({ capture, size }) => {
    const params = fixtureParams(capture)
    const si = capture.swapInstructions
    const wire = assembleMainnetTx(params).serialize()
    expect(wire.length).toBeLessThanOrEqual(PACKET_DATA_SIZE)
    expect(wire.length).toBe(size)
    const tx = VersionedTransaction.deserialize(wire)
    expect(tx.version).toBe(0)
    expect(tx.message.recentBlockhash).toBe(params.blockhash)
    expect(tx.message.staticAccountKeys[0].toBase58()).toBe(capture.payer)
    expect(tx.message.header.numRequiredSignatures).toBe(1)
    expect(tx.signatures).toHaveLength(1)
    expect(BigInt(capture.quote.outAmount)).toBe(billRaw)

    const { instructions } = TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: params.alts })
    const expected = [
      ...si.computeBudgetInstructions,
      ...si.setupInstructions,
      si.tokenLedgerInstruction,
      si.swapInstruction,
      si.cleanupInstruction,
      ...(si.otherInstructions ?? []),
    ].filter((ix): ix is Ix => ix != null)
    const computeCount = si.computeBudgetInstructions.length
    expect(computeCount).toBeGreaterThan(0)
    expect(instructions.slice(0, computeCount).every((ix) => ix.programId.equals(ComputeBudgetProgram.programId))).toBe(true)

    const payeeAta = instructions[computeCount]
    expectPayeeAta(payeeAta, capture)
    const capturedIxs = [...instructions.slice(0, computeCount), ...instructions.slice(computeCount + 1, -1)]
    expect(capturedIxs).toHaveLength(expected.length)
    expected.forEach((ix, i) => expectSameInstruction(capturedIxs[i], ix))
    expect(capturedIxs[expected.indexOf(si.swapInstruction)].keys.map(({ pubkey }) => pubkey.toBase58())).toContain(capture.payeeAta)

    const final = instructions.at(-1)!
    expect(final.programId.equals(SystemProgram.programId)).toBe(true)
    expectReferences(final)
  })

  it('keeps the optional token ledger, cleanup and other swap instructions', () => {
    const params = fixtureParams(skr)
    const si = skr.swapInstructions
    const optional = (data: number) => ({ ...si.swapInstruction, data: Buffer.from([data]).toString('base64') })
    const swap = { ...si, tokenLedgerInstruction: optional(1), cleanupInstruction: optional(2), otherInstructions: [optional(3)] }
    const tx = assembleMainnetTx({ ...params, swap })
    const { instructions } = TransactionMessage.decompile(tx.message, { addressLookupTableAccounts: params.alts })
    const lastSwapIxs = [swap.tokenLedgerInstruction, swap.swapInstruction, swap.cleanupInstruction, ...swap.otherInstructions]
    const actual = instructions.slice(-5, -1)
    expect(actual).toHaveLength(lastSwapIxs.length)
    lastSwapIxs.forEach((ix, i) => expectSameInstruction(actual[i], ix))
    expectReferences(instructions.at(-1)!)
  })

  it('transfers exactly 4.20 USDC with one checked transfer and both references', () => {
    const params = fixtureParams(skr)
    const tx = assembleMainnetTx({ ...params, swap: undefined, alts: [] })
    const { instructions } = TransactionMessage.decompile(tx.message)
    expect(instructions).toHaveLength(2)
    expectPayeeAta(instructions[0], skr)
    const transfer = decodeTransferCheckedInstruction(instructions[1], TOKEN_PROGRAM_ID)
    expect(transfer.data).toMatchObject({ amount: billRaw, decimals: billDecimals })
    expect(transfer.keys.destination.pubkey.toBase58()).toBe(skr.payeeAta)
    expect(transfer.keys.source.pubkey.equals(getAssociatedTokenAddressSync(params.billMint, params.payer, true))).toBe(true)
    expect(transfer.keys.mint.pubkey.equals(params.billMint)).toBe(true)
    expect(transfer.keys.owner.pubkey.equals(params.payer)).toBe(true)
    expectReferences(instructions[1])
  })
})

const skrParams = fixtureParams(skr)
const rpc = {
  getSignaturesForAddress: vi.fn(),
  getTransaction: vi.fn(),
  getAddressLookupTable: vi.fn(async (key: PublicKey) => ({ value: skrParams.alts.find((alt) => alt.key.equals(key)) ?? null })),
  getLatestBlockhash: vi.fn(async () => ({ blockhash: skrParams.blockhash, lastValidBlockHeight: 456239871 })),
  simulateTransaction: vi.fn<(tx: VersionedTransaction, config: SimulateTransactionConfig) => Promise<RpcResponseAndContext<SimulatedTransactionResponse>>>(),
  getTokenAccountsByOwner: vi.fn(async (_owner: PublicKey, _filter: unknown, _commitment?: string) => tokenAccounts(10n ** 18n)),
  getBalance: vi.fn(async () => 10 ** 15),
}
function tokenAccounts(amount: bigint) {
  const data = Buffer.alloc(165)
  data.writeBigUInt64LE(amount, 64)
  return { context: { slot: 1 }, value: [{ pubkey: PublicKey.default, account: { data } }] }
}

const guard = vi.fn(async (mint: string | null) => ({ status: 'listed', mint, message: 'listed' }))
vi.mock('../lib/guard.ts', () => ({ guardMint: (mint: string | null) => guard(mint) }))
vi.mock('../lib/rpc.ts', () => ({
  connection: () => rpc,
  mintFacts: async () => ({ programId: TOKEN_PROGRAM_ID.toBase58(), decimals: billDecimals, token2022: false }),
}))

const link = `solana:${skr.payee}?amount=4.20&spl-token=${USDC}&${reference.map((key) => `reference=${key}`).join('&')}`
const input = { link, payer: skr.payer, payMint: skr.quote.inputMint, cluster: 'mainnet' } as const
const fetchMock = vi.fn<typeof fetch>()

function mockRoutes(...routes: (SwapInstructions | null)[]) {
  const maxAccounts: (string | null)[] = []
  fetchMock.mockImplementation(async (request, init) => {
    const url = new URL(String(request))
    if (url.pathname.endsWith('/quote')) {
      maxAccounts.push(url.searchParams.get('maxAccounts'))
      expect(url.searchParams.get('amount')).toBe('4200000')
      expect(url.searchParams.get('swapMode')).toBe('ExactOut')
      return routes[maxAccounts.length - 1]
        ? Response.json({ ...skr.quote, inAmount: String(maxAccounts.length) })
        : new Response(null, { status: 400 })
    }
    if (url.pathname.endsWith('/swap-instructions')) {
      expect(JSON.parse(String(init?.body))).toMatchObject({
        quoteResponse: { inAmount: String(maxAccounts.length) },
        userPublicKey: skr.payer,
        destinationTokenAccount: skr.payeeAta,
      })
      return Response.json(routes[maxAccounts.length - 1])
    }
    throw new Error(`Unexpected fixture request to ${url.pathname}`)
  })
  return maxAccounts
}

function paddedRoute(size: number): SwapInstructions {
  const route = skr.swapInstructions
  return { ...route, swapInstruction: { ...route.swapInstruction, data: Buffer.alloc(size).toString('base64') } }
}

const simulation = (err: SimulatedTransactionResponse['err'], logs: string[] | null = null) => ({
  context: { slot: 1 },
  value: { err, logs },
})

describe('buildPayment on mainnet', () => {
  beforeEach(() => {
    clearCache()
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock.mockReset())
    rpc.simulateTransaction.mockReset().mockResolvedValue(simulation(null))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('retries a 1,233-byte route with maxAccounts=40 and uses the smaller quote and transaction', async () => {
    const first = paddedRoute(621)
    expect(assembleMainnetTx({ ...skrParams, swap: first }).serialize().length).toBe(PACKET_DATA_SIZE + 1)
    const requested = mockRoutes(first, skr.swapInstructions)

    const built = await buildPayment(input)
    expect(requested).toEqual([null, '40'])
    expect(built.payRaw).toBe('2')
    expect(built.tx).toBe(Buffer.from(assembleMainnetTx(skrParams).serialize()).toString('base64'))
    expect(rpc.simulateTransaction).toHaveBeenCalledTimes(1)
  })

  it('accepts a transaction of exactly 1,232 bytes on the first attempt', async () => {
    const requested = mockRoutes(paddedRoute(620))
    const built = await buildPayment(input)
    expect(Buffer.from(built.tx, 'base64').length).toBe(PACKET_DATA_SIZE)
    expect(requested).toEqual([null])
  })

  it('gives the plain size error after three oversized routes, including compile and serialization failures', async () => {
    const tooManyKeys = Array.from({ length: 256 }, (_, i) => ({
      pubkey: new PublicKey(Buffer.alloc(32, i)).toBase58(), isSigner: false, isWritable: false,
    }))
    const si = skr.swapInstructions
    const compileOverflow = { ...si, swapInstruction: { ...si.swapInstruction, accounts: [...si.swapInstruction.accounts, ...tooManyKeys] } }
    expect(() => assembleMainnetTx({ ...skrParams, swap: compileOverflow })).toThrow(/Max static account keys length/)
    const bufferOverflow = paddedRoute(750)
    expect(() => assembleMainnetTx({ ...skrParams, swap: bufferOverflow }).serialize()).toThrow(RangeError)
    const requested = mockRoutes(compileOverflow, bufferOverflow, paddedRoute(621))

    await expect(buildPayment(input)).rejects.toThrow("This token's route is too large for one transaction right now. Try another token.")
    expect(requested).toEqual([null, '40', '30'])
    expect(rpc.simulateTransaction).not.toHaveBeenCalled()
  })

  it('tries maxAccounts=30 when Jupiter has no 40-account route', async () => {
    const requested = mockRoutes(paddedRoute(621), null, skr.swapInstructions)
    await expect(buildPayment(input)).resolves.toMatchObject({ payRaw: '3', simulated: true })
    expect(requested).toEqual([null, '40', '30'])
  })

  it('retries when the next instruction starts beyond the serializer buffer', async () => {
    const first = paddedRoute(1173)
    expect(() => assembleMainnetTx({ ...skrParams, swap: first }).serialize()).toThrow(
      expect.objectContaining({ code: 'ERR_OUT_OF_RANGE' }),
    )
    const requested = mockRoutes(first, skr.swapInstructions)
    await expect(buildPayment(input)).resolves.toMatchObject({ payRaw: '2', simulated: true })
    expect(requested).toEqual([null, '40'])
  })

  it('simulates the unsigned transaction at confirmed and returns simulated: true on success', async () => {
    mockRoutes(skr.swapInstructions)
    const built = await buildPayment(input)
    expect(built).toMatchObject({ simulated: true, lastValidBlockHeight: 456239871, how: 'jupiter-exact-out' })
    expect(rpc.simulateTransaction).toHaveBeenCalledExactlyOnceWith(expect.any(VersionedTransaction), {
      sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed',
    })
    const tx = rpc.simulateTransaction.mock.calls[0][0]
    expect(tx.signatures).toEqual([new Uint8Array(64)])
    expect(built.tx).toBe(Buffer.from(tx.serialize()).toString('base64'))
  })

  it.each([
    { name: 'missing payer', err: 'AccountNotFound', logs: null, message: 'This wallet has no SOL on mainnet for the network fee.' },
    { name: 'insufficient SOL for the fee', err: 'InsufficientFundsForFee', logs: null, message: 'This wallet has no SOL on mainnet for the network fee.' },
    { name: 'a payer the network will not charge (never funded)', err: 'InvalidAccountForFee', logs: [], message: 'This wallet has no SOL on mainnet for the network fee.' },
    { name: 'insufficient SKR', err: { InstructionError: [3, { Custom: 1 }] }, logs: ['Program log: Error: insufficient funds'], message: 'Not enough SKR in this wallet for this payment.' },
    { name: 'Jupiter slippage code', err: { InstructionError: [3, { Custom: 6001 }] }, logs: null, message: 'The price moved while preparing. Try again.' },
    { name: 'Jupiter slippage log', err: { InstructionError: [3, { Custom: 1 }] }, logs: ['Program log: Error Code: SlippageToleranceExceeded'], message: 'The price moved while preparing. Try again.' },
    { name: 'unknown on-chain failure', err: { InstructionError: [1, { Custom: 6001 }] }, logs: Array.from({ length: 25 }, (_, i) => `Program log: line ${i + 1}`), message: 'The payment would fail on chain right now. Nothing was sent.' },
  ])('blocks $name with a plain error and up to 20 private log lines', async ({ err, logs, message }) => {
    mockRoutes(skr.swapInstructions)
    rpc.simulateTransaction.mockResolvedValueOnce(simulation(err, logs))
    const result = buildPayment(input)
    await expect(result).rejects.toMatchObject({ message, detail: logs?.slice(0, 20) ?? [] })
    const error = await result.catch((e: unknown) => e)
    expect(toError(error).payload).toEqual({ error: message, code: 'bad_request' })
  })

  it('uses the token symbol from metadata when the mint is outside the known list', async () => {
    const unknownMint = reference[0]
    const directLink = link.replace(USDC, unknownMint).replace(`reference=${unknownMint}&`, '')
    fetchMock.mockResolvedValueOnce(Response.json({ data: { attributes: { symbol: 'EXAMPLE' } } }))
    rpc.simulateTransaction.mockResolvedValueOnce(simulation({ InstructionError: [1, { Custom: 1 }] }, ['Error: insufficient funds']))

    await expect(buildPayment({ ...input, link: directLink, payMint: unknownMint })).rejects.toThrow(
      'Not enough EXAMPLE in this wallet for this payment.',
    )
    expect(new URL(String(fetchMock.mock.calls[0][0])).pathname).toContain(`/tokens/${unknownMint}`)
  })

  it('says the wallet is short when the swap fails with its own code and the payer holds less than the quote (live 12-06: Custom 6025, no SKR)', async () => {
    mockRoutes(skr.swapInstructions)
    rpc.simulateTransaction.mockResolvedValueOnce(simulation({ InstructionError: [3, { Custom: 6025 }] }, ['Program JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4 failed: custom program error: 0x1789']))
    rpc.getTokenAccountsByOwner.mockResolvedValueOnce({ context: { slot: 1 }, value: [] })
    await expect(buildPayment(input)).rejects.toThrow('Not enough SKR in this wallet for this payment.')
    expect(rpc.getTokenAccountsByOwner.mock.calls[0][0].toBase58()).toBe(skr.payer)
  })
  it('keeps the general message when the payer holds enough and the logs name no cause', async () => {
    mockRoutes(skr.swapInstructions)
    rpc.simulateTransaction.mockResolvedValueOnce(simulation({ InstructionError: [3, { Custom: 6025 }] }, []))
    rpc.getTokenAccountsByOwner.mockResolvedValueOnce(tokenAccounts(1n))
    await expect(buildPayment(input)).rejects.toThrow('The payment would fail on chain right now. Nothing was sent.')
  })
  it('refuses to build for a lookalike or unlisted bill token, before any quote (spoofed mint)', async () => {
    for (const status of ['lookalike', 'unlisted']) {
      guard.mockResolvedValueOnce({ status, mint: USDC, message: 'This token calls itself USDC, but it is a different contract.' })
      await expect(buildPayment(input)).rejects.toThrow('This token calls itself USDC, but it is a different contract.')
    }
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rpc.simulateTransaction).not.toHaveBeenCalled()
  })
  it('refuses to pay with a token CoinGecko does not list', async () => {
    guard.mockResolvedValueOnce({ status: 'listed', mint: USDC, message: '' }).mockResolvedValueOnce({ status: 'unlisted', mint: skr.quote.inputMint, message: '' })
    await expect(buildPayment(input)).rejects.toThrow('This token is not a coin CoinGecko lists for its contract, so Exact does not pay with it.')
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('returns simulated: false if the RPC rejects', async () => {
    mockRoutes(skr.swapInstructions)
    rpc.simulateTransaction.mockRejectedValueOnce(new Error('RPC down'))
    await expect(buildPayment(input)).resolves.toMatchObject({
      simulated: false,
      tx: Buffer.from(assembleMainnetTx(skrParams).serialize()).toString('base64'),
    })
  })

  it('returns simulated: false after six seconds if the RPC stays pending', async () => {
    vi.useFakeTimers()
    rpc.simulateTransaction.mockReturnValueOnce(new Promise(() => {}))
    const result = buildPayment({ ...input, payMint: USDC })
    await vi.advanceTimersByTimeAsync(0)
    expect(rpc.simulateTransaction).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5_999)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(result).resolves.toMatchObject({ simulated: false, how: 'transfer', payRaw: '4200000' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('payment verification during RPC lag', () => {
  it('waits for transaction details and then confirms the recipient balance change', async () => {
    rpc.getSignaturesForAddress.mockResolvedValue([{ signature: 'second', err: null }])
    const balance = (amount: string) => ({ mint: USDC, owner: skr.payee, uiTokenAmount: { amount } })
    rpc.getTransaction.mockResolvedValueOnce(null).mockResolvedValueOnce({
      slot: 2, meta: { err: null, preTokenBalances: [balance('1500000')], postTokenBalances: [balance('5700000')] },
    })
    expect(await verifyPayment(input)).toMatchObject({ status: 'pending', payeeReceivedRaw: null })
    expect(await verifyPayment(input)).toMatchObject({ status: 'confirmed', payeeReceivedRaw: '4200000' })
  })
  it('still reports an explicit chain failure', async () => {
    rpc.getSignaturesForAddress.mockResolvedValue([{ signature: 'second', err: { InstructionError: [0, 1] } }])
    expect(await verifyPayment(input)).toMatchObject({ status: 'failed' })
  })
})
