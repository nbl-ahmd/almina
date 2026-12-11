import { requireIdentity } from '../../../../../lib/server/admin/gateway';
import { getWebEnvironment } from '../../../../../lib/server/env';
import { WholesaleManager } from '../../../../../components/admin/wholesale-manager';
export default async function Page(){await requireIdentity(true);return <WholesaleManager shopOrigin={getWebEnvironment().WEB_ORIGIN} />;}
