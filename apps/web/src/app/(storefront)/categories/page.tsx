import { CategoriesPage, categoriesMetadata } from '../../../components/categories-page';
import type { Query } from '../../../lib/seo';
export async function generateMetadata({ searchParams }: { searchParams: Promise<Query> }) { return categoriesMetadata(await searchParams); }
export default async function CategoriesRoute({ searchParams }: { searchParams: Promise<Query> }) { return <CategoriesPage query={await searchParams} />; }
