import { fromStaffOrigin } from "../../../../lib/security/admin-origin";
import { canAccessAdminRoute } from '../../../../lib/admin/policy';
import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from 'next/cache';
import { catalogMutationTags, liveSwitchFallback, isProductFamilyConflict, readAdminBody, GatewayBodyTooLarge } from '../../../../lib/admin/gateway-policy';
export const runtime = 'nodejs';
export const maxDuration = 30;
import { getWebEnvironment } from "../../../../lib/server/env";
import {
  accessPolicy,
  projectAdminResponse,
  upstreamQuery,branchSetupConflict,pharmacySwitchConflict,categoryConflict,
} from "../../../../lib/admin/policy";
import {
  AdminError,
  currentIdentity,
  sessionName,
  upstream,
} from "../../../../lib/server/admin/gateway";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
};
/** How long the API says the browser should keep the session cookie (its Max-Age), within one minute and seven days. */
function upstreamMaxAge(cookie: string | undefined) {
  const seconds = Number(/;\s*Max-Age=(\d+)/i.exec(cookie ?? "")?.[1]);
  return Number.isSafeInteger(seconds) ? Math.min(Math.max(seconds, 60), 7 * 24 * 3600) : 8 * 3600;
}
async function handle(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  try {
    const path = (await context.params).path.join("/");
    const policy = accessPolicy(request.method, path);
    if (!policy) throw new AdminError(404);
    const mutation = request.method !== "GET";
    if (
      mutation &&
      (!fromStaffOrigin(request, getWebEnvironment()) ||
        request.headers.get("x-csrf-protection") !== "1" ||
        request.headers.get("sec-fetch-site") === "cross-site")
    )
      throw new AdminError(403);
    if (policy !== "login") {
      const user = await currentIdentity();
      if (!user) throw new AdminError(401);
      if (!canAccessAdminRoute(user, request.method, path))
        throw new AdminError(403);
    }
    let query: string;
    try {
      query = upstreamQuery(path, request.nextUrl.searchParams);
    } catch {
      throw new AdminError(400);
    }
    const type = request.headers.get("content-type") ?? "";
    const retryKey = request.headers.get('idempotency-key');
    if (retryKey !== null && (!['whatsapp/s', 'whatsapp/text'].includes(path) || !/^[A-Za-z0-9_-]{16,128}$/.test(retryKey))) throw new AdminError(400);
    const body = mutation ? await readAdminBody(request) : undefined;
    if (
      body?.length &&
      !type.startsWith("application/json") &&
      !type.startsWith("multipart/form-data; boundary=")
    )
      throw new AdminError(415);
    if (type.startsWith("application/json") && body && body.length > (["recovery/preview","catalog-import/preview","products/enrichment/preview","products/enrichment/apply"].includes(path) ? 4 * 1024 * 1024 : 128 * 1024))
      throw new AdminError(413);
    const answer = await upstream(path + (query ? `?${query}` : ""), {
      method: request.method,
      ...(body?.length ? { body } : {}),
      headers: { ...(type ? { "content-type": type } : {}), ...(retryKey ? { 'idempotency-key': retryKey } : {}) },
    });
    const result = (answer.status === 404 && await liveSwitchFallback(upstream, request.method, path, body)) || answer;
    if (result.status === 429) {
      const proposed = result.headers.get('retry-after') ?? '60';
      const delay = /^\d{1,3}$/.test(proposed) && Number(proposed) >= 1 && Number(proposed) <= 300 ? proposed : '60';
      return NextResponse.json({ error: 'Too many requests. Please wait.' }, { status: 429, headers: { ...headers, 'Retry-After': delay } });
    }
    // Legacy WhatsApp text sends a same-origin redirect after provider acceptance. Never follow it.
    const acceptedRedirect = path === "whatsapp/text" && result.status === 302;
    if (!result.ok && !acceptedRedirect) {
      const failure: unknown = result.status === 409 ? await result.json().catch(() => null) : null;
      const setupConflict=result.status===409?branchSetupConflict(path,failure)??pharmacySwitchConflict(path,failure)??categoryConflict(path,failure):null;if(setupConflict)return NextResponse.json({error:setupConflict},{status:409,headers});
      if (result.status === 409 && failure && typeof failure === 'object' && 'code' in failure && failure.code === 'CATALOG_REVIEW_REQUIRED' && /^products(?:\/(?:(?:publish|live)\/)?[a-f0-9]{24})?$/i.test(path)) return NextResponse.json({error:'CATALOG_REVIEW_REQUIRED'},{status:409,headers});
      if (result.status === 409 && failure && typeof failure === 'object' && 'code' in failure && failure.code === 'DUPLICATE_BARCODE' && path === 'products') return NextResponse.json({ error: 'DUPLICATE_BARCODE' }, { status: 409, headers });
      if (result.status === 409 && isProductFamilyConflict(path, request.method, result.status, failure)) {
        return NextResponse.json({ error: 'PRODUCT_FAMILY_CONFLICT' }, { status: 409, headers });
      }
      if (result.status === 400 && /^products(?:\/[a-f0-9]{24})?$/i.test(path)) {
        const rejected = (await result.json().catch(() => null)) as { fields?: unknown } | null;
        const fields = Array.isArray(rejected?.fields) ? rejected.fields.filter((name): name is string => typeof name === 'string' && /^[A-Za-z]{1,40}$/.test(name)).slice(0, 6) : [];
        if (fields.length) return NextResponse.json({ error: 'INVALID_FIELDS', fields }, { status: 400, headers });
      }
      throw new AdminError(result.status >= 400 ? result.status : 502);
    }
    if (path === "products/enrichment/export") return new NextResponse(await result.text(), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="catalogue-enrichment.csv"' },
    });
    if (["recovery/template","catalog-import/template"].includes(path)) return new NextResponse(await result.text(), {
      headers: { ...headers, "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="recovery-products.csv"' },
    });
    const response =
      result.status === 204
        ? new NextResponse(null, { status: 204, headers })
        : NextResponse.json(
            acceptedRedirect ? { success: true } : projectAdminResponse(path, await result.json()),
            { status: result.status === 302 ? 200 : result.status, headers },
          );
    // Only the expected session cookie, with locally controlled attributes, can be issued to this host.
    if (["auth/login", "auth/logout", "auth/logout-all", "auth/password"].includes(path)) {
      const cookie = result.headers
        .getSetCookie()
        .find((value) => value.startsWith(sessionName() + "="));
      const token = cookie?.split(";")[0]?.slice(sessionName().length + 1);
      if (
        path === "auth/login" &&
        (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
      )
        throw new AdminError(502);
      response.cookies.set(sessionName(), token ?? "", {
        httpOnly: true,
        secure: getWebEnvironment().APP_ENV !== "development",
        sameSite: "lax",
        path: "/",
        maxAge: path === "auth/login" ? upstreamMaxAge(cookie) : 0,
      });
    }
    // Only invalidate after an authorized upstream mutation has succeeded.
    // A cache failure must never turn a committed write into a retryable failure.
    for (const tag of catalogMutationTags(request.method, path)) {
      try { revalidateTag(tag, { expire: 0 }); }
      catch { console.error('Catalog cache refresh failed'); response.headers.set('X-Catalog-Refresh', 'pending'); }
    }
    return response;
  } catch (error) {
    const failure = error instanceof GatewayBodyTooLarge ? new AdminError(413) : error instanceof AdminError ? error : new AdminError(503);
    return NextResponse.json(
      { error: failure.message },
      { status: failure.status, headers: { ...headers, ...(failure.status === 429 ? { 'Retry-After': '60' } : {}) } },
    );
  }
}
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
