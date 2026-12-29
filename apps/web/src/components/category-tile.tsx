import { breakable } from './breakable';
import { CareIcon } from './storefront-icons';
import Image from 'next/image';
import Link from './app-link';
import { categoryHref, type Category } from '../lib/catalog/model';
import { categoryImage } from '../lib/server/catalog';

/** Admin image first (curated, consistent); else an in-stock product photo from the category; else a plain tile with one quiet icon. */
export function CategoryTile({ category, fallback, label }: { category: Category; fallback?: string | undefined; label?: string | undefined }) {
  const curated=categoryImage(category.image,category.cloudinaryImages?.[0]);
  const image=curated!=='/product-placeholder.svg'?curated:fallback;
  return <Link href={categoryHref(category)} className="category-tile">
    <span className={image ? 'category-media' : 'category-media category-media-symbol'}>{image ? <Image src={image} alt="" width={160} height={160} sizes="(max-width:599px) 22vw, 120px" /> : <CareIcon aria-hidden="true" />}</span>
    <span className="category-label">{breakable(label ?? category.name)}</span>
  </Link>;
}
