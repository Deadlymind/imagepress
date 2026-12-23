import { CancelledError } from "./cancelled";
import { decodeOnMain, toTransferableBitmap, type Decoded } from "./decode";
import { processImage } from "./pipeline";
import { computePlan } from "./plan";
import { sizeOf } from "./size";
import { canUseWorkers } from "./support";
import type { EncodeSettings, EncoderSupport, JobRequest, ProcessOutput, SourceFormat, WorkerResponse } from "./types";

export interface PoolJob {
  id: string;
  /** Names the settings, so that a late answer to earlier settings can be told apart. */
  key: string;
  file: File;
  sourceFormat: SourceFormat;
  settings: EncodeSettings;
}

export type PoolEvent =
  | { type: "start"; id: string; key: string }
  | { type: "progress"; id: string; key: string; progress: number }
  /** A small copy of the original, to be shown until the result is there. */
  | { type: "thumb"; id: string; thumb: Blob }
  | { type: "done"; id: string; key: string; output: ProcessOutput }
  | { type: "error"; id: string; key: string; message: string }
  /** Somebody stopped the image. */
  | { type: "cancelled"; id: string };

interface QueuedJob extends PoolJob {
  /** How many it has to hold at once, before or after. Not known until the head of the file is read. */
  pixels?: number;
}

interface Slot {
  worker: Worker;
  job: QueuedJob | null;
  /** Set once the worker has answered at least one message, i.e. its script loaded. */
  alive: boolean;
}

/** An SVG, or a file that does not say how large it is. */
const UNKNOWN = 4_000_000;

/** Counts the larger one of picture and result, since both are in memory at the same time. */
async function pixelsOf({ file, settings: { resize } }: PoolJob): Promise<number> {
  const size = await sizeOf(file).catch(() => null);
  if (!size?.width || !size.height) return UNKNOWN;
  const { outWidth, outHeight } = computePlan(size.width, size.height, resize);
  return Math.max(size.width * size.height, outWidth * outHeight);
}

/**
 * Whether one more picture may go on the press. While it is worked on, each pixel takes about sixteen bytes, and four
 * pictures of a hundred megapixels at once take more memory than most devices have. A huge one goes alone.
 */
export const hasRoom = (busy: readonly number[], next: number, room: number): boolean => !busy.length || busy.reduce((sum, one) => sum + one, next) <= room;

