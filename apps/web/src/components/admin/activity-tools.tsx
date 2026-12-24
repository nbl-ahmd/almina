'use client';

import { useEffect, useState } from 'react';
import { ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { buttonVariants } from './shadcn/styles';

export function DownloadCsv({ csv, name }: { csv: string; name: string }) {
  return <button type="button" className={buttonVariants({ variant: 'outline' })} onClick={() => {
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); URL.revokeObjectURL(url);
  }}><ArrowDownTrayIcon className="size-4" aria-hidden="true" />Download CSV</button>;
}

const metrics = [['added', 'Added'], ['edited', 'Edited'], ['changes', 'All work']] as const;
export type ActivityPoint = { label: string; full: string; added: number; edited: number; changes: number };
type Tip = { active?: boolean; payload?: { payload: ActivityPoint }[] };
function ChartTip({ active, payload }: Tip) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return <div className="grid gap-0.5 rounded-lg border border-line bg-ink px-3 py-2 text-xs text-white shadow-pop"><span className="text-white/70">{point.full}</span>
    <strong>{point.added} added</strong><span>{point.edited} edited</span><span>{point.changes} changes in all</span></div>;
}
/** One measure at a time, per UAE day. The table below the chart holds the same numbers. */
export function ActivityChart({ points }: { points: ActivityPoint[] }) {
  const [metric, setMetric] = useState<(typeof metrics)[number][0]>('added');
  const axis = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: '#62626a' } } as const;
  const total = points.reduce((sum, point) => sum + point[metric], 0), name = metrics.find(([key]) => key === metric)![1];
  return <figure className="m-0">
    <div className="mb-3 inline-flex rounded-lg bg-fill p-1" role="group" aria-label="Chart measure">
      {metrics.map(([key, label]) => <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}
        className="h-8 rounded-md px-3.5 text-xs font-medium text-mute aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-card focus-visible:outline-2 focus-visible:outline-ink max-md:min-h-11">{label}</button>)}
    </div>
    <div className="h-48 w-full lg:h-56">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="#e7e7ea" />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axis} width={36} allowDecimals={false} />
          <Tooltip cursor={{ fill: '#f7f7f8' }} content={<ChartTip />} />
          <Bar dataKey={metric} name={name} fill="#55555e" radius={[4, 4, 0, 0]} maxBarSize={24} activeBar={{ fill: '#111114' }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <figcaption className="mt-2 text-xs text-mute" role="status">{metric === 'changes' ? `${total.toLocaleString('en-AE')} changes of any kind` : metric === 'added' ? `${total.toLocaleString('en-AE')} products added` : 'Different products edited on each day'}. The exact numbers are in the table below.</figcaption>
  </figure>;
}

/** The list arrives after the page does, so the browser has nothing to scroll to when a count is selected. */
export function ScrollToChanges() {
  useEffect(() => { if (window.location.hash === '#changes') document.getElementById('changes')?.scrollIntoView(); }, []);
  return null;
}
