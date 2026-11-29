import type { ComponentProps } from 'react';

/** Checkout opens as a full page load. The security policy is fixed when a document loads, and Google's post-order review
 *  invitation is only allowed in a document opened on checkout, so in-app navigation here would block it. */
export default function CheckoutLink(props: Omit<ComponentProps<'a'>, 'href'>) {
  return <a {...props} href="/checkout" />;
}
