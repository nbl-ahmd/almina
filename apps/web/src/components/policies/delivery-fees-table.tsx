import { rakDeliveryAreas } from '@almina/contracts';
import { emirateLabel, type Locale } from '../../lib/i18n';
import { formatAedMinor, type ShippingPolicy } from '../../lib/policies';

const rak = 'Ras al-Khaimah';
/** Area names are translated for display only; the id stays the key. */
function areaLabel(locale: Locale, id: string) {
  const area = rakDeliveryAreas.find(item => item.id === id);
  return (locale === 'ar' ? area?.aliases.find(alias => /[؀-ۿ]/.test(alias)) : undefined) ?? area?.name ?? id;
}
export function DeliveryFees({ policy, locale }: { policy: ShippingPolicy; locale: Locale }) {
  const ar = locale === 'ar';
  const rakFree = policy.delivery.find(item => item.emirate === rak)?.freeAboveMinor;
  // A zero fee reads as "Free", not as "AED 0.00" beside "Not available".
  const fee = (minor: number) => minor === 0 ? (ar ? 'مجاني' : 'Free') : <bdi>{formatAedMinor(minor)}</bdi>;
  const free = (feeMinor: number, minor: number | undefined) => feeMinor === 0 ? (ar ? 'على كل الطلبات' : 'On every order') : minor === undefined ? (ar ? 'غير متاح' : 'Not available')
    : ar ? <>للطلبات بقيمة <bdi>{formatAedMinor(minor)}</bdi> أو أكثر</> : `On orders of ${formatAedMinor(minor)} or more`;
  return <div className="policy-table" role="region" tabIndex={0} aria-label={ar ? 'رسوم التوصيل' : 'Delivery charges'}><table>
    <thead><tr><th scope="col">{ar ? 'الإمارة' : 'Emirate'}</th><th scope="col">{ar ? 'رسوم التوصيل' : 'Delivery fee'}</th><th scope="col">{ar ? 'التوصيل المجاني' : 'Free delivery'}</th></tr></thead>
    <tbody>
      {policy.delivery.map(rule => <tr key={rule.emirate}><td>{emirateLabel(locale, rule.emirate)}</td><td className="tabular-nums">{fee(rule.feeMinor)}</td><td>{free(rule.feeMinor, rule.freeAboveMinor)}</td></tr>)}
      {(policy.areaFees ?? []).map(rule => <tr key={rule.areaId}><td>{emirateLabel(locale, rak)} · <bdi>{areaLabel(locale, rule.areaId)}</bdi></td><td className="tabular-nums">{fee(rule.feeMinor)}</td><td>{free(rule.feeMinor, rule.freeAboveMinor ?? rakFree)}</td></tr>)}
    </tbody>
  </table></div>;
}
