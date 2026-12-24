import { useSyncExternalStore } from "react";

/** The API sleeps when idle on free hosting; a request open this long means it is starting up. */
const WAKING_AFTER_MS = 3500;

let slowRequests = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Call when a request starts. Returns the function to call when it settles. */
export function trackRequest(): () => void {
  let counted = false;
  const timer = setTimeout(() => {
    counted = true;
    slowRequests++;
    notify();
  }, WAKING_AFTER_MS);
  return () => {
    clearTimeout(timer);
    if (!counted) return;
    counted = false;
    slowRequests--;
    notify();
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useServerWaking = () =>
  useSyncExternalStore(
    subscribe,
    () => slowRequests > 0,
    () => false
  );
