import { hasCustomerSessionCookie } from '../../../lib/server/customer-session';
import { AccountLanguage } from '../../../components/account-locale';
import { getLocale } from '../../../lib/server/i18n';
import { headers } from 'next/headers';
import { CustomerAccount } from '../../../components/customer-account';
import { getWebEnvironment } from '../../../lib/server/env';
export async function generateMetadata(){return {title:await getLocale()==='ar'?'حسابك':'Your account',robots:{index:false,follow:false}};}
export default async function AccountPage({searchParams}:{searchParams:Promise<{checkout?:string}>}){const nonce=(await headers()).get('x-nonce')??undefined;return <div className="account-page"><AccountLanguage locale={await getLocale()}><CustomerAccount guest={!await hasCustomerSessionCookie()} checkout={(await searchParams).checkout==='1'} nonce={nonce} cloudName={getWebEnvironment().CLOUDINARY_CLOUD_NAME} /></AccountLanguage></div>;}
