import type { ReactNode } from "react";
import { requireIdentity } from "../../../../lib/server/admin/gateway";
import { canVisit, sections } from "../../../../lib/admin/policy";
import { AdminShell } from "../../../../components/admin/shell";
import { AndroidShellBridge } from "../../../../components/admin/android-shell-bridge";
export default async function ProtectedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireIdentity();
  return (
    <>
    <AndroidShellBridge />
    <AdminShell
      user={{ id:user.id, name: user.name, role: user.role, branchId:user.branchId??null, accountType:user.accountType }}
      allowed={sections.filter((section) => canVisit(user.role, section, user.accountType, user.owner))}
    >
      {children}
    </AdminShell>
    </>
  );
}
