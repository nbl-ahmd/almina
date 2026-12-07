import Link from './app-link';
import { StorefrontIntro } from './storefront-intro';
import { StructuredData } from './structured-data';
import { CategoryGrid } from './storefront';
import { breadcrumbData, faqData as faqNode, localBranchData, ogImagePath } from '../lib/seo';
import {
  areaBySlug, areaPath, branchBySlug, branchMapsUrl, branchPath, hotelsPath, localAreas, localBranches, otherAreas,
  type LocalArea, type LocalBranch,
} from '../lib/local-seo';
import { getCategories } from '../lib/server/catalog';
import { getPharmacyProfile } from '../lib/server/growth';
import { getWebEnvironment } from '../lib/server/env';
import { metadataFor } from '../lib/server/seo';

export const hubMetadata = () => metadataFor(
  'Pharmacy in Ras Al Khaimah: 4 Branches & Delivery',
  'Al Mina Pharmacy has four branches in Ras Al Khaimah: Al Jazeera Al Hamra, Sheikh Saqr City and Al Hudeeba. Phone numbers, Google Maps directions and delivery help.',
  '/ras-al-khaimah', {}, ogImagePath('ras-al-khaimah'));
export const branchMetadata = (branch: LocalBranch) => metadataFor(
  // The main branch is listed as plain "Al Mina Pharmacy", which the site suffix already says.
  branch.listedName === 'Al Mina Pharmacy' ? `Pharmacy in ${branch.area}, Ras Al Khaimah` : `${branch.listedName}, ${branch.area}`,
  `${branch.listedName} is an Al Mina Pharmacy branch in ${branch.area}, Ras Al Khaimah. Call ${branch.phoneDisplay}, get directions on Google Maps and order pharmacy essentials online.`,
  branchPath(branch), {}, ogImagePath(branch.slug));
export const areaMetadata = (area: LocalArea) => metadataFor(area.title, area.description, areaPath(area), {}, ogImagePath(area.slug));
export const hotelsMetadata = () => metadataFor(
  'Pharmacy Delivery for Hotels & Resorts in Ras Al Khaimah',
  'Guests at hotels and resorts in Al Marjan Island, Al Hamra and Mina Al Arab can ask Al Mina Pharmacy about delivery of skincare, sun care, baby care and health essentials.',
  hotelsPath, {}, ogImagePath('hotels-and-resorts'));

function BranchCard({ branch, link = true }: { branch: LocalBranch; link?: boolean }) {
  return <article className="rounded-2xl border bg-white p-5">
    <h3 className="text-lg">{link ? <Link href={branchPath(branch)}>{branch.listedName}, {branch.area}</Link> : <>{branch.listedName}, {branch.area}</>}</h3>
    <p className="mt-1 text-xs leading-6">Al Mina Pharmacy branch</p>
    <p className="mt-2 text-xs leading-6">{branch.address}</p>
    <a className="inline-flex min-h-11 items-center text-sm font-medium" href={'tel:' + branch.phone}>{branch.phoneDisplay}</a>
    <a className="inline-flex min-h-11 items-center text-xs" href={branchMapsUrl(branch)} target="_blank" rel="noopener noreferrer">Directions and reviews on Google Maps</a>
  </article>;
}
function Faq({ items }: { items: { q: string; a: string }[] }) {
  return <section className="max-w-3xl"><h2 className="mb-4 text-2xl">Questions</h2>{items.map(item => <details key={item.q} className="border-b py-3"><summary className="cursor-pointer py-2 font-medium">{item.q}</summary><p className="mt-3 text-sm leading-7">{item.a}</p></details>)}</section>;
}
const faqData = (items: { q: string; a: string }[]) => faqNode(items.map(item => ({ question: item.q, answer: item.a })));
const crumbs = (origin: string, ...rest: { name: string; path: string }[]) => breadcrumbData(origin, [{ name: 'Home', path: '/' }, { name: 'Ras Al Khaimah', path: '/ras-al-khaimah' }, ...rest]);
const generalFaq = [
  { q: 'Can I order without an account?', a: 'Yes. Guest checkout is available, and the delivery charge and final total are shown before you place an order.' },
  { q: 'How can I get help choosing a product?', a: 'Call or WhatsApp a branch. Always check product packaging and directions before use, and ask a pharmacist for medical advice.' },
];

