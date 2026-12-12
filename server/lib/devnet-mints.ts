// Public devnet addresses of the test desk, the demo merchant and the test tokens (scripts/devnet-setup.ts, 2026-12-05).
import type { DevnetConfig } from './devnet.ts'

export const DEVNET: DevnetConfig = {
  "desk": "9aXecY89uSUkXnx2UgW95S9fFARF5mXHHTuzrpEnoaKu",
  "merchant": "n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh",
  "tokens": [
    {
      "symbol": "tUSDC",
      "devnetMint": "31fx7keP1xpoc1ArYmgFWRBY7WQ4rYJMnEyKTECKRo21",
      "mainnetMint": "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      "decimals": 6,
      "starter": "15"
    },
    {
      "symbol": "tSKR",
      "devnetMint": "ASeS9KDjCL7jskhivpzzfJf4Sd1oNwJ81MThp4C7wKHw",
      "mainnetMint": "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3",
      "decimals": 6,
      "starter": "5000"
    },
    {
      "symbol": "tBONK",
      "devnetMint": "BgbRTsVmJ7FJTJUTumEix9mgH4Dn7AkqcFRULTHye9q6",
      "mainnetMint": "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      "decimals": 5,
      "starter": "3000000"
    },
    {
      "symbol": "tJUP",
      "devnetMint": "xLzQrVKBrugo1kic2KpwZKVh3fPkUE3cvk8SNCYtLxC",
      "mainnetMint": "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
      "decimals": 6,
      "starter": "60"
    }
  ]
}
