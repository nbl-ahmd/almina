/** A short pop-up message for the shop (errors and information). The toast library is fetched only when needed; the
 *  `ShopToaster` mounted by the layout shows it. */
export async function notify(message: string, kind: 'error' | 'info' | 'success' = 'error', action?: { label: string; onClick: () => void }) {
  const { toast } = await import('sonner');
  // The same words replace their earlier toast instead of stacking.
  toast[kind](message, { id: message, ...(action ? { action, duration: 8000 } : {}) });
}
