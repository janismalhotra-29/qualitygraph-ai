import { useSyncExternalStore } from "react";

/** "saved" means the live server is unreachable and pages show the saved demo copy. */
export type ServerStatus = "live" | "saved";

const PROBE_EVERY_MS = 12_000;

let status: ServerStatus = "live";
let probe: (() => Promise<boolean>) | null = null;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function setStatus(next: ServerStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
}

export const getServerStatus = () => status;

/** Checks the server now. Switches back to live data as soon as it answers. */
export async function checkServer(): Promise<boolean> {
  const reachable = probe ? await probe() : false;
  if (reachable) {
    clearInterval(timer);
    timer = undefined;
    setStatus("live");
  }
  return reachable;
}

/** Call when a page had to use saved data. Keeps checking in the background until the server is back. */
export function markUnreachable(probeServer: () => Promise<boolean>) {
  probe = probeServer;
  timer ??= setInterval(() => void checkServer(), PROBE_EVERY_MS);
  setStatus("saved");
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useServerStatus = () => useSyncExternalStore(subscribe, getServerStatus, () => "live" as const);
