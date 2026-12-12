import { cluster, route, str } from '../lib/http.ts'
import { verifyPayment } from '../lib/pay.ts'

export default route('POST', ({ body }) => verifyPayment({ link: str(body.link, 'link'), cluster: cluster(body.cluster) }))
