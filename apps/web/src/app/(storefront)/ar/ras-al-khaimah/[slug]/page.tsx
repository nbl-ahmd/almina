import { notFound } from 'next/navigation';
import { AreaPage, BranchPage, areaMetadata, branchMetadata } from '../../../../../components/local-pages';
import { areaBySlug, branchBySlug, localAreas, localBranches } from '../../../../../lib/local-seo';
// Arabic twins of the branch and area pages: the same slugs, and anything else is a 404.
export const dynamicParams = false;
export function generateStaticParams() { return [...localBranches, ...localAreas].map(item => ({ slug: item.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const branch = branchBySlug(slug), area = areaBySlug(slug);
  return branch ? branchMetadata(branch, 'ar') : area ? areaMetadata(area, 'ar') : { title: 'Page not found' };
}
export default async function ArabicLocalSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (branchBySlug(slug)) return <BranchPage slug={slug} locale="ar" />;
  if (areaBySlug(slug)) return <AreaPage slug={slug} locale="ar" />;
  notFound();
}
