import { readSaved } from "./savedData";
import { getServerStatus, markUnreachable } from "./serverStatus";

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

const DEMO_MEDIA = "/api/media/demo/";

export function mediaUrl(path?: string | null): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  if (getServerStatus() === "saved" && path.startsWith(DEMO_MEDIA)) {
    return `/demo-data/media/${path.slice(DEMO_MEDIA.length)}`;
  }
  return urlFor(path);
}

const urlFor = (path: string) => `${API_BASE_URL}${path.startsWith("/") ? "" : "/"}${path}`;

/** Statuses a sleeping or restarting host answers with before the app is up. */
const STARTING_UP = new Set([502, 503, 504]);
/** How long a page waits for the live server before showing the saved copy. */
const PATIENCE_MS = 4000;
const RETRY_DELAYS_MS = [1000, 2500, 5000];

/** The server could not be reached, as opposed to answering with an error. */
class UnreachableError extends Error {}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(urlFor(path), init);
  } catch {
    throw new UnreachableError("The plant server cannot be reached.");
  }
  if (STARTING_UP.has(res.status)) throw new UnreachableError("The plant server is starting up.");
  if (!res.ok) throw new Error(await errorMessage(res));
  return (await res.json()) as T;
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

async function isServerUp(): Promise<boolean> {
  try {
    return (await fetch(urlFor("/api/health"))).ok;
  } catch {
    return false;
  }
}

/** Live data when the server answers in time, the saved demo copy when it does not. */
async function read<T>(path: string, init?: RequestInit): Promise<T> {
  if (getServerStatus() === "saved") {
    const saved = await readSaved(path);
    if (saved !== undefined) return saved as T;
  }

  const live = request<T>(path, init);
  const late = Symbol("late");
  try {
    const first = await Promise.race([live, wait(PATIENCE_MS).then(() => late)]);
    if (first !== late) return first as T;
  } catch (err) {
    if (!(err instanceof UnreachableError)) throw err;
  }

  const saved = await readSaved(path);
  if (saved !== undefined) {
    live.catch(() => undefined);
    markUnreachable(isServerUp);
    return saved as T;
  }

  // Nothing saved for this one, so keep trying the server.
  let attempt = live;
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await attempt;
    } catch (err) {
      if (!(err instanceof UnreachableError)) throw err;
      await wait(delay);
      attempt = request<T>(path, init);
    }
  }
  return attempt;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const isRead = !init?.method || init.method.toUpperCase() === "GET";
  if (isRead) return read<T>(path, init);
  // Writes are never repeated or simulated.
  return request<T>(path, init);
}