export async function RasAlKhaimahPage() {
  const [profile, categories] = await Promise.all([getPharmacyProfile(), getCategories()]);
  const origin = getWebEnvironment().WEB_ORIGIN;
  const faq = [
    { q: 'How many Al Mina Pharmacy branches are there in Ras Al Khaimah?', a: 'Four: two in Al Jazeera Al Hamra, one in Sheikh Saqr City and one in Al Hudeeba. Each has its own phone number and Google Maps listing on this page.' },
    { q: 'Can I check delivery before ordering?', a: 'Yes. Enter your delivery address at checkout to review the charge and final total before placing an order. Call a branch if you need help confirming service to your area.' },
    ...generalFaq];
  return <>
    <StorefrontIntro title="Your local online pharmacy in Ras Al Khaimah" description="Four Al Mina Pharmacy branches, from Al Hamra and Al Marjan Island to Sheikh Saqr City and Al Hudeeba, with online ordering for health, skincare and everyday essentials." />
    {localBranches.map(branch => <StructuredData key={branch.slug} data={localBranchData(origin, branch)} />)}
    <StructuredData data={{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Al Mina Pharmacy in Ras Al Khaimah', url: origin + '/ras-al-khaimah', about: { '@id': origin + '/#organization' }, mainEntity: { '@type': 'ItemList', itemListElement: localBranches.map((branch, i) => ({ '@type': 'ListItem', position: i + 1, url: origin + branchPath(branch), name: branch.listedName })) } }} />
    <StructuredData data={crumbs(origin)} />
    <StructuredData data={faqData(faq)} />
    <section><h2 className="mb-4 text-2xl">Our branches</h2><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{localBranches.map(branch => <BranchCard key={branch.slug} branch={branch} />)}</div></section>
    <section><h2 className="mb-4 text-2xl">Areas we serve</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{localAreas.map(area => <li key={area.slug} className="rounded-2xl border bg-white p-5"><Link className="font-medium" href={areaPath(area)}>{area.name}</Link><p className="mt-2 text-xs leading-6">{area.lead}</p></li>)}</ul>
      <p className="mt-4 text-sm leading-7"><Link href={hotelsPath}>Hotels and resorts</Link>: guests at beach resorts and hotels can ask about delivery. We also receive orders from {otherAreas.join(', ')} and nearby neighbourhoods; call a branch to confirm service to your address.</p>
    </section>
    <section className="grid gap-6 rounded-2xl p-5 md:grid-cols-2 md:p-7"><div><h2 className="mb-3 text-2xl">Delivery & collection enquiries</h2>
      <p className="text-sm leading-7">Contact the branch to confirm service to your address. Delivery charges and the final total are shown at checkout. Neighbourhood delivery may be around 30 minutes; confirm the current estimate with the pharmacy. Longer journeys vary by distance and availability.</p>
      {profile.deliveryNote ? <p className="text-sm leading-7">{profile.deliveryNote}</p> : null}
      {profile.deliveryAreas.length ? <ul className="pl-5 text-sm leading-7">{profile.deliveryAreas.map(area => <li key={area.name}>{area.name}{area.eta ? ' — ' + area.eta : ''}</li>)}</ul> : null}
      <Link className="button rounded-full text-sm" href="/contact">Ask about delivery</Link></div>
      <div>{profile.verified ? <><h2 className="mb-3 text-xl">Visit Al Mina Pharmacy</h2><address className="mb-3 text-sm leading-7 not-italic">{profile.address}</address><p className="text-sm">{profile.openingHours}</p><p className="text-xs">Licence: {profile.licence}</p>{profile.whatsapp ? <a className="button button-secondary mt-3 text-sm" href={'https://wa.me/' + profile.whatsapp}>WhatsApp the pharmacy</a> : null}</> : <><h2 className="mb-3 text-xl">Plan your visit</h2><p className="text-sm leading-7">Call your branch for its current opening hours before travelling, or open its Google Maps listing for today’s hours and directions.</p></>}</div></section>
    <section><h2 className="mb-4 text-2xl">Find your everyday care</h2><CategoryGrid categories={categories.slice(0, 8)} /></section>
    <Faq items={faq} />
  </>;
}

export async function BranchPage({ slug }: { slug: string }) {
  const branch = branchBySlug(slug);
  if (!branch) return null;
  const origin = getWebEnvironment().WEB_ORIGIN;
  const areas = localAreas.filter(area => area.branches.includes(branch.slug));
  const faq = [
    { q: `Where is ${branch.listedName} in ${branch.area}?`, a: `${branch.address}. Open the Google Maps listing on this page for directions and today’s opening hours.` },
    { q: `Is ${branch.listedName} part of Al Mina Pharmacy?`, a: `Yes. It is an Al Mina Pharmacy branch and appears on Google Maps as ${branch.listedName}.` },
    ...generalFaq];
  return <>
    <StorefrontIntro title={`${branch.listedName}, ${branch.area}`} description={branch.intro} />
    <StructuredData data={localBranchData(origin, branch)} />
    <StructuredData data={crumbs(origin, { name: `${branch.listedName}, ${branch.area}`, path: branchPath(branch) })} />
    <StructuredData data={faqData(faq)} />
    <section className="grid gap-6 md:grid-cols-2"><div className="rounded-2xl border bg-white p-5"><h2 className="mb-3 text-xl">Contact and directions</h2>
      <address className="mb-2 text-sm leading-7 not-italic">{branch.listedName}<br />{branch.address}</address>
      <a className="inline-flex min-h-11 items-center text-base font-medium" href={'tel:' + branch.phone}>{branch.phoneDisplay}</a><br />
      <a className="button rounded-full text-sm" href={branchMapsUrl(branch)} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
      <p className="mt-3 text-xs leading-6">Opening hours change; the Google Maps listing shows today’s hours.</p></div>
      <div><h2 className="mb-3 text-xl">Areas this branch serves</h2><ul className="pl-5 text-sm leading-7">{branch.serves.map(name => <li key={name}>{name}</li>)}</ul>
        <p className="mt-3 text-sm leading-7">Call the branch to confirm delivery to your address. Delivery charges and the final total are shown at checkout.</p></div></section>
    {areas.length ? <section><h2 className="mb-3 text-xl">Delivery area guides</h2><ul className="pl-5 text-sm leading-7">{areas.map(area => <li key={area.slug}><Link href={areaPath(area)}>{area.title}</Link></li>)}</ul></section> : null}
    <p className="text-sm"><Link href="/ras-al-khaimah">All Al Mina Pharmacy branches in Ras Al Khaimah</Link></p>
    <Faq items={faq} />
  </>;
}

export async function AreaPage({ slug }: { slug: string }) {
  const area = areaBySlug(slug);
  if (!area) return null;
  const origin = getWebEnvironment().WEB_ORIGIN;
  const branches = area.branches.flatMap(id => branchBySlug(id) ?? []);
  return <>
    <StorefrontIntro title={area.title} description={area.lead} />
    <StructuredData data={crumbs(origin, { name: area.name, path: areaPath(area) })} />
    <StructuredData data={faqData(area.faqs)} />
    <StructuredData data={{ '@context': 'https://schema.org', '@type': 'WebPage', name: area.title, url: origin + areaPath(area), about: { '@type': 'Place', name: area.name + ', Ras Al Khaimah' }, mainEntity: branches.map(branch => ({ '@id': `${origin}${branchPath(branch)}#pharmacy` })) }} />
    <section className="max-w-3xl">{area.paragraphs.map(text => <p key={text} className="mb-4 text-sm leading-7">{text}</p>)}<h2 className="mb-2 mt-6 text-xl">Around {area.name}</h2><ul className="pl-5 text-sm leading-7">{area.landmarks.map(item => <li key={item}>{item}</li>)}</ul></section>
    <section><h2 className="mb-4 text-2xl">Closest Al Mina branches</h2><div className="grid gap-3 sm:grid-cols-2">{branches.map(branch => <BranchCard key={branch.slug} branch={branch} />)}</div></section>
    <Faq items={area.faqs} />
    <p className="text-sm"><Link href="/ras-al-khaimah">All branches</Link> · <Link href={hotelsPath}>Hotels and resorts</Link> · <Link href="/products">Shop all products</Link></p>
  </>;
}

export async function HotelsPage() {
  const origin = getWebEnvironment().WEB_ORIGIN;
  const faq = [
    { q: 'Can I order pharmacy products to my hotel or resort in Ras Al Khaimah?', a: 'Call or WhatsApp the closest branch with the hotel name, your name and room details. They confirm whether they can deliver and roughly when. Delivery depends on the address, time and stock.' },
    { q: 'Which resort areas do you serve?', a: 'Guests staying around Al Marjan Island, Al Hamra (including Al Hamra Beach and the Ritz-Carlton Ras Al Khaimah area) and Mina Al Arab are closest to our Al Jazeera Al Hamra branches.' },
    { q: 'Is Al Mina Pharmacy connected to the hotels?', a: 'No. Al Mina Pharmacy is an independent pharmacy. Hotel names are mentioned only to describe where guests are staying.' }];
  return <>
    <StorefrontIntro title="Pharmacy delivery for hotels and resorts in Ras Al Khaimah" description="Sun care, skincare, baby care and health essentials for guests staying at beach resorts and hotels across Ras Al Khaimah." />
    <StructuredData data={crumbs(origin, { name: 'Hotels and resorts', path: hotelsPath })} />
    <StructuredData data={faqData(faq)} />
    <section className="max-w-3xl"><p className="mb-4 text-sm leading-7">Holidays do not pause for sunburn, travel upsets or a forgotten baby product. Al Mina Pharmacy takes enquiries from guests at resorts and hotels around Al Marjan Island, Al Hamra and Mina Al Arab, including the Ritz-Carlton Ras Al Khaimah, Al Hamra Beach, and from city hotels.</p>
      <p className="mb-4 text-sm leading-7">Tell the branch the hotel name, your room or villa details and what you need. They confirm whether they can deliver and roughly when. Delivery charges and the final total are shown at checkout; ask about collection if you prefer to pick up.</p>
      <h2 className="mb-2 mt-6 text-xl">Popular with travellers</h2><ul className="pl-5 text-sm leading-7"><li>Sun protection and after-sun care</li><li>Baby and toddler essentials</li><li>Pain relief, cold and allergy care (ask a pharmacist for advice)</li><li>Skincare, oral care and personal care</li></ul></section>
    <section><h2 className="mb-4 text-2xl">Closest branches for resort areas</h2><div className="grid gap-3 sm:grid-cols-2">{localBranches.slice(0, 2).map(branch => <BranchCard key={branch.slug} branch={branch} />)}</div>
      <p className="mt-4 text-sm leading-7">Area guides: {localAreas.slice(0, 3).map((area, i) => <span key={area.slug}>{i ? ' · ' : ''}<Link href={areaPath(area)}>{area.name}</Link></span>)}</p></section>
    <Faq items={faq} />
  </>;
}
