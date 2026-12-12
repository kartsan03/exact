import { analyze } from '../lib/analyze.ts'
import { cluster, route, str } from '../lib/http.ts'

export default route('POST', ({ body }) =>
  analyze({ link: str(body.link, 'link'), wallet: typeof body.wallet === 'string' ? body.wallet : null, fiat: typeof body.fiat === 'string' ? body.fiat : 'usd', cluster: cluster(body.cluster) }),
)
