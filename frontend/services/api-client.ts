import { publicEnv } from "@/lib/env";

interface ErrorPayload {
  message?: string;
  code?: string;
  errors?: Record<string, string>;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = "REQUEST_FAILED",
    public readonly errors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData) && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  // In production keep browser requests on the SATHOS origin. The server
  // forwards them to the configured API, avoiding cross-site cookie and
  // browser connection failures on the Render hostname.
  const base = typeof window !== "undefined" && process.env.NODE_ENV === "production"
    ? "/api/sathos" : publicEnv.NEXT_PUBLIC_API_URL;
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, { ...init, credentials: "include", headers });
  } catch {
    throw new ApiError(503, "Cannot reach SATHOS right now. Please try again.", "NETWORK_UNAVAILABLE");
  }
  const payload = (await response.json().catch(() => null)) as
    (T & ErrorPayload) | null;
  if (!response.ok)
    throw new ApiError(
      response.status,
      payload?.message ?? "Unable to complete the request.",
      payload?.code,
      payload?.errors,
    );
  if (!payload)
    throw new ApiError(
      response.status,
      "The server returned an invalid response.",
    );
  return payload;
}
