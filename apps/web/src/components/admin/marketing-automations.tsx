'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { marketingAutomationsSchema, type MarketingAutomations } from '@almina/contracts';
import { buttonVariants, inputClass, selectClass } from './shadcn/styles';

async function exchange(body?: MarketingAutomations): Promise<MarketingAutomations> {
  const response = await fetch('/api/marketing/automations', { method: body ? 'POST' : 'GET', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error(response.status === 409 ? 'These settings changed elsewhere. Reload the page before saving.' : response.status === 400 ? 'Choose a saved template for each email you switch on.' : 'Automatic emails are unavailable. Try again in a few minutes.');
  return marketingAutomationsSchema.parse((await response.json() as { data: unknown }).data);
}

/** Two emails that send themselves to customers who allow offers. Off until a template is chosen and the switch is on. */
export function MarketingAutomationsPanel({ templates, ready }: { templates: { id: string; name: string }[]; ready: boolean }) {
  const [value, setValue] = useState<MarketingAutomations | null>(null), [message, setMessage] = useState('Loading automatic emails…'), [busy, setBusy] = useState(false);
  useEffect(() => { let active = true; void exchange().then(next => { if (active) { setValue(next); setMessage(''); } }).catch(error => { if (active) setMessage((error as Error).message); }); return () => { active = false; }; }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); if (!value || busy) return; setBusy(true); setMessage('');
    try { setValue(await exchange(value)); setMessage('Automatic emails saved.'); } catch (error) { setMessage((error as Error).message); } finally { setBusy(false); }
  }
  const rows = [['welcome', 'Welcome email', 'Sent once, about an hour after a customer first allows offer emails.'], ['winback', 'We miss you email', 'Sent once to a customer who has not ordered for a while.']] as const;
  return <section className="space-y-4 rounded-xl border border-line bg-surface p-5 md:p-6">
    <h2 className="text-xl">Automatic emails</h2>
    <p className="text-sm">Only customers who allow offer emails receive these. Each one waits at least a week after any other campaign email to that person, and unsubscribes are checked before every send.</p>
    {ready ? null : <p className="rounded-lg bg-warn-soft p-3 text-sm">You can prepare these now. Nothing is sent until email sending is set up.</p>}
    {value ? <form onSubmit={save} className="grid gap-5">{rows.map(([key, title, help]) => <fieldset key={key} className="m-0 grid gap-3 rounded-lg border border-line p-4">
      <legend className="px-1 font-semibold">{title}</legend><p className="m-0 text-sm">{help}</p>
      <label className="grid gap-1.5 text-sm font-medium">Template<select className={selectClass} value={value[key].templateId ?? ''} onChange={event => setValue({ ...value, [key]: { ...value[key], templateId: event.target.value || null, ...(event.target.value ? {} : { enabled: false }) } })}><option value="">Choose a saved template</option>{templates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {key === 'winback' ? <label className="grid gap-1.5 text-sm font-medium">Days without an order<input className={inputClass} type="number" min={30} max={365} required value={value.winback.days} onChange={event => setValue({ ...value, winback: { ...value.winback, days: Number(event.target.value) } })} /></label> : null}
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-4" checked={value[key].enabled} disabled={!value[key].templateId} onChange={event => setValue({ ...value, [key]: { ...value[key], enabled: event.target.checked } })} />Switch on the {title.toLowerCase()}</label>
    </fieldset>)}<button type="submit" className={`${buttonVariants({ variant: 'default' })} justify-self-start`} disabled={busy}>{busy ? 'Saving…' : 'Save automatic emails'}</button></form> : null}
    {message ? <p role="status" className="text-sm">{message}</p> : null}
  </section>;
}
