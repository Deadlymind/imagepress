"use client";

import { useCallback, useSyncExternalStore } from "react";
import { locale } from "@/i18n";
import { displayNaming } from "@/lib/image/naming";
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from "@/lib/image/settings";
import type { Settings } from "@/lib/image/types";

/**
 * Settings live in a tiny external store backed by localStorage. The server snapshot is the
 * defaults, so the static HTML and the first client render agree; saved settings apply right after.
 */
let current: Settings | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Settings {
  current ??= loadSettings();
  return current;
}

function getServerSnapshot(): Settings {
  return DEFAULT_SETTINGS;
}

function write(next: Settings) {
  current = next;
  saveSettings({ ...next, naming: displayNaming(next.naming, locale()) });
  for (const listener of listeners) listener();
}

export type SettingsUpdater = (update: Settings | ((previous: Settings) => Settings)) => void;

export function useSettings(): [Settings, SettingsUpdater] {
  const settings = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const update = useCallback<SettingsUpdater>((next) => {
    write(typeof next === "function" ? next(getSnapshot()) : next);
  }, []);
  return [settings, update];
}
