/** Quick choices for the rider. They travel inside the delivery note, which staff already read on the order, and always in English
 *  whatever language the shopper uses. */
export const deliveryInstructions = [
  { id: 'bell', note: 'Do not ring the bell', en: 'Don’t ring the bell', ar: 'لا تقرع الجرس' },
  { id: 'call', note: 'Do not call', en: 'Don’t call', ar: 'لا تتصل' },
  { id: 'door', note: 'Leave at the door', en: 'Leave at the door', ar: 'اترك الطلب عند الباب' },
] as const;
export type DeliveryInstruction = typeof deliveryInstructions[number]['id'];

/** Cash has to be handed over, so an order paid in cash is never left at the door. Without a pin, staff must be able to call. */
export function offeredInstructions({ paidOnline, hasPin }: { paidOnline: boolean; hasPin: boolean }) {
  return deliveryInstructions.filter(item => item.id === 'door' ? paidOnline : item.id === 'call' ? hasPin : true);
}
const separator = ' | ';
export function noteWithInstructions(note: string, picked: readonly DeliveryInstruction[], offered: readonly { id: DeliveryInstruction }[]) {
  const chosen = deliveryInstructions.filter(item => picked.includes(item.id) && offered.some(option => option.id === item.id)).map(item => item.note as string);
  return [...chosen, note.trim()].filter(Boolean).join(separator).slice(0, 1000);
}
/** The reverse, for an unfinished order that comes back to the form. */
export function splitInstructions(note: string): { note: string; picked: DeliveryInstruction[] } {
  const picked: DeliveryInstruction[] = [];
  let rest = note;
  for (const item of deliveryInstructions) {
    if (rest !== item.note && !rest.startsWith(item.note + separator)) continue;
    picked.push(item.id); rest = rest.slice(item.note.length + separator.length);
  }
  return { note: rest, picked };
}
