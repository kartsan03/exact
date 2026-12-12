import { cluster, route, str } from '../lib/http.ts'
import { buildPayment } from '../lib/pay.ts'

export default route('POST', ({ body }) =>
  buildPayment({ link: str(body.link, 'link'), payer: str(body.payer, 'payer', 64), payMint: str(body.payMint, 'payMint', 64), cluster: cluster(body.cluster) }),
)
