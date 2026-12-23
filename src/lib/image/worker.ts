import { processImage } from "./pipeline";
import type { JobRequest, WorkerResponse } from "./types";

/**
 * Encoder worker. Handles one job at a time: decodes the file (or takes pixels decoded by the
 * page), resizes it on an OffscreenCanvas and encodes it.
 */

interface WorkerScope {
  postMessage(message: WorkerResponse): void;
  onmessage: ((event: MessageEvent<JobRequest>) => void) | null;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = async (event) => {
  const job = event.data;
  const { id } = job;
  let bitmap: ImageBitmap | undefined = job.bitmap;
  try {
    if (!bitmap) {
      try {
        bitmap = await createImageBitmap(job.file);
      } catch {
        // SVG and a few exotic files can only be decoded by the page.
        scope.postMessage({ type: "need-decode", id });
        return;
      }
    }
    const output = await processImage(
      {
        source: bitmap,
        pixelWidth: bitmap.width,
        pixelHeight: bitmap.height,
        logicalWidth: job.logicalWidth,
        logicalHeight: job.logicalHeight,
        sourceFormat: job.sourceFormat,
        original: job.file,
        settings: job.settings,
        support: job.support,
      },
      { onProgress: (progress) => scope.postMessage({ type: "progress", id, progress }), onThumb: (thumb) => scope.postMessage({ type: "thumb", id, thumb }) },
    );
    scope.postMessage({ type: "done", id, output });
  } catch (error) {
    scope.postMessage({ type: "error", id, message: error instanceof Error ? error.message : "This image could not be processed." });
  } finally {
    bitmap?.close();
  }
};
