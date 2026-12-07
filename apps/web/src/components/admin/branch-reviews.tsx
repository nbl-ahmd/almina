'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { googleReviewLinkSchema, reviewRequestSettingsSchema, type ReviewRequestSettings } from '@almina/contracts';
import { inputClass } from './shadcn/styles';
import { adminRequest } from './controls';
import { Card, buttonVariants } from './ui';

const when = (value: string) => new Intl.DateTimeFormat('en-AE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(value));

/** The Google review link customers of this branch are sent the day after dispatch, and the switch for the whole service. */
export function BranchReviews({ branchId }: { branchId: string }) {
  const [saved, setSaved] = useState<ReviewRequestSettings | null>(null), [failed, setFailed] = useState(false);
  const [url, setUrl] = useState(''), [googleName, setGoogleName] = useState(''), [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  function load(value: ReviewRequestSettings) {
    setSaved(value); setEnabled(value.enabled);
    const row = value.branches.find(branch => branch.branchId === branchId);
    setUrl(row?.url ?? ''); setGoogleName(row?.googleName ?? '');
  }
  useEffect(() => {
    let active = true;
    adminRequest('review-requests').then(value => { if (active) load(reviewRequestSettingsSchema.parse(value)); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!saved) return;
    setError('');
    const link = url.trim();
    if (link && !googleReviewLinkSchema.safeParse(link).success) { setError('Paste the "Ask for reviews" link from Google Business Profile. It starts with https://g.page/ or https://search.google.com/local/writereview.'); return; }
    if (enabled && !link && !saved.fallbackUrl && !saved.branches.some(branch => branch.branchId !== branchId)) { setError('Add a review link before turning review requests on.'); return; }
    const branches = saved.branches.filter(branch => branch.branchId !== branchId);
    if (link) branches.push({ branchId, url: link, googleName: googleName.trim() });
    setBusy(true);
    try {
      load(reviewRequestSettingsSchema.parse(await adminRequest('review-requests', 'PUT', { revision: saved.revision, enabled, branches })));
      toast.success(enabled ? 'Saved. Customers are asked for a review the day after their order is dispatched.' : 'Saved. Review requests are off.');
    } catch {
      setError('Could not save. Someone may have changed these settings at the same time. Reload the page and try again.');
    } finally { setBusy(false); }
  }

  return <Card title="Google review requests" description="The day after an order from this branch is dispatched, the customer gets one email asking for a Google review of this branch.">
    {failed ? <p role="alert" className="m-0 text-[13px] text-bad">Review settings could not load. Reload the page to try again.</p>
      : !saved ? <p role="status" className="m-0 text-[13px] text-mute">Loading…</p>
        : <form onSubmit={save}><fieldset className="m-0 min-w-0 border-0 p-0" disabled={busy}>
          <div className="grid gap-4 [&_label]:grid [&_label]:gap-1.5 [&_label]:text-[13px] [&_label]:font-medium">
            <label htmlFor={'review-url-' + branchId}>Review link for this branch<input id={'review-url-' + branchId} className={inputClass} type="url" inputMode="url" autoComplete="off" maxLength={500} placeholder="https://g.page/r/…/review" value={url} onChange={event => setUrl(event.target.value)} /></label>
            <label htmlFor={'review-name-' + branchId}>Name on Google, if different<input id={'review-name-' + branchId} className={inputClass} maxLength={120} placeholder="For example: Prime Care Pharmacy" value={googleName} onChange={event => setGoogleName(event.target.value)} /></label>
          </div>
          <p className="m-0 mt-2 text-xs leading-5 text-mute">In Google Business Profile, choose <strong>Ask for reviews</strong> and copy the link. {saved.fallbackUrl ? 'If this is empty, the pharmacy-wide review link (Growth → Pharmacy details) is used.' : 'If this is empty, this branch’s customers are not asked.'}</p>
          <details className="mt-4"><summary className="cursor-pointer text-[13px] font-medium">Review requests for all branches: {saved.enabled ? 'on' : 'off'}</summary>
            <label className="mt-3 flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-0.5 size-4" checked={enabled} onChange={event => setEnabled(event.target.checked)} /><span>Ask customers for a Google review the day after dispatch</span></label>
            <p className="m-0 mt-2 text-xs leading-5 text-mute">One email per retail order, at most one every three months per customer. Wholesale, cancelled and unpaid orders are never asked, nor anyone who opted out. Every email has a &ldquo;Don&rsquo;t ask me again&rdquo; link. Only orders dispatched after you turn this on are asked{saved.enabledAt ? ` (on since ${when(saved.enabledAt)})` : ''}.</p>
            {!saved.emailReady ? <p role="status" className="m-0 mt-2 rounded-lg bg-warn-soft px-3 py-2 text-xs leading-5 text-warn">The email service for offers is not set up on the server, so nothing is sent yet even when this is on.</p> : null}
          </details>
          {error ? <p role="alert" className="mt-3 rounded-lg bg-bad-soft px-4 py-3 text-[13px] font-medium text-bad">{error}</p> : null}
          <div className="mt-5 flex justify-end border-t border-line pt-4"><button className={buttonVariants({ variant: 'default' })} disabled={busy}>Save review settings</button></div>
        </fieldset></form>}
  </Card>;
}
