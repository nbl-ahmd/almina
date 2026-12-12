'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { adminRequest } from './controls';
import { useAdminPaths } from './paths';

const field = 'h-11 w-full rounded-lg border-0 bg-fill px-4 text-sm text-ink outline-none placeholder:text-mute focus:bg-white focus:ring-2 focus:ring-ink';
const button = 'h-11 rounded-lg bg-ink px-5 text-sm font-semibold text-white transition hover:bg-ink-2 disabled:opacity-60';
const rule = 'Use at least 12 characters. A passphrase of several words is easiest to remember.';

/** An administrator sets a new password for a team member. The person is signed out everywhere and uses the new one next time. */
export function ResetStaffPassword({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [done, setDone] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (password.length < 12) { setError(rule); return; }
    setBusy(true);
    try { await adminRequest(`auth/users/${id}/password`, 'PUT', { password }); setPassword(''); setOpen(false); setDone(true); router.refresh(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The password could not be changed.'); }
    finally { setBusy(false); }
  }
  if (!open) return <span className="flex flex-wrap items-center gap-2"><button type="button" className="rounded-lg bg-fill px-3 py-2 text-[13px] font-medium text-ink hover:bg-line" onClick={() => { setOpen(true); setDone(false); }}>Set new password</button>{done ? <span role="status" className="text-xs font-medium text-ink">Password changed. {name} is signed out.</span> : null}</span>;
  return <form className="grid min-w-64 gap-2" onSubmit={submit}>
    <label className="grid gap-1 text-[13px] font-medium text-ink">New password for {name}
      <input type="password" autoComplete="new-password" className={field} value={password} onChange={event => setPassword(event.target.value)} minLength={12} maxLength={72} required />
    </label>
    <p className="m-0 text-xs text-mute">{rule} They are signed out of every device.</p>
    {error ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-xs font-medium text-bad">{error}</p> : null}
    <span className="flex gap-2"><button className={button} disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button><button type="button" className="h-11 rounded-lg bg-fill px-4 text-sm font-medium text-ink" onClick={() => { setOpen(false); setPassword(''); setError(''); }}>Cancel</button></span>
  </form>;
}

/** Everyone changes their own password with the current one. All their sessions end, then they sign in again. */
export function ChangeOwnPassword() {
  const { admin: adminHref } = useAdminPaths();
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [again, setAgain] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('');
    if (next.length < 12) { setError(rule); return; }
    if (next !== again) { setError('The two new passwords are not the same.'); return; }
    if (next === current) { setError('Choose a password different from the current one.'); return; }
    setBusy(true);
    try { await adminRequest('auth/password', 'POST', { currentPassword: current, password: next }); window.location.assign(adminHref('/admin/login')); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The password could not be changed. Check the current password.'); setBusy(false); }
  }
  return <form className="grid max-w-sm gap-3" onSubmit={submit} aria-busy={busy}>
    <label className="grid gap-1 text-[13px] font-medium text-ink">Current password<input type="password" autoComplete="current-password" className={field} value={current} onChange={event => setCurrent(event.target.value)} required /></label>
    <label className="grid gap-1 text-[13px] font-medium text-ink">New password<input type="password" autoComplete="new-password" className={field} value={next} onChange={event => setNext(event.target.value)} minLength={12} maxLength={72} required /></label>
    <label className="grid gap-1 text-[13px] font-medium text-ink">New password again<input type="password" autoComplete="new-password" className={field} value={again} onChange={event => setAgain(event.target.value)} minLength={12} maxLength={72} required /></label>
    <p className="m-0 text-xs text-mute">{rule} You are signed out of every device and sign in again with the new password.</p>
    {error ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2 text-xs font-medium text-bad">{error}</p> : null}
    <button className={button} disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
  </form>;
}
