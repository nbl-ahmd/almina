'use client';
import { useEffect } from 'react';
import { reportCrash } from '../lib/analytics/client';

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => { if (!error.digest) reportCrash(error); }, [error]);
  return <html lang="en"><body><main>
    <h1>Unable to load this page</h1>
    <button type="button" onClick={retry}>Try again</button>
  </main></body></html>;
}
