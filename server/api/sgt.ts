import { route, str } from '../lib/http.ts'
import { checkSgt } from '../lib/sgt.ts'

export default route('GET', ({ query }) => checkSgt(str(query.wallet, 'wallet')))
