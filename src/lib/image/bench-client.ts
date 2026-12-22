/** Opens a bench in a worker, or on the page where workers cannot draw. */
import type { Bench, PressOptions, PressResult } from "./bench";
import { canUseWorkers } from "./support";

export type BenchQuestion = { id: number } & ({ ask: "open"; file: Blob } | { ask: "press"; options: PressOptions });
export type BenchAnswer = { id: number } & ({ answer: "opened"; width: number; height: number } | { answer: "pressed"; result: PressResult } | { answer: "failed"; message: string });

function openRemoteBench(file: Blob): Promise<Bench> {
  const worker = new Worker(new URL("./bench-worker.ts", import.meta.url));
  const waiting = new Map<number, { done: (answer: BenchAnswer) => void; fail: (error: Error) => void }>();
  let last = 0;
  /** Why nothing is pressed any more. A dead worker would leave every question without an answer. */
  let over: Error | null = null;
  const end = (error: Error) => {
    over ??= error;
    worker.terminate();
    for (const one of waiting.values()) one.fail(over);
    waiting.clear();
  };
  worker.onmessage = ({ data }: MessageEvent<BenchAnswer>) => {
    const one = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.answer === "failed") one?.fail(new Error(data.message));
    else one?.done(data);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    end(new Error("The encoder ran out of memory or crashed on this image."));
  };
  const ask = (question: { ask: "open"; file: Blob } | { ask: "press"; options: PressOptions }) =>
    new Promise<BenchAnswer>((done, fail) => {
      if (over) {
        fail(over);
        return;
      }
      last += 1;
      waiting.set(last, { done, fail });
      worker.postMessage({ ...question, id: last } satisfies BenchQuestion);
    });

  return ask({ ask: "open", file }).then(
    (opened) => {
      if (opened.answer !== "opened") throw new Error("This image could not be opened.");
      return {
        width: opened.width,
        height: opened.height,
        press: async (options: PressOptions) => {
          const pressed = await ask({ ask: "press", options });
          if (pressed.answer !== "pressed") throw new Error("This image could not be processed.");
          return pressed.result;
        },
        close: () => end(new Error("Closed")),
      };
    },
    (error) => {
      end(error);
      throw error;
    },
  );
}

export async function openBench(file: Blob): Promise<Bench> {
  if (canUseWorkers()) {
    try {
      return await openRemoteBench(file);
    } catch {
      // The worker did not start or could not decode the file: the page tries itself.
    }
  }
  const { openLocalBench } = await import("./bench");
  return openLocalBench(file);
}
