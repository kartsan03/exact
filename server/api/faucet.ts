import { faucet } from '../lib/devnet.ts'
import { route, str } from '../lib/http.ts'

export default route('POST', ({ body, ip }) => faucet(str(body.wallet, 'wallet', 64), ip))
