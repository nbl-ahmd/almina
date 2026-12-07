import type { Metadata } from 'next';
import Link from './app-link';
import { StorefrontIntro } from './storefront-intro';
import { StructuredData } from './structured-data';
import { CategoryGrid } from './storefront';
import { breadcrumbData, faqData as faqNode, localBranchData, ogImagePath } from '../lib/seo';
import {
  arabicLocalPath, areaBySlug, areaPath, branchBySlug, branchMapsUrl, branchPath, hotelsPath, localAreas, localBranches, otherAreas, otherAreasAr,
  type LocalArea, type LocalBranch,
} from '../lib/local-seo';
import { getCategories } from '../lib/server/catalog';
import { getPharmacyProfile } from '../lib/server/growth';
import { getWebEnvironment } from '../lib/server/env';
import { metadataFor } from '../lib/server/seo';

/** Language of a local page. Each page exists at its English address and at the same address under /ar. */
export type LocalLocale = 'en' | 'ar';
type Faq = { q: string; a: string };
const brandAr = 'صيدلية الميناء';
const href = (path: string, locale: LocalLocale) => locale === 'ar' ? arabicLocalPath(path) : path;
const isMain = (branch: LocalBranch) => branch.listedName === 'Al Mina Pharmacy';
const branchName = (branch: LocalBranch, locale: LocalLocale) => locale === 'ar' ? branch.ar.name : branch.listedName;
const branchArea = (branch: LocalBranch, locale: LocalLocale) => locale === 'ar' ? branch.ar.area : branch.area;
const areaCopy = (area: LocalArea, locale: LocalLocale) => locale === 'ar' ? area.ar : area;

/** Each page names its other-language twin (hreflang both ways); English is the default. Arabic pages carry an Arabic site
 *  suffix and Open Graph locale instead of the English ones the shared helper sets. */
function localMetadata(locale: LocalLocale, title: string, description: string, path: string, og: string): Metadata {
  const metadata = metadataFor(title, description, href(path, locale), {}, ogImagePath(og));
  const alternates = { ...metadata.alternates, languages: { 'en-AE': path, 'ar-AE': arabicLocalPath(path), 'x-default': path } };
  if (locale === 'en') return { ...metadata, alternates };
  const full = `${title} | ${brandAr}`;
  return { ...metadata, title: { absolute: full }, alternates, openGraph: { ...metadata.openGraph, title: full, locale: 'ar_AE' }, twitter: { ...metadata.twitter, title: full } };
}

export const hubMetadata = (locale: LocalLocale = 'en') => locale === 'ar'
  ? localMetadata('ar', 'صيدلية في رأس الخيمة: 4 فروع وتوصيل',
    'لصيدلية الميناء أربعة فروع في رأس الخيمة: الجزيرة الحمراء ومدينة الشيخ صقر والحديبة. أرقام الهواتف والاتجاهات على خرائط Google والمساعدة في التوصيل.',
    '/ras-al-khaimah', 'ras-al-khaimah')
  : localMetadata('en', 'Pharmacy in Ras Al Khaimah: 4 Branches & Delivery',
    'Al Mina Pharmacy has four branches in Ras Al Khaimah: Al Jazeera Al Hamra, Sheikh Saqr City and Al Hudeeba. Phone numbers, Google Maps directions and delivery help.',
    '/ras-al-khaimah', 'ras-al-khaimah');
export const branchMetadata = (branch: LocalBranch, locale: LocalLocale = 'en') => locale === 'ar'
  ? localMetadata('ar', isMain(branch) ? `صيدلية في ${branch.ar.area}، رأس الخيمة` : `${branch.ar.name}، ${branch.ar.area}`,
    `${isMain(branch) ? 'فرع صيدلية الميناء' : `${branch.ar.name}، فرع صيدلية الميناء،`} في ${branch.ar.area}، رأس الخيمة. اتصل على ${branch.phoneDisplay}، واحصل على الاتجاهات عبر خرائط Google، واطلب احتياجاتك من الصيدلية عبر الإنترنت.`,
    branchPath(branch), branch.slug)
  : localMetadata('en',
    // The main branch is listed as plain "Al Mina Pharmacy", which the site suffix already says.
    isMain(branch) ? `Pharmacy in ${branch.area}, Ras Al Khaimah` : `${branch.listedName}, ${branch.area}`,
    `${branch.listedName} is an Al Mina Pharmacy branch in ${branch.area}, Ras Al Khaimah. Call ${branch.phoneDisplay}, get directions on Google Maps and order pharmacy essentials online.`,
    branchPath(branch), branch.slug);
