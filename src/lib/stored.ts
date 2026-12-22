/** A value in localStorage that components can watch, also when another tab changes it. */
import { useSyncExternalStore } from "react";

export interface Stored<T> {
  get: () => T;
  set: (value: T) => void;
  /** Forgets the value, on the device too. */
  clear: () => void;
  subscribe: (listener: () => void) => () => void;
  empty: () => T;
}

/** The current value; the empty one while the page is drawn on the server. */
export function useStored<T>(store: Stored<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.empty);
}

export function stored<T>(key: string, read: (raw: unknown) => T, empty: T): Stored<T> {
  let current: T | undefined;
  const listeners = new Set<() => void>();
  const tell = () => {
    for (const listener of listeners) listener();
  };
  const load = (): T => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? read(JSON.parse(raw)) : empty;
    } catch {
      return empty;
    }
  };
  const get = () => {
    current ??= load();
    return current;
  };
  const changed = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return;
    current = undefined;
    tell();
  };
  const subscribe = (listener: () => void) => {
    if (!listeners.size) window.addEventListener("storage", changed);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) window.removeEventListener("storage", changed);
    };
  };
  const set = (value: T) => {
    current = value;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // A full or blocked storage: the value lasts for this visit.
    }
    tell();
  };
  const clear = () => {
    current = empty;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // A blocked storage holds nothing.
    }
    tell();
  };
  return { get, set, clear, subscribe, empty: () => empty };
}
