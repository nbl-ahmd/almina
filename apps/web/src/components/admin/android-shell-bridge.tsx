"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import { isAndroidShell } from "../../lib/admin/android-shell";

/** Registers this phone for new-order alerts when the admin runs inside the Android app. Everywhere else it does nothing: the
 *  registration code is not even downloaded unless the app's user-agent token is present. */
export function AndroidShellBridge() {
  useEffect(() => {
    if (!isAndroidShell(navigator.userAgent)) return;
    let cancelled = false, stop: (() => void) | undefined;
    void import("../../lib/admin/android-shell").then(({ startAndroidShell, browserDeps }) => {
      const deps = browserDeps();
      if (cancelled || !deps) return;
      stop = startAndroidShell({ ...deps, onPermissionDenied: () => toast.warning("Notifications are off for this app, so new-order alerts will not ring. Turn them on in the phone's settings.") });
    }).catch(() => undefined);
    return () => { cancelled = true; stop?.(); };
  }, []);
  return null;
}
