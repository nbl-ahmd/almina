import { SavedProducts } from '../../../components/saved-products';
import { getWebEnvironment } from '../../../lib/server/env';
import { getLocale } from '../../../lib/server/i18n';
export const metadata={title:'Saved products',robots:{index:false,follow:false}};
export default async function SavedPage(){return <SavedProducts cloudName={getWebEnvironment().CLOUDINARY_CLOUD_NAME} locale={await getLocale()} />;}
