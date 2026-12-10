import { CatalogLoading } from '../../../components/catalog-loading';
// The page waits for its query before it streams, so this is the first thing a visitor sees. A one-line placeholder left the footer at the top of
// the screen and the products pushed it down (layout shift 0.31 in PageSpeed); the tall grid keeps it below the fold.
export default function Loading() { return <CatalogLoading title="Offers" tall />; }
