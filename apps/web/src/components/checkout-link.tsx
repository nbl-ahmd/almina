import type { ComponentProps } from 'react';

/** Checkout opens as a full page load. The security policy is fixed when a document loads, and Google's post-order review
 *  invitation is only allowed in a document opened on checkout, so in-app navigation here would block it. */
export default function CheckoutLink({ guest = false, ...props }: Omit<ComponentProps<'a'>, 'href'> & { guest?: boolean }) {
  return <a {...props} href={guest ? "/checkout?guest=1" : "/checkout"} />;
}
