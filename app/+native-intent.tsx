export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return /^solana:/i.test(path) ? `/review?link=${encodeURIComponent(path)}` : path
}
