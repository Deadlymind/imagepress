/** Formats a byte count the way file managers do: 1 KB = 1024 bytes. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(2) : mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/** Share of the original size that was removed, as a whole percentage. Negative when the file grew. */
export function percentSaved(before: number, after: number): number {
  if (before <= 0) return 0;
  const percent = Math.round((1 - after / before) * 100);
  // Rounding must not claim that a file vanished or stayed identical when it did not.
  if (percent >= 100 && after > 0) return 99;
  return percent;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