export const areaMetadata = (area: LocalArea, locale: LocalLocale = 'en') => {
  const copy = areaCopy(area, locale);
  return localMetadata(locale, copy.title, copy.description, areaPath(area), area.slug);
};
export const hotelsMetadata = (locale: LocalLocale = 'en') => locale === 'ar'
  ? localMetadata('ar', 'توصيل الصيدلية إلى الفنادق والمنتجعات في رأس الخيمة',
    'يمكن لضيوف الفنادق والمنتجعات في جزيرة المرجان والحمراء وميناء العرب سؤال صيدلية الميناء عن توصيل منتجات العناية بالبشرة والوقاية من الشمس والأطفال والاحتياجات الصحية.',
    hotelsPath, 'hotels-and-resorts')
  : localMetadata('en', 'Pharmacy Delivery for Hotels & Resorts in Ras Al Khaimah',
    'Guests at hotels and resorts in Al Marjan Island, Al Hamra and Mina Al Arab can ask Al Mina Pharmacy about delivery of skincare, sun care, baby care and health essentials.',
    hotelsPath, 'hotels-and-resorts');

const words = {
  en: {
    home: 'Home', region: 'Ras Al Khaimah', branchOf: 'Al Mina Pharmacy branch', mapsCard: 'Directions and reviews on Google Maps', questions: 'Questions',
    hotels: 'Hotels and resorts', allBranches: 'All branches', shopAll: 'Shop all products',
  },
  ar: {
    home: 'الرئيسية', region: 'رأس الخيمة', branchOf: 'فرع من فروع صيدلية الميناء', mapsCard: 'الاتجاهات والتقييمات على خرائط Google', questions: 'أسئلة شائعة',
    hotels: 'الفنادق والمنتجعات', allBranches: 'جميع الفروع', shopAll: 'تسوّق جميع المنتجات',
  },
} as const;
const generalFaq: Record<LocalLocale, Faq[]> = {
  en: [
    { q: 'Can I order without an account?', a: 'Yes. Guest checkout is available, and the delivery charge and final total are shown before you place an order.' },
    { q: 'How can I get help choosing a product?', a: 'Call or WhatsApp a branch. Always check product packaging and directions before use, and ask a pharmacist for medical advice.' }],
  ar: [
    { q: 'هل يمكنني الطلب دون حساب؟', a: 'نعم. يمكنك الطلب كضيف، وتظهر رسوم التوصيل والمبلغ الإجمالي النهائي قبل تأكيد الطلب.' },
    { q: 'كيف أحصل على مساعدة في اختيار منتج؟', a: 'اتصل بأحد الفروع أو راسله عبر واتساب. اقرأ دائمًا عبوة المنتج وطريقة الاستعمال قبل الاستخدام، واستشر الصيدلي للحصول على نصيحة طبية.' }],
};

/** Phone numbers keep their digit order inside right-to-left text. */
const Phone = ({ branch, className }: { branch: LocalBranch; className: string }) =>
  <a className={className} href={'tel:' + branch.phone}><bdi dir="ltr">{branch.phoneDisplay}</bdi></a>;

function BranchCard({ branch, locale, link = true }: { branch: LocalBranch; locale: LocalLocale; link?: boolean }) {
  const title = `${branchName(branch, locale)}${locale === 'ar' ? '، ' : ', '}${branchArea(branch, locale)}`;
  return <article className="rounded-2xl border bg-white p-5">
    <h3 className="text-lg">{link ? <Link href={href(branchPath(branch), locale)}>{title}</Link> : title}</h3>
    <p className="mt-1 text-xs leading-6">{words[locale].branchOf}</p>
    <p className="mt-2 text-xs leading-6">{locale === 'ar' ? branch.ar.address : branch.address}</p>
    <Phone branch={branch} className="inline-flex min-h-11 items-center text-sm font-medium" />
    <a className="inline-flex min-h-11 items-center text-xs" href={branchMapsUrl(branch)} target="_blank" rel="noopener noreferrer">{words[locale].mapsCard}</a>
  </article>;
}
function FaqList({ items, locale }: { items: Faq[]; locale: LocalLocale }) {
  return <section className="max-w-3xl"><h2 className="mb-4 text-2xl">{words[locale].questions}</h2>{items.map(item => <details key={item.q} className="border-b py-3"><summary className="cursor-pointer py-2 font-medium">{item.q}</summary><p className="mt-3 text-sm leading-7">{item.a}</p></details>)}</section>;
}
const faqData = (items: Faq[]) => faqNode(items.map(item => ({ question: item.q, answer: item.a })));
const crumbs = (origin: string, locale: LocalLocale, ...rest: { name: string; path: string }[]) => breadcrumbData(origin,
  [{ name: words[locale].home, path: '/' }, { name: words[locale].region, path: href('/ras-al-khaimah', locale) }, ...rest.map(item => ({ ...item, path: href(item.path, locale) }))]);
