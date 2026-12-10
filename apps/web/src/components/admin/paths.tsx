'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { shortAdminPath } from '../../lib/admin/paths';

type Addresses = {
  /** This page is on the admin address with the "/admin" prefix dropped. */
  short: boolean;
  /** The shop's address when this page is on the separate admin host, otherwise empty (same address). */
  shopBase: string;
};
const Context = createContext<Addresses>({ short: false, shopBase: '' });

export function AdminPathsProvider({ short, shopBase, children }: Addresses & { children: ReactNode }) {
  const value = useMemo(() => ({ short, shopBase }), [short, shopBase]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** `admin()` writes an admin address for this host; `shop()` writes a shop address, which on the admin host must be absolute. */
export function useAdminPaths() {
  const { short, shopBase } = useContext(Context);
  return useMemo(() => ({ short, admin: (href: string) => short ? shortAdminPath(href) : href, shop: (path: string) => shopBase + path }), [short, shopBase]);
}
