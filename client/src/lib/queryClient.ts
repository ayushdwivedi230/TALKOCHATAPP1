import { QueryClient, QueryFunction } from "@tanstack/react-query";
import type { ApiResponse } from "@shared/types";

const CSRF_COOKIE_NAME = "talko_csrf_token";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function getCookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try {
        return decodeURIComponent(trimmed.slice(prefix.length));
      } catch {
        return trimmed.slice(prefix.length);
      }
    }
  }
  return null;
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = getCookieValue(CSRF_COOKIE_NAME);
  if (existing) return existing;

  const res = await fetch("/api/auth/csrf", { credentials: "include" });
  const body = (await res.json()) as ApiResponse<{ csrfToken: string }>;
  if (!res.ok || !body.success) {
    throw new Error("Failed to initialize CSRF protection");
  }
  return body.data.csrfToken;
}

let refreshInFlight: Promise<boolean> | null = null;

export async function tryRefreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const csrfToken = await ensureCsrfToken();
      const res = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "include",
        headers: {
          "X-CSRF-Token": csrfToken,
        },
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as ApiResponse<unknown>;
    if (!json.success && json.error?.message) {
      return json.error.message;
    }
  } catch {
    // Fallback to status text
  }
  return res.statusText || `Request failed with status ${res.status}`;
}

export async function apiRequest<T = unknown>(
  method: string,
  url: string,
  data?: unknown,
  retryOn401 = true,
): Promise<T> {
  const upperMethod = method.toUpperCase();
  const headers: Record<string, string> = {};

  if (data !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (!SAFE_METHODS.has(upperMethod)) {
    headers["X-CSRF-Token"] = await ensureCsrfToken();
  }

  const res = await fetch(url, {
    method: upperMethod,
    headers,
    body: data !== undefined ? JSON.stringify(data) : undefined,
    credentials: "include",
  });

  if (res.status === 401 && retryOn401 && !url.startsWith("/api/auth/refresh") && !url.startsWith("/api/auth/login")) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiRequest<T>(method, url, data, false);
    }
  }

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res));
  }

  const body = (await res.json()) as ApiResponse<T>;
  if (!body.success) {
    throw new Error(body.error?.message || "Request failed");
  }
  return body.data;
}

type UnauthorizedBehavior = "returnNull" | "throw";

export function getQueryFn<T>({
  on401: unauthorizedBehavior,
}: {
  on401: UnauthorizedBehavior;
}): QueryFunction<T> {
  return async ({ queryKey }) => {
    const url = queryKey.join("/");
    let res = await fetch(url, { credentials: "include" });

    if (res.status === 401) {
      const refreshed = await tryRefreshSession();
      if (refreshed) {
        res = await fetch(url, { credentials: "include" });
      }
    }

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null as T;
    }

    if (!res.ok) {
      throw new Error(await parseErrorMessage(res));
    }

    const body = (await res.json()) as ApiResponse<T>;
    if (!body.success) {
      throw new Error(body.error?.message || "Query failed");
    }
    return body.data;
  };
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
