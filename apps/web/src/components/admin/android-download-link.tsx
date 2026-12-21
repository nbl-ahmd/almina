'use client';
import { useAdminPaths } from './paths';
import { buttonVariants } from './ui';

/** A plain link, not a router link: the answer is a file, so the browser itself must follow it. */
export function AndroidDownloadLink() {
  const { admin } = useAdminPaths();
  return <a className={buttonVariants({ variant: 'default' })} href={admin('/admin/app/download')} download>Download app</a>;
}
