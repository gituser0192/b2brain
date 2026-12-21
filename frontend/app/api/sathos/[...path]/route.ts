import { type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ path: string[] }> };
const unsafe = new Set(["POST", "PUT", "PATCH", "DELETE"]);

async function proxy(request: NextRequest, context: Context) {
  // Same-origin mutations only: the proxy must not turn cross-site requests
  // into authenticated API calls.
  if (unsafe.has(request.method) && request.headers.get("origin") !== request.nextUrl.origin) {
    return Response.json({ success: false, message: "Request origin not allowed." }, { status: 403 });
  }
  const { path } = await context.params;
  if (!path.length || path.some(part => !part || /[\\/\u0000-\u001f]/.test(part) || part === "." || part === "..")) {
    return Response.json({ success: false, message: "Invalid API path." }, { status: 400 });
  }
  // Server routes need a server-reachable URL even when the public build
  // variable was not supplied to the production runtime.
  const configured = process.env.SATHOS_API_URL ?? publicEnv.NEXT_PUBLIC_API_URL;
  let base = new URL(configured);
  if (process.env.NODE_ENV === "production" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) {
    base = new URL("https://b2brain-staging-api.onrender.com/api/v1");
  }
  if (process.env.NODE_ENV === "production" && base.protocol !== "https:") {
    return Response.json({ success: false, message: "API is not configured." }, { status: 503 });
  }
  const upstream = `${base.href.replace(/\/$/, "")}/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const headers = new Headers();
  for (const name of ["accept", "content-type", "authorization", "idempotency-key", "x-table-session-token", "user-agent"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Vercel overwrites X-Forwarded-For at its edge. Preserve the visitor IP
  // for the upstream's trusted proxy/rate-limit handling, not arbitrary headers.
  const visitorIp = request.headers.get("x-forwarded-for");
  if (process.env.VERCEL && visitorIp) headers.set("x-forwarded-for", visitorIp);
  if (path[0] === "auth") {
    const cookieName = process.env.SATHOS_REFRESH_COOKIE_NAME ?? "b2brain_refresh";
    const cookie = request.headers.get("cookie")?.split(";").map(value => value.trim()).find(value => value.startsWith(`${cookieName}=`));
    if (cookie) headers.set("cookie", cookie);
  }
  try {
    const response = await fetch(upstream, {
      method: request.method, headers, cache: "no-store", redirect: "error",
      ...(request.method !== "GET" && request.method !== "HEAD" ? { body: await request.arrayBuffer() } : {}),
      signal: AbortSignal.timeout(30000),
    });
    const resultHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const name of ["content-type", "content-disposition"]) {
      const value = response.headers.get(name);
      if (value) resultHeaders.set(name, value);
    }
    if (path[0] === "auth") {
      for (const cookie of response.headers.getSetCookie()) {
        const scoped = cookie.replace(/;\s*Domain=[^;]*/ig, "").replace(/;\s*Path=[^;]*/ig, "");
        resultHeaders.append("Set-Cookie", `${scoped}; Path=/api/sathos/auth`);
      }
    }
    if (response.status >= 500 && !response.headers.get("content-type")?.includes("application/json")) {
      return Response.json({ success: false, message: "SATHOS API is temporarily unavailable." }, { status: 503 });
    }
    return new Response(response.body, { status: response.status, headers: resultHeaders });
  } catch (error) {
    console.error("SATHOS upstream request failed", {
      host: base.host,
      error: error instanceof Error ? error.name : "UnknownError",
      cause: error instanceof Error && error.cause && typeof error.cause === "object" && "code" in error.cause ? String(error.cause.code) : undefined,
    });
    return Response.json({ success: false, message: "SATHOS API is temporarily unavailable." }, { status: 503 });
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
