/**
 * Hands files from the landing page to the compressor across a client-side navigation.
 * Files cannot be put in a URL, so they wait here in memory for the next page to pick up.
 */
let pending: File[] = [];

export function setPendingFiles(files: File[]) {
  pending = files;
}

export function takePendingFiles(): File[] {
  const files = pending;
  pending = [];
  return files;
}
