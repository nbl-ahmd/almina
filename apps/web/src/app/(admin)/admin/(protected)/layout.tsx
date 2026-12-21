import type { ReactNode } from "react";
import { headers } from "next/headers";
import { requireIdentity } from "../../../../lib/server/admin/gateway";
import { canVisit, sections } from "../../../../lib/admin/policy";
import { AdminShell } from "../../../../components/admin/shell";
import { AndroidShellBridge } from "../../../../components/admin/android-shell-bridge";
import { AndroidUpdateBanner } from "../../../../components/admin/android-update-banner";
import { androidAppEnabled, cachedAndroidRelease } from "../../../../lib/server/android-release";
import { installedAppVersion, updateOffer } from "../../../../lib/admin/android-release";
export default async function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireIdentity();
  // Only a phone running the app, with the switch on, ever causes a release lookup.
  const installed = androidAppEnabled() ? installedAppVersion((await headers()).get("user-agent")) : null;
  const latest = installed ? updateOffer(installed, await cachedAndroidRelease()) : null;
  return (
    <>
    <AndroidShellBridge />
    <AdminShell
      user={{ id:user.id, name: user.name, role: user.role, branchId:user.branchId??null, accountType:user.accountType }}
      allowed={sections.filter((section) => canVisit(user.role, section, user.accountType, user.owner))}
    >
      {installed && latest ? <AndroidUpdateBanner installed={installed} latest={latest} /> : null}
      {children}
    </AdminShell>
    </>
  );
}
