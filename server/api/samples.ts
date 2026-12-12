import { samples } from '../lib/bills.ts'
import { cluster, route } from '../lib/http.ts'

export default route('GET', async ({ query }) => samples(cluster(query.cluster)))
