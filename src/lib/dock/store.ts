/**
 * The files on the dock and everything made from them. It lives outside React: the list and the
 * settings are a document that can be undone, while files, encoder jobs and results stay here.
 *
 * Results are kept per image and per setting, so undoing a change shows the earlier result at once.
 */
import { EncoderPool, type PoolEvent, type PoolJob } from "../image/pool";
import { FORMAT_LABEL } from "../image/formats";
import { encodeKey, encodeSettingsOf } from "../image/settings";
import { formatInside } from "../image/sniff";
import { detectEncoderSupport } from "../image/support";
import type { EncodeSettings, EncoderSupport, OwnSettings, ProcessOutput, SourceFormat } from "../image/types";

export interface DockItem {
  id: string;
  /** Settings that hold for this image only. */
  own?: OwnSettings;
}

export interface Source {
  file: File;
  /** What the file is called, until its first bytes have said what it really is. */
  format: SourceFormat;
}

export interface Result {
  key: string;
  output: ProcessOutput;
}

export type RowStatus = "waiting" | "working" | "done" | "failed" | "stopped";

export interface Row {
  status: RowStatus;
  /** 0 to 1 while working. */
  progress: number;
  /** The newest result, also while a newer one is being made. A failure takes it away: it belongs to settings that no longer hold. */
  result: Result | null;
  /** The result was made with other settings than the current ones. */
  stale: boolean;
  /** A small copy of the original, for as long as there is no result. */
  thumb?: Blob;
  /** In English, because it can come from the worker. */
  error?: string;
}

/** What the store needs from an encoder. */
export interface Encoder {
  enqueue(job: PoolJob): void;
  cancel(id: string, silent?: boolean): void;
  cancelAll(): void;
  dispose(): void;
}
export type OpenEncoder = (hear: (event: PoolEvent) => void) => Promise<{ encoder: Encoder; support: EncoderSupport }>;

const openPool: OpenEncoder = async (hear) => {
  const support = await detectEncoderSupport();
  return { encoder: new EncoderPool(support, hear), support };
};

interface Entry {
  source: Source;
  /** Settles once the first bytes of the file are read and `source` says what it is. */
  looked?: Promise<void>;
  own?: OwnSettings;
  row: Row;
  /** What the image should become. */
  key: string;
  /** Finished results, the newest last. */
  results: Result[];
  /** Object URLs made on demand, by blob. */
  urls: Map<Blob, string>;
}

const FRESH: Row = { status: "waiting", progress: 0, result: null, stale: false };
/** Results kept per image, for undo. */
const MOST_RESULTS = 3;
/** Images that were taken off the dock keep their results until so many others have followed. */
const MOST_REMOVED = 12;

export class DockStore {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private readonly removed: string[] = [];
  private onDock = new Set<string>();
  /** The settings of the whole dock, as last asked for. */
  private wished: EncodeSettings | null = null;
  private support: EncoderSupport | null = null;
  private pool: Promise<Encoder> | null = null;
  private count = 0;

  /** Goes up with every new status or result, but not with progress. */
  private version = 0;
  private overview: { version: number; rows: ReadonlyMap<string, Row> } | null = null;

  constructor(private readonly open: OpenEncoder = openPool) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private tell(news = true): void {
    if (news) this.version += 1;
    for (const listener of this.listeners) listener();
  }

  /** Takes a file in and gives it an id. Nothing is pressed before the id is on the list. */
  take(source: Source, id?: string): string {
    this.count += 1;
    const name = id ?? `${Date.now().toString(36)}-${this.count}`;
    this.entries.set(name, { source, row: FRESH, key: "", results: [], urls: new Map() });
    return name;
  }

  source = (id: string): Source | undefined => this.entries.get(id)?.source;
  row = (id: string): Row => this.entries.get(id)?.row ?? FRESH;

  /** Every row, for whoever watches the whole dock. The same object until a status or a result changes. */
  rows = (): ReadonlyMap<string, Row> => {
    if (this.overview?.version !== this.version) this.overview = { version: this.version, rows: new Map([...this.entries].map(([id, entry]) => [id, entry.row])) };
    return this.overview.rows;
  };

