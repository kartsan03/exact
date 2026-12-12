import { cluster, route, str } from '../lib/http.ts'
import { sendSigned } from '../lib/pay.ts'

export default route('POST', ({ body }) => sendSigned({ tx: str(body.tx, 'tx', 4000), cluster: cluster(body.cluster) }))
