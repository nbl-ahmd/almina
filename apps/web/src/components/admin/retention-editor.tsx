'use client';
import { inputClass, buttonVariants } from './shadcn/styles';
import { useEffect, useState, type FormEvent } from 'react';
import { retentionPolicySchema, type RetentionPolicy } from '@almina/contracts';
type Loaded = { policy: RetentionPolicy; ready: boolean | null };
/** Reads the reminder rules, or saves them when given. Only a read reports whether the email provider is connected. */
async function exchange(body?: RetentionPolicy): Promise<Loaded> {
  const response = await fetch('/api/growth/admin/retention', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error(response.status === 409 ? 'Rules changed. Reload before saving.' : 'Unable to load reminder rules.');
  const value = (await response.json() as { data: RetentionPolicy & { deliveryReady?: boolean } }).data;
  return { ready: body ? null : value.deliveryReady === true, policy: retentionPolicySchema.parse(Object.fromEntries(Object.keys(retentionPolicySchema.shape).map(key => [key, value[key as keyof RetentionPolicy]]))) };
}

export function RetentionEditor() {
  const [policy, setPolicy] = useState<RetentionPolicy | null>(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(true), [message, setMessage] = useState('');
  function show(value: Loaded) { if (value.ready !== null) setReady(value.ready); setPolicy(value.policy); }
  async function request(body?: RetentionPolicy) { show(await exchange(body)); }
  // The tab mounts when it is opened, so its rules load straight away.
  useEffect(() => { let active = true; void exchange().then(value => { if (active) show(value); }).catch(error => { if (active) setMessage((error as Error).message); }).finally(() => { if (active) setBusy(false); }); return () => { active = false; }; }, []);
  async function save(event: FormEvent) { event.preventDefault(); if (!policy) return; setBusy(true); try { await request(policy); setMessage('Reminder rules saved. Only requested reminders, and basket emails to customers who chose offer emails, can be delivered.'); } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); } }
  return <section className="mb-4 rounded-xl bg-surface border border-line p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="m-0 mb-1 text-base font-semibold">Requested reminders</h2><p className="m-0 text-sm">Back-in-stock, price-drop, buy-again and saved-basket emails.</p></div><button className={buttonVariants({ variant: 'outline', size: 'sm' })} type="button" disabled={busy} onClick={() => { setBusy(true); void request().catch(error => setMessage(error.message)).finally(() => setBusy(false)); }}>{busy && !policy ? 'Loading…' : policy ? 'Reload reminders' : 'Try again'}</button></div>{message ? <p role="status" className="mt-3 text-sm">{message}</p> : null}{policy ? <form onSubmit={save} className="mt-5 grid gap-4"><p className="text-xs">{ready ? 'Email provider connected.' : 'Email delivery is disconnected. Configure the server email provider before customers can subscribe.'} Medicines and unreviewed products are excluded. Each reminder sends once. Uncertain deliveries are held for review instead of being resent.</p>{([['enabled', 'Enable requested reminders'], ['restock', 'Back-in-stock alerts'], ['priceDrop', 'Price-drop alerts'], ['replenishment', 'Customer-selected buy-again reminders'], ['cartRecovery', 'Saved-basket emails (when requested, or automatic for customers who chose offer emails)']] as const).map(([key, label]) => <label key={key} className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" className="size-5 min-h-0 w-5" checked={policy[key]} onChange={event => setPolicy({ ...policy, [key]: event.target.checked })} />{label}</label>)}<label className="grid max-w-xs gap-1 text-sm">Saved-basket delay (hours)<input className={inputClass} type="number" min={1} max={72} required value={policy.cartDelayHours} onChange={event => setPolicy({ ...policy, cartDelayHours: Number(event.target.value) })} /></label><button disabled={busy} type="submit" className={`${buttonVariants({ variant: 'primary' })} w-fit`}>Save reminder rules</button></form> : null}</section>;
}
