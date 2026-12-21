'use client';
import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { useAdminPaths } from './paths';
import { Callout } from './ui';

const key = (version: string) => `almina:app-update-dismissed:${version}`;

/** Shown only inside the Android app, when a newer app has been published. It asks once per app start (dismissed for the visit),
 *  and the page it points to explains the update. It never blocks the admin. */
export function AndroidUpdateBanner({ installed, latest }: { installed: string; latest: string }) {
  const { admin } = useAdminPaths();
  const hidden = useSyncExternalStore(
    listener => { window.addEventListener('almina:app-update', listener); return () => window.removeEventListener('almina:app-update', listener); },
    () => { try { return sessionStorage.getItem(key(latest)) === '1'; } catch { return false; } },
    () => false,
  );
  if (hidden) return null;
  return (
    <Callout tone="warning" role="status">
      <p>A new version of the app is available ({latest}; you have {installed}).</p>
      <span className="flex items-center gap-3">
        <Link href={admin('/admin/app')}>Update now</Link>
        <button type="button" className="min-h-11 px-2 text-[13px] underline" onClick={() => { try { sessionStorage.setItem(key(latest), '1'); } catch { /* Shown again next time. */ } window.dispatchEvent(new Event('almina:app-update')); }}>Not now</button>
      </span>
    </Callout>
  );
}
