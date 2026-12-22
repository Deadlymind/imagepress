import { type Bench, openLocalBench } from "./bench";
import type { BenchAnswer, BenchQuestion } from "./bench-client";

/** The bench in a worker of its own, so that the page stays smooth while the plate moves. */

interface WorkerScope {
  postMessage(message: BenchAnswer, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<BenchQuestion>) => void) | null;
}

const scope = self as unknown as WorkerScope;
let bench: Bench | null = null;

scope.onmessage = async ({ data }) => {
  const { id } = data;
  try {
    if (data.ask === "open") {
      bench?.close();
      bench = await openLocalBench(data.file);
      scope.postMessage({ id, answer: "opened", width: bench.width, height: bench.height });
    } else {
      if (!bench) throw new Error("There is no picture on the bench.");
      const result = await bench.press(data.options);
      scope.postMessage({ id, answer: "pressed", result }, result.picture ? [result.picture] : []);
    }
  } catch (error) {
    scope.postMessage({ id, answer: "failed", message: error instanceof Error ? error.message : "This image could not be processed." });
  }
};