  /** An address for a picture that belongs to this image. It is given back together with the picture. */
  url(id: string, blob: Blob | null | undefined): string | undefined {
    const entry = this.entries.get(id);
    if (!entry || !blob) return undefined;
    let url = entry.urls.get(blob);
    if (!url) {
      url = URL.createObjectURL(blob);
      entry.urls.set(blob, url);
    }
    return url;
  }

  private forget(entry: Entry, blobs: readonly (Blob | null)[]): void {
    for (const blob of blobs) {
      const url = blob && entry.urls.get(blob);
      if (!url) continue;
      URL.revokeObjectURL(url);
      entry.urls.delete(blob);
    }
  }

  private set(id: string, change: Partial<Row>): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    entry.row = { ...entry.row, ...change };
    this.tell(change.status !== undefined);
  }

  private encoder(): Promise<Encoder> {
    this.pool ??= this.open(this.hear).then(({ encoder, support }) => {
      this.support = support;
      this.tell();
      return encoder;
    });
    return this.pool;
  }

  private readonly hear = (event: PoolEvent): void => {
    const entry = this.entries.get(event.id);
    if (!entry) return;
    if (event.type === "thumb") return this.set(event.id, { thumb: event.thumb });
    if (event.type === "cancelled") return this.set(event.id, { status: "stopped", progress: 0 });
    // A job with earlier settings may still get its turn before it is replaced. Taken for the new one, that would never be asked for.
    if (event.key !== entry.key) return;
    if (event.type === "start") this.set(event.id, { status: "working", progress: 0.05 });
    else if (event.type === "progress") this.set(event.id, { progress: event.progress });
    else if (event.type === "error") this.set(event.id, { status: "failed", progress: 0, result: null, stale: false, error: event.message });
    else {
      const result: Result = { key: event.key, output: event.output };
      entry.results.push(result);
      while (entry.results.length > MOST_RESULTS) {
        const [oldest] = entry.results.splice(0, 1);
        this.forget(entry, [oldest.output.blob, oldest.output.thumb]);
      }
      // Without live update the settings may have moved on since it was put on the press.
      const stale = this.wished !== null && encodeKey(encodeSettingsOf(this.wished, entry.own)) !== event.key;
      this.set(event.id, { status: "done", progress: 1, result, stale, error: undefined });
    }
  };

  /**
   * Brings the results in line with the list and the settings: starts what is missing, shows what
   * was made before, and stops what nobody needs any more.
   *
   * With `onlyNew`, images that already have a result keep it, marked as made with old settings.
   */
  want(list: readonly DockItem[], settings: EncodeSettings, onlyNew = false): void {
    this.wished = settings;
    const now = new Set(list.map(({ id }) => id));
    for (const id of this.onDock) if (!now.has(id)) this.leave(id);
    this.onDock = now;
    let changed = false;
    for (const { id, own } of list) {
      const entry = this.entries.get(id);
      if (!entry) continue;
      const at = this.removed.indexOf(id);
      if (at >= 0) this.removed.splice(at, 1);
      const wanted = encodeSettingsOf(settings, own);
      const key = encodeKey(wanted);
      // A setting for this image alone was asked for by hand, so it never waits.
      const byHand = own?.quality !== entry.own?.quality;
      entry.own = own;
      if (key !== entry.key && !(onlyNew && entry.key && !byHand)) {
        this.start(id, entry, wanted, key);
        changed = true;
        continue;
      }
      // The mark for old settings comes and goes with the settings.
      const stale = entry.row.result !== null && entry.row.result.key !== key;
      if (stale !== entry.row.stale) {
        entry.row = { ...entry.row, stale };
        changed = true;
      }
    }
    if (changed) this.tell();
  }

  /** Presses everything that shows an older result with the settings of now, also what was stopped or failed. */
  catchUp(list: readonly DockItem[], settings: EncodeSettings): void {
    this.want(list, settings);
    for (const { id } of list) if (this.row(id).stale) this.retry(id);
  }

  /** A name can be wrong, the first bytes cannot. What browsers do not know keeps its name, and the press says what it is. */
  private look(entry: Entry): Promise<void> {
    entry.looked ??= formatInside(entry.source.file).then(
      (inside) => {
        if (!inside || !(inside in FORMAT_LABEL) || inside === entry.source.format) return;
        entry.source = { ...entry.source, format: inside as SourceFormat };
        entry.row = { ...entry.row };
        this.tell();
      },
      // A file that cannot be read fails on the press, with words of its own.
      () => undefined,
    );
    return entry.looked;
  }

  private start(id: string, entry: Entry, settings: EncodeSettings, key: string): void {
    entry.key = key;
    const known = entry.results.find((result) => result.key === key);
    if (known) {
      entry.results = [...entry.results.filter((result) => result !== known), known];
      entry.row = { status: "done", progress: 1, result: known, stale: false };
      void this.pool?.then((pool) => pool.cancel(id, true));
      return;
    }
    const { result, thumb } = entry.row;
    entry.row = { status: "waiting", progress: 0, result, stale: result !== null, thumb };
    void Promise.all([this.encoder(), this.look(entry)]).then(([pool]) => {
      // Meanwhile the image may be gone, or its settings changed once more.
      if (!this.onDock.has(id) || entry.key !== key || entry.row.status !== "waiting") return;
      pool.enqueue({ id, key, file: entry.source.file, sourceFormat: entry.source.format, settings });
    });
  }

  private leave(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    void this.pool?.then((pool) => {
      if (!this.onDock.has(id)) pool.cancel(id, true);
    });
    // Should it come back, it starts again unless its result is still here.
    entry.key = "";
    this.removed.push(id);
    while (this.removed.length > MOST_REMOVED) {
      const old = this.entries.get(this.removed.shift() as string);
      if (!old) continue;
      this.forget(old, [...old.urls.keys()]);
      old.results = [];
      old.row = FRESH;
    }
  }

  /** Presses one image again, with the settings that hold now. */
  retry(id: string): void {
    const entry = this.entries.get(id);
    if (!entry || !this.wished || entry.row.status === "working" || entry.row.status === "waiting") return;
    const wanted = encodeSettingsOf(this.wished, entry.own);
    this.start(id, entry, wanted, encodeKey(wanted));
    this.tell();
  }

  stop(id: string): void {
    void this.pool?.then((pool) => {
      pool.cancel(id);
      this.halt(id);
    });
  }

  stopAll(): void {
    void this.pool?.then((pool) => {
      pool.cancelAll();
      for (const id of this.onDock) this.halt(id);
    });
  }

  /** What is not in the line yet, because its first bytes are still being read, does not get into it any more. */
  private halt(id: string): void {
    if (this.row(id).status === "waiting") this.set(id, { status: "stopped", progress: 0 });
  }

  /** What this browser can write, once it has been found out. */
  get writes(): EncoderSupport | null {
    return this.support;
  }

  /** Forgets every image that is not on this list. */
  trim(list: readonly DockItem[]): void {
    const stay = new Set(list.map(({ id }) => id));
    for (const id of [...this.entries.keys()]) {
      if (stay.has(id)) continue;
      const entry = this.entries.get(id) as Entry;
      this.forget(entry, [...entry.urls.keys()]);
      this.entries.delete(id);
    }
    this.removed.length = 0;
  }

  /** Stops all work. Files and results stay, for a dock that opens again. */
  close(): void {
    void this.pool?.then((pool) => pool.dispose());
    this.pool = null;
    for (const entry of this.entries.values()) {
      this.forget(entry, [...entry.urls.keys()]);
      const { status, result, thumb } = entry.row;
      if (status !== "waiting" && status !== "working") continue;
      // What was cut short starts again. The rest stays as it is, also what was stopped or waits for a word.
      entry.key = "";
      entry.row = { ...FRESH, result, stale: result !== null, thumb };
    }
    this.onDock = new Set();
  }
}
