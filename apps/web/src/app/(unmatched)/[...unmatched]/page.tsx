import { notFound } from 'next/navigation';
// With one root layout per route group there is no app-level not-found, so URLs that match no route end here and render the
// same storefront 404 as before (status 404 from notFound()).
export default function UnmatchedPage() { notFound(); }
