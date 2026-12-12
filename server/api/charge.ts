import { createBill } from '../lib/bills.ts'
import { cluster, route, str } from '../lib/http.ts'

export default route('POST', ({ body }) =>
  createBill({ amount: str(body.amount, 'amount', 20), currency: str(body.currency ?? 'usd', 'currency', 5), recipient: typeof body.recipient === 'string' ? body.recipient : null, cluster: cluster(body.cluster), label: body.label === undefined ? undefined : str(body.label, 'label', 40) }),
)