/** Arabic pages point at the branch entities the English pages define, instead of describing each branch a second time. */
const arabicPage = (origin: string, type: string, name: string, path: string, extra: Record<string, unknown> = {}) =>
  ({ '@context': 'https://schema.org', '@type': type, name, url: origin + arabicLocalPath(path), inLanguage: 'ar-AE', ...extra });
const pharmacyRef = (origin: string, branch: LocalBranch) => ({ '@id': `${origin}${branchPath(branch)}#pharmacy` });

export async function RasAlKhaimahPage({ locale = 'en' }: { locale?: LocalLocale } = {}) {
  const [profile, categories] = await Promise.all([getPharmacyProfile(), getCategories()]);
  const origin = getWebEnvironment().WEB_ORIGIN, ar = locale === 'ar';
  const faq: Faq[] = ar ? [
    { q: 'كم عدد فروع صيدلية الميناء في رأس الخيمة؟', a: 'أربعة: فرعان في الجزيرة الحمراء، وفرع في مدينة الشيخ صقر، وفرع في الحديبة. لكل فرع رقم هاتف وصفحة على خرائط Google في هذه الصفحة.' },
    { q: 'هل يمكنني التأكد من التوصيل قبل الطلب؟', a: 'نعم. أدخل عنوان التوصيل عند إتمام الطلب لمراجعة الرسوم والمبلغ الإجمالي النهائي قبل تأكيد الطلب. اتصل بأحد الفروع إذا احتجت مساعدة في التأكد من التوصيل إلى منطقتك.' },
    ...generalFaq.ar] : [
    { q: 'How many Al Mina Pharmacy branches are there in Ras Al Khaimah?', a: 'Four: two in Al Jazeera Al Hamra, one in Sheikh Saqr City and one in Al Hudeeba. Each has its own phone number and Google Maps listing on this page.' },
    { q: 'Can I check delivery before ordering?', a: 'Yes. Enter your delivery address at checkout to review the charge and final total before placing an order. Call a branch if you need help confirming service to your area.' },
    ...generalFaq.en];
  const list = { '@type': 'ItemList', itemListElement: localBranches.map((branch, i) => ({ '@type': 'ListItem', position: i + 1, url: origin + href(branchPath(branch), locale), name: branch.listedName })) };
  return <>
    {ar ? <StorefrontIntro title="صيدليتك المحلية على الإنترنت في رأس الخيمة" description="أربعة فروع لصيدلية الميناء، من الحمراء وجزيرة المرجان إلى مدينة الشيخ صقر والحديبة، مع الطلب عبر الإنترنت لمنتجات الصحة والعناية بالبشرة والاحتياجات اليومية." />
      : <StorefrontIntro title="Your local online pharmacy in Ras Al Khaimah" description="Four Al Mina Pharmacy branches, from Al Hamra and Al Marjan Island to Sheikh Saqr City and Al Hudeeba, with online ordering for health, skincare and everyday essentials." />}
    {ar ? null : localBranches.map(branch => <StructuredData key={branch.slug} data={localBranchData(origin, branch)} />)}
    <StructuredData data={ar
      ? arabicPage(origin, 'CollectionPage', 'صيدلية الميناء في رأس الخيمة', '/ras-al-khaimah', { about: { '@id': origin + '/#organization' }, mainEntity: list })
      : { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Al Mina Pharmacy in Ras Al Khaimah', url: origin + '/ras-al-khaimah', about: { '@id': origin + '/#organization' }, mainEntity: list }} />
    <StructuredData data={crumbs(origin, locale)} />
    <StructuredData data={faqData(faq)} />
    <section><h2 className="mb-4 text-2xl">{ar ? 'فروعنا' : 'Our branches'}</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{localBranches.map(branch => <BranchCard key={branch.slug} branch={branch} locale={locale} />)}</div></section>
    <section><h2 className="mb-4 text-2xl">{ar ? 'المناطق التي نخدمها' : 'Areas we serve'}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{localAreas.map(area => <li key={area.slug} className="rounded-2xl border bg-white p-5"><Link className="font-medium" href={href(areaPath(area), locale)}>{areaCopy(area, locale).name}</Link><p className="mt-2 text-xs leading-6">{areaCopy(area, locale).lead}</p></li>)}</ul>
      {ar ? <p className="mt-4 text-sm leading-7"><Link href={href(hotelsPath, locale)}>الفنادق والمنتجعات</Link>: يمكن لضيوف المنتجعات الشاطئية والفنادق السؤال عن التوصيل. نستقبل الطلبات أيضًا من {otherAreasAr.join('، ')} والأحياء القريبة؛ اتصل بأحد الفروع للتأكد من التوصيل إلى عنوانك.</p>
        : <p className="mt-4 text-sm leading-7"><Link href={hotelsPath}>Hotels and resorts</Link>: guests at beach resorts and hotels can ask about delivery. We also receive orders from {otherAreas.join(', ')} and nearby neighbourhoods; call a branch to confirm service to your address.</p>}
    </section>
    <section className="grid gap-6 rounded-2xl p-5 md:grid-cols-2 md:p-7"><div><h2 className="mb-3 text-2xl">{ar ? 'استفسارات التوصيل والاستلام' : 'Delivery & collection enquiries'}</h2>
      <p className="text-sm leading-7">{ar ? 'تواصل مع الفرع للتأكد من التوصيل إلى عنوانك. تظهر رسوم التوصيل والمبلغ الإجمالي النهائي عند إتمام الطلب. قد يستغرق التوصيل داخل الحي نحو 30 دقيقة؛ تأكد من الوقت المتوقع الحالي مع الصيدلية. يختلف وقت التوصيل للمسافات الأطول حسب البعد والتوفر.'
        : 'Contact the branch to confirm service to your address. Delivery charges and the final total are shown at checkout. Neighbourhood delivery may be around 30 minutes; confirm the current estimate with the pharmacy. Longer journeys vary by distance and availability.'}</p>
      {/* Staff-written delivery details stay in the language staff wrote them in. */}
      {profile.deliveryNote ? <p className="text-sm leading-7">{profile.deliveryNote}</p> : null}
      {profile.deliveryAreas.length ? <ul className="pl-5 text-sm leading-7">{profile.deliveryAreas.map(area => <li key={area.name}>{area.name}{area.eta ? ' — ' + area.eta : ''}</li>)}</ul> : null}
      <Link className="button rounded-full text-sm" href="/contact">{ar ? 'اسأل عن التوصيل' : 'Ask about delivery'}</Link></div>
      <div>{profile.verified ? <><h2 className="mb-3 text-xl">{ar ? 'زُر صيدلية الميناء' : 'Visit Al Mina Pharmacy'}</h2><address className="mb-3 text-sm leading-7 not-italic">{profile.address}</address><p className="text-sm">{profile.openingHours}</p><p className="text-xs">{ar ? 'الترخيص: ' : 'Licence: '}{profile.licence}</p>{profile.whatsapp ? <a className="button button-secondary mt-3 text-sm" href={'https://wa.me/' + profile.whatsapp}>{ar ? 'راسل الصيدلية عبر واتساب' : 'WhatsApp the pharmacy'}</a> : null}</>
        : <><h2 className="mb-3 text-xl">{ar ? 'خطّط لزيارتك' : 'Plan your visit'}</h2><p className="text-sm leading-7">{ar ? 'اتصل بفرعك لمعرفة ساعات العمل الحالية قبل التوجه إليه، أو افتح صفحته على خرائط Google لمعرفة ساعات اليوم والاتجاهات.' : 'Call your branch for its current opening hours before travelling, or open its Google Maps listing for today’s hours and directions.'}</p></>}</div></section>
    <section><h2 className="mb-4 text-2xl">{ar ? 'اعثر على احتياجاتك اليومية' : 'Find your everyday care'}</h2><CategoryGrid categories={categories.slice(0, 8)} /></section>
    <FaqList items={faq} locale={locale} />
  </>;
}

export async function BranchPage({ slug, locale = 'en' }: { slug: string; locale?: LocalLocale }) {
  const branch = branchBySlug(slug);
  if (!branch) return null;
  const origin = getWebEnvironment().WEB_ORIGIN, ar = locale === 'ar';
  const name = branchName(branch, locale), area = branchArea(branch, locale);
  const areas = localAreas.filter(item => item.branches.includes(branch.slug));
  const faq: Faq[] = ar ? [
    { q: `أين يقع ${name} في ${area}؟`, a: `${branch.ar.address}. افتح صفحة الفرع على خرائط Google من هذه الصفحة للاتجاهات وساعات العمل اليوم.` },
    // The main branch carries the pharmacy's own name, so "is it part of Al Mina Pharmacy" has nothing to answer.
    ...(isMain(branch) ? [] : [{ q: `هل ${name} جزء من صيدلية الميناء؟`, a: `نعم. إنه فرع من فروع صيدلية الميناء ويظهر على خرائط Google باسم ${branch.listedName}.` }]),
    ...generalFaq.ar] : [
    { q: `Where is ${branch.listedName} in ${branch.area}?`, a: `${branch.address}. Open the Google Maps listing on this page for directions and today’s opening hours.` },
    { q: `Is ${branch.listedName} part of Al Mina Pharmacy?`, a: `Yes. It is an Al Mina Pharmacy branch and appears on Google Maps as ${branch.listedName}.` },
    ...generalFaq.en];
  const title = ar ? `${name}، ${area}` : `${name}, ${area}`;
  return <>
    <StorefrontIntro title={title} description={ar ? branch.ar.intro : branch.intro} />
    <StructuredData data={ar ? arabicPage(origin, 'WebPage', title, branchPath(branch), { about: pharmacyRef(origin, branch) }) : localBranchData(origin, branch)} />
    <StructuredData data={crumbs(origin, locale, { name: title, path: branchPath(branch) })} />
    <StructuredData data={faqData(faq)} />
    <section className="grid gap-6 md:grid-cols-2"><div className="rounded-2xl border bg-white p-5"><h2 className="mb-3 text-xl">{ar ? 'التواصل والاتجاهات' : 'Contact and directions'}</h2>
      <address className="mb-2 text-sm leading-7 not-italic">{name}<br />{ar ? branch.ar.address : branch.address}</address>
      <Phone branch={branch} className="inline-flex min-h-11 items-center text-base font-medium" /><br />
      <a className="button rounded-full text-sm" href={branchMapsUrl(branch)} target="_blank" rel="noopener noreferrer">{ar ? 'افتح في خرائط Google' : 'Open in Google Maps'}</a>
      <p className="mt-3 text-xs leading-6">{ar ? 'تتغير ساعات العمل؛ تعرض صفحة الفرع على خرائط Google ساعات اليوم.' : 'Opening hours change; the Google Maps listing shows today’s hours.'}</p></div>
      <div><h2 className="mb-3 text-xl">{ar ? 'المناطق التي يخدمها هذا الفرع' : 'Areas this branch serves'}</h2><ul className="ps-5 text-sm leading-7">{(ar ? branch.ar.serves : branch.serves).map(item => <li key={item}>{item}</li>)}</ul>
        <p className="mt-3 text-sm leading-7">{ar ? 'اتصل بالفرع للتأكد من التوصيل إلى عنوانك. تظهر رسوم التوصيل والمبلغ الإجمالي النهائي عند إتمام الطلب.' : 'Call the branch to confirm delivery to your address. Delivery charges and the final total are shown at checkout.'}</p></div></section>
    {areas.length ? <section><h2 className="mb-3 text-xl">{ar ? 'أدلة مناطق التوصيل' : 'Delivery area guides'}</h2><ul className="ps-5 text-sm leading-7">{areas.map(item => <li key={item.slug}><Link href={href(areaPath(item), locale)}>{areaCopy(item, locale).title}</Link></li>)}</ul></section> : null}
    <p className="text-sm"><Link href={href('/ras-al-khaimah', locale)}>{ar ? 'جميع فروع صيدلية الميناء في رأس الخيمة' : 'All Al Mina Pharmacy branches in Ras Al Khaimah'}</Link></p>
    <FaqList items={faq} locale={locale} />
  </>;
}

export async function AreaPage({ slug, locale = 'en' }: { slug: string; locale?: LocalLocale }) {
  const area = areaBySlug(slug);
  if (!area) return null;
  const origin = getWebEnvironment().WEB_ORIGIN, ar = locale === 'ar', copy = areaCopy(area, locale);
  const branches = area.branches.flatMap(id => branchBySlug(id) ?? []);
  const page = ar
    ? arabicPage(origin, 'WebPage', copy.title, areaPath(area), { about: { '@type': 'Place', name: copy.name + '، رأس الخيمة' }, mainEntity: branches.map(branch => pharmacyRef(origin, branch)) })
    : { '@context': 'https://schema.org', '@type': 'WebPage', name: area.title, url: origin + areaPath(area), about: { '@type': 'Place', name: area.name + ', Ras Al Khaimah' }, mainEntity: branches.map(branch => pharmacyRef(origin, branch)) };
  return <>
    <StorefrontIntro title={copy.title} description={copy.lead} />
    <StructuredData data={crumbs(origin, locale, { name: copy.name, path: areaPath(area) })} />
    <StructuredData data={faqData(copy.faqs)} />
    <StructuredData data={page} />
    <section className="max-w-3xl">{copy.paragraphs.map(text => <p key={text} className="mb-4 text-sm leading-7">{text}</p>)}<h2 className="mb-2 mt-6 text-xl">{ar ? `حول ${copy.name}` : `Around ${area.name}`}</h2><ul className="ps-5 text-sm leading-7">{copy.landmarks.map(item => <li key={item}>{item}</li>)}</ul></section>
    <section><h2 className="mb-4 text-2xl">{ar ? 'أقرب فروع صيدلية الميناء' : 'Closest Al Mina branches'}</h2><div className="grid gap-3 sm:grid-cols-2">{branches.map(branch => <BranchCard key={branch.slug} branch={branch} locale={locale} />)}</div></section>
    <FaqList items={copy.faqs} locale={locale} />
    <p className="text-sm"><Link href={href('/ras-al-khaimah', locale)}>{words[locale].allBranches}</Link> · <Link href={href(hotelsPath, locale)}>{words[locale].hotels}</Link> · <Link href="/products">{words[locale].shopAll}</Link></p>
  </>;
}

export async function HotelsPage({ locale = 'en' }: { locale?: LocalLocale } = {}) {
  const origin = getWebEnvironment().WEB_ORIGIN, ar = locale === 'ar';
  const faq: Faq[] = ar ? [
    { q: 'هل يمكنني طلب منتجات الصيدلية إلى فندقي أو منتجعي في رأس الخيمة؟', a: 'اتصل بأقرب فرع أو راسله عبر واتساب وأخبره باسم الفندق واسمك ورقم غرفتك. سيؤكد لك إن كان التوصيل ممكنًا وموعده التقريبي. يعتمد التوصيل على العنوان والوقت وتوفّر المنتجات.' },
    { q: 'ما مناطق المنتجعات التي تخدمونها؟', a: 'الضيوف المقيمون في جزيرة المرجان والحمراء (بما فيها الحمراء بيتش ومنطقة ريتز كارلتون رأس الخيمة) وميناء العرب هم الأقرب إلى فرعَينا في الجزيرة الحمراء.' },
    { q: 'هل لصيدلية الميناء صلة بالفنادق؟', a: 'لا. صيدلية الميناء صيدلية مستقلة، وأسماء الفنادق مذكورة فقط لتوضيح أماكن إقامة الضيوف.' }] : [
    { q: 'Can I order pharmacy products to my hotel or resort in Ras Al Khaimah?', a: 'Call or WhatsApp the closest branch with the hotel name, your name and room details. They confirm whether they can deliver and roughly when. Delivery depends on the address, time and stock.' },
    { q: 'Which resort areas do you serve?', a: 'Guests staying around Al Marjan Island, Al Hamra (including Al Hamra Beach and the Ritz-Carlton Ras Al Khaimah area) and Mina Al Arab are closest to our Al Jazeera Al Hamra branches.' },
    { q: 'Is Al Mina Pharmacy connected to the hotels?', a: 'No. Al Mina Pharmacy is an independent pharmacy. Hotel names are mentioned only to describe where guests are staying.' }];
  const travellers = ar
    ? ['الوقاية من الشمس والعناية بعد التعرض لها', 'مستلزمات الرضّع والأطفال الصغار', 'مسكنات الألم وعلاج البرد والحساسية (استشر الصيدلي)', 'العناية بالبشرة والفم والعناية الشخصية']
    : ['Sun protection and after-sun care', 'Baby and toddler essentials', 'Pain relief, cold and allergy care (ask a pharmacist for advice)', 'Skincare, oral care and personal care'];
  return <>
    {ar ? <StorefrontIntro title="توصيل الصيدلية إلى الفنادق والمنتجعات في رأس الخيمة" description="منتجات الوقاية من الشمس والعناية بالبشرة والأطفال والاحتياجات الصحية لضيوف المنتجعات الشاطئية والفنادق في أنحاء رأس الخيمة." />
      : <StorefrontIntro title="Pharmacy delivery for hotels and resorts in Ras Al Khaimah" description="Sun care, skincare, baby care and health essentials for guests staying at beach resorts and hotels across Ras Al Khaimah." />}
    <StructuredData data={crumbs(origin, locale, { name: words[locale].hotels, path: hotelsPath })} />
    <StructuredData data={faqData(faq)} />
    {ar ? <section className="max-w-3xl"><p className="mb-4 text-sm leading-7">لا تتوقف الإجازات بسبب حروق الشمس أو اضطرابات السفر أو منتج نسيته للطفل. تستقبل صيدلية الميناء استفسارات ضيوف المنتجعات والفنادق في جزيرة المرجان والحمراء وميناء العرب، ومنها ريتز كارلتون رأس الخيمة والحمراء بيتش، وكذلك من فنادق المدينة.</p>
      <p className="mb-4 text-sm leading-7">أخبر الفرع باسم الفندق ورقم غرفتك أو فيلتك وما تحتاج إليه. سيؤكد لك الفرع إن كان التوصيل ممكنًا وموعده التقريبي. تظهر رسوم التوصيل والمبلغ الإجمالي النهائي عند إتمام الطلب، ويمكنك السؤال عن الاستلام من الفرع إن كنت تفضّل ذلك.</p>
      <h2 className="mb-2 mt-6 text-xl">منتجات يطلبها المسافرون كثيرًا</h2><ul className="ps-5 text-sm leading-7">{travellers.map(item => <li key={item}>{item}</li>)}</ul></section>
      : <section className="max-w-3xl"><p className="mb-4 text-sm leading-7">Holidays do not pause for sunburn, travel upsets or a forgotten baby product. Al Mina Pharmacy takes enquiries from guests at resorts and hotels around Al Marjan Island, Al Hamra and Mina Al Arab, including the Ritz-Carlton Ras Al Khaimah, Al Hamra Beach, and from city hotels.</p>
        <p className="mb-4 text-sm leading-7">Tell the branch the hotel name, your room or villa details and what you need. They confirm whether they can deliver and roughly when. Delivery charges and the final total are shown at checkout; ask about collection if you prefer to pick up.</p>
        <h2 className="mb-2 mt-6 text-xl">Popular with travellers</h2><ul className="pl-5 text-sm leading-7">{travellers.map(item => <li key={item}>{item}</li>)}</ul></section>}
    <section><h2 className="mb-4 text-2xl">{ar ? 'أقرب الفروع لمناطق المنتجعات' : 'Closest branches for resort areas'}</h2><div className="grid gap-3 sm:grid-cols-2">{localBranches.slice(0, 2).map(branch => <BranchCard key={branch.slug} branch={branch} locale={locale} />)}</div>
      <p className="mt-4 text-sm leading-7">{ar ? 'أدلة المناطق: ' : 'Area guides: '}{localAreas.slice(0, 3).map((area, i) => <span key={area.slug}>{i ? ' · ' : ''}<Link href={href(areaPath(area), locale)}>{areaCopy(area, locale).name}</Link></span>)}</p></section>
    <FaqList items={faq} locale={locale} />
  </>;
}
