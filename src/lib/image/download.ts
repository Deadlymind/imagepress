import { zip, type AsyncZippable } from "fflate";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before the URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Packs files into a ZIP. Images are already compressed, so they are stored without deflating. */
export async function buildZip(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const entries: AsyncZippable = {};
  for (const file of files) {
    entries[file.name] = [new Uint8Array(await file.blob.arrayBuffer()), { level: 0 }];
  }
  const data = await new Promise<Uint8Array>((resolve, reject) => {
    zip(entries, (error, result) => (error ? reject(error) : resolve(result)));
  });
  return new Blob([data as Uint8Array<ArrayBuffer>], { type: "application/zip" });
}
