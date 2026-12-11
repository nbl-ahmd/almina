'use client';

import type { ComponentProps } from 'react';
import AppLink from '../app-link';
import { useAdminPaths } from './paths';

/** The admin's link: write admin addresses with "/admin"; the prefix is dropped where the host does not use it. */
export default function AdminLink({ href, ...props }: ComponentProps<typeof AppLink>) {
  const { admin } = useAdminPaths();
  return <AppLink {...props} href={typeof href === 'string' ? admin(href) : href} />;
}

/** A GET search form that submits to an admin address, for server-rendered toolbars. */
export function AdminSearchForm({ action, ...props }: ComponentProps<'form'> & { action: string }) {
  const { admin } = useAdminPaths();
  return <form {...props} action={admin(action)} />;
}