/** Only Chrome and its relatives say how many gigabytes a device has. The others are taken for small ones. */
const roomHere = () => (((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory ?? 4) >= 8 ? 100_000_000 : 50_000_000);

const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Runs encode jobs on a small pool of Web Workers so the page stays responsive.
 * Where workers or OffscreenCanvas are unavailable it runs the same pipeline on the main
 * thread, one image at a time.
 */
export class EncoderPool {
  readonly size: number;
  private mode: "worker" | "main";
  private queue: QueuedJob[] = [];
  private readonly room = roomHere();
  private slots: Slot[] = [];
  private mainJob: { job: PoolJob; cancelled: boolean } | null = null;
  private disposed = false;

  constructor(
    private readonly support: EncoderSupport,
    private readonly emit: (event: PoolEvent) => void,
  ) {
    this.mode = canUseWorkers() ? "worker" : "main";
    const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 2 : 2;
    this.size = Math.min(4, Math.max(1, cores - 1));
  }

  /** `true` when encoding happens off the main thread. */
  get usesWorkers(): boolean {
    return this.mode === "worker";
  }

  enqueue(job: PoolJob) {
    if (this.disposed) return;
    this.cancel(job.id, true);
    const queued: QueuedJob = { ...job };
    this.queue.push(queued);
    void pixelsOf(job).then((pixels) => {
      queued.pixels = pixels;
      this.pump();
    });
  }

  /** Stops a queued or running job. A running worker is terminated, which is the only way to interrupt an encode. */
  cancel(id: string, silent = false) {
    const queued = this.queue.findIndex((job) => job.id === id);
    if (queued >= 0) {
      this.queue.splice(queued, 1);
      if (!silent) this.emit({ type: "cancelled", id });
      return;
    }
    const slot = this.slots.find((s) => s.job?.id === id);
    if (slot) {
      this.removeSlot(slot);
      if (!silent) this.emit({ type: "cancelled", id });
      this.pump();
      return;
    }
    if (this.mainJob?.job.id === id && !this.mainJob.cancelled) {
      this.mainJob.cancelled = true;
      if (!silent) this.emit({ type: "cancelled", id });
    }
  }

  cancelAll() {
    const ids = [
      ...this.queue.map((job) => job.id),
      ...this.slots.flatMap((slot) => (slot.job ? [slot.job.id] : [])),
      ...(this.mainJob && !this.mainJob.cancelled ? [this.mainJob.job.id] : []),
    ];
    for (const id of ids) this.cancel(id);
  }

  dispose() {
    this.disposed = true;
    this.queue = [];
    for (const slot of this.slots) slot.worker.terminate();
    this.slots = [];
    if (this.mainJob) this.mainJob.cancelled = true;
  }

  private removeSlot(slot: Slot) {
    slot.worker.terminate();
    slot.job = null;
    this.slots = this.slots.filter((s) => s !== slot);
  }

  private pump() {
    if (this.disposed) return;
    if (this.mode === "main") {
      void this.runOnMain();
      return;
    }
    while (this.queue.length > 0) {
      // They go in the order they came, so that a large one is not passed by all the small ones behind it.
      const [{ pixels }] = this.queue;
      if (pixels === undefined || !hasRoom(this.slots.flatMap(({ job }) => (job ? [job.pixels ?? 0] : [])), pixels, this.room)) return;
      let slot = this.slots.find((s) => !s.job);
      if (!slot) {
        if (this.slots.length >= this.size) return;
        const created = this.createSlot();
        if (!created) {
          this.fallBackToMain();
          return;
        }
        slot = created;
      }
      const job = this.queue.shift()!;
      slot.job = job;
      this.emit({ type: "start", id: job.id, key: job.key });
      void this.send(slot, job, job.sourceFormat === "svg");
    }
  }

  private createSlot(): Slot | null {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./worker.ts", import.meta.url));
    } catch {
      return null;
    }
    const slot: Slot = { worker, job: null, alive: false };
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.onMessage(slot, event.data);
    worker.onerror = (event) => {
      event.preventDefault();
      if (!this.slots.includes(slot)) return;
      if (!slot.alive) {
        // The worker script itself failed to start: stop using workers altogether.
        this.fallBackToMain();
        return;
      }
      const job = slot.job;
      this.removeSlot(slot);
      if (job) this.emit({ type: "error", id: job.id, key: job.key, message: "The encoder ran out of memory or crashed on this image." });
      this.pump();
    };
    this.slots.push(slot);
    return slot;
  }

  /** Posts a job to a worker, decoding on the page first when the worker cannot. */
  private async send(slot: Slot, job: PoolJob, decodeHere: boolean) {
    const request: JobRequest = {
      id: job.id,
      file: job.file,
      sourceFormat: job.sourceFormat,
      settings: job.settings,
      support: this.support,
    };
    try {
      if (!decodeHere) {
        slot.worker.postMessage(request);
        return;
      }
      const decoded = await decodeOnMain(job.file, job.sourceFormat, job.settings.resize);
      const bitmap = await toTransferableBitmap(decoded);
      if (slot.job !== job) {
        bitmap.close();
        return;
      }
      request.bitmap = bitmap;
      request.logicalWidth = decoded.logicalWidth;
      request.logicalHeight = decoded.logicalHeight;
      slot.worker.postMessage(request, [bitmap]);
    } catch (error) {
      if (slot.job !== job) return;
      slot.job = null;
      this.emit({ type: "error", id: job.id, key: job.key, message: error instanceof Error ? error.message : "This image could not be opened." });
      this.pump();
    }
  }

  private onMessage(slot: Slot, message: WorkerResponse) {
    slot.alive = true;
    const job = slot.job;
    if (!job || job.id !== message.id) return;
    switch (message.type) {
      case "thumb":
        this.emit(message);
        return;
      case "progress":
        this.emit({ ...message, key: job.key });
        return;
      case "need-decode":
        void this.send(slot, job, true);
        return;
      case "done":
        slot.job = null;
        this.emit({ ...message, key: job.key });
        this.pump();
        return;
      case "error":
        slot.job = null;
        this.emit({ ...message, key: job.key });
        this.pump();
        return;
    }
  }

  private fallBackToMain() {
    const running = this.slots.flatMap((slot) => (slot.job ? [slot.job] : []));
    for (const slot of this.slots) slot.worker.terminate();
    this.slots = [];
    this.mode = "main";
    this.queue = [...running, ...this.queue];
    void this.runOnMain();
  }

  private async runOnMain() {
    if (this.mainJob) return;
    while (this.queue.length > 0 && !this.disposed) {
      const job = this.queue.shift()!;
      const current = { job, cancelled: false };
      this.mainJob = current;
      this.emit({ type: "start", id: job.id, key: job.key });
      let decoded: Decoded | null = null;
      try {
        await breathe();
        decoded = await decodeOnMain(job.file, job.sourceFormat, job.settings.resize);
        const output = await processImage(
          {
            source: decoded.source,
            pixelWidth: decoded.pixelWidth,
            pixelHeight: decoded.pixelHeight,
            logicalWidth: decoded.logicalWidth,
            logicalHeight: decoded.logicalHeight,
            sourceFormat: job.sourceFormat,
            original: job.file,
            settings: job.settings,
            support: this.support,
          },
          {
            onProgress: (progress) => {
              if (!current.cancelled) this.emit({ type: "progress", id: job.id, key: job.key, progress });
            },
            onThumb: (thumb) => {
              if (!current.cancelled) this.emit({ type: "thumb", id: job.id, thumb });
            },
            checkCancelled: () => {
              if (current.cancelled) throw new CancelledError();
            },
            breathe,
          },
        );
        if (!current.cancelled) this.emit({ type: "done", id: job.id, key: job.key, output });
      } catch (error) {
        if (!current.cancelled && !(error instanceof CancelledError)) {
          this.emit({ type: "error", id: job.id, key: job.key, message: error instanceof Error ? error.message : "This image could not be processed." });
        }
      } finally {
        decoded?.close();
        this.mainJob = null;
      }
    }
  }
}
