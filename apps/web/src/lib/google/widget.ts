/** Pages that show the Merchant store widget. The proxy lets only these (and checkout) frame Google. No imports here: the
 *  widget is part of every storefront page. */
export const merchantWidgetPaths: readonly string[] = ['/', '/categories', '/brands'];

/** The security policy is fixed when a document loads, so after in-app navigation the widget works only if the document
 *  was also opened on a widget page. `openedPath` is null on the server. */
export function merchantWidgetAllowed(enabled: boolean, openedPath: string | null, pathname: string): boolean {
  return enabled && openedPath !== null && merchantWidgetPaths.includes(openedPath) && merchantWidgetPaths.includes(pathname);
}
