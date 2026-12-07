import { ProductPage, productMetadata } from '../../../../components/product-page';
import type { Query } from '../../../../lib/seo';
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Query> };
export async function generateMetadata({ params, searchParams }: Props) { return productMetadata((await params).slug, await searchParams); }
export default async function Page({ params, searchParams }: Props) { return <ProductPage slug={(await params).slug} query={await searchParams} />; }
