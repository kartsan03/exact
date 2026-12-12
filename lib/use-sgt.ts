import { useQuery } from '@tanstack/react-query'
import { flags } from '@/constants/flags'
import { sgt } from './api'

export function useSgt(wallet?: string) {
  return useQuery({
    queryKey: ['sgt', wallet],
    queryFn: () => sgt(wallet!),
    enabled: flags.sgt && !!wallet,
    staleTime: 10 * 60_000,
    retry: false,
  })
}
