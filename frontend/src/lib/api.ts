import { trackRequest } from "./serverStatus";

const PRODUCTION_API_URL = "https://qualitygraph-ai.onrender.com";
const LOCAL_API_URL = "http://127.0.0.1:8000";

function normalizeApiBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, "").replace(/\/api$/, "");
}

function resolveApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (configured && configured.trim()) {
    return normalizeApiBaseUrl(configured);
  }
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return LOCAL_API_URL;
    }
    return PRODUCTION_API_URL;
  }
  return process.env.NODE_ENV === "production" ? PRODUCTION_API_URL : LOCAL_API_URL;
}

export const API_BASE_URL = resolveApiBaseUrl();

export function mediaUrl(path?: string | null): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** Statuses a sleeping or restarting host answers with before the app is up. */
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const RETRY_DELAYS_MS = [1000, 2500, 5000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads are safe to repeat; writes are always sent exactly once. */
async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  const isRead = !init?.method || init.method.toUpperCase() === "GET";
  for (let attempt = 0; ; attempt++) {
    const canRetry = isRead && attempt < RETRY_DELAYS_MS.length && !init?.signal?.aborted;
    try {
      const res = await fetch(url, init);
      if (!canRetry || !RETRYABLE_STATUS.has(res.status)) return res;
    } catch (err) {
      if (!canRetry || init?.signal?.aborted) throw err;
    }
    await wait(RETRY_DELAYS_MS[attempt]);
  }
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const { detail } = await res.json();
    if (detail) return typeof detail === "string" ? detail : JSON.stringify(detail);
  } catch {
    // The body was not JSON; fall through to the status code.
  }
  return `Request failed (${res.status})`;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const settle = trackRequest();
  try {
    const res = await fetchWithRetry(`${API_BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`, init);
    if (!res.ok) throw new Error(await errorMessage(res));
    return (await res.json()) as T;
  } finally {
    settle();
  }
}
