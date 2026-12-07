import { CategoryPage, categoryMetadata } from '../../../../components/category-page';
import type { SearchParams } from '../../../../components/catalog-list';
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };
export async function generateMetadata({ params, searchParams }: Props) { return categoryMetadata((await params).slug, await searchParams); }
export default async function CategoryRoute({ params, searchParams }: Props) { return <CategoryPage slug={(await params).slug} query={await searchParams} />; }
