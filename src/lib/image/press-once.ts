/** Single jobs on a shared pool, answered with a promise. The sections of the home page use this. */
import { EncoderPool, type PoolEvent } from "./pool";
import { encodeKey } from "./settings";
import { detectEncoderSupport } from "./support";
import type { EncodeSettings, ProcessOutput, SourceFormat } from "./types";

interface Waiting {
  done: (output: ProcessOutput) => void;
  fail: (error: Error) => void;
  progress?: (progress: number) => void;
}

let pool: Promise<EncoderPool> | null = null;
let count = 0;
const waiting = new Map<string, Waiting>();

function hear(event: PoolEvent): void {
  const one = waiting.get(event.id);
  if (!one || event.type === "start" || event.type === "thumb") return;
  if (event.type === "progress") {
    one.progress?.(event.progress);
    return;
  }
  waiting.delete(event.id);
  if (event.type === "done") one.done(event.output);
  else one.fail(new Error(event.type === "error" ? event.message : "Cancelled"));
}

export async function pressOnce(file: File, sourceFormat: SourceFormat, settings: EncodeSettings, progress?: (progress: number) => void): Promise<ProcessOutput> {
  pool ??= detectEncoderSupport().then((support) => new EncoderPool(support, hear));
  const opening = pool;
  const encoder = await opening;
  // The page was left in the meantime.
  if (pool !== opening) throw new Error("Cancelled");
  count += 1;
  const id = `once-${count}`;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail, progress });
    encoder.enqueue({ id, key: encodeKey(settings), file, sourceFormat, settings });
  });
}

/** Ends all workers. Whoever still waits for a result is told so. */
export function closePress(): void {
  void pool?.then((one) => one.dispose());
  pool = null;
  for (const one of waiting.values()) one.fail(new Error("Cancelled"));
  waiting.clear();
}
