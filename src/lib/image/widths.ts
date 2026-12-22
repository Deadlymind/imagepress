/**
 * The widths to make for an image: every wanted width that is narrower than the image, and the image's
 * own width when a wider one was asked for. Nothing is ever enlarged.
 */
export function chooseWidths(wanted: readonly number[], width: number): number[] {
  const list = wanted.filter((one) => one < width);
  if (list.length < wanted.length || !list.length) list.push(width);
  return [...new Set(list)].sort((a, b) => a - b);
}
