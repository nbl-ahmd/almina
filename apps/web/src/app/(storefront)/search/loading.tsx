import { CatalogLoading } from '../../../components/catalog-loading';
// See offers/loading.tsx: the placeholder has to be as tall as a screen or the footer jumps when results arrive.
export default function Loading() { return <CatalogLoading title="Search" tall />; }
