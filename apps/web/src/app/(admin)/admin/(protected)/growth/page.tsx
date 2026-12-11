import { getBanners } from '../../../../../lib/server/catalog';
import { getWebEnvironment } from '../../../../../lib/server/env';
import { requireIdentity } from '../../../../../lib/server/admin/gateway';
import { GrowthManager } from '../../../../../components/admin/growth-manager';
export default async function GrowthPage(){const user=await requireIdentity(true);const artwork=await getBanners().catch(()=>[]);return <GrowthManager metrics={user.owner!==false} artwork={artwork} cloudName={getWebEnvironment().CLOUDINARY_CLOUD_NAME} />;}
