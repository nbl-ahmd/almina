'use client';
import { useEffect, useState } from 'react';
import { reportCrash } from '../../lib/analytics/client';

/** The API can take about half a minute to start after a quiet spell. A page that failed on the server is asked for once
 *  more after this delay, and at most once in `quietMs`, so an outage never becomes a reload loop. */
const delayMs = 25_000;
const quietMs = 120_000;
let retriedAt = 0;
const mayRetry = () => Date.now() - retriedAt >= quietMs;

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  // Only server render failures carry a digest; a fault in the browser is left to the button.
  const [waiting, setWaiting] = useState(() => Boolean(error.digest) && mayRetry());
  // A digest means the server failed, and the server has reported it already.
  useEffect(() => { if (!error.digest) reportCrash(error); }, [error]);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => { retriedAt = Date.now(); setWaiting(false); retry(); }, delayMs);
    return () => clearTimeout(timer);
  }, [waiting, retry]);
  return <section className="empty-state">
    <h1>Unable to load this page</h1>
    <p>We could not load the pharmacy right now. Please try again.</p>
    {waiting ? <p role="status">Reconnecting. This page will try again by itself shortly.</p> : null}
    <button type="button" onClick={() => { setWaiting(false); retry(); }}>Try again</button>
  </section>;
}
