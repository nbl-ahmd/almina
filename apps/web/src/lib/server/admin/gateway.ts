import "server-only";
import { cookies, headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { cache } from "react";
import { getWebEnvironment } from "../env";
import {
  canAccessAdminRoute,
  identitySchema,
  accessPolicy,
  usesCommerceApi,
  projectAdminResponse,
  upstreamQuery,
  type Identity,
} from "../../admin/policy";
import { visitorIdentity } from "@almina/config/web-identity";
export class AdminError extends Error {
  constructor(readonly status: number) {
    super(
      status === 401
        ? "Please sign in again."
        : status === 403
          ? "You do not have permission."
          : status === 429
            ? "Too many requests. Please wait before trying again."
            : "The request failed. Please retry.",
    );
  }
}
export function sessionName() {
  return getWebEnvironment().APP_ENV === "development"
    ? "almina_session"
    : "__Host-almina_session";
}
export async function sessionHeader() {
  const values = (await cookies()).getAll(sessionName());
  return values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]!.value)
    ? `${sessionName()}=${values[0]!.value}`
    : "";
}
export async function upstream(path: string, init: RequestInit = {}) {
  const env = getWebEnvironment();
  try {
    return await fetch(usesCommerceApi(path)?`${env.API_ORIGIN}/api/v1/admin/${path}`:`${env.LEGACY_API_ORIGIN}/api/${path}`, {
      ...init,
      cache: "no-store",
      redirect: "manual",
      // Publishing a banner uploads its picture, and one starter category step makes many small audited changes.
      signal: AbortSignal.timeout((path === "banners" || path === "taxonomy/starter") && init.method === "POST" ? 22000 : 12000),
      headers: {
        cookie: await sessionHeader(),
        origin: env.WEB_ORIGIN,
        "x-csrf-protection": "1",
        ...visitorIdentity(await headers()),
        // Asks the product list for each row's VAT details; an API that predates them ignores the header.
        ...(path.startsWith("products/catalogue") ? { "x-catalog-vat": "1", "x-catalog-places": "1", "x-catalog-pharmacy": "1" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new AdminError(503);
  }
}
export const currentIdentity = cache(async (): Promise<Identity | null> => {
  if (!(await sessionHeader())) return null;
  // A restart or a brief database hiccup on the API answers 5xx for a moment; one short retry keeps staff signed in
  // instead of showing an error page for a read that would succeed a moment later.
  let response = await upstream("auth/me").catch(() => null);
  if (!response || response.status >= 500) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    response = await upstream("auth/me");
  }
  if (response.status === 401) return null;
  if (!response.ok) throw new AdminError(response.status);
  const parsed = identitySchema.safeParse(await response.json());
  if (!parsed.success) throw new AdminError(503);
  return parsed.data;
});
export async function requireIdentity(admin = false) {
  const user = await currentIdentity();
  if (!user) redirect("/admin/login");
  if (admin && user.role !== "admin") throw new AdminError(403);
  return user;
}
export async function adminRead(path: string, query = new URLSearchParams()) {
  const value = await adminReadIfServed(path, query);
  if (value === undefined) notFound();
  return value;
}
/** Like adminRead, but answers undefined when the API has no such address: the website may be deployed before it. */
export async function adminReadIfServed(path: string, query = new URLSearchParams()): Promise<unknown> {
  const policy = accessPolicy("GET", path);
  if (!policy) throw new AdminError(404);
  const user = await requireIdentity(policy === "admin");
  if (!canAccessAdminRoute(user, "GET", path)) throw new AdminError(403);
  const qs = upstreamQuery(path, query);
  const result = await upstream(path + (qs ? `?${qs}` : ""));
  if (result.status === 404) return undefined;
  if (!result.ok) {
    // Names the failing area and the API's own error code and request id (never the body's data), so a 5xx can be matched to the API log.
    const detail = (await result.json().catch(() => null)) as { error?: { code?: unknown }; requestId?: unknown } | null;
    console.error(JSON.stringify({ event: "admin_upstream_failed", path: path.split("?")[0], status: result.status, code: detail?.error?.code, requestId: detail?.requestId }));
    throw new AdminError(result.status);
  }
  try { return projectAdminResponse(path, await result.json()); }
  catch (error) {
    const issues = error instanceof Error && "issues" in error && Array.isArray(error.issues) ? (error.issues as { path?: unknown[] }[]).slice(0, 5).map((issue) => issue.path?.join(".")) : undefined;
    console.error(JSON.stringify({ event: "admin_response_rejected", path: path.split("?")[0], issues }));
    throw new AdminError(503);
  }
}

export function adminPushPublicKey() {
  const key = process.env.ADMIN_PUSH_PUBLIC_KEY;
  return key && /^[A-Za-z0-9_-]{87}$/.test(key) ? key : undefined;
}
