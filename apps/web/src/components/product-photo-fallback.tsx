'use client';
import { useEffect } from 'react';

/** Product photos in grids are plain server-rendered images (no client component per photo). A photo that fails to load
 *  swaps to the "Image unavailable" block that sits beside it. One listener serves the whole page. */
function swap(image: HTMLImageElement) {
  const fallback = image.nextElementSibling;
  if (!(fallback instanceof HTMLElement) || !fallback.hasAttribute('data-photo-fallback')) return;
  image.hidden = true;
  fallback.hidden = false;
}
export function ProductPhotoFallback() {
  useEffect(() => {
    const onError = (event: Event) => { if (event.target instanceof HTMLImageElement && event.target.hasAttribute('data-product-photo')) swap(event.target); };
    // Errors cannot bubble, but they can be captured on the document. Photos that failed before this ran are caught by the scan.
    document.addEventListener('error', onError, true);
    for (const image of document.querySelectorAll<HTMLImageElement>('img[data-product-photo]')) if (image.complete && image.naturalWidth === 0 && image.currentSrc) swap(image);
    return () => document.removeEventListener('error', onError, true);
  }, []);
  return null;
}
