"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { detectSourceFormat } from "@/lib/image/formats";
import { EncoderPool, type PoolEvent } from "@/lib/image/pool";
import { encodeKey, encodeSettingsOf } from "@/lib/image/settings";
import { detectEncoderSupport } from "@/lib/image/support";
import type { BatchItem, EncodeSettings, Settings } from "@/lib/image/types";

/** Largest file accepted. Bigger images tend to exhaust browser memory once decoded. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
const LIVE_DELAY_MS = 450;

type Action =
  | { type: "add"; items: BatchItem[] }
  | { type: "patch"; id: string; patch: Partial<BatchItem> }
  | { type: "queue"; ids: string[] }
  | { type: "cancelled"; id: string }
  | { type: "remove"; id: string }
  | { type: "clear" };

function reducer(items: BatchItem[], action: Action): BatchItem[] {
  switch (action.type) {
    case "add":
      return [...items, ...action.items];
    case "patch":
      return items.map((item) => (item.id === action.id ? { ...item, ...action.patch } : item));
    case "queue": {
      const ids = new Set(action.ids);
      return items.map((item) => (ids.has(item.id) ? { ...item, status: "queued", progress: 0, error: undefined } : item));
    }
    case "cancelled":
      // A cancelled re-run keeps showing the previous result; a first run has nothing to show.
      return items.map((item) =>
        item.id === action.id ? { ...item, status: item.output ? "done" : "cancelled", progress: 0 } : item,
      );
    case "remove":
      return items.filter((item) => item.id !== action.id);
    case "clear":
      return [];
  }
}

export interface AddResult {
  added: number;
  unsupported: string[];
  tooLarge: string[];
  duplicates: number;
}

let nextId = 1;
const fingerprint = (file: File) => `${file.name}\u0000${file.size}\u0000${file.lastModified}`;

export function useBatch(settings: Settings) {
  const [items, dispatch] = useReducer(reducer, []);
  const poolRef = useRef<EncoderPool | null>(null);
  const itemsRef = useRef<BatchItem[]>([]);
  /** Settings key each item was last queued with. */
  const queuedKeys = useRef(new Map<string, string>());
  /** Ids currently in the list, updated synchronously so late worker results for removed images are dropped. */
  const liveIds = useRef(new Set<string>());
  /** Object URLs owned by each item, so they can be released. */
  const urls = useRef(new Map<string, string[]>());

  const encodeSettings = useMemo<EncodeSettings>(() => encodeSettingsOf(settings), [settings]);
  const currentKey = useMemo(() => encodeKey(encodeSettings), [encodeSettings]);
  const encodeRef = useRef(encodeSettings);

  useEffect(() => {
    itemsRef.current = items;
    encodeRef.current = encodeSettings;
  });

  const releaseUrls = useCallback((id: string) => {
    for (const url of urls.current.get(id) ?? []) URL.revokeObjectURL(url);
    urls.current.delete(id);
  }, []);

  const handleEvent = useCallback(
    (event: PoolEvent) => {
      switch (event.type) {
        case "start":
          dispatch({ type: "patch", id: event.id, patch: { status: "processing", progress: 0.04, error: undefined } });
          break;
        case "progress":
          dispatch({ type: "patch", id: event.id, patch: { progress: event.progress } });
          break;
        case "done": {
          // The image may have been removed while its result was on the way back.
          if (!liveIds.current.has(event.id)) break;
          releaseUrls(event.id);
          const url = URL.createObjectURL(event.output.blob);
          const thumbUrl = event.output.thumb ? URL.createObjectURL(event.output.thumb) : undefined;
          urls.current.set(event.id, thumbUrl ? [url, thumbUrl] : [url]);
          dispatch({
            type: "patch",
            id: event.id,
            patch: {
              status: "done",
              progress: 1,
              output: event.output,
              url,
              thumbUrl,
              error: undefined,
              settingsKey: queuedKeys.current.get(event.id),
            },
          });
          break;
        }
        case "error":
          dispatch({ type: "patch", id: event.id, patch: { status: "error", progress: 0, error: event.message } });
          break;
        case "cancelled":
          queuedKeys.current.delete(event.id);
          dispatch({ type: "cancelled", id: event.id });
          break;
      }
    },
    [releaseUrls],
  );

  const getPool = useCallback(async () => {
    const support = await detectEncoderSupport();
    poolRef.current ??= new EncoderPool(support, handleEvent);
    return poolRef.current;
  }, [handleEvent]);

  useEffect(() => {
    const owned = urls.current;
    return () => {
      poolRef.current?.dispose();
      poolRef.current = null;
      for (const list of owned.values()) for (const url of list) URL.revokeObjectURL(url);
      owned.clear();
    };
  }, []);

  const run = useCallback(
    async (targets: BatchItem[], encode: EncodeSettings) => {
      if (targets.length === 0) return;
      const key = encodeKey(encode);
      dispatch({ type: "queue", ids: targets.map((item) => item.id) });
      const pool = await getPool();
      for (const item of targets) {
        queuedKeys.current.set(item.id, key);
        pool.enqueue({ id: item.id, file: item.file, sourceFormat: item.sourceFormat, settings: encode });
      }
    },
    [getPool],
  );

  const addFiles = useCallback(
    async (files: File[]): Promise<AddResult> => {
      const result: AddResult = { added: 0, unsupported: [], tooLarge: [], duplicates: 0 };
      const known = new Set(itemsRef.current.map((item) => fingerprint(item.file)));
      const fresh: BatchItem[] = [];
      for (const file of files) {
        const sourceFormat = detectSourceFormat(file);
        if (!sourceFormat || file.size === 0) {
          result.unsupported.push(file.name);
        } else if (file.size > MAX_FILE_BYTES) {
          result.tooLarge.push(file.name);
        } else if (known.has(fingerprint(file))) {
          result.duplicates += 1;
        } else {
          known.add(fingerprint(file));
          fresh.push({ id: `img-${nextId++}`, file, name: file.name, sourceFormat, status: "queued", progress: 0 });
        }
      }
      result.added = fresh.length;
      if (fresh.length > 0) {
        itemsRef.current = [...itemsRef.current, ...fresh];
        for (const item of fresh) liveIds.current.add(item.id);
        dispatch({ type: "add", items: fresh });
        await run(fresh, encodeRef.current);
      }
      return result;
    },
    [run],
  );

  /** Re-runs every image that was not produced with the current settings. */
  const applySettings = useCallback(() => {
    const key = encodeKey(encodeRef.current);
    const outdated = itemsRef.current.filter((item) => queuedKeys.current.get(item.id) !== key);
    void run(outdated, encodeRef.current);
  }, [run]);

  const retry = useCallback(
    (id: string) => {
      const item = itemsRef.current.find((i) => i.id === id);
      if (item) void run([item], encodeRef.current);
    },
    [run],
  );

  const cancel = useCallback((id: string) => poolRef.current?.cancel(id), []);
  const cancelAll = useCallback(() => poolRef.current?.cancelAll(), []);

  const remove = useCallback(
    (id: string) => {
      poolRef.current?.cancel(id, true);
      liveIds.current.delete(id);
      queuedKeys.current.delete(id);
      releaseUrls(id);
      dispatch({ type: "remove", id });
    },
    [releaseUrls],
  );

  const clear = useCallback(() => {
    for (const item of itemsRef.current) {
      poolRef.current?.cancel(item.id, true);
      releaseUrls(item.id);
    }
    queuedKeys.current.clear();
    liveIds.current.clear();
    itemsRef.current = [];
    dispatch({ type: "clear" });
  }, [releaseUrls]);

  // Live update: re-run the batch shortly after the last settings change.
  const live = settings.live;
  useEffect(() => {
    if (!live) return;
    const timer = window.setTimeout(applySettings, LIVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [live, currentKey, applySettings]);

  return { items, currentKey, addFiles, applySettings, retry, cancel, cancelAll, remove, clear };
}
