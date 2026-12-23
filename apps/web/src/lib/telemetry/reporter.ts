import { commerceEvents, type CommerceEvent } from '@almina/contracts/commerce-events';
export type Choice = 'allowed' | 'declined' | 'unset';
// v4: permission now also covers advertising through Meta, named in the question since 23 Dec 2026, so earlier approval is asked again.
export const consentKey = 'almina.optional-usage.v4';
export function createCommerceReporter(options: {
  allowed: () => boolean; /** Whether the shopper gave permission; the counters are anonymous either way. */ consented?: () => boolean; send: (body: { event: CommerceEvent; consent: boolean; campaign?: string }, signal: AbortSignal) => Promise<unknown>; now?: () => number;
}) {
  let enabled = false, minute = -1, sent = 0;
  const active = new Set<AbortController>();
  return {
    enable(value: boolean) {
      enabled = value;
      if (!value) { for (const request of active) request.abort(); active.clear(); }
    },
    record(event: CommerceEvent, campaign?: string) {
      try {
        if (!enabled || !commerceEvents.includes(event) || !options.allowed() || active.size >= 2) return;
        const current = Math.floor((options.now ?? Date.now)() / 60000);
        if (current !== minute) { minute = current; sent = 0; }
        if (sent >= 20) return;
        sent++; const controller = new AbortController(); active.add(controller);
        const timer = setTimeout(() => controller.abort(), 2000);
        // Reporting never blocks a cart/order action, retries, or retains a payload queue.
        void Promise.resolve().then(() => {
          if (controller.signal.aborted || !enabled || !options.allowed()) return;
          return options.send({ event, consent: options.consented?.() ?? true, ...(campaign ? { campaign } : {}) }, controller.signal);
        })
          .catch(() => undefined).finally(() => { clearTimeout(timer); active.delete(controller); });
      } catch { /* Privacy/storage/transport failures cannot affect commerce. */ }
    },
  };
}
