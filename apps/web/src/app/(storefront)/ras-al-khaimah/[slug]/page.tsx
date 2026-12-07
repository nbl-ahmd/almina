import { notFound } from 'next/navigation';
import { AreaPage, BranchPage, areaMetadata, branchMetadata } from '../../../../components/local-pages';
import { areaBySlug, branchBySlug, localAreas, localBranches } from '../../../../lib/local-seo';
// Only the listed branches and areas exist; anything else is a 404, so no thin or arbitrary local pages can be reached.
export const dynamicParams = false;
export function generateStaticParams() { return [...localBranches, ...localAreas].map(item => ({ slug: item.slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const branch = branchBySlug(slug), area = areaBySlug(slug);
  return branch ? branchMetadata(branch) : area ? areaMetadata(area) : { title: 'Page not found' };
}
export default async function LocalSlugPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (branchBySlug(slug)) return <BranchPage slug={slug} />;
  if (areaBySlug(slug)) return <AreaPage slug={slug} />;
  notFound();
}
