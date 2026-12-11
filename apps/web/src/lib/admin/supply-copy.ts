/** The wording staff must pass before money is committed for units that will not be supplied. */
const aed = (minor: number) => `AED ${(minor / 100).toFixed(2)}`;

/** Saving lower quantities. It cannot be undone, so a card refund must also be typed out. */
export function reductionConfirmation({ changes, totalMinor, offMinor, card }: {
  changes: readonly { name: string; from: number; to: number }[]; totalMinor: number; offMinor: number; card: boolean;
}) {
  const refund = card && offMinor > 0, amount = (offMinor / 100).toFixed(2);
  return {
    message: [...changes.map(change => `${change.name}: ${change.from} → ${change.to}`),
      refund ? `${aed(offMinor)} will be refunded to the customer’s card when the order is dispatched.` : card ? `New total ${aed(totalMinor)}. No card refund is due.` : `Collect ${aed(totalMinor)} on delivery.`,
      'This cannot be undone: the quantities cannot be raised again.'].join('\n'),
    action: refund ? `Reduce and refund ${aed(offMinor)}` : 'Reduce quantities',
    danger: refund,
    ...(refund ? { typed: { label: `Type ${amount} to confirm the refund`, matches: (value: string) => value.trim() === amount } } : {}),
  };
}

/** Dispatch is when a pending card refund is actually sent, so the button and the prompt both say so. */
export function dispatchConfirmation(refund: { amountMinor: number; state: string } | undefined) {
  return refund?.state === 'on_dispatch' && refund.amountMinor > 0
    ? { label: `Dispatch and refund ${aed(refund.amountMinor)}`, confirm: `This sends ${aed(refund.amountMinor)} back to the customer’s card for the items not supplied. A refund cannot be taken back.` }
    : { label: 'Dispatch order', confirm: 'Dispatch this order with the entered billing details?' };
}
